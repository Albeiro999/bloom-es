//! Bloom Search: the global shortcut that opens it, the keyboard focus it needs,
//! and the file names it looks through.

use serde::Serialize;
use std::collections::{HashSet, VecDeque};
use std::ffi::c_void;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Condvar, LazyLock, Mutex, MutexGuard, PoisonError, RwLock};
use std::time::{Duration, Instant, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows::core::{GUID, HSTRING};
use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, WAIT_OBJECT_0, WPARAM};
use windows::Win32::Globalization::{NormalizationC, NormalizationD, NormalizeString, NORM_FORM};
use windows::Win32::Storage::FileSystem::{
    FindCloseChangeNotification, FindFirstChangeNotificationW, FILE_ATTRIBUTE_HIDDEN,
    FILE_ATTRIBUTE_RECALL_ON_OPEN, FILE_ATTRIBUTE_SYSTEM, FILE_NOTIFY_CHANGE_DIR_NAME,
    FILE_NOTIFY_CHANGE_FILE_NAME,
};
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::System::Threading::{GetCurrentThreadId, WaitForSingleObject};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
    MOD_SHIFT, MOD_WIN, VK_F1, VK_SPACE, VK_TAB,
};
use windows::Win32::UI::Shell::Common::ITEMIDLIST;
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Music, FOLDERID_Pictures,
    FOLDERID_Videos, SHGetKnownFolderPath, SHOpenFolderAndSelectItems, SHParseDisplayName,
    SHQueryUserNotificationState, KF_FLAG_DEFAULT, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetMessageW, IsWindow, IsWindowVisible, PeekMessageW, PostThreadMessageW,
    SetForegroundWindow, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY, WS_EX_NOACTIVATE,
};

use crate::clipboard_history::last_real_window;
use crate::state::{DOCK_HWND, MAIN_HWND, ONBOARDING_ACTIVE, OVERLAY_HWND};
use crate::utils::{get_setting_str, set_click_through, update_window_ex_style};

const MAX_RESULTS: usize = 200;
const MAX_TOKENS: usize = 8;
/// Largest number of file names kept in memory at once.
const MAX_ENTRIES: usize = 60_000;
/// How many levels of folders are read, the user's own folder included.
const MAX_DEPTH: usize = 8;
/// Names older than this are read again. Sooner when Windows says that one
/// changed, but not over and over while some program keeps writing files.
const REFRESH_AFTER: Duration = Duration::from_secs(5 * 60);
const REFRESH_PAUSE: Duration = Duration::from_secs(10);
const FREE_AFTER: Duration = Duration::from_secs(10 * 60);
/// How long a search waits for the first read before it answers with what there is.
const FIRST_WAIT: Duration = Duration::from_millis(250);

/// The folders the user added to the search: a JSON list of paths.
const EXTRA_ROOTS_KEY: &str = "bloom-search-extra-roots";
/// How long those folders have to answer.
const EXTRA_WAIT: Duration = Duration::from_secs(2);

/// How often the first read hands over what it has found.
const SHARE_EVERY: Duration = Duration::from_millis(50);

const HOTKEY_ID: i32 = 1;
/// Posted to the hotkey thread to tell it that a job is waiting.
const WAKE: u32 = WM_APP + 1;

#[derive(Clone, Serialize)]
pub struct FileHit {
    pub path: String,
    pub name: String,
    /// Folder it is in, for display.
    pub folder: String,
    pub is_dir: bool,
    /// Milliseconds since 1970; 0 when unknown.
    pub modified: u64,
}

/// Turns `alt+space`, `ctrl+shift+k`, `win+f2` and the like into (modifiers, key):
/// a letter, a digit, F1 to F12, the space bar or Tab. Returns None for anything
/// else, including a shortcut without a modifier or one that writes a capital.
pub(crate) fn parse_hotkey(text: &str) -> Option<(HOT_KEY_MODIFIERS, u32)> {
    let mut modifiers = HOT_KEY_MODIFIERS(0);
    let mut key = None;
    for part in text.split('+') {
        match part.trim().to_ascii_lowercase().as_str() {
            "alt" => modifiers |= MOD_ALT,
            "ctrl" => modifiers |= MOD_CONTROL,
            "shift" => modifiers |= MOD_SHIFT,
            "win" => modifiers |= MOD_WIN,
            name if key.is_none() => key = Some(virtual_key(name)?),
            _ => return None,
        }
    }
    let key = key?;
    let writes = modifiers == MOD_SHIFT && key != u32::from(VK_SPACE.0);
    (modifiers.0 != 0 && !writes).then_some((modifiers, key))
}

fn virtual_key(name: &str) -> Option<u32> {
    match name.as_bytes() {
        b"space" => Some(u32::from(VK_SPACE.0)),
        b"tab" => Some(u32::from(VK_TAB.0)),
        // Windows numbers these keys like their capital letter or digit.
        [key] if key.is_ascii_alphanumeric() => Some(u32::from(key.to_ascii_uppercase())),
        [b'f', number @ ..] if number[0] != b'0' => {
            let number: u32 = std::str::from_utf8(number).ok()?.parse().ok()?;
            (1..=12)
                .contains(&number)
                .then(|| u32::from(VK_F1.0) + number - 1)
        }
        _ => None,
    }
}

/// The shortcut to register from now on, or None for no shortcut.
struct HotkeyJob {
    shortcut: Option<(HOT_KEY_MODIFIERS, u32)>,
    reply: Sender<Result<(), String>>,
}

/// The thread that owns the registered shortcut, started the first time the
/// search is on and kept for the life of the app.
struct HotkeyThread {
    jobs: Sender<HotkeyJob>,
    id: u32,
}

static HOTKEY: Mutex<Option<HotkeyThread>> = Mutex::new(None);
/// The window that had the keyboard before Bloom Search took it.
static PREVIOUS_FOREGROUND: AtomicIsize = AtomicIsize::new(0);
static SEARCH_OPEN: AtomicBool = AtomicBool::new(false);

/// Registers the shortcut in `bloom-search-hotkey` while `bloom-search-enabled` is on.
/// Errors: "in-use" when another program holds the shortcut, "invalid" when the
/// text is not a shortcut Bloom understands, "unavailable" when the shortcut
/// thread does not answer. The previous shortcut is always removed first.
#[tauri::command(async)]
pub fn apply_search_hotkey(app: AppHandle) -> Result<(), String> {
    // Held to the end: of two changes in a row, the last one has to win.
    let mut thread = HOTKEY.lock().unwrap_or_else(PoisonError::into_inner);
    let enabled = get_setting_str(&app, "bloom-search-enabled").as_deref() == Some("true");
    if thread.is_none() {
        if !enabled {
            return Ok(());
        }
        *thread = start_hotkey_thread(&app);
    }
    let thread = thread.as_ref().ok_or("unavailable")?;
    let shortcut = if enabled {
        let text = get_setting_str(&app, "bloom-search-hotkey");
        parse_hotkey(text.as_deref().unwrap_or("alt+space"))
    } else {
        None
    };
    let (reply, answer) = mpsc::channel();
    thread
        .jobs
        .send(HotkeyJob { shortcut, reply })
        .map_err(|_| "unavailable")?;
    unsafe { PostThreadMessageW(thread.id, WAKE, WPARAM(0), LPARAM(0)) }
        .map_err(|_| "unavailable")?;
    let result = answer
        .recv_timeout(Duration::from_secs(2))
        .unwrap_or_else(|_| Err("unavailable".to_string()));
    if enabled && shortcut.is_none() {
        return Err("invalid".to_string());
    }
    result
}

fn start_hotkey_thread(app: &AppHandle) -> Option<HotkeyThread> {
    let (jobs, waiting) = mpsc::channel();
    let (ready, started) = mpsc::channel();
    let app = app.clone();
    std::thread::Builder::new()
        .name("bloom-search-hotkey".into())
        .spawn(move || hotkey_thread(&app, waiting, ready))
        .ok()?;
    let id = started.recv_timeout(Duration::from_secs(2)).ok()?;
    Some(HotkeyThread { jobs, id })
}

/// Owns the message queue where WM_HOTKEY arrives. Registration happens here
/// because a hotkey belongs to the thread that registered it.
fn hotkey_thread(app: &AppHandle, jobs: Receiver<HotkeyJob>, ready: Sender<u32>) {
    let mut registered = false;
    let mut msg = MSG::default();
    unsafe {
        // Creates this thread's message queue before anything posts to it.
        let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
        let _ = ready.send(GetCurrentThreadId());
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            if msg.message == WM_HOTKEY {
                open_search(app);
            } else if msg.message == WAKE {
                for job in jobs.try_iter() {
                    let answer = register(job.shortcut, &mut registered);
                    let _ = job.reply.send(answer);
                }
            }
        }
    }
}

fn register(
    shortcut: Option<(HOT_KEY_MODIFIERS, u32)>,
    registered: &mut bool,
) -> Result<(), String> {
    // The old one goes first, so a new one that fails leaves none behind.
    if std::mem::take(registered) {
        let _ = unsafe { UnregisterHotKey(None, HOTKEY_ID) };
    }
    let Some((modifiers, key)) = shortcut else {
        return Ok(());
    };
    // It parsed, so the only realistic failure is another program holding it.
    unsafe { RegisterHotKey(None, HOTKEY_ID, modifiers | MOD_NOREPEAT, key) }
        .map_err(|_| "in-use".to_string())?;
    *registered = true;
    Ok(())
}

/// Opens the search, or closes it when it is open: what the shortcut does.
pub(crate) fn open_search(app: &AppHandle) {
    ask_for_search(app, "search-open");
}

/// The same from the Windows key on its own (`bloom-search-win-key`).
pub(crate) fn open_search_from_win_key(app: &AppHandle) {
    ask_for_search(app, "open-search");
}

fn ask_for_search(app: &AppHandle, event: &'static str) {
    // A game that owns the screen is minimised by any window that takes the
    // keyboard, and a screen capture needs Bloom out of the way until it ends.
    let game = unsafe { SHQueryUserNotificationState() }
        .is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN);
    if game || !crate::services::dock_popup_allowed() {
        return;
    }
    // Alt goes up with no other key seen by the window in front, which would
    // take it as a request for its menu. An unassigned key in between prevents it.
    crate::services::send_start_menu_mask();
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let Some(main) = handle.get_webview_window("main") else {
            return;
        };
        let _ = main.show();
        take_keyboard(&main);
        read_ahead(&handle);
        let _ = handle.emit_to("main", event, ());
    });
}

/// Whose keyboard it is: the window in front or, when that is one of Bloom's
/// surfaces, the program below. The welcome is the exception, it uses the keys.
fn keyboard_owner() -> HWND {
    let front = unsafe { GetForegroundWindow() };
    let is = |cell: &AtomicIsize| cell.load(Ordering::Relaxed) == front.0 as isize;
    let welcome = is(&OVERLAY_HWND) && ONBOARDING_ACTIVE.load(Ordering::Relaxed);
    if !welcome && [&MAIN_HWND, &DOCK_HWND, &OVERLAY_HWND].into_iter().any(is) {
        return unsafe { last_real_window() }.unwrap_or_default();
    }
    front
}

/// Lets the Island take the keyboard, which it otherwise never does, and
/// remembers who had it.
pub(crate) fn take_keyboard(main: &WebviewWindow) {
    let Ok(hwnd) = main.hwnd() else {
        return;
    };
    // The shortcut that closes the search comes here too: the Island has the
    // keyboard then, and who had it before is already known.
    let open = SEARCH_OPEN.swap(true, Ordering::Relaxed);
    if !open || unsafe { GetForegroundWindow() } != hwnd {
        PREVIOUS_FOREGROUND.store(keyboard_owner().0 as isize, Ordering::Relaxed);
    }
    update_window_ex_style(hwnd, |style| style & !WS_EX_NOACTIVATE.0);
    set_click_through(hwnd, false);
    let _ = unsafe { SetForegroundWindow(hwnd) };
    // Nothing more to do when that worked; otherwise Tauri tries harder.
    let _ = main.set_focus();
}

/// `active`: the search was opened with the mouse, so give the Island the
/// keyboard. Otherwise it closed, or a panel with a field did; `restore` hands
/// the keyboard back to the window that had it, if it is still there and nobody
/// else took it meanwhile.
#[tauri::command]
pub fn search_focus(app: AppHandle, active: bool, restore: bool) {
    let Some(main) = app.get_webview_window("main") else {
        return;
    };
    if active {
        take_keyboard(&main);
        read_ahead(&app);
        return;
    }
    SEARCH_OPEN.store(false, Ordering::Relaxed);
    let Ok(hwnd) = main.hwnd() else {
        return;
    };
    update_window_ex_style(hwnd, |style| style | WS_EX_NOACTIVATE.0);
    // Not forgotten otherwise: emptying the bin closes the search, and gives
    // the keyboard back only once Windows has asked about it.
    if !restore {
        return;
    }
    let previous = match PREVIOUS_FOREGROUND.swap(0, Ordering::Relaxed) {
        // The field of a panel takes the keyboard without a note of who had it.
        0 => keyboard_owner(),
        previous => HWND(previous as *mut c_void),
    };
    unsafe {
        let front = GetForegroundWindow();
        if (front.is_invalid() || front == hwnd)
            && IsWindow(Some(previous)).as_bool()
            && IsWindowVisible(previous).as_bool()
        {
            let _ = SetForegroundWindow(previous);
        }
    }
}

/// `text` with its accents joined to their letters (`NormalizationC`) or apart
/// from them (`NormalizationD`).
fn normalized(text: &str, form: NORM_FORM) -> String {
    let wide: Vec<u16> = text.encode_utf16().collect();
    // No letter takes more than four units once taken apart.
    let mut out = vec![0u16; wide.len() * 4];
    let len = unsafe { NormalizeString(form, &wide, Some(&mut out)) };
    match usize::try_from(len) {
        Ok(len) if len > 0 => String::from_utf16_lossy(&out[..len]),
        _ => text.to_string(),
    }
}

fn is_accent(c: char) -> bool {
    ('\u{300}'..='\u{36f}').contains(&c)
}

/// Lowercase and without accents, as the interface does with what is typed.
pub(crate) fn fold(text: &str) -> String {
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }
    normalized(text, NormalizationD)
        .chars()
        .filter(|c| !is_accent(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

fn tokens(query: &str) -> Vec<String> {
    fold(query)
        .split_whitespace()
        .take(MAX_TOKENS)
        .map(str::to_string)
        .collect()
}

fn is_shortcut(name: &str) -> bool {
    Path::new(name)
        .extension()
        .is_some_and(|end| end.eq_ignore_ascii_case("lnk") || end.eq_ignore_ascii_case("url"))
}

/// The name as Explorer shows it: a shortcut without its ending. A file that
/// came from a Mac has its accents apart from their letters; here they join.
fn shown_name(name: &str) -> String {
    let name = if is_shortcut(name) {
        &name[..name.len() - 4]
    } else {
        name
    };
    if name.contains(is_accent) {
        normalized(name, NormalizationC)
    } else {
        name.to_string()
    }
}

/// Folders that programs fill and nobody looks in. One called "target" is that
/// only next to a project (`beside` is the folder both are in).
fn is_noise_folder(name: &str, beside: &Path) -> bool {
    match name.to_ascii_lowercase().as_str() {
        "node_modules" | "__pycache__" | "appdata" | "venv" => true,
        "target" => ["Cargo.toml", "pom.xml"]
            .iter()
            .any(|project| beside.join(project).exists()),
        _ => false,
    }
}

struct Entry {
    name: Box<str>,
    /// The shown name, folded.
    folded: Box<str>,
    is_dir: bool,
    modified: u64,
}

/// A folder and what is in it. The path is kept once for all its files.
struct Folder {
    path: PathBuf,
    entries: Vec<Entry>,
}

/// None for what nobody looks for: hidden and system files, links to other
/// folders, and the folders programs fill. Everything asked here came with the
/// listing, so files that live in the cloud are not opened or downloaded.
fn read_entry(folder: &Path, item: &std::fs::DirEntry, meta: &std::fs::Metadata) -> Option<Entry> {
    const HIDDEN: u32 = FILE_ATTRIBUTE_HIDDEN.0 | FILE_ATTRIBUTE_SYSTEM.0;
    // A name that is not valid text could not be asked for later.
    let name = item.file_name().into_string().ok()?;
    let is_dir = meta.is_dir();
    // `is_symlink` is true for links and junctions only. OneDrive's folders are
    // reparse points too, and those are the user's.
    if meta.file_attributes() & HIDDEN != 0
        || meta.is_symlink()
        || name.starts_with(['.', '$'])
        || (is_dir && is_noise_folder(&name, folder))
    {
        return None;
    }
    let modified = meta
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |since| since.as_millis() as u64);
    Some(Entry {
        folded: fold(&shown_name(&name)).into(),
        name: name.into(),
        is_dir,
        modified,
    })
}

/// Reads the folders level by level, all the roots at once: what is near the
/// top comes first, and one huge project cannot take the place of the other
/// folders. Stops after `cap` names.
fn walk(roots: Vec<PathBuf>, cap: usize, add: &mut dyn FnMut(Folder)) {
    let mut queue: VecDeque<(PathBuf, usize)> = roots.into_iter().map(|root| (root, 1)).collect();
    let mut room = cap;
    while let Some((path, depth)) = queue.pop_front() {
        let Ok(list) = std::fs::read_dir(&path) else {
            continue;
        };
        let mut entries = Vec::new();
        for item in list.flatten() {
            if entries.len() == room {
                break;
            }
            let Ok(meta) = item.metadata() else {
                continue;
            };
            let Some(entry) = read_entry(&path, &item, &meta) else {
                continue;
            };
            // Listing a folder that is not on the disk yet would fetch it.
            let is_here = meta.file_attributes() & FILE_ATTRIBUTE_RECALL_ON_OPEN.0 == 0;
            if entry.is_dir && is_here && depth < MAX_DEPTH {
                queue.push_back((item.path(), depth + 1));
            }
            entries.push(entry);
        }
        room -= entries.len();
        if !entries.is_empty() {
            entries.shrink_to_fit();
            add(Folder { path, entries });
        }
        if room == 0 {
            return;
        }
    }
}

/// Drops roots that sit inside another root, and duplicates, so a folder
/// redirected into OneDrive is read once.
fn outermost(roots: Vec<PathBuf>) -> Vec<PathBuf> {
    let keys: Vec<String> = roots
        .iter()
        .map(|r| r.to_string_lossy().to_lowercase())
        .collect();
    roots
        .into_iter()
        .enumerate()
        .filter(|(i, _)| {
            let key = &keys[*i];
            !keys.iter().enumerate().any(|(j, other)| {
                if other == key {
                    return j < *i;
                }
                // The root of a drive already ends in one.
                key.starts_with(&format!("{}\\", other.trim_end_matches('\\')))
            })
        })
        .map(|(_, root)| root)
        .collect()
}

fn known_folder(id: &GUID) -> Option<PathBuf> {
    unsafe {
        let raw = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let path = raw.to_string().ok();
        CoTaskMemFree(Some(raw.0 as *const c_void));
        path.map(PathBuf::from)
    }
}

/// The folders the user added, from the setting: whole paths only.
fn parse_extra_roots(setting: &str) -> Vec<PathBuf> {
    let paths: Vec<String> = serde_json::from_str(setting).unwrap_or_default();
    paths
        .iter()
        .map(|path| PathBuf::from(path.trim()))
        .filter(|path| path.is_absolute())
        .collect()
}

/// Those of `roots` that are there. Windows takes up to a minute to say that a
/// network drive is off: the ones that don't answer in time are left out until
/// the next read.
fn within_reach(roots: Vec<PathBuf>, wait: Duration) -> Vec<PathBuf> {
    let asked: Vec<_> = roots
        .into_iter()
        .map(|root| {
            let (answer, is_there) = mpsc::channel();
            let path = root.clone();
            std::thread::spawn(move || answer.send(path.is_dir()));
            (root, is_there)
        })
        .collect();
    let until = Instant::now() + wait;
    asked
        .into_iter()
        .filter(|(_, is_there)| {
            let left = until.saturating_duration_since(Instant::now());
            is_there.recv_timeout(left).unwrap_or(false)
        })
        .map(|(root, _)| root)
        .collect()
}

/// Desktop, Documents, Downloads, Pictures, Music, Videos and OneDrive, if
/// present, and the folders the user added.
fn known_roots(extra: &str) -> Vec<PathBuf> {
    let known = [
        FOLDERID_Desktop,
        FOLDERID_Documents,
        FOLDERID_Downloads,
        FOLDERID_Pictures,
        FOLDERID_Music,
        FOLDERID_Videos,
    ];
    let cloud = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"];
    let mut roots: Vec<PathBuf> = known.iter().filter_map(known_folder).collect();
    roots.extend(cloud.iter().filter_map(std::env::var_os).map(PathBuf::from));
    roots.retain(|root| root.is_dir());
    roots.extend(within_reach(parse_extra_roots(extra), EXTRA_WAIT));
    outermost(roots)
}

/// How well a name fits what was typed, best first: it is just that, it starts
/// with it, each word typed starts a word of the name, or they are only
/// somewhere in it. None when one of them is missing.
fn fit(name: &str, tokens: &[String], typed: &str) -> Option<u8> {
    if !tokens.iter().all(|word| name.contains(word.as_str())) {
        return None;
    }
    let starts_a_word = |word: &String| {
        name.match_indices(word.as_str())
            .any(|(at, _)| !name[..at].ends_with(char::is_alphanumeric))
    };
    let stem = name.rsplit_once('.').map_or(name, |(stem, _)| stem);
    Some(if name == typed || stem == typed {
        0
    } else if name.starts_with(typed) {
        1
    } else if tokens.iter().all(starts_a_word) {
        2
    } else {
        3
    })
}

/// The best names for `tokens`, except those `skip` leaves out. Equally good
/// ones go from the most recent to the oldest: the file somebody looks for is
/// nearly always one they used lately.
fn rank(
    folders: &[Folder],
    tokens: &[String],
    limit: usize,
    skip: impl Fn(&Entry) -> bool,
) -> Vec<FileHit> {
    if tokens.is_empty() {
        return Vec::new();
    }
    let typed = tokens.join(" ");
    let mut found: Vec<(u8, &Entry, &Path, usize)> = Vec::new();
    for folder in folders {
        for entry in &folder.entries {
            if let Some(tier) = fit(&entry.folded, tokens, &typed) {
                if !skip(entry) {
                    found.push((tier, entry, &folder.path, found.len()));
                }
            }
        }
    }
    let order = |(a_fit, a, _, a_at): &(u8, &Entry, &Path, usize),
                 (b_fit, b, _, b_at): &(u8, &Entry, &Path, usize)| {
        a_fit
            .cmp(b_fit)
            .then(b.modified.cmp(&a.modified))
            .then_with(|| a.name.cmp(&b.name))
            .then(a_at.cmp(b_at))
    };
    // One letter finds tens of thousands: only the ones shown get sorted.
    if found.len() > limit {
        found.select_nth_unstable_by(limit, order);
        found.truncate(limit);
    }
    found.sort_unstable_by(order);
    found
        .into_iter()
        .map(|(_, entry, folder, _)| FileHit {
            path: folder.join(&*entry.name).to_string_lossy().into_owned(),
            name: shown_name(&entry.name),
            folder: folder.to_string_lossy().into_owned(),
            is_dir: entry.is_dir,
            modified: entry.modified,
        })
        .collect()
}

/// Windows' own notice that a name under some folders was added, removed or
/// changed. It costs nothing until it is asked about.
struct Changes(Vec<HANDLE>);

// A change notification can be asked about and closed from any thread.
unsafe impl Send for Changes {}

impl Changes {
    fn watch(roots: &[PathBuf]) -> Self {
        let names = FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_DIR_NAME;
        let watch = |root: &PathBuf| unsafe {
            FindFirstChangeNotificationW(&HSTRING::from(root.as_path()), true, names).ok()
        };
        Self(roots.iter().filter_map(watch).collect())
    }

    fn happened(&self) -> bool {
        self.0
            .iter()
            .any(|change| unsafe { WaitForSingleObject(*change, 0) } == WAIT_OBJECT_0)
    }
}

impl Drop for Changes {
    fn drop(&mut self) {
        for change in &self.0 {
            let _ = unsafe { FindCloseChangeNotification(*change) };
        }
    }
}

struct Index {
    folders: Vec<Folder>,
    changes: Changes,
    /// When the last read ended; None until the first one does.
    read_at: Option<Instant>,
    /// A read is under way or waiting for the thread to start it.
    reading: bool,
    used_at: Option<Instant>,
    /// The setting with the user's own folders, as it was for the last read.
    extra: String,
    /// Whether the thread that keeps this index is running.
    kept: bool,
}

impl Index {
    const fn empty() -> Self {
        Self {
            folders: Vec::new(),
            changes: Changes(Vec::new()),
            read_at: None,
            reading: false,
            used_at: None,
            extra: String::new(),
            kept: false,
        }
    }

    fn is_old(&self) -> bool {
        self.read_at.is_some_and(|at| {
            let age = at.elapsed();
            age > REFRESH_AFTER || (age > REFRESH_PAUSE && self.changes.happened())
        })
    }
}

static INDEX: Mutex<Index> = Mutex::new(Index::empty());
/// A read ended, or another one is wanted.
static INDEX_CHANGED: Condvar = Condvar::new();

fn lock_index() -> MutexGuard<'static, Index> {
    INDEX.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Marks the index as used, and has it read when it is empty or old.
fn open_index(app: &AppHandle) -> MutexGuard<'static, Index> {
    let extra = get_setting_str(app, EXTRA_ROOTS_KEY).unwrap_or_default();
    let mut index = lock_index();
    index.used_at = Some(Instant::now());
    if !index.kept {
        let app = app.clone();
        index.kept = std::thread::Builder::new()
            .name("bloom-search-index".into())
            .spawn(move || keep_index(&app))
            .is_ok();
        index.reading = index.kept;
    } else if !index.reading && (index.is_old() || index.extra != extra) {
        index.reading = true;
        INDEX_CHANGED.notify_all();
    }
    index
}

/// Reads the folders, and reads them again whenever `open_index` asks. After ten
/// minutes without a search it empties the index and ends.
fn keep_index(app: &AppHandle) {
    let mut first = true;
    loop {
        let extra = get_setting_str(app, EXTRA_ROOTS_KEY).unwrap_or_default();
        let roots = known_roots(&extra);
        // From before the read: a change made during it is for the next one.
        let changes = Changes::watch(&roots);
        let mut folders = Vec::new();
        let mut shared_at = Instant::now();
        // The first read is searched while it grows; the others, once complete.
        walk(roots, MAX_ENTRIES, &mut |folder| {
            folders.push(folder);
            if first && shared_at.elapsed() >= SHARE_EVERY {
                lock_index().folders.append(&mut folders);
                shared_at = Instant::now();
            }
        });
        let mut index = lock_index();
        if first {
            index.folders.append(&mut folders);
        } else {
            index.folders = folders;
        }
        index.changes = changes;
        index.extra = extra;
        index.read_at = Some(Instant::now());
        index.reading = false;
        INDEX_CHANGED.notify_all();
        if std::mem::take(&mut first) {
            drop(index);
            // What was searched meanwhile was answered with part of the files.
            let _ = app.emit_to("main", "search-files-ready", ());
            index = lock_index();
        }
        while !index.reading {
            let idle = index.used_at.map_or(FREE_AFTER, |at| at.elapsed());
            let Some(left) = FREE_AFTER.checked_sub(idle).filter(|left| !left.is_zero()) else {
                *index = Index::empty();
                return;
            };
            index = INDEX_CHANGED
                .wait_timeout(index, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }
}

/// The search just opened: the names are read, or read again, while the user
/// types the first letters.
fn read_ahead(app: &AppHandle) {
    if get_setting_str(app, "bloom-search-files").as_deref() == Some("false") {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || drop(open_index(&app)));
}

/// The names of the installed programs, folded.
static PROGRAMS: LazyLock<RwLock<HashSet<String>>> = LazyLock::new(RwLock::default);

/// Called with each scan of the installed programs.
pub fn note_programs(apps: &[crate::types::AppInfo]) {
    let names = apps.iter().map(|app| fold(&app.name)).collect();
    *PROGRAMS.write().unwrap_or_else(PoisonError::into_inner) = names;
}

fn search_blocking(app: &AppHandle, query: &str, limit: usize) -> Vec<FileHit> {
    let tokens = tokens(query);
    if tokens.is_empty() {
        return Vec::new();
    }
    let (index, _) = INDEX_CHANGED
        .wait_timeout_while(open_index(app), FIRST_WAIT, |index| index.read_at.is_none())
        .unwrap_or_else(PoisonError::into_inner);
    // A shortcut to an installed program is that program again, which the
    // search already lists.
    let programs = PROGRAMS.read().unwrap_or_else(PoisonError::into_inner);
    rank(&index.folders, &tokens, limit, |entry| {
        is_shortcut(&entry.name) && programs.contains(&*entry.folded)
    })
}

#[tauri::command]
pub async fn search_files(app: AppHandle, query: String, limit: usize) -> Vec<FileHit> {
    tauri::async_runtime::spawn_blocking(move || {
        search_blocking(&app, &query, limit.min(MAX_RESULTS))
    })
    .await
    .unwrap_or_default()
}

/// Only existing absolute paths can be shown in Explorer.
fn can_reveal(path: &str) -> bool {
    let path = Path::new(path);
    path.is_absolute() && path.exists()
}

unsafe fn reveal(path: &str) -> windows::core::Result<()> {
    let mut item: *mut ITEMIDLIST = std::ptr::null_mut();
    SHParseDisplayName(&HSTRING::from(path), None, &mut item, 0, None)?;
    // An item with no children named is shown selected in the folder it is in.
    let shown = SHOpenFolderAndSelectItems(item, None, 0);
    CoTaskMemFree(Some(item as *const c_void));
    shown
}

/// Opens the folder of `path` in Explorer with the item selected.
#[tauri::command]
pub async fn reveal_path(path: String) -> Result<(), String> {
    crate::com::SHELL
        .run(move || {
            if !can_reveal(&path) {
                return Err("invalid".to_string());
            }
            unsafe { reveal(&path) }.map_err(|e| e.to_string())
        })
        .await
        .unwrap_or_else(|_| Err("unavailable".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(name: &str, modified: u64) -> Entry {
        Entry {
            name: name.into(),
            folded: fold(&shown_name(name)).into(),
            is_dir: false,
            modified,
        }
    }

    fn folder(entries: Vec<Entry>) -> Vec<Folder> {
        vec![Folder {
            path: PathBuf::from("C:\\Users\\x\\Documents"),
            entries,
        }]
    }

    /// The names found for `query`, in order.
    fn search(files: &[Folder], query: &str) -> Vec<String> {
        rank(files, &tokens(query), 20, |_| false)
            .into_iter()
            .map(|hit| hit.name)
            .collect()
    }

    /// Everything a read of `roots` finds, by name.
    fn read(roots: Vec<PathBuf>, cap: usize) -> Vec<String> {
        let mut names = Vec::new();
        walk(roots, cap, &mut |folder| {
            names.extend(
                folder
                    .entries
                    .into_iter()
                    .map(|entry| entry.name.into_string()),
            );
        });
        names
    }

    fn scratch(tag: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir =
            std::env::temp_dir().join(format!("bloom-search-{tag}-{}-{nanos}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        dir
    }

    fn write(path: PathBuf) {
        std::fs::create_dir_all(path.parent().expect("parent")).expect("dir");
        std::fs::write(path, b"a").expect("file");
    }

    #[test]
    fn the_users_folders_join_the_search_unless_they_are_out_of_reach() {
        assert!(parse_extra_roots("").is_empty() && parse_extra_roots("no").is_empty());
        let parsed = parse_extra_roots(r#"["D:\\", " \\\\nas\\fotos ", "docs", "D:", ""]"#);
        assert_eq!(
            parsed,
            [PathBuf::from(r"D:\"), PathBuf::from(r"\\nas\fotos")]
        );
        let here = std::env::temp_dir();
        let gone = here.join("bloom-no-such-folder");
        let wait = Duration::from_secs(5);
        assert_eq!(
            within_reach(vec![gone, here.clone()], wait),
            std::slice::from_ref(&here)
        );
        // One that has no time to answer doesn't hold up the search.
        let started = Instant::now();
        let slow = PathBuf::from(r"\\192.0.2.1\off");
        assert!(within_reach(vec![slow], Duration::from_millis(50)).is_empty());
        assert!(started.elapsed() < Duration::from_secs(2));
        let setting = serde_json::to_string(&[&here]).unwrap();
        let roots = known_roots(&setting);
        assert!(roots.iter().any(|root| here.starts_with(root)));
    }

    #[test]
    fn parses_the_five_offered_shortcuts() {
        let space = u32::from(VK_SPACE.0);
        for (text, modifiers) in [
            ("alt+space", MOD_ALT),
            ("ctrl+space", MOD_CONTROL),
            ("ctrl+alt+space", MOD_CONTROL | MOD_ALT),
            ("win+alt+space", MOD_WIN | MOD_ALT),
            ("ctrl+shift+space", MOD_CONTROL | MOD_SHIFT),
            (" Ctrl + Alt + Space ", MOD_CONTROL | MOD_ALT),
        ] {
            assert_eq!(parse_hotkey(text), Some((modifiers, space)), "{text:?}");
        }
    }

    #[test]
    fn parses_a_shortcut_of_ones_own() {
        for (text, modifiers, key) in [
            ("ctrl+shift+k", MOD_CONTROL | MOD_SHIFT, 0x4B),
            ("alt+0", MOD_ALT, 0x30),
            ("Win+F2", MOD_WIN, 0x71),
            ("ctrl+f12", MOD_CONTROL, 0x7B),
            ("alt+f", MOD_ALT, 0x46),
            ("ctrl+alt+tab", MOD_CONTROL | MOD_ALT, 0x09),
        ] {
            assert_eq!(parse_hotkey(text), Some((modifiers, key)), "{text:?}");
        }
    }

    #[test]
    fn rejects_garbage_and_shortcuts_without_a_modifier() {
        for text in [
            "",
            "space",
            "alt",
            "alt+",
            "+space",
            "x",
            "f1",
            "shift+a",
            "shift+tab",
            "alt+x+y",
            "alt+f0",
            "alt+f13",
            "alt+f+1",
            "alt+ñ",
            "alt+space+space",
            "ctrl+",
        ] {
            assert_eq!(parse_hotkey(text), None, "{text:?} should be invalid");
        }
    }

    #[test]
    fn capitals_and_accents_of_any_language_do_not_count() {
        assert_eq!(fold("Canción Ñandú"), "cancion nandu");
        assert_eq!(fold("Žižek Ångström Łódź"), "zizek angstrom łodz");
        // Typed on a Mac: the accent is a character of its own.
        assert_eq!(fold("cancio\u{301}n"), "cancion");
        assert_eq!(tokens("  Informe   FINAL "), ["informe", "final"]);
        assert_eq!(
            search(&folder(vec![entry("Canción.mp3", 1)]), "CANCIÓN").len(),
            1
        );
        assert_eq!(
            search(&folder(vec![entry("Canción.mp3", 1)]), "cancion").len(),
            1
        );
    }

    #[test]
    fn names_read_as_in_explorer() {
        assert_eq!(shown_name("Contabilidad.lnk"), "Contabilidad");
        assert_eq!(shown_name("Correo.URL"), "Correo");
        assert_eq!(shown_name("informe.pdf"), "informe.pdf");
        assert_eq!(shown_name("cancio\u{301}n.mp3"), "canción.mp3");
        // The path keeps the name the file really has.
        let hits = rank(
            &folder(vec![entry("cancio\u{301}n.lnk", 1)]),
            &tokens("canción"),
            5,
            |_| false,
        );
        assert_eq!(hits[0].name, "canción");
        assert_eq!(hits[0].path, "C:\\Users\\x\\Documents\\cancio\u{301}n.lnk");
        assert_eq!(hits[0].folder, "C:\\Users\\x\\Documents");
    }

    #[test]
    fn keeps_one_root_when_one_contains_the_other() {
        let roots = vec![
            PathBuf::from("C:\\Users\\a\\OneDrive\\Documents"),
            PathBuf::from("C:\\Users\\a\\OneDrive"),
            PathBuf::from("C:\\Users\\a\\Downloads"),
            PathBuf::from("c:\\users\\a\\onedrive"),
        ];
        assert_eq!(
            outermost(roots),
            [
                PathBuf::from("C:\\Users\\a\\OneDrive"),
                PathBuf::from("C:\\Users\\a\\Downloads"),
            ]
        );
        let drive = ["D:\\Descargas", "D:\\", "D:\\"].map(PathBuf::from);
        assert_eq!(outermost(drive.to_vec()), [PathBuf::from("D:\\")]);
    }

    #[test]
    fn orders_by_match_quality_then_recency() {
        let files = folder(vec![
            entry("Mi informe.docx", 10),
            entry("informe final.pdf", 1),
            entry("resumen de informe.txt", 99),
            entry("informes 2025.xlsx", 5),
            entry("nota.txt", 100),
            entry("informe antiguo.pdf", 50),
            entry("desinforme.txt", 200),
            entry("Informe.docx", 0),
        ]);
        assert_eq!(
            search(&files, "informe"),
            [
                // Just that.
                "Informe.docx",
                // Starts with it: the last one used first, whether or not the
                // word goes on, because the user may still be typing it.
                "informe antiguo.pdf",
                "informes 2025.xlsx",
                "informe final.pdf",
                // One of its words starts with it.
                "resumen de informe.txt",
                "Mi informe.docx",
                // Somewhere inside a word.
                "desinforme.txt",
            ]
        );
    }

    #[test]
    fn every_word_must_appear_and_the_limit_holds() {
        let files = folder(vec![
            entry("informe semifinal.pdf", 9),
            entry("final del informe.pdf", 1),
            entry("informe.pdf", 2),
            entry("final.pdf", 3),
        ]);
        // Both words start one of the name's, so it beats a more recent file.
        assert_eq!(
            search(&files, "informe final"),
            ["final del informe.pdf", "informe semifinal.pdf"]
        );
        assert_eq!(rank(&files, &tokens("pdf"), 2, |_| false).len(), 2);
        assert!(rank(&files, &[], 5, |_| false).is_empty());
    }

    #[test]
    fn a_limit_keeps_the_same_ones_a_full_order_would() {
        let names: Vec<_> = (0..500).map(|i| entry("nota.txt", i * 37 % 100)).collect();
        let files = folder(names);
        let all = rank(&files, &tokens("nota"), 500, |_| false);
        let some = rank(&files, &tokens("nota"), 12, |_| false);
        let modified = |hits: &[FileHit]| hits.iter().map(|hit| hit.modified).collect::<Vec<_>>();
        assert_eq!(modified(&some), modified(&all)[..12]);
        assert!(all.windows(2).all(|two| two[0].modified >= two[1].modified));
    }

    #[test]
    fn a_shortcut_to_an_installed_program_is_left_out() {
        let files = folder(vec![entry("Chrome.lnk", 1), entry("chrome.pdf", 2)]);
        let hits = rank(&files, &tokens("chrome"), 5, |entry| {
            is_shortcut(&entry.name) && &*entry.folded == "chrome"
        });
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "chrome.pdf");
    }

    #[test]
    fn a_read_leaves_out_what_nobody_looks_for() {
        let root = scratch("noise");
        write(root.join("notas.txt"));
        write(root.join(".oculto.txt"));
        write(root.join("node_modules").join("x.js"));
        write(root.join("AppData").join("x.log"));
        write(root.join("sub").join("deep").join("a.txt"));
        // "target" is noise beside a project, and the user's own elsewhere.
        write(root.join("programa").join("Cargo.toml"));
        write(root.join("programa").join("target").join("x.o"));
        write(root.join("ventas").join("target").join("clientes.xlsx"));
        // Hidden, and a junction that would lead back to the same folder.
        write(root.join("escondido.txt"));
        let run = |args: &[&str]| {
            let done = std::process::Command::new("cmd")
                .arg("/C")
                .args(args)
                .output()
                .expect("cmd");
            assert!(done.status.success(), "{args:?}");
        };
        run(&[
            "attrib",
            "+h",
            &root.join("escondido.txt").to_string_lossy(),
        ]);
        run(&[
            "mklink",
            "/J",
            &root.join("enlace").to_string_lossy(),
            &root.join("sub").to_string_lossy(),
        ]);

        let mut names = read(vec![root.clone()], usize::MAX);
        names.sort();
        assert_eq!(
            names,
            [
                "Cargo.toml",
                "a.txt",
                "clientes.xlsx",
                "deep",
                "notas.txt",
                "programa",
                "sub",
                "target",
                "ventas",
            ]
        );
        let _ = std::fs::remove_dir(root.join("enlace"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_huge_project_does_not_take_the_place_of_other_folders() {
        let root = scratch("fair");
        for i in 0..30 {
            write(root.join("uno").join("proyecto").join(format!("{i}.dat")));
        }
        write(root.join("dos").join("tesis").join("tesis.docx"));

        // Room for the two folders, one thesis and part of the project.
        let names = read(vec![root.join("uno"), root.join("dos")], 33);
        assert_eq!(names.len(), 33);
        assert!(names.iter().any(|name| name == "tesis.docx"));
        assert_eq!(
            read(vec![root.join("uno"), root.join("dos")], 2),
            ["proyecto", "tesis"]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_read_stops_at_the_depth_limit() {
        let root = scratch("depth");
        let deep = (1..=MAX_DEPTH).fold(root.clone(), |path, level| path.join(format!("d{level}")));
        write(deep.join("lejos.txt"));
        write(deep.parent().expect("parent").join("justo.txt"));

        let names = read(vec![root.clone()], usize::MAX);
        assert!(names.iter().any(|name| name == "justo.txt"));
        assert!(!names.iter().any(|name| name == "lejos.txt"));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_new_file_is_noticed_and_no_change_is_not() {
        let root = scratch("changes");
        std::fs::create_dir_all(root.join("sub")).expect("dir");
        let changes = Changes::watch(std::slice::from_ref(&root));
        assert!(!changes.happened());
        write(root.join("sub").join("nuevo.txt"));
        let started = Instant::now();
        while !changes.happened() && started.elapsed() < Duration::from_secs(2) {
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(changes.happened());
        drop(changes);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn reveal_needs_an_absolute_existing_path() {
        let root = scratch("reveal");
        write(root.join("archivo.txt"));
        assert!(can_reveal(&root.join("archivo.txt").to_string_lossy()));
        assert!(!can_reveal("archivo.txt"));
        assert!(!can_reveal(&root.join("no-existe.txt").to_string_lossy()));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The Windows folder has far more names than the index takes, and none of
    /// them is the user's.
    #[test]
    #[ignore = "reads tens of thousands of names; run explicitly"]
    fn measures_a_full_index() {
        let windows = PathBuf::from(std::env::var_os("SystemRoot").expect("SystemRoot"));
        for pass in ["first", "second"] {
            let started = Instant::now();
            let mut folders = Vec::new();
            walk(vec![windows.clone()], MAX_ENTRIES, &mut |folder| {
                folders.push(folder)
            });
            let read = started.elapsed();
            let names: usize = folders.iter().map(|folder| folder.entries.len()).sum();
            let bytes: usize = folders
                .iter()
                .map(|folder| {
                    let texts: usize = folder
                        .entries
                        .iter()
                        .map(|entry| entry.name.len() + entry.folded.len())
                        .sum();
                    let slots = folder.entries.len() * std::mem::size_of::<Entry>();
                    texts + slots + folder.path.as_os_str().len() + std::mem::size_of::<Folder>()
                })
                .sum();
            let started = Instant::now();
            let hits = rank(&folders, &tokens("de"), 12, |_| false).len();
            println!(
                "{pass}: {names} names in {} folders, {read:?}, {} KB; search {:?} ({hits})",
                folders.len(),
                bytes / 1024,
                started.elapsed()
            );
        }
    }
}
