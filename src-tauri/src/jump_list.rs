//! What Windows' taskbar shows on a right click: a program's recent and frequent
//! files (`IApplicationDocumentLists`) and the actions of its own, which only
//! exist in `*.customDestinations-ms`, a file Microsoft doesn't document. Its
//! parser takes nothing for granted, and gives back what it understood.
//!
//! A recent file can be on a network drive that is off, and Windows then takes
//! its time: each request has a thread of its own, left behind when it is late.
use crate::commands::is_aumid_path;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use windows::core::{w, Interface, GUID, HSTRING, PWSTR};
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PropVariantToStringAlloc};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile, IPersistStream,
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, STGM_READ,
    STREAM_SEEK_CUR,
};
use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
use windows::Win32::UI::Shell::Common::IObjectArray;
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{
    ApplicationDocumentLists, IApplicationDocumentLists, IShellItem, IShellItem2, IShellLinkW,
    SHCreateItemFromParsingName, SHCreateMemStream, SHGetNameFromIDList, SHLoadIndirectString,
    ShellLink, ADLT_FREQUENT, ADLT_RECENT, APPDOCLISTTYPE, SIGDN_DESKTOPABSOLUTEPARSING,
    SIGDN_FILESYSPATH, SIGDN_NORMALDISPLAY,
};

/// The menu is already open when this answers. Under the 800 ms it may take.
const TIMEOUT: Duration = Duration::from_millis(700);
/// Requests left waiting for a drive that doesn't answer, at most.
const MAX_THREADS: usize = 4;
const MAX_ITEMS: usize = 10;
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_CATEGORIES: u32 = 32;
const MAX_ENTRIES: u32 = 64;
/// Items handed out that can still be opened.
const MAX_ISSUED: usize = 400;

#[derive(Clone, Serialize, Debug, PartialEq, Default)]
pub struct JumpListItem {
    title: String,
    path: String,
    args: String,
    working_dir: String,
    icon_path: Option<String>,
    category: String,
}

#[derive(Clone, Serialize, Debug, PartialEq, Default)]
pub struct JumpListData {
    recent: Vec<JumpListItem>,
    frequent: Vec<JumpListItem>,
    tasks: Vec<JumpListItem>,
}

impl JumpListData {
    fn is_empty(&self) -> bool {
        self.recent.is_empty() && self.frequent.is_empty() && self.tasks.is_empty()
    }
}

// The file of a program's own list

const SHELL_LINK: GUID = GUID::from_u128(0x00021401_0000_0000_c000_000000000046);
/// Ends each category.
const FOOTER: u32 = 0xBABF_FBAB;

/// The file is named after the program's id: a CRC-64 of it in capitals.
fn destinations_name(app_id: &str) -> String {
    let mut crc = u64::MAX;
    for byte in app_id
        .to_uppercase()
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
    {
        crc ^= u64::from(byte);
        for _ in 0..8 {
            let odd = crc & 1 != 0;
            crc >>= 1;
            if odd {
                crc ^= 0x92C6_4265_D321_39A4;
            }
        }
    }
    format!("{crc:x}.customDestinations-ms")
}

struct Reader<'a>(&'a [u8]);

impl<'a> Reader<'a> {
    fn take(&mut self, count: usize) -> Option<&'a [u8]> {
        let (taken, rest) = self.0.split_at_checked(count)?;
        self.0 = rest;
        Some(taken)
    }

    fn u16(&mut self) -> Option<u16> {
        Some(u16::from_le_bytes(self.take(2)?.try_into().ok()?))
    }

    fn u32(&mut self) -> Option<u32> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }

    fn guid(&mut self) -> Option<GUID> {
        let (a, b, c) = (self.u32()?, self.u16()?, self.u16()?);
        Some(GUID::from_values(a, b, c, self.take(8)?.try_into().ok()?))
    }
}

#[derive(Debug, PartialEq)]
enum Category {
    /// One the program named, such as "Most visited".
    Named(String),
    Tasks,
}

/// Reads a program's own list. `load` turns the bytes of a shortcut into an item
/// and says how many it took. Stops at the first thing it doesn't understand.
fn parse_destinations(
    bytes: &[u8],
    mut load: impl FnMut(&[u8]) -> Option<(Option<JumpListItem>, usize)>,
) -> Vec<(Category, Vec<JumpListItem>)> {
    let mut found = Vec::new();
    let mut reader = Reader(bytes);
    let mut read = || -> Option<()> {
        let version = reader.u32()?;
        let categories = reader.u32()?.min(MAX_CATEGORIES);
        reader.u32()?;
        if version != 2 {
            return None;
        }
        for _ in 0..categories {
            let category = match reader.u32()? {
                0 => {
                    let length = usize::from(reader.u16()?);
                    let units: Vec<u16> = reader
                        .take(length * 2)?
                        .chunks_exact(2)
                        .map(|unit| u16::from_le_bytes([unit[0], unit[1]]))
                        .collect();
                    Some(Category::Named(String::from_utf16_lossy(&units)))
                }
                // Windows' own "Recent" or "Frequent", with nothing inside.
                1 => {
                    reader.u32()?;
                    None
                }
                2 => Some(Category::Tasks),
                _ => return None,
            };
            if let Some(category) = category {
                let entries = reader.u32()?;
                found.push((category, Vec::new()));
                for _ in 0..entries {
                    if entries > MAX_ENTRIES || reader.guid()? != SHELL_LINK {
                        return None;
                    }
                    let (item, used) = load(reader.0)?;
                    reader.take(used)?;
                    if let Some((_, items)) = found.last_mut() {
                        items.extend(item);
                    }
                }
            }
            if reader.u32()? != FOOTER {
                return None;
            }
        }
        Some(())
    };
    let _ = read();
    found
}

// What Windows knows

unsafe fn take_text(text: PWSTR) -> String {
    let owned = String::from_utf16_lossy(text.as_wide());
    CoTaskMemFree(Some(text.0 as _));
    owned
}

fn until_zero(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end])
}

const TITLE: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0xF29F85E0_4FF9_1068_AB91_08002B27B3D9),
    pid: 2,
};
const APP_ID: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0x9F4C2855_9F79_4B39_A8D0_E1D42DE1D5F3),
    pid: 5,
};

/// What a Start menu entry opens.
const LINK_TARGET: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0xB9B4B3FC_2B51_4A42_B5D8_324146AFCF25),
    pid: 2,
};

unsafe fn link_property(link: &IShellLinkW, key: &PROPERTYKEY) -> Option<String> {
    let store: IPropertyStore = link.cast().ok()?;
    let mut value = store.GetValue(key).ok()?;
    let text = PropVariantToStringAlloc(&value)
        .ok()
        .map(|text| take_text(text));
    let _ = PropVariantClear(&mut value);
    text.filter(|text| !text.is_empty())
}

/// A title can name a text inside a program: "@shell32.dll,-123".
unsafe fn spelled_out(title: String) -> String {
    if !title.starts_with('@') {
        return title;
    }
    let mut buffer = [0u16; 512];
    match SHLoadIndirectString(&HSTRING::from(&title), &mut buffer, None) {
        Ok(()) => until_zero(&buffer),
        Err(_) => String::new(),
    }
}

/// What a shortcut without a file opens: an app from the Store.
unsafe fn packaged_target(link: &IShellLinkW) -> Option<String> {
    let list = link.GetIDList().ok().filter(|list| !list.is_null())?;
    let name = SHGetNameFromIDList(list, SIGDN_DESKTOPABSOLUTEPARSING)
        .ok()
        .map(|name| take_text(name));
    CoTaskMemFree(Some(list as *const _));
    let name = name?;
    let app = name.rsplit('\\').next().filter(|app| app.contains('!'))?;
    Some(format!("shell:AppsFolder\\{app}"))
}

/// `None` for a separator, and for what has nothing to open.
unsafe fn link_item(link: &IShellLinkW, category: &str) -> Option<JumpListItem> {
    let mut buffer = [0u16; 4096];
    let mut path = String::new();
    if link.GetPath(&mut buffer, std::ptr::null_mut(), 0).is_ok() {
        path = until_zero(&buffer);
    }
    if path.is_empty() {
        path = packaged_target(link)?;
    }
    let mut field = |read: &dyn Fn(&mut [u16]) -> windows::core::Result<()>| {
        buffer.fill(0);
        read(&mut buffer).map_or(String::new(), |()| until_zero(&buffer))
    };
    let args = field(&|buffer| link.GetArguments(buffer));
    let working_dir = field(&|buffer| link.GetWorkingDirectory(buffer));
    let mut index = 0;
    let icon = {
        let mut buffer = [0u16; 1024];
        match link.GetIconLocation(&mut buffer, &mut index) {
            Ok(()) => until_zero(&buffer),
            Err(_) => String::new(),
        }
    };
    let mut title = link_property(link, &TITLE).map_or(String::new(), |title| spelled_out(title));
    if title.is_empty() && args.is_empty() {
        title = file_title(&path);
    }
    if title.is_empty() {
        title = field(&|buffer| link.GetDescription(buffer));
    }
    (!title.trim().is_empty()).then(|| JumpListItem {
        title,
        path,
        args,
        working_dir,
        icon_path: (!icon.is_empty()).then(|| format!("{icon},{index}")),
        category: category.to_string(),
    })
}

fn file_title(path: &str) -> String {
    std::path::Path::new(path)
        .file_name()
        .map_or(String::new(), |name| name.to_string_lossy().into_owned())
}

/// The shortcut at the start of `bytes`, and how many it takes.
unsafe fn load_link(bytes: &[u8]) -> Option<(Option<JumpListItem>, usize)> {
    let stream = SHCreateMemStream(Some(bytes))?;
    let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
    link.cast::<IPersistStream>().ok()?.Load(&stream).ok()?;
    let mut used = 0u64;
    stream.Seek(0, STREAM_SEEK_CUR, Some(&mut used)).ok()?;
    let used = usize::try_from(used).ok().filter(|used| *used > 0)?;
    Some((link_item(&link, ""), used))
}

unsafe fn documents(app_id: &str, kind: APPDOCLISTTYPE, category: &str) -> Vec<JumpListItem> {
    let list = || -> windows::core::Result<IObjectArray> {
        let lists: IApplicationDocumentLists =
            CoCreateInstance(&ApplicationDocumentLists, None, CLSCTX_INPROC_SERVER)?;
        lists.SetAppID(&HSTRING::from(app_id))?;
        lists.GetList(kind, MAX_ITEMS as u32)
    };
    let Ok(list) = list() else {
        return Vec::new();
    };
    (0..list.GetCount().unwrap_or(0))
        .filter_map(|index| {
            if let Ok(link) = list.GetAt::<IShellLinkW>(index) {
                return link_item(&link, category);
            }
            let item: IShellItem = list.GetAt(index).ok()?;
            let path = take_text(item.GetDisplayName(SIGDN_FILESYSPATH).ok()?);
            let title = item
                .GetDisplayName(SIGDN_NORMALDISPLAY)
                .map_or_else(|_| file_title(&path), |name| take_text(name));
            Some(JumpListItem {
                title,
                path,
                category: category.to_string(),
                ..Default::default()
            })
        })
        .collect()
}

fn own_list(app_id: &str) -> Vec<(Category, Vec<JumpListItem>)> {
    let Some(roaming) = std::env::var_os("APPDATA") else {
        return Vec::new();
    };
    let file = PathBuf::from(roaming)
        .join(r"Microsoft\Windows\Recent\CustomDestinations")
        .join(destinations_name(app_id));
    if std::fs::metadata(&file).map_or(true, |data| data.len() > MAX_FILE_BYTES) {
        return Vec::new();
    }
    let bytes = std::fs::read(&file).unwrap_or_default();
    parse_destinations(&bytes, |bytes| unsafe { load_link(bytes) })
}

/// Whether Windows may show recent files (Settings → Personalization → Start).
fn documents_allowed() -> bool {
    let mut value = 1u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let read = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced"),
            w!("Start_TrackDocs"),
            RRF_RT_REG_DWORD,
            None,
            Some((&raw mut value).cast()),
            Some(&mut size),
        )
    };
    read.is_err() || value != 0
}

/// A category the program named holds what the user did with it ("Most visited",
/// "Recently closed"), so it goes with the recent files and is as private.
fn list_for(app_id: &str, documents_allowed: bool) -> JumpListData {
    let mut list = JumpListData::default();
    if documents_allowed {
        unsafe {
            list.recent = documents(app_id, ADLT_RECENT, "recent");
            list.frequent = documents(app_id, ADLT_FREQUENT, "frequent");
        }
    }
    for (category, items) in own_list(app_id) {
        let (into, name) = match category {
            Category::Tasks => (&mut list.tasks, "tasks".to_string()),
            Category::Named(name) if documents_allowed => (&mut list.recent, name),
            Category::Named(_) => continue,
        };
        into.extend(items.into_iter().map(|item| JumpListItem {
            category: name.clone(),
            ..item
        }));
    }
    for items in [&mut list.recent, &mut list.frequent, &mut list.tasks] {
        items.truncate(MAX_ITEMS);
    }
    list
}

// Which program it is

/// Known folders Windows writes by their id in the name of a program without one
/// of its own. The ones inside another go first.
const KNOWN_FOLDERS: [&str; 5] = [
    "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}", // System32
    "{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}", // SysWOW64
    "{F38BF404-1D43-42F2-9305-67DE0B28FC23}", // Windows
    "{6D809377-6AF0-444B-8957-A3773F02200E}", // Program Files
    "{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}", // Program Files (x86)
];

fn by_known_folder(exe: &str, folders: &[(&str, String)]) -> Option<String> {
    folders.iter().find_map(|(id, folder)| {
        let (start, rest) = exe.split_at_checked(folder.len())?;
        let inside = start.eq_ignore_ascii_case(folder) && rest.starts_with('\\');
        inside.then(|| format!("{id}{rest}"))
    })
}

/// The program and the id of a shortcut.
unsafe fn shortcut(path: &str) -> Option<(String, Option<String>)> {
    let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
    let file: IPersistFile = link.cast().ok()?;
    file.Load(&HSTRING::from(path), STGM_READ).ok()?;
    let mut buffer = [0u16; 4096];
    let target = link.GetPath(&mut buffer, std::ptr::null_mut(), 0);
    let target = target.map_or(String::new(), |()| until_zero(&buffer));
    Some((target, link_property(&link, &APP_ID)))
}

/// The ids Windows may keep the program's lists under, likeliest first.
fn app_ids(app_id: Option<&str>, path: &str) -> Vec<String> {
    let bare = |id: &str| {
        let id = id.trim().trim_matches('"');
        let prefix = "shell:AppsFolder\\";
        match id.split_at_checked(prefix.len()) {
            Some((start, rest)) if start.eq_ignore_ascii_case(prefix) => rest.to_string(),
            _ => id.to_string(),
        }
    };
    let mut ids: Vec<String> = app_id.map(bare).into_iter().collect();
    let mut exe = path.trim().trim_matches('"').to_string();
    if is_aumid_path(&exe) {
        ids.push(bare(&exe));
        exe.clear();
    } else if exe.to_lowercase().ends_with(".lnk") {
        let (target, id) = unsafe { shortcut(&exe) }.unwrap_or_default();
        ids.extend(id);
        exe = target;
    } else if exe.starts_with('{') {
        let real = unsafe { crate::tray::resolve_path(&exe) }.unwrap_or_default();
        ids.push(std::mem::replace(&mut exe, real));
    }
    if !exe.is_empty() {
        ids.extend(crate::services::window_app_ids(&exe));
        ids.extend(start_menu_id(&exe));
        let folders: Vec<_> = KNOWN_FOLDERS
            .into_iter()
            .filter_map(|id| Some((id, unsafe { crate::tray::resolve_path(id) }?)))
            .collect();
        ids.extend(by_known_folder(&exe, &folders));
        ids.push(exe);
    }
    let mut seen = std::collections::HashSet::new();
    ids.retain(|id| !id.is_empty() && seen.insert(id.to_uppercase()));
    ids
}

/// The program each Start menu entry with an id of its own opens, in lowercase.
/// Made once: a program installed later is known by its windows.
static START_MENU: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

/// The id of the program's Start menu entry, for when it isn't running.
fn start_menu_id(exe: &str) -> Option<String> {
    let mut known = START_MENU.lock().ok()?;
    if known.is_none() {
        let ids: Vec<String> = {
            let apps = crate::state::INSTALLED_APPS_CACHE.get()?.lock().ok()?;
            let paths = apps.iter().map(|app| &app.path);
            paths.filter(|path| is_aumid_path(path)).cloned().collect()
        };
        if ids.is_empty() {
            // Bloom has just started and is still looking for them.
            return None;
        }
        let entries = ids.into_iter().filter_map(|id| {
            let name = HSTRING::from(format!("shell:AppsFolder\\{id}"));
            let target = unsafe {
                let item: IShellItem2 = SHCreateItemFromParsingName(&name, None).ok()?;
                take_text(item.GetString(&LINK_TARGET).ok()?)
            };
            Some((target.to_lowercase(), id))
        });
        *known = Some(entries.collect());
    }
    known.as_ref()?.get(&exe.to_lowercase()).cloned()
}

fn read(app_id: Option<&str>, path: &str) -> JumpListData {
    let allowed = documents_allowed();
    app_ids(app_id, path)
        .iter()
        .map(|id| list_for(id, allowed))
        .find(|list| !list.is_empty())
        .unwrap_or_default()
}

// The commands

static THREADS: AtomicUsize = AtomicUsize::new(0);

/// Runs `job` on a single-threaded apartment of its own. `None` when it is late.
async fn in_time<T: Send + 'static>(
    limit: Duration,
    job: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    struct Counted;
    impl Drop for Counted {
        fn drop(&mut self) {
            THREADS.fetch_sub(1, Ordering::SeqCst);
        }
    }
    let counted = Counted;
    if THREADS.fetch_add(1, Ordering::SeqCst) >= MAX_THREADS {
        return None;
    }
    let (done, result) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let _counted = counted;
        let com =
            unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
        let _ = done.send(job());
        if com.is_ok() {
            unsafe { CoUninitialize() };
        }
    });
    tokio::time::timeout(limit, result).await.ok()?.ok()
}

/// What was handed out: only that can be opened, so a page can't make up a
/// command line of its own.
static ISSUED: Mutex<VecDeque<(String, String, String)>> = Mutex::new(VecDeque::new());

fn issue(list: &JumpListData) {
    let mut issued = ISSUED
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    for item in [&list.recent, &list.frequent, &list.tasks]
        .into_iter()
        .flatten()
    {
        let command = (
            item.path.clone(),
            item.args.clone(),
            item.working_dir.clone(),
        );
        issued.retain(|known| *known != command);
        issued.push_back(command);
    }
    let extra = issued.len().saturating_sub(MAX_ISSUED);
    issued.drain(..extra);
}

#[tauri::command]
pub async fn get_jump_list(
    app_id: Option<String>,
    exe_path: String,
) -> Result<JumpListData, String> {
    let list = in_time(TIMEOUT, move || read(app_id.as_deref(), &exe_path))
        .await
        .unwrap_or_default();
    issue(&list);
    Ok(list)
}

#[tauri::command]
pub async fn launch_jump_list_item(
    path: String,
    args: String,
    working_dir: String,
) -> Result<(), String> {
    let command = (path, args, working_dir);
    if !ISSUED.lock().is_ok_and(|issued| issued.contains(&command)) {
        return Err(crate::errors::coded(
            crate::errors::NOT_FOUND,
            "not in a jump list",
        ));
    }
    let (path, args, working_dir) = command;
    tauri::async_runtime::spawn_blocking(move || {
        crate::commands::open_with(&path, Some(args), Some(working_dir))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn guid_bytes(id: GUID) -> Vec<u8> {
        let mut bytes = id.data1.to_le_bytes().to_vec();
        bytes.extend(id.data2.to_le_bytes());
        bytes.extend(id.data3.to_le_bytes());
        bytes.extend(id.data4);
        bytes
    }

    fn words(values: &[u32]) -> Vec<u8> {
        values
            .iter()
            .flat_map(|value| value.to_le_bytes())
            .collect()
    }

    /// A list with one category the program named and its tasks, where each
    /// shortcut is `link`.
    fn sample(link: &[u8], tasks: u32) -> Vec<u8> {
        let mut bytes = words(&[2, 3, 0]);
        // Named "Más", with one entry.
        bytes.extend(words(&[0]));
        bytes.extend(3u16.to_le_bytes());
        bytes.extend("Más".encode_utf16().flat_map(u16::to_le_bytes));
        bytes.extend(words(&[1]));
        bytes.extend(guid_bytes(SHELL_LINK));
        bytes.extend(link);
        bytes.extend(words(&[FOOTER]));
        // Windows' own "Recent".
        bytes.extend(words(&[1, 2, FOOTER]));
        bytes.extend(words(&[2, tasks]));
        for _ in 0..tasks {
            bytes.extend(guid_bytes(SHELL_LINK));
            bytes.extend(link);
        }
        bytes.extend(words(&[FOOTER]));
        bytes
    }

    fn four_byte_link(bytes: &[u8]) -> Option<(Option<JumpListItem>, usize)> {
        let title = String::from_utf8(bytes.get(..4)?.to_vec()).ok()?;
        let item = JumpListItem {
            title,
            ..Default::default()
        };
        Some((Some(item), 4))
    }

    #[test]
    fn the_file_is_named_after_the_program() {
        // Known names: Chrome, Explorer and Notepad.
        assert_eq!(
            destinations_name("Chrome"),
            "5d696d521de238c3.customDestinations-ms"
        );
        assert_eq!(
            destinations_name("Microsoft.Windows.Explorer"),
            "f01b4d95cf55d32a.customDestinations-ms"
        );
        assert_eq!(
            destinations_name("{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\notepad.exe"),
            "9b9cdc69c1c24e2b.customDestinations-ms"
        );
    }

    #[test]
    fn a_list_is_read_by_category() {
        let found = parse_destinations(&sample(b"link", 2), four_byte_link);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].0, Category::Named("Más".into()));
        assert_eq!(found[0].1.len(), 1);
        assert_eq!(found[1].0, Category::Tasks);
        assert_eq!(found[1].1.len(), 2);
        assert_eq!(found[1].1[0].title, "link");
    }

    #[test]
    fn a_damaged_list_never_panics_and_keeps_what_came_before() {
        let whole = sample(b"link", 2);
        for length in 0..whole.len() {
            let _ = parse_destinations(&whole[..length], four_byte_link);
        }
        for at in 0..whole.len() {
            let mut damaged = whole.clone();
            damaged[at] ^= 0xFF;
            let _ = parse_destinations(&damaged, four_byte_link);
        }
        let cut = parse_destinations(&whole[..whole.len() - 30], four_byte_link);
        assert_eq!(cut[0].1.len(), 1);
        // A count that can't be true, and another version.
        assert!(
            parse_destinations(&sample(b"link", 1000), four_byte_link)[1]
                .1
                .is_empty()
        );
        assert!(parse_destinations(&words(&[3, 1, 0, 2, 0, FOOTER]), four_byte_link).is_empty());
    }

    #[test]
    fn real_shortcuts_are_read_from_a_list() {
        let found = tauri::async_runtime::block_on(in_time(Duration::from_secs(20), || unsafe {
            let link: IShellLinkW =
                CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
            link.SetPath(w!("C:\\Windows\\explorer.exe")).unwrap();
            link.SetArguments(w!("--new-window")).unwrap();
            link.SetDescription(w!("New window")).unwrap();
            link.SetWorkingDirectory(w!("C:\\Windows")).unwrap();
            let stream = SHCreateMemStream(None).unwrap();
            let persist: IPersistStream = link.cast().unwrap();
            persist.Save(&stream, true).unwrap();
            let mut size = 0u64;
            stream.Seek(0, STREAM_SEEK_CUR, Some(&mut size)).unwrap();
            let mut bytes = vec![0u8; size as usize];
            stream
                .Seek(0, windows::Win32::System::Com::STREAM_SEEK_SET, None)
                .unwrap();
            let length = bytes.len() as u32;
            stream
                .Read(bytes.as_mut_ptr().cast(), length, None)
                .unwrap();
            parse_destinations(&sample(&bytes, 2), |bytes| load_link(bytes))
        }))
        .unwrap();
        assert_eq!(found[1].1.len(), 2);
        let task = &found[1].1[1];
        assert_eq!(task.title, "New window");
        assert!(task.path.eq_ignore_ascii_case("C:\\Windows\\explorer.exe"));
        assert_eq!(task.args, "--new-window");
        assert_eq!(task.working_dir, "C:\\Windows");
    }

    #[test]
    fn a_drive_that_does_not_answer_is_left_behind() {
        let started = std::time::Instant::now();
        let late = tauri::async_runtime::block_on(in_time(Duration::from_millis(50), || {
            std::thread::sleep(Duration::from_secs(3));
        }));
        assert!(late.is_none());
        assert!(started.elapsed() < Duration::from_secs(2));
    }

    #[test]
    fn a_program_without_an_id_goes_by_its_folder() {
        let folders = [
            ("{SYSTEM}", "C:\\Windows\\System32".to_string()),
            ("{WINDOWS}", "C:\\Windows".to_string()),
        ];
        let id = |exe: &str| by_known_folder(exe, &folders);
        assert_eq!(
            id("c:\\windows\\system32\\mspaint.exe").as_deref(),
            Some("{SYSTEM}\\mspaint.exe")
        );
        assert_eq!(
            id("C:\\Windows\\explorer.exe").as_deref(),
            Some("{WINDOWS}\\explorer.exe")
        );
        assert_eq!(id("C:\\WindowsOld\\a.exe"), None);
        assert_eq!(id("D:\\ñandú.exe"), None);
    }

    #[test]
    fn only_what_was_handed_out_can_be_opened() {
        let run = |path: &str, args: &str| {
            tauri::async_runtime::block_on(launch_jump_list_item(
                path.into(),
                args.into(),
                String::new(),
            ))
        };
        assert!(run("C:\\Windows\\System32\\cmd.exe", "/c calc")
            .unwrap_err()
            .starts_with("ERR_NOT_FOUND:"));
        issue(&JumpListData {
            tasks: vec![JumpListItem {
                path: "C:\\bloom-no-such-program.exe".into(),
                args: "--a".into(),
                ..Default::default()
            }],
            ..Default::default()
        });
        // The same program with other arguments was not.
        let error = run("C:\\bloom-no-such-program.exe", "--b").unwrap_err();
        assert!(error.contains("not in a jump list"));
        let error = run("C:\\bloom-no-such-program.exe", "--a").unwrap_err();
        assert!(!error.contains("not in a jump list"));
    }
}
