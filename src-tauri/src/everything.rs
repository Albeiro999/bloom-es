//! File search through Voidtools Everything, over its public IPC (`WM_COPYDATA`).
//! Off unless `bloom-search-everything` is on, and quiet when Everything isn't running.
//! What is searched and what is found is never logged.

use std::cell::RefCell;
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::DataExchange::COPYDATASTRUCT;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, FindWindowW,
    MsgWaitForMultipleObjectsEx, PeekMessageW, RegisterClassExW, SendMessageTimeoutW, HWND_MESSAGE,
    MSG, MWMO_INPUTAVAILABLE, PM_REMOVE, QS_SENDMESSAGE, SMTO_ABORTIFHUNG, WINDOW_EX_STYLE,
    WINDOW_STYLE, WM_COPYDATA, WNDCLASSEXW,
};

const CLASS: PCWSTR = w!("BloomEverythingReply");
/// `EVERYTHING_IPC_COPYDATAQUERYW`.
const COPYDATA_QUERY: usize = 2;
/// Ours to choose: Everything sends it back with the answer.
const REPLY_ID: u32 = 0x424C_4D45;
const SEND_TIMEOUT_MS: u32 = 500;
const REPLY_TIMEOUT: Duration = Duration::from_secs(1);
const MAX_REPLY: usize = 4 * 1024 * 1024;
const DEFAULT_LIMIT: usize = 20;
const MAX_LIMIT: usize = 100;
const MAX_QUERY: usize = 512;
/// The longest path Windows takes, in UTF-16 units.
const MAX_PATH_UNITS: usize = 32_767;
const HEADER: usize = 7 * 4;
const ITEM: usize = 3 * 4;

thread_local! {
    static REPLY: RefCell<Option<Vec<u8>>> = const { RefCell::new(None) };
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
pub struct EverythingResult {
    pub name: String,
    /// The full path, the name included.
    pub path: String,
    pub is_dir: bool,
}

fn everything_window() -> Option<HWND> {
    // The second is the 1.5 alpha, which runs as an instance of its own.
    [
        w!("EVERYTHING_TASKBAR_NOTIFICATION"),
        w!("EVERYTHING_TASKBAR_NOTIFICATION_(1.5a)"),
    ]
    .into_iter()
    .find_map(|class| unsafe { FindWindowW(class, PCWSTR::null()) }.ok())
}

#[tauri::command(async)]
pub fn is_everything_available() -> bool {
    everything_window().is_some()
}

#[tauri::command(async)]
pub fn search_everything(
    app: AppHandle,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<EverythingResult>, String> {
    let on = crate::utils::get_setting_str(&app, "bloom-search-everything");
    if on.as_deref() != Some("true") {
        return Ok(Vec::new());
    }
    let limit = limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    Ok(search(&query, limit).unwrap_or_default())
}

/// `None` when Everything isn't running or doesn't answer in time.
fn search(query: &str, limit: usize) -> Option<Vec<EverythingResult>> {
    let text: String = query
        .trim()
        .chars()
        .filter(|c| *c != '\0')
        .take(MAX_QUERY)
        .collect();
    if text.is_empty() {
        return Some(Vec::new());
    }
    let everything = everything_window()?;
    let window = reply_window()?;
    let bytes = ask(everything, window, limit, &text);
    let _ = unsafe { DestroyWindow(window) };
    bytes.map(|bytes| read_list(&bytes))
}

/// A message-only window on this thread, where the answer arrives.
fn reply_window() -> Option<HWND> {
    static REGISTERED: OnceLock<bool> = OnceLock::new();
    unsafe {
        let instance = GetModuleHandleW(None).unwrap_or_default().into();
        let registered = *REGISTERED.get_or_init(|| {
            let class = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                lpfnWndProc: Some(reply_proc),
                hInstance: instance,
                lpszClassName: CLASS,
                ..Default::default()
            };
            RegisterClassExW(&class) != 0
        });
        if !registered {
            return None;
        }
        CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            CLASS,
            PCWSTR::null(),
            WINDOW_STYLE::default(),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            Some(instance),
            None,
        )
        .ok()
    }
}

unsafe extern "system" fn reply_proc(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if message == WM_COPYDATA {
        if let Some(data) = (lparam.0 as *const COPYDATASTRUCT).as_ref() {
            if data.dwData == REPLY_ID as usize && !data.lpData.is_null() {
                let length = (data.cbData as usize).min(MAX_REPLY);
                let bytes = std::slice::from_raw_parts(data.lpData as *const u8, length);
                REPLY.with(|reply| *reply.borrow_mut() = Some(bytes.to_vec()));
                return LRESULT(1);
            }
        }
    }
    DefWindowProcW(window, message, wparam, lparam)
}

fn ask(everything: HWND, window: HWND, limit: usize, text: &str) -> Option<Vec<u8>> {
    let take = || REPLY.with(|reply| reply.borrow_mut().take());
    take();
    // Window handles fit in 32 bits, which is all the protocol has room for.
    let mut query = query_bytes(window.0 as usize as u32, limit as u32, text);
    let data = COPYDATASTRUCT {
        dwData: COPYDATA_QUERY,
        cbData: query.len() as u32,
        lpData: query.as_mut_ptr().cast(),
    };
    let sent = unsafe {
        SendMessageTimeoutW(
            everything,
            WM_COPYDATA,
            WPARAM(window.0 as usize),
            LPARAM(&raw const data as isize),
            SMTO_ABORTIFHUNG,
            SEND_TIMEOUT_MS,
            None,
        )
    };
    let start = Instant::now();
    loop {
        // It may be here already: sent messages are dispatched while ours is sending.
        if let Some(bytes) = take() {
            return Some(bytes);
        }
        let left = REPLY_TIMEOUT.saturating_sub(start.elapsed());
        if sent.0 == 0 || left.is_zero() {
            return None;
        }
        unsafe {
            MsgWaitForMultipleObjectsEx(
                None,
                left.as_millis() as u32,
                QS_SENDMESSAGE,
                MWMO_INPUTAVAILABLE,
            );
            let mut message = MSG::default();
            while PeekMessageW(&mut message, Some(window), 0, 0, PM_REMOVE).as_bool() {
                DispatchMessageW(&message);
            }
        }
    }
}

/// `EVERYTHING_IPC_QUERYW`.
fn query_bytes(reply: u32, max: u32, text: &str) -> Vec<u8> {
    // Reply window, reply id, search flags, offset, most results.
    let mut bytes: Vec<u8> = [reply, REPLY_ID, 0, 0, max]
        .into_iter()
        .flat_map(u32::to_le_bytes)
        .collect();
    let units = text.encode_utf16().chain(std::iter::once(0));
    bytes.extend(units.flat_map(u16::to_le_bytes));
    bytes
}

fn number(bytes: &[u8], at: usize) -> Option<u32> {
    let four = bytes.get(at..at.checked_add(4)?)?;
    Some(u32::from_le_bytes(four.try_into().ok()?))
}

/// The NUL-terminated UTF-16 string at `at`.
fn string(bytes: &[u8], at: u32) -> Option<String> {
    let mut units = Vec::new();
    for pair in bytes.get(at as usize..)?.chunks_exact(2) {
        match u16::from_le_bytes([pair[0], pair[1]]) {
            0 => return Some(String::from_utf16_lossy(&units)),
            _ if units.len() >= MAX_PATH_UNITS => return None,
            unit => units.push(unit),
        }
    }
    None
}

fn read_item(bytes: &[u8], item: &[u8]) -> Option<EverythingResult> {
    let flags = number(item, 0)?;
    let name = string(bytes, number(item, 4)?)?;
    let folder = string(bytes, number(item, 8)?)?;
    if name.is_empty() {
        return None;
    }
    let path = match folder.strip_suffix('\\').unwrap_or(&folder) {
        "" => name.clone(),
        folder => format!("{folder}\\{name}"),
    };
    Some(EverythingResult {
        name,
        path,
        // A folder or a drive.
        is_dir: flags & 3 != 0,
    })
}

/// `EVERYTHING_IPC_LISTW`, which comes from another process: nothing in it is trusted.
fn read_list(bytes: &[u8]) -> Vec<EverythingResult> {
    // The sixth number of the header: how many items follow it.
    let (Some(count), Some(items)) = (number(bytes, 5 * 4), bytes.get(HEADER..)) else {
        return Vec::new();
    };
    items
        .chunks_exact(ITEM)
        .take((count as usize).min(MAX_LIMIT))
        .filter_map(|item| read_item(bytes, item))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A list as Everything lays it out: header, items, then the strings.
    fn list(items: &[(u32, &str, &str)]) -> Vec<u8> {
        let count = items.len() as u32;
        let mut head: Vec<u32> = vec![0, 0, count, 0, 0, count, 0];
        let start = HEADER + items.len() * ITEM;
        let mut strings = Vec::new();
        for (flags, name, folder) in items {
            head.push(*flags);
            for text in [name, folder] {
                head.push((start + strings.len()) as u32);
                let units = text.encode_utf16().chain(std::iter::once(0));
                strings.extend(units.flat_map(u16::to_le_bytes));
            }
        }
        let mut bytes: Vec<u8> = head.into_iter().flat_map(u32::to_le_bytes).collect();
        bytes.extend(strings);
        bytes
    }

    fn found(name: &str, path: &str, is_dir: bool) -> EverythingResult {
        EverythingResult {
            name: name.into(),
            path: path.into(),
            is_dir,
        }
    }

    #[test]
    fn a_list_is_read_with_full_paths() {
        let bytes = list(&[
            (0, "notepad.exe", "C:\\Windows"),
            (1, "Windows", "C:\\"),
            (2, "D:", ""),
        ]);
        assert_eq!(
            read_list(&bytes),
            [
                found("notepad.exe", "C:\\Windows\\notepad.exe", false),
                found("Windows", "C:\\Windows", true),
                found("D:", "D:", true),
            ]
        );
    }

    #[test]
    fn a_query_is_packed_as_everything_expects() {
        let bytes = query_bytes(7, 20, "a");
        assert_eq!(bytes.len(), 5 * 4 + 2 * 2);
        assert_eq!(number(&bytes, 0), Some(7));
        assert_eq!(number(&bytes, 4), Some(REPLY_ID));
        assert_eq!(number(&bytes, 16), Some(20));
        assert_eq!(&bytes[20..], [b'a', 0, 0, 0]);
    }

    #[test]
    fn truncated_and_garbage_answers_do_not_panic() {
        let bytes = list(&[(0, "a.txt", "C:\\x"), (1, "b", "C:\\y")]);
        for length in 0..bytes.len() {
            assert!(read_list(&bytes[..length]).len() < 2);
            read_list(&vec![0xFF; length]);
        }
    }

    #[test]
    fn items_that_point_outside_the_list_are_skipped() {
        let mut bytes = list(&[(0, "a.txt", "C:\\x"), (0, "b.txt", "C:\\y")]);
        bytes[HEADER + 4..HEADER + 8].copy_from_slice(&u32::MAX.to_le_bytes());
        assert_eq!(read_list(&bytes), [found("b.txt", "C:\\y\\b.txt", false)]);
    }

    #[test]
    #[ignore = "needs Everything running"]
    fn everything_finds_notepad() {
        assert!(!search("notepad.exe", 5).unwrap().is_empty());
    }
}
