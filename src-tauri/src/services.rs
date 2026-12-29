use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::mpsc::{channel, sync_channel, Sender, SyncSender};
use std::sync::{
    atomic::{AtomicBool, AtomicI64, AtomicIsize, AtomicU32, AtomicU64, AtomicU8, Ordering},
    Mutex, OnceLock,
};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use windows::core::BOOL;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetWindowLongW, GetWindowThreadProcessId, IsWindowVisible, SetWindowsHookExW,
    GWL_EXSTYLE, MSLLHOOKSTRUCT, WH_MOUSE_LL, WM_LBUTTONDOWN, WM_MOUSEMOVE, WM_RBUTTONDOWN,
    WS_EX_TRANSPARENT,
};

use crate::geometry::{DockPlace, DockSide, IslandPlace};
pub(crate) use crate::hud_service as hud;
use crate::monitors::{emit_to_role, labels_for_role, MonitorInfo, WindowRole};
pub(crate) use crate::window_tracker::*;

static KEYBOARD_HOOK_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
/// Physical Win key state, tracked so Win+1-9 can be claimed while the Win key
/// itself keeps flowing to the shell (a lone Win tap must still open Start).
static WIN_KEY_DOWN: AtomicBool = AtomicBool::new(false);
/// Key of the currently held Win combo (1-9, T or B), 0 when none. Key
/// auto-repeat re-fires the keydown; only the first press may toggle an app.
static WIN_NUMBER_HELD: AtomicU8 = AtomicU8::new(0);
/// Virtual key Microsoft documents as "unassigned", used as the mask key.
/// See `send_start_menu_mask`.
const MASK_VK: u16 = 0xE8;

/// The thread that holds the keyboard hook, 0 while there is none.
static KEYBOARD_HOOK_THREAD: AtomicU32 = AtomicU32::new(0);
/// Windows removes a hook that once took too long, and says nothing: this puts
/// it back.
const KEYBOARD_HOOK_RENEWAL_MS: u32 = 60_000;

/// Win+1-9, the Win key on its own and Alt+Tab are the only features that need a
/// global keyboard hook: Explorer already registers those hotkeys, so
/// `RegisterHotKey` can't claim them. Volume and brightness keys are left to
/// Windows, and Bloom's overlays follow the resulting changes instead. The hook only
/// exists while Win+1-9 is in use (the dock replaces the taskbar and the setting is
/// on), the Win key opens the search or Alt+Tab is Bloom's (both off by default);
/// the rest of the time Bloom doesn't see the keyboard at all.
///
/// Every key pressed in Windows waits for the thread that installed the hook,
/// so it has one of its own, where nothing else can hold it up.
fn sync_keyboard_hook(app_handle: &AppHandle) {
    use windows::Win32::UI::WindowsAndMessaging::{PostThreadMessageW, WM_QUIT};
    let _ = KEYBOARD_HOOK_APP_HANDLE.get_or_init(|| app_handle.clone());
    let wanted = win_key_opens_search()
        || crate::alt_tab::enabled(app_handle)
        || (NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
            && primary_native_taskbar_hidden()
            && dock_win_number_enabled());
    let thread = KEYBOARD_HOOK_THREAD.load(Ordering::Relaxed);
    if wanted && thread == 0 {
        // Only the visibility worker comes here, so the id is set before the
        // next look.
        let (started, ready) = channel();
        std::thread::spawn(move || run_keyboard_hook_thread(started));
        KEYBOARD_HOOK_THREAD.store(ready.recv().unwrap_or(0), Ordering::Relaxed);
    } else if !wanted && thread != 0 {
        let _ = unsafe { PostThreadMessageW(thread, WM_QUIT, WPARAM(0), LPARAM(0)) };
        KEYBOARD_HOOK_THREAD.store(0, Ordering::Relaxed);
    }
}

fn run_keyboard_hook_thread(started: Sender<u32>) {
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetMessageW, PeekMessageW, SetTimer, UnhookWindowsHookEx, MSG, PM_NOREMOVE, WH_KEYBOARD_LL,
        WM_TIMER,
    };
    let install = || unsafe {
        SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook_proc), None, 0)
            .inspect_err(|error| {
                crate::diagnostics::record("keyboard_hook", &format!("install failed: {error}"));
            })
            .ok()
    };
    unsafe {
        let mut message = MSG::default();
        // Gives the thread its message queue before anyone posts to it.
        let _ = PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE);
        WIN_KEY_DOWN.store(false, Ordering::Relaxed);
        WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
        WIN_KEY_ALONE.store(false, Ordering::Relaxed);
        crate::alt_tab::set_closed();
        let mut hook = install();
        SetTimer(None, 0, KEYBOARD_HOOK_RENEWAL_MS, None);
        let _ = started.send(GetCurrentThreadId());
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            if message.message == WM_TIMER {
                if let Some(old) = hook.take() {
                    let _ = UnhookWindowsHookEx(old);
                }
                hook = install();
            }
        }
        if let Some(hook) = hook {
            let _ = UnhookWindowsHookEx(hook);
        }
    }
}

/// Maps the top-row digit keys `1`-`9` to the zero-based dock slot.
fn win_number_index(vk: u16) -> Option<u8> {
    match vk {
        0x31..=0x39 => Some((vk - 0x31) as u8),
        _ => None,
    }
}

/// What Bloom does with a key pressed along with Win.
#[derive(Clone, Copy, PartialEq, Debug)]
enum WinCombo {
    /// Win+1-9: the program at that place in the dock.
    Slot(u8),
    /// Win+T: the keyboard goes to the dock, as it went to the taskbar.
    Dock,
    /// Win+B: to the Island, as it went to the notification area.
    Notch,
}

fn win_combo(vk: u16) -> Option<WinCombo> {
    match vk {
        0x54 => Some(WinCombo::Dock),
        0x42 => Some(WinCombo::Notch),
        _ => win_number_index(vk).map(WinCombo::Slot),
    }
}

/// Moves the keyboard to the first dock or Island and tells its page, which
/// gives it back when it is done (`set_dock_keyboard_focus`, `search_focus`).
fn give_keyboard(combo: WinCombo) {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get().cloned() else {
        return;
    };
    let (label, event) = match combo {
        WinCombo::Dock => ("dock", "dock-keyboard-focus"),
        _ => ("main", "notch-keyboard-focus"),
    };
    tauri::async_runtime::spawn(async move {
        if wake_webview(&app, label) {
            let _ = app.emit_to(label, "windows-changed", ());
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
        let Some(window) = app.get_webview_window(label) else {
            return;
        };
        if combo == WinCombo::Dock {
            let _ = crate::commands::take_dock_keyboard(&window);
        } else {
            crate::launcher::take_keyboard(&window);
        }
        let _ = app.emit_to(label, event, serde_json::json!({}));
    });
}

/// The dock's Win+Number replacement can be turned off in Settings > Dock.
fn dock_win_number_enabled() -> bool {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get() else {
        return true;
    };
    crate::utils::get_setting_str(app, "bloom-dock-win-number-enabled")
        .map(|v| v != "false")
        .unwrap_or(true)
}

/// The Win key on its own opens Bloom's search instead of the Start menu: off
/// unless the user turned it on, and only while there is a search to open.
fn win_key_opens_search() -> bool {
    KEYBOARD_HOOK_APP_HANDLE.get().is_some_and(|app| {
        ["bloom-search-win-key", "bloom-search-enabled"]
            .iter()
            .all(|key| crate::utils::get_setting_str(app, key).as_deref() == Some("true"))
    })
}

/// The Win key was pressed with nothing else held, and nothing was pressed since.
static WIN_KEY_ALONE: AtomicBool = AtomicBool::new(false);

/// Follows the Win key and says when it was tapped on its own. `held`: it, or
/// another key that makes a combination, was already down before this event.
fn win_key_tapped(alone: &AtomicBool, is_win: bool, is_down: bool, held: bool) -> bool {
    if !is_win {
        // Its release too: Win+D may let go of the D last.
        alone.store(false, Ordering::Relaxed);
        return false;
    }
    if !is_down {
        return alone.swap(false, Ordering::Relaxed);
    }
    // A held key repeats its press. That one leaves things as they were.
    if !held {
        alone.store(true, Ordering::Relaxed);
    }
    false
}

/// Whether a key that makes a combination with the Win key is down, the other Win
/// key included. Asked from the hook, it doesn't count the event being handled.
fn combination_key_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    [VK_LWIN, VK_RWIN, VK_CONTROL, VK_MENU, VK_SHIFT]
        .iter()
        .any(|key| unsafe { GetAsyncKeyState(i32::from(key.0)) } < 0)
}

/// Opens the search in place of the Start menu, but in a game or anything else that
/// owns the screen, where the key keeps doing what Windows does.
fn open_search_from_win_key() {
    let front = unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() };
    if !win_key_opens_search() || !dock_popup_allowed() || is_window_fullscreen(front) {
        return;
    }
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get().cloned() else {
        return;
    };
    // Before Windows hears of the release: then it isn't a tap of Win for the shell.
    send_start_menu_mask();
    // Off the hook thread: every key waits for it.
    tauri::async_runtime::spawn(async move {
        crate::launcher::open_search_from_win_key(&app);
    });
}

/// Whether one of Bloom's HUD overlays is enabled (`bloom-volume-overlay-enabled`,
/// `bloom-brightness-overlay-enabled`). With an overlay off, the matching keys
/// and the native flyout are left to Windows instead of being taken over.
fn overlay_enabled(app: &AppHandle, key: &str) -> bool {
    crate::utils::get_setting_str(app, key)
        .map(|v| v != "false")
        .unwrap_or(true)
}

/// Sends brightness for window state (notch slider, overlay) and sends a
/// targeted HUD event to the overlay on the display under the pointer.
pub fn emit_brightness_change(app: &AppHandle, brightness: u32) {
    let event = BrightnessChangeEvent { brightness };
    for role in [WindowRole::Notch, WindowRole::Overlay] {
        emit_to_role(app, role, "brightness-change", event.clone());
    }
    if let Some(label) = crate::monitors::active_overlay_label(app) {
        wake_webview(app, &label);
        let _ = app.emit_to(label, "overlay-brightness", event);
    }
}

fn emit_volume_change(app: &AppHandle, event: VolumeChangeEvent) {
    for role in [WindowRole::Notch, WindowRole::Overlay] {
        emit_to_role(app, role, "volume-change", event.clone());
    }
    if let Some(label) = crate::monitors::active_overlay_label(app) {
        wake_webview(app, &label);
        let _ = app.emit_to(label, "overlay-volume", event);
    }
}

/// Physical Win state straight from the OS. The tracked flag can go stale when
/// a keyup is never delivered (secure desktop, keyboard unplugged, hook
/// timeout); without this check a stale flag would swallow digits forever.
fn win_key_physically_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LWIN, VK_RWIN};
    unsafe {
        (GetAsyncKeyState(VK_LWIN.0 as i32) as u16 & 0x8000) != 0
            || (GetAsyncKeyState(VK_RWIN.0 as i32) as u16 & 0x8000) != 0
    }
}

/// Explorer opens the Start menu when it only sees a Win keydown and keyup.
/// Swallowing a Win+Number combo would look exactly like that on Win release,
/// so a tap of an unassigned key is injected first — the same trick as
/// AutoHotkey's `#MenuMaskKey` — making the shell treat Win as a real modifier.
/// Windows with a menu bar open it on a lone Alt in the same way, and the same
/// tap stops them (see launcher.rs).
pub(crate) fn send_start_menu_mask() {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
    };
    let mask = VIRTUAL_KEY(MASK_VK);
    let inputs = [
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: mask,
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: mask,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

/// Hands the slot to the dock window, whose click handler already knows how to
/// focus a running window or launch a pinned app.
fn emit_dock_win_number(index: u8) {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get().cloned() else {
        return;
    };
    // Never block the input pipeline on WebView IPC. The dock on the display
    // under the pointer owns Win+Number, like the taskbar on that display.
    tauri::async_runtime::spawn(async move {
        if let Some(label) = crate::monitors::active_dock_label(&app) {
            if wake_webview(&app, &label) {
                // It has to learn first what opened and closed while it slept.
                let _ = app.emit_to(&label, "windows-changed", ());
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            let _ = app.emit_to(label, "dock-win-number", index);
        }
    });
}

unsafe extern "system" fn keyboard_hook_proc(
    code: i32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_LWIN, VK_RWIN};
    use windows::Win32::UI::WindowsAndMessaging::{
        KBDLLHOOKSTRUCT, LLKHF_ALTDOWN, LLKHF_INJECTED, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN,
        WM_SYSKEYUP,
    };
    if code >= 0 {
        let kb = *(lparam.0 as *const KBDLLHOOKSTRUCT);
        let vk_code = VIRTUAL_KEY(kb.vkCode as u16);
        let is_down = wparam.0 == WM_KEYDOWN as usize || wparam.0 == WM_SYSKEYDOWN as usize;
        let is_up = wparam.0 == WM_KEYUP as usize || wparam.0 == WM_SYSKEYUP as usize;
        let injected = (kb.flags.0 & LLKHF_INJECTED.0) != 0;
        let is_win = vk_code == VK_LWIN || vk_code == VK_RWIN;

        // One that was sent, as by a remote desktop, gets Windows' own Alt+Tab.
        if let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get().filter(|_| !injected) {
            let alt = (kb.flags.0 & LLKHF_ALTDOWN.0) != 0;
            if crate::alt_tab::on_key(app, vk_code, is_down, alt) {
                return windows::Win32::Foundation::LRESULT(1);
            }
        }

        // A key sent by another program makes a combination too, but a Win key that
        // was sent (Bloom's own Start button) always opens the Start menu.
        if !(is_win && injected) {
            let held = is_win && is_down && combination_key_down();
            if win_key_tapped(&WIN_KEY_ALONE, is_win, is_down, held) {
                open_search_from_win_key();
            }
        }

        // Only physical presses drive the Win+Number replacement; injected
        // events (our own Start taps and mask key) must not re-enter it.
        if !injected {
            if is_win {
                if is_down {
                    WIN_KEY_DOWN.store(true, Ordering::Relaxed);
                    // A fresh Win press always starts a fresh combo, even if the
                    // previous digit's keyup was missed.
                    WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
                } else if is_up {
                    WIN_KEY_DOWN.store(false, Ordering::Relaxed);
                    WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
                }
            } else if WIN_KEY_DOWN.load(Ordering::Relaxed) {
                if let Some(combo) = win_combo(vk_code.0) {
                    let slot = vk_code.0 as u8;
                    if is_up {
                        let _ = WIN_NUMBER_HELD.compare_exchange(
                            slot,
                            0,
                            Ordering::Relaxed,
                            Ordering::Relaxed,
                        );
                    } else if is_down {
                        if !win_key_physically_down() {
                            WIN_KEY_DOWN.store(false, Ordering::Relaxed);
                            WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
                        } else if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
                            && primary_native_taskbar_hidden()
                            && dock_win_number_enabled()
                            // A game on the whole screen keeps its letters.
                            && (matches!(combo, WinCombo::Slot(_))
                                || !is_window_fullscreen(
                                    windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow(),
                                ))
                        {
                            if WIN_NUMBER_HELD.swap(slot, Ordering::Relaxed) != slot {
                                send_start_menu_mask();
                                match combo {
                                    WinCombo::Slot(index) => emit_dock_win_number(index),
                                    combo => give_keyboard(combo),
                                }
                            }
                            return windows::Win32::Foundation::LRESULT(1);
                        }
                    }
                }
            }
        }
    }
    windows::Win32::UI::WindowsAndMessaging::CallNextHookEx(None, code, wparam, lparam)
}

use crate::state::*;
use crate::types::*;
use crate::utils::*;

/// Follows Explorer's windows, to hide the taskbar again as soon as Explorer
/// shows or moves it. Only Explorer's: these events come from every program for
/// each thing that moves on screen, the pointer and the text cursor included,
/// and each one would wake Bloom. Runs on the display monitor's thread, again
/// whenever Explorer rebuilds its taskbar.
unsafe fn follow_native_taskbar(hooks: &mut Vec<windows::Win32::UI::Accessibility::HWINEVENTHOOK>) {
    use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent};
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowW, EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, WINEVENT_OUTOFCONTEXT,
    };

    for hook in hooks.drain(..) {
        let _ = UnhookWinEvent(hook);
    }
    let mut explorer = 0u32;
    if let Ok(taskbar) = FindWindowW(windows::core::w!("Shell_TrayWnd"), None) {
        GetWindowThreadProcessId(taskbar, Some(&mut explorer));
    }
    if explorer == 0 {
        // Bloom started first. Explorer says when its taskbar is ready.
        return;
    }
    // Both "Show" and "Location Change" (happen when maximizing/switching apps)
    for event in [EVENT_OBJECT_SHOW, EVENT_OBJECT_LOCATIONCHANGE] {
        hooks.push(SetWinEventHook(
            event,
            event,
            None,
            Some(taskbar_event_proc),
            explorer,
            0,
            WINEVENT_OUTOFCONTEXT,
        ));
    }
}

pub fn setup_thumbnail_capture(_app_handle: AppHandle) {
    unsafe {
        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZEEND, EVENT_SYSTEM_MINIMIZESTART,
            WINEVENT_OUTOFCONTEXT,
        };

        let hook = SetWinEventHook(
            EVENT_SYSTEM_MINIMIZESTART,
            EVENT_SYSTEM_MINIMIZEEND,
            None,
            Some(thumbnail_capture_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        Box::leak(Box::new(hook));

        let focus_hook = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(focus_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        Box::leak(Box::new(focus_hook));
    }
}

unsafe extern "system" fn focus_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _ms_event_time: u32,
) {
    wake_visibility_worker();
    if hwnd.0.is_null() {
        return;
    }
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    let start = if is_start_menu_process(pid) {
        hwnd.0 as isize
    } else {
        0
    };
    START_MENU_HWND.store(start, Ordering::Relaxed);
    // Foreground moved — e.g. Snipping Tool opened/closed or got minimised.
    CAPTURE_RECHECK.store(true, Ordering::Relaxed);
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, IsWindow, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    if !IsWindow(Some(hwnd)).as_bool() {
        return;
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return;
    }

    let my_pid = std::process::id();
    // Of Bloom's own windows only the settings are in the dock. With any other
    // in front, the last program stays the active one.
    let app = WINDOW_CHANGE_APP_HANDLE.get();
    if pid != my_pid || app.is_some_and(|app| crate::commands::is_settings_hwnd(app, hwnd)) {
        if let Some(app) = app {
            let active = dock_window_of(hwnd).0 as u64;
            emit_to_role(app, WindowRole::Dock, "active-window-changed", active);
        }
    }
    if pid == my_pid {
        return;
    }

    let hwnd_raw = hwnd.0 as isize;
    if let Some(map) = crate::state::FOCUS_TIMESTAMPS.get() {
        if let Ok(mut guard) = map.lock() {
            // Windows that closed only leave when it grows.
            if guard.len() >= 128 {
                guard.retain(|&hwnd, _| IsWindow(Some(HWND(hwnd as *mut _))).as_bool());
            }
            guard.insert(hwnd_raw, crate::utils::get_now_ms());
        }
    }
    // Some windows get their title, without which they aren't listed, after
    // they show.
    if LISTED_WINDOWS
        .lock()
        .is_ok_and(|listed| !listed.contains_key(&hwnd_raw))
    {
        schedule_window_change();
    }

    // Keep the thumbnail cache warm for the focused window so that hovering a
    // later-minimized window uses the cached image instead of restoring it.
    // With dock previews off nothing reads the cache, so skip the capture.
    // Trade-off: right after previews are turned back on, a window minimized
    // while they were off has no cached image, and its first hover captures it
    // live through capture_window_thumbnail.
    if !crate::utils::dock_previews_enabled() || app.is_some_and(crate::battery::saving) {
        return;
    }
    queue_thumbnail(hwnd_raw, 200, 2000);
}

/// The windows to capture: which, when, and how old (ms) its cached image has
/// to be for it to be worth it.
static THUMBNAILS: OnceLock<Sender<(isize, Instant, i64)>> = OnceLock::new();

/// Has the thumbnail worker capture a window in `delay_ms`, once its animation
/// has ended. Asking again meanwhile changes nothing.
pub(crate) fn queue_thumbnail(hwnd: isize, delay_ms: u64, max_age_ms: i64) {
    let worker = THUMBNAILS.get_or_init(|| {
        let (tx, rx) = channel();
        std::thread::spawn(move || run_thumbnail_worker(&rx));
        tx
    });
    let due = Instant::now() + Duration::from_millis(delay_ms);
    let _ = worker.send((hwnd, due, max_age_ms));
}

fn run_thumbnail_worker(rx: &std::sync::mpsc::Receiver<(isize, Instant, i64)>) {
    use std::sync::mpsc::RecvTimeoutError;
    let mut waiting = BTreeMap::<isize, (Instant, i64)>::new();
    loop {
        let next = waiting
            .iter()
            .map(|(hwnd, (due, max_age))| (*due, *hwnd, *max_age))
            .min();
        let asked = match next {
            None => rx.recv().map_err(|_| RecvTimeoutError::Disconnected),
            Some((due, ..)) => rx.recv_timeout(due.saturating_duration_since(Instant::now())),
        };
        match (asked, next) {
            (Ok((hwnd, due, max_age)), _) => {
                let wanted = waiting.entry(hwnd).or_insert((due, max_age));
                wanted.1 = wanted.1.min(max_age);
            }
            (Err(RecvTimeoutError::Timeout), Some((_, hwnd, max_age))) => {
                waiting.remove(&hwnd);
                refresh_thumbnail(hwnd, max_age);
            }
            _ => return,
        }
    }
}

fn refresh_thumbnail(hwnd_raw: isize, max_age_ms: i64) {
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowTextW, IsIconic};
    let hwnd = HWND(hwnd_raw as *mut _);
    let mut text = [0u16; 2];
    // Capturing a fullscreen window (a game, a video) can make it hitch.
    if unsafe { IsIconic(hwnd).as_bool() || GetWindowTextW(hwnd, &mut text) == 0 }
        || crate::utils::is_window_fullscreen(hwnd)
    {
        return;
    }
    let fresh = crate::state::THUMBNAIL_CACHE.get().is_some_and(|cache| {
        cache.lock().is_ok_and(|cache| {
            cache
                .get(&hwnd_raw)
                .is_some_and(|(_, at)| crate::utils::get_now_ms() - at < max_age_ms)
        })
    });
    if fresh {
        return;
    }
    if let Some(jpeg) = crate::utils::capture_hwnd_to_jpeg(hwnd, 320, 200) {
        cache_thumbnail(hwnd_raw, jpeg);
    }
}

const MAX_CACHED_THUMBNAILS: usize = 15;

fn trim_thumbnail_cache(
    cache: &mut std::collections::HashMap<isize, (String, i64)>,
    newest: isize,
    is_live: impl Fn(isize) -> bool,
) {
    cache.retain(|&key, _| is_live(key));
    while cache.len() > MAX_CACHED_THUMBNAILS {
        let oldest = cache
            .iter()
            .filter(|(key, _)| **key != newest)
            .min_by_key(|(_, (_, timestamp))| *timestamp)
            .map(|(key, _)| *key);
        if let Some(key) = oldest {
            cache.remove(&key);
        } else {
            break;
        }
    }
}

/// Keeps a window's thumbnail and returns its address.
pub fn cache_thumbnail(hwnd: isize, jpeg: Vec<u8>) -> String {
    let image = crate::assets::keep(crate::assets::Kind::Window, hwnd, "image/jpeg", jpeg);
    let Some(cache) = crate::state::THUMBNAIL_CACHE.get() else {
        return image;
    };
    let Ok(mut guard) = cache.lock() else {
        return image;
    };
    guard.insert(hwnd, (image.clone(), crate::utils::get_now_ms()));
    if guard.len() <= MAX_CACHED_THUMBNAILS {
        return image;
    }

    use windows::Win32::UI::WindowsAndMessaging::IsWindow;
    trim_thumbnail_cache(&mut guard, hwnd, |key| unsafe {
        IsWindow(Some(HWND(key as *mut _))).as_bool()
    });
    image
}

unsafe extern "system" fn thumbnail_capture_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _ms_event_time: u32,
) {
    wake_visibility_worker();
    if hwnd.0.is_null() {
        return;
    }
    // The dock tells the minimized windows apart. By the time it asks, this one is.
    if is_listed_window(hwnd) {
        schedule_window_change();
    }

    // Only the restore event is useful here. On MINIMIZESTART the window is
    // mid-animation and PrintWindow can capture a black frame, which would
    // overwrite a good cached thumbnail; the focus hook keeps the cache warm
    // before a window is minimized.
    if event != windows::Win32::UI::WindowsAndMessaging::EVENT_SYSTEM_MINIMIZEEND {
        return;
    }
    // Only dock previews read the thumbnail cache.
    let saving = WINDOW_CHANGE_APP_HANDLE
        .get()
        .is_some_and(crate::battery::saving);
    if saving || !crate::utils::dock_previews_enabled() {
        return;
    }

    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, IsWindow, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    if !IsWindow(Some(hwnd)).as_bool() {
        return;
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return;
    }

    let my_pid = std::process::id();
    let mut pid = 0u32;
    windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == my_pid {
        return;
    }

    queue_thumbnail(hwnd.0 as isize, 150, 300);
}

unsafe extern "system" fn taskbar_event_proc(
    _h_win_event_hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    hwnd: HWND,
    id_object: i32,
    _id_child: i32,
    _dw_event_thread: u32,
    _dwms_event_time: u32,
) {
    // 0 is the window itself; the rest are its scroll bars, text cursor...
    if id_object == 0 {
        let mut class_name = [0u8; 256];
        let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(hwnd, &mut class_name);
        let class_str = std::str::from_utf8(&class_name[..len as usize]).unwrap_or("");

        if class_str == "XamlExplorerHostIslandWindow" && !OSD_RECHECK.swap(true, Ordering::Relaxed)
        {
            wake_visibility_worker();
        }
        if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
            && (class_str == "Shell_TrayWnd" || class_str == "Shell_SecondaryTrayWnd")
        {
            // Taskbar is trying to show or move: slap it back down.
            set_taskbar_visibility(false, false);
        }
    }
}

/// The visualizer's thread, which sleeps while nobody can see the audio levels.
static VISUALIZER: OnceLock<std::thread::Thread> = OnceLock::new();
/// How long its stream outlives the last look at it, so hiding and showing the
/// notch in a row does not open it again.
const LEVELS_LINGER: Duration = Duration::from_secs(2);

/// Goes up each time Windows changes the default output, for the visualizer.
static DEFAULT_OUTPUT_CHANGES: AtomicU32 = AtomicU32::new(0);

/// Called by the audio notifications of `jack.rs`, which must not block.
pub(crate) fn default_output_changed() {
    DEFAULT_OUTPUT_CHANGES.fetch_add(1, Ordering::Relaxed);
    if let Some(tx) = COMMAND_SENDER.get() {
        let _ = tx.send(SystemCommand::OutputChanged);
    }
}

/// Has the visualizer look again at what `audio_levels_wanted` depends on.
pub(crate) fn wake_visualizer() {
    if let Some(thread) = VISUALIZER.get() {
        thread.unpark();
    }
}

/// Whether somebody can see the audio levels now. They move the visualizer bars
/// and the glow that follows the music, and both are part of the notch.
fn audio_levels_wanted(app: &AppHandle) -> bool {
    ANY_MEDIA_PLAYING.load(Ordering::Relaxed)
        && !away()
        && !crate::battery::saving(app)
        && labels_for_role(WindowRole::Notch).iter().any(|label| {
            window_state(label).notch_visible
                && crate::monitors::binding_for_label(label)
                    .is_none_or(|(_, monitor)| !is_monitor_fullscreen(&monitor))
        })
        && (crate::utils::visualizer_enabled()
            || get_setting_str(app, "bloom-notch-glow-reactive").as_deref() == Some("true"))
}

/// Sleeps on the visualizer's thread until `wanted`, for `limit` at most.
/// Returns whether it is wanted.
fn wait_until_wanted(wanted: impl Fn() -> bool, limit: Option<Duration>) -> bool {
    let started = Instant::now();
    while !wanted() {
        let Some(limit) = limit else {
            std::thread::park();
            continue;
        };
        let left = limit.saturating_sub(started.elapsed());
        if left.is_zero() {
            return false;
        }
        std::thread::park_timeout(left);
    }
    true
}

/// Throws away the capture packets that piled up while nothing read them.
///
/// # Safety
/// `capture_client` must be a live capture client on the audio thread.
unsafe fn drain_capture(
    capture_client: &windows::Win32::Media::Audio::IAudioCaptureClient,
) -> Result<(), String> {
    loop {
        let len = capture_client
            .GetNextPacketSize()
            .map_err(|_| "Device invalidated".to_string())?;
        if len == 0 {
            return Ok(());
        }
        let mut data_ptr: *mut u8 = std::ptr::null_mut();
        let mut num_frames = 0u32;
        let mut flags = 0u32;
        capture_client
            .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
            .map_err(|_| "Device invalidated".to_string())?;
        let _ = capture_client.ReleaseBuffer(num_frames);
    }
}

pub fn setup_audio_visualization(app_handle: AppHandle) {
    std::thread::spawn(move || {
        let _ = VISUALIZER.set(std::thread::current());
        let wanted = || audio_levels_wanted(&app_handle);
        use windows::Win32::Media::Audio::{
            eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator,
            AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
        };
        use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL};
        unsafe {
            let _com = crate::com::ComGuard::mta();

            const NUM_BANDS: usize = 5;
            let mut max_band_energies = [0.01f32; NUM_BANDS];
            let mut prev_values = [0.1f32; NUM_BANDS];
            const FFT_SIZE: usize = 512;
            let hann_window: [f32; FFT_SIZE] = std::array::from_fn(|i| {
                0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / FFT_SIZE as f32).cos())
            });
            let fft = rustfft::FftPlanner::<f32>::new().plan_fft_forward(FFT_SIZE);
            let mut fft_input = [rustfft::num_complex::Complex::new(0.0f32, 0.0); FFT_SIZE];
            let mut fft_scratch =
                vec![rustfft::num_complex::Complex::default(); fft.get_inplace_scratch_len()];

            loop {
                // With nobody looking there is no stream open and no timer running.
                wait_until_wanted(wanted, None);
                let watched: Result<(), String> = (|| {
                    let output_changes = DEFAULT_OUTPUT_CHANGES.load(Ordering::Relaxed);
                    let enumerator: IMMDeviceEnumerator = CoCreateInstance(
                        &windows::Win32::Media::Audio::MMDeviceEnumerator,
                        None,
                        CLSCTX_ALL,
                    )
                    .map_err(|e| format!("CoCreateInstance failed: {:?}", e))?;

                    let device: IMMDevice =
                        enumerator
                            .GetDefaultAudioEndpoint(eRender, eConsole)
                            .map_err(|e| format!("GetDefaultAudioEndpoint failed: {:?}", e))?;

                    let audio_client: IAudioClient = device
                        .Activate(CLSCTX_ALL, None)
                        .map_err(|e| format!("Activate failed: {:?}", e))?;

                    let format_ptr = audio_client
                        .GetMixFormat()
                        .map_err(|e| format!("GetMixFormat failed: {:?}", e))?;

                    let channels = (*format_ptr).nChannels as usize;
                    let bits_per_sample = (*format_ptr).wBitsPerSample;
                    let bytes_per_sample = (bits_per_sample / 8) as usize;

                    if bytes_per_sample == 0 || channels == 0 || bytes_per_sample > 4 {
                        CoTaskMemFree(Some(format_ptr as *const _));
                        return Err(format!(
                            "Invalid audio format: channels={}, bits={}",
                            channels, bits_per_sample
                        ));
                    }

                    // Shared-mode mix formats are normally 32-bit IEEE float, either as
                    // WAVE_FORMAT_IEEE_FLOAT (3) or WAVE_FORMAT_EXTENSIBLE (0xFFFE)
                    // whose SubFormat GUID (offset 24) starts with the same tag.
                    let format_tag = (*format_ptr).wFormatTag;
                    let extra_size = (*format_ptr).cbSize;
                    let samples_are_float = bytes_per_sample == 4
                        && (format_tag == 3
                            || (format_tag == 0xFFFE
                                && extra_size >= 22
                                && std::ptr::read_unaligned(
                                    (format_ptr as *const u8).add(24) as *const u32
                                ) == 3));

                    let buffer_duration = 10_000_000i64;
                    let init_result = audio_client.Initialize(
                        AUDCLNT_SHAREMODE_SHARED,
                        AUDCLNT_STREAMFLAGS_LOOPBACK,
                        buffer_duration,
                        0,
                        format_ptr,
                        Some(std::ptr::null()),
                    );
                    // Free the mix format on both paths so a failing device can't
                    // leak one allocation per retry.
                    CoTaskMemFree(Some(format_ptr as *const _));
                    init_result.map_err(|e| format!("Initialize failed: {:?}", e))?;

                    let capture_client: IAudioCaptureClient = audio_client
                        .GetService()
                        .map_err(|e| format!("GetService failed: {:?}", e))?;

                    audio_client
                        .Start()
                        .map_err(|e| format!("Start failed: {:?}", e))?;

                    // The newest samples, as a ring, and how many arrived since
                    // the last look at them.
                    let mut samples = [0.0f32; FFT_SIZE];
                    let mut next_sample = 0;
                    let mut fresh = 0;

                    loop {
                        if !wanted() {
                            if !wait_until_wanted(wanted, Some(LEVELS_LINGER)) {
                                // Out of sight for good: let go of the stream, so the audio
                                // device can rest too. The next one opens on whatever
                                // device is the default by then.
                                let _ = audio_client.Stop();
                                return Ok(());
                            }
                            // What piled up meanwhile is old.
                            drain_capture(&capture_client)?;
                            fresh = 0;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(32));

                        if DEFAULT_OUTPUT_CHANGES.load(Ordering::Relaxed) != output_changes {
                            return Err("Default device changed".into());
                        }

                        let mut device_invalidated = false;
                        loop {
                            let packet_length = match capture_client.GetNextPacketSize() {
                                Ok(len) => len,
                                Err(_) => {
                                    device_invalidated = true;
                                    break;
                                }
                            };
                            if packet_length == 0 {
                                break;
                            }
                            let mut data_ptr: *mut u8 = std::ptr::null_mut();
                            let mut num_frames = 0u32;
                            let mut flags = 0u32;

                            if capture_client
                                .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                                .is_err()
                            {
                                device_invalidated = true;
                                break;
                            }

                            if !data_ptr.is_null()
                                && num_frames > 0
                                && bytes_per_sample > 0
                                && channels > 0
                            {
                                let stride = channels * bytes_per_sample;
                                for frame in 0..num_frames as usize {
                                    let frame_offset = frame * stride;
                                    let mut sample_val: i64 = 0;
                                    for ch in 0..channels {
                                        let sample_offset = frame_offset + ch * bytes_per_sample;
                                        let sample: i64 = match bytes_per_sample {
                                            2 => {
                                                *(data_ptr.add(sample_offset) as *const i16) as i64
                                            }
                                            4 if samples_are_float => {
                                                let value = std::ptr::read_unaligned(
                                                    data_ptr.add(sample_offset) as *const f32,
                                                );
                                                let value =
                                                    if value.is_finite() { value } else { 0.0 };
                                                (value.clamp(-1.0, 1.0) * 2147483647.0) as i64
                                            }
                                            4 => {
                                                *(data_ptr.add(sample_offset) as *const i32) as i64
                                            }
                                            _ => 0,
                                        };
                                        sample_val = sample_val.wrapping_add(sample);
                                    }
                                    sample_val /= channels as i64;
                                    let normalized = match bytes_per_sample {
                                        2 => (sample_val as f32) / 32768.0,
                                        4 => (sample_val as f32) / 2147483648.0,
                                        _ => 0.0,
                                    };
                                    samples[next_sample] = normalized;
                                    next_sample = (next_sample + 1) % FFT_SIZE;
                                    fresh += 1;
                                }
                                let _ = capture_client.ReleaseBuffer(num_frames);
                            }
                        }

                        // One look per frame sent (~30/s), at the newest samples.
                        if fresh >= FFT_SIZE {
                            fresh = 0;
                            for (i, input) in fft_input.iter_mut().enumerate() {
                                let sample = samples[(next_sample + i) % FFT_SIZE];
                                *input = rustfft::num_complex::Complex::new(
                                    sample * hann_window[i],
                                    0.0,
                                );
                            }
                            fft.process_with_scratch(&mut fft_input, &mut fft_scratch);

                            const BAND_RANGES: [(usize, usize); NUM_BANDS] =
                                [(1, 2), (2, 6), (6, 18), (18, 60), (60, 200)];
                            const WEIGHTING: [f32; NUM_BANDS] = [1.2, 1.2, 1.5, 2.8, 5.0];
                            let mut frequencies = [0.0f32; NUM_BANDS];
                            for (band_idx, &(bin_start, bin_end)) in BAND_RANGES.iter().enumerate()
                            {
                                let bins = &fft_input[bin_start..bin_end];
                                let avg_mag = bins.iter().map(|bin| bin.norm()).sum::<f32>()
                                    / bins.len() as f32;
                                let scaled_mag = avg_mag * WEIGHTING[band_idx];
                                if scaled_mag > max_band_energies[band_idx] {
                                    max_band_energies[band_idx] = scaled_mag;
                                } else {
                                    max_band_energies[band_idx] *= 0.97;
                                }
                                let target = (scaled_mag / max_band_energies[band_idx].max(0.12))
                                    .min(1.0)
                                    .powf(0.75);
                                let is_rising = target > prev_values[band_idx];
                                let smooth_factor = if is_rising { 0.10 } else { 0.20 };
                                let value = prev_values[band_idx] * smooth_factor
                                    + target * (1.0 - smooth_factor);
                                frequencies[band_idx] = value.clamp(0.18, 1.0);
                                prev_values[band_idx] = frequencies[band_idx];
                            }
                            emit_to_role(
                                &app_handle,
                                WindowRole::Notch,
                                "audio-visualization",
                                AudioVisualizationData { frequencies },
                            );
                        }

                        if device_invalidated {
                            return Err("Device invalidated".into());
                        }
                    }
                })();

                // Wait before retrying (increased to 2500ms to allow Windows to fully update default endpoint)
                if watched.is_err() {
                    std::thread::sleep(std::time::Duration::from_millis(2500));
                }
            }
            // if com_initialized { CoUninitialize(); }
        }
    });
}

/// Wakes the system worker when the volume or mute changes, whoever changes it.
#[windows::core::implement(windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolumeCallback)]
struct VolumeWatch(Sender<SystemCommand>);

impl windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolumeCallback_Impl
    for VolumeWatch_Impl
{
    fn OnNotify(
        &self,
        _change: *mut windows::Win32::Media::Audio::AUDIO_VOLUME_NOTIFICATION_DATA,
    ) -> windows::core::Result<()> {
        let _ = self.0.send(SystemCommand::VolumeChanged);
        Ok(())
    }
}

/// Until when every poll sends what plays, changed or not.
static MEDIA_RESEND_UNTIL: AtomicI64 = AtomicI64::new(0);

/// A notch page that just loaded knows nothing of the song, and only starts to
/// listen a moment later.
pub fn resend_media_for_new_page() {
    MEDIA_RESEND_UNTIL.store(now_ms() + 20_000, Ordering::Relaxed);
}

pub fn setup_system_worker(app_handle: AppHandle) -> Sender<SystemCommand> {
    let (tx, rx) = channel::<SystemCommand>();
    let handle_system = app_handle.clone();
    let volume_changes = tx.clone();
    std::thread::spawn(move || {
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus,
        };
        use windows::Win32::Media::Audio::Endpoints::{
            IAudioEndpointVolume, IAudioEndpointVolumeCallback,
        };
        use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator};
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
        };
        /// How often the media sessions are looked at.
        const POLL: Duration = Duration::from_secs(2);

        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let enumerator = CoCreateInstance::<_, IMMDeviceEnumerator>(
                &windows::Win32::Media::Audio::MMDeviceEnumerator,
                None,
                CLSCTX_ALL,
            )
            .ok();
            let volume_watch: IAudioEndpointVolumeCallback = VolumeWatch(volume_changes).into();
            let open_default_volume = || -> Option<IAudioEndpointVolume> {
                let device = enumerator
                    .as_ref()?
                    .GetDefaultAudioEndpoint(eRender, eConsole)
                    .ok()?;
                let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
                let _ = volume.RegisterControlChangeNotify(&volume_watch);
                Some(volume)
            };
            let mut audio_endpoint_volume = open_default_volume();

            let mut manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .and_then(|op| op.join())
                .ok();
            let mut last_poll = std::time::Instant::now();
            let mut next_command = None;
            let mut last_emitted: Option<MediaInfo> = None;
            let mut clock = crate::media_session::TrackClock::default();
            // The session Bloom displays and controls: a session that starts
            // playing takes over, otherwise the choice stays put.
            let mut selector = crate::media_session::SessionSelector::default();
            let mut selected_key: Option<String> = None;
            let mut last_volume: f32 = -1.0;
            let mut last_muted: bool = false;

            // Only hide the native flyout when Bloom's matching overlay replaces it.
            let hide_osd = |overlay_key: &str| {
                if !overlay_enabled(&handle_system, overlay_key) {
                    return;
                }
                use windows::Win32::UI::WindowsAndMessaging::{FindWindowA, ShowWindow, SW_HIDE};
                let class1 = windows::core::PCSTR(c"NativeHWNDHost".as_ptr() as *const u8);
                if let Ok(hwnd1) = FindWindowA(class1, windows::core::PCSTR::null()) {
                    let _ = ShowWindow(hwnd1, SW_HIDE);
                }
            };

            loop {
                let mut poll = last_poll.elapsed() >= POLL;
                if manager.is_none() {
                    manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                        .and_then(|op| op.join())
                        .ok();
                }
                // Without a device yet, look again on every poll.
                let mut output_changed = poll && audio_endpoint_volume.is_none();
                while let Some(cmd) = next_command.take().or_else(|| rx.try_recv().ok()) {
                    // Only the volume commands need the audio endpoint. Media, brightness and
                    // visibility commands must keep working when there is no output device.
                    match (cmd, audio_endpoint_volume.as_ref()) {
                        (SystemCommand::SetVolume(volume), Some(aev)) => {
                            let _ = aev.SetMasterVolumeLevelScalar(
                                volume.clamp(0.0, 1.0),
                                std::ptr::null(),
                            );
                            if volume > 0.0 {
                                let _ = aev.SetMute(false, std::ptr::null());
                            }
                            hide_osd("bloom-volume-overlay-enabled");
                        }
                        (SystemCommand::SetMuted(muted), Some(aev)) => {
                            let _ = aev.SetMute(muted, std::ptr::null());
                            hide_osd("bloom-volume-overlay-enabled");
                        }
                        // The new volume is read below, once for the whole burst.
                        (SystemCommand::SetVolume(_) | SystemCommand::SetMuted(_), None)
                        | (SystemCommand::VolumeChanged, _) => {}
                        (SystemCommand::OutputChanged, _) => output_changed = true,
                        (SystemCommand::MediaPlayPause, _) => {
                            if let Some(ref mgr) = manager {
                                if let Some(session) = crate::media_session::session_for_controls(
                                    mgr,
                                    selected_key.as_deref(),
                                ) {
                                    let _ = session.TryTogglePlayPauseAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaNext, _) => {
                            if let Some(ref mgr) = manager {
                                if let Some(session) = crate::media_session::session_for_controls(
                                    mgr,
                                    selected_key.as_deref(),
                                ) {
                                    let _ = session.TrySkipNextAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaPrevious, _) => {
                            if let Some(ref mgr) = manager {
                                if let Some(session) = crate::media_session::session_for_controls(
                                    mgr,
                                    selected_key.as_deref(),
                                ) {
                                    let _ = session.TrySkipPreviousAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaSeek(position_ms), _) => {
                            if let Some(ref mgr) = manager {
                                if let Some(session) = crate::media_session::session_for_controls(
                                    mgr,
                                    selected_key.as_deref(),
                                ) {
                                    let ticks = position_ms.saturating_mul(10_000);
                                    let _ = session.TryChangePlaybackPositionAsync(ticks);
                                }
                            }
                        }
                        (SystemCommand::MediaSelect(key), _) => {
                            selector.pick(key);
                            poll = true;
                        }
                    }
                }
                if output_changed {
                    if let Some(old) = audio_endpoint_volume.take() {
                        let _ = old.UnregisterControlChangeNotify(&volume_watch);
                    }
                    audio_endpoint_volume = open_default_volume();
                    // Reset last_volume to force an update event
                    last_volume = -1.0;
                }
                if let Some(ref aev) = audio_endpoint_volume {
                    if let (Ok(vol), Ok(muted)) = (aev.GetMasterVolumeLevelScalar(), aev.GetMute())
                    {
                        let is_muted: bool = muted.into();
                        if (vol - last_volume).abs() > 0.001 || is_muted != last_muted {
                            last_volume = vol;
                            last_muted = is_muted;
                            crate::state::CURRENT_VOLUME
                                .store((vol * 100.0) as u32, Ordering::Relaxed);
                            emit_volume_change(
                                &handle_system,
                                VolumeChangeEvent {
                                    volume: vol,
                                    is_muted,
                                },
                            );
                            hide_osd("bloom-volume-overlay-enabled");
                        }
                    }
                }
                if poll {
                    last_poll = std::time::Instant::now();
                    let mut selected_info: Option<MediaInfo> = None;
                    let mut selected_aumid: Option<String> = None;
                    if let Some(ref mgr) = manager {
                        if let Ok(sessions) = mgr.GetSessions() {
                            let mut live = Vec::new();
                            let mut aumids = Vec::new();
                            for i in 0..sessions.Size().unwrap_or(0) {
                                if let Ok(session) = sessions.GetAt(i) {
                                    aumids.push(
                                        session
                                            .SourceAppUserModelId()
                                            .map(|id| id.to_string())
                                            .unwrap_or_default(),
                                    );
                                    live.push(session);
                                }
                            }
                            let keys = crate::media_session::session_keys(&aumids);
                            let system_aumid = mgr
                                .GetCurrentSession()
                                .ok()
                                .and_then(|s| s.SourceAppUserModelId().ok())
                                .map(|id| id.to_string());
                            let mut entries = Vec::new();
                            for ((session, aumid), key) in live.into_iter().zip(aumids).zip(keys) {
                                let playing = session
                                    .GetPlaybackInfo()
                                    .ok()
                                    .and_then(|p| p.PlaybackStatus().ok())
                                    == Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
                                // A session with no title yet (loading, an ad, a metadata
                                // gap) still takes part in selection so a brief gap does
                                // not drop the selection or look like a new start.
                                let media = session
                                    .TryGetMediaPropertiesAsync()
                                    .and_then(|op| op.join())
                                    .ok()
                                    .and_then(|props| {
                                        let title = props.Title().unwrap_or_default().to_string();
                                        (!title.is_empty()).then_some((props, title))
                                    });
                                let candidate = crate::media_session::SessionCandidate {
                                    key,
                                    playing,
                                    system_current: system_aumid.as_deref() == Some(aumid.as_str()),
                                };
                                entries.push((candidate, aumid, session, media));
                            }
                            let mut players: Vec<String> = entries
                                .iter()
                                .filter(|e| e.3.is_some())
                                .map(|e| e.0.key.clone())
                                .collect();
                            // Windows' order changes on its own; the dots must not.
                            players.sort();
                            let candidates: Vec<_> = entries.iter().map(|e| e.0.clone()).collect();
                            selected_key = selector.update(&candidates);
                            let chosen = selected_key
                                .as_deref()
                                .and_then(|k| entries.iter().find(|e| e.0.key == k));
                            if let Some((candidate, aumid, session, Some((props, title)))) = chosen
                            {
                                let artist = props.Artist().unwrap_or_default().to_string();
                                clock.look(&candidate.key, title, &artist, candidate.playing);
                                let cached_art = last_emitted.as_ref().and_then(|last| {
                                    let art = last.artwork.as_ref()?.first()?;
                                    crate::media_session::artwork_cache_matches(
                                        last.player.as_deref(),
                                        &last.title,
                                        &last.artist,
                                        &candidate.key,
                                        title,
                                        &artist,
                                    )
                                    .then(|| art.clone())
                                });
                                let mut info = crate::media_session::read_media_info(
                                    session,
                                    props,
                                    title.clone(),
                                    candidate.playing,
                                    cached_art,
                                    &mut clock,
                                );
                                info.source_app = Some(aumid.clone());
                                info.player = Some(candidate.key.clone());
                                info.players = players;
                                selected_info = Some(info);
                                selected_aumid = Some(aumid.clone());
                            }
                        }
                    }
                    // What the command that opens the player must target.
                    if let Ok(mut source) = crate::state::SELECTED_MEDIA_SOURCE.lock() {
                        *source = selected_aumid.clone();
                    }
                    let current = selected_info.unwrap_or(MediaInfo {
                        title: "".into(),
                        artist: "".into(),
                        is_playing: false,
                        has_media: false,
                        artwork: None,
                        source_app: None,
                        player: None,
                        players: Vec::new(),
                        position_ms: 0,
                        duration_ms: 0,
                        seek_enabled: false,
                        position_updated_at: 0,
                    });
                    // The cover can weigh 2 MB: it only travels when something
                    // changed, not on every poll of a song that keeps playing.
                    if now_ms() < MEDIA_RESEND_UNTIL.load(Ordering::Relaxed)
                        || last_emitted
                            .as_ref()
                            .is_none_or(|last| crate::media_session::media_changed(last, &current))
                    {
                        ANY_MEDIA_PLAYING.store(current.is_playing, Ordering::Relaxed);
                        emit_to_role(
                            &handle_system,
                            WindowRole::Notch,
                            "media-update",
                            current.clone(),
                        );
                        last_emitted = Some(current);
                    }
                    if ANY_MEDIA_PLAYING.load(Ordering::Relaxed) {
                        wake_visualizer();
                    }
                }
                // Sleeps until there is something to do.
                next_command = if away() {
                    rx.recv().ok()
                } else {
                    rx.recv_timeout(POLL.saturating_sub(last_poll.elapsed()))
                        .ok()
                };
                if matches!(next_command, Some(SystemCommand::VolumeChanged)) {
                    // A slider or a key held down changes it many times in a row.
                    std::thread::sleep(std::time::Duration::from_millis(30));
                }
            }
        }
    });

    let handle_brightness = app_handle.clone();
    std::thread::spawn(move || follow_brightness(&handle_brightness));

    start_visibility_worker(app_handle.clone());

    tx
}

/// Connects to the WMI classes about brightness. COM must be initialized on
/// this thread.
unsafe fn connect_wmi() -> Option<windows::Win32::System::Wmi::IWbemServices> {
    use windows::core::BSTR;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    use windows::Win32::System::Wmi::{IWbemLocator, WbemLocator};
    let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_ALL).ok()?;
    let none = BSTR::new();
    let services = locator
        .ConnectServer(
            &BSTR::from("root\\WMI"),
            &none,
            &none,
            &none,
            0,
            &none,
            None,
        )
        .ok()?;
    allow_wmi_calls(&services);
    Some(services)
}

/// Without impersonation on the proxy, WMI rejects the calls with
/// WBEM_E_ACCESS_DENIED whenever process-wide COM security was not initialized
/// for it.
/// Each interface has its own proxy: pass the one that will be called.
unsafe fn allow_wmi_calls(proxy: impl windows::core::Param<windows::core::IUnknown>) {
    use windows::Win32::System::Com::{
        CoSetProxyBlanket, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
    };
    // 10 = RPC_C_AUTHN_WINNT, 0 = RPC_C_AUTHZ_NONE (Win32_System_Rpc is not enabled).
    let _ = CoSetProxyBlanket(
        proxy,
        10,
        0,
        windows::core::PCWSTR::null(),
        RPC_C_AUTHN_LEVEL_CALL,
        RPC_C_IMP_LEVEL_IMPERSONATE,
        None,
        EOAC_NONE,
    );
}

/// Waits for the next row of a WMI query and reads one of its byte columns.
/// `None` once there are no more.
unsafe fn next_wmi_byte(
    rows: &windows::Win32::System::Wmi::IEnumWbemClassObject,
    column: windows::core::PCWSTR,
) -> Option<u32> {
    use windows::Win32::System::Variant::{VariantClear, VARIANT, VT_UI1};
    use windows::Win32::System::Wmi::WBEM_INFINITE;
    let mut row = [None];
    let mut returned = 0u32;
    rows.Next(WBEM_INFINITE, &mut row, &mut returned)
        .ok()
        .ok()?;
    let mut value = VARIANT::default();
    row[0].take()?.Get(column, 0, &mut value, None, None).ok()?;
    let inner = &value.Anonymous.Anonymous;
    let byte = (inner.vt == VT_UI1).then(|| u32::from(inner.Anonymous.bVal));
    let _ = VariantClear(&mut value);
    byte
}

/// Runs a WMI query and reads a byte column of its first row.
unsafe fn first_wmi_byte(
    wmi: &windows::Win32::System::Wmi::IWbemServices,
    query: &str,
    column: windows::core::PCWSTR,
) -> Option<u32> {
    use windows::core::BSTR;
    use windows::Win32::System::Wmi::{WBEM_FLAG_FORWARD_ONLY, WBEM_FLAG_RETURN_IMMEDIATELY};
    let rows = wmi
        .ExecQuery(
            &BSTR::from("WQL"),
            &BSTR::from(query),
            WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
            None,
        )
        .ok()?;
    allow_wmi_calls(&rows);
    next_wmi_byte(&rows, column)
}

/// Brightness of a laptop's own panel. A desktop has none.
unsafe fn panel_brightness(wmi: &windows::Win32::System::Wmi::IWbemServices) -> Option<u32> {
    let query = "SELECT CurrentBrightness FROM WmiMonitorBrightness";
    first_wmi_byte(wmi, query, windows::core::w!("CurrentBrightness"))
}

/// Brightness of the laptop's own panel; `None` on a PC without one.
pub fn internal_brightness() -> Option<u32> {
    let _com = crate::com::ComGuard::mta();
    let wmi = unsafe { connect_wmi() }?;
    unsafe { panel_brightness(&wmi) }
}

/// The thread of `follow_brightness`, which sleeps on a PC without a panel.
static BRIGHTNESS_FOLLOWER: OnceLock<std::thread::Thread> = OnceLock::new();

/// Reads the brightness Bloom starts with, then follows the panel's.
fn follow_brightness(app: &AppHandle) {
    let _ = BRIGHTNESS_FOLLOWER.set(std::thread::current());
    let _com = crate::com::ComGuard::mta();
    loop {
        let wmi = unsafe { connect_wmi() };
        let panel = wmi
            .as_ref()
            .and_then(|wmi| unsafe { panel_brightness(wmi) });
        BRIGHTNESS_READ.call_once(|| {
            // A desktop has no WMI brightness: ask the monitor itself, so the
            // slider starts at the real value instead of a made-up 50.
            let initial = panel.or_else(crate::ddc::first_brightness);
            CURRENT_BRIGHTNESS.store(initial.unwrap_or(50), Ordering::Relaxed);
        });
        if let (Some(wmi), Some(_)) = (wmi, panel) {
            unsafe { follow_panel_brightness(app, &wmi) };
        }
        // Nothing to follow until the displays change: a laptop's lid opens.
        std::thread::park();
        std::thread::sleep(Duration::from_secs(2));
    }
}

/// Brightness keys are handled by Windows or the firmware, so follow the
/// resulting changes as they happen; the overlay then appears at once.
unsafe fn follow_panel_brightness(
    app: &AppHandle,
    wmi: &windows::Win32::System::Wmi::IWbemServices,
) {
    use windows::core::BSTR;
    use windows::Win32::System::Wmi::{WBEM_FLAG_FORWARD_ONLY, WBEM_FLAG_RETURN_IMMEDIATELY};
    let changed = |brightness: u32| {
        // Changes Bloom made itself (its slider) don't open the overlay.
        if get_now_ms() - LAST_BRIGHTNESS_CHANGE.load(Ordering::Relaxed) >= 2000
            && CURRENT_BRIGHTNESS.swap(brightness, Ordering::Relaxed) != brightness
        {
            emit_brightness_change(app, brightness);
        }
    };
    if let Ok(events) = wmi.ExecNotificationQuery(
        &BSTR::from("WQL"),
        &BSTR::from("SELECT * FROM WmiMonitorBrightnessEvent"),
        WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
        None,
    ) {
        allow_wmi_calls(&events);
        while let Some(brightness) = next_wmi_byte(&events, windows::core::w!("Brightness")) {
            changed(brightness);
        }
    }
    // Fall back to polling when the subscription is unavailable or ends.
    while let Some(brightness) = panel_brightness(wmi) {
        changed(brightness);
        std::thread::sleep(Duration::from_millis(1500));
        while away() {
            std::thread::sleep(Duration::from_secs(5));
        }
    }
}

/// Nobody sees Bloom: the session is locked (1) or its displays are off (2).
static AWAY: AtomicU8 = AtomicU8::new(0);
const AWAY_LOCKED: u8 = 1;
const AWAY_DISPLAY_OFF: u8 = 2;

pub(crate) fn away() -> bool {
    AWAY.load(Ordering::Relaxed) != 0
}

/// Notes why nobody sees Bloom, or that it no longer holds, and returns whether
/// that began (`Some(true)`) or ended (`Some(false)`) the absence.
fn note_away(reasons: &AtomicU8, reason: u8, holds: bool) -> Option<bool> {
    let before = if holds {
        reasons.fetch_or(reason, Ordering::Relaxed)
    } else {
        reasons.fetch_and(!reason, Ordering::Relaxed)
    };
    let after = if holds {
        before | reason
    } else {
        before & !reason
    };
    ((before == 0) != (after == 0)).then_some(after != 0)
}

/// Stops the work done for the screen while nobody sees it, and picks it up
/// after. The workers look at `away` by themselves; the docks' pages sleep. The
/// Island's doesn't: reminders and the timer live in it.
fn set_away(reason: u8, holds: bool) {
    let Some(left) = note_away(&AWAY, reason, holds) else {
        return;
    };
    crate::diagnostics::record("away", if left { "began" } else { "ended" });
    let Some(app) = DISPLAY_MONITOR_HANDLE.get() else {
        return;
    };
    if left {
        std::thread::spawn(crate::system::close_counters);
    } else {
        wake_cursor_worker();
        wake_visualizer();
        if let Some(tx) = COMMAND_SENDER.get() {
            let _ = tx.send(SystemCommand::VolumeChanged);
        }
        schedule_display_reposition(500);
    }
    tauri::async_runtime::spawn(async move {
        for label in labels_for_role(WindowRole::Dock) {
            if !left {
                wake_webview(app, &label);
            } else if let Some(window) = app.get_webview_window(&label) {
                sleep_window(&window);
            }
        }
        if !left {
            schedule_window_change();
        }
    });
}

static VISIBILITY_UPDATES: OnceLock<SyncSender<()>> = OnceLock::new();
/// The window whose place decides what the dock and the notch do.
pub(crate) static VISIBILITY_HWND: AtomicIsize = AtomicIsize::new(0);
/// Until when to repeat the overlap: a page that just loaded may not listen yet.
static VISIBILITY_RESEND_UNTIL: AtomicI64 = AtomicI64::new(0);
/// The native flyout may have to be hidden, or given back.
static OSD_RECHECK: AtomicBool = AtomicBool::new(true);
/// The least time between two looks, so a window being dragged is followed.
const VISIBILITY_GAP: Duration = Duration::from_millis(40);
/// Nothing says when some of what is looked at changes (a game that takes the
/// screen, Explorer's flyout), so it is looked at now and then.
const VISIBILITY_IDLE: Duration = Duration::from_secs(2);

/// Has the visibility worker look now. Never blocks.
pub(crate) fn wake_visibility_worker() {
    if let Some(updates) = VISIBILITY_UPDATES.get() {
        let _ = updates.try_send(());
    }
}

/// Something that captures the screen may have come or gone.
pub(crate) fn recheck_capture() {
    if !CAPTURE_RECHECK.swap(true, Ordering::Relaxed) {
        wake_visibility_worker();
    }
}

pub fn resend_overlap_for_new_page() {
    VISIBILITY_RESEND_UNTIL.store(now_ms() + 20_000, Ordering::Relaxed);
    wake_visibility_worker();
}

/// Per-display foreground overlap, fullscreen and visibility worker. Windows
/// says when the front window changes or moves; see `VISIBILITY_IDLE` for the rest.
fn start_visibility_worker(app_handle: AppHandle) {
    let (updates, receiver) = sync_channel::<()>(1);
    if VISIBILITY_UPDATES.set(updates).is_err() {
        return;
    }
    std::thread::spawn(move || {
        use crate::monitors::{
            binding_for_label, emit_to_monitor_role, labels_for_role_with_windows, monitor_by_id,
            WindowRole,
        };
        use crate::state::set_monitor_fullscreen;
        use windows::Win32::Foundation::RECT;
        use windows::Win32::Graphics::Gdi::{
            ClientToScreen, GetMonitorInfoA, MonitorFromWindow, MONITORINFO,
            MONITOR_DEFAULTTONEAREST,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetClientRect, GetForegroundWindow, GetWindowLongW, GetWindowRect, IsIconic, IsWindow,
            IsZoomed, GWL_STYLE, WS_CAPTION, WS_MAXIMIZE,
        };

        struct ForegroundContext {
            monitor_id: String,
            rect: RECT,
            monitor_rect: RECT,
            fullscreen: bool,
            maximized: bool,
        }

        let mut last_monitor_fs: std::collections::HashMap<String, bool> =
            std::collections::HashMap::new();
        let mut seen_visibility_windows: std::collections::HashSet<String> =
            std::collections::HashSet::new();
        let mut last_hwnd = HWND(std::ptr::null_mut());
        let mut last_fg_maximized = false;
        let mut last_shell_check = Instant::now() - Duration::from_secs(5);
        let mut is_known_shell = false;
        let my_process_id = std::process::id();
        let mut last_upkeep = Instant::now() - Duration::from_secs(5);
        let mut resting_since = BTreeMap::new();
        let mut last_game_check = Instant::now() - Duration::from_secs(5);
        let mut is_game = false;

        let mut idle = true;
        loop {
            if SHUTTING_DOWN.load(Ordering::Relaxed) {
                std::thread::sleep(std::time::Duration::from_millis(150));
                continue;
            }
            if away() {
                let _ = receiver.recv();
                continue;
            }
            let started = Instant::now();
            unsafe {
                // The display monitor refreshes them when they change.
                let mut cached_monitors = crate::monitors::cached_monitors();
                if cached_monitors.is_empty() {
                    cached_monitors = crate::monitors::refresh_monitor_cache(&app_handle);
                }
                if cached_monitors.is_empty() {
                    std::thread::sleep(std::time::Duration::from_millis(150));
                    continue;
                }

                let mut hwnd = GetForegroundWindow();

                // Bloom's HUD and menus can briefly become the foreground
                // window while the user drags a control or right-clicks the
                // dock. Keep evaluating the last real foreground window until
                // an external app actually takes focus.
                let mut foreground_pid = 0u32;
                if !hwnd.is_invalid() {
                    GetWindowThreadProcessId(hwnd, Some(&mut foreground_pid));
                }
                let mut foreground_class = [0u8; 256];
                let foreground_class_len = if hwnd.is_invalid() {
                    0
                } else {
                    windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut foreground_class,
                    )
                };
                let is_popup_menu = &foreground_class[..foreground_class_len as usize] == b"#32768";
                if (foreground_pid == my_process_id || is_popup_menu)
                    && !last_hwnd.is_invalid()
                    && IsWindow(Some(last_hwnd)).as_bool()
                    && IsWindowVisible(last_hwnd).as_bool()
                    && !IsIconic(last_hwnd).as_bool()
                {
                    hwnd = last_hwnd;
                }

                // Find the first meaningful window for overlap detection.
                let mut check_count = 0;
                let mut found_window = false;
                while !hwnd.is_invalid() && check_count < 512 {
                    let mut process_id = 0u32;
                    GetWindowThreadProcessId(hwnd, Some(&mut process_id));

                    let mut class_name = [0u8; 256];
                    let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut class_name,
                    );
                    let class_str = std::str::from_utf8(&class_name[..len as usize]).unwrap_or("");

                    let is_bloom = process_id == my_process_id || class_str.contains("Bloom");
                    let is_popup_menu = class_str == "#32768";
                    let is_visible = IsWindowVisible(hwnd).as_bool();
                    let is_iconic = IsIconic(hwnd).as_bool();

                    let mut cloaked = 0u32;
                    let is_cloaked = DwmGetWindowAttribute(
                        hwnd,
                        windows::Win32::Graphics::Dwm::DWMWA_CLOAKED,
                        &mut cloaked as *mut _ as *mut _,
                        4,
                    )
                    .is_ok()
                        && cloaked != 0;

                    let mut rect = RECT::default();
                    let has_valid_rect = GetWindowRect(hwnd, &mut rect).is_ok()
                        && (rect.right - rect.left) > 0
                        && (rect.bottom - rect.top) > 0;

                    if is_bloom
                        || is_popup_menu
                        || !is_visible
                        || is_iconic
                        || is_cloaked
                        || !has_valid_rect
                    {
                        hwnd = windows::Win32::UI::WindowsAndMessaging::GetWindow(
                            hwnd,
                            windows::Win32::UI::WindowsAndMessaging::GW_HWNDNEXT,
                        )
                        .unwrap_or_default();
                        check_count += 1;
                    } else {
                        found_window = true;
                        break;
                    }
                }
                if !found_window {
                    hwnd = HWND(std::ptr::null_mut());
                }
                VISIBILITY_HWND.store(hwnd.0 as isize, Ordering::Relaxed);

                let fg_is_maximized = !hwnd.is_invalid() && IsZoomed(hwnd).as_bool();
                if hwnd != last_hwnd
                    || fg_is_maximized != last_fg_maximized
                    || last_shell_check.elapsed() >= Duration::from_secs(3)
                {
                    last_hwnd = hwnd;
                    last_fg_maximized = fg_is_maximized;
                    last_shell_check = Instant::now();
                    let mut class_name = [0u8; 256];
                    let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut class_name,
                    );
                    let class_str = std::str::from_utf8(&class_name[..len as usize]).unwrap_or("");
                    let mut text = [0u16; 512];
                    let text_len =
                        windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(hwnd, &mut text);
                    let title = String::from_utf16_lossy(&text[..text_len as usize]);

                    let is_desktop = class_str == "Progman" || class_str == "WorkerW";
                    let is_start_class =
                        class_str == "Windows.UI.Core.CoreWindow" || class_str == "SimpleWindow";
                    let mut process_id = 0u32;
                    GetWindowThreadProcessId(hwnd, Some(&mut process_id));
                    let is_start = is_start_class
                        && ((title == "Start" || title == "Search")
                            || is_start_menu_process(process_id));
                    let is_shell = class_str == "Shell_TrayWnd"
                        || class_str == "Shell_SecondaryTrayWnd"
                        || is_start;

                    is_known_shell = is_desktop || is_shell;
                }

                let mut fg_ctx: Option<ForegroundContext> = None;
                if !hwnd.is_invalid() && !is_known_shell {
                    use windows::Win32::UI::WindowsAndMessaging::{GWL_EXSTYLE, WS_EX_TOOLWINDOW};
                    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
                    let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
                    let is_transient = (ex_style & WS_EX_TOOLWINDOW.0) != 0;
                    if !is_transient {
                        let mut rect = RECT::default();
                        let dwm_res = DwmGetWindowAttribute(
                            hwnd,
                            DWMWA_EXTENDED_FRAME_BOUNDS,
                            &mut rect as *mut _ as *mut _,
                            std::mem::size_of::<RECT>() as u32,
                        );
                        let has_rect = dwm_res.is_ok() || GetWindowRect(hwnd, &mut rect).is_ok();
                        if has_rect {
                            let h_monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                            let mut mi = MONITORINFO {
                                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                                ..Default::default()
                            };
                            if GetMonitorInfoA(h_monitor, &mut mi).as_bool() {
                                let screen_rect = mi.rcMonitor;
                                let monitor_id = crate::monitors::monitor_id_for_hwnd_handle(hwnd)
                                    .or_else(|| {
                                        crate::monitors::monitor_id_for_point(
                                            screen_rect.left,
                                            screen_rect.top,
                                        )
                                    });
                                if let Some(monitor_id) = monitor_id {
                                    let monitor_id = monitor_by_id(&cached_monitors, &monitor_id)
                                        .map(|monitor| monitor.id)
                                        .unwrap_or(monitor_id);
                                    let is_maximized =
                                        IsZoomed(hwnd).as_bool() || (style & WS_MAXIMIZE.0) != 0;
                                    let is_maximized_standard =
                                        is_maximized && (style & WS_CAPTION.0) != 0;

                                    let mut is_client_fullscreen = false;
                                    let mut client_rect = RECT::default();
                                    if GetClientRect(hwnd, &mut client_rect).is_ok() {
                                        let mut top_left = windows::Win32::Foundation::POINT {
                                            x: client_rect.left,
                                            y: client_rect.top,
                                        };
                                        let mut bottom_right = windows::Win32::Foundation::POINT {
                                            x: client_rect.right,
                                            y: client_rect.bottom,
                                        };
                                        let _ = ClientToScreen(hwnd, &mut top_left);
                                        let _ = ClientToScreen(hwnd, &mut bottom_right);
                                        is_client_fullscreen = top_left.x <= screen_rect.left
                                            && top_left.y <= screen_rect.top
                                            && bottom_right.x >= screen_rect.right
                                            && bottom_right.y >= screen_rect.bottom;
                                    }
                                    let is_matches_screen = rect.left <= screen_rect.left
                                        && rect.top <= screen_rect.top
                                        && rect.right >= screen_rect.right
                                        && rect.bottom >= screen_rect.bottom;
                                    let fullscreen = (is_client_fullscreen || is_matches_screen)
                                        && !is_maximized_standard;
                                    fg_ctx = Some(ForegroundContext {
                                        monitor_id,
                                        rect,
                                        monitor_rect: screen_rect,
                                        fullscreen,
                                        maximized: is_maximized,
                                    });
                                }
                            }
                        }
                    }
                }

                // Some games own the screen with a window that doesn't measure
                // like it. Windows knows when one draws over everything.
                if last_game_check.elapsed() >= Duration::from_secs(1) {
                    use windows::Win32::UI::Shell::{
                        SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN,
                    };
                    last_game_check = Instant::now();
                    is_game = SHQueryUserNotificationState()
                        .is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN);
                }
                GAME_RUNNING.store(is_game, Ordering::Relaxed);
                if is_game {
                    if let Some(ctx) = fg_ctx.as_mut() {
                        ctx.fullscreen = true;
                    }
                }
                let covered = fg_ctx
                    .as_ref()
                    .is_some_and(|ctx| ctx.fullscreen && (is_game || cached_monitors.len() == 1));
                POINTER_COVERED.store(covered, Ordering::Relaxed);

                // Publish per-display fullscreen state and hide Bloom only on
                // the display whose foreground window is fullscreen.
                for monitor in &cached_monitors {
                    let fullscreen = fg_ctx.as_ref().is_some_and(|ctx| {
                        ctx.monitor_id.eq_ignore_ascii_case(&monitor.id) && ctx.fullscreen
                    });
                    set_monitor_fullscreen(&monitor.id, fullscreen);
                    let previous = last_monitor_fs.insert(monitor.id.clone(), fullscreen);
                    if previous != Some(fullscreen) {
                        wake_cursor_worker();
                        wake_visualizer();
                        let visible = !fullscreen;
                        emit_to_monitor_role(
                            &app_handle,
                            WindowRole::Notch,
                            &monitor.id,
                            "visibility-change",
                            visible,
                        );
                        emit_to_monitor_role(
                            &app_handle,
                            WindowRole::Dock,
                            &monitor.id,
                            "visibility-change",
                            visible,
                        );
                    }
                }

                // Newly created windows have not seen an initial visibility event.
                seen_visibility_windows
                    .retain(|label: &String| app_handle.get_webview_window(label).is_some());
                for role in [WindowRole::Notch, WindowRole::Dock] {
                    for label in labels_for_role_with_windows(&app_handle, role) {
                        if seen_visibility_windows.insert(label.clone()) {
                            let visible = binding_for_label(&label)
                                .and_then(|(_, id)| {
                                    monitor_by_id(&cached_monitors, &id)
                                        .map(|monitor| !monitor_id_is_fullscreen(&monitor.id))
                                })
                                .unwrap_or(true);
                            let _ = app_handle.emit_to(label, "visibility-change", visible);
                        }
                    }
                }

                let resend = now_ms() < VISIBILITY_RESEND_UNTIL.load(Ordering::Relaxed);
                let bloom_scale = crate::utils::get_bloom_scale(&app_handle);
                let dock_scale = crate::geometry::dock_scale(&app_handle);
                let place = DockPlace::read(&app_handle);
                let island_place = IslandPlace::read(&app_handle);
                // How far below the top edge the notch's bar ends.
                let notch_reach = island_place.depth() - 4.0;
                let mut resting = Vec::new();

                // Dock overlap / maximized per dock window and display.
                for label in labels_for_role_with_windows(&app_handle, WindowRole::Dock) {
                    let Some((_, monitor_id)) = binding_for_label(&label) else {
                        continue;
                    };
                    let Some(monitor) = monitor_by_id(&cached_monitors, &monitor_id) else {
                        continue;
                    };
                    let (should_overlap, maximized) = match fg_ctx
                        .as_ref()
                        .filter(|ctx| ctx.monitor_id.eq_ignore_ascii_case(&monitor.id))
                    {
                        Some(ctx) => {
                            let maximized = ctx.maximized && !ctx.fullscreen;
                            let overlap = if ctx.fullscreen || ctx.maximized {
                                true
                            } else {
                                let state = window_state(&label);
                                // The dock's reported DPR includes its scale
                                // (it is applied with WebView page zoom).
                                let scale = crate::monitors::dock_effective_scale(
                                    &label, &monitor, dock_scale,
                                );
                                state
                                    .dock_overlap_rect
                                    .map(|rect| {
                                        let (win_x, win_y) = state
                                            .dock_window_rect
                                            .map(|(position, _)| (position.x, position.y))
                                            .unwrap_or((monitor.x, monitor.y));
                                        let (from, length) = match place.side {
                                            DockSide::Bottom => (win_x, (rect.x, rect.width)),
                                            _ => (win_y, (rect.y, rect.height)),
                                        };
                                        let start = from + (length.0 as f64 * scale) as i32;
                                        let end = start + (length.1 as f64 * scale) as i32;
                                        place.is_reached(
                                            place.strip(monitor.rect(), scale),
                                            (start, end),
                                            ctx.rect,
                                        )
                                    })
                                    .unwrap_or(false)
                            };
                            (overlap, maximized)
                        }
                        None => (false, false),
                    };
                    // On autostart this starts before init_dock shows the window;
                    // an overlap reported then would hide the dock right away.
                    let dock = HWND(window_state(&label).hwnd as *mut _);
                    let dock_visible = IsWindowVisible(dock).as_bool();
                    let effective_overlap = should_overlap && dock_visible;
                    // A hidden window is followed by `save_memory_while_hidden`.
                    if dock_visible {
                        let covered = monitor_id_is_fullscreen(&monitor.id);
                        let peeks = !ONBOARDING_ACTIVE.load(Ordering::Relaxed)
                            && crate::monitors::dock_mode_for_label(&app_handle, &label, None)
                                == "peek";
                        let rests = dock_rests(&window_state(&label), covered, peeks);
                        resting.push((label.clone(), rests));
                    }
                    // Against the state and not a copy of its own: whoever shows
                    // the dock tells it "no overlap" and notes it there.
                    let (overlap_changed, maximized_changed) = with_window_state(&label, |state| {
                        let overlap = i32::from(effective_overlap);
                        (
                            std::mem::replace(&mut state.dock_overlap, overlap) != overlap,
                            std::mem::replace(&mut state.dock_maximized, maximized) != maximized,
                        )
                    });
                    if overlap_changed || resend {
                        let _ = app_handle.emit_to(&label, "dock-overlap", effective_overlap);
                    }
                    if maximized_changed || resend {
                        let _ = app_handle.emit_to(&label, "dock-maximized", maximized);
                    }
                }

                // Notch overlap per notch window and display.
                for label in labels_for_role_with_windows(&app_handle, WindowRole::Notch) {
                    let Some((_, monitor_id)) = binding_for_label(&label) else {
                        continue;
                    };
                    let Some(monitor) = monitor_by_id(&cached_monitors, &monitor_id) else {
                        continue;
                    };
                    let front = fg_ctx
                        .as_ref()
                        .filter(|ctx| ctx.monitor_id.eq_ignore_ascii_case(&monitor.id));
                    let should_notch_overlap = match front {
                        Some(ctx) => {
                            if ctx.fullscreen || ctx.maximized {
                                true
                            } else {
                                let state = window_state(&label);
                                state
                                    .notch_rect
                                    .map(|nr| {
                                        let scale = webview_scale(&label, monitor.scale_factor);
                                        let (win_x, _win_y) = state
                                            .main_window_rect
                                            .map(|(position, _)| (position.x, position.y))
                                            .unwrap_or((monitor.x, monitor.y));
                                        let n_left = win_x + (nr.x as f64 * scale) as i32;
                                        let n_right = n_left + (nr.width as f64 * scale) as i32;
                                        let res_h = (notch_reach * bloom_scale * scale) as i32;
                                        let trigger_y = ctx.monitor_rect.top + res_h;
                                        ctx.rect.left < n_right - 4
                                            && ctx.rect.right > n_left + 4
                                            && ctx.rect.top < trigger_y - 4
                                    })
                                    .unwrap_or(false)
                            }
                        }
                        None => false,
                    };
                    let island = HWND(window_state(&label).hwnd as *mut _);
                    let buttons = front.filter(|ctx| !ctx.fullscreen).and_then(|ctx| {
                        let dpi = monitor.scale_factor;
                        let scale = bloom_scale * webview_scale(&label, dpi);
                        island_place.buttons_under(monitor.rect(), ctx.rect, scale, dpi)
                    });
                    crate::window_region::leave_free(&app_handle, island, buttons);
                    if IsWindowVisible(island).as_bool() {
                        resting.push((label.clone(), monitor_id_is_fullscreen(&monitor.id)));
                    }
                    let overlap = i32::from(should_notch_overlap);
                    let changed = with_window_state(&label, |state| {
                        std::mem::replace(&mut state.notch_overlap, overlap) != overlap
                    });
                    if changed || resend {
                        let _ = app_handle.emit_to(&label, "notch-overlap", should_notch_overlap);
                    }
                }

                rest_windows(&app_handle, &mut resting_since, resting);

                if OSD_RECHECK.swap(false, Ordering::Relaxed) || idle {
                    sync_native_osd(&app_handle);
                }
                // Not with every step of a window being dragged.
                if idle || last_upkeep.elapsed() >= Duration::from_millis(450) {
                    last_upkeep = Instant::now();
                    sync_keyboard_hook(&app_handle);
                    if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
                        && (refresh_taskbar_owner() || any_replaced_taskbar_visible())
                    {
                        set_taskbar_visibility(false, false);
                    }
                }
            }

            let scan_now = now_ms();
            let expected_until = CAPTURE_EXPECTED_UNTIL.load(Ordering::Relaxed);
            let expected = scan_now < expected_until;
            if expected_until != 0 && !expected {
                // It never started: look again, to bring the notch back.
                CAPTURE_EXPECTED_UNTIL.store(0, Ordering::Relaxed);
                CAPTURE_RECHECK.store(true, Ordering::Relaxed);
            }
            if CAPTURE_RECHECK.load(Ordering::Relaxed)
                && scan_now - CAPTURE_LAST_SCAN_MS.load(Ordering::Relaxed) >= 400
            {
                CAPTURE_RECHECK.store(false, Ordering::Relaxed);
                CAPTURE_LAST_SCAN_MS.store(scan_now, Ordering::Relaxed);
                let present = is_capture_ui_present();
                if present {
                    CAPTURE_EXPECTED_UNTIL.store(0, Ordering::Relaxed);
                }
                let active = present || expected;
                if active != CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) {
                    CAPTURE_UI_ACTIVE.store(active, Ordering::Relaxed);
                    apply_capture_ui_state(&app_handle, active);
                }
            }
            let wait = visibility_wait(
                now_ms(),
                CAPTURE_RECHECK
                    .load(Ordering::Relaxed)
                    .then(|| CAPTURE_LAST_SCAN_MS.load(Ordering::Relaxed) + 400),
                CAPTURE_EXPECTED_UNTIL.load(Ordering::Relaxed),
            );
            std::thread::sleep(VISIBILITY_GAP.saturating_sub(started.elapsed()));
            idle = receiver.recv_timeout(wait).is_err();
        }
    });
}

/// How long the visibility worker may wait for news: until the next look for a
/// capture (`scan_at`) or the end of an announced one (`expected_until`, 0 for
/// none), and never more than `VISIBILITY_IDLE`.
fn visibility_wait(now: i64, scan_at: Option<i64>, expected_until: i64) -> Duration {
    let until = |at: i64| Duration::from_millis((at - now).max(0) as u64);
    [scan_at, (expected_until != 0).then_some(expected_until)]
        .into_iter()
        .flatten()
        .map(until)
        .fold(VISIBILITY_IDLE, Duration::min)
}

fn monitor_id_is_fullscreen(monitor_id: &str) -> bool {
    crate::state::is_monitor_fullscreen(monitor_id)
}
/// Explorer-owned windows that host the Windows 11 volume/brightness flyout.
/// The flyout lives in a small, non-activating `XamlExplorerHostIslandWindow`;
/// the same class also hosts full-screen surfaces (Alt+Tab, Task View), which
/// the size check excludes.
fn native_osd_windows() -> Vec<HWND> {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowA, FindWindowExW, GetSystemMetrics, GetWindowRect, SM_CXSCREEN, SM_CYSCREEN,
        WS_EX_NOACTIVATE,
    };
    let mut found = Vec::new();
    unsafe {
        let tray_class = windows::core::PCSTR(c"Shell_TrayWnd".as_ptr() as *const u8);
        let Ok(tray) = FindWindowA(tray_class, windows::core::PCSTR::null()) else {
            return found;
        };
        let mut explorer_pid = 0u32;
        GetWindowThreadProcessId(tray, Some(&mut explorer_pid));
        let (screen_w, screen_h) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));

        let mut after: Option<HWND> = None;
        while let Ok(hwnd) = FindWindowExW(
            None,
            after,
            windows::core::w!("XamlExplorerHostIslandWindow"),
            windows::core::PCWSTR::null(),
        ) {
            after = Some(hwnd);
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let mut rect = RECT::default();
            let small = GetWindowRect(hwnd, &mut rect).is_ok()
                && (rect.right - rect.left) < screen_w / 2
                && (rect.bottom - rect.top) < screen_h / 2;
            if pid == explorer_pid && (ex_style & WS_EX_NOACTIVATE.0) != 0 && small {
                found.push(hwnd);
            }
        }
    }
    found
}

/// Laptop brightness keys bypass input hooks (the firmware changes brightness
/// and notifies the display driver directly), so unlike the volume keys they
/// cannot be swallowed to keep Windows from drawing its own flyout. While
/// Bloom's overlay replaces it, the flyout host is kept fully transparent and
/// click-through instead; Explorer may still show it, but nothing is visible.
pub fn set_native_osd_suppressed(suppress: bool) {
    use windows::Win32::Foundation::COLORREF;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetLayeredWindowAttributes, SetLayeredWindowAttributes, SetWindowLongW, LWA_ALPHA,
        WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };
    for hwnd in native_osd_windows() {
        unsafe {
            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let mut alpha = 255u8;
            // Explorer never makes this window layered itself, so a layered
            // window at alpha 0 is Bloom's doing, including from a crashed run.
            let suppressed = (ex_style & WS_EX_LAYERED.0) != 0
                && GetLayeredWindowAttributes(hwnd, None, Some(&mut alpha), None).is_ok()
                && alpha == 0;
            if suppress && !suppressed {
                SetWindowLongW(
                    hwnd,
                    GWL_EXSTYLE,
                    (ex_style | WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0) as i32,
                );
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 0, LWA_ALPHA);
            } else if !suppress && suppressed {
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
                SetWindowLongW(
                    hwnd,
                    GWL_EXSTYLE,
                    (ex_style & !(WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0)) as i32,
                );
            }
        }
    }
}

/// The volume and brightness flyouts share one host window, so it is only
/// suppressed while Bloom replaces both. With either overlay turned off, the
/// user asked for the native flyout and it must stay visible.
fn sync_native_osd(app_handle: &AppHandle) {
    let enabled = |key: &str| {
        get_setting_str(app_handle, key)
            .map(|v| v != "false")
            .unwrap_or(true)
    };
    set_native_osd_suppressed(
        enabled("bloom-brightness-overlay-enabled") && enabled("bloom-volume-overlay-enabled"),
    );
}

pub fn setup_brightness_worker() {
    let (tx, rx) = channel::<u32>();
    let _ = BRIGHTNESS_SENDER.set(tx);
    std::thread::spawn(move || unsafe {
        // Direct WMI COM + DXVA2 implementation (zero child processes spawned).
        use windows::Win32::System::Variant::{VariantClear, VARENUM, VARIANT};
        use windows::Win32::System::Wmi::{IWbemClassObject, WBEM_GENERIC_FLAG_TYPE};

        let _com = crate::com::ComGuard::mta();
        let Some(services) = connect_wmi() else {
            return;
        };

        // GetMethod only works on the class definition; on an instance it
        // fails with WBEM_E_ILLEGAL_OPERATION. Resolve the input signature once.
        let set_brightness_params = {
            let mut class_def: Option<IWbemClassObject> = None;
            let mut in_cls: Option<IWbemClassObject> = None;
            if services
                .GetObject(
                    &windows::core::BSTR::from("WmiMonitorBrightnessMethods"),
                    WBEM_GENERIC_FLAG_TYPE(0),
                    None,
                    Some(&mut class_def),
                    None,
                )
                .is_ok()
            {
                if let Some(ref class_def) = class_def {
                    let _ = class_def.GetMethod(
                        windows::core::w!("WmiSetBrightness"),
                        0i32,
                        &mut in_cls,
                        std::ptr::null_mut(),
                    );
                }
            }
            in_cls
        };

        while let Ok(mut brightness) = rx.recv() {
            // A slider drag queues a value per input event, and each write is
            // slow (WMI plus DDC/CI per monitor). Only the latest value matters.
            while let Ok(newer) = rx.try_recv() {
                brightness = newer;
            }
            let brightness = brightness.min(100);
            // 1. Laptop internal panel via WMI WmiMonitorBrightnessMethods
            let wql = windows::core::BSTR::from("WQL");
            let q = windows::core::BSTR::from("SELECT * FROM WmiMonitorBrightnessMethods");
            if let Ok(enum_obj) = services.ExecQuery(&wql, &q, WBEM_GENERIC_FLAG_TYPE(0), None) {
                let mut row = [None::<IWbemClassObject>; 1];
                let mut returned = 0u32;
                while enum_obj.Next(-1i32, &mut row, &mut returned).is_ok() && returned > 0 {
                    if let Some(obj) = row[0].take() {
                        let mut var = VARIANT::default();
                        if obj
                            .Get(windows::core::w!("__RELPATH"), 0i32, &mut var, None, None)
                            .is_ok()
                        {
                            let relpath_str = var.Anonymous.Anonymous.Anonymous.bstrVal.to_string();
                            let _ = VariantClear(&mut var);
                            if !relpath_str.is_empty() {
                                let obj_path = windows::core::BSTR::from(relpath_str.as_str());
                                let method_name = windows::core::BSTR::from("WmiSetBrightness");

                                if let Some(ref in_cls) = set_brightness_params {
                                    if let Ok(in_params) = in_cls.SpawnInstance(0i32) {
                                        let mut b_var = VARIANT::default();
                                        let b_anon = &mut b_var.Anonymous.Anonymous;
                                        b_anon.vt = VARENUM(17); // VT_UI1
                                        b_anon.Anonymous.bVal = brightness as u8;
                                        let _ = in_params.Put(
                                            windows::core::w!("Brightness"),
                                            0i32,
                                            &b_var,
                                            0,
                                        );

                                        let mut t_var = VARIANT::default();
                                        let t_anon = &mut t_var.Anonymous.Anonymous;
                                        t_anon.vt = VARENUM(3); // VT_I4
                                        t_anon.Anonymous.lVal = 0i32;
                                        let _ = in_params.Put(
                                            windows::core::w!("Timeout"),
                                            0i32,
                                            &t_var,
                                            0,
                                        );

                                        let _ = services.ExecMethod(
                                            &obj_path,
                                            &method_name,
                                            WBEM_GENERIC_FLAG_TYPE(0),
                                            None,
                                            Some(&in_params),
                                            None,
                                            None,
                                        );
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 2. Desktop external monitor via Physical Monitor API (DXVA2 DDC/CI)
            crate::ddc::set_every_brightness(brightness);
        }
    });
}

static MOUSE_HOOK_UPDATES: OnceLock<SyncSender<()>> = OnceLock::new();
static MOUSE_HOOK_CURSOR: AtomicI64 = AtomicI64::new(0);
static MOUSE_HOOK_LAST_EVENT_MS: AtomicI64 = AtomicI64::new(0);
/// The HUD config the cursor worker last applied (bits of `hud::HudConfig`);
/// out of range until the first frame. Only the cursor worker writes it.
static MH_APPLIED_HUD_CONFIG: AtomicU8 = AtomicU8::new(u8::MAX);
/// A game or a video covers everything the pointer could reach of Bloom.
static POINTER_COVERED: AtomicBool = AtomicBool::new(false);
/// A game draws over everything, as Windows said last.
static GAME_RUNNING: AtomicBool = AtomicBool::new(false);

pub(crate) fn is_game_running() -> bool {
    GAME_RUNNING.load(Ordering::Relaxed)
}
pub(crate) static CAPTURE_UI_ACTIVE: AtomicBool = AtomicBool::new(false);
static CAPTURE_RECHECK: AtomicBool = AtomicBool::new(true);
/// Until when the notch stays out of the way of a capture that is about to start.
static CAPTURE_EXPECTED_UNTIL: AtomicI64 = AtomicI64::new(0);
static CAPTURE_LAST_SCAN_MS: AtomicI64 = AtomicI64::new(0);

pub fn dock_popup_allowed() -> bool {
    !CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) && !SHUTTING_DOWN.load(Ordering::Relaxed)
}

/// Recognizes the native Start/Search surface by its host process. Its window
/// title is localized, so title-only checks make Smart dock overlap detection
/// hide the dock on non-English Windows.
fn is_start_menu_process(process_id: u32) -> bool {
    if process_id == 0 {
        return false;
    }
    unsafe {
        let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id) else {
            return false;
        };
        let mut buffer = [0u16; 512];
        let mut length = buffer.len() as u32;
        let found = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buffer.as_mut_ptr()),
            &mut length,
        )
        .is_ok()
            && is_start_menu_process_path(&String::from_utf16_lossy(&buffer[..length as usize]));
        let _ = CloseHandle(process);
        found
    }
}

fn is_start_menu_process_path(path: &str) -> bool {
    let name = Path::new(path).file_name().and_then(|name| name.to_str());
    name.is_some_and(|name| {
        name.eq_ignore_ascii_case("StartMenuExperienceHost.exe")
            || name.eq_ignore_ascii_case("SearchHost.exe")
    })
}

/// Hover-intent ("pressure") gate for the top edge. Contact with the top band
/// only starts a dwell clock; the edge is armed — and only then peeks the notch
/// or claims cursor input — after the cursor has rested in the band for the
/// configured delay. A pass-through to a maximized window's tab/title-bar
/// controls never arms it. The delay is user-tunable via
/// `bloom-notch-edge-delay` (ms); `0` restores the old instant behavior.
const TOP_EDGE_BAND_PX: f64 = 8.0;
const TOP_EDGE_DWELL_MS: i64 = 200;

/// Hover-intent ("pressure") gate for the bottom edge, the dock-side mirror of
/// the top-edge gate. Contact with the bottom band only starts a dwell clock;
/// the edge is armed — and only then reveals the dock or claims cursor input —
/// after the cursor has rested in the band for the configured delay. A
/// pass-through along the bottom strip never arms it. The delay is user-tunable
/// via `bloom-dock-edge-delay` (ms); `0` restores the old instant behavior.
const BOTTOM_EDGE_BAND_PX: f64 = 8.0;
const BOTTOM_EDGE_DWELL_MS: i64 = 200;

/// The mouse hook only fires on movement. With the pointer at rest, the cursor
/// worker looks again at this pace while something is about to change by itself:
/// a dwell to complete or a hover to end.
const EDGE_POLL: Duration = Duration::from_millis(40);
/// Its pace the rest of the time. Windows does not call the hook over an
/// elevated window, so this is also what notices the pointer moving there; the
/// worker then keeps up with it for as long as it moves.
const IDLE_POLL: Duration = Duration::from_millis(200);

/// Publishes the HUD settings in `settings` for the mouse hook. Call it with
/// the settings cache locked, right after replacing the cache's contents, so
/// the published config always matches the cache: every writer already
/// serializes on that lock (and on `SETTINGS_FILE_LOCK` for saves and the file
/// watcher). Returns whether the config changed; if it did, call
/// `wake_cursor_worker` once the cache lock is released. The visualizer looks at
/// its own switches again by itself.
pub(crate) fn publish_hud_config(
    settings: &std::collections::HashMap<String, serde_json::Value>,
) -> bool {
    wake_visualizer();
    OSD_RECHECK.store(true, Ordering::Relaxed);
    wake_visibility_worker();
    hud::publish(hud::HudConfig::from_settings(settings))
}

/// Makes the cursor worker run a frame now, as a mouse move would. The hook
/// only runs on movement, so without this something that changes under a
/// pointer at rest (a HUD setting, the notch growing or hiding) would wait for
/// the worker's next look. Never blocks: `try_send` on the worker's one-slot
/// channel, where a full channel already holds a pending frame. Does nothing
/// until the mouse hook is set up, or once the worker has stopped.
pub(crate) fn wake_cursor_worker() {
    if let Some(updates) = MOUSE_HOOK_UPDATES.get() {
        let _ = updates.try_send(());
    }
    // What moves under the pointer also moves under the other windows.
    wake_visibility_worker();
}

/// Takes the published HUD config for this cursor-worker frame. When it
/// differs from the last one applied, the hover grace from the old edges is
/// dropped, so a hover that no longer applies ends this frame rather than
/// 500 ms later.
fn apply_hud_config() -> hud::HudConfig {
    let config = hud::current();
    if hud::store_config(&MH_APPLIED_HUD_CONFIG, config) {
        crate::state::reset_all_hud_expiries();
    }
    config
}

/// Whether the volume and brightness HUDs need this frame although the pointer
/// did not move: one of them is open or about to, or a published HUD config hasn't been
/// applied yet. (A publish whose wake found the worker's channel already full
/// has no happens-before edge to the frame that queued signal starts.) With
/// neither, a pointer at rest must not open one, as when a fullscreen app ends
/// with the pointer parked at that edge.
fn huds_need_frame() -> bool {
    hud::current().to_bits() != MH_APPLIED_HUD_CONFIG.load(Ordering::Relaxed)
        || labels_for_role(WindowRole::Overlay).iter().any(|label| {
            let state = window_state(label);
            state.volume_edge_hover != 0
                || state.brightness_edge_hover != 0
                || (state.hud_edge_enter_ms != 0 && !state.hud_edge_armed)
        })
}

/// Tells one display's overlay which HUD hovers changed. Ended hovers go
/// first: an end after a start would hide the HUD that just took over the edge.
fn report_hud_hovers(app_handle: &AppHandle, label: &str, next: (bool, bool)) {
    let state = window_state(label);
    let previous = (
        hud::reported(state.volume_edge_hover),
        hud::reported(state.brightness_edge_hover),
    );
    for (which, hovered) in hud::ordered_hover_transitions(previous, next)
        .into_iter()
        .flatten()
    {
        if hovered {
            wake_webview(app_handle, label);
        }
        let _ = app_handle.emit_to(label, which.hover_event(), hovered);
        update_window_state(label, |state| match which {
            hud::Hud::Volume => state.volume_edge_hover = i32::from(hovered),
            hud::Hud::Brightness => state.brightness_edge_hover = i32::from(hovered),
        });
    }
}

/// Ends both HUD edge hovers at once on every display: tells the frontend and
/// clears the expiries, so no HUD stays open after the hover that opened it is
/// gone.
fn end_hud_edge_hovers(app_handle: &AppHandle) {
    crate::state::reset_all_hud_expiries();
    for label in labels_for_role(WindowRole::Overlay) {
        report_hud_hovers(app_handle, &label, (false, false));
    }
}

/// The windows of a role with their handle and display. From the registry and
/// not from Tauri, whose getters are a round trip through the main thread.
pub(crate) fn role_windows(
    app_handle: &AppHandle,
    role: WindowRole,
) -> Vec<(String, HWND, MonitorInfo)> {
    labels_for_role(role)
        .into_iter()
        .filter_map(|label| {
            let raw = window_state(&label).hwnd;
            let monitor = crate::monitors::monitor_for_label(app_handle, &label)?;
            (raw != 0).then_some((label, HWND(raw as *mut _), monitor))
        })
        .collect()
}

/// Whether the pointer's display is this one.
fn is_display(active: Option<&str>, monitor: &MonitorInfo) -> bool {
    active.is_some_and(|id| id.eq_ignore_ascii_case(&monitor.id))
}

/// Physical bounds `(x, y, width, height)` of a display's expanded per-app
/// volume mixer (notch + panel), if it is open. The frontend reports the card
/// in overlay CSS pixels; scale and the window's place convert it to
/// virtual-desktop coordinates.
fn volume_mixer_physical_rect(
    overlay_label: &str,
    monitor: &MonitorInfo,
) -> Option<(i32, i32, i32, i32)> {
    let state = window_state(overlay_label);
    let (x, y, width, height) = state.volume_mixer_rect?;
    let scale = webview_scale(overlay_label, monitor.scale_factor);
    let mut window = windows::Win32::Foundation::RECT::default();
    let hwnd = HWND(state.hwnd as *mut _);
    unsafe { windows::Win32::UI::WindowsAndMessaging::GetWindowRect(hwnd, &mut window) }.ok()?;
    Some((
        window.left + (x * scale) as i32,
        window.top + (y * scale) as i32,
        (width * scale) as i32,
        (height * scale) as i32,
    ))
}

/// An overlay's scale (its webview pixel ratio times `bloom-scale`), which with
/// its display's bounds is the geometry the HUD slots are laid out and
/// hit-tested with, as the overlay reads it too (see `hudStackFits` in
/// hudSide.ts).
fn overlay_hud_scale(app_handle: &AppHandle, label: &str, monitor: &MonitorInfo) -> f64 {
    webview_scale(label, monitor.scale_factor) * crate::utils::get_bloom_scale(app_handle)
}

/// An overlay on its whole display for a moment.
struct Spread {
    label: String,
    turn: u64,
    /// It takes the clicks of the whole display: Alt+Tab. A window that flies to
    /// its icon takes none.
    takes_clicks: bool,
}

static SPREAD: Mutex<Option<Spread>> = Mutex::new(None);

fn lock_spread() -> std::sync::MutexGuard<'static, Option<Spread>> {
    SPREAD
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn spread(is: impl Fn(&Spread) -> bool) -> bool {
    lock_spread().as_ref().is_some_and(is)
}

/// Whether an overlay can be put on its whole display now.
pub(crate) fn overlay_is_free() -> bool {
    !crate::state::OVERLAY_IN_SPLASH.load(Ordering::Relaxed)
        && !ONBOARDING_ACTIVE.load(Ordering::Relaxed)
        && !spread(|spread| spread.takes_clicks)
        && !labels_for_role(WindowRole::Overlay).is_empty()
}

/// Puts an overlay on its whole display until `release_overlay` gets the turn this
/// returns. Its page shows the window and says which part it draws. `None` when
/// the overlay is busy.
pub(crate) fn spread_overlay(app: &AppHandle, label: &str, takes_clicks: bool) -> Option<u64> {
    static TURNS: AtomicU64 = AtomicU64::new(0);
    if !overlay_is_free() {
        return None;
    }
    let turn = TURNS.fetch_add(1, Ordering::Relaxed) + 1;
    *lock_spread() = Some(Spread {
        label: label.to_string(),
        turn,
        takes_clicks,
    });
    sync_overlays(app);
    if takes_clicks {
        set_click_through(HWND(window_state(label).hwnd as *mut _), false);
    }
    Some(turn)
}

/// The overlay lets clicks through at once, and goes back to its place `after` its
/// page is done, if nothing else is using it by then.
pub(crate) fn release_overlay(app: &AppHandle, turn: u64, after: Duration) {
    if let Some(spread) = lock_spread().as_mut().filter(|spread| spread.turn == turn) {
        if std::mem::take(&mut spread.takes_clicks) {
            set_click_through(HWND(window_state(&spread.label).hwnd as *mut _), true);
        }
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(after).await;
        let mut spread = lock_spread();
        if spread.as_ref().is_some_and(|spread| spread.turn == turn) {
            *spread = None;
            drop(spread);
            sync_overlays(&app);
        }
    });
}

/// Where an overlay window goes: the whole display for the welcome, the splash and
/// whatever spread it, and otherwise only where the HUDs show. Windows keeps a
/// picture of every visible window in graphics memory, 33 MB for a whole 4K display.
pub(crate) fn overlay_rect(
    app_handle: &AppHandle,
    label: &str,
    monitor: &MonitorInfo,
) -> (i32, i32, i32, i32) {
    if crate::state::OVERLAY_IN_SPLASH.load(Ordering::Relaxed)
        || ONBOARDING_ACTIVE.load(Ordering::Relaxed)
        || spread(|spread| spread.label == label)
    {
        return monitor.rect();
    }
    let scale = overlay_hud_scale(app_handle, label, monitor);
    let capsule = hud::capsule(
        get_setting_str(app_handle, "bloom-hud-layout").as_deref(),
        get_setting_str(app_handle, "bloom-hud-edge").as_deref(),
    );
    hud::band(hud::current(), capsule, monitor.rect(), scale)
}

/// Once the pointer is off the open mixer (and off the volume HUD's edge, read
/// each time, so moving the HUD while the mixer is open counts at once) its hover
/// ends without the usual grace: the mixer covers a good part of the screen.
fn drop_left_mixer_grace(app_handle: &AppHandle, cursor: windows::Win32::Foundation::POINT) {
    let point = (cursor.x, cursor.y);
    for (label, _, monitor) in role_windows(app_handle, WindowRole::Overlay) {
        if volume_mixer_physical_rect(&label, &monitor).is_some_and(|mixer| {
            hud::left_the_mixer(hud::current(), mixer, point, Some(monitor.rect()))
        }) {
            update_window_state(&label, |state| state.volume_expiry_ms = 0);
        }
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

/// Only the capture layer of a capture tool hides Bloom: it is topmost or has
/// no title bar. The editor left open after a snip is a normal captioned
/// window, and cloaked windows (other desktops, suspended UWP frames) are not
/// on screen at all.
fn is_capture_layer(cloaked: bool, style: u32, ex_style: u32) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{WS_CAPTION, WS_EX_TOPMOST};
    !cloaked && ((ex_style & WS_EX_TOPMOST.0) != 0 || (style & WS_CAPTION.0) != WS_CAPTION.0)
}

/// True while a screen-capture UI (Windows Snipping Tool) has a visible window.
/// Bloom's notch sits exactly where that toolbar lives, so it must get out of
/// the way even if the capture window isn't recognised as fullscreen.
unsafe extern "system" fn capture_ui_enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    use windows::Win32::UI::WindowsAndMessaging::{IsIconic, GWL_STYLE};
    let found = &mut *(lparam.0 as *mut bool);
    if *found {
        return BOOL(0);
    }
    if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return BOOL(1);
    }
    let mut cloaked = 0u32;
    let is_cloaked = DwmGetWindowAttribute(
        hwnd,
        windows::Win32::Graphics::Dwm::DWMWA_CLOAKED,
        &mut cloaked as *mut _ as *mut _,
        4,
    )
    .is_ok()
        && cloaked != 0;
    let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if !is_capture_layer(is_cloaked, style, ex_style) {
        return BOOL(1);
    }

    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid != 0 && pid != std::process::id() {
        if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            if QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                windows::core::PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
            .is_ok()
            {
                let path = String::from_utf16_lossy(&buf[..len as usize]).to_lowercase();
                let name = path.rsplit('\\').next().unwrap_or("");
                if name == "snippingtool.exe"
                    || name == "screenclippinghost.exe"
                    || name == "screensketch.exe"
                {
                    *found = true;
                }
            }
            let _ = CloseHandle(handle);
        }
    }

    if !*found {
        use windows::Win32::UI::WindowsAndMessaging::GetClassNameA;
        let mut class_buf = [0u8; 256];
        let len = GetClassNameA(hwnd, &mut class_buf);
        let class = std::str::from_utf8(&class_buf[..len as usize])
            .unwrap_or("")
            .to_lowercase();
        if class.contains("snipping") {
            *found = true;
        }
    }

    BOOL(1)
}

fn is_capture_ui_present() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::EnumWindows;
    let mut found = false;
    unsafe {
        let _ = EnumWindows(
            Some(capture_ui_enum_proc),
            LPARAM(&mut found as *mut bool as isize),
        );
    }
    found
}

/// Hides the notch for a capture that is about to start, and returns once the
/// screen shows without it. It comes back when the capture ends, or by itself if
/// none starts.
pub fn hide_notch_for_capture(app: &AppHandle) -> Result<(), String> {
    CAPTURE_EXPECTED_UNTIL.store(now_ms() + 3_000, Ordering::Relaxed);
    wake_visibility_worker();
    if !CAPTURE_UI_ACTIVE.swap(true, Ordering::Relaxed) {
        apply_capture_ui_state(app, true);
    }
    for label in
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Notch)
    {
        // Hiding is queued on the main thread; this answer comes after it.
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.is_visible();
        }
    }
    // The frame being drawn may still have it; the one after doesn't.
    for _ in 0..2 {
        unsafe { windows::Win32::Graphics::Dwm::DwmFlush() }.map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn apply_capture_ui_state(app: &AppHandle, active: bool) {
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    if active {
        DOCK_START_PRESS_MS.store(0, Ordering::Relaxed);
        for label in
            crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Dock)
        {
            let was_active = window_state(&label).shell_interaction;
            crate::state::update_window_state(&label, |state| {
                state.shell_interaction = false;
            });
            if was_active {
                let _ = app.emit_to(&label, "dock-shell-interaction", false);
            }
        }
    }
    for label in
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Notch)
    {
        if let Some(main_win) = app.get_webview_window(&label) {
            if active {
                if let Ok(hwnd) = main_win.hwnd() {
                    set_click_through(hwnd, true);
                }
                let _ = main_win.hide();
            } else {
                crate::monitors::show_notch(app, &main_win);
            }
        }
    }
    if !active {
        reconcile_main_appbar(app);
    }
    if active {
        for label in
            crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Dock)
        {
            if let Some(window) = app.get_webview_window(&label) {
                if let Ok(hwnd) = window.hwnd() {
                    set_click_through(hwnd, true);
                }
            }
        }
        for label in
            crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Overlay)
        {
            if let Some(window) = app.get_webview_window(&label) {
                if let Ok(hwnd) = window.hwnd() {
                    set_click_through(hwnd, true);
                }
            }
        }
    }
    // Force the mouse hook to re-evaluate hit-testing on the next move.
    let labels = crate::state::window_state_labels();
    for label in labels {
        crate::state::update_window_state(&label, |state| {
            state.last_main_ignore = -1;
            state.last_dock_ignore = -1;
            state.last_ov_ignore = -1;
            state.top_edge_enter_ms = 0;
            state.top_edge_armed = false;
            state.dock_edge_enter_ms = 0;
            state.dock_edge_armed = false;
            state.hud_edge_enter_ms = 0;
            state.hud_edge_armed = false;
        });
    }
    wake_cursor_worker();
}

pub fn setup_mouse_hook(app_handle: AppHandle) {
    let (updates, receiver) = sync_channel::<()>(1);
    if MOUSE_HOOK_UPDATES.set(updates).is_err() {
        return;
    }
    std::thread::Builder::new()
        .name("bloom-cursor-worker".into())
        .spawn(move || {
            let frame = Duration::from_millis(32);
            let mut last_frame = Instant::now() - frame;
            let mut last_cursor = None;
            let mut last_mixer_check = last_frame;
            // Something is about to change by itself; and until when the pointer
            // counts as moving where the hook cannot see it.
            let mut pending = false;
            let mut unseen_until = last_frame;
            let mut shake = Shake::default();
            while !SHUTTING_DOWN.load(Ordering::Relaxed) {
                if away() {
                    let _ = receiver.recv();
                    continue;
                }
                let wait = if pending || Instant::now() < unseen_until {
                    EDGE_POLL
                } else {
                    IDLE_POLL
                };
                let woken = match receiver.recv_timeout(wait) {
                    Ok(()) => true,
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => false,
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                };
                if let Some(remaining) = frame.checked_sub(last_frame.elapsed()) {
                    std::thread::sleep(remaining);
                }
                let cursor = current_cursor();
                let moved = last_cursor != Some(cursor);
                if moved && !woken {
                    unseen_until = Instant::now() + Duration::from_secs(1);
                }
                if moved {
                    follow_shake(&app_handle, &mut shake, cursor);
                    crate::touch::step_aside(cursor.x, cursor.y);
                }
                // Not in every frame: a pointer that slips off the mixer for an
                // instant keeps it open.
                if last_mixer_check.elapsed() >= IDLE_POLL {
                    drop_left_mixer_grace(&app_handle, cursor);
                    last_mixer_check = Instant::now();
                }
                pending = if moved || huds_need_frame() {
                    process_mouse_position(&app_handle, cursor)
                } else {
                    process_edges(&app_handle, cursor)
                };
                last_cursor = Some(cursor);
                last_frame = Instant::now();
            }
        })
        .expect("Failed to start cursor worker");
    std::thread::Builder::new()
        .name("bloom-mouse-hook".into())
        .spawn(|| {
            while !SHUTTING_DOWN.load(Ordering::Relaxed) {
                run_mouse_hook_thread();
                if !SHUTTING_DOWN.load(Ordering::Relaxed) {
                    std::thread::sleep(Duration::from_millis(500));
                }
            }
        })
        .expect("Failed to start mouse hook thread");
}

/// How far the pointer goes to one side before it counts, in pixels: a hand that
/// draws or selects text goes back and forth less than that.
const SHAKE_REACH: i32 = 40;
const SHAKE_TURNS: usize = 3;
const SHAKE_WITHIN_MS: i64 = 500;

/// Something dragged from side to side.
#[derive(Default)]
struct Shake {
    /// How far it got to the side it is going, and that side. `None` until it moves.
    way: Option<(i32, i32)>,
    /// When it last changed sides.
    turns: std::collections::VecDeque<i64>,
    /// It was told already. One is enough until the button goes up.
    told: bool,
}

impl Shake {
    /// Takes where the pointer is now, with the button down, and returns whether
    /// that completes a shake.
    fn moved(&mut self, x: i32, now: i64) -> bool {
        let Some((furthest, side)) = &mut self.way else {
            self.way = Some((x, 0));
            return false;
        };
        let ahead = x - *furthest;
        if ahead.signum() == *side {
            *furthest = x;
            return false;
        }
        if ahead.abs() < SHAKE_REACH {
            return false;
        }
        // The first way it takes isn't a turn.
        let turned = *side != 0;
        (*furthest, *side) = (x, ahead.signum());
        if !turned {
            return false;
        }
        self.turns.push_back(now);
        self.turns.retain(|at| now - at <= SHAKE_WITHIN_MS);
        !self.told && self.turns.len() >= SHAKE_TURNS
    }
}

/// Tells the Island to let the shelf peek out when something dragged is shaken.
/// Windows doesn't say what is dragged, only that the button is down, so the page
/// only opens the shelf once it comes near.
fn follow_shake(app: &AppHandle, shake: &mut Shake, cursor: windows::Win32::Foundation::POINT) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, WindowFromPoint};
    let dragging = unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) } < 0
        && !MOVING_WINDOW.load(Ordering::Relaxed)
        && crate::utils::get_setting_str(app, "bloom-shelf-shake").as_deref() == Some("true");
    if !dragging {
        *shake = Shake::default();
        return;
    }
    if !shake.moved(cursor.x, now_ms()) {
        return;
    }
    // A slider or an icon of Bloom's own isn't a file, and a game keeps its mouse.
    let mut process = 0u32;
    unsafe { GetWindowThreadProcessId(WindowFromPoint(cursor), Some(&mut process)) };
    if process == std::process::id() || is_window_fullscreen(unsafe { GetForegroundWindow() }) {
        return;
    }
    shake.told = true;
    let _ = app.emit_to("main", "shelf-shake-peek", ());
}

fn pack_cursor(point: windows::Win32::Foundation::POINT) -> i64 {
    ((point.x as u32 as u64) << 32 | point.y as u32 as u64) as i64
}

fn unpack_cursor(packed: i64) -> windows::Win32::Foundation::POINT {
    windows::Win32::Foundation::POINT {
        x: (packed as u64 >> 32) as u32 as i32,
        y: packed as u32 as i32,
    }
}

/// Where the pointer is now. The hook runs before Windows moves the pointer, so
/// right after a move only the hook knows. Once that has settled the pointer
/// itself is asked, which also works where the hook is not called.
fn current_cursor() -> windows::Win32::Foundation::POINT {
    let hooked = unpack_cursor(MOUSE_HOOK_CURSOR.load(Ordering::Relaxed));
    let since_event = hook_tick_ms() - MOUSE_HOOK_LAST_EVENT_MS.load(Ordering::Relaxed);
    let mut real = windows::Win32::Foundation::POINT::default();
    let settled = since_event > EDGE_POLL.as_millis() as i64
        && unsafe { windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut real) }.is_ok();
    clamp_to_desktop(if settled { real } else { hooked })
}

/// The low-level hook reports where the pointer would land before Windows
/// keeps it on the desktop, so pushing against a screen edge yields points off
/// every monitor. Bring those back onto the nearest monitor, as Windows does
/// with the pointer itself.
fn clamp_to_desktop(point: windows::Win32::Foundation::POINT) -> windows::Win32::Foundation::POINT {
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let known = unsafe {
        GetMonitorInfoW(MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST), &mut info).as_bool()
    };
    if known {
        clamp_into(point, info.rcMonitor)
    } else {
        point
    }
}

/// `point` moved the least distance that puts it inside `area`.
fn clamp_into(
    point: windows::Win32::Foundation::POINT,
    area: windows::Win32::Foundation::RECT,
) -> windows::Win32::Foundation::POINT {
    windows::Win32::Foundation::POINT {
        x: point.x.clamp(area.left, area.right - 1),
        y: point.y.clamp(area.top, area.bottom - 1),
    }
}

fn queue_cursor(point: windows::Win32::Foundation::POINT) {
    MOUSE_HOOK_CURSOR.store(pack_cursor(point), Ordering::Relaxed);
    if let Some(updates) = MOUSE_HOOK_UPDATES.get() {
        let _ = updates.try_send(());
    }
}

fn hook_tick_ms() -> i64 {
    unsafe { windows::Win32::System::SystemInformation::GetTickCount64() as i64 }
}

/// The search can open over a game.
fn bloom_in_front() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let mut process_id = 0u32;
    unsafe { GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut process_id)) };
    process_id == std::process::id()
}

fn run_mouse_hook_thread() {
    use windows::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, GetCursorPos, GetMessageW, KillTimer, PeekMessageW, SetTimer,
        TranslateMessage, UnhookWindowsHookEx, MSG, PM_NOREMOVE, WM_TIMER,
    };
    unsafe {
        let mut message = MSG::default();
        let _ = PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE);
        // A timer wakes GetMessageW even when the mouse is idle, so the thread
        // can shut down and detect a hook Windows silently removed on timeout.
        let timer = SetTimer(None, 1, 500, None);
        if timer == 0 {
            eprintln!("Bloom mouse hook: timer creation failed; retrying");
            return;
        }
        let mut hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook_proc), None, 0).ok();
        crate::diagnostics::record(
            "mouse_hook",
            if hook.is_some() {
                "installed"
            } else {
                "install failed; retrying"
            },
        );
        let mut point = windows::Win32::Foundation::POINT::default();
        if GetCursorPos(&mut point).is_ok() {
            queue_cursor(point);
            MOUSE_HOOK_LAST_EVENT_MS.store(hook_tick_ms(), Ordering::Relaxed);
        }
        // Backoff for reinstalls: elevated foreground windows get no events
        // from Windows, so reinstalling every second would never help.
        let mut failed_reinstalls: u32 = 0;
        let mut last_reinstall_stamp: Option<i64> = None;
        let mut released = false;
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            if message.message == WM_TIMER && message.wParam.0 == timer {
                if SHUTTING_DOWN.load(Ordering::Relaxed) {
                    break;
                }
                // Every movement goes through the hook before it reaches the game.
                // The cursor worker still looks at the pointer without it.
                if away() || (POINTER_COVERED.load(Ordering::Relaxed) && !bloom_in_front()) {
                    if let Some(old) = hook.take() {
                        let _ = UnhookWindowsHookEx(old);
                    }
                    released = true;
                    continue;
                }
                if std::mem::take(&mut released) {
                    hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook_proc), None, 0).ok();
                    MOUSE_HOOK_LAST_EVENT_MS.store(hook_tick_ms(), Ordering::Relaxed);
                }
                if let Some(stamp) = last_reinstall_stamp {
                    if MOUSE_HOOK_LAST_EVENT_MS.load(Ordering::Relaxed) != stamp {
                        // A real event arrived, so the hook works again.
                        failed_reinstalls = 0;
                        last_reinstall_stamp = None;
                    }
                }
                let mut current = windows::Win32::Foundation::POINT::default();
                let cursor_moved_without_hook = GetCursorPos(&mut current).is_ok()
                    && pack_cursor(current) != MOUSE_HOOK_CURSOR.load(Ordering::Relaxed)
                    && hook_tick_ms() - MOUSE_HOOK_LAST_EVENT_MS.load(Ordering::Relaxed)
                        > (750i64 << failed_reinstalls.min(4));
                if hook.is_none() || cursor_moved_without_hook {
                    if let Some(old) = hook.take() {
                        let _ = UnhookWindowsHookEx(old);
                    }
                    hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook_proc), None, 0).ok();
                    // Log only the 1st, 2nd, 4th, 8th... consecutive reinstall.
                    if hook.is_none()
                        || !cursor_moved_without_hook
                        || failed_reinstalls == 0
                        || failed_reinstalls.is_power_of_two()
                    {
                        crate::diagnostics::record(
                            "mouse_hook",
                            if hook.is_some() {
                                "reinstalled"
                            } else {
                                "reinstall failed"
                            },
                        );
                    }
                    if cursor_moved_without_hook {
                        failed_reinstalls = failed_reinstalls.saturating_add(1);
                    }
                    if hook.is_some() {
                        queue_cursor(current);
                        let stamp = hook_tick_ms();
                        MOUSE_HOOK_LAST_EVENT_MS.store(stamp, Ordering::Relaxed);
                        last_reinstall_stamp = Some(stamp);
                    }
                }
            } else {
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
        if timer != 0 {
            let _ = KillTimer(None, timer);
        }
        if let Some(hook) = hook {
            let _ = UnhookWindowsHookEx(hook);
        }
    }
}

/// Top-edge hover-intent delay in milliseconds. `0` disables the gate so the
/// notch reveals the moment the band is touched (the pre-fix behavior).
fn top_edge_dwell_ms(app_handle: &AppHandle) -> i64 {
    crate::utils::get_setting_str(app_handle, "bloom-notch-edge-delay")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(TOP_EDGE_DWELL_MS)
        .clamp(0, 2000)
}

/// How long the pointer has to stay at a side edge before the volume or the
/// brightness comes out, in milliseconds. `0` shows them on contact.
fn hud_edge_dwell_ms(app_handle: &AppHandle) -> i64 {
    crate::utils::get_setting_str(app_handle, "bloom-overlay-edge-delay")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(300)
        .clamp(0, 2000)
}

fn mouse_button_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
    };
    [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON]
        .iter()
        .any(|key| unsafe { GetAsyncKeyState(i32::from(key.0)) } < 0)
}

/// Whether the pointer was left at the left end of the desktop: programs that
/// share one mouse between two computers (Lan Mouse) park it there while it is on
/// the other one. The pointer itself is asked, because the hook keeps seeing the
/// movements they swallow.
fn pointer_parked(now: i64) -> bool {
    static LAST: Mutex<(i32, i32, i64)> = Mutex::new((0, 0, 0));
    let mut real = windows::Win32::Foundation::POINT::default();
    if unsafe { windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut real) }.is_err() {
        return false;
    }
    let mut last = LAST
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    left_parked(&mut last, (real.x, real.y), now)
}

/// `last` is where the pointer was and since when.
fn left_parked(last: &mut (i32, i32, i64), at: (i32, i32), now: i64) -> bool {
    if (last.0, last.1) != at {
        *last = (at.0, at.1, now);
    }
    at.0 == 0 && now - last.2 > 250
}

/// True when the cursor sits inside the top-edge hot band of a display. Shared
/// by the dwell gate and top-edge hit-testing continuity.
fn in_top_edge_band(cursor: windows::Win32::Foundation::POINT, monitor: &MonitorInfo) -> bool {
    in_monitor_edge_band(
        cursor.x,
        cursor.y,
        monitor.rect(),
        ScreenEdge::Top,
        (TOP_EDGE_BAND_PX * monitor.scale_factor) as i32,
    )
}

#[derive(Clone, Copy)]
pub(crate) enum ScreenEdge {
    Left,
    Right,
    Top,
    Bottom,
}

/// True when `(x, y)` is inside the monitor `(mx, my, mw, mh)` and within
/// `band` px of `edge`. Bounding by the whole monitor keeps a neighbouring
/// monitor (e.g. one placed left of the primary) from counting as the edge.
pub(crate) fn in_monitor_edge_band(
    x: i32,
    y: i32,
    (mx, my, mw, mh): (i32, i32, i32, i32),
    edge: ScreenEdge,
    band: i32,
) -> bool {
    let inside = x >= mx && x < mx + mw && y >= my && y < my + mh;
    let near = match edge {
        ScreenEdge::Left => x <= mx + band,
        ScreenEdge::Right => x >= mx + mw - band,
        ScreenEdge::Top => y <= my + band,
        ScreenEdge::Bottom => y >= my + mh - band,
    };
    inside && near
}

/// Whether the pointer is close enough to the Island, in the middle of `island`,
/// to call it. On a display of 21:9 or wider the corners are far from it, and they
/// belong to other windows; on the rest the whole edge does, unless the Island was
/// moved to a side.
fn is_near_island(x: i32, island: Option<i32>, monitor: &MonitorInfo) -> bool {
    const REACH_PX: f64 = 280.0;
    let near = |a: i32, b: i32| f64::from((a - b).abs()) <= REACH_PX * monitor.scale_factor;
    let is_ultrawide = u64::from(monitor.width) * 9 >= u64::from(monitor.height) * 21;
    let middle = monitor.x + monitor.width as i32 / 2;
    let island = island.unwrap_or(middle);
    (!is_ultrawide && near(island, middle)) || near(x, island)
}

/// The middle of the Island in physical pixels, as its page last said.
pub(crate) fn island_middle(state: &WindowUiState, scale: f64) -> Option<i32> {
    let (position, _) = state.main_window_rect?;
    let island = state.notch_rect?;
    let middle = f64::from(island.x) + f64::from(island.width) / 2.0;
    Some(position.x + (middle * scale) as i32)
}

/// True once the cursor has stayed inside the top band long enough to count as
/// a deliberate reveal. Mere contact does not arm: a pass through the top strip
/// on the way to a maximized window's tab/title-bar controls must not peek the
/// notch. Leaving the band disarms and restarts the clock, which each display
/// has its own.
///
/// The mouse hook only fires on movement, so the cursor worker also calls this
/// while a dwell is pending so it can complete on a stationary cursor.
fn top_edge_armed_for(
    app_handle: &AppHandle,
    label: &str,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
    monitor: &MonitorInfo,
) -> bool {
    let island = island_middle(
        &window_state(label),
        webview_scale(label, monitor.scale_factor),
    );
    let in_band = in_top_edge_band(cursor, monitor) && is_near_island(cursor.x, island, monitor);
    let dwell_ms = top_edge_dwell_ms(app_handle);
    with_window_state(label, |state| {
        edge_armed(
            &mut state.top_edge_enter_ms,
            &mut state.top_edge_armed,
            in_band,
            dwell_ms,
            now,
        )
    })
}

/// The dwell of either edge: `enter` is when the cursor came into the band.
fn edge_armed(enter: &mut i64, armed: &mut bool, in_band: bool, dwell_ms: i64, now: i64) -> bool {
    if !in_band {
        *enter = 0;
        *armed = false;
    } else if !*armed {
        if dwell_ms <= 0 || (*enter != 0 && now - *enter >= dwell_ms) {
            *armed = true;
        } else if *enter == 0 {
            *enter = now;
        }
    }
    *armed
}

/// Hover + click-through state for every notch window. Only the one on the
/// pointer's display can be hovered or take clicks. Returns whether one has to be
/// asked again soon even if the pointer stays put: a dwell or a hover's grace is
/// running.
fn update_main_interaction(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
) -> bool {
    let active = crate::monitors::monitor_id_for_point(cursor.x, cursor.y);
    let mut pending = false;
    for (label, hwnd, monitor) in role_windows(app_handle, WindowRole::Notch) {
        pending |= update_notch(
            app_handle,
            cursor,
            now,
            &label,
            hwnd,
            &monitor,
            is_display(active.as_deref(), &monitor),
        );
    }
    pending
}

fn update_notch(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
    label: &str,
    hwnd: HWND,
    monitor: &MonitorInfo,
    is_active: bool,
) -> bool {
    // The search opens over a fullscreen app too. While the notch has the
    // keyboard it takes the mouse as well.
    let has_keyboard =
        unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() } == hwnd;
    let covered = is_monitor_fullscreen(&monitor.id) && !has_keyboard;
    let touched = now < window_state(label).touch_until_ms;
    if !(is_active || touched) || covered {
        // The pointer is on another display, or a fullscreen app or capture
        // overlay is on this one: Bloom steps aside and any pending top-edge
        // dwell is dropped.
        let before = window_state(label);
        update_window_state(label, |state| {
            state.top_edge_enter_ms = 0;
            state.top_edge_armed = false;
            state.last_main_ignore = 1;
            state.last_top_edge_hover = 0;
            state.topbar_expiry_ms = 0;
            state.notch_hovered = false;
        });
        if covered && before.last_main_ignore != 1 {
            re_assert_topmost(hwnd);
        }
        set_click_through(hwnd, true);
        if before.last_top_edge_hover != 0 {
            let _ = app_handle.emit_to(label, "notch-edge-hover", false);
        }
        // Bloom is fully click-through here, so the webview cannot clear its
        // own hover state; do it for it.
        if before.notch_hovered {
            let _ = app_handle.emit_to(label, "notch-pointer-left", ());
        }
        return false;
    }

    if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
        return false;
    }

    // CSS-pixel rects must use the webview ratio (which includes Windows text
    // scaling); the physical edge bands use the monitor DPI.
    let scale = webview_scale(label, monitor.scale_factor);
    // The top-edge reveal exists only to bring a hidden notch on screen: it is
    // dwell-gated, and fixed mode (always visible) skips it entirely, as does one
    // that's turned off. This is about showing the notch — the hit-testing
    // continuity below is separate and must stay immediate.
    let mode = crate::monitors::notch_mode_for_monitor(app_handle, &monitor.id);
    let edge_armed = if mode == "fixed" || mode == "off" {
        update_window_state(label, |state| {
            state.top_edge_enter_ms = 0;
            state.top_edge_armed = false;
        });
        false
    } else {
        top_edge_armed_for(app_handle, label, cursor, now, monitor)
    };

    let edge_armed = edge_armed || touched;

    let state = with_window_state(label, |state| {
        if edge_armed || state.notch_hovered {
            state.topbar_expiry_ms = now + 500;
        }
        *state
    });
    let is_notch_hovered = edge_armed || state.notch_hovered;
    let final_notch_hover = is_notch_hovered || now < state.topbar_expiry_ms;

    // An OS file drag can only reach the webview's drop target when the
    // window is not click-through: WS_EX_TRANSPARENT hides the entire window
    // (and its webview children) from OLE hit-testing, which shows the
    // no-drop cursor and never emits drag events. Detect a held left button
    // so a drag over the notch can force interactivity.
    let drag_held = unsafe {
        use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
        (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0
    };

    let mut is_click_interactive = false;
    if let (Some((win_pos, _)), Some(r)) = (state.main_window_rect, state.notch_rect) {
        let pad_x = (20.0 * scale) as i32;
        let pad_y_bottom = (5.0 * scale) as i32;
        // Hysteresis keeps the notch interactive a little past its
        // bounds once grabbed, so removing the edge-forced
        // interactivity doesn't reintroduce boundary flicker.
        let hyst = if state.last_main_ignore == 0 {
            (10.0 * scale) as i32
        } else {
            0
        };
        let rx = win_pos.x + (r.x as f64 * scale) as i32 - pad_x - hyst;
        let rw = (r.width as f64 * scale) as i32 + (pad_x * 2) + (hyst * 2);
        let ry_top = win_pos.y;
        // With what's above it, which the pill has: the way there from the edge.
        let ry_bottom =
            win_pos.y + ((r.y.max(0) + r.height) as f64 * scale) as i32 + pad_y_bottom + hyst;

        let in_notch_rect =
            cursor.x >= rx && cursor.x <= (rx + rw) && cursor.y >= ry_top && cursor.y <= ry_bottom;

        // Approaching along the top edge keeps the window interactive
        // while near the notch's horizontal span. This must stay
        // immediate (never dwell-gated): the reported rect lags the expand/
        // contract animation, and letting click-through flip mid-hover
        // makes the notch expand/contract repeatedly. It is gated on
        // the notch being on screen (or a live hover) so a hidden
        // notch still can't swallow pass-by clicks.
        let edge_pad = (60.0 * scale) as i32;
        let in_top_span = in_top_edge_band(cursor, monitor)
            && cursor.x >= rx - edge_pad
            && cursor.x <= rx + rw + edge_pad;

        // A held left button means a possible OS drag: OLE cannot
        // hit-test a click-through window, so force interactivity over
        // the notch or the drop target is unreachable.
        is_click_interactive = (state.notch_visible || final_notch_hover || drag_held)
            && (in_notch_rect || in_top_span);
    }
    // A finger doesn't bring the pointer with it.
    is_click_interactive |= touched;

    let new_val = i32::from(final_notch_hover);
    if state.last_top_edge_hover != new_val {
        update_window_state(label, |state| state.last_top_edge_hover = new_val);
        let _ = app_handle.emit_to(label, "notch-edge-hover", final_notch_hover);
    }

    // An open dock menu no longer makes the notch take clicks: a press outside
    // the menu is caught by the mouse hook instead (see mouse_hook_proc).
    let final_ignore = !is_click_interactive;
    let new_ignore = i32::from(final_ignore);
    if state.last_main_ignore != new_ignore {
        // Z-order re-assertion is a synchronous window operation; skip it
        // while a drag may be active, where it can visibly hitch the drag.
        if !drag_held {
            re_assert_topmost(hwnd);
        }
        let was_hovered = with_window_state(label, |state| {
            state.last_main_ignore = new_ignore;
            final_ignore && std::mem::take(&mut state.notch_hovered)
        });
        // Once click-through, the webview never sees the pointer leave.
        if was_hovered {
            let _ = app_handle.emit_to(label, "notch-pointer-left", ());
        }
    }
    // Applied on every update, not only on a change: it writes only when the
    // window's actual style differs, so it also repairs a style that tao
    // rewrote behind the cache's back.
    set_click_through(hwnd, final_ignore);

    let state = window_state(label);
    let dwelling = state.top_edge_enter_ms != 0 && !state.top_edge_armed;
    dwelling || touched || (final_notch_hover && !is_notch_hovered)
}

/// Bottom-edge hover-intent delay in milliseconds. `0` disables the gate so the
/// dock reveals the moment the band is touched (the pre-fix behavior).
fn dock_edge_dwell_ms(app_handle: &AppHandle) -> i64 {
    crate::utils::get_setting_str(app_handle, "bloom-dock-edge-delay")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(BOTTOM_EDGE_DWELL_MS)
        .clamp(0, 2000)
}

/// True once the cursor has stayed inside the bottom band long enough to count
/// as a deliberate reveal. Mere contact does not arm: a pass along the bottom
/// strip on the way to a maximized window's bottom controls must not reveal the
/// dock. Leaving the band disarms and restarts the clock, which each display has
/// its own.
///
/// The mouse hook only fires on movement, so the cursor worker also calls this
/// while a dwell is pending so it can complete on a stationary cursor.
fn dock_edge_armed_for(app_handle: &AppHandle, label: &str, in_band: bool, now: i64) -> bool {
    let dwell_ms = dock_edge_dwell_ms(app_handle);
    with_window_state(label, |state| {
        edge_armed(
            &mut state.dock_edge_enter_ms,
            &mut state.dock_edge_armed,
            in_band,
            dwell_ms,
            now,
        )
    })
}

/// Hover + click-through state for every dock window. Returns whether one has to
/// be asked again soon even if the pointer stays put, as for the notch.
fn update_dock_interaction(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
) -> bool {
    let active = crate::monitors::monitor_id_for_point(cursor.x, cursor.y);
    let mut pending = false;
    for (label, hwnd, monitor) in role_windows(app_handle, WindowRole::Dock) {
        pending |= update_dock(
            app_handle,
            cursor,
            now,
            &label,
            hwnd,
            &monitor,
            is_display(active.as_deref(), &monitor),
        );
    }
    pending
}

fn update_dock(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
    label: &str,
    hwnd: HWND,
    monitor: &MonitorInfo,
    is_active: bool,
) -> bool {
    let before = window_state(label);
    let touched = now < before.touch_until_ms;
    let covered = is_monitor_fullscreen(&monitor.id) && !before.shell_interaction;
    if !(is_active || touched) || covered {
        // The pointer is on another display, or a fullscreen app or capture
        // overlay is on this one: the dock must not intercept input (e.g. a
        // Snipping Tool selection ending at the bottom edge), so keep it
        // click-through.
        update_window_state(label, |state| {
            state.dock_edge_enter_ms = 0;
            state.dock_edge_armed = false;
            state.dock_expiry_ms = 0;
            state.last_dock_ignore = 1;
            state.last_edge_hover = 0;
        });
        set_click_through(hwnd, true);
        if before.last_edge_hover != 0 {
            let _ = app_handle.emit_to(label, "dock-edge-hover", false);
        }
        return false;
    }

    if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
        return false;
    }
    let monitor_scale = monitor.scale_factor;
    let place = DockPlace::read(app_handle);

    // A finger doesn't bring the pointer with it.
    let mut is_click_interactive = touched;
    let mut dock_span: Option<(i32, i32)> = None;

    if let Some((win_pos, win_size)) = before.dock_window_rect {
        let in_window = cursor.x >= win_pos.x
            && cursor.x <= (win_pos.x + win_size.width as i32)
            && cursor.y >= win_pos.y
            && cursor.y <= (win_pos.y + win_size.height as i32);
        // The dock's webview ratio already includes `bloom-scale`.
        let scale = webview_scale(label, monitor_scale);

        if in_window {
            if let Some(r) = before.dock_rect {
                let along = (5.0 * scale) as i32;
                let inner = (8.0 * scale) as i32;
                // To the edge of the screen: a floating dock takes its last pixel.
                let outer = ((5.0 + place.margin) * scale) as i32;
                let (pad_left, pad_top, pad_right, pad_bottom) = match place.side {
                    DockSide::Bottom => (along, inner, along, outer),
                    DockSide::Left => (outer, along, inner, along),
                    DockSide::Right => (inner, along, outer, along),
                };
                // Hysteresis keeps the dock interactive a little past
                // its bounds once grabbed, so removing the edge-forced
                // interactivity doesn't reintroduce boundary flicker.
                let hyst = if before.last_dock_ignore == 0 {
                    (10.0 * scale) as i32
                } else {
                    0
                };
                let rx = win_pos.x + (r.x as f64 * scale) as i32 - pad_left - hyst;
                let ry = win_pos.y + (r.y as f64 * scale) as i32 - pad_top - hyst;
                let rw = (r.width as f64 * scale) as i32 + pad_left + pad_right + (hyst * 2);
                let rh = (r.height as f64 * scale) as i32 + pad_top + pad_bottom + (hyst * 2);
                if cursor.x >= rx
                    && cursor.x <= (rx + rw)
                    && cursor.y >= ry
                    && cursor.y <= (ry + rh)
                {
                    is_click_interactive = true;
                }
                dock_span = Some(match place.side {
                    DockSide::Bottom => (rx, rx + rw),
                    _ => (ry, ry + rh),
                });
            }

            if let Some(r) = before.menu_rect.filter(|_| before.menu_open) {
                let rx = win_pos.x + (r.x as f64 * scale) as i32 - (5.0 * scale) as i32;
                let ry = win_pos.y + (r.y as f64 * scale) as i32 - (5.0 * scale) as i32;
                let rw = (r.width as f64 * scale) as i32 + (10.0 * scale) as i32;
                let rh = (r.height as f64 * scale) as i32 + (10.0 * scale) as i32;
                if cursor.x >= rx
                    && cursor.x <= (rx + rw)
                    && cursor.y >= ry
                    && cursor.y <= (ry + rh)
                {
                    is_click_interactive = true;
                }
            }
        }
    }

    // Hot-edge detection (the dock's edge). Only a dwelled (armed) edge, a dock
    // hover, or a recent hover reveals the dock — a pass through the band does
    // not.
    let (edge, cursor_along) = match place.side {
        DockSide::Bottom => (ScreenEdge::Bottom, cursor.x),
        DockSide::Left => (ScreenEdge::Left, cursor.y),
        DockSide::Right => (ScreenEdge::Right, cursor.y),
    };
    let at_dock_edge = in_monitor_edge_band(
        cursor.x,
        cursor.y,
        monitor.rect(),
        edge,
        (BOTTOM_EDGE_BAND_PX * monitor_scale) as i32,
    );
    let edge_armed = (dock_edge_armed_for(app_handle, label, at_dock_edge, now) || touched)
        && dock_edge_reveals(get_setting_str(app_handle, "bloom-focus-mode").as_deref());

    let state = with_window_state(label, |state| {
        if edge_armed || state.dock_hovered {
            state.dock_expiry_ms = now + 500;
        }
        *state
    });
    let is_hovered = edge_armed || state.dock_hovered;

    // Approaching along its edge keeps the dock interactive while near the span
    // it takes there, so the reveal can't be clicked through mid-animation.
    // Only an armed edge may claim the strip; the corners and a mere pass stay
    // click-through.
    if at_dock_edge && edge_armed {
        if let Some((from, to)) = dock_span {
            let edge_pad = (60.0 * monitor_scale) as i32;
            if cursor_along >= from - edge_pad && cursor_along <= to + edge_pad {
                is_click_interactive = true;
            }
        }
    }

    let final_dock_hover = is_hovered || now < state.dock_expiry_ms;
    let new_val = i32::from(final_dock_hover);
    if state.last_edge_hover != new_val {
        update_window_state(label, |state| state.last_edge_hover = new_val);
        if final_dock_hover {
            wake_webview(app_handle, label);
        }
        let _ = app_handle.emit_to(label, "dock-edge-hover", final_dock_hover);
    }

    // An open menu or popup takes clicks only over itself (its rect above);
    // a press anywhere else closes it through the mouse hook.
    let should_ignore = !is_click_interactive;
    let new_ignore = i32::from(should_ignore);
    if state.last_dock_ignore != new_ignore {
        re_assert_topmost(hwnd);
        update_window_state(label, |state| state.last_dock_ignore = new_ignore);
    }
    // Every update, as for the notch: writes only when the style differs, and
    // repairs a style tao rewrote.
    set_click_through(hwnd, should_ignore);

    let dwelling = state.dock_edge_enter_ms != 0 && !state.dock_edge_armed;
    dwelling || touched || (final_dock_hover && !is_hovered)
}

/// Dock and notch, without the HUDs: all there is to look at while the pointer
/// rests. Returns whether either has to be asked again soon.
fn process_edges(app_handle: &AppHandle, cursor: windows::Win32::Foundation::POINT) -> bool {
    if CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) || SHUTTING_DOWN.load(Ordering::Relaxed) {
        return false;
    }
    let now = now_ms();
    let dock = update_dock_interaction(app_handle, cursor, now);
    let notch = update_main_interaction(app_handle, cursor, now);
    dock || notch
}

/// The Start menu or the search while it is the front window, else 0. Kept by
/// `focus_event_proc`, for the mouse hook: asking whose window it is opens the
/// process, and every click in Windows waits for the hook.
static START_MENU_HWND: AtomicIsize = AtomicIsize::new(0);

fn start_menu_in_front() -> bool {
    let start = START_MENU_HWND.load(Ordering::Relaxed);
    let front = unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() };
    start != 0 && start == front.0 as isize
}

unsafe extern "system" fn mouse_hook_proc(
    code: i32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    if code >= 0 && wparam.0 == WM_MOUSEMOVE as usize && !SHUTTING_DOWN.load(Ordering::Relaxed) {
        let cursor = (*(lparam.0 as *const MSLLHOOKSTRUCT)).pt;
        MOUSE_HOOK_LAST_EVENT_MS.store(hook_tick_ms(), Ordering::Relaxed);
        queue_cursor(cursor);
    }
    // Start closes itself on the press of a click outside it, the dock's
    // Start button included, before that click reaches Bloom. The hook sees
    // the press first, so it records whether Start was open for the click to
    // use. A cheap foreground check, and only on presses.
    if code >= 0 && wparam.0 == WM_LBUTTONDOWN as usize {
        START_OPEN_AT_PRESS.store(start_menu_in_front(), Ordering::Relaxed);
    }
    if code >= 0 && wparam.0 == WM_RBUTTONDOWN as usize {
        let point = (*(lparam.0 as *const MSLLHOOKSTRUCT)).pt;
        let start_press = labels_for_role(WindowRole::Dock)
            .iter()
            .any(|label| dock_takes_press(label, point))
            && start_menu_in_front();
        DOCK_START_PRESS_MS.store(if start_press { now_ms() } else { 0 }, Ordering::Relaxed);
    }
    // A dock menu or the Add App popup closes when you press outside it. The
    // dock window's region keeps it from catching that press, so the dock
    // can't see it; tell the one it belongs to here. The flag is cleared now, so
    // it can't be left set even if the dock webview never answers.
    if code >= 0 && (wparam.0 == WM_LBUTTONDOWN as usize || wparam.0 == WM_RBUTTONDOWN as usize) {
        let point = (*(lparam.0 as *const MSLLHOOKSTRUCT)).pt;
        for label in labels_for_role(WindowRole::Dock) {
            if !window_state(&label).menu_open || dock_takes_press(&label, point) {
                continue;
            }
            update_window_state(&label, |state| state.menu_open = false);
            if let Some(app) = WINDOW_CHANGE_APP_HANDLE.get().cloned() {
                // Off the hook thread: a low-level hook must return quickly.
                std::thread::spawn(move || {
                    let _ = app.emit_to(&label, "dock-dismiss-menu", ());
                });
            }
        }
    }
    CallNextHookEx(None, code, wparam, lparam)
}

/// Whether a dock window takes a press at `point`: it isn't click-through
/// and the point is inside its window region. Such a press reaches the dock,
/// which closes its menus itself.
unsafe fn dock_takes_press(label: &str, point: windows::Win32::Foundation::POINT) -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;

    let hwnd = HWND(window_state(label).hwnd as *mut _);
    if hwnd.0.is_null() || GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TRANSPARENT.0 != 0 {
        return false;
    }
    let mut bounds = RECT::default();
    if GetWindowRect(hwnd, &mut bounds).is_err() {
        return false;
    }
    let (x, y) = (point.x - bounds.left, point.y - bounds.top);
    x >= 0
        && y >= 0
        && point.x < bounds.right
        && point.y < bounds.bottom
        && crate::window_region::region_contains(hwnd, x, y)
}

/// A full frame of the cursor worker. Returns whether something is about to
/// change even if the pointer stays put, so the next look has to come soon.
fn process_mouse_position(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
) -> bool {
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return false;
    }
    let now = now_ms();
    let hud_config = apply_hud_config();
    // While a capture UI (Snipping Tool) is up, Bloom is fully
    // click-through and skipped entirely so the tool owns the screen.
    if CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) {
        for role in [WindowRole::Notch, WindowRole::Dock, WindowRole::Overlay] {
            for (label, hwnd, _) in role_windows(app_handle, role) {
                set_click_through(hwnd, true);
                let before = with_window_state(&label, |state| {
                    let before = *state;
                    state.last_main_ignore = 1;
                    state.last_dock_ignore = 1;
                    state.last_ov_ignore = 1;
                    state.last_edge_hover = 0;
                    state.last_top_edge_hover = 0;
                    before
                });
                if role == WindowRole::Dock && before.last_edge_hover != 0 {
                    let _ = app_handle.emit_to(&label, "dock-edge-hover", false);
                }
                if role == WindowRole::Notch && before.last_top_edge_hover != 0 {
                    let _ = app_handle.emit_to(&label, "notch-edge-hover", false);
                }
            }
        }
        // The volume and brightness HUDs must close too: this branch skips
        // the code that ends their edge hovers, so they would stay open.
        end_hud_edge_hovers(app_handle);
        return false;
    }

    let dock_pending = update_dock_interaction(app_handle, cursor, now);
    let notch_pending = update_main_interaction(app_handle, cursor, now);

    let point = (cursor.x, cursor.y);
    let active = crate::monitors::monitor_id_for_point(cursor.x, cursor.y);
    let onboarding_label = ONBOARDING_ACTIVE
        .load(Ordering::Relaxed)
        .then(|| crate::monitors::primary_role_label(app_handle, WindowRole::Overlay))
        .flatten();
    let mut hud_pending = false;
    let dock_side = match DockPlace::read(app_handle).side {
        DockSide::Bottom => None,
        DockSide::Left => Some(hud::HudSide::Left),
        DockSide::Right => Some(hud::HudSide::Right),
    };
    let has_dock = |monitor: &MonitorInfo| {
        crate::utils::dock_enabled() && crate::monitors::has_dock_on_monitor(&monitor.id)
    };
    for (label, hwnd, monitor) in role_windows(app_handle, WindowRole::Overlay) {
        let fullscreen = is_monitor_fullscreen(&monitor.id);
        let bounds = monitor.rect();
        let scale = overlay_hud_scale(app_handle, &label, &monitor);
        // Expanded per-app volume mixer (if open) — the reported rect covers
        // the notch plus panel, so it keeps the card alive and clickable.
        let in_mixer = volume_mixer_physical_rect(&label, &monitor)
            .is_some_and(|rect| hud::rect_contains(rect, point));

        // --- Volume and Brightness HUD edges ---
        // Each HUD hovers from the edge it sits on, when it claims that edge
        // (see `hud::edge_claims`): stacked on a shared edge, both do. A
        // fullscreen app ends both hovers, and so does the pointer going to
        // another display.
        let next_hover = if fullscreen || !is_display(active.as_deref(), &monitor) {
            update_window_state(&label, |state| {
                state.volume_expiry_ms = 0;
                state.brightness_expiry_ms = 0;
                state.hud_edge_enter_ms = 0;
                state.hud_edge_armed = false;
            });
            (false, false)
        } else {
            let stacked = hud_config.volume_side == hud_config.brightness_side
                && hud_config.edge_trigger(hud::Hud::Volume)
                && hud_config.edge_trigger(hud::Hud::Brightness)
                && hud::at_side_edge(point, bounds, hud_config.volume_side)
                && hud::stacked(hud_config, bounds.3, scale);
            let (volume_edge, brightness_edge) = hud::edge_hits(hud_config, point, bounds, stacked);
            // Where a dock is, the edge calls the dock.
            let free = |hud| dock_side != Some(hud_config.side(hud)) || !has_dock(&monitor);
            let volume_edge = volume_edge && free(hud::Hud::Volume);
            let brightness_edge = brightness_edge && free(hud::Hud::Brightness);

            let state = window_state(&label);
            // Coming out takes staying a moment beside the card, without
            // dragging anything. Once out, the edge alone keeps it.
            let beside_card = (volume_edge
                && hud::beside_card(hud_config, hud::Hud::Volume, point.1, bounds, scale))
                || (brightness_edge
                    && hud::beside_card(hud_config, hud::Hud::Brightness, point.1, bounds, scale));
            let dwell_ms = hud_edge_dwell_ms(app_handle);
            let waiting =
                beside_card && !mouse_button_down() && !(dwell_ms > 0 && pointer_parked(now));
            let (armed, dwelling) = with_window_state(&label, |state| {
                let armed = edge_armed(
                    &mut state.hud_edge_enter_ms,
                    &mut state.hud_edge_armed,
                    waiting,
                    dwell_ms,
                    now,
                );
                (armed, waiting && !armed)
            });
            let volume_edge = volume_edge && (armed || state.volume_edge_hover == 1);
            let brightness_edge = brightness_edge && (armed || state.brightness_edge_hover == 1);

            // Each HUD's hover also holds while the cursor is on its own card
            // in its slot (see `hud::keeps_hover`): volume's upper and
            // brightness's lower one when they stack.
            let on_own_card = |hud: hud::Hud| hud::over_card(hud_config, hud, point, bounds, scale);
            let volume_hovering = state.volume_edge_hover != 0;
            let volume_on_card =
                !volume_edge && !in_mixer && volume_hovering && on_own_card(hud::Hud::Volume);
            let brightness_hovering = state.brightness_edge_hover != 0;
            let brightness_on_card =
                !brightness_edge && brightness_hovering && on_own_card(hud::Hud::Brightness);

            let volume_kept = hud::keeps_hover(
                hud::Hud::Volume,
                volume_edge,
                volume_hovering,
                volume_on_card,
                in_mixer,
            );
            let brightness_kept = hud::keeps_hover(
                hud::Hud::Brightness,
                brightness_edge,
                brightness_hovering,
                brightness_on_card,
                in_mixer,
            );
            let (volume, brightness) = with_window_state(&label, |state| {
                if volume_kept {
                    state.volume_expiry_ms = now + 500;
                }
                if brightness_kept {
                    state.brightness_expiry_ms = now + 500;
                }
                (
                    now < state.volume_expiry_ms,
                    now < state.brightness_expiry_ms,
                )
            });
            hud_pending |= dwelling || (volume && !volume_kept) || (brightness && !brightness_kept);
            (volume, brightness)
        };
        report_hud_hovers(app_handle, &label, next_hover);

        // --- Overlay cursor passthrough ---
        if onboarding_label.as_ref() == Some(&label) {
            // Setup owns keyboard and pointer input only inside its reported
            // window region. Do not reapply NOACTIVATE while it has focus.
            set_click_through(hwnd, false);
            update_window_state(&label, |state| state.last_ov_ignore = 0);
        } else {
            // The overlay applies `bloom-scale` as CSS zoom, so the cards
            // are larger than 42x196 CSS px for non-default scales. Each
            // HUD's card takes input where it is drawn (see
            // `hud::over_any_card`); everywhere else clicks pass through,
            // and under a fullscreen app all of them do.
            let should_ignore = !spread(|spread| spread.takes_clicks && spread.label == label)
                && (fullscreen
                    || !(in_mixer || hud::over_any_card(hud_config, point, bounds, scale)));
            let new_val = i32::from(should_ignore);
            let before = with_window_state(&label, |state| {
                std::mem::replace(&mut state.last_ov_ignore, new_val)
            });
            if before != new_val {
                re_assert_topmost(hwnd);
            }
            // Every update, as for the notch and dock.
            set_click_through(hwnd, should_ignore);
        }
    }
    dock_pending || notch_pending || hud_pending
}

pub fn trigger_app_scan() {
    if IS_SCANNING.load(Ordering::Relaxed) {
        return;
    }
    IS_SCANNING.store(true, Ordering::Relaxed);

    std::thread::spawn(|| {
        use windows::Win32::System::Com::{
            CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_MULTITHREADED,
        };
        use windows::Win32::UI::Shell::{
            FOLDERID_AppsFolder, IEnumIDList, ILCombine, ILFree, IShellFolder, SHGetDesktopFolder,
            SHGetKnownFolderIDList, SHGetNameFromIDList, SIGDN_DESKTOPABSOLUTEPARSING,
            SIGDN_FILESYSPATH, SIGDN_NORMALDISPLAY, SIGDN_URL,
        };
        let mut apps = Vec::new();
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            // Use a scope to ensure COM objects are dropped before CoUninitialize
            {
                if let Ok(pidl_apps) = SHGetKnownFolderIDList(&FOLDERID_AppsFolder, 0, None) {
                    if let Ok(desktop) = SHGetDesktopFolder() {
                        if let Ok(apps_folder) =
                            desktop.BindToObject::<_, IShellFolder>(pidl_apps, None)
                        {
                            let mut enum_id: Option<IEnumIDList> = None;
                            let res = apps_folder.EnumObjects(
                                HWND(std::ptr::null_mut()),
                                (windows::Win32::UI::Shell::SHCONTF_FOLDERS.0
                                    | windows::Win32::UI::Shell::SHCONTF_NONFOLDERS.0)
                                    as u32,
                                &mut enum_id,
                            );

                            if res.is_ok() {
                                if let Some(enum_id) = enum_id {
                                    // Must be a real array the enumerator can write into;
                                    // `&mut [pidl_item]` would write into a temporary copy.
                                    let mut pidl_buf: [*mut windows::Win32::UI::Shell::Common::ITEMIDLIST; 1] =
										[std::ptr::null_mut()];
                                    let mut fetched = 0;
                                    while enum_id.Next(&mut pidl_buf, Some(&mut fetched)).is_ok()
                                        && fetched > 0
                                    {
                                        let pidl_item = pidl_buf[0];
                                        pidl_buf[0] = std::ptr::null_mut();
                                        if pidl_item.is_null() {
                                            continue;
                                        }

                                        // Child PIDLs from EnumObjects are relative; SHGetNameFromIDList
                                        // needs an absolute PIDL, otherwise every call fails with E_INVALIDARG.
                                        let absolute_pidl = ILCombine(
                                            Some(pidl_apps as *const _),
                                            Some(pidl_item as *const _),
                                        );
                                        if absolute_pidl.is_null() {
                                            CoTaskMemFree(Some(pidl_item as *const _));
                                            continue;
                                        }

                                        let name = if let Ok(n_ptr) =
                                            SHGetNameFromIDList(absolute_pidl, SIGDN_NORMALDISPLAY)
                                        {
                                            let s = String::from_utf16_lossy(
                                                windows::core::PCWSTR(n_ptr.0).as_wide(),
                                            );
                                            CoTaskMemFree(Some(n_ptr.0 as *const _));
                                            s
                                        } else {
                                            "Unknown".to_string()
                                        };

                                        // Parsing name: a full exe path for Win32 apps, an
                                        // AppUserModelID for packaged apps (Store/UWP/PWAs).
                                        let path = if let Ok(p_ptr) = SHGetNameFromIDList(
                                            absolute_pidl,
                                            SIGDN_DESKTOPABSOLUTEPARSING,
                                        ) {
                                            let s = String::from_utf16_lossy(
                                                windows::core::PCWSTR(p_ptr.0).as_wide(),
                                            );
                                            CoTaskMemFree(Some(p_ptr.0 as *const _));
                                            s
                                        } else if let Ok(p_ptr) =
                                            SHGetNameFromIDList(absolute_pidl, SIGDN_FILESYSPATH)
                                        {
                                            let s = String::from_utf16_lossy(
                                                windows::core::PCWSTR(p_ptr.0).as_wide(),
                                            );
                                            CoTaskMemFree(Some(p_ptr.0 as *const _));
                                            s
                                        } else if let Ok(p_ptr) =
                                            SHGetNameFromIDList(absolute_pidl, SIGDN_URL)
                                        {
                                            let s = String::from_utf16_lossy(
                                                windows::core::PCWSTR(p_ptr.0).as_wide(),
                                            );
                                            CoTaskMemFree(Some(p_ptr.0 as *const _));
                                            s
                                        } else {
                                            name.clone()
                                        };
                                        // Classic programs under Program Files come back as
                                        // `{known-folder GUID}\…\app.exe`; store the real path
                                        // so launching, icons and exe matching all work.
                                        let path = if path.starts_with('{') {
                                            crate::tray::resolve_path(&path)
                                                .filter(|p| std::path::Path::new(p).exists())
                                                .unwrap_or(path)
                                        } else {
                                            path
                                        };

                                        if is_launchable_entry(&name, &path) {
                                            // AUMIDs have no executable of their own; storing the
                                            // whole id here would make exe-name matching think any
                                            // browser window belongs to this app.
                                            let executable =
                                                if path.contains('\\') || path.contains('/') {
                                                    std::path::Path::new(&path)
                                                        .file_name()
                                                        .and_then(|n| n.to_str())
                                                        .map(|s| s.to_string())
                                                } else {
                                                    None
                                                };
                                            apps.push(AppInfo {
                                                name,
                                                path,
                                                icon: None,
                                                is_running: false,
                                                hwnd: None,
                                                executable,
                                                all_hwnds: None,
                                                minimized_hwnds: Vec::new(),
                                            });
                                        }
                                        ILFree(Some(absolute_pidl as *const _));
                                        CoTaskMemFree(Some(pidl_item as *const _));
                                    }
                                }
                            }
                        }
                    }
                    CoTaskMemFree(Some(pidl_apps as *const _));
                }
            } // Close COM scope
            CoUninitialize();
        }

        // Scan Start Menu .lnk shortcuts (depth-limited, no .exe scanning)
        // This catches Win32 apps that FOLDERID_AppsFolder may miss
        let mut start_menu_dirs: Vec<String> = Vec::new();
        if let Ok(programdata) = std::env::var("PROGRAMDATA") {
            start_menu_dirs.push(format!(
                r"{}\Microsoft\Windows\Start Menu\Programs",
                programdata
            ));
        }
        if let Ok(appdata) = std::env::var("APPDATA") {
            start_menu_dirs.push(format!(
                r"{}\Microsoft\Windows\Start Menu\Programs",
                appdata
            ));
        }

        // Shortcut resolution uses IShellLinkW, which needs COM on this thread.
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        for dir in &start_menu_dirs {
            let root = std::path::Path::new(dir);
            if root.exists() {
                collect_shortcuts(root, &mut apps, 0);
            }
        }
        unsafe {
            CoUninitialize();
        }

        crate::launcher::note_programs(&apps);
        if let Some(c) = INSTALLED_APPS_CACHE.get() {
            if let Ok(mut lock) = c.lock() {
                *lock = apps;
            }
        }
        IS_SCANNING.store(false, Ordering::Relaxed);
        // Pinned dock items saved under their executable's name pick up their
        // Start menu name once this list exists (see refresh_pinned_names).
        if let Some(app) = crate::state::DISPLAY_MONITOR_HANDLE.get() {
            for role in [WindowRole::Notch, WindowRole::Dock] {
                emit_to_role(app, role, "installed-apps-updated", ());
            }
        }
    });
}

/// Filters out shell entries that are not real launchable apps (web links,
/// documents, protocol handlers, helpers) so the add-app list stays clean.
fn is_launchable_entry(name: &str, path: &str) -> bool {
    if name.is_empty() || name == "Unknown" {
        return false;
    }
    let lower = path.to_lowercase();
    // A Store app has an id here, and any other program the path of its file.
    if is_helper(name, lower.ends_with(".exe").then_some((path, ""))) || opens_document(path) {
        return false;
    }
    if lower.is_empty() {
        return false;
    }
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("file:")
        || lower.starts_with("steam:")
        || lower.starts_with("::{")
        || (lower.starts_with("shell:") && !lower.starts_with("shell:appsfolder"))
    {
        return false;
    }
    true
}

/// Whether an entry is a companion of a program and not one: `opens` is the file
/// it opens and its arguments, which tell it in any language. Without them there
/// is only the name to go by, and an "installer" is taken for one that came
/// along; with them, Visual Studio Installer is the program it is.
fn is_helper(name: &str, opens: Option<(&str, &str)>) -> bool {
    is_helper_name(name)
        || match opens {
            Some((target, args)) => opens_helper(target, args),
            None => has_word(name, &["installer", "setup"]),
        }
}

/// Help, a licence, a manual or a website.
fn opens_document(path: &str) -> bool {
    const DOCUMENTS: &[&str] = &["chm", "txt", "html", "htm", "rtf", "pdf", "url"];
    let extension = path.trim_matches([' ', '"']).rsplit('.').next();
    extension.is_some_and(|e| DOCUMENTS.iter().any(|known| e.eq_ignore_ascii_case(known)))
}

/// Documents and uninstallers (`unins000.exe`, `msiexec /x`).
fn opens_helper(target: &str, args: &str) -> bool {
    let file = target.rsplit(['\\', '/']).next().unwrap_or_default();
    let file = file.to_lowercase();
    match file.as_str() {
        "msiexec.exe" => args.to_lowercase().split_whitespace().any(|arg| {
            let option = arg.trim_start_matches(['/', '-']);
            option.len() < arg.len() && (option.starts_with('x') || option == "uninstall")
        }),
        // What Windows opens help and notes with.
        "hh.exe" | "notepad.exe" => opens_document(args),
        _ => (file.starts_with("unins") && file.ends_with(".exe")) || opens_document(target),
    }
}

/// Matched on whole words only: substring matching would nuke legit names like
/// "Helper" or "Remover".
fn has_word(name: &str, words: &[&str]) -> bool {
    name.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .any(|token| words.contains(&token))
}

/// Companion/helper entries nobody pins: uninstallers, help and documentation,
/// troubleshooters.
fn is_helper_name(name: &str) -> bool {
    const HELPER_WORDS: &[&str] = &[
        "uninstall",
        "uninstaller",
        "help",
        "readme",
        "manual",
        "documentation",
        "troubleshoot",
        "troubleshooting",
        "repair",
    ];
    name.to_lowercase().contains("release notes") || has_word(name, HELPER_WORDS)
}

fn collect_shortcuts(dir: &std::path::Path, apps: &mut Vec<AppInfo>, depth: i32) {
    if depth > 3 {
        return;
    }
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                collect_shortcuts(&path, apps, depth + 1);
            } else if path
                .extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("lnk"))
            {
                let name = path.file_stem().unwrap().to_string_lossy().to_string();
                // Keep the .lnk itself: its args identify PWAs and arguments must be
                // passed through when launching. The resolved target is stored as the
                // executable name so pinned entries still match running windows.
                let path_str = path.to_string_lossy().to_string();
                let opens = crate::utils::resolve_shortcut(&path_str);
                let known = opens.as_ref().map(|(target, args)| (&**target, &**args));
                if is_helper(&name, known) || name.starts_with("Install") {
                    continue;
                }
                let executable = opens.and_then(|(target, _args)| {
                    let file = std::path::Path::new(&target)
                        .file_name()
                        .and_then(|n| n.to_str())?
                        .to_string();
                    // UWP shortcuts launch explorer.exe with a shell:AppsFolder argument;
                    // storing that would wrongly match File Explorer windows.
                    if file.eq_ignore_ascii_case("explorer.exe") {
                        None
                    } else {
                        Some(file)
                    }
                });

                if !apps.iter().any(|a| a.name == name || a.path == path_str) {
                    apps.push(AppInfo {
                        name,
                        path: path_str,
                        icon: None,
                        is_running: false,
                        hwnd: None,
                        executable,
                        all_hwnds: None,
                        minimized_hwnds: Vec::new(),
                    });
                }
            } else if is_web_app_shortcut(&path, depth) {
                // Keep the .url itself: Windows opens it in the default browser
                // and reads its icon from the IconFile it names.
                let name = path.file_stem().unwrap().to_string_lossy().to_string();
                let path_str = path.to_string_lossy().to_string();
                if !is_helper(&name, None)
                    && !apps.iter().any(|a| a.name == name || a.path == path_str)
                {
                    apps.push(AppInfo {
                        name,
                        path: path_str,
                        icon: None,
                        is_running: false,
                        hwnd: None,
                        executable: None,
                        all_hwnds: None,
                        minimized_hwnds: Vec::new(),
                    });
                }
            }
        }
    }
}

/// A website shortcut that stands for a web app: a `.url` placed directly in
/// a Start menu `Programs` folder, beside the apps (Google Messages and Google
/// Meet come preinstalled like this). Website links inside an app's own folder
/// ("Node.js website", "Git FAQs") are its documentation and stay out, as do
/// the same sites' entries in the apps list, which only carry the address.
/// Steam's games are the exception: it writes theirs in a folder of its own.
fn is_web_app_shortcut(path: &std::path::Path, depth: i32) -> bool {
    path.extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("url"))
        && (depth == 0 || std::fs::read(path).is_ok_and(|contents| opens_steam_game(&contents)))
}

/// Whether a `.url` file opens a game: `URL=steam://rungameid/620`.
fn opens_steam_game(contents: &[u8]) -> bool {
    let contents = String::from_utf8_lossy(contents).to_lowercase();
    contents
        .lines()
        .any(|line| line.trim().starts_with("url=steam://rungameid/"))
}

pub fn sync_overlays(app: &AppHandle) {
    // Don't reposition while splash is playing
    if crate::state::OVERLAY_IN_SPLASH.load(Ordering::Relaxed) {
        return;
    }
    for label in
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Overlay)
    {
        if let Some(ov_win) = app.get_webview_window(&label) {
            if let Some(monitor) = crate::monitors::monitor_for_label(app, &label) {
                let (x, y, width, height) = overlay_rect(app, &label, &monitor);
                let _ = ov_win.set_position(tauri::PhysicalPosition::new(x, y));
                let _ = ov_win.set_size(tauri::PhysicalSize::new(width as u32, height as u32));
            }
            if let Ok(hwnd) = ov_win.hwnd() {
                if !crate::state::ONBOARDING_ACTIVE.load(Ordering::Relaxed) {
                    re_assert_topmost(hwnd);
                }
            }
        }
    }
}

pub fn register_appbar(window: tauri::WebviewWindow) {
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    let monitor = crate::monitors::monitor_for_label(&app, &label).or_else(|| {
        let cached = crate::monitors::cached_monitors();
        crate::monitors::primary_monitor_info(&cached)
    });
    let Some(monitor) = monitor else {
        let w = window.clone();
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            for _ in 0..10 {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                if crate::monitors::monitor_for_label(&handle, w.label()).is_some() {
                    // Reconcile rather than register directly: the notch mode
                    // may have changed while waiting for the monitor.
                    reconcile_main_appbar(&handle);
                    break;
                }
            }
            let _ = w;
        });
        return;
    };
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let scale = crate::state::webview_scale(&label, monitor.scale_factor);
    let bloom_scale = crate::utils::get_bloom_scale(&app);
    let place = IslandPlace::read(&app);
    let ph = crate::monitors::notch_window_height(place.margin, bloom_scale, scale) as i32;
    let pr = ((place.depth() * bloom_scale) * scale) as i32;
    let m_size = (monitor.width, monitor.height);
    let m_pos = (monitor.x, monitor.y);

    unsafe {
        use windows::Win32::Foundation::RECT;
        use windows::Win32::UI::Shell::{
            SHAppBarMessage, ABE_TOP, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowRect, SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOZORDER,
            WS_EX_NOACTIVATE as WS_EX_NA, WS_EX_TOOLWINDOW,
        };

        crate::utils::update_window_ex_style(hwnd, |ex| ex | WS_EX_TOOLWINDOW.0 | WS_EX_NA.0);

        let mut abd = APPBARDATA {
            cbSize: std::mem::size_of::<APPBARDATA>() as u32,
            hWnd: hwnd,
            uCallbackMessage: 0x8041, // WM_APP + 0x41, reserved for the notch AppBar
            ..Default::default()
        };

        let needs_new = {
            let Ok(mut registrations) = crate::state::main_appbar_registrations().lock() else {
                return;
            };
            let already = registrations
                .get(&label)
                .is_some_and(|id| id.eq_ignore_ascii_case(&monitor.id));
            if !already {
                let _ = SHAppBarMessage(ABM_REMOVE, &mut abd);
                let registered = SHAppBarMessage(ABM_NEW, &mut abd);
                crate::diagnostics::record(
                    "main_appbar",
                    &format!(
                        "label={label} monitor={} registration_result={registered}",
                        monitor.id
                    ),
                );
                if registered == 0 {
                    eprintln!("Bloom: notch AppBar registration failed for {label}");
                    return;
                }
                registrations.insert(label.clone(), monitor.id.clone());
            }
            !already
        };
        let _ = needs_new;
        crate::utils::record_appbar_hwnd(hwnd);

        abd.uEdge = ABE_TOP;
        abd.rc = RECT {
            left: m_pos.0,
            top: m_pos.1,
            right: m_pos.0 + m_size.0 as i32,
            bottom: m_pos.1 + pr,
        };

        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        SHAppBarMessage(ABM_SETPOS, &mut abd);

        let final_width = abd.rc.right - abd.rc.left;

        let mut current_rect = RECT::default();
        let mut already_positioned = false;
        if GetWindowRect(hwnd, &mut current_rect).is_ok() {
            let current_width = current_rect.right - current_rect.left;
            let current_height = current_rect.bottom - current_rect.top;
            if current_rect.left == abd.rc.left
                && current_rect.top == abd.rc.top
                && current_width == final_width
                && current_height == ph
            {
                already_positioned = true;
            }
        }

        if !already_positioned {
            let _ = SetWindowPos(
                hwnd,
                None,
                abd.rc.left,
                abd.rc.top,
                final_width,
                ph,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
        crate::state::set_expected_notch_rect(&label, abd.rc.left, abd.rc.top, final_width, ph);

        re_assert_topmost(hwnd);

        if !window.is_visible().unwrap_or(false) {
            let _ = window.show();
        }
    }
}

/// Serializes main AppBar register/unregister decisions. Mode switches and
/// display/power events can otherwise interleave between reading the notch mode
/// and applying it, leaving the reservation in the wrong state until the next
/// reconcile.
static MAIN_APPBAR_LOCK: Mutex<()> = Mutex::new(());

fn lock_main_appbar() -> std::sync::MutexGuard<'static, ()> {
    MAIN_APPBAR_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Apply a reservation decision to one notch window. Callers must hold
/// `MAIN_APPBAR_LOCK`.
fn set_main_appbar_reservation(main_win: tauri::WebviewWindow, reserve: bool) {
    let label = main_win.label().to_string();
    if reserve {
        register_appbar(main_win);
    } else if let Ok(hwnd) = main_win.hwnd() {
        // Ask the shell to remove the reservation unconditionally: the map
        // may look clean while the shell still holds the strip.
        unregister_appbar_native(hwnd);
        if let Ok(mut registrations) = crate::state::main_appbar_registrations().lock() {
            registrations.remove(&label);
        }
        re_assert_topmost(hwnd);
    }
}

/// Whether the notch's top strip should currently be reserved as an AppBar.
/// Only fixed mode reserves screen space; smart and peek hide the notch freely.
/// An unset mode defaults to fixed, matching SETTINGS.md and `re_register_appbars`.
fn notch_mode_reserves_work_area(mode: Option<&str>) -> bool {
    crate::monitors::normalize_behavior_mode(mode, "fixed") == "fixed"
}

/// With focus mode on the Dock is hidden, so the bottom edge must not reveal it
/// nor grab clicks (it would swallow them with nothing visible).
fn dock_edge_reveals(focus_mode: Option<&str>) -> bool {
    focus_mode != Some("true")
}

/// Dock mode the backend should apply. With focus mode on (`bloom-focus-mode`
/// = "true") the Dock must not reserve work area, so it behaves like peek.
pub fn effective_dock_mode(mode: &str, focus_mode: Option<&str>) -> String {
    if focus_mode == Some("true") {
        "peek".to_string()
    } else {
        mode.to_string()
    }
}

/// Bring every notch window's AppBar registration in line with the configured
/// notch mode. Deciding from the mode makes every re-registration path
/// self-healing.
pub fn reconcile_main_appbar(app: &AppHandle) {
    // A delayed task must not re-register an AppBar that shutdown released.
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    let _guard = lock_main_appbar();
    // The frontend applies the stored notch mode after startup/splash; until
    // then notch windows stay hidden and must not register AppBars early.
    if !crate::state::NOTCH_ACTIVE.load(Ordering::Relaxed) {
        return;
    }
    for label in
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Notch)
    {
        if let Some(main_win) = app.get_webview_window(&label) {
            let mode = crate::monitors::notch_mode_for_label(app, &label);
            let reserve = notch_mode_reserves_work_area(Some(mode.as_str()))
                && IslandPlace::read(app).reserves_space(app);
            set_main_appbar_reservation(main_win, reserve);
        }
    }
}

pub fn register_dock_appbar(window: tauri::WebviewWindow) {
    register_dock_appbar_inner(window);
}

static DOCK_APPBAR_LOCK: Mutex<()> = Mutex::new(());

fn lock_dock_appbar() -> std::sync::MutexGuard<'static, ()> {
    DOCK_APPBAR_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn disable_dock_appbar(window: tauri::WebviewWindow) {
    let label = window.label().to_string();
    let _guard = lock_dock_appbar();
    let _ = window.hide();
    if let Ok(hwnd) = window.hwnd() {
        unregister_appbar_native(hwnd);
    }
    if let Ok(mut registrations) = crate::state::dock_appbar_registrations().lock() {
        registrations.remove(&label);
    }
}

fn register_dock_appbar_inner(window: tauri::WebviewWindow) {
    // A delayed retry must not re-register an AppBar that shutdown released.
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    // Registration retries may outlive a settings change that disabled the dock.
    if !crate::utils::dock_enabled() {
        return;
    }
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    let monitor = crate::monitors::monitor_for_label(&app, &label).or_else(|| {
        let cached = crate::monitors::cached_monitors();
        crate::monitors::primary_monitor_info(&cached)
    });
    let Some(monitor) = monitor else {
        let w = window.clone();
        tauri::async_runtime::spawn(async move {
            for _ in 0..10 {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                if crate::monitors::monitor_for_label(w.app_handle(), w.label()).is_some() {
                    register_dock_appbar(w);
                    break;
                }
            }
        });
        return;
    };
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let scale =
        crate::monitors::dock_effective_scale(&label, &monitor, crate::geometry::dock_scale(&app));
    let place = DockPlace::read(&app);
    // The same bounds `place_window` gives it, so a newly created dock on another
    // display gets the right size even before Windows reports its outer size. The
    // dock's page zoom is already part of its reported DPR.
    let (_, y, pw, ph) = place.window(monitor.rect(), scale);
    if ph <= 0 {
        return;
    }

    let _guard = lock_dock_appbar();
    if !crate::utils::dock_enabled() {
        return;
    }

    unsafe {
        use windows::Win32::Foundation::RECT;
        use windows::Win32::UI::Shell::{
            SHAppBarMessage, ABE_BOTTOM, ABE_LEFT, ABE_RIGHT, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE,
            ABM_SETPOS, APPBARDATA,
        };
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowRect, RegisterWindowMessageW, SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE,
            SWP_NOZORDER, WS_EX_NOACTIVATE as WS_EX_NA, WS_EX_TOOLWINDOW,
        };

        crate::utils::update_window_ex_style(hwnd, |ex| ex | WS_EX_TOOLWINDOW.0 | WS_EX_NA.0);

        let callback_message = RegisterWindowMessageW(windows::core::w!("BloomDockAppBar"));
        if callback_message == 0 {
            return;
        }
        let mut abd = APPBARDATA {
            cbSize: std::mem::size_of::<APPBARDATA>() as u32,
            hWnd: hwnd,
            uCallbackMessage: callback_message,
            ..Default::default()
        };

        {
            let Ok(mut registrations) = crate::state::dock_appbar_registrations().lock() else {
                return;
            };
            let already = registrations
                .get(&label)
                .is_some_and(|id| id.eq_ignore_ascii_case(&monitor.id));
            if !already {
                let _ = SHAppBarMessage(ABM_REMOVE, &mut abd);
                let registered = SHAppBarMessage(ABM_NEW, &mut abd);
                crate::diagnostics::record(
                    "dock_appbar",
                    &format!(
                        "label={label} monitor={} registration_result={registered}",
                        monitor.id
                    ),
                );
                if registered == 0 {
                    eprintln!("Bloom: dock AppBar registration failed for {label}");
                    return;
                }
                registrations.insert(label.clone(), monitor.id.clone());
            }
        }

        crate::utils::record_appbar_hwnd(hwnd);

        abd.uEdge = match place.side {
            DockSide::Bottom => ABE_BOTTOM,
            DockSide::Left => ABE_LEFT,
            DockSide::Right => ABE_RIGHT,
        };
        let strip = place.strip(monitor.rect(), scale);
        abd.rc = strip;

        SHAppBarMessage(ABM_QUERYPOS, &mut abd);
        // Another bar at that side moves the edge, and the width has to follow.
        match place.side {
            DockSide::Bottom => {}
            DockSide::Left => abd.rc.right = abd.rc.left + (strip.right - strip.left),
            DockSide::Right => abd.rc.left = abd.rc.right - (strip.right - strip.left),
        }
        SHAppBarMessage(ABM_SETPOS, &mut abd);

        let final_y = y;
        let (final_x, final_width) = match place.side {
            DockSide::Bottom => (abd.rc.left, abd.rc.right - abd.rc.left),
            DockSide::Left => (abd.rc.left, pw),
            DockSide::Right => (abd.rc.right - pw, pw),
        };
        if final_width <= 0 {
            return;
        }

        let mut current_rect = RECT::default();
        let mut already_positioned = false;
        if GetWindowRect(hwnd, &mut current_rect).is_ok() {
            let current_width = current_rect.right - current_rect.left;
            let current_height = current_rect.bottom - current_rect.top;
            if current_rect.left == final_x
                && current_rect.top == final_y
                && current_width == final_width
                && current_height == ph
            {
                already_positioned = true;
            }
        }

        if !already_positioned
            && SetWindowPos(
                hwnd,
                None,
                final_x,
                final_y,
                final_width,
                ph,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            )
            .is_err()
        {
            return;
        }
        let mut placed = RECT::default();
        if GetWindowRect(hwnd, &mut placed).is_err()
            || placed.left != final_x
            || placed.top != final_y
            || placed.right - placed.left != final_width
            || placed.bottom - placed.top != ph
        {
            return;
        }
        crate::state::set_expected_dock_rect(&label, final_x, final_y, final_width, ph);

        re_assert_topmost(hwnd);

        if !window.is_visible().unwrap_or(false) && window.show().is_err() {
            return;
        }
        if window.is_visible().unwrap_or(false) && set_taskbar_visibility(false, false) {
            NATIVE_TASKBAR_HIDDEN.store(true, Ordering::Relaxed);
        }
    }
}

pub fn unregister_appbar_native(hwnd: HWND) {
    unsafe {
        use windows::Win32::UI::Shell::{SHAppBarMessage, ABM_REMOVE, APPBARDATA};
        let mut abd = APPBARDATA {
            cbSize: std::mem::size_of::<APPBARDATA>() as u32,
            hWnd: hwnd,
            ..Default::default()
        };
        SHAppBarMessage(ABM_REMOVE, &mut abd);
    }
    crate::utils::forget_appbar_hwnd(hwnd);
}

fn reposition_all_windows(app_handle: &AppHandle) {
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    crate::monitors::reconcile_monitor_windows(app_handle);
    if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
        set_taskbar_visibility(false, false);
    }
    // Re-assert topmost on all windows after repositioning to recover from any z-order loss
    for role in [
        crate::monitors::WindowRole::Notch,
        crate::monitors::WindowRole::Dock,
    ] {
        for label in crate::monitors::labels_for_role_with_windows(app_handle, role) {
            if let Some(win) = app_handle.get_webview_window(&label) {
                if let Ok(hwnd) = win.hwnd() {
                    re_assert_topmost(hwnd);
                }
            }
        }
    }
}

static TASKBAR_CREATED_MESSAGE: AtomicU32 = AtomicU32::new(0);
static SHELL_HOOK_MESSAGE: AtomicU32 = AtomicU32::new(0);
/// HSHELL_REDRAW with HSHELL_HIGHBIT: a window asks for attention.
const HSHELL_FLASH: u32 = 0x8006;
/// The windows that asked for attention and nobody has looked at yet.
static CALLING: Mutex<BTreeSet<isize>> = Mutex::new(BTreeSet::new());

/// Whether a window began (`true`) or stopped calling, from what Windows tells
/// the shell. A blinking window tells it each time; the mark stays until the
/// window comes to the front or closes, as in the taskbar.
fn note_shell_event(calling: &mut BTreeSet<isize>, code: u32, hwnd: isize) -> Option<bool> {
    use windows::Win32::UI::WindowsAndMessaging::{
        HSHELL_HIGHBIT, HSHELL_WINDOWACTIVATED, HSHELL_WINDOWDESTROYED,
    };
    if code == HSHELL_FLASH {
        return calling.insert(hwnd).then_some(true);
    }
    // HSHELL_RUDEAPPACTIVATED is the same with the high bit.
    match code & !HSHELL_HIGHBIT {
        HSHELL_WINDOWACTIVATED | HSHELL_WINDOWDESTROYED => calling.remove(&hwnd).then_some(false),
        _ => None,
    }
}

unsafe fn shell_event(code: u32, hwnd: HWND) {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let Some(app) = DISPLAY_MONITOR_HANDLE.get() else {
        return;
    };
    // A dialog calls for the window the dock lists.
    let hwnd = dock_window_of(hwnd);
    if code == HSHELL_FLASH {
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let looked_at = dock_window_of(GetForegroundWindow()) == hwnd;
        let off = get_setting_str(app, "bloom-dock-flash-alerts").as_deref() == Some("false");
        if off || looked_at || pid == std::process::id() {
            return;
        }
    }
    let change = CALLING
        .lock()
        .ok()
        .and_then(|mut calling| note_shell_event(&mut calling, code, hwnd.0 as isize));
    let Some(flashing) = change else {
        return;
    };
    let event = serde_json::json!({ "hwnd": hwnd.0 as isize, "flashing": flashing });
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let labels = labels_for_role(WindowRole::Dock);
        // A hidden dock peeks out, so its page has to be awake. Behind a game or
        // a video it hears of it when it wakes.
        let mut woken = false;
        for label in labels.iter().filter(|_| flashing) {
            let covered = crate::monitors::binding_for_label(label)
                .is_some_and(|(_, monitor)| is_monitor_fullscreen(&monitor));
            if !covered && wake_webview(&app, label) {
                let _ = app.emit_to(label, "windows-changed", ());
                woken = true;
            }
        }
        if woken {
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
        for label in labels {
            let _ = app.emit_to(label, "window-flash", event.clone());
        }
    });
}
thread_local! {
    /// The display monitor's hooks on Explorer; see `follow_native_taskbar`.
    static TASKBAR_HOOKS: std::cell::RefCell<Vec<windows::Win32::UI::Accessibility::HWINEVENTHOOK>> =
        const { std::cell::RefCell::new(Vec::new()) };
}

pub fn setup_display_change_monitor(app_handle: AppHandle) {
    let _ = crate::state::DISPLAY_MONITOR_HANDLE.set(app_handle);

    std::thread::spawn(|| unsafe {
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::System::Power::{
            RegisterPowerSettingNotification, UnregisterPowerSettingNotification,
        };
        use windows::Win32::System::RemoteDesktop::{
            WTSRegisterSessionNotification, WTSUnRegisterSessionNotification,
            NOTIFY_FOR_THIS_SESSION,
        };
        use windows::Win32::System::SystemServices::GUID_SESSION_DISPLAY_STATUS;
        use windows::Win32::UI::WindowsAndMessaging::*;

        let taskbar_created =
            RegisterWindowMessageA(windows::core::PCSTR(c"TaskbarCreated".as_ptr() as *const u8));
        TASKBAR_CREATED_MESSAGE.store(taskbar_created, Ordering::Relaxed);

        let class_name = windows::core::PCSTR(c"BloomDisplayMonitor".as_ptr() as *const u8);
        let h_inst = GetModuleHandleW(None).unwrap_or_default().into();

        let wnd_class = WNDCLASSEXA {
            cbSize: std::mem::size_of::<WNDCLASSEXA>() as u32,
            lpfnWndProc: Some(display_monitor_proc),
            hInstance: h_inst,
            lpszClassName: class_name,
            ..Default::default()
        };

        if RegisterClassExA(&wnd_class) == 0 {
            return;
        }

        let hwnd = CreateWindowExA(
            WINDOW_EX_STYLE(WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0),
            class_name,
            windows::core::PCSTR::null(),
            WINDOW_STYLE::default(),
            0,
            0,
            0,
            0,
            None,
            None,
            Some(h_inst),
            None,
        );

        let Ok(hwnd) = hwnd else {
            return;
        };
        DISPLAY_MONITOR_HWND.store(hwnd.0 as isize, Ordering::Relaxed);

        TASKBAR_HOOKS.with_borrow_mut(|hooks| follow_native_taskbar(hooks));

        // The session's displays and not the console's: over remote desktop the
        // PC's own can be off while Bloom is in use.
        let display = RegisterPowerSettingNotification(
            windows::Win32::Foundation::HANDLE(hwnd.0),
            &GUID_SESSION_DISPLAY_STATUS,
            DEVICE_NOTIFY_WINDOW_HANDLE,
        );
        let session = WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);
        // What Windows tells its own taskbar about the programs' windows.
        SHELL_HOOK_MESSAGE.store(
            RegisterWindowMessageA(windows::core::s!("SHELLHOOK")),
            Ordering::Relaxed,
        );
        let shell_hook = RegisterShellHookWindow(hwnd).as_bool();
        if !shell_hook {
            crate::diagnostics::record("shell_hook", "could not be registered");
        }

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        if shell_hook {
            let _ = DeregisterShellHookWindow(hwnd);
        }
        if session.is_ok() {
            let _ = WTSUnRegisterSessionNotification(hwnd);
        }
        if let Ok(display) = display {
            let _ = UnregisterPowerSettingNotification(display);
        }
        let _ = DestroyWindow(hwnd);
    });
}

static DISPLAY_MONITOR_HWND: AtomicIsize = AtomicIsize::new(0);

/// Bloom is closing: ends the thread above, which takes back what it registered.
pub fn stop_display_change_monitor() {
    use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
    let hwnd = HWND(DISPLAY_MONITOR_HWND.swap(0, Ordering::Relaxed) as *mut _);
    if !hwnd.is_invalid() {
        let _ = unsafe { PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)) };
    }
}

/// Display and power notifications arrive in bursts (resolution change, wake)
/// with intermediate monitor metrics, so only the last one of a burst
/// repositions the windows, once its delay has passed without a newer one.
fn schedule_display_reposition(delay_ms: u64) {
    let token = get_now_ms();
    LAST_DISPLAY_CHANGE_MS.store(token, Ordering::Relaxed);
    if let Some(app_handle) = DISPLAY_MONITOR_HANDLE.get() {
        let ah = app_handle.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            if LAST_DISPLAY_CHANGE_MS.load(Ordering::Relaxed) == token {
                reposition_all_windows(&ah);
            }
        });
    }
}

/// What a WM_SETTINGCHANGE is about, from its lParam.
unsafe fn setting_change_name(lparam: LPARAM) -> String {
    let ptr = lparam.0 as *const u16;
    if ptr.is_null() {
        return String::new();
    }
    let name = (0..64)
        .map(|i| unsafe { *ptr.add(i) })
        .take_while(|&unit| unit != 0);
    String::from_utf16_lossy(&name.collect::<Vec<_>>())
}

/// Whether `color` is another than the last one told.
fn is_new_accent(last: &Mutex<String>, color: &str) -> bool {
    let mut last = last
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let changed = *last != color;
    if changed {
        color.clone_into(&mut last);
    }
    changed
}

static LAST_ACCENT: Mutex<String> = Mutex::new(String::new());

unsafe extern "system" fn display_monitor_proc(
    hwnd: HWND,
    msg: u32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::Foundation::LRESULT;
    use windows::Win32::System::Power::POWERBROADCAST_SETTING;
    use windows::Win32::System::SystemServices::GUID_SESSION_DISPLAY_STATUS;
    use windows::Win32::UI::WindowsAndMessaging::*;

    const WM_DISPLAYCHANGE: u32 = 0x007E;
    const WM_POWERBROADCAST: u32 = 0x0218;
    const PBT_APMPOWERSTATUSCHANGE: u32 = 0x000A;
    const PBT_APMRESUMESUSPEND: u32 = 0x0007;
    const PBT_APMRESUMEAUTOMATIC: u32 = 0x0012;
    const WM_DWMCOLORIZATIONCOLORCHANGED: u32 = 0x0320;
    const WM_SETTINGCHANGE: u32 = 0x001A;

    if msg != 0 && msg == TASKBAR_CREATED_MESSAGE.load(Ordering::Relaxed) {
        // Explorer has rebuilt its AppBar list. A display/DPI change can send
        // the same broadcast, so re-register all windows in either case.
        if let Ok(mut registrations) = crate::state::main_appbar_registrations().lock() {
            registrations.clear();
        }
        if let Ok(mut registrations) = crate::state::dock_appbar_registrations().lock() {
            registrations.clear();
        }
        TASKBAR_HOOKS.with_borrow_mut(|hooks| follow_native_taskbar(hooks));
        OSD_RECHECK.store(true, Ordering::Relaxed);
        wake_visibility_worker();
        if let Some(app_handle) = DISPLAY_MONITOR_HANDLE.get() {
            let ah = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                for delay in [300, 1200] {
                    tokio::time::sleep(Duration::from_millis(delay)).await;
                    if SHUTTING_DOWN.load(Ordering::Relaxed) {
                        break;
                    }
                    refresh_taskbar_owner();
                    reposition_all_windows(&ah);
                }
            });
        }
        return LRESULT(0);
    }

    if msg != 0 && msg == SHELL_HOOK_MESSAGE.load(Ordering::Relaxed) {
        shell_event(wparam.0 as u32, HWND(lparam.0 as *mut _));
        return LRESULT(0);
    }

    match msg {
        // Windows asks before ending the session, and Explorer may save its
        // settings before Bloom hears that the session really ends, so the
        // user's own auto-hide setting goes back now.
        WM_QUERYENDSESSION => {
            // Bloom's taskbar watchers would otherwise hide it again at once.
            SESSION_ENDING.store(true, Ordering::Relaxed);
            crate::utils::restore_taskbar_auto_hide_setting();
            LRESULT(1)
        }
        WM_ENDSESSION => {
            if wparam.0 != 0 {
                let _ = crate::utils::flush_settings_now();
            }
            if wparam.0 != 0 && NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
                // The session ends: leave the taskbar as the user had it, the
                // way quitting does.
                crate::diagnostics::record("shutdown", "source=session-end");
                SHUTTING_DOWN.store(true, Ordering::Relaxed);
                if let Some(app_handle) = DISPLAY_MONITOR_HANDLE.get() {
                    crate::commands::release_appbars(app_handle);
                }
                set_taskbar_visibility(true, true);
                NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
            } else if wparam.0 == 0 {
                SESSION_ENDING.store(false, Ordering::Relaxed);
                if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
                    // Another app cancelled it: hide the taskbar as before.
                    set_taskbar_visibility(false, false);
                }
            }
            LRESULT(0)
        }
        WM_CLOSE => {
            PostQuitMessage(0);
            LRESULT(0)
        }
        WM_WTSSESSION_CHANGE => {
            match wparam.0 as u32 {
                WTS_SESSION_LOCK => set_away(AWAY_LOCKED, true),
                WTS_SESSION_UNLOCK => set_away(AWAY_LOCKED, false),
                _ => {}
            }
            LRESULT(0)
        }
        WM_DISPLAYCHANGE => {
            crate::ddc::invalidate();
            schedule_display_reposition(200);
            if let Some(thread) = BRIGHTNESS_FOLLOWER.get() {
                thread.unpark();
            }
            LRESULT(0)
        }
        WM_POWERBROADCAST => {
            let pw = wparam.0 as u32;
            if pw == PBT_POWERSETTINGCHANGE && lparam.0 != 0 {
                let setting = &*(lparam.0 as *const POWERBROADCAST_SETTING);
                if setting.PowerSetting == GUID_SESSION_DISPLAY_STATUS {
                    // 0 is off, 1 on and 2 dimmed.
                    set_away(AWAY_DISPLAY_OFF, setting.Data[0] == 0);
                }
                return LRESULT(1);
            }
            let resumed = pw == PBT_APMRESUMESUSPEND || pw == PBT_APMRESUMEAUTOMATIC;
            if resumed {
                crate::ddc::invalidate();
            }
            if pw == PBT_APMPOWERSTATUSCHANGE || resumed {
                // Longer delay for wake from sleep to allow display to fully initialize
                schedule_display_reposition(if resumed { 500 } else { 300 });
            }
            LRESULT(0)
        }
        WM_DWMCOLORIZATIONCOLORCHANGED | WM_SETTINGCHANGE => {
            let name = if msg == WM_SETTINGCHANGE {
                setting_change_name(lparam)
            } else {
                String::new()
            };
            // Display resolution/DPI/text scaling changes arrive as
            // WM_SETTINGCHANGE ("WindowMetrics") and work-area changes
            // ("WorkArea"). Reconcile all windows, AppBars and overlays so
            // every display uses its new geometry without a restart.
            if name.eq_ignore_ascii_case("WindowMetrics") || name.eq_ignore_ascii_case("WorkArea") {
                schedule_display_reposition(250);
            }
            let about_color = msg != WM_SETTINGCHANGE || name == "ImmersiveColorSet";
            if let Some(app_handle) = DISPLAY_MONITOR_HANDLE.get().filter(|_| about_color) {
                let color_hex = if let Some(c) = crate::commands::get_windows_accent_color() {
                    c
                } else {
                    let mut color = 0u32;
                    let mut opaque = windows::core::BOOL(0);
                    if unsafe {
                        windows::Win32::Graphics::Dwm::DwmGetColorizationColor(
                            &mut color,
                            &mut opaque,
                        )
                        .is_ok()
                    } {
                        let r = ((color >> 16) & 0xff) as u8;
                        let g = ((color >> 8) & 0xff) as u8;
                        let b = (color & 0xff) as u8;
                        format!("#{:02x}{:02x}{:02x}", r, g, b)
                    } else {
                        "#0078d4".to_string()
                    }
                };
                if is_new_accent(&LAST_ACCENT, &color_hex) {
                    let _ = app_handle.emit("system-accent-changed", color_hex);
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

static WEBVIEWS_WATCHED_AT: OnceLock<Instant> = OnceLock::new();
static RECOVERING_FROM_WEBVIEW_FAILURE: AtomicBool = AtomicBool::new(false);

/// If a webview's browser or renderer process exits (crash, or killed), the
/// notch and dock windows stay on screen with dead content. They also stop
/// switching click-through, so they keep swallowing clicks meant for the
/// windows under them. Bloom restarts itself when that happens.
pub fn watch_webview_processes(app: &AppHandle) {
    let _ = WEBVIEWS_WATCHED_AT.set(Instant::now());
    for (_, window) in app.webview_windows() {
        watch_webview_process(app, &window);
    }
}

pub(crate) const HIDDEN_WINDOW_ID: usize = 0xB100;
/// Not at once: a volume key pressed now and then has to find the HUD ready.
const HIDDEN_BEFORE_SAVING_MS: u32 = 30_000;

/// The pages that sleep, by window. Locked while an order is given, so the main
/// thread gets the orders as they were noted.
static ASLEEP: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());
/// When a page was last woken: it needs a while to do what it was woken for.
static LAST_WAKE_MS: AtomicI64 = AtomicI64::new(0);

/// Has WebView2 use less memory while `window` stays hidden. It is shown and
/// hidden from several places, the interface itself among them, so the window's
/// own messages are followed. For windows that live as long as Bloom; call it on
/// the main thread, which owns them.
pub fn save_memory_while_hidden(window: &tauri::WebviewWindow) {
    use windows::Win32::UI::Shell::SetWindowSubclass;
    use windows::Win32::UI::WindowsAndMessaging::SetTimer;
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let window: &'static tauri::WebviewWindow = Box::leak(Box::new(window.clone()));
    let data = std::ptr::from_ref(window) as usize;
    unsafe {
        if SetWindowSubclass(hwnd, Some(hidden_window_proc), HIDDEN_WINDOW_ID, data).as_bool()
            && !IsWindowVisible(hwnd).as_bool()
        {
            SetTimer(Some(hwnd), HIDDEN_WINDOW_ID, HIDDEN_BEFORE_SAVING_MS, None);
        }
    }
}

unsafe extern "system" fn hidden_window_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    data: usize,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::Shell::DefSubclassProc;
    use windows::Win32::UI::WindowsAndMessaging::{
        KillTimer, SetTimer, SWP_HIDEWINDOW, SWP_SHOWWINDOW, WINDOWPOS, WM_TIMER,
        WM_WINDOWPOSCHANGED,
    };
    // This runs inside whatever call showed or hid the window, which may hold
    // Tauri's window table, so the webview is told a moment later.
    let window = &*(data as *const tauri::WebviewWindow);
    if msg == WM_WINDOWPOSCHANGED {
        let flags = (*(lparam.0 as *const WINDOWPOS)).flags;
        if flags.contains(SWP_HIDEWINDOW) {
            SetTimer(Some(hwnd), HIDDEN_WINDOW_ID, HIDDEN_BEFORE_SAVING_MS, None);
        } else if flags.contains(SWP_SHOWWINDOW) {
            let _ = KillTimer(Some(hwnd), HIDDEN_WINDOW_ID);
            tauri::async_runtime::spawn(async move { wake_window(window) });
        }
    } else if msg == WM_TIMER && wparam.0 == HIDDEN_WINDOW_ID {
        // An overlay that hasn't said its scale is still starting, and the
        // Island waits for what it says next. The timer comes back.
        let starting = crate::monitors::is_overlay_label(window.label())
            && webview_scale(window.label(), 0.0) == 0.0;
        if !starting {
            let _ = KillTimer(Some(hwnd), HIDDEN_WINDOW_ID);
            tauri::async_runtime::spawn(async move { sleep_window(window) });
        }
        return windows::Win32::Foundation::LRESULT(0);
    }
    DefSubclassProc(hwnd, msg, wparam, lparam)
}

/// Puts the page of a window nobody sees to sleep: it gives back memory, draws
/// nothing and runs no timers. What it is told meanwhile it only takes in, so
/// it has to be woken (`wake_webview`) before anything it must act on.
///
/// Not the Island's: reminders, the timer and the notices live in it. That one
/// only gives memory back.
fn sleep_window(window: &tauri::WebviewWindow) {
    let mut asleep = ASLEEP
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if asleep.insert(window.label().to_string()) {
        let suspend = crate::monitors::role_of_label(window.label()) != Some(WindowRole::Notch);
        let _ = window.with_webview(move |webview| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
            use windows::core::Interface;
            let controller = webview.controller();
            set_memory_level(&controller, true);
            if !suspend || controller.SetIsVisible(false).is_err() {
                return;
            }
            // When Windows refuses, the low memory level above still stands.
            let core = controller.CoreWebView2();
            if let Ok(core) = core.and_then(|core| core.cast::<ICoreWebView2_3>()) {
                let done =
                    webview2_com::TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(())));
                let _ = core.TrySuspend(&done);
            }
        });
    }
}

fn wake_window(window: &tauri::WebviewWindow) {
    let mut asleep = ASLEEP
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if !asleep.remove(window.label()) {
        return;
    }
    LAST_WAKE_MS.store(now_ms(), Ordering::Relaxed);
    let hwnd = window.hwnd().map_or(0, |hwnd| hwnd.0 as isize);
    let _ = window.with_webview(move |webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
        use windows::core::Interface;
        let controller = webview.controller();
        let core = controller.CoreWebView2();
        if let Ok(core) = core.and_then(|core| core.cast::<ICoreWebView2_3>()) {
            let _ = core.Resume();
        }
        let _ = controller.SetIsVisible(true);
        set_memory_level(&controller, false);
        // Woken by what it was told, it may still decide not to show itself.
        let hwnd = HWND(hwnd as *mut _);
        if !hwnd.is_invalid() && !IsWindowVisible(hwnd).as_bool() {
            use windows::Win32::UI::WindowsAndMessaging::SetTimer;
            SetTimer(Some(hwnd), HIDDEN_WINDOW_ID, HIDDEN_BEFORE_SAVING_MS, None);
        }
    });
}

pub(crate) fn is_asleep(label: &str) -> bool {
    ASLEEP.lock().is_ok_and(|asleep| asleep.contains(label))
}

/// Wakes a window's page if it sleeps, and says whether it did. What it is told
/// next arrives after.
pub(crate) fn wake_webview(app: &AppHandle, label: &str) -> bool {
    let window = is_asleep(label).then(|| app.get_webview_window(label));
    if let Some(window) = window.flatten() {
        wake_window(&window);
        return true;
    }
    false
}

/// Lets WebView2 shrink a page's caches (`low`) or keep them as usual.
unsafe fn set_memory_level(
    controller: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller,
    low: bool,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::Interface;

    // Older WebView2 runtimes lack this interface: then there is nothing to set.
    let core = controller.CoreWebView2();
    if let Ok(core) = core.and_then(|core| core.cast::<ICoreWebView2_19>()) {
        let _ = core.SetMemoryUsageTargetLevel(if low {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        });
    }
}

/// Whether nothing of a dock that is on screen can be seen: a program covers its
/// display, or it hides until the pointer goes for it and nobody is using it.
fn dock_rests(state: &crate::state::WindowUiState, covered: bool, peeks: bool) -> bool {
    let used = state.dock_hovered || state.menu_open || state.last_edge_hover == 1;
    !state.shell_interaction && (covered || (peeks && !used))
}

/// Sends the pages of windows that are shown but empty to sleep once they have
/// been so for a while, and wakes them. `resting` has each one with whether it
/// is empty now; `since` keeps when each began.
fn rest_windows(
    app_handle: &AppHandle,
    since: &mut BTreeMap<String, i64>,
    resting: Vec<(String, bool)>,
) {
    let now = now_ms();
    since.retain(|label, _| resting.iter().any(|(name, rests)| *rests && name == label));
    for (label, rests) in resting {
        if !rests {
            wake_webview(app_handle, &label);
            continue;
        }
        let from =
            (*since.entry(label.clone()).or_insert(now)).max(LAST_WAKE_MS.load(Ordering::Relaxed));
        if now - from >= i64::from(HIDDEN_BEFORE_SAVING_MS) {
            if let Some(window) = app_handle.get_webview_window(&label) {
                sleep_window(&window);
            }
        }
    }
}

/// Lets the Island's own page record voice notes. WebView2 would ask with a box that
/// the Island, without a frame and cut to its shape, has no room for. Windows still
/// has the last word, in its privacy settings.
unsafe fn allow_microphone(core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
        COREWEBVIEW2_PERMISSION_STATE_ALLOW,
    };
    let mut token = 0i64;
    let asked = webview2_com::PermissionRequestedEventHandler::create(Box::new(|_, args| {
        let Some(args) = args else {
            return Ok(());
        };
        let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
        args.PermissionKind(&mut kind)?;
        let mut address = windows::core::PWSTR::null();
        args.Uri(&mut address)?;
        let page = webview2_com::take_pwstr(address);
        if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE && is_own_page(&page) {
            args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
        }
        Ok(())
    }));
    let _ = core.add_PermissionRequested(&asked, &mut token);
}

/// Whether an address is of Bloom's own pages: the ones inside the program or, while
/// developing, the ones of its local server.
fn is_own_page(address: &str) -> bool {
    tauri::Url::parse(address).is_ok_and(|url| match url.host_str() {
        Some("tauri.localhost") => true,
        Some("localhost") => cfg!(debug_assertions) && url.port() == Some(1420),
        _ => false,
    })
}

pub fn watch_webview_process(app: &AppHandle, window: &tauri::WebviewWindow) {
    let handle = app.clone();
    let is_notch = crate::monitors::role_of_label(window.label()) == Some(WindowRole::Notch);
    let _ = window.with_webview(move |webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_PROCESS_FAILED_KIND,
            COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
            COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
        };
        use webview2_com::ProcessFailedEventHandler;

        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        if is_notch {
            allow_microphone(&core);
        }
        let mut token = 0i64;
        let _ = core.add_ProcessFailed(
            &ProcessFailedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else {
                    return Ok(());
                };
                let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                args.ProcessFailedKind(&mut kind)?;
                if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                    || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                {
                    crate::diagnostics::record(
                        "webview_failure",
                        &format!("process_kind={kind:?}"),
                    );
                    recover_from_webview_failure(&handle);
                }
                Ok(())
            })),
            &mut token,
        );
    });
}

fn recover_from_webview_failure(handle: &AppHandle) {
    // Quitting destroys the webviews, which ends their processes too. And
    // every window reports the same browser exit, so act once.
    if SHUTTING_DOWN.load(Ordering::Relaxed)
        || RECOVERING_FROM_WEBVIEW_FAILURE.swap(true, Ordering::SeqCst)
    {
        return;
    }
    let started = WEBVIEWS_WATCHED_AT.get().map(Instant::elapsed);
    let handle = handle.clone();
    // Leave the WebView2 callback before touching windows.
    tauri::async_runtime::spawn(async move {
        // A webview that dies right after launch would die again after a
        // restart, so give the taskbar back and exit instead of looping.
        if started.is_some_and(|elapsed| elapsed < Duration::from_secs(30)) {
            crate::diagnostics::record("webview_recovery", "startup failure; exiting safely");
            crate::commands::restore_taskbar_and_exit(&handle);
            return;
        }
        // A crash every minute or so passes the startup check each time.
        let counted = crate::utils::config_dir(&handle)
            .map_err(|error| error.to_string())
            .and_then(|dir| count_restart(&dir));
        if let Err(error) = counted {
            crate::diagnostics::record("webview_recovery", &format!("{error}; exiting safely"));
            crate::commands::restore_taskbar_and_exit(&handle);
            return;
        }
        crate::diagnostics::record("webview_recovery", "restarting Bloom");
        crate::commands::restart_bloom(handle).await;
    });
}

/// How many restarts after a failure (WebView2's or its own) Bloom allows within the window before it
/// exits instead, so one that keeps failing cannot loop forever.
const WEBVIEW_RESTART_LIMIT: usize = 3;
const WEBVIEW_RESTART_WINDOW_MS: i64 = 5 * 60 * 1000;
const WEBVIEW_RESTART_FILE: &str = "webview-restarts.txt";

/// The restart times (ms since the epoch) that still fall inside the window.
fn recent_webview_restarts(times: &[i64], now: i64) -> Vec<i64> {
    times
        .iter()
        .copied()
        .filter(|&time| now.saturating_sub(time) < WEBVIEW_RESTART_WINDOW_MS)
        .collect()
}

/// Takes note of one more restart in the config folder, or says there were too
/// many. Each restart is a new process, so the times are kept in a file.
pub(crate) fn count_restart(dir: &Path) -> Result<(), String> {
    let path = dir.join(WEBVIEW_RESTART_FILE);
    let times: Vec<i64> = std::fs::read_to_string(&path)
        .unwrap_or_default()
        .lines()
        .filter_map(|line| line.trim().parse().ok())
        .collect();
    let now = now_ms();
    let mut stamps = recent_webview_restarts(&times, now);
    if stamps.len() >= WEBVIEW_RESTART_LIMIT {
        return Err(format!(
            "limit reached: {} restarts in 5 minutes",
            stamps.len()
        ));
    }
    stamps.push(now);
    let _ = std::fs::create_dir_all(dir);
    let text: String = stamps.iter().map(|time| format!("{time}\n")).collect();
    let _ = crate::utils::atomic_write_file(&path, text.as_bytes());
    Ok(())
}

#[cfg(test)]
mod webview_restart_tests {
    use super::*;

    #[test]
    fn only_restarts_inside_the_window_count() {
        let now = 10_000_000;
        let inside = now - WEBVIEW_RESTART_WINDOW_MS + 1;
        let outside = now - WEBVIEW_RESTART_WINDOW_MS;
        let kept = recent_webview_restarts(&[outside, inside, now], now);
        assert_eq!(kept, vec![inside, now]);
    }

    #[test]
    fn the_limit_is_three_restarts() {
        let dir = std::env::temp_dir().join(format!("bloom-restarts-{}", std::process::id()));
        for _ in 0..WEBVIEW_RESTART_LIMIT {
            assert!(count_restart(&dir).is_ok());
        }
        assert!(count_restart(&dir).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_the_win_key_on_its_own_opens_the_search() {
        let alone = super::AtomicBool::new(false);
        let (win, other) = (true, false);
        let (down, up) = (true, false);
        let key = |which, is_down, held| super::win_key_tapped(&alone, which, is_down, held);
        assert!(!key(win, down, false));
        assert!(key(win, up, true));
        // Held for a while: it repeats its press.
        assert!(!key(win, down, false));
        assert!(!key(win, down, true));
        assert!(key(win, up, true));
        // Win+D, whichever goes up first.
        assert!(!key(win, down, false));
        assert!(!key(other, down, true));
        assert!(!key(win, up, true));
        assert!(!key(win, down, false));
        assert!(!key(other, down, true));
        assert!(!key(other, up, true));
        assert!(!key(win, up, true));
        // Ctrl was down before.
        assert!(!key(win, down, true));
        assert!(!key(win, up, true));
    }

    #[test]
    fn a_shake_takes_several_quick_turns() {
        let shaken = |moves: &[(i32, i64)]| {
            let mut shake = super::Shake::default();
            moves.iter().any(|&(x, at)| shake.moved(x, at))
        };
        assert!(shaken(&[(0, 0), (90, 80), (10, 160), (95, 240), (5, 320)]));
        // Slow, short or only to one side.
        assert!(!shaken(&[
            (0, 0),
            (90, 400),
            (10, 800),
            (95, 1200),
            (5, 1600)
        ]));
        assert!(!shaken(&[(0, 0), (30, 80), (0, 160), (30, 240), (0, 320)]));
        assert!(!shaken(&[
            (0, 0),
            (90, 80),
            (180, 160),
            (270, 240),
            (10, 320)
        ]));
    }

    #[test]
    fn only_blooms_own_pages_get_the_microphone() {
        assert!(super::is_own_page("http://tauri.localhost/index.html"));
        assert!(super::is_own_page("http://localhost:1420/"));
        assert!(!super::is_own_page("http://localhost:3000/"));
        assert!(!super::is_own_page("https://tauri.localhost.example.com/"));
        assert!(!super::is_own_page("https://www.youtube.com/embed/x"));
        assert!(!super::is_own_page(""));
    }

    #[test]
    fn a_pointer_left_at_the_left_end_is_parked_until_it_moves() {
        let mut last = (0, 0, 0);
        assert!(!super::left_parked(&mut last, (0, 500), 1_000));
        assert!(!super::left_parked(&mut last, (0, 500), 1_250));
        assert!(super::left_parked(&mut last, (0, 500), 1_300));
        assert!(!super::left_parked(&mut last, (0, 501), 1_340));
        // Resting anywhere else is somebody waiting for the volume.
        assert!(!super::left_parked(&mut last, (1919, 500), 1_400));
        assert!(!super::left_parked(&mut last, (1919, 500), 9_000));
    }

    #[test]
    fn the_visualizer_sleeps_until_somebody_looks() {
        use super::wait_until_wanted;
        use std::sync::atomic::{AtomicBool, Ordering};
        use std::time::{Duration, Instant};
        static WANTED: AtomicBool = AtomicBool::new(false);
        let wanted = || WANTED.load(Ordering::Relaxed);

        // It waits out the time it is given, whatever else wakes it.
        let started = Instant::now();
        std::thread::current().unpark();
        assert!(!wait_until_wanted(wanted, Some(Duration::from_millis(50))));
        assert!(started.elapsed() >= Duration::from_millis(50));

        // Without a limit, only being wanted brings it back.
        let sleeper = std::thread::spawn(move || wait_until_wanted(wanted, None));
        sleeper.thread().unpark();
        std::thread::sleep(Duration::from_millis(20));
        assert!(!sleeper.is_finished());
        WANTED.store(true, Ordering::Relaxed);
        sleeper.thread().unpark();
        assert!(sleeper.join().expect("sleeper"));
    }

    /// The pointer, the time and the three windows are made up: neither the
    /// real pointer nor the user's Bloom takes part.
    #[test]
    #[ignore = "real windows off the screen; run explicitly"]
    fn an_edge_is_looked_at_again_until_nothing_is_left_to_happen() {
        use super::*;
        use tauri::Listener;
        use windows::Win32::Foundation::POINT;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
            WS_POPUP, WS_VISIBLE,
        };

        let mut context = crate::settings_window::tests::context("edges-test");
        context.config_mut().app.windows.clear();
        let app = tauri::Builder::default().any_thread().build(context);
        let app = app.expect("app").handle().clone();
        let settings = [
            ("bloom-notch-mode".to_string(), serde_json::json!("peek")),
            (
                "bloom-overlay-edge-delay".to_string(),
                serde_json::json!("0"),
            ),
        ];
        crate::utils::replace_settings_cache(settings.into());
        let windows = [(); 3].map(|()| {
            let style = (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, WS_POPUP | WS_VISIBLE);
            let class = windows::core::w!("STATIC");
            let made = unsafe {
                CreateWindowExW(
                    style.0, class, None, style.1, -32000, -32000, 1, 1, None, None, None, None,
                )
            };
            made.expect("window")
        });
        let (tell, told) = channel();
        for name in [
            "notch-edge-hover",
            "dock-edge-hover",
            hud::Hud::Volume.hover_event(),
        ] {
            let tell = tell.clone();
            app.listen_any(name, move |event| {
                let _ = tell.send(format!("{name} {}", event.payload()));
            });
        }
        let told = || told.try_iter().collect::<Vec<String>>();
        let monitors = crate::monitors::refresh_monitor_cache(&app);
        let monitor = crate::monitors::primary_monitor_info(&monitors).expect("monitor");
        for (role, hwnd) in [WindowRole::Notch, WindowRole::Dock, WindowRole::Overlay]
            .into_iter()
            .zip(windows)
        {
            crate::monitors::set_binding(role.base_label(), role, &monitor.id);
            update_window_state(role.base_label(), |state| state.hwnd = hwnd.0 as isize);
        }
        let (right, bottom) = (monitor.width as i32 - 1, monitor.height as i32 - 1);
        let at = |x, y| POINT { x, y };
        let middle = at(right / 2, bottom / 2);

        let notch = |cursor, now| update_main_interaction(&app, cursor, now);
        let dock = |cursor, now| update_dock_interaction(&app, cursor, now);
        type Look<'a> = &'a dyn Fn(POINT, i64) -> bool;
        let edges: [(&str, POINT, Look); 2] = [
            ("notch-edge-hover", at(right / 2, 0), &notch),
            ("dock-edge-hover", at(right / 2, bottom), &dock),
        ];
        for (event, edge, look) in edges {
            // Far from the edge there is nothing to wait for.
            assert!(!look(middle, 1_000));
            assert_eq!(told(), [format!("{event} false")]);
            // Passing through starts to count, and does not open anything.
            assert!(look(edge, 2_000));
            assert!(look(edge, 2_199));
            assert!(!look(middle, 2_250));
            assert_eq!(told(), [""; 0]);
            // Staying opens it; from then on a pointer at rest changes nothing.
            assert!(look(edge, 3_000));
            assert!(!look(edge, 3_200));
            assert!(!look(edge, 3_300));
            assert_eq!(told(), [format!("{event} true")]);
            // Leaving closes it, but not at once.
            assert!(look(middle, 3_400));
            assert!(look(middle, 3_799));
            assert_eq!(told(), [""; 0]);
            assert!(!look(middle, 3_800));
            assert_eq!(told(), [format!("{event} false")]);
        }

        // The HUDs use the clock: they open at once and close half a second later.
        let volume = hud::Hud::Volume.hover_event();
        assert!(!process_mouse_position(&app, middle));
        assert_eq!(told(), [format!("{volume} false")]);
        assert!(!huds_need_frame());
        assert!(!process_mouse_position(&app, at(0, bottom / 2)));
        assert_eq!(told(), [format!("{volume} true")]);
        assert!(huds_need_frame());
        assert!(process_mouse_position(&app, middle));
        assert_eq!(told(), [""; 0]);
        std::thread::sleep(Duration::from_millis(510));
        assert!(!process_mouse_position(&app, middle));
        assert_eq!(told(), [format!("{volume} false")]);

        // Under a fullscreen app the notch lets go of the pointer.
        assert!(notch(at(right / 2, 0), 5_000));
        assert!(!notch(at(right / 2, 0), 5_300));
        set_monitor_fullscreen(&monitor.id, true);
        assert!(!notch(at(right / 2, 0), 5_400));
        assert_eq!(told(), ["notch-edge-hover true", "notch-edge-hover false"]);
        for hwnd in windows {
            let style = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32;
            assert_ne!(style & WS_EX_TRANSPARENT.0, 0);
            unsafe { DestroyWindow(hwnd) }.expect("destroy");
        }
    }

    #[test]
    #[ignore = "changes the volume of the real speakers, by less than anyone can hear"]
    fn a_volume_change_is_noticed_at_once() {
        use crate::types::SystemCommand;
        use windows::Win32::Media::Audio::Endpoints::{
            IAudioEndpointVolume, IAudioEndpointVolumeCallback,
        };
        use windows::Win32::Media::Audio::{
            eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
        };
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
        };
        let (changes, noticed) = std::sync::mpsc::channel();
        let watch: IAudioEndpointVolumeCallback = super::VolumeWatch(changes).into();
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .expect("COM");
            let devices: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).expect("devices");
            let device = devices
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .expect("no speakers");
            let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).expect("volume");
            volume.RegisterControlChangeNotify(&watch).expect("watch");
            let before = volume.GetMasterVolumeLevelScalar().expect("level");
            let step = if before > 0.5 { -0.0005 } else { 0.0005 };
            for level in [before + step, before] {
                let started = std::time::Instant::now();
                volume
                    .SetMasterVolumeLevelScalar(level, std::ptr::null())
                    .expect("write");
                let notice = noticed.recv_timeout(std::time::Duration::from_secs(1));
                println!(
                    "{notice_ok} after {:?}",
                    started.elapsed(),
                    notice_ok = notice.is_ok()
                );
                assert!(matches!(notice, Ok(SystemCommand::VolumeChanged)));
            }
            volume
                .UnregisterControlChangeNotify(&watch)
                .expect("unwatch");
        }
    }

    #[test]
    fn a_dock_rests_only_while_nobody_can_see_or_use_it() {
        use super::dock_rests;
        let idle = crate::state::WindowUiState::default();
        assert!(!dock_rests(&idle, false, false));
        assert!(dock_rests(&idle, true, false));
        assert!(dock_rests(&idle, false, true));
        let mut used = idle;
        used.last_edge_hover = 1;
        assert!(!dock_rests(&used, false, true));
        assert!(dock_rests(&used, true, true));
        used.shell_interaction = true;
        assert!(!dock_rests(&used, true, true));
        let mut menu = idle;
        menu.menu_open = true;
        assert!(!dock_rests(&menu, false, true));
    }

    #[test]
    #[ignore = "needs a display that says its size"]
    fn reads_what_wmi_says_of_a_display() {
        let _com = crate::com::ComGuard::mta();
        let query = "SELECT MaxHorizontalImageSize FROM WmiMonitorBasicDisplayParams";
        let width = unsafe {
            let wmi = super::connect_wmi().unwrap();
            super::first_wmi_byte(&wmi, query, windows::core::w!("MaxHorizontalImageSize"))
        };
        assert!(width.is_some(), "WMI gave nothing");
    }

    #[test]
    fn being_away_ends_when_no_reason_is_left() {
        use super::{note_away, AWAY_DISPLAY_OFF, AWAY_LOCKED};
        let reasons = std::sync::atomic::AtomicU8::new(0);
        // Windows says the display is on when Bloom starts.
        assert_eq!(note_away(&reasons, AWAY_DISPLAY_OFF, false), None);
        assert_eq!(note_away(&reasons, AWAY_LOCKED, true), Some(true));
        assert_eq!(note_away(&reasons, AWAY_DISPLAY_OFF, true), None);
        assert_eq!(note_away(&reasons, AWAY_DISPLAY_OFF, false), None);
        assert_eq!(note_away(&reasons, AWAY_LOCKED, false), Some(false));
    }

    #[test]
    fn an_accent_is_told_once() {
        let last = std::sync::Mutex::new(String::new());
        assert!(super::is_new_accent(&last, "#0078d4"));
        assert!(!super::is_new_accent(&last, "#0078d4"));
        assert!(super::is_new_accent(&last, "#ff0000"));
    }

    #[test]
    fn a_setting_change_says_what_it_is_about() {
        use windows::Win32::Foundation::LPARAM;
        let name = windows::core::w!("ImmersiveColorSet");
        unsafe {
            let about = super::setting_change_name(LPARAM(name.0 as isize));
            assert_eq!(about, "ImmersiveColorSet");
            assert_eq!(super::setting_change_name(LPARAM(0)), "");
        }
    }

    #[test]
    fn the_visibility_worker_waits_for_news_or_for_a_capture() {
        use super::{visibility_wait, VISIBILITY_IDLE};
        let ms = std::time::Duration::from_millis;
        assert_eq!(visibility_wait(1_000, None, 0), VISIBILITY_IDLE);
        assert_eq!(visibility_wait(1_000, Some(1_300), 0), ms(300));
        assert_eq!(visibility_wait(1_000, Some(1_300), 1_100), ms(100));
        assert_eq!(visibility_wait(1_000, None, 9_000), VISIBILITY_IDLE);
        assert_eq!(visibility_wait(1_000, Some(200), 0), ms(0));
    }

    use super::{
        is_helper_name, is_launchable_entry, is_start_menu_process_path, is_web_app_shortcut,
        notch_mode_reserves_work_area, pack_cursor, trim_thumbnail_cache, unpack_cursor,
        win_number_index,
    };

    #[test]
    fn only_the_middle_of_an_ultrawide_calls_the_island() {
        let monitor = |x, width, height, scale_factor| super::MonitorInfo {
            id: String::new(),
            display_number: 1,
            x,
            y: 0,
            width,
            height,
            work_x: x,
            work_y: 0,
            work_width: width,
            work_height: height,
            scale_factor,
            is_primary: true,
        };
        let near = |x, monitor: &_| super::is_near_island(x, None, monitor);
        let wide = monitor(0, 5120, 1440, 1.0);
        assert!(near(2560, &wide) && near(2280, &wide) && near(2840, &wide));
        assert!(!near(2279, &wide) && !near(0, &wide) && !near(5119, &wide));
        // To the left of the main one, and at 150%.
        let left = monitor(-3440, 3440, 1440, 1.5);
        assert!(near(-1720 + 420, &left) && !near(-1720 + 421, &left));
        // The whole edge of a common display, wide or tall.
        assert!(near(0, &monitor(0, 1920, 1080, 1.0)));
        assert!(near(0, &monitor(0, 1080, 1920, 1.0)));
        // Moved to the left, it's called only from there.
        let common = monitor(0, 1920, 1080, 1.0);
        let moved = |x| super::is_near_island(x, Some(140), &common);
        assert!(moved(0) && moved(420) && !moved(421) && !moved(1919));
    }

    #[test]
    fn the_middle_of_the_island_comes_from_its_page() {
        let mut state = crate::state::WindowUiState::default();
        assert_eq!(super::island_middle(&state, 1.0), None);
        state.notch_rect = Some(crate::types::IntRect {
            x: 100,
            y: 8,
            width: 200,
            height: 36,
        });
        let (position, size) = (
            tauri::PhysicalPosition::new(-1920, 0),
            tauri::PhysicalSize::new(1920, 420),
        );
        state.main_window_rect = Some((position, size));
        assert_eq!(super::island_middle(&state, 1.5), Some(-1920 + 300));
    }

    #[test]
    fn lists_website_shortcuts_beside_the_apps_as_web_apps() {
        let programs =
            std::path::Path::new(r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs");
        assert!(is_web_app_shortcut(
            &programs.join("Google Messages.url"),
            0
        ));
        assert!(is_web_app_shortcut(&programs.join("Site.URL"), 0));
        // A link in an app's own folder is its documentation.
        assert!(!is_web_app_shortcut(
            &programs.join("Node.js").join("Node.js website.url"),
            1
        ));
        assert!(!is_web_app_shortcut(&programs.join("Discord.lnk"), 0));
    }

    #[test]
    fn lists_steam_games_from_their_own_folder() {
        let steam = std::env::temp_dir().join(format!("bloom-steam-{}", std::process::id()));
        std::fs::create_dir_all(&steam).unwrap();
        let shortcut = |name: &str, address: &str| {
            let path = steam.join(name);
            let contents = format!("[InternetShortcut]\r\nIconIndex=0\r\nURL={address}\r\n");
            std::fs::write(&path, contents).unwrap();
            is_web_app_shortcut(&path, 1)
        };
        assert!(shortcut("Portal 2.url", "steam://rungameid/620"));
        assert!(!shortcut("Support.url", "https://help.steampowered.com/"));
        assert!(!shortcut("Store.url", "steam://store/620"));
        assert!(!shortcut("Portal 2.txt", "steam://rungameid/620"));
        std::fs::remove_dir_all(&steam).unwrap();
    }

    #[test]
    fn companions_are_told_by_what_they_open_in_any_language() {
        use super::is_helper;
        fn opens(name: &str, target: &str, args: &str) -> bool {
            is_helper(name, Some((target, args)))
        }
        assert!(opens(
            "Desinstalar GIMP",
            r"C:\GIMP 2\uninst\unins000.exe",
            ""
        ));
        assert!(opens(
            "Entfernen",
            r"C:\Windows\System32\msiexec.exe",
            "/x {0A1B}"
        ));
        assert!(opens(
            "Quitar",
            r"C:\Windows\System32\MsiExec.exe",
            "/X{0A1B}"
        ));
        assert!(opens(
            "Ayuda",
            r"C:\Windows\hh.exe",
            r#""C:\App\ayuda.chm""#
        ));
        for file in [
            "Guía.CHM",
            "Licencia.txt",
            "Novedades.html",
            "a.rtf",
            "b.pdf",
            "c.url",
        ] {
            let path = format!(r"C:\Program Files\App\{file}");
            assert!(opens("Algo", &path, ""), "{file}");
        }
        // By name when there is no other way, or when it says it all.
        assert!(is_helper("App Setup", None) && is_helper("App Installer", None));
        assert!(opens("Uninstall App", r"C:\App\remove.exe", ""));
        // Programs of their own.
        let installer = r"C:\Program Files (x86)\Microsoft Visual Studio\Installer\setup.exe";
        assert!(!opens("Visual Studio Installer", installer, ""));
        assert!(is_launchable_entry("Visual Studio Installer", installer));
        assert!(!is_launchable_entry("Licencia", r"{6D80}\App\license.txt"));
        assert!(!opens("Bloc de notas", r"C:\Windows\notepad.exe", ""));
        assert!(!opens(
            "Orca",
            r"C:\Windows\System32\msiexec.exe",
            "/i {0A1B}"
        ));
        assert!(!opens("Unison", r"C:\Unison\unison.exe", ""));
    }

    #[test]
    fn recognizes_start_menu_hosts_without_relying_on_localized_titles() {
        assert!(is_start_menu_process_path(
            r"C:\Windows\SystemApps\MicrosoftWindows.Client.CBS_cw5n1h2txyewy\SearchHost.exe"
        ));
        assert!(is_start_menu_process_path(
            r"C:\Windows\SystemApps\Microsoft.Windows.StartMenuExperienceHost_cw5n1h2txyewy\StartMenuExperienceHost.exe"
        ));
        assert!(!is_start_menu_process_path(r"C:\Windows\explorer.exe"));
    }

    #[test]
    fn cursor_snapshot_preserves_negative_virtual_desktop_coordinates() {
        for (x, y) in [(0, 0), (-1920, 540), (3840, -1080), (i32::MIN, i32::MAX)] {
            let point = windows::Win32::Foundation::POINT { x, y };
            assert_eq!(unpack_cursor(pack_cursor(point)), point);
        }
    }

    #[test]
    fn thumbnail_cache_evicts_oldest_live_windows() {
        let mut cache = (0..20)
            .map(|key| (key, (String::new(), key as i64)))
            .collect();
        trim_thumbnail_cache(&mut cache, 19, |_| true);
        assert_eq!(cache.len(), 15);
        assert!(cache.contains_key(&19));
        assert!((0..5).all(|key| !cache.contains_key(&key)));
    }

    #[test]
    fn win_t_and_win_b_go_to_the_dock_and_the_island() {
        use super::{win_combo, WinCombo};
        assert_eq!(win_combo(u16::from(b'T')), Some(WinCombo::Dock));
        assert_eq!(win_combo(u16::from(b'B')), Some(WinCombo::Notch));
        assert_eq!(win_combo(u16::from(b'1')), Some(WinCombo::Slot(0)));
        // Win+D, Win+E, Win+0 and the rest are Windows'.
        for key in [b'D', b'E', b'0', b'A', b'V'] {
            assert_eq!(win_combo(u16::from(key)), None);
        }
    }

    #[test]
    fn a_program_calls_once_until_it_is_looked_at() {
        use super::{note_shell_event, HSHELL_FLASH};
        let mut calling = Default::default();
        let mut note = |code, hwnd| note_shell_event(&mut calling, code, hwnd);
        assert_eq!(note(HSHELL_FLASH, 7), Some(true));
        // It goes on blinking.
        assert_eq!(note(HSHELL_FLASH, 7), None);
        // Its title changed, another window came to the front.
        assert_eq!(note(6, 7), None);
        assert_eq!(note(4, 8), None);
        assert_eq!(note(0x8004, 7), Some(false));
        assert_eq!(note(4, 7), None);
        // Closed while it called.
        assert_eq!(note(HSHELL_FLASH, 9), Some(true));
        assert_eq!(note(2, 9), Some(false));
    }

    #[test]
    fn win_number_maps_top_row_digits_only() {
        assert_eq!(win_number_index(0x31), Some(0));
        assert_eq!(win_number_index(0x35), Some(4));
        assert_eq!(win_number_index(0x39), Some(8));
        // 0, letters and numpad digits are not dock slots
        assert_eq!(win_number_index(0x30), None);
        assert_eq!(win_number_index(0x41), None);
        assert_eq!(win_number_index(0x61), None);
    }

    #[test]
    fn only_fixed_notch_mode_reserves_the_work_area() {
        assert!(notch_mode_reserves_work_area(Some("fixed")));
        assert!(!notch_mode_reserves_work_area(Some("smart")));
        assert!(!notch_mode_reserves_work_area(Some("peek")));
        // Legacy alias for smart
        assert!(!notch_mode_reserves_work_area(Some("auto-hide")));
        // Unset defaults to fixed, matching SETTINGS.md
        assert!(notch_mode_reserves_work_area(None));
    }

    #[test]
    fn focus_mode_never_keeps_the_dock_fixed() {
        use super::effective_dock_mode;
        assert_eq!(effective_dock_mode("fixed", Some("true")), "peek");
        assert_eq!(effective_dock_mode("smart", Some("true")), "peek");
        assert_eq!(effective_dock_mode("fixed", Some("false")), "fixed");
        assert_eq!(effective_dock_mode("fixed", None), "fixed");
        assert_eq!(effective_dock_mode("smart", None), "smart");
    }

    #[test]
    fn focus_mode_disables_the_dock_bottom_edge() {
        use super::dock_edge_reveals;
        assert!(!dock_edge_reveals(Some("true")));
        assert!(dock_edge_reveals(Some("false")));
        assert!(dock_edge_reveals(None));
    }

    #[test]
    fn a_pointer_pushed_past_a_screen_edge_lands_on_that_edge() {
        use super::{clamp_into, in_monitor_edge_band, ScreenEdge};
        use windows::Win32::Foundation::{POINT, RECT};
        let area = RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        // What the mouse hook reports while a hand pushes against the left edge.
        let pushed = clamp_into(POINT { x: -17, y: 540 }, area);
        assert_eq!((pushed.x, pushed.y), (0, 540));
        assert!(in_monitor_edge_band(
            pushed.x,
            pushed.y,
            (0, 0, 1920, 1080),
            ScreenEdge::Left,
            8
        ));
        let corner = clamp_into(POINT { x: 1950, y: 1100 }, area);
        assert_eq!((corner.x, corner.y), (1919, 1079));
        let inside = clamp_into(POINT { x: 300, y: 200 }, area);
        assert_eq!((inside.x, inside.y), (300, 200));
    }

    #[test]
    fn a_monitor_left_of_the_primary_is_not_its_edge() {
        use super::{in_monitor_edge_band, ScreenEdge};
        let primary = (0, 0, 1920, 1080);
        // Anywhere on the secondary monitor at (-1920, 0).
        assert!(!in_monitor_edge_band(
            -500,
            540,
            primary,
            ScreenEdge::Left,
            8
        ));
        assert!(!in_monitor_edge_band(-1, 540, primary, ScreenEdge::Left, 8));
        assert!(!in_monitor_edge_band(-500, 0, primary, ScreenEdge::Top, 8));
        assert!(!in_monitor_edge_band(
            -500,
            1079,
            primary,
            ScreenEdge::Bottom,
            8
        ));
        // The primary's own bands still work.
        assert!(in_monitor_edge_band(0, 540, primary, ScreenEdge::Left, 8));
        assert!(in_monitor_edge_band(8, 540, primary, ScreenEdge::Left, 8));
        assert!(!in_monitor_edge_band(9, 540, primary, ScreenEdge::Left, 8));
        assert!(in_monitor_edge_band(
            1919,
            540,
            primary,
            ScreenEdge::Right,
            8
        ));
        assert!(in_monitor_edge_band(960, 0, primary, ScreenEdge::Top, 8));
        assert!(in_monitor_edge_band(
            960,
            1079,
            primary,
            ScreenEdge::Bottom,
            8
        ));
    }

    #[test]
    fn a_monitor_right_of_or_above_the_primary_is_not_its_edge() {
        use super::{in_monitor_edge_band, ScreenEdge};
        let primary = (0, 0, 1920, 1080);
        assert!(!in_monitor_edge_band(
            1920,
            540,
            primary,
            ScreenEdge::Right,
            8
        ));
        assert!(!in_monitor_edge_band(
            2500,
            540,
            primary,
            ScreenEdge::Right,
            8
        ));
        assert!(!in_monitor_edge_band(
            960,
            -300,
            primary,
            ScreenEdge::Top,
            8
        ));
    }

    #[test]
    fn only_the_snipping_layer_counts_as_a_capture() {
        use super::is_capture_layer;
        use windows::Win32::UI::WindowsAndMessaging::{WS_CAPTION, WS_EX_TOPMOST};
        // Borderless or topmost capture layer.
        assert!(is_capture_layer(false, 0, WS_EX_TOPMOST.0));
        assert!(is_capture_layer(false, 0, 0));
        // The editor left open after a snip: a normal captioned window.
        assert!(!is_capture_layer(false, WS_CAPTION.0, 0));
        // Cloaked windows are not on screen.
        assert!(!is_capture_layer(true, 0, WS_EX_TOPMOST.0));
    }

    #[test]
    fn helper_shortcuts_are_not_launchable() {
        assert!(is_helper_name("Uninstall Brave"));
        assert!(is_helper_name("7-Zip Help"));
        assert!(is_helper_name("Readme"));
        assert!(is_helper_name("Get Help"));
        // Whole-word matching: legit names containing helper words survive.
        assert!(!is_helper_name("Helper"));
        assert!(!is_helper_name("Photo Remover"));
        assert!(!is_helper_name("7-Zip File Manager"));
        assert!(!is_helper_name("Brave"));
        assert!(!is_launchable_entry("Docs", "https://example.com"));
        assert!(is_launchable_entry(
            "Brave",
            "C:\\Program Files\\Brave\\brave.exe"
        ));
    }
}
