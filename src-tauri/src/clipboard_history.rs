//! Clipboard history for the notch's clipboard panel.
//!
//! A message-only window listens for clipboard changes and sends the copied
//! text to the frontend as `clipboard-changed`. Content that apps mark as
//! private (password managers set these formats) is never read or sent, and
//! neither is what `paste_text` itself puts on the clipboard. The same window
//! tells `captures` about every change.
//!
//! Copied pictures are kept too when `bloom-clipboard-images` is on: the last
//! few, as files in a folder of their own that goes away with the history.

use crate::captures::Capture;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData,
    GetClipboardSequenceNumber, IsClipboardFormatAvailable, OpenClipboard,
    RegisterClipboardFormatW, SetClipboardData,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};
use windows::Win32::System::Ole::{CF_DIB, CF_HDROP, CF_UNICODETEXT};
use windows::Win32::System::Threading::GetCurrentProcessId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
    VK_CONTROL, VK_LEFT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetClassNameW, GetForegroundWindow,
    GetMessageW, GetWindow, GetWindowLongW, GetWindowTextLengthW, GetWindowThreadProcessId,
    IsIconic, IsWindowVisible, RegisterClassExW, SetForegroundWindow, TranslateMessage,
    GWL_EXSTYLE, GW_HWNDNEXT, HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WNDCLASSEXW,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
};

/// Longest text kept per copy, counted in characters.
const MAX_CHARS: usize = 2000;
const WM_CLIPBOARDUPDATE: u32 = 0x031D;
const OPEN_ATTEMPTS: u32 = 6;
const OPEN_RETRY: Duration = Duration::from_millis(25);
/// Pictures kept, besides the pinned ones.
const MAX_IMAGES: usize = 10;
/// A picture copied this recently may not be in the list the page saves yet.
const JUST_COPIED: Duration = Duration::from_secs(60);

static APP: OnceLock<AppHandle> = OnceLock::new();
static STARTED: AtomicBool = AtomicBool::new(false);
/// The listener window, also the owner of what `paste_text` writes.
static LISTENER_HWND: AtomicIsize = AtomicIsize::new(0);
/// True while `paste_text` is writing, so its notification is not mistaken for a copy.
static SELF_WRITING: AtomicBool = AtomicBool::new(false);
/// Clipboard sequence number right after `paste_text`'s last write.
static SELF_SEQUENCE: AtomicU32 = AtomicU32::new(0);

#[derive(Clone, Serialize)]
struct ClipboardChanged {
    text: String,
}

/// Whether a clipboard change should reach the history. Texts over `MAX_CHARS`
/// are left out: a cut copy pasted back would silently lose the rest.
fn should_emit(text: &str, self_write: bool, excluded: bool) -> bool {
    !self_write && !excluded && !text.trim().is_empty() && text.chars().count() <= MAX_CHARS
}

/// Apps flag private content by putting one of these on the clipboard, whatever
/// it holds. The second is the older one: KeePass and others use it.
const PRIVATE_MARKS: [PCWSTR; 2] = [
    w!("ExcludeClipboardContentFromMonitorProcessing"),
    w!("Clipboard Viewer Ignore"),
];

/// Whether a copy is private: it has one of `PRIVATE_MARKS`, or a
/// `CanIncludeInClipboardHistory` (a DWORD) of 0.
fn is_excluded(has: impl Fn(PCWSTR) -> bool, can_include_in_history: Option<u32>) -> bool {
    PRIVATE_MARKS.into_iter().any(has) || can_include_in_history == Some(0)
}

/// UTF-16 up to the first NUL, capped at `MAX_CHARS + 1` characters: one more
/// than allowed, so `should_emit` can tell a text is too long.
fn text_from_utf16(units: &[u16]) -> String {
    char::decode_utf16(units.iter().copied().take_while(|&u| u != 0))
        .map(|c| c.unwrap_or(char::REPLACEMENT_CHARACTER))
        .take(MAX_CHARS + 1)
        .collect()
}

pub(crate) fn clipboard_format(name: PCWSTR) -> u32 {
    unsafe { RegisterClipboardFormatW(name) }
}

/// Opens the clipboard, retrying briefly: another app may be holding it.
pub(crate) unsafe fn open_clipboard(owner: Option<HWND>) -> bool {
    for attempt in 0..OPEN_ATTEMPTS {
        if OpenClipboard(owner).is_ok() {
            return true;
        }
        if attempt + 1 < OPEN_ATTEMPTS {
            std::thread::sleep(OPEN_RETRY);
        }
    }
    false
}

/// Reads a DWORD clipboard format, if present. The clipboard must be open.
unsafe fn read_dword(format: u32) -> Option<u32> {
    if IsClipboardFormatAvailable(format).is_err() {
        return None;
    }
    let handle = GetClipboardData(format).ok()?;
    let hglobal = HGLOBAL(handle.0);
    if GlobalSize(hglobal) < std::mem::size_of::<u32>() {
        return None;
    }
    let ptr = GlobalLock(hglobal) as *const u32;
    if ptr.is_null() {
        return None;
    }
    let value = ptr.read_unaligned();
    let _ = GlobalUnlock(hglobal);
    Some(value)
}

/// Reads the clipboard text. The clipboard must be open.
unsafe fn read_text() -> Option<String> {
    if IsClipboardFormatAvailable(CF_UNICODETEXT.0 as u32).is_err() {
        return None;
    }
    let handle = GetClipboardData(CF_UNICODETEXT.0 as u32).ok()?;
    let hglobal = HGLOBAL(handle.0);
    let size = GlobalSize(hglobal);
    let ptr = GlobalLock(hglobal) as *const u16;
    if ptr.is_null() {
        return None;
    }
    let units = std::slice::from_raw_parts(ptr, size / 2);
    let text = text_from_utf16(units);
    let _ = GlobalUnlock(hglobal);
    Some(text)
}

/// Whether the copy is marked private. The clipboard must be open.
pub(crate) unsafe fn is_private() -> bool {
    let can_include = clipboard_format(w!("CanIncludeInClipboardHistory"));
    is_excluded(
        |mark| IsClipboardFormatAvailable(clipboard_format(mark)).is_ok(),
        read_dword(can_include),
    )
}

/// The copied text and whether the copy is marked private. Private content
/// is not read at all.
unsafe fn read_current(owner: HWND) -> Option<(String, bool)> {
    if !open_clipboard(Some(owner)) {
        return None;
    }
    let excluded = is_private();
    let text = if excluded { None } else { read_text() };
    // Always release the clipboard: apps wait on it.
    let _ = CloseClipboard();
    Some((text.unwrap_or_default(), excluded))
}

unsafe extern "system" fn listener_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == WM_CLIPBOARDUPDATE {
        if let Some(app) = APP.get() {
            crate::captures::clipboard_changed(app, hwnd);
        }
        // Feature off (the default): do not even open the clipboard.
        let is_on = |key| {
            APP.get()
                .and_then(|app| crate::utils::get_setting_str(app, key))
                .as_deref()
                == Some("true")
        };
        if !is_on("bloom-notch-clipboard-enabled") {
            return LRESULT(0);
        }
        let self_write = SELF_WRITING.load(Ordering::SeqCst)
            || GetClipboardSequenceNumber() == SELF_SEQUENCE.load(Ordering::SeqCst);
        if let Some((text, excluded)) = read_current(hwnd) {
            // Spreadsheets copy a picture of the cells along with their text.
            let maybe_picture = text.is_empty() && !excluded && !self_write;
            if maybe_picture && is_on("bloom-clipboard-images") {
                if let (Some(app), Some(picture)) = (
                    APP.get(),
                    crate::captures::copied_picture(hwnd, HISTORY_COMPANY),
                ) {
                    let app = app.clone();
                    std::thread::spawn(move || keep_image(&app, &picture));
                }
            }
            if should_emit(&text, self_write, excluded) {
                if let Some(app) = APP.get() {
                    crate::monitors::emit_to_role(
                        app,
                        crate::monitors::WindowRole::Notch,
                        "clipboard-changed",
                        ClipboardChanged { text },
                    );
                }
            }
        }
        return LRESULT(0);
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

/// Starts the listener thread. Safe to call more than once; only the first call does anything.
pub fn start(app: AppHandle) {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = APP.set(app.clone());
    // The ones of a history that wasn't kept.
    std::thread::spawn(move || {
        let _one = HISTORY_FILE.lock().unwrap_or_else(PoisonError::into_inner);
        if let (Ok(folder), Ok(kept)) = (images_folder(&app), kept_images(&app)) {
            drop_images(&folder, &kept, Duration::ZERO);
        }
    });
    std::thread::spawn(|| unsafe {
        let h_inst = GetModuleHandleW(None).unwrap_or_default().into();
        let class_name = w!("BloomClipboardListener");
        let class = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(listener_proc),
            hInstance: h_inst,
            lpszClassName: class_name,
            ..Default::default()
        };
        if RegisterClassExW(&class) == 0 {
            return;
        }
        let Ok(hwnd) = CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            class_name,
            PCWSTR::null(),
            WINDOW_STYLE::default(),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            Some(h_inst),
            None,
        ) else {
            return;
        };
        if AddClipboardFormatListener(hwnd).is_err() {
            return;
        }
        LISTENER_HWND.store(hwnd.0 as isize, Ordering::SeqCst);
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

/// Puts `text` on the clipboard as Unicode text.
unsafe fn write_text(text: &str) -> Result<(), String> {
    let units = text.encode_utf16().chain(std::iter::once(0));
    let bytes: Vec<u8> = units.flat_map(u16::to_ne_bytes).collect();
    write_formats(&[(CF_UNICODETEXT.0 as u32, bytes)])
}

/// Puts the same thing on the clipboard in every format given, best first.
unsafe fn write_formats(formats: &[(u32, Vec<u8>)]) -> Result<(), String> {
    let owner = match LISTENER_HWND.load(Ordering::SeqCst) {
        0 => None,
        raw => Some(HWND(raw as *mut _)),
    };
    if !open_clipboard(owner) {
        return Err("clipboard is busy".into());
    }
    let result = (|| {
        EmptyClipboard().map_err(|e| e.to_string())?;
        for (format, bytes) in formats {
            let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).map_err(|e| e.to_string())?;
            let ptr = GlobalLock(hmem) as *mut u8;
            if ptr.is_null() {
                let _ = GlobalFree(Some(hmem));
                return Err("could not lock clipboard memory".to_string());
            }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
            let _ = GlobalUnlock(hmem);
            // On success the system owns the memory; only free it if the call failed.
            if let Err(e) = SetClipboardData(*format, Some(HANDLE(hmem.0))) {
                let _ = GlobalFree(Some(hmem));
                return Err(e.to_string());
            }
        }
        Ok(())
    })();
    let _ = CloseClipboard();
    result
}

/// The window the user was working in: the foreground window, or when Bloom
/// itself has it, the topmost real app window below it.
pub(crate) unsafe fn last_real_window() -> Option<HWND> {
    let me = GetCurrentProcessId();
    let mut hwnd = GetForegroundWindow();
    for _ in 0..512 {
        if hwnd.is_invalid() {
            return None;
        }
        if is_real_window(hwnd, me) {
            return Some(hwnd);
        }
        hwnd = GetWindow(hwnd, GW_HWNDNEXT).unwrap_or_default();
    }
    None
}

unsafe fn is_real_window(hwnd: HWND, my_pid: u32) -> bool {
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == my_pid || !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return false;
    }
    // One that never takes the keyboard, as the on-screen keyboard, is not it.
    if GetWindowTextLengthW(hwnd) == 0
        || (GetWindowLongW(hwnd, GWL_EXSTYLE) as u32) & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE).0 != 0
    {
        return false;
    }
    let mut cloaked = 0u32;
    if DwmGetWindowAttribute(
        hwnd,
        DWMWA_CLOAKED,
        &mut cloaked as *mut u32 as *mut _,
        std::mem::size_of::<u32>() as u32,
    )
    .is_ok()
        && cloaked != 0
    {
        return false;
    }
    let mut class = [0u16; 64];
    let len = GetClassNameW(hwnd, &mut class) as usize;
    let class = String::from_utf16_lossy(&class[..len]);
    !matches!(class.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd")
}

/// Brings the user's last real window to the front. True if focus had to move.
unsafe fn restore_focus() -> bool {
    match last_real_window() {
        Some(target) if GetForegroundWindow() != target => {
            let _ = SetForegroundWindow(target);
            true
        }
        _ => false,
    }
}

fn key_input(vk: VIRTUAL_KEY, up: bool) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: if up {
                    KEYEVENTF_KEYUP
                } else {
                    Default::default()
                },
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

/// Runs `write`, so that what it puts on the clipboard isn't taken for a copy.
fn as_own<T>(write: impl FnOnce() -> T) -> T {
    SELF_WRITING.store(true, Ordering::SeqCst);
    let written = write();
    SELF_SEQUENCE.store(unsafe { GetClipboardSequenceNumber() }, Ordering::SeqCst);
    SELF_WRITING.store(false, Ordering::SeqCst);
    written
}

/// Copies `text` to the clipboard, gives focus back to the app the user was
/// in and presses Ctrl+V there. When `back` is set (for snippet `{cursor}`),
/// moves the caret left that many steps after pasting.
#[tauri::command]
pub async fn paste_text(text: String, back: Option<u32>) -> Result<(), String> {
    if text.is_empty() {
        return Ok(());
    }
    // Another program can hold the clipboard for a while.
    tauri::async_runtime::spawn_blocking(move || as_own(|| unsafe { write_text(&text) }))
        .await
        .map_err(|e| e.to_string())??;

    if unsafe { restore_focus() } {
        tokio::time::sleep(Duration::from_millis(80)).await;
    }
    let v = VIRTUAL_KEY(0x56);
    let inputs = [
        key_input(VK_CONTROL, false),
        key_input(v, false),
        key_input(v, true),
        key_input(VK_CONTROL, true),
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
    let steps = back.unwrap_or(0).min(500) as usize;
    if steps > 0 {
        tokio::time::sleep(Duration::from_millis(40)).await;
        let mut arrows = Vec::with_capacity(steps * 2);
        for _ in 0..steps {
            arrows.push(key_input(VK_LEFT, false));
            arrows.push(key_input(VK_LEFT, true));
        }
        unsafe {
            SendInput(&arrows, std::mem::size_of::<INPUT>() as i32);
        }
    }
    Ok(())
}

/// Encrypts (`protect`) or decrypts for this Windows user, who alone can read it.
fn for_this_user(bytes: &[u8], protect: bool) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(bytes.len()).map_err(|e| e.to_string())?,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    let flags = CRYPTPROTECT_UI_FORBIDDEN;
    unsafe {
        if protect {
            CryptProtectData(&input, None, None, None, None, flags, &mut output)
        } else {
            CryptUnprotectData(&input, None, None, None, None, flags, &mut output)
        }
        .map_err(|e| e.to_string())?;
        let result = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        Ok(result)
    }
}

/// One save or load at a time.
static HISTORY_FILE: Mutex<()> = Mutex::new(());

/// The list of an encrypted file, empty when there is no file.
pub(crate) fn read_private<T: DeserializeOwned>(path: &Path) -> Result<Vec<T>, String> {
    match std::fs::read(path) {
        Ok(bytes) => {
            let bytes = for_this_user(&bytes, false)?;
            serde_json::from_slice(&bytes).map_err(|e| e.to_string())
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.to_string()),
    }
}

/// Saves a list that only this Windows user can read. An empty one leaves no file.
pub(crate) fn write_private<T: Serialize>(path: &Path, items: &[T]) -> Result<(), String> {
    if items.is_empty() {
        return match std::fs::remove_file(path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    let bytes = serde_json::to_vec(items).map_err(|e| e.to_string())?;
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    }
    crate::utils::atomic_write_file(path, &for_this_user(&bytes, true)?)
}

fn history_path(app: &AppHandle) -> Result<PathBuf, String> {
    crate::utils::config_dir(app)
        .map(|dir| dir.join("clipboard_history.dat"))
        .map_err(|e| e.to_string())
}

/// One copy of the history: a text or a picture.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ClipboardStoredItem {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// As it came in `clipboard-image-changed`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<Capture>,
    /// Milliseconds since 1970, 0 when unknown.
    #[serde(default)]
    pub at: i64,
    /// Kept whatever is copied later. It doesn't count for the limits.
    #[serde(default)]
    pub pinned: bool,
}

/// What a file can have in each place: until 4.0, a text of `packHistory` in
/// `src/clipboardHistory.ts`, or the bare copy before that.
#[derive(Deserialize)]
#[serde(untagged)]
enum Saved {
    Text(String),
    Item(ClipboardStoredItem),
}

impl From<Saved> for ClipboardStoredItem {
    fn from(saved: Saved) -> Self {
        #[derive(Deserialize)]
        struct Packed {
            text: String,
            #[serde(default)]
            at: i64,
        }
        match saved {
            Saved::Item(item) => item,
            Saved::Text(text) => {
                let packed = serde_json::from_str(&text).unwrap_or(Packed { text, at: 0 });
                Self {
                    text: Some(packed.text),
                    at: packed.at,
                    ..Self::default()
                }
            }
        }
    }
}

fn read_items(path: &Path) -> Result<Vec<ClipboardStoredItem>, String> {
    let saved: Vec<Saved> = read_private(path)?;
    Ok(saved.into_iter().map(Into::into).collect())
}

/// The history kept between sessions, newest first as it was saved. Only its texts,
/// packed as they were saved here.
#[tauri::command(async)]
pub fn load_clipboard_history(app: AppHandle) -> Result<Vec<String>, String> {
    let _one = HISTORY_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    let items = read_items(&history_path(&app)?)?;
    Ok(items
        .into_iter()
        .filter_map(|item| {
            let text = item.text?;
            Some(serde_json::json!({ "text": text, "at": item.at }).to_string())
        })
        .collect())
}

#[tauri::command(async)]
pub fn save_clipboard_history(app: AppHandle, items: Vec<String>) -> Result<(), String> {
    let _one = HISTORY_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    write_private(&history_path(&app)?, &items)?;
    if items.is_empty() {
        drop_images(&images_folder(&app)?, &[], Duration::ZERO);
    }
    Ok(())
}

/// The history kept between sessions, with its pictures and its pinned copies. It
/// also reads the ones that only had texts.
#[tauri::command(async)]
pub fn load_clipboard_rich_history(app: AppHandle) -> Result<Vec<ClipboardStoredItem>, String> {
    let _one = HISTORY_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut items = read_items(&history_path(&app)?)?;
    let folder = images_folder(&app)?;
    items.retain(|item| is_whole(item, &folder));
    for image in items.iter_mut().filter_map(|item| item.image.as_mut()) {
        crate::shelf::note(std::slice::from_ref(&image.path));
        // Up to 4.0 the whole preview was saved here.
        image.thumbnail = crate::assets::capture(&image.path);
    }
    Ok(items)
}

/// Saves the whole history. The pictures it no longer has are deleted, and with an
/// empty one, all of them.
#[tauri::command(async)]
pub fn save_clipboard_rich_history(
    app: AppHandle,
    items: Vec<ClipboardStoredItem>,
) -> Result<(), String> {
    let _one = HISTORY_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    let folder = images_folder(&app)?;
    let mut items = items;
    items.retain(|item| is_whole(item, &folder));
    write_private(&history_path(&app)?, &items)?;
    let age = if items.is_empty() {
        Duration::ZERO
    } else {
        JUST_COPIED
    };
    drop_images(&folder, &image_paths(&items), age);
    Ok(())
}

// Pictures

/// What else a copy can have and still be a picture: browsers add its address as HTML.
const HISTORY_COMPANY: &[u32] = &[CF_UNICODETEXT.0 as u32, CF_HDROP.0 as u32];

fn images_folder(app: &AppHandle) -> Result<PathBuf, String> {
    crate::utils::local_data_dir(app)
        .map(|data| data.join("clipboard_images"))
        .map_err(|e| e.to_string())
}

/// Whether an item has a text, or a picture that is still in Bloom's folder.
fn is_whole(item: &ClipboardStoredItem, folder: &Path) -> bool {
    match &item.image {
        Some(image) => {
            let path = Path::new(&image.path);
            path.parent() == Some(folder) && path.is_file()
        }
        None => item.text.is_some(),
    }
}

fn image_paths(items: &[ClipboardStoredItem]) -> Vec<PathBuf> {
    let images = items.iter().filter_map(|item| item.image.as_ref());
    images.map(|image| PathBuf::from(&image.path)).collect()
}

/// Copies a picture of the history again.
#[tauri::command]
pub async fn copy_clipboard_image(app: AppHandle, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = own_image(&images_folder(&app)?, &path)?;
        let formats = picture_formats(&crate::captures::open_image(&path)?)?;
        as_own(|| unsafe { write_formats(&formats) })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A page only names pictures of Bloom's own folder.
fn own_image(folder: &Path, path: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(path);
    if path.parent() != Some(folder) {
        return Err(crate::errors::coded(
            crate::errors::ACCESS_DENIED,
            "not a picture of the history",
        ));
    }
    if !path.is_file() {
        return Err(crate::errors::coded(crate::errors::NOT_FOUND, "picture"));
    }
    Ok(path)
}

/// A PNG, which keeps the transparency, and the bitmap every program reads.
fn picture_formats(image: &image::DynamicImage) -> Result<[(u32, Vec<u8>); 2], String> {
    // What a BMP file has before the bitmap itself, which the clipboard goes without.
    const FILE_HEADER: usize = 14;
    let encoded = |image: &image::DynamicImage, format| {
        let mut bytes = std::io::Cursor::new(Vec::new());
        image
            .write_to(&mut bytes, format)
            .map_err(|e| e.to_string())?;
        Ok::<_, String>(bytes.into_inner())
    };
    let solid = image::DynamicImage::ImageRgb8(image.to_rgb8());
    let bitmap = encoded(&solid, image::ImageFormat::Bmp)?.split_off(FILE_HEADER);
    Ok([
        (
            clipboard_format(w!("PNG")),
            encoded(image, image::ImageFormat::Png)?,
        ),
        (CF_DIB.0 as u32, bitmap),
    ])
}

/// The pictures of the saved history.
fn kept_images(app: &AppHandle) -> Result<Vec<PathBuf>, String> {
    Ok(image_paths(&read_items(&history_path(app)?)?))
}

/// Deletes the pictures older than `age`, all but the ones in `kept`.
fn drop_images(folder: &Path, kept: &[PathBuf], age: Duration) {
    for (path, saved) in saved_images(folder) {
        if !kept.contains(&path) && saved >= age {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// The pictures in the folder and how long ago each was copied, newest first.
fn saved_images(folder: &Path) -> Vec<(PathBuf, Duration)> {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut images: Vec<(PathBuf, Duration)> = entries
        .flatten()
        .filter_map(|entry| {
            let modified = entry.metadata().ok()?.modified().ok()?;
            Some((entry.path(), modified.elapsed().unwrap_or_default()))
        })
        .collect();
    images.sort_by_key(|(_, age)| *age);
    images
}

/// Saves a copied picture and tells the Island.
fn keep_image(app: &AppHandle, picture: &[u8]) {
    let _one = HISTORY_FILE.lock().unwrap_or_else(PoisonError::into_inner);
    let kept = || -> Result<Option<Capture>, String> {
        let folder = images_folder(app)?;
        let saved = crate::captures::save_copied(&folder, picture)?;
        let pinned: Vec<PathBuf> = {
            // One that can't be read has nothing to keep.
            let mut items = read_items(&history_path(app)?).unwrap_or_default();
            items.retain(|item| item.pinned);
            image_paths(&items)
        };
        let others = saved_images(&folder)
            .into_iter()
            .filter(|(path, _)| !pinned.contains(path));
        for (path, _) in others.skip(MAX_IMAGES) {
            let _ = std::fs::remove_file(path);
        }
        Ok(saved)
    };
    match kept() {
        Ok(Some(image)) => {
            crate::shelf::note(std::slice::from_ref(&image.path));
            let _ = app.emit_to("main", "clipboard-image-changed", image);
        }
        Ok(None) => {}
        Err(error) => crate::diagnostics::record("clipboard_image_failed", &error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_history_is_saved_encrypted() {
        let path = std::env::temp_dir().join(format!("bloom-history-{}.dat", std::process::id()));
        assert_eq!(read_private::<String>(&path), Ok(Vec::new()));
        let items = vec!["una clave".to_string(), "ñandú 😀".to_string()];
        write_private(&path, &items).unwrap();
        let raw = std::fs::read(&path).unwrap();
        assert!(!raw.windows(5).any(|bytes| bytes == b"clave"));
        assert_eq!(read_private(&path), Ok(items));
        std::fs::write(&path, b"not ours").unwrap();
        assert!(read_private::<String>(&path).is_err());
        write_private::<String>(&path, &[]).unwrap();
        assert!(!path.exists());
        write_private::<String>(&path, &[]).unwrap();
    }

    fn text(text: &str, at: i64, pinned: bool) -> ClipboardStoredItem {
        ClipboardStoredItem {
            text: Some(text.into()),
            at,
            pinned,
            ..Default::default()
        }
    }

    #[test]
    fn a_history_of_before_is_still_read() {
        let path = std::env::temp_dir().join(format!("bloom-rich-{}.dat", std::process::id()));
        // As 4.0 saves it, and as an older one did.
        let old = [
            r#"{"text":"hola","at":1790000000000}"#,
            "suelto",
            "{\"a\":1}",
        ];
        write_private(&path, &old).unwrap();
        assert_eq!(
            read_items(&path).unwrap(),
            [
                text("hola", 1_790_000_000_000, false),
                text("suelto", 0, false),
                text("{\"a\":1}", 0, false)
            ]
        );
        let items = [text("fijo", 5, true), text("otro", 6, false)];
        write_private(&path, &items).unwrap();
        assert_eq!(read_items(&path).unwrap(), items);
        std::fs::remove_file(&path).unwrap();
    }

    #[test]
    fn a_picture_is_copied_as_every_program_reads_it() {
        let picture = image::DynamicImage::new_rgba8(3, 2);
        let [(png_format, png), (dib_format, dib)] = picture_formats(&picture).unwrap();
        assert!(png.starts_with(b"\x89PNG"));
        assert_ne!(png_format, 0);
        assert_eq!(dib_format, 8);
        // The header with its own size, the width, the height and 24 bits.
        assert_eq!(dib[..12], [40, 0, 0, 0, 3, 0, 0, 0, 2, 0, 0, 0]);
        assert_eq!(dib[14], 24);
        assert_eq!(dib.len(), 40 + 2 * 12);
    }

    #[test]
    fn only_pictures_of_the_history_can_be_copied() {
        let folder = std::env::temp_dir().join(format!("bloom-own-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let inside = folder.join("a.png");
        std::fs::write(&inside, "x").unwrap();
        let own = |path: &Path| own_image(&folder, &path.to_string_lossy());
        assert_eq!(own(&inside), Ok(inside.clone()));
        assert!(own(&folder.join("gone.png"))
            .unwrap_err()
            .starts_with("ERR_NOT_FOUND"));
        for outside in [folder.join("..\\a.png"), "C:\\Windows\\win.ini".into()] {
            assert!(own(&outside).unwrap_err().starts_with("ERR_ACCESS_DENIED"));
        }
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn pictures_leave_with_the_history_that_had_them() {
        let folder = std::env::temp_dir().join(format!("bloom-images-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let picture = |name: &str| {
            let path = folder.join(name);
            std::fs::write(&path, "x").unwrap();
            path
        };
        let item = |path: &Path| ClipboardStoredItem {
            image: Some(Capture {
                path: path.to_string_lossy().into_owned(),
                width: 1,
                height: 1,
                thumbnail: String::new(),
            }),
            ..Default::default()
        };
        let (kept, left) = (picture("kept.png"), picture("left.png"));
        assert!(is_whole(&item(&kept), &folder));
        // A page can't name a file that isn't one of these pictures.
        assert!(!is_whole(&item(Path::new("C:\\Windows\\win.ini")), &folder));
        assert!(!is_whole(&item(&folder.join("gone.png")), &folder));
        assert!(!is_whole(&ClipboardStoredItem::default(), &folder));

        let list = image_paths(&[item(&kept), text("a", 0, false)]);
        // Just copied: the page may not have saved it yet.
        drop_images(&folder, &list, JUST_COPIED);
        assert!(left.exists());
        drop_images(&folder, &list, Duration::ZERO);
        assert!(kept.exists() && !left.exists());
        drop_images(&folder, &[], Duration::ZERO);
        assert!(saved_images(&folder).is_empty());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn should_emit_ignores_blank_text() {
        assert!(!should_emit("", false, false));
        assert!(!should_emit("   \r\n\t", false, false));
    }

    #[test]
    fn should_emit_ignores_our_own_paste() {
        assert!(!should_emit("hola", true, false));
    }

    #[test]
    fn should_emit_ignores_excluded_content() {
        assert!(!should_emit("clave-secreta", false, true));
    }

    #[test]
    fn should_emit_passes_normal_text() {
        assert!(should_emit("hola", false, false));
        assert!(should_emit("  hola  ", false, false));
    }

    #[test]
    fn password_managers_are_excluded() {
        let with =
            |mark: &'static str| move |name: PCWSTR| unsafe { name.to_string() }.unwrap() == mark;
        for mark in [
            "ExcludeClipboardContentFromMonitorProcessing",
            "Clipboard Viewer Ignore",
        ] {
            assert!(is_excluded(with(mark), None));
            assert!(is_excluded(with(mark), Some(1)));
        }
        // CanIncludeInClipboardHistory = 0.
        assert!(is_excluded(|_| false, Some(0)));
        // Plain copy, or an app that explicitly allows history.
        assert!(!is_excluded(with("HTML Format"), None));
        assert!(!is_excluded(|_| false, Some(1)));
    }

    #[test]
    fn should_emit_ignores_texts_over_the_limit() {
        assert!(should_emit(&"a".repeat(MAX_CHARS), false, false));
        assert!(!should_emit(&"a".repeat(MAX_CHARS + 1), false, false));
    }

    #[test]
    fn text_stops_at_nul_and_reads_one_char_past_the_limit() {
        let mut units: Vec<u16> = "hola".encode_utf16().collect();
        units.extend([0, b'x' as u16]);
        assert_eq!(text_from_utf16(&units), "hola");

        // 3000 accented chars: 2 bytes each in UTF-8, 1 unit in UTF-16.
        let long: Vec<u16> = "é".repeat(3000).encode_utf16().collect();
        assert_eq!(text_from_utf16(&long).chars().count(), MAX_CHARS + 1);
        // Emoji are two UTF-16 units but one char; never cut in half.
        let emoji: Vec<u16> = "😀".repeat(MAX_CHARS + 5).encode_utf16().collect();
        let out = text_from_utf16(&emoji);
        assert_eq!(out.chars().count(), MAX_CHARS + 1);
        assert!(out.chars().all(|c| c == '😀'));
    }
}
