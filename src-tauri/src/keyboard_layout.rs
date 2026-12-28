//! The keyboard language of the program in front, whether its input method writes
//! native letters, and Caps Lock.
//!
//! Each program has its own keyboard language and Windows tells nobody else when
//! it changes, so it is looked at a few times a second, only while the Island
//! shows it (`"keyboard"` in `bloom-status-widgets`) and somebody is there.
use crate::monitors::{emit_to_role, WindowRole};
use serde::Serialize;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::OnceLock;
use std::time::Duration;
use tauri::AppHandle;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::Globalization::{
    GetLocaleInfoEx, LCIDToLocaleName, LOCALE_SISO639LANGNAME, LOCALE_SLOCALIZEDDISPLAYNAME,
};
use windows::Win32::UI::Input::Ime::{ImmGetDefaultIMEWnd, IME_CMODE_NATIVE};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyState, GetKeyboardLayout, GetKeyboardLayoutList, HKL, VK_CAPITAL,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetGUIThreadInfo, GetWindowThreadProcessId, PeekMessageW, PostMessageW,
    SendMessageTimeoutW, GUITHREADINFO, MSG, PM_NOREMOVE, SMTO_ABORTIFHUNG, WM_IME_CONTROL,
    WM_INPUTLANGCHANGEREQUEST,
};

const LOOK_EVERY: Duration = Duration::from_millis(300);
const LOOK_WHILE_AWAY: Duration = Duration::from_secs(3);
const IMC_GETCONVERSIONMODE: usize = 1;

#[derive(Clone, Serialize, PartialEq, Debug)]
pub struct KeyboardLayoutInfo {
    tag: String,
    short_label: String,
    display_name: String,
    count: usize,
    /// The letter Windows shows for the input method: "あ" or "A", "中" or "英",
    /// "가" or "A". `None` for a keyboard without one.
    ime_mode: Option<String>,
    caps_lock: bool,
}

/// The last keyboard known: a console has none of its own to tell, and Bloom's
/// windows are not what the user writes in.
static LAST_LAYOUT: AtomicIsize = AtomicIsize::new(0);
static WATCHER: OnceLock<std::thread::Thread> = OnceLock::new();

/// The window with the text cursor in the program in front, unless it's Bloom.
fn typing_window() -> Option<(HWND, u32)> {
    unsafe {
        let front = GetForegroundWindow();
        let mut pid = 0;
        let thread = GetWindowThreadProcessId(front, Some(&mut pid));
        if thread == 0 || pid == std::process::id() {
            return None;
        }
        // The window of a Store app belongs to a host; the one inside has the focus.
        let mut info = GUITHREADINFO {
            cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
            ..Default::default()
        };
        let focus = GetGUIThreadInfo(thread, &mut info)
            .ok()
            .map(|()| info.hwndFocus)
            .filter(|focus| !focus.is_invalid());
        match focus {
            Some(focus) => Some((focus, GetWindowThreadProcessId(focus, None))),
            None => Some((front, thread)),
        }
    }
}

fn layouts() -> Vec<HKL> {
    unsafe {
        let mut list = vec![HKL::default(); GetKeyboardLayoutList(None).max(0) as usize];
        let filled = GetKeyboardLayoutList(Some(&mut list)).max(0) as usize;
        list.truncate(filled);
        list
    }
}

/// The language of a keyboard is the low half of its handle.
fn language(layout: HKL) -> u16 {
    layout.0 as usize as u16
}

fn layout_in_use(window: Option<(HWND, u32)>) -> HKL {
    let own = window.map_or(HKL::default(), |(_, thread)| unsafe {
        GetKeyboardLayout(thread)
    });
    if !own.0.is_null() {
        LAST_LAYOUT.store(own.0 as isize, Ordering::Relaxed);
        return own;
    }
    match LAST_LAYOUT.load(Ordering::Relaxed) {
        0 => layouts().first().copied().unwrap_or_default(),
        last => HKL(last as *mut _),
    }
}

fn text(buffer: &[u16], written: i32) -> String {
    // The length Windows gives counts the final zero.
    let end = usize::try_from(written - 1).unwrap_or(0);
    String::from_utf16_lossy(&buffer[..end.min(buffer.len())])
}

/// Its tag ("es-BO"), two letters ("ES") and name ("Español (Bolivia)").
fn names(language: u16) -> (String, String, String) {
    let mut buffer = [0u16; 128];
    let written = unsafe { LCIDToLocaleName(u32::from(language), Some(&mut buffer), 0) };
    let tag = text(&buffer, written);
    let wide: Vec<u16> = tag.encode_utf16().chain([0]).collect();
    let info = |kind: u32| {
        let mut buffer = [0u16; 256];
        let name = PCWSTR(wide.as_ptr());
        let written = unsafe { GetLocaleInfoEx(name, kind, Some(&mut buffer)) };
        text(&buffer, written)
    };
    let short = info(LOCALE_SISO639LANGNAME).to_uppercase();
    (tag, short, info(LOCALE_SLOCALIZEDDISPLAYNAME))
}

/// The letter for an input method, by the primary language of its keyboard.
fn ime_letter(language: u16, native: bool) -> Option<&'static str> {
    Some(match (language & 0x3FF, native) {
        (0x04, true) => "中",
        (0x04, false) => "英",
        (0x11, true) => "あ",
        (0x12, true) => "가",
        (0x11 | 0x12, false) => "A",
        _ => return None,
    })
}

fn ime_mode(window: HWND, language: u16) -> Option<String> {
    ime_letter(language, false)?;
    unsafe {
        let ime = ImmGetDefaultIMEWnd(window);
        if ime.is_invalid() {
            return None;
        }
        let mut mode = 0usize;
        // A program that stopped answering must not stop this too.
        let answered = SendMessageTimeoutW(
            ime,
            WM_IME_CONTROL,
            WPARAM(IMC_GETCONVERSIONMODE),
            LPARAM(0),
            SMTO_ABORTIFHUNG,
            50,
            Some(&mut mode),
        );
        if answered.0 == 0 {
            return None;
        }
        ime_letter(language, mode as u32 & IME_CMODE_NATIVE.0 != 0).map(str::to_string)
    }
}

fn caps_lock() -> bool {
    unsafe {
        // Looking at its messages is what brings a thread's key states up to date.
        let mut message = MSG::default();
        let _ = PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE);
        GetKeyState(i32::from(VK_CAPITAL.0)) & 1 != 0
    }
}

fn read() -> KeyboardLayoutInfo {
    let window = typing_window();
    let language = language(layout_in_use(window));
    let (tag, short_label, display_name) = names(language);
    KeyboardLayoutInfo {
        tag,
        short_label,
        display_name,
        count: layouts().len(),
        ime_mode: window.and_then(|(window, _)| ime_mode(window, language)),
        caps_lock: caps_lock(),
    }
}

/// The one after `current`, back to the first after the last.
fn next_layout(all: &[HKL], current: HKL) -> Option<HKL> {
    let at = all.iter().position(|layout| *layout == current);
    let next = at.map_or(0, |at| (at + 1) % all.len());
    all.get(next).copied().filter(|next| *next != current)
}

fn cycle() -> Result<KeyboardLayoutInfo, String> {
    let window = typing_window();
    let current = layout_in_use(window);
    let (Some((target, thread)), Some(next)) = (window, next_layout(&layouts(), current)) else {
        return Ok(read());
    };
    unsafe {
        PostMessageW(
            Some(target),
            WM_INPUTLANGCHANGEREQUEST,
            WPARAM(0),
            LPARAM(next.0 as isize),
        )
        // A program running as administrator doesn't take it.
        .map_err(|error| crate::errors::from_hresult(error.code(), "keyboard"))?;
        // It changes when the program gets to it.
        for _ in 0..15 {
            std::thread::sleep(Duration::from_millis(20));
            if GetKeyboardLayout(thread) != current {
                break;
            }
        }
    }
    Ok(read())
}

#[tauri::command(async)]
pub fn get_keyboard_layout() -> KeyboardLayoutInfo {
    read()
}

#[tauri::command(async)]
pub fn cycle_keyboard_layout() -> Result<KeyboardLayoutInfo, String> {
    cycle()
}

fn is_shown(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, "bloom-status-widgets")
        .is_some_and(|widgets| widgets.contains("\"keyboard\""))
}

pub fn start(app: AppHandle) {
    crate::utils::on_setting_change(&app, "bloom-status-widgets", |_| {
        if let Some(watcher) = WATCHER.get() {
            watcher.unpark();
        }
    });
    let watcher = std::thread::spawn(move || {
        let mut last = None;
        loop {
            if !is_shown(&app) {
                last = None;
                std::thread::park();
                continue;
            }
            if crate::services::away() {
                std::thread::park_timeout(LOOK_WHILE_AWAY);
                continue;
            }
            let now = read();
            if last.as_ref() != Some(&now) {
                emit_to_role(
                    &app,
                    WindowRole::Notch,
                    "keyboard-layout-changed",
                    now.clone(),
                );
                last = Some(now);
            }
            std::thread::park_timeout(LOOK_EVERY);
        }
    });
    let _ = WATCHER.set(watcher.thread().clone());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_keyboard_has_its_names() {
        let (tag, short, name) = names(0x0409);
        assert_eq!((tag.as_str(), short.as_str()), ("en-US", "EN"));
        assert!(!name.is_empty() && !name.contains('\0'));
        assert_eq!(names(0x400A).0, "es-BO");
    }

    #[test]
    fn keyboards_go_round() {
        let layout = |id: isize| HKL(id as *mut _);
        let all = [layout(1), layout(2), layout(3)];
        assert_eq!(next_layout(&all, layout(1)), Some(layout(2)));
        assert_eq!(next_layout(&all, layout(3)), Some(layout(1)));
        // One that was removed meanwhile.
        assert_eq!(next_layout(&all, layout(9)), Some(layout(1)));
        assert_eq!(next_layout(&all[..1], layout(1)), None);
        assert_eq!(next_layout(&[], layout(1)), None);
    }

    #[test]
    fn only_east_asian_keyboards_have_a_mode() {
        assert_eq!(ime_letter(0x0411, true), Some("あ"));
        assert_eq!(ime_letter(0x0411, false), Some("A"));
        assert_eq!(ime_letter(0x0804, true), Some("中"));
        assert_eq!(ime_letter(0x0412, true), Some("가"));
        assert_eq!(ime_letter(0x400A, true), None);
    }
}
