use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;
use windows::core::{GUID, PCWSTR, PWSTR};
use windows::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Music, FOLDERID_Pictures,
    FOLDERID_Videos, SHGetFileInfoW, SHGetKnownFolderPath, SHGetStockIconInfo, KF_FLAG_DONT_VERIFY,
    SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON, SHGSI_ICON, SHGSI_LARGEICON, SHSTOCKICONID,
    SHSTOCKICONINFO, SIID_DRIVENET, SIID_FOLDER, SIID_RECYCLER, SIID_RECYCLERFULL,
};
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, SW_SHOWNORMAL};

use crate::utils::{get_setting_str, icon_to_png};

const DRIVE_REMOVABLE: u32 = 2;
const DRIVE_FIXED: u32 = 3;
const DRIVE_REMOTE: u32 = 4;
const DRIVE_CDROM: u32 = 5;
const DRIVE_RAMDISK: u32 = 6;

/// id, display name, known-folder GUID. Order defines the dock and settings order.
const KNOWN_FOLDERS: &[(&str, &str, GUID)] = &[
    ("desktop", "Desktop", FOLDERID_Desktop),
    ("downloads", "Downloads", FOLDERID_Downloads),
    ("documents", "Documents", FOLDERID_Documents),
    ("pictures", "Pictures", FOLDERID_Pictures),
    ("music", "Music", FOLDERID_Music),
    ("videos", "Videos", FOLDERID_Videos),
];

#[derive(Clone, Serialize)]
pub struct DockExtra {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub path: String,
    pub icon: Option<String>,
    pub removable: bool,
    pub full: bool,
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct CustomFolder {
    pub name: String,
    pub path: String,
}

static DOCK_EXTRA_ICONS: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

fn to_wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn icon_cache() -> &'static Mutex<HashMap<String, String>> {
    DOCK_EXTRA_ICONS.get_or_init(|| Mutex::new(HashMap::new()))
}

unsafe fn file_icon(path: &str) -> Option<Vec<u8>> {
    let wide = to_wide(path);
    let mut info = SHFILEINFOW::default();
    let res = SHGetFileInfoW(
        PCWSTR(wide.as_ptr()),
        Default::default(),
        Some(&mut info),
        std::mem::size_of::<SHFILEINFOW>() as u32,
        SHGFI_ICON | SHGFI_LARGEICON,
    );
    if res == 0 || info.hIcon.is_invalid() {
        return None;
    }
    let icon = icon_to_png(info.hIcon);
    let _ = DestroyIcon(info.hIcon);
    icon
}

/// Shell icons for drives and folders are cached by path: the dock re-enumerates
/// on every poll, and extracting an icon hits the disk. A network folder gets
/// Windows' plain folder: asking for its own blocks while its server is off.
fn icon_for_path(path: &str) -> Option<String> {
    cached_icon(path, || unsafe {
        if is_remote_path(path) {
            stock_icon(SIID_FOLDER)
        } else {
            file_icon(path)
        }
    })
}

unsafe fn stock_icon(id: SHSTOCKICONID) -> Option<Vec<u8>> {
    let mut info = SHSTOCKICONINFO {
        cbSize: std::mem::size_of::<SHSTOCKICONINFO>() as u32,
        ..Default::default()
    };
    SHGetStockIconInfo(id, SHGSI_ICON | SHGSI_LARGEICON, &mut info).ok()?;
    let icon = icon_to_png(info.hIcon);
    let _ = DestroyIcon(info.hIcon);
    icon
}

fn cached_icon(key: &str, extract: impl FnOnce() -> Option<Vec<u8>>) -> Option<String> {
    let cache = icon_cache();
    if let Ok(guard) = cache.lock() {
        if let Some(icon) = guard.get(key) {
            return Some(icon.clone());
        }
    }
    let icon = crate::assets::keep_png(crate::assets::Kind::Live, key, extract()?);
    if let Ok(mut guard) = cache.lock() {
        guard.insert(key.to_string(), icon.clone());
    }
    Some(icon)
}

fn recycle_bin_icon(full: bool) -> Option<String> {
    let (key, id) = if full {
        ("recycle-bin:full", SIID_RECYCLERFULL)
    } else {
        ("recycle-bin:empty", SIID_RECYCLER)
    };
    cached_icon(key, || unsafe { stock_icon(id) })
}

/// Windows reports the share a drive letter maps to, without touching the
/// network: a disconnected mapping must not stall the dock's poll loop.
unsafe fn mapped_remote_name(root: &str) -> Option<String> {
    use windows::Win32::NetworkManagement::WNet::WNetGetConnectionW;
    let wide = to_wide(root);
    let mut buffer = [0u16; 512];
    let mut len = buffer.len() as u32;
    let code = WNetGetConnectionW(
        PCWSTR(wide.as_ptr()),
        Some(PWSTR(buffer.as_mut_ptr())),
        &mut len,
    )
    .0;
    if code != 0 {
        return None;
    }
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    Some(String::from_utf16_lossy(&buffer[..end]))
}

/// The volume's label and serial number.
unsafe fn drive_volume(root: &str) -> Option<(String, u32)> {
    let wide = to_wide(root);
    let mut buffer = [0u16; 261];
    let mut serial = 0u32;
    GetVolumeInformationW(
        PCWSTR(wide.as_ptr()),
        Some(&mut buffer),
        Some(&mut serial),
        None,
        None,
        None,
    )
    .ok()?;
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    Some((
        String::from_utf16_lossy(&buffer[..end]).trim().to_string(),
        serial,
    ))
}

/// Drive icons are cached per volume, not per letter: another stick in E:
/// has its own icon.
fn drive_icon_key(root: &str, serial: Option<u32>) -> String {
    match serial {
        Some(serial) => format!("{}|{:08x}", root, serial),
        None => root.to_string(),
    }
}

/// Whether a path is a UNC path or on a mapped network drive, where touching
/// it can block for a long time if the server is unreachable.
pub(crate) fn is_remote_path(path: &str) -> bool {
    if path.starts_with("\\\\") {
        return true;
    }
    let mut chars = path.chars();
    match (chars.next(), chars.next()) {
        (Some(letter), Some(':')) if letter.is_ascii_alphabetic() => {
            let wide = to_wide(&format!("{}:\\", letter));
            let drive_type = unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) };
            drive_type == DRIVE_REMOTE
        }
        _ => false,
    }
}

const DRIVE_DEFAULT_NAMES: &[(u32, &str)] = &[
    (DRIVE_REMOVABLE, "Removable Disk"),
    (DRIVE_FIXED, "Local Disk"),
    (DRIVE_REMOTE, "Network Drive"),
    (DRIVE_CDROM, "DVD Drive"),
    (DRIVE_RAMDISK, "RAM Disk"),
];

fn drive_display_name(
    label: Option<&str>,
    remote: Option<&str>,
    drive_type: u32,
    letter: char,
) -> String {
    let base = label
        .filter(|l| !l.is_empty())
        .map(|l| l.to_string())
        .or_else(|| {
            remote
                .and_then(|unc| unc.trim_end_matches('\\').rsplit('\\').next())
                .filter(|share| !share.is_empty())
                .map(|share| share.to_string())
        })
        .or_else(|| {
            DRIVE_DEFAULT_NAMES
                .iter()
                .find(|(t, _)| *t == drive_type)
                .map(|(_, name)| name.to_string())
        })
        .unwrap_or_else(|| "Drive".to_string());
    format!("{} ({}:)", base, letter)
}

fn list_drives() -> Vec<DockExtra> {
    let mask = unsafe { GetLogicalDrives() };
    let mut drives = Vec::new();
    for slot in 0..26u32 {
        if mask & (1 << slot) == 0 {
            continue;
        }
        let letter = (b'A' + slot as u8) as char;
        let root = format!("{}:\\", letter);
        let wide = to_wide(&root);
        let drive_type = unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) };
        if drive_type != DRIVE_FIXED
            && drive_type != DRIVE_REMOVABLE
            && drive_type != DRIVE_REMOTE
            && drive_type != DRIVE_CDROM
            && drive_type != DRIVE_RAMDISK
        {
            continue;
        }

        let remote = drive_type == DRIVE_REMOTE;
        let unc = if remote {
            match unsafe { mapped_remote_name(&root) } {
                Some(unc) => Some(unc),
                None => continue,
            }
        } else {
            None
        };

        // Fixed and RAM disks always have media; removable and optical drives
        // must answer a volume query or they are an empty card reader /
        // unloaded disc. Mapped drives are never queried, not even for their
        // icon: on an unreachable server that blocks for tens of seconds.
        let volume = if remote {
            None
        } else if drive_type == DRIVE_FIXED || drive_type == DRIVE_RAMDISK {
            unsafe { drive_volume(&root) }
        } else {
            match unsafe { drive_volume(&root) } {
                Some(volume) => Some(volume),
                None => continue,
            }
        };
        let label = volume.as_ref().map(|(label, _)| label.as_str());
        let icon_key = drive_icon_key(&root, volume.as_ref().map(|(_, serial)| *serial));

        drives.push(DockExtra {
            id: format!("drive:{}", letter),
            kind: "drive".into(),
            name: drive_display_name(label, unc.as_deref(), drive_type, letter),
            path: root.clone(),
            icon: cached_icon(&icon_key, || unsafe {
                if remote {
                    stock_icon(SIID_DRIVENET)
                } else {
                    file_icon(&root)
                }
            }),
            removable: drive_type == DRIVE_REMOVABLE || drive_type == DRIVE_CDROM,
            full: false,
        });
    }
    drives
}

/// The folder may not exist: checking it here would block when it was moved to
/// a network share that is off.
unsafe fn known_folder_path(folder: &GUID) -> Option<String> {
    use windows::Win32::System::Com::CoTaskMemFree;
    let path = SHGetKnownFolderPath(folder, KF_FLAG_DONT_VERIFY, None).ok()?;
    let result = path.to_string().ok();
    CoTaskMemFree(Some(path.0 as *const core::ffi::c_void));
    result.filter(|p| !p.is_empty())
}

/// A dead network path would stall `is_dir` for seconds on every poll, so only
/// local folders are existence-checked; network folders are trusted.
fn folder_exists(path: &str) -> bool {
    is_remote_path(path) || std::path::Path::new(path).is_dir()
}

fn list_known_folders(enabled: &[String]) -> Vec<DockExtra> {
    KNOWN_FOLDERS
        .iter()
        .filter(|(id, _, _)| enabled.iter().any(|e| e == id))
        .filter_map(|(id, name, folder)| {
            let path = unsafe { known_folder_path(folder) }.filter(|path| folder_exists(path))?;
            Some(DockExtra {
                id: format!("folder:{}", id),
                kind: "folder".into(),
                name: name.to_string(),
                icon: icon_for_path(&path),
                path,
                removable: false,
                full: false,
            })
        })
        .collect()
}

fn parse_custom_folders(raw: &str) -> Vec<CustomFolder> {
    serde_json::from_str::<Vec<CustomFolder>>(raw).unwrap_or_default()
}

fn list_custom_folders(raw: &str) -> Vec<DockExtra> {
    parse_custom_folders(raw)
        .into_iter()
        .filter(|folder| folder_exists(&folder.path))
        .map(|folder| DockExtra {
            id: format!("custom:{}", folder.path.to_lowercase()),
            kind: "custom".into(),
            name: folder.name,
            icon: icon_for_path(&folder.path),
            path: folder.path,
            removable: false,
            full: false,
        })
        .collect()
}

/// Drive letters hidden from the extras, e.g. "D,E". Hidden rather than shown
/// letters are stored, so a newly connected drive appears by default.
fn parse_hidden_drives(raw: &str) -> Vec<char> {
    raw.split(',')
        .map(str::trim)
        .filter(|letter| letter.len() == 1)
        .filter_map(|letter| letter.chars().next())
        .filter(char::is_ascii_alphabetic)
        .map(|letter| letter.to_ascii_uppercase())
        .collect()
}

fn drive_letter(extra: &DockExtra) -> Option<char> {
    extra.id.strip_prefix("drive:")?.chars().next()
}

fn parse_enabled_folders(raw: &str) -> Vec<String> {
    raw.split(',')
        .map(|id| id.trim().to_lowercase())
        .filter(|id| !id.is_empty())
        .collect()
}

struct RecycleBinState {
    full: bool,
    checked_ms: i64,
}

static RECYCLE_BIN_STATE: OnceLock<Mutex<RecycleBinState>> = OnceLock::new();

/// Uncached query: `None` when the shell call fails.
fn query_recycle_bin_has_items() -> Option<bool> {
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};
    let mut info = SHQUERYRBINFO {
        cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
        ..Default::default()
    };
    unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }
        .ok()
        .map(|_| info.i64NumItems > 0)
}

/// Whether the bin holds anything, refreshed at most once per dock poll
/// (10 s; 9 s here so timer jitter doesn't skip one): the query scans every
/// volume. A failed query isn't cached and keeps the last known state.
fn recycle_bin_full() -> bool {
    let state = RECYCLE_BIN_STATE.get_or_init(|| {
        Mutex::new(RecycleBinState {
            full: false,
            checked_ms: 0,
        })
    });
    if let Ok(guard) = state.lock() {
        if crate::utils::get_now_ms() - guard.checked_ms < 9_000 {
            return guard.full;
        }
    }
    let Some(full) = query_recycle_bin_has_items() else {
        return state.lock().map(|guard| guard.full).unwrap_or(false);
    };
    if let Ok(mut guard) = state.lock() {
        guard.full = full;
        guard.checked_ms = crate::utils::get_now_ms();
    }
    full
}

fn recycle_bin_extra() -> DockExtra {
    let full = recycle_bin_full();
    DockExtra {
        id: "recycle-bin".into(),
        kind: "recycle-bin".into(),
        name: "Recycle Bin".into(),
        path: "shell:RecycleBinFolder".into(),
        icon: recycle_bin_icon(full),
        removable: false,
        full,
    }
}

#[tauri::command]
pub async fn get_dock_extras(app: AppHandle) -> Vec<DockExtra> {
    let position =
        get_setting_str(&app, "bloom-dock-extras-position").unwrap_or_else(|| "off".into());
    if position != "left" && position != "right" {
        return Vec::new();
    }
    let drives_enabled = get_setting_str(&app, "bloom-dock-extras-drives")
        .unwrap_or_else(|| "true".into())
        != "false";
    let bin_enabled = get_setting_str(&app, "bloom-dock-extras-recycle-bin")
        .unwrap_or_else(|| "true".into())
        != "false";
    let hidden_drives = parse_hidden_drives(
        &get_setting_str(&app, "bloom-dock-extras-hidden-drives").unwrap_or_default(),
    );
    let folders =
        get_setting_str(&app, "bloom-dock-extras-folders").unwrap_or_else(|| "downloads".into());
    let custom =
        get_setting_str(&app, "bloom-dock-extras-custom-folders").unwrap_or_else(|| "[]".into());

    tauri::async_runtime::spawn_blocking(move || {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
        // WIC (used to encode the extracted icons) needs a COM apartment on
        // this worker thread, same as the app-icon command's thread.
        let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };

        let mut extras = Vec::new();
        if drives_enabled {
            extras.extend(
                list_drives().into_iter().filter(|drive| {
                    drive_letter(drive).is_none_or(|l| !hidden_drives.contains(&l))
                }),
            );
        }
        extras.extend(list_known_folders(&parse_enabled_folders(&folders)));
        extras.extend(list_custom_folders(&custom));
        if bin_enabled {
            extras.push(recycle_bin_extra());
        }

        if com_initialized {
            unsafe { CoUninitialize() };
        }
        extras
    })
    .await
    .unwrap_or_default()
}

/// Every connected drive, hidden or not, for the drive picker in Settings.
#[tauri::command]
pub async fn get_dock_drives() -> Vec<DockExtra> {
    tauri::async_runtime::spawn_blocking(|| {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
        // WIC encodes the drive icons, as in get_dock_extras.
        let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
        let drives = list_drives();
        if com_initialized {
            unsafe { CoUninitialize() };
        }
        drives
    })
    .await
    .unwrap_or_default()
}

fn shell_execute(file: &str, params: Option<&str>, verb: &str) -> Result<(), String> {
    use windows::Win32::UI::Shell::ShellExecuteW;
    let file_wide = to_wide(file);
    let verb_wide = to_wide(verb);
    let params_wide = params.map(to_wide);
    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(verb_wide.as_ptr()),
            PCWSTR(file_wide.as_ptr()),
            params_wide
                .as_ref()
                .map_or(PCWSTR::null(), |p| PCWSTR(p.as_ptr())),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if result.0 as usize <= 32 {
        return Err(format!("Could not open {}", file));
    }
    Ok(())
}

#[tauri::command]
pub async fn open_dock_extra(kind: String, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if kind == "recycle-bin" {
            shell_execute("explorer.exe", Some("shell:RecycleBinFolder"), "open")
        } else {
            shell_execute(&path, None, "open")
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

const MAX_FOLDER_ENTRIES: usize = 20;
const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;

#[derive(Clone, Serialize)]
pub struct FolderEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub icon: Option<String>,
}

fn is_hidden_entry(name: &str, attributes: u32) -> bool {
    attributes & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM) != 0
        || name.eq_ignore_ascii_case("desktop.ini")
}

fn normalize_folder_path(path: &str) -> String {
    path.trim_end_matches(['\\', '/']).to_lowercase()
}

/// The command only lists folders the Dock itself shows (known or custom
/// extras), compared as written: the frontend hands back the extra's own path.
fn is_allowed_folder(requested: &str, allowed: &[String]) -> bool {
    let requested = normalize_folder_path(requested);
    !requested.is_empty()
        && allowed
            .iter()
            .any(|path| normalize_folder_path(path) == requested)
}

/// Direct children only (nothing is followed), without icons: extracting an icon
/// per entry is the slow part, so it waits until the list has been cut down.
fn collect_folder_entries(path: &str) -> Result<Vec<(FolderEntry, std::time::SystemTime)>, String> {
    use std::os::windows::fs::MetadataExt;
    let canonical = std::fs::canonicalize(path).map_err(|_| "Could not read folder".to_string())?;
    if !canonical.is_dir() {
        return Err("Could not read folder".to_string());
    }
    let base = std::path::Path::new(path);
    let entries = std::fs::read_dir(&canonical).map_err(|_| "Could not read folder".to_string())?;
    Ok(entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let metadata = entry.metadata().ok()?;
            if is_hidden_entry(&name, metadata.file_attributes()) {
                return None;
            }
            let modified = metadata.modified().unwrap_or(std::time::UNIX_EPOCH);
            Some((
                FolderEntry {
                    path: base.join(&name).to_string_lossy().into_owned(),
                    name,
                    is_dir: metadata.is_dir(),
                    icon: None,
                },
                modified,
            ))
        })
        .collect())
}

/// Newest first, cut to `limit` (never more than `MAX_FOLDER_ENTRIES`).
fn sort_and_cap(
    mut entries: Vec<(FolderEntry, std::time::SystemTime)>,
    limit: usize,
) -> Vec<FolderEntry> {
    entries.sort_by_key(|(_, modified)| std::cmp::Reverse(*modified));
    entries
        .into_iter()
        .take(limit.min(MAX_FOLDER_ENTRIES))
        .map(|(entry, _)| entry)
        .collect()
}

#[tauri::command]
pub async fn list_folder_entries(
    app: AppHandle,
    path: String,
    limit: usize,
) -> Result<Vec<FolderEntry>, String> {
    let custom =
        get_setting_str(&app, "bloom-dock-extras-custom-folders").unwrap_or_else(|| "[]".into());
    tauri::async_runtime::spawn_blocking(move || {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
        let mut allowed: Vec<String> = KNOWN_FOLDERS
            .iter()
            .filter_map(|(_, _, folder)| unsafe { known_folder_path(folder) })
            .collect();
        allowed.extend(parse_custom_folders(&custom).into_iter().map(|f| f.path));
        if !is_allowed_folder(&path, &allowed) {
            return Err("Could not read folder".to_string());
        }

        let mut entries = sort_and_cap(collect_folder_entries(&path)?, limit);
        // WIC (icon encoding) needs a COM apartment on this worker thread.
        let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
        for entry in &mut entries {
            // Not cached: the folder's files change, and the cache has no limit.
            // By what they look like, since most files of a folder share theirs.
            entry.icon = unsafe { file_icon(&entry.path) }
                .map(|png| crate::assets::keep_png(crate::assets::Kind::Live, png.clone(), png));
        }
        if com_initialized {
            unsafe { CoUninitialize() };
        }
        Ok(entries)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ejects a drive the same way Explorer's context menu does: the "Eject" verb
/// on the drive's `FolderItem` (CSIDL 17 = This PC). `ShellExecuteW` has no
/// usable "eject" verb for drives, and Shell.Application is an in-proc
/// Apartment-threaded server, so this must run on a fresh STA thread — a
/// blocking-pool thread may already be MTA from other commands.
fn eject_drive_on_sta_thread(root: String) -> Result<(), String> {
    let failure = root.clone();
    std::thread::spawn(move || {
        use windows::core::BSTR;
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_APARTMENTTHREADED,
        };
        use windows::Win32::System::Variant::VARIANT;
        use windows::Win32::UI::Shell::{Folder, FolderItem, IShellDispatch, Shell};

        let com_initialized = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok() };
        let result = unsafe {
            (|| -> windows::core::Result<()> {
                let shell: IShellDispatch = CoCreateInstance(&Shell, None, CLSCTX_ALL)?;
                let drives: Folder = shell.NameSpace(&VARIANT::from(17i32))?;
                let item: FolderItem =
                    drives.ParseName(&BSTR::from(root.trim_end_matches('\\')))?;
                item.InvokeVerb(&VARIANT::from("Eject"))
            })()
        };
        if com_initialized {
            unsafe { CoUninitialize() };
        }
        result.map_err(|error| {
            crate::errors::from_hresult(error.code(), format!("Could not eject {root}"))
        })
    })
    .join()
    .unwrap_or_else(|_| Err(format!("Could not eject {}", failure)))
}

/// Whether there is something in the drive.
fn is_mounted(root: &str) -> bool {
    use windows::Win32::Storage::FileSystem::GetVolumeInformationW;
    let root = to_wide(root);
    unsafe { GetVolumeInformationW(PCWSTR(root.as_ptr()), None, None, None, None, None).is_ok() }
}

/// Whether a program has something of the drive open: then Windows doesn't lend
/// it whole. Only drives that can be taken out are asked, and nothing is written.
fn is_drive_in_use(root: &str) -> bool {
    use windows::Win32::Foundation::{CloseHandle, GENERIC_READ, GENERIC_WRITE};
    use windows::Win32::Storage::FileSystem::{
        CreateFileW, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows::Win32::System::IO::DeviceIoControl;
    const FSCTL_LOCK_VOLUME: u32 = 0x0009_0018;
    let volume = to_wide(&format!("\\\\.\\{}", root.trim_end_matches('\\')));
    unsafe {
        let Ok(handle) = CreateFileW(
            PCWSTR(volume.as_ptr()),
            GENERIC_READ.0 | GENERIC_WRITE.0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        ) else {
            return false;
        };
        // Closing the handle gives the drive back.
        let locked = DeviceIoControl(handle, FSCTL_LOCK_VOLUME, None, 0, None, 0, None, None);
        let _ = CloseHandle(handle);
        locked.is_err()
    }
}

/// How long a drive has to go away. Windows writes what was left to it first.
const EJECT_WAIT: std::time::Duration = std::time::Duration::from_secs(5);

/// The "Eject" verb says nothing when a program holds the drive: it just stays.
fn wait_until_ejected(root: &str) -> Result<(), String> {
    let started = std::time::Instant::now();
    while is_mounted(root) {
        if started.elapsed() >= EJECT_WAIT {
            return if is_drive_in_use(root) {
                Err(crate::errors::coded(crate::errors::IN_USE, root))
            } else {
                Ok(())
            };
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    Ok(())
}

#[tauri::command]
pub async fn eject_dock_extra(path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !std::path::Path::new(&path)
            .try_exists()
            .unwrap_or_else(|_| is_mounted(&path))
        {
            return Err(crate::errors::coded(crate::errors::NOT_FOUND, path));
        }
        eject_drive_on_sta_thread(path.clone())
            .or_else(|error| shell_execute(&path, None, "eject").map_err(|_| error))?;
        wait_until_ejected(&path)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// ERROR_CANCELLED means the user dismissed Windows' confirmation dialog, which
/// is not worth an error toast. Any other failure is a real error.
fn map_empty_bin_hresult(hr: windows::core::HRESULT) -> Result<(), String> {
    use windows::Win32::Foundation::ERROR_CANCELLED;
    if hr.is_ok() || hr == windows::core::HRESULT::from_win32(ERROR_CANCELLED.0) {
        return Ok(());
    }
    Err(crate::errors::from_hresult(
        hr,
        "Could not empty the Recycle Bin",
    ))
}

/// `SHEmptyRecycleBinW` shows shell UI, so like the eject it runs on a fresh
/// STA thread: a blocking-pool thread may already be MTA from other commands.
/// `owner` is the Dock's HWND as an integer (0 = none): with an owner the
/// confirmation dialog opens in front instead of behind the non-activatable Dock.
fn empty_recycle_bin_on_sta_thread(owner: isize) -> Result<(), String> {
    std::thread::spawn(move || {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::System::Com::{
            CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
        };
        use windows::Win32::UI::Shell::SHEmptyRecycleBinW;

        let owner = (owner != 0).then_some(HWND(owner as *mut _));
        let com_initialized = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok() };
        // Flags 0: Windows shows its own confirmation dialog.
        let hr = match unsafe { SHEmptyRecycleBinW(owner, PCWSTR::null(), 0) } {
            Ok(()) => windows::core::HRESULT(0),
            Err(e) => e.code(),
        };
        if com_initialized {
            unsafe { CoUninitialize() };
        }
        map_empty_bin_hresult(hr)
    })
    .join()
    .unwrap_or_else(|_| Err("Could not empty the Recycle Bin".to_string()))
}

#[tauri::command]
pub async fn empty_recycle_bin(window: tauri::WebviewWindow) -> Result<(), String> {
    let owner = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || {
        // SHEmptyRecycleBinW fails on an already-empty bin; nothing to do then.
        let result = if query_recycle_bin_has_items() == Some(false) {
            Ok(())
        } else {
            empty_recycle_bin_on_sta_thread(owner)
        };
        // Drop the cached "full" state so the next poll redraws the icon.
        if let Some(state) = RECYCLE_BIN_STATE.get() {
            if let Ok(mut guard) = state.lock() {
                guard.checked_ms = 0;
            }
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_drive_name_from_label_or_fallback() {
        assert_eq!(
            drive_display_name(Some("Windows"), None, DRIVE_FIXED, 'C'),
            "Windows (C:)"
        );
        assert_eq!(
            drive_display_name(Some(""), None, DRIVE_REMOVABLE, 'E'),
            "Removable Disk (E:)"
        );
        assert_eq!(
            drive_display_name(None, None, DRIVE_CDROM, 'D'),
            "DVD Drive (D:)"
        );
    }

    #[test]
    fn parses_hidden_drive_letters() {
        assert_eq!(parse_hidden_drives(""), Vec::<char>::new());
        assert_eq!(parse_hidden_drives("d, E,,c"), vec!['D', 'E', 'C']);
        // Anything but a single letter is ignored.
        assert_eq!(parse_hidden_drives("D:,EF,1,z"), vec!['Z']);
    }

    #[test]
    fn names_remote_drive_after_its_share() {
        assert_eq!(
            drive_display_name(None, Some("\\\\server\\projects"), DRIVE_REMOTE, 'Z'),
            "projects (Z:)"
        );
        assert_eq!(
            drive_display_name(
                Some("Games"),
                Some("\\\\server\\projects"),
                DRIVE_REMOTE,
                'Z'
            ),
            "Games (Z:)"
        );
    }

    #[test]
    fn drive_icon_key_changes_with_the_volume() {
        assert_eq!(drive_icon_key("E:\\", None), "E:\\");
        assert_ne!(
            drive_icon_key("E:\\", Some(0x1234)),
            drive_icon_key("E:\\", Some(0x5678))
        );
    }

    #[test]
    fn unc_paths_are_remote() {
        assert!(is_remote_path("\\\\server\\share\\x"));
        assert!(!is_remote_path("relative\\folder"));
        assert!(!is_remote_path(""));
    }

    #[test]
    fn a_network_folder_whose_server_is_off_does_not_hold_the_dock() {
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let started = std::time::Instant::now();
        // 192.0.2.1 is reserved for examples: nothing ever answers there.
        let extras = list_custom_folders(r#"[{"name":"Shared","path":"\\\\192.0.2.1\\shared"}]"#);
        assert!(started.elapsed() < std::time::Duration::from_secs(5));
        assert_eq!(extras.len(), 1);
        assert!(extras[0].icon.is_some());
    }

    #[test]
    fn parses_enabled_folders_loosely() {
        assert_eq!(
            parse_enabled_folders("Downloads, documents ,pictures"),
            vec!["downloads", "documents", "pictures"]
        );
        assert!(parse_enabled_folders("").is_empty());
    }

    #[test]
    fn empty_bin_result_accepts_ok_and_cancel() {
        use windows::Win32::Foundation::{ERROR_CANCELLED, E_FAIL, E_UNEXPECTED, S_OK};
        assert_eq!(map_empty_bin_hresult(S_OK), Ok(()));
        // The user cancelled Windows' confirmation dialog (0x800704C7).
        assert_eq!(
            map_empty_bin_hresult(windows::core::HRESULT::from_win32(ERROR_CANCELLED.0)),
            Ok(())
        );
        assert!(map_empty_bin_hresult(E_UNEXPECTED).is_err());
        assert!(map_empty_bin_hresult(E_FAIL).is_err());
    }

    #[test]
    fn parses_custom_folders_and_rejects_junk() {
        let folders = parse_custom_folders(r#"[{"name":"Projects","path":"D:\\Projects"}]"#);
        assert_eq!(
            folders,
            vec![CustomFolder {
                name: "Projects".into(),
                path: "D:\\Projects".into()
            }]
        );
        assert!(parse_custom_folders("not json").is_empty());
        assert!(parse_custom_folders("[{\"name\":\"x\"}]").is_empty());
    }

    fn temp_folder(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "bloom-folder-test-{}-{}-{}",
            tag,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn lists_newest_first_and_caps_limit() {
        use std::time::{Duration, UNIX_EPOCH};
        let dir = temp_folder("list");
        for i in 0..25u64 {
            let file = std::fs::File::create(dir.join(format!("file{:02}.txt", i))).unwrap();
            file.set_modified(UNIX_EPOCH + Duration::from_secs(1_000_000 + i * 60))
                .unwrap();
        }
        let entries = collect_folder_entries(&dir.to_string_lossy());
        let _ = std::fs::remove_dir_all(&dir);
        let result = sort_and_cap(entries.unwrap(), 100);
        assert_eq!(result.len(), MAX_FOLDER_ENTRIES);
        assert_eq!(result[0].name, "file24.txt");
        assert_eq!(result[19].name, "file05.txt");
        assert!(!result[0].is_dir);
        assert!(result[0].icon.is_none());
    }

    #[test]
    fn sort_and_cap_respects_smaller_limit() {
        use std::time::{Duration, UNIX_EPOCH};
        let entry = |name: &str, secs: u64| {
            (
                FolderEntry {
                    name: name.into(),
                    path: name.into(),
                    is_dir: false,
                    icon: None,
                },
                UNIX_EPOCH + Duration::from_secs(secs),
            )
        };
        let sorted = sort_and_cap(vec![entry("a", 1), entry("c", 3), entry("b", 2)], 2);
        let names: Vec<_> = sorted.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, vec!["c", "b"]);
    }

    #[test]
    fn skips_hidden_system_and_desktop_ini() {
        assert!(is_hidden_entry("Desktop.INI", 0));
        assert!(is_hidden_entry("a.txt", 0x2));
        assert!(is_hidden_entry("a.txt", 0x4));
        assert!(!is_hidden_entry("a.txt", 0x20));

        let dir = temp_folder("hidden");
        std::fs::write(dir.join("visible.txt"), "x").unwrap();
        std::fs::write(dir.join("desktop.ini"), "x").unwrap();
        std::fs::create_dir(dir.join("sub")).unwrap();
        let entries = collect_folder_entries(&dir.to_string_lossy());
        let _ = std::fs::remove_dir_all(&dir);
        let mut names: Vec<_> = entries
            .unwrap()
            .into_iter()
            .map(|(e, _)| (e.name, e.is_dir))
            .collect();
        names.sort();
        assert_eq!(
            names,
            vec![
                ("sub".to_string(), true),
                ("visible.txt".to_string(), false)
            ]
        );
    }

    #[test]
    fn missing_folder_is_err() {
        let missing = std::env::temp_dir().join("bloom-folder-test-does-not-exist-xyz");
        assert!(collect_folder_entries(&missing.to_string_lossy()).is_err());
        // A file is not a folder.
        let dir = temp_folder("file");
        let file = dir.join("a.txt");
        std::fs::write(&file, "x").unwrap();
        let result = collect_folder_entries(&file.to_string_lossy());
        let _ = std::fs::remove_dir_all(&dir);
        assert!(result.is_err());
    }

    #[test]
    fn only_dock_folders_are_allowed() {
        let allowed = vec![
            r"C:\Users\a\Downloads".to_string(),
            r"D:\Projects\".to_string(),
        ];
        assert!(is_allowed_folder(r"c:\users\A\downloads\", &allowed));
        assert!(is_allowed_folder(r"D:\Projects", &allowed));
        assert!(!is_allowed_folder(r"C:\Windows", &allowed));
        assert!(!is_allowed_folder(r"C:\Users\a\Downloads\..\..", &allowed));
        assert!(!is_allowed_folder("", &allowed));
    }
}
