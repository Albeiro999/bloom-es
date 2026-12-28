use std::path::Path;
use std::sync::mpsc::{channel, sync_channel, Sender, SyncSender};
use std::sync::{
    atomic::{AtomicBool, AtomicI32, AtomicI64, AtomicIsize, AtomicU32, AtomicU8, Ordering},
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
    WS_EX_APPWINDOW, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
};
use wmi::{COMLibrary, WMIConnection};

static KEYBOARD_HOOK_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
/// Physical Win key state, tracked so Win+1-9 can be claimed while the Win key
/// itself keeps flowing to the shell (a lone Win tap must still open Start).
static WIN_KEY_DOWN: AtomicBool = AtomicBool::new(false);
/// Digit (1-9) of the currently held Win+Number combo, 0 when none. Key
/// auto-repeat re-fires the keydown; only the first press may toggle an app.
static WIN_NUMBER_HELD: AtomicU8 = AtomicU8::new(0);
/// Virtual key Microsoft documents as "unassigned", used as the mask key.
/// See `send_start_menu_mask`.
const MASK_VK: u16 = 0xE8;

/// Raw handle of the installed keyboard hook, 0 while none is installed.
static KEYBOARD_HOOK: AtomicIsize = AtomicIsize::new(0);

/// Win+1-9 is the only feature that needs a global keyboard hook: Explorer
/// already registers those hotkeys, so `RegisterHotKey` can't claim them.
/// Volume and brightness keys are left to Windows, and Bloom's overlays follow
/// the resulting changes instead. The hook only exists while Win+1-9 is in use
/// (the dock replaces the taskbar and the setting is on); the rest of the time
/// Bloom doesn't see the keyboard at all.
fn sync_keyboard_hook(app_handle: &AppHandle) {
    let _ = KEYBOARD_HOOK_APP_HANDLE.get_or_init(|| app_handle.clone());
    let wanted = NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) && dock_win_number_enabled();
    if wanted != (KEYBOARD_HOOK.load(Ordering::Relaxed) != 0) {
        // A low-level hook runs on the thread that installed it, which
        // needs a message loop, so install and remove it on the main thread.
        let _ = app_handle.run_on_main_thread(move || set_keyboard_hook(wanted));
    }
}

fn set_keyboard_hook(enabled: bool) {
    use windows::Win32::UI::WindowsAndMessaging::{UnhookWindowsHookEx, HHOOK, WH_KEYBOARD_LL};
    let current = KEYBOARD_HOOK.load(Ordering::Relaxed);
    unsafe {
        if enabled && current == 0 {
            if let Ok(hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook_proc), None, 0) {
                KEYBOARD_HOOK.store(hook.0 as isize, Ordering::Relaxed);
            }
        } else if !enabled && current != 0 {
            let _ = UnhookWindowsHookEx(HHOOK(current as *mut _));
            KEYBOARD_HOOK.store(0, Ordering::Relaxed);
            WIN_KEY_DOWN.store(false, Ordering::Relaxed);
            WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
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

/// The dock's Win+Number replacement can be turned off in Settings > Dock.
fn dock_win_number_enabled() -> bool {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get() else {
        return true;
    };
    crate::utils::get_setting_str(app, "bloom-dock-win-number-enabled")
        .map(|v| v != "false")
        .unwrap_or(true)
}

/// Whether one of Bloom's HUD overlays is enabled (`bloom-volume-overlay-enabled`,
/// `bloom-brightness-overlay-enabled`). With an overlay off, the matching keys
/// and the native flyout are left to Windows instead of being taken over.
fn overlay_enabled(app: &AppHandle, key: &str) -> bool {
    crate::utils::get_setting_str(app, key)
        .map(|v| v != "false")
        .unwrap_or(true)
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
    // Never block the input pipeline on WebView IPC.
    tauri::async_runtime::spawn(async move {
        let _ = app.emit_to("dock", "dock-win-number", index);
    });
}

unsafe extern "system" fn keyboard_hook_proc(
    code: i32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_LWIN, VK_RWIN};
    use windows::Win32::UI::WindowsAndMessaging::{
        KBDLLHOOKSTRUCT, LLKHF_INJECTED, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
    };
    if code >= 0 {
        let kb = *(lparam.0 as *const KBDLLHOOKSTRUCT);
        let vk_code = VIRTUAL_KEY(kb.vkCode as u16);
        let is_down = wparam.0 == WM_KEYDOWN as usize || wparam.0 == WM_SYSKEYDOWN as usize;
        let is_up = wparam.0 == WM_KEYUP as usize || wparam.0 == WM_SYSKEYUP as usize;

        // Only physical presses drive the Win+Number replacement; injected
        // events (our own Start taps and mask key) must not re-enter it.
        if (kb.flags.0 & LLKHF_INJECTED.0) == 0 {
            if vk_code == VK_LWIN || vk_code == VK_RWIN {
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
                if let Some(index) = win_number_index(vk_code.0) {
                    let slot = index + 1;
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
                            && dock_win_number_enabled()
                        {
                            if WIN_NUMBER_HELD.swap(slot, Ordering::Relaxed) != slot {
                                send_start_menu_mask();
                                emit_dock_win_number(index);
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

static WINDOW_CHANGE_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
static LAST_WINDOW_CHANGE_MS: AtomicI64 = AtomicI64::new(0);

pub fn setup_window_change_hook(app_handle: AppHandle) {
    unsafe {
        let _ = WINDOW_CHANGE_APP_HANDLE.set(app_handle);

        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_CREATE, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
            WINEVENT_OUTOFCONTEXT,
        };

        // Hook create and destroy events for top-level windows
        let _create_hook = SetWinEventHook(
            EVENT_OBJECT_CREATE,
            EVENT_OBJECT_CREATE,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _destroy_hook = SetWinEventHook(
            EVENT_OBJECT_DESTROY,
            EVENT_OBJECT_DESTROY,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        // Hook show/hide events (fires when windows become visible/invisible)
        let _show_hook = SetWinEventHook(
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_SHOW,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _hide_hook = SetWinEventHook(
            EVENT_OBJECT_HIDE,
            EVENT_OBJECT_HIDE,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );

        // Store hooks to prevent them from being dropped
        Box::leak(Box::new(_create_hook));
    }
}

unsafe extern "system" fn window_change_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _event_thread: u32,
    _ms_event_time: u32,
) {
    if hwnd.0.is_null() {
        return;
    }

    // WinEvent reports child controls under a valid parent HWND too. Their
    // create/show/hide activity is not an app-window change and can otherwise
    // queue hundreds of dock rescans during slider interaction.
    if id_object != 0 || id_child != 0 {
        return;
    }

    // A top-level window appeared/disappeared (or focus moved): capture UI
    // state may have changed. Cheap flag; the worker thread does the scan.
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
        };
        if event == EVENT_OBJECT_SHOW || event == EVENT_OBJECT_HIDE || event == EVENT_OBJECT_DESTROY
        {
            CAPTURE_RECHECK.store(true, Ordering::Relaxed);
        }
    }

    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameA, GetWindowLongW, GetWindowThreadProcessId, IsWindow, GWL_EXSTYLE,
        WS_EX_TOOLWINDOW,
    };

    if !IsWindow(Some(hwnd)).as_bool() {
        // A destroyed window is no longer queryable, but the dock still needs
        // to remove its app. Other notifications with an invalid HWND are stale.
        if event != windows::Win32::UI::WindowsAndMessaging::EVENT_OBJECT_DESTROY {
            return;
        }
    } else {
        // Windows recreates its native volume/brightness flyout during slider
        // changes. It is not a taskbar app.
        let mut class_name = [0u8; 256];
        let len = GetClassNameA(hwnd, &mut class_name);
        if &class_name[..len as usize] == b"NativeHWNDHost"
            || &class_name[..len as usize] == b"#32768"
        {
            return;
        }

        // Skip tool windows (docks, trays, etc.) and our own process.
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
            return;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() {
            return;
        }
    }

    // Debounce bursts: closing a window (especially a UWP app) emits several
    // show/hide/destroy events within milliseconds. Every event stores its
    // timestamp and schedules an emit; only the newest one actually fires, so
    // the final state of a burst is always reported. Dropping the trailing
    // events would leave closed apps visible in the dock.
    let now = crate::utils::get_now_ms();
    LAST_WINDOW_CHANGE_MS.store(now, Ordering::Relaxed);

    if let Some(app_handle) = WINDOW_CHANGE_APP_HANDLE.get().cloned() {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(tokio::time::Duration::from_millis(200)).await;
            if LAST_WINDOW_CHANGE_MS.load(Ordering::Relaxed) == now {
                let _ = app_handle.emit("windows-changed", ());
            }
        });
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
    if hwnd.0.is_null() {
        return;
    }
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
    let mut pid = 0u32;
    windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == my_pid {
        return;
    }

    let hwnd_raw = hwnd.0 as isize;
    if let Some(map) = crate::state::FOCUS_TIMESTAMPS.get() {
        if let Ok(mut guard) = map.lock() {
            guard.insert(hwnd_raw, crate::utils::get_now_ms());
        }
    }

    // Keep the thumbnail cache warm for the focused window so that hovering a
    // later-minimized window uses the cached image instead of restoring it.
    // With dock previews off nothing reads the cache, so skip the capture.
    // Trade-off: right after previews are turned back on, a window minimized
    // while they were off has no cached image, and its first hover captures it
    // live through capture_window_thumbnail.
    if !crate::utils::dock_previews_enabled() {
        return;
    }
    std::thread::spawn(move || {
        use windows::Win32::UI::WindowsAndMessaging::{GetWindowTextW, IsIconic, IsWindow};

        std::thread::sleep(std::time::Duration::from_millis(200));
        let hwnd = HWND(hwnd_raw as *mut _);
        unsafe {
            if !IsWindow(Some(hwnd)).as_bool() || IsIconic(hwnd).as_bool() {
                return;
            }
        }

        // Skip fullscreen windows (games, video players): capturing them can hitch.
        if crate::utils::is_window_fullscreen(hwnd) {
            return;
        }

        let mut text = [0u16; 2];
        unsafe {
            if GetWindowTextW(hwnd, &mut text) == 0 {
                return;
            }
        }

        // Refresh at most once per window every two seconds
        if let Some(cache) = crate::state::THUMBNAIL_CACHE.get() {
            if let Ok(guard) = cache.lock() {
                if let Some((_, ts)) = guard.get(&hwnd_raw) {
                    if crate::utils::get_now_ms() - ts < 2000 {
                        return;
                    }
                }
            }
        }

        if THUMB_CAPTURE_IN_FLIGHT.swap(true, Ordering::Relaxed) {
            return;
        }
        let _guard = ThumbnailCaptureGuard;

        if let Some(img) = crate::utils::capture_hwnd_to_base64(hwnd, 320, 200) {
            cache_thumbnail(hwnd_raw, img);
        }
    });
}

static THUMB_CAPTURE_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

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

pub fn cache_thumbnail(hwnd: isize, image: String) {
    let Some(cache) = crate::state::THUMBNAIL_CACHE.get() else {
        return;
    };
    let Ok(mut guard) = cache.lock() else {
        return;
    };
    guard.insert(hwnd, (image, crate::utils::get_now_ms()));
    if guard.len() <= MAX_CACHED_THUMBNAILS {
        return;
    }

    use windows::Win32::UI::WindowsAndMessaging::IsWindow;
    trim_thumbnail_cache(&mut guard, hwnd, |key| unsafe {
        IsWindow(Some(HWND(key as *mut _))).as_bool()
    });
}

struct ThumbnailCaptureGuard;

impl Drop for ThumbnailCaptureGuard {
    fn drop(&mut self) {
        THUMB_CAPTURE_IN_FLIGHT.store(false, Ordering::Relaxed);
    }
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
    if hwnd.0.is_null() {
        return;
    }

    // Only the restore event is useful here. On MINIMIZESTART the window is
    // mid-animation and PrintWindow can capture a black frame, which would
    // overwrite a good cached thumbnail; the focus hook keeps the cache warm
    // before a window is minimized.
    if event != windows::Win32::UI::WindowsAndMessaging::EVENT_SYSTEM_MINIMIZEEND {
        return;
    }
    // Only dock previews read the thumbnail cache.
    if !crate::utils::dock_previews_enabled() {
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

    let mut text = [0u16; 512];
    let len = windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(hwnd, &mut text);
    if len == 0 {
        return;
    }

    let hwnd_raw = hwnd.0 as isize;

    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(150));

        // Skip if another capture refreshed this window very recently
        if let Some(cache) = crate::state::THUMBNAIL_CACHE.get() {
            if let Ok(guard) = cache.lock() {
                if let Some((_, ts)) = guard.get(&hwnd_raw) {
                    if crate::utils::get_now_ms() - ts < 300 {
                        return;
                    }
                }
            }
        }

        let hwnd = HWND(hwnd_raw as *mut _);
        if let Some(img) = crate::utils::capture_hwnd_to_base64(hwnd, 320, 200) {
            cache_thumbnail(hwnd_raw, img);
        }
    });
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
    if id_object == 0 && NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
        let mut class_name = [0u8; 256];
        let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(hwnd, &mut class_name);
        let class_str = std::str::from_utf8(&class_name[..len as usize]).unwrap_or("");

        if class_str == "Shell_TrayWnd" || class_str == "Shell_SecondaryTrayWnd" {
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
        && NOTCH_IS_VISIBLE.load(Ordering::Relaxed)
        && !CURRENT_FOREGROUND_FULLSCREEN.load(Ordering::Relaxed)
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
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_APARTMENTTHREADED,
        };
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);

            const NUM_BANDS: usize = 5;
            let mut max_band_energies = [0.01f32; NUM_BANDS];
            let mut prev_values = [0.1f32; NUM_BANDS];

            loop {
                // With nobody looking there is no stream open and no timer running.
                wait_until_wanted(wanted, None);
                let watched: Result<(), String> = (|| {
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

                    let current_id_str = if let Ok(id) = device.GetId() {
                        let id_str = windows::core::PCWSTR::from_raw(id.0)
                            .to_string()
                            .unwrap_or_default();
                        CoTaskMemFree(Some(id.0 as *const _));
                        id_str
                    } else {
                        String::new()
                    };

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

                    const FFT_SIZE: usize = 512;
                    let mut fft_buffer = vec![0.0f32; FFT_SIZE];
                    let mut fft_input: Vec<rustfft::num_complex::Complex<f32>> =
                        vec![rustfft::num_complex::Complex::new(0.0, 0.0); FFT_SIZE];
                    let mut buffer_pos = 0;

                    let mut planner = rustfft::FftPlanner::<f32>::new();
                    let fft = planner.plan_fft_forward(FFT_SIZE);

                    let mut last_device_check = std::time::Instant::now();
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
                            buffer_pos = 0;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(32));

                        if last_device_check.elapsed().as_secs() >= 2 {
                            last_device_check = std::time::Instant::now();
                            if let Ok(new_device) =
                                enumerator.GetDefaultAudioEndpoint(eRender, eConsole)
                            {
                                if let Ok(new_id) = new_device.GetId() {
                                    let new_str = windows::core::PCWSTR::from_raw(new_id.0)
                                        .to_string()
                                        .unwrap_or_default();
                                    CoTaskMemFree(Some(new_id.0 as *const _));
                                    if current_id_str != new_str {
                                        return Err("Default device changed".into());
                                    }
                                }
                            }
                        }

                        let mut device_invalidated = false;
                        // Several FFT frames can complete per wake-up; only the
                        // newest is sent, once per frame (~30/s), to the notch,
                        // the only window that draws the bars.
                        let mut latest_bands: Option<[f32; NUM_BANDS]> = None;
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
                                    if buffer_pos < FFT_SIZE {
                                        let window = 0.5
                                            * (1.0
                                                - (2.0 * std::f32::consts::PI * buffer_pos as f32
                                                    / FFT_SIZE as f32)
                                                    .cos());
                                        fft_buffer[buffer_pos] = normalized * window;
                                        buffer_pos += 1;
                                    }
                                    if buffer_pos >= FFT_SIZE {
                                        // Run FFT on the windowed buffer
                                        for (i, &sample) in fft_buffer.iter().enumerate() {
                                            fft_input[i] =
                                                rustfft::num_complex::Complex::new(sample, 0.0);
                                        }
                                        fft.process(&mut fft_input);

                                        let band_ranges =
                                            [(1, 2), (2, 6), (6, 18), (18, 60), (60, 200)];
                                        let mut output = [0.0f32; NUM_BANDS];
                                        for (band_idx, &(bin_start, bin_end)) in
                                            band_ranges.iter().enumerate()
                                        {
                                            let mut total_mag = 0.0f32;
                                            let mut count = 0u32;
                                            for bin in fft_input
                                                .iter()
                                                .take(bin_end.min(FFT_SIZE / 2))
                                                .skip(bin_start)
                                            {
                                                total_mag += bin.norm();
                                                count += 1;
                                            }
                                            let avg_mag = total_mag / count.max(1) as f32;
                                            let mut scaled_mag = avg_mag;
                                            let weighting = [1.2, 1.2, 1.5, 2.8, 5.0];
                                            scaled_mag *= weighting[band_idx];
                                            if scaled_mag > max_band_energies[band_idx] {
                                                max_band_energies[band_idx] = scaled_mag;
                                            } else {
                                                max_band_energies[band_idx] *= 0.99;
                                            }
                                            let target = (scaled_mag
                                                / max_band_energies[band_idx].max(0.12))
                                            .min(1.0)
                                            .powf(0.75);
                                            let is_rising = target > prev_values[band_idx];
                                            let smooth_factor = if is_rising { 0.10 } else { 0.20 };
                                            output[band_idx] = prev_values[band_idx]
                                                * smooth_factor
                                                + target * (1.0 - smooth_factor);
                                            output[band_idx] = output[band_idx].clamp(0.18, 1.0);
                                            prev_values[band_idx] = output[band_idx];
                                        }
                                        latest_bands = Some(output);
                                        buffer_pos = 0;
                                    }
                                }
                                let _ = capture_client.ReleaseBuffer(num_frames);
                            }
                        }

                        if let Some(bands) = latest_bands {
                            let _ = app_handle.emit_to(
                                "main",
                                "audio-visualization",
                                AudioVisualizationData {
                                    frequencies: bands.to_vec(),
                                },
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

pub fn setup_system_worker(app_handle: AppHandle) -> Sender<SystemCommand> {
    let (tx, rx) = channel::<SystemCommand>();
    let handle_system = app_handle.clone();
    let volume_changes = tx.clone();
    std::thread::spawn(move || {
        use base64::{engine::general_purpose, Engine as _};
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus,
        };
        use windows::Storage::Streams::DataReader;
        use windows::Win32::Media::Audio::Endpoints::{
            IAudioEndpointVolume, IAudioEndpointVolumeCallback,
        };
        use windows::Win32::Media::Audio::{eConsole, eRender, IMMDevice, IMMDeviceEnumerator};
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
        };
        /// How often the media sessions and the default device are looked at.
        const POLL: Duration = Duration::from_secs(2);

        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let enumerator = CoCreateInstance::<_, IMMDeviceEnumerator>(
                &windows::Win32::Media::Audio::MMDeviceEnumerator,
                None,
                CLSCTX_ALL,
            )
            .ok();
            let mut device = enumerator
                .as_ref()
                .and_then(|e| e.GetDefaultAudioEndpoint(eRender, eConsole).ok());
            let volume_watch: IAudioEndpointVolumeCallback = VolumeWatch(volume_changes).into();
            let open_volume = |device: &IMMDevice| -> Option<IAudioEndpointVolume> {
                let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
                let _ = volume.RegisterControlChangeNotify(&volume_watch);
                Some(volume)
            };
            let mut audio_endpoint_volume = device.as_ref().and_then(open_volume);

            let mut current_device_id = String::new();
            if let Some(ref d) = device {
                if let Ok(id) = d.GetId() {
                    current_device_id = windows::core::PCWSTR::from_raw(id.0)
                        .to_string()
                        .unwrap_or_default();
                    CoTaskMemFree(Some(id.0 as *const _));
                }
            }

            let mut manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .and_then(|op| op.join())
                .ok();
            let mut last_poll = std::time::Instant::now();
            let mut next_command = None;
            #[allow(clippy::type_complexity)]
            let mut last_emitted_info: Option<(
                String,
                String,
                bool,
                bool,
                Option<String>,
                i64,
                i64,
            )> = None;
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
                let poll = last_poll.elapsed() >= POLL;
                // Check for device change
                if poll {
                    if let Some(ref enum_ref) = enumerator {
                        if let Ok(new_device) = enum_ref.GetDefaultAudioEndpoint(eRender, eConsole)
                        {
                            if let Ok(id) = new_device.GetId() {
                                let new_id = windows::core::PCWSTR::from_raw(id.0)
                                    .to_string()
                                    .unwrap_or_default();
                                CoTaskMemFree(Some(id.0 as *const _));
                                if new_id != current_device_id || audio_endpoint_volume.is_none() {
                                    current_device_id = new_id;
                                    if let Some(old) = audio_endpoint_volume.take() {
                                        let _ = old.UnregisterControlChangeNotify(&volume_watch);
                                    }
                                    device = Some(new_device);
                                    audio_endpoint_volume = device.as_ref().and_then(open_volume);
                                    // Reset last_volume to force an update event
                                    last_volume = -1.0;
                                }
                            }
                        }
                    }
                }

                if manager.is_none() {
                    manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                        .and_then(|op| op.join())
                        .ok();
                }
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
                        (SystemCommand::MediaPlayPause, _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let _ = session.TryTogglePlayPauseAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaNext, _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let _ = session.TrySkipNextAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaPrevious, _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let _ = session.TrySkipPreviousAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaSeek(position_ms), _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let ticks = position_ms.saturating_mul(10_000);
                                    let _ = session.TryChangePlaybackPositionAsync(ticks);
                                }
                            }
                        }
                        (SystemCommand::ToggleVisibility(visible), _) => {
                            let _ = handle_system.emit("visibility-change", visible);
                            if let Some(w) = handle_system.get_webview_window("bottom-corners") {
                                if visible {
                                    let _ = w.show();
                                } else {
                                    let _ = w.hide();
                                }
                            }
                        }
                    }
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
                            let _ = handle_system.emit(
                                "volume-change",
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
                    let mut best_info: Option<MediaInfo> = None;
                    if let Some(ref mgr) = manager {
                        if let Ok(sessions) = mgr.GetSessions() {
                            for i in 0..sessions.Size().unwrap_or(0) {
                                if let Ok(session) = sessions.GetAt(i) {
                                    let is_playing = session
										.GetPlaybackInfo()
										.ok()
										.and_then(|p| p.PlaybackStatus().ok())
										== Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
                                    if let Ok(props) = session
                                        .TryGetMediaPropertiesAsync()
                                        .and_then(|op| op.join())
                                    {
                                        let title = props.Title().unwrap_or_default().to_string();
                                        if !title.is_empty() {
                                            let artist =
                                                props.Artist().unwrap_or_default().to_string();
                                            let mut artwork = None;
                                            let mut got_art_from_cache = false;
                                            if let Some((
                                                ref last_title,
                                                ref last_artist,
                                                _,
                                                _,
                                                ref last_art,
                                                _,
                                                _,
                                            )) = last_emitted_info
                                            {
                                                if last_title == &title && last_artist == &artist {
                                                    artwork = last_art
                                                        .as_ref()
                                                        .map(|art| vec![art.clone()]);
                                                    got_art_from_cache = true;
                                                }
                                            }

                                            if !got_art_from_cache {
                                                artwork = (|| -> Option<Vec<String>> {
                                                    let stream = props
                                                        .Thumbnail()
                                                        .ok()?
                                                        .OpenReadAsync()
                                                        .ok()?
                                                        .join()
                                                        .ok()?;
                                                    let content_type = stream
                                                        .ContentType()
                                                        .ok()?
                                                        .to_string()
                                                        .split(',')
                                                        .next()
                                                        .unwrap_or("image/jpeg")
                                                        .trim()
                                                        .to_string();
                                                    let reader =
                                                        DataReader::CreateDataReader(&stream)
                                                            .ok()?;
                                                    let mut all_bytes = Vec::new();
                                                    let chunk_size = 65536u32;
                                                    loop {
                                                        let loaded = reader
                                                            .LoadAsync(chunk_size)
                                                            .ok()?
                                                            .join()
                                                            .ok()?;
                                                        if loaded == 0 {
                                                            break;
                                                        }
                                                        let mut chunk = vec![0u8; loaded as usize];
                                                        reader.ReadBytes(&mut chunk).ok()?;
                                                        all_bytes.extend_from_slice(&chunk);
                                                    }
                                                    if all_bytes.is_empty() {
                                                        return None;
                                                    }
                                                    Some(vec![format!(
                                                        "data:{};base64,{}",
                                                        content_type,
                                                        general_purpose::STANDARD.encode(all_bytes)
                                                    )])
                                                })(
                                                );
                                            }

                                            // Extract timeline properties for progress bar
                                            let (position_ms, duration_ms, seek_enabled) = {
                                                let defaults = (0i64, 0i64, false);
                                                match session.GetTimelineProperties() {
                                                    Ok(timeline) => {
                                                        let start = timeline
                                                            .StartTime()
                                                            .map(|t| t.Duration / 10_000)
                                                            .unwrap_or(0);
                                                        let end = timeline
                                                            .EndTime()
                                                            .map(|t| t.Duration / 10_000)
                                                            .unwrap_or(0);
                                                        let pos = timeline
                                                            .Position()
                                                            .map(|t| t.Duration / 10_000)
                                                            .unwrap_or(0);
                                                        let dur = (end - start).max(0);
                                                        // If duration is 0 but position > 0, some players don't report start/end
                                                        // but still track position — use position as fallback duration indicator
                                                        let effective_dur =
                                                            if dur > 0 { dur } else { 0 };
                                                        // Check if seeking is supported
                                                        let seek = session
                                                            .GetPlaybackInfo()
                                                            .ok()
                                                            .and_then(|pi| pi.Controls().ok())
                                                            .map(|c| {
                                                                c.IsPlaybackPositionEnabled()
                                                                    .unwrap_or(false)
                                                            })
                                                            .unwrap_or(false);
                                                        (pos, effective_dur, seek)
                                                    }
                                                    Err(_) => defaults,
                                                }
                                            };

                                            let now_ms = std::time::SystemTime::now()
                                                .duration_since(std::time::UNIX_EPOCH)
                                                .map(|d| d.as_millis() as u64)
                                                .unwrap_or(0);
                                            let info = MediaInfo {
                                                title,
                                                artist,
                                                is_playing,
                                                has_media: true,
                                                artwork,
                                                position_ms,
                                                duration_ms,
                                                seek_enabled,
                                                position_updated_at: now_ms,
                                            };
                                            if is_playing {
                                                best_info = Some(info);
                                                break;
                                            } else if best_info.is_none() {
                                                best_info = Some(info);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    let current = best_info.unwrap_or(MediaInfo {
                        title: "".into(),
                        artist: "".into(),
                        is_playing: false,
                        has_media: false,
                        artwork: None,
                        position_ms: 0,
                        duration_ms: 0,
                        seek_enabled: false,
                        position_updated_at: 0,
                    });
                    let art_str = current.artwork.as_ref().and_then(|a| a.first()).cloned();
                    if last_emitted_info.as_ref().is_none_or(|(t, a, p, h, art, pos, _dur)| {
                        t != &current.title || a != &current.artist || p != &current.is_playing || h != &current.has_media || art != &art_str ||
                        // For position: emit if >1s difference (avoid spamming on every poll)
                        (*pos - current.position_ms).abs() > 1000
                    }) {
                        let _ = handle_system.emit("media-update", current.clone());
                        ANY_MEDIA_PLAYING.store(current.is_playing, Ordering::Relaxed);
                        last_emitted_info = Some((current.title, current.artist, current.is_playing, current.has_media, art_str, current.position_ms, current.duration_ms));
                    }
                    if ANY_MEDIA_PLAYING.load(Ordering::Relaxed) {
                        wake_visualizer();
                    }
                }
                // Sleeps until there is something to do.
                next_command = rx
                    .recv_timeout(POLL.saturating_sub(last_poll.elapsed()))
                    .ok();
                if matches!(next_command, Some(SystemCommand::VolumeChanged)) {
                    // A slider or a key held down changes it many times in a row.
                    std::thread::sleep(std::time::Duration::from_millis(30));
                }
            }
        }
    });

    let handle_brightness = app_handle.clone();
    std::thread::spawn(move || {
        let wmi_con = COMLibrary::new()
            .and_then(|com_lib| WMIConnection::with_namespace_path("root\\WMI", com_lib))
            .ok();
        let initial_brightness = wmi_con
            .as_ref()
            .and_then(|wmi_con| wmi_con.query::<WmiMonitorBrightness>().ok())
            .and_then(|res| res.first().map(|b| b.current_brightness as u32))
            // A desktop has no WMI brightness: ask the monitor itself, so the
            // slider starts at the real value instead of a made-up 50.
            .or_else(read_physical_monitors_brightness)
            .unwrap_or(50);
        BRIGHTNESS_READ
            .call_once(|| CURRENT_BRIGHTNESS.store(initial_brightness, Ordering::Relaxed));
        let Some(wmi_con) = wmi_con else { return };
        // Brightness keys are handled by Windows or the firmware, so follow the
        // resulting changes as they happen; the overlay then appears at once.
        // Changes Bloom made itself (its slider) are skipped like the poll did.
        if let Ok(events) = wmi_con.raw_notification::<WmiMonitorBrightnessEvent>(
            "SELECT * FROM WmiMonitorBrightnessEvent",
        ) {
            for event in events {
                let Ok(event) = event else { break };
                let brightness = event.brightness as u32;
                if get_now_ms() - LAST_BRIGHTNESS_CHANGE.load(Ordering::Relaxed) < 2000
                    || brightness == CURRENT_BRIGHTNESS.load(Ordering::Relaxed)
                {
                    continue;
                }
                CURRENT_BRIGHTNESS.store(brightness, Ordering::Relaxed);
                let _ = handle_brightness
                    .emit("brightness-change", BrightnessChangeEvent { brightness });
            }
        }
        // Fall back to polling when the subscription is unavailable or ends.
        loop {
            if get_now_ms() - LAST_BRIGHTNESS_CHANGE.load(Ordering::Relaxed) < 2000 {
                std::thread::sleep(std::time::Duration::from_millis(500));
                continue;
            }
            if let Ok(results) = wmi_con.query::<WmiMonitorBrightness>() {
                if let Some(b) = results.first() {
                    let brightness = b.current_brightness as u32;
                    if brightness != CURRENT_BRIGHTNESS.load(Ordering::Relaxed) {
                        CURRENT_BRIGHTNESS.store(brightness, Ordering::Relaxed);
                        let _ = handle_brightness
                            .emit("brightness-change", BrightnessChangeEvent { brightness });
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(1500));
        }
    });

    let tx_clone = tx.clone();
    let handle_visibility = app_handle.clone();
    std::thread::spawn(move || {
        use windows::Win32::Foundation::{POINT, RECT};
        use windows::Win32::Graphics::Gdi::ClientToScreen;
        use windows::Win32::UI::WindowsAndMessaging::{
            GetClientRect, GetForegroundWindow, GetWindowLongW, GetWindowRect, IsIconic, IsWindow,
            IsZoomed, GWL_STYLE, WS_CAPTION, WS_MAXIMIZE,
        };
        let mut last_visible = true;
        let mut last_dock_overlap: Option<bool> = None;
        let mut last_notch_overlap: Option<bool> = None;
        let mut last_dock_maximized: Option<bool> = None;
        let mut last_fg_maximized = false;
        let mut last_hwnd = HWND(std::ptr::null_mut());
        let mut last_emit = Instant::now();
        let mut is_known_shell = false;
        let my_process_id = std::process::id();
        let mut last_monitor_update = Instant::now() - Duration::from_secs(5);
        let mut cached_scale = 1.0f64;
        // Re-check the native flyout every ~1.5s: picks up setting changes and
        // a host window recreated by an Explorer restart. And the keyboard hook
        // every ~0.5s.
        let mut osd_sync_ticks = 0u32;

        loop {
            if SHUTTING_DOWN.load(Ordering::Relaxed) {
                std::thread::sleep(std::time::Duration::from_millis(150));
                continue;
            }
            unsafe {
                let now = Instant::now();
                if now.duration_since(last_monitor_update) > Duration::from_millis(1000) {
                    if let Some(m) = handle_visibility.primary_monitor().ok().flatten() {
                        cached_scale = m.scale_factor();
                        last_monitor_update = now;
                    }
                }
                use windows::Win32::Graphics::Gdi::{
                    GetMonitorInfoA, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
                };
                let mut hwnd = GetForegroundWindow();

                // Bloom's HUD and menus can briefly become the foreground
                // window while the user drags a control or right-clicks the
                // dock. Walking the Z-order from that window may select a
                // different app on every tick, making the smart dock flash.
                // Keep evaluating the last real foreground window until an
                // external app actually takes focus. Native popup menus use
                // the #32768 class and need the same treatment.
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
                // We skip Bloom windows, invisible windows, minimized windows, and 'cloaked' system ghosts.
                // On systems with many top-level shell/helper windows, the app can be
                // far down the Z-order. Keep a generous bound, but never treat the
                // unchecked window at the bound as a valid foreground window.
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
                // Overlap uses the expanded content width. Hit-testing still
                // uses DOCK_RECT, which includes the live pill and previews.
                let overlap_span =
                    DOCK_OVERLAP_RECT.lock().ok().and_then(|r| *r).map(|r| {
                        dock_span_px(r, crate::state::webview_scale("dock", cached_scale))
                    });

                let mut should_overlap = false;
                let mut should_notch_overlap = false;
                let mut should_maximized = false;
                let mut current_is_fs = false;

                // Cheap check every tick: the foreground hwnd doesn't change when
                // the user clicks maximize, so without this the adaptive dock
                // would wait for the 3s fallback recompute to react.
                let fg_is_maximized = !hwnd.is_invalid() && IsZoomed(hwnd).as_bool();

                if !hwnd.is_invalid()
                    && (hwnd != last_hwnd
                        || fg_is_maximized != last_fg_maximized
                        || last_emit.elapsed() >= Duration::from_secs(3))
                {
                    last_hwnd = hwnd;
                    last_fg_maximized = fg_is_maximized;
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

                if !hwnd.is_invalid() {
                    if is_known_shell {
                        should_overlap = false;
                        current_is_fs = false;
                    } else {
                        // Current hwnd is now guaranteed to be visible, non-iconic and non-cloaked
                        use windows::Win32::UI::WindowsAndMessaging::{
                            GWL_EXSTYLE, WS_EX_TOOLWINDOW,
                        };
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
                            let has_rect =
                                dwm_res.is_ok() || GetWindowRect(hwnd, &mut rect).is_ok();

                            if has_rect {
                                let h_monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                                let mut mi = MONITORINFO {
                                    cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                                    ..Default::default()
                                };

                                if GetMonitorInfoA(h_monitor, &mut mi).as_bool() {
                                    let screen_rect = mi.rcMonitor;
                                    let is_primary = is_primary_monitor(mi.dwFlags);
                                    let is_maximized =
                                        IsZoomed(hwnd).as_bool() || (style & WS_MAXIMIZE.0) != 0;
                                    let is_maximized_standard =
                                        is_maximized && (style & WS_CAPTION.0) != 0;

                                    let mut is_client_fullscreen = false;
                                    let mut client_rect = RECT::default();
                                    if GetClientRect(hwnd, &mut client_rect).is_ok() {
                                        let mut top_left = POINT {
                                            x: client_rect.left,
                                            y: client_rect.top,
                                        };
                                        let mut bottom_right = POINT {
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

                                    // Truly fullscreen means client covers screen, OR window matches screen but is not just a standard maximized window
                                    current_is_fs = is_primary
                                        && (is_client_fullscreen || is_matches_screen)
                                        && !is_maximized_standard;

                                    if is_primary && (current_is_fs || is_maximized) {
                                        should_overlap = true;
                                        should_notch_overlap = true;
                                        // Standard maximized windows leave the dock's
                                        // reserved strip empty on both sides, so the dock
                                        // can stretch to a full taskbar. True fullscreen
                                        // windows cover the screen and should not.
                                        should_maximized = is_maximized && !current_is_fs;
                                    } else if is_primary {
                                        should_overlap = false;
                                        if let Some(span) = overlap_span {
                                            should_overlap = window_reaches_dock(
                                                span,
                                                (rect.left, rect.right, rect.bottom),
                                                screen_rect.bottom - (56.0 * cached_scale) as i32,
                                            );
                                        }

                                        if let Ok(notch_rect_lock) = NOTCH_RECT.lock() {
                                            if let Some(nr) = *notch_rect_lock {
                                                let scale = crate::state::webview_scale(
                                                    "main",
                                                    cached_scale,
                                                );
                                                let n_left = (nr.x as f64 * scale) as i32;
                                                let n_right =
                                                    n_left + (nr.width as f64 * scale) as i32;
                                                let res_h = (36.0 * scale) as i32;
                                                let trigger_y = screen_rect.top + res_h;

                                                if rect.left < n_right - 4
                                                    && rect.right > n_left + 4
                                                    && rect.top < trigger_y - 4
                                                {
                                                    should_notch_overlap = true;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            should_overlap = false;
                            current_is_fs = false;
                        }
                    }
                } else {
                    last_hwnd = hwnd;
                    should_overlap = false;
                    current_is_fs = false;
                    is_known_shell = false;
                }

                // Only report dock overlap when the dock window is actually visible.
                // On autostart, the overlap thread starts before init_dock shows the window,
                // and without this guard it emits dock-overlap:true which hides the dock
                // right after init_dock emits dock-overlap:false.
                let dock_visible =
                    bloom_window(&DOCK_HWND).is_some_and(|dock| IsWindowVisible(dock).as_bool());
                let effective_dock_overlap = should_overlap && dock_visible;

                // Update overlap state
                CURRENT_DOCK_OVERLAP.store(
                    if effective_dock_overlap { 1 } else { 0 },
                    Ordering::Relaxed,
                );
                CURRENT_NOTCH_OVERLAP
                    .store(if should_notch_overlap { 1 } else { 0 }, Ordering::Relaxed);
                if CURRENT_FOREGROUND_FULLSCREEN.swap(current_is_fs, Ordering::Relaxed)
                    != current_is_fs
                {
                    wake_cursor_worker();
                    wake_visualizer();
                }

                if Some(effective_dock_overlap) != last_dock_overlap
                    || last_emit.elapsed() >= Duration::from_secs(3)
                {
                    let _ = handle_visibility.emit("dock-overlap", effective_dock_overlap);
                    last_dock_overlap = Some(effective_dock_overlap);
                    last_emit = Instant::now();
                }

                if Some(should_notch_overlap) != last_notch_overlap
                    || last_emit.elapsed() >= Duration::from_secs(3)
                {
                    let _ = handle_visibility.emit("notch-overlap", should_notch_overlap);
                    last_notch_overlap = Some(should_notch_overlap);
                }

                // Adaptive dock signal: a standard maximized foreground window.
                // Unlike dock-overlap this is not guarded by dock visibility, so
                // init_dock can emit the current value when the dock is enabled.
                CURRENT_FOREGROUND_MAXIMIZED.store(should_maximized, Ordering::Relaxed);
                if Some(should_maximized) != last_dock_maximized
                    || last_emit.elapsed() >= Duration::from_secs(3)
                {
                    let _ = handle_visibility.emit("dock-maximized", should_maximized);
                    last_dock_maximized = Some(should_maximized);
                }

                // Update full-screen visibility (hides TopBar/Corners)
                if current_is_fs && last_visible {
                    let _ = tx_clone.send(SystemCommand::ToggleVisibility(false));
                    last_visible = false;
                } else if !current_is_fs && !last_visible {
                    let _ = tx_clone.send(SystemCommand::ToggleVisibility(true));
                    last_visible = true;
                }

                osd_sync_ticks += 1;
                if osd_sync_ticks.is_multiple_of(3) {
                    sync_keyboard_hook(&handle_visibility);
                }
                if osd_sync_ticks >= 10 {
                    osd_sync_ticks = 0;
                    sync_native_osd(&handle_visibility);
                }

                // Enforce native taskbar hiding (periodic check)
                if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
                    && (refresh_taskbar_owner() || any_native_taskbar_visible())
                {
                    set_taskbar_visibility(false, false);
                }
            }

            // Capture UI state is event-driven: WinEvent callbacks set the
            // recheck flag on top-level window show/hide/destroy and foreground
            // changes, so the scan below only runs when something changed
            // (throttled to coalesce bursts of window events).
            let scan_now = now_ms();
            if CAPTURE_RECHECK.load(Ordering::Relaxed)
                && scan_now - CAPTURE_LAST_SCAN_MS.load(Ordering::Relaxed) >= 400
            {
                CAPTURE_RECHECK.store(false, Ordering::Relaxed);
                CAPTURE_LAST_SCAN_MS.store(scan_now, Ordering::Relaxed);
                let active = is_capture_ui_present();
                if active != CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) {
                    CAPTURE_UI_ACTIVE.store(active, Ordering::Relaxed);
                    apply_capture_ui_state(&handle_visibility, active);
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(150));
        }
    });

    tx
}

fn dock_span_px(dock: IntRect, scale: f64) -> (i32, i32) {
    let left = (dock.x as f64 * scale) as i32;
    (left, left + (dock.width as f64 * scale) as i32)
}

fn window_reaches_dock(span: (i32, i32), window: (i32, i32, i32), trigger_y: i32) -> bool {
    window.0 < span.1 - 4 && window.1 > span.0 + 4 && window.2 > trigger_y + 4
}

#[repr(C)]
#[derive(Clone, Copy)]
struct PhysicalMonitor {
    handle: usize,
    description: [u16; 128],
}

#[link(name = "dxva2")]
extern "system" {
    fn GetNumberOfPhysicalMonitorsFromHMONITOR(
        hMonitor: windows::Win32::Graphics::Gdi::HMONITOR,
        pdwNumberOfPhysicalMonitors: *mut u32,
    ) -> windows::core::BOOL;
    fn GetPhysicalMonitorsFromHMONITOR(
        hMonitor: windows::Win32::Graphics::Gdi::HMONITOR,
        dwPhysicalMonitorArraySize: u32,
        pPhysicalMonitorArray: *mut PhysicalMonitor,
    ) -> windows::core::BOOL;
    fn DestroyPhysicalMonitors(
        dwPhysicalMonitorArraySize: u32,
        pPhysicalMonitorArray: *mut PhysicalMonitor,
    ) -> windows::core::BOOL;
    fn SetMonitorBrightness(hMonitor: usize, dwNewBrightness: u32) -> windows::core::BOOL;
    fn GetVCPFeatureAndVCPFeatureReply(
        hMonitor: usize,
        bVCPCode: u8,
        pvct: *mut u32,
        pdwCurrentValue: *mut u32,
        pdwMaximumValue: *mut u32,
    ) -> windows::core::BOOL;
}

/// A monitor drops a DDC/CI command that arrives too soon after the previous one.
const DDC_COMMAND_GAP: std::time::Duration = std::time::Duration::from_millis(50);
const DDC_ATTEMPTS: u32 = 3;

/// What to do after reading back the brightness that was just written.
#[derive(Debug, PartialEq)]
enum DdcStep {
    Done,
    Rewrite,
    ReadAgain,
}

fn ddc_next_step(read_back: Option<u32>, target: u32) -> DdcStep {
    match read_back {
        Some(current) if current == target => DdcStep::Done,
        Some(_) => DdcStep::Rewrite,
        None => DdcStep::ReadAgain,
    }
}

fn display_monitors() -> Vec<windows::Win32::Graphics::Gdi::HMONITOR> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};

    unsafe extern "system" fn collect(
        hmonitor: HMONITOR,
        _: HDC,
        _: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        (*(lparam.0 as *mut Vec<HMONITOR>)).push(hmonitor);
        true.into()
    }

    let mut monitors: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(collect),
            LPARAM(&mut monitors as *mut Vec<HMONITOR> as isize),
        );
    }
    monitors
}

/// Runs `f` on every physical monitor behind `hmonitor`.
unsafe fn with_physical_monitors(
    hmonitor: windows::Win32::Graphics::Gdi::HMONITOR,
    mut f: impl FnMut(usize),
) {
    let mut count = 0u32;
    if !GetNumberOfPhysicalMonitorsFromHMONITOR(hmonitor, &mut count).as_bool() || count == 0 {
        return;
    }
    let mut monitors = vec![std::mem::zeroed::<PhysicalMonitor>(); count as usize];
    if GetPhysicalMonitorsFromHMONITOR(hmonitor, count, monitors.as_mut_ptr()).as_bool() {
        // A handle of 0 is valid: Windows numbers them from zero.
        for mon in &monitors {
            f(mon.handle);
        }
        let _ = DestroyPhysicalMonitors(count, monitors.as_mut_ptr());
    }
}

/// Brightness (VCP 0x10) as the monitor reports it over DDC/CI.
unsafe fn read_ddc_brightness(handle: usize) -> Option<u32> {
    let mut current = 0u32;
    let mut maximum = 0u32;
    GetVCPFeatureAndVCPFeatureReply(
        handle,
        0x10,
        std::ptr::null_mut(),
        &mut current,
        &mut maximum,
    )
    .as_bool()
    .then_some(current)
}

/// Brightness of the first external monitor that answers over DDC/CI.
pub fn read_physical_monitors_brightness() -> Option<u32> {
    let mut found = None;
    for hmonitor in display_monitors() {
        unsafe {
            with_physical_monitors(hmonitor, |handle| {
                for _ in 0..DDC_ATTEMPTS {
                    if found.is_some() {
                        break;
                    }
                    found = read_ddc_brightness(handle);
                    std::thread::sleep(DDC_COMMAND_GAP);
                }
            });
        }
        if found.is_some() {
            break;
        }
    }
    found.map(|v| v.min(100))
}

/// Writes the brightness and reads it back, because a DDC/CI write reports
/// success even when the monitor dropped it. `silent` remembers the monitors
/// that never answer, so they do not slow down every later change.
fn set_physical_monitors_brightness(
    brightness: u32,
    silent: &mut std::collections::HashSet<isize>,
) {
    for hmonitor in display_monitors() {
        let key = hmonitor.0 as isize;
        let mut answered = false;
        unsafe {
            with_physical_monitors(hmonitor, |handle| {
                let _ = SetMonitorBrightness(handle, brightness);
                if silent.contains(&key) {
                    return;
                }
                std::thread::sleep(DDC_COMMAND_GAP);
                for _ in 0..DDC_ATTEMPTS {
                    let read_back = read_ddc_brightness(handle);
                    answered |= read_back.is_some();
                    match ddc_next_step(read_back, brightness) {
                        DdcStep::Done => break,
                        DdcStep::Rewrite => {
                            std::thread::sleep(DDC_COMMAND_GAP);
                            let _ = SetMonitorBrightness(handle, brightness);
                        }
                        DdcStep::ReadAgain => {}
                    }
                    std::thread::sleep(DDC_COMMAND_GAP);
                }
            });
        }
        if answered {
            silent.remove(&key);
        } else {
            silent.insert(key);
        }
    }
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
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_ALL,
            COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
        };
        use windows::Win32::System::Variant::{VariantClear, VARENUM, VARIANT};
        use windows::Win32::System::Wmi::{
            IWbemClassObject, IWbemLocator, WbemLocator, WBEM_GENERIC_FLAG_TYPE,
        };

        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

        let locator: IWbemLocator = match CoCreateInstance(&WbemLocator, None, CLSCTX_ALL) {
            Ok(l) => l,
            Err(_) => {
                CoUninitialize();
                return;
            }
        };
        let ns = windows::core::BSTR::from("root\\WMI");
        let empty_bstr = windows::core::BSTR::new();
        let services = match locator.ConnectServer(
            &ns,
            &empty_bstr,
            &empty_bstr,
            &empty_bstr,
            0,
            &empty_bstr,
            None,
        ) {
            Ok(s) => s,
            Err(_) => {
                CoUninitialize();
                return;
            }
        };

        // Without impersonation on the proxy, WMI rejects the query with
        // WBEM_E_ACCESS_DENIED whenever process-wide COM security was not
        // initialized for it, so every write was silently dropped.
        // 10 = RPC_C_AUTHN_WINNT, 0 = RPC_C_AUTHZ_NONE (Win32_System_Rpc is not enabled).
        let _ = CoSetProxyBlanket(
            &services,
            10,
            0,
            windows::core::PCWSTR::null(),
            RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE,
            None,
            EOAC_NONE,
        );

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

        let mut silent_monitors = std::collections::HashSet::new();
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
            set_physical_monitors_brightness(brightness, &mut silent_monitors);
        }
        CoUninitialize();
    });
}

static MOUSE_HOOK_UPDATES: OnceLock<SyncSender<()>> = OnceLock::new();
static MOUSE_HOOK_CURSOR: AtomicI64 = AtomicI64::new(0);
static MOUSE_HOOK_LAST_EVENT_MS: AtomicI64 = AtomicI64::new(0);
static MH_LAST_MAIN_IGNORE: AtomicI32 = AtomicI32::new(-1);
static MH_LAST_DOCK_IGNORE: AtomicI32 = AtomicI32::new(-1);
static MH_LAST_OV_IGNORE: AtomicI32 = AtomicI32::new(-1);
static MH_LAST_EDGE_HOVER: AtomicI32 = AtomicI32::new(-1);
static MH_LAST_TOP_EDGE_HOVER: AtomicI32 = AtomicI32::new(-1);
// Volume and brightness HUD edge hover, wherever each HUD sits (see `hud`).
// Only the cursor worker writes these and emits their events.
static MH_VOLUME_EDGE_HOVER: AtomicI32 = AtomicI32::new(-1);
static MH_BRIGHTNESS_EDGE_HOVER: AtomicI32 = AtomicI32::new(-1);
static MH_DOCK_EXPIRY_MS: AtomicI64 = AtomicI64::new(0);
static MH_TOPBAR_EXPIRY_MS: AtomicI64 = AtomicI64::new(0);
static MH_VOLUME_EXPIRY_MS: AtomicI64 = AtomicI64::new(0);
static MH_BRIGHTNESS_EXPIRY_MS: AtomicI64 = AtomicI64::new(0);
/// The HUD config the cursor worker last applied (bits of `hud::HudConfig`);
/// out of range until the first frame. Only the cursor worker writes it.
static MH_APPLIED_HUD_CONFIG: AtomicU8 = AtomicU8::new(u8::MAX);
static CAPTURE_UI_ACTIVE: AtomicBool = AtomicBool::new(false);
static CAPTURE_RECHECK: AtomicBool = AtomicBool::new(true);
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

fn is_primary_monitor(flags: u32) -> bool {
    const PRIMARY_MONITOR_FLAG: u32 = 1;
    flags & PRIMARY_MONITOR_FLAG != 0
}

/// Hover-intent ("pressure") gate for the top edge. Contact with the top band
/// only starts a dwell clock; the edge is armed — and only then peeks the notch
/// or claims cursor input — after the cursor has rested in the band for the
/// configured delay. A pass-through to a maximized window's tab/title-bar
/// controls never arms it. The delay is user-tunable via
/// `bloom-notch-edge-delay` (ms); `0` restores the old instant behavior.
const TOP_EDGE_BAND_PX: f64 = 8.0;
const TOP_EDGE_DWELL_MS: i64 = 200;
static MH_TOP_EDGE_ENTER_MS: AtomicI64 = AtomicI64::new(0);
static MH_TOP_EDGE_ARMED: AtomicBool = AtomicBool::new(false);

/// Hover-intent ("pressure") gate for the bottom edge, the dock-side mirror of
/// the top-edge gate. Contact with the bottom band only starts a dwell clock;
/// the edge is armed — and only then reveals the dock or claims cursor input —
/// after the cursor has rested in the band for the configured delay. A
/// pass-through along the bottom strip never arms it. The delay is user-tunable
/// via `bloom-dock-edge-delay` (ms); `0` restores the old instant behavior.
const BOTTOM_EDGE_BAND_PX: f64 = 8.0;
const BOTTOM_EDGE_DWELL_MS: i64 = 200;
static MH_DOCK_EDGE_ENTER_MS: AtomicI64 = AtomicI64::new(0);
static MH_DOCK_EDGE_ARMED: AtomicBool = AtomicBool::new(false);

/// The mouse hook only fires on movement. With the pointer at rest, the cursor
/// worker looks again at this pace while something is about to change by itself:
/// a dwell to complete or a hover to end.
const EDGE_POLL: Duration = Duration::from_millis(40);
/// Its pace the rest of the time. Windows does not call the hook over an
/// elevated window, so this is also what notices the pointer moving there; the
/// worker then keeps up with it for as long as it moves.
const IDLE_POLL: Duration = Duration::from_millis(200);

/// Placement of the volume and brightness HUDs and which of them an edge
/// hover opens. Pure logic, so the mouse hook can read one consistent
/// snapshot and the rules can be unit tested.
mod hud {
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicU8, Ordering};

    const VOLUME_POSITION_KEY: &str = "bloom-volume-overlay-position";
    const BRIGHTNESS_POSITION_KEY: &str = "bloom-brightness-overlay-position";
    const VOLUME_OVERLAY_KEY: &str = "bloom-volume-overlay-enabled";
    const BRIGHTNESS_OVERLAY_KEY: &str = "bloom-brightness-overlay-enabled";
    const VOLUME_EDGE_KEY: &str = "bloom-volume-edge-enabled";
    const BRIGHTNESS_EDGE_KEY: &str = "bloom-brightness-edge-enabled";

    /// Width of the band at a screen edge that counts as hovering it, in
    /// physical pixels.
    pub(super) const EDGE_BAND_PX: i32 = 8;
    /// A HUD card's size in CSS px before scaling; matches `HUD_CARD_WIDTH`
    /// and `HUD_CARD_HEIGHT` in hudSide.ts.
    pub(super) const CARD_WIDTH: f64 = 42.0;
    pub(super) const CARD_HEIGHT: f64 = 196.0;
    /// Space between the two cards when they share an edge, in CSS px before
    /// scaling; matches `HUD_STACK_GAP` in hudSide.ts. At least two flares,
    /// so the flare below the top card and the one above the bottom card
    /// don't overlap.
    pub(super) const STACK_GAP: f64 = 32.0;
    /// How far an `EdgeSurface` flare reaches past its card along the edge
    /// (the 13 px in components/EdgeSurface.css), before scaling; matches
    /// `HUD_FLARE` in hudSide.ts.
    pub(super) const FLARE: f64 = 13.0;
    const _: () = assert!(STACK_GAP >= FLARE * 2.0);
    /// Height of the stacked pair, gap included, before scaling.
    pub(super) const STACK_HEIGHT: f64 = CARD_HEIGHT * 2.0 + STACK_GAP;
    /// Everything the stacked pair draws along the edge: both cards, the
    /// gap, and the outer flares above the top card and below the bottom
    /// one, before scaling. Matches `HUD_STACK_EXTENT` in hudSide.ts.
    pub(super) const STACK_EXTENT: f64 = STACK_HEIGHT + FLARE * 2.0;
    /// How far each stacked card sits from the monitor's vertical centre,
    /// before scaling.
    pub(super) const STACK_OFFSET: f64 = (CARD_HEIGHT + STACK_GAP) / 2.0;

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub(super) enum HudSide {
        Left,
        Right,
    }

    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub(super) enum Hud {
        Volume,
        Brightness,
    }

    impl Hud {
        /// The event the overlay listens to for this HUD's edge hover.
        pub(super) fn hover_event(self) -> &'static str {
            match self {
                Hud::Volume => "volume-edge-hover",
                Hud::Brightness => "brightness-edge-hover",
            }
        }
    }

    /// `"left"` or `"right"`; anything else, including a missing value, is
    /// the HUD's default side.
    pub(super) fn parse_side(value: Option<&str>, default: HudSide) -> HudSide {
        match value {
            Some("left") => HudSide::Left,
            Some("right") => HudSide::Right,
            _ => default,
        }
    }

    /// What the mouse hook needs to know about the HUDs, small enough to be
    /// published as one `AtomicU8`.
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub(super) struct HudConfig {
        pub volume_side: HudSide,
        pub brightness_side: HudSide,
        pub volume_overlay: bool,
        pub brightness_overlay: bool,
        pub volume_edge: bool,
        pub brightness_edge: bool,
    }

    const VOLUME_RIGHT_BIT: u8 = 1 << 0;
    const BRIGHTNESS_RIGHT_BIT: u8 = 1 << 1;
    const VOLUME_OVERLAY_BIT: u8 = 1 << 2;
    const BRIGHTNESS_OVERLAY_BIT: u8 = 1 << 3;
    const VOLUME_EDGE_BIT: u8 = 1 << 4;
    const BRIGHTNESS_EDGE_BIT: u8 = 1 << 5;

    impl HudConfig {
        /// Volume on the left, brightness on the right, everything enabled:
        /// Bloom's layout before the HUD positions were configurable.
        pub(super) const DEFAULT: HudConfig = HudConfig {
            volume_side: HudSide::Left,
            brightness_side: HudSide::Right,
            volume_overlay: true,
            brightness_overlay: true,
            volume_edge: true,
            brightness_edge: true,
        };

        /// Reads the HUD settings. A flag is on when missing and off when it
        /// is the string `"false"`, as `overlay_enabled` reads it; a JSON
        /// boolean (a hand edit) is taken at its value, as the frontend reads
        /// it. An invalid position falls back to the default side.
        pub(super) fn from_settings(settings: &HashMap<String, serde_json::Value>) -> HudConfig {
            let text = |key: &str| settings.get(key).and_then(serde_json::Value::as_str);
            let enabled = |key: &str| match settings.get(key) {
                Some(serde_json::Value::Bool(value)) => *value,
                Some(value) => value.as_str() != Some("false"),
                None => true,
            };
            HudConfig {
                volume_side: parse_side(text(VOLUME_POSITION_KEY), Self::DEFAULT.volume_side),
                brightness_side: parse_side(
                    text(BRIGHTNESS_POSITION_KEY),
                    Self::DEFAULT.brightness_side,
                ),
                volume_overlay: enabled(VOLUME_OVERLAY_KEY),
                brightness_overlay: enabled(BRIGHTNESS_OVERLAY_KEY),
                volume_edge: enabled(VOLUME_EDGE_KEY),
                brightness_edge: enabled(BRIGHTNESS_EDGE_KEY),
            }
        }

        pub(super) const fn to_bits(self) -> u8 {
            let mut bits = 0;
            if matches!(self.volume_side, HudSide::Right) {
                bits |= VOLUME_RIGHT_BIT;
            }
            if matches!(self.brightness_side, HudSide::Right) {
                bits |= BRIGHTNESS_RIGHT_BIT;
            }
            if self.volume_overlay {
                bits |= VOLUME_OVERLAY_BIT;
            }
            if self.brightness_overlay {
                bits |= BRIGHTNESS_OVERLAY_BIT;
            }
            if self.volume_edge {
                bits |= VOLUME_EDGE_BIT;
            }
            if self.brightness_edge {
                bits |= BRIGHTNESS_EDGE_BIT;
            }
            bits
        }

        /// The inverse of `to_bits`; unused high bits are ignored.
        pub(super) const fn from_bits(bits: u8) -> HudConfig {
            HudConfig {
                volume_side: if bits & VOLUME_RIGHT_BIT != 0 {
                    HudSide::Right
                } else {
                    HudSide::Left
                },
                brightness_side: if bits & BRIGHTNESS_RIGHT_BIT != 0 {
                    HudSide::Right
                } else {
                    HudSide::Left
                },
                volume_overlay: bits & VOLUME_OVERLAY_BIT != 0,
                brightness_overlay: bits & BRIGHTNESS_OVERLAY_BIT != 0,
                volume_edge: bits & VOLUME_EDGE_BIT != 0,
                brightness_edge: bits & BRIGHTNESS_EDGE_BIT != 0,
            }
        }

        pub(super) fn side(self, hud: Hud) -> HudSide {
            match hud {
                Hud::Volume => self.volume_side,
                Hud::Brightness => self.brightness_side,
            }
        }

        /// Whether `hud`'s own overlay is on. An off HUD draws no card.
        pub(super) fn overlay_on(self, hud: Hud) -> bool {
            match hud {
                Hud::Volume => self.volume_overlay,
                Hud::Brightness => self.brightness_overlay,
            }
        }

        /// A HUD can claim its edge only while both its overlay and its edge
        /// hover are on.
        pub(super) fn edge_trigger(self, hud: Hud) -> bool {
            match hud {
                Hud::Volume => self.volume_overlay && self.volume_edge,
                Hud::Brightness => self.brightness_overlay && self.brightness_edge,
            }
        }

        /// The HUD a hover at `edge` opens. When both HUDs sit on that edge
        /// and both can claim it, volume wins.
        pub(super) fn edge_owner(self, edge: HudSide) -> Option<Hud> {
            [Hud::Volume, Hud::Brightness]
                .into_iter()
                .find(|&hud| self.side(hud) == edge && self.edge_trigger(hud))
        }
    }

    /// The config the mouse hook reads, published by `publish_hud_config`.
    /// Starts as the default layout, which is also what missing settings mean.
    static CONFIG: AtomicU8 = AtomicU8::new(HudConfig::DEFAULT.to_bits());

    /// Stores `config` in `cell` with one atomic swap, so a reader sees the
    /// whole old or the whole new config, never a mix. Returns whether it
    /// changed. Relaxed is enough: the byte is the entire message.
    pub(super) fn store_config(cell: &AtomicU8, config: HudConfig) -> bool {
        let bits = config.to_bits();
        cell.swap(bits, Ordering::Relaxed) != bits
    }

    pub(super) fn load_config(cell: &AtomicU8) -> HudConfig {
        HudConfig::from_bits(cell.load(Ordering::Relaxed))
    }

    /// Publishes `config` for the mouse hook; returns whether it changed.
    pub(super) fn publish(config: HudConfig) -> bool {
        store_config(&CONFIG, config)
    }

    /// The last published config. Lock-free and allocation-free.
    pub(super) fn current() -> HudConfig {
        load_config(&CONFIG)
    }

    /// Physical monitor bounds `(x, y, width, height)` in virtual-desktop
    /// coordinates.
    pub(super) type MonitorRect = (i32, i32, i32, i32);

    /// Whether the cursor is in the `EDGE_BAND_PX` band at `side` of the
    /// monitor. It is the band `in_monitor_edge_band` uses for the top and
    /// bottom edges: it stops at the monitor's far edge, so a cursor on a
    /// neighbouring monitor doesn't count as being at the edge.
    pub(super) fn at_side_edge(cursor: (i32, i32), monitor: MonitorRect, side: HudSide) -> bool {
        let edge = match side {
            HudSide::Left => super::ScreenEdge::Left,
            HudSide::Right => super::ScreenEdge::Right,
        };
        super::in_monitor_edge_band(cursor.0, cursor.1, monitor, edge, EDGE_BAND_PX)
    }

    /// The physical rect `(x, y, width, height)` of a collapsed HUD card at
    /// `side`, vertically centred. `scale` is the webview scale times
    /// `bloom-scale`. Same rounding as the mouse hook's original inline maths.
    pub(super) fn hud_card_rect(
        side: HudSide,
        monitor: MonitorRect,
        scale: f64,
    ) -> (i32, i32, i32, i32) {
        let (mon_x, mon_y, mon_w, mon_h) = monitor;
        let width = (CARD_WIDTH * scale) as i32;
        let height = (CARD_HEIGHT * scale) as i32;
        let x = match side {
            HudSide::Left => mon_x,
            HudSide::Right => mon_x + mon_w - width,
        };
        let y = mon_y + (mon_h / 2) - (height / 2);
        (x, y, width, height)
    }

    /// Whether the stacked pair, flares included, fits a monitor
    /// `physical_height` device pixels tall, at `scale` device pixels per CSS
    /// px before `bloom-scale` (the overlay's webview scale times
    /// `bloom-scale`, multiplied in that order). The pair needs
    /// `ceil(STACK_EXTENT * scale)` whole rows: a partly covered row is still
    /// covered. A non-positive height, or a non-finite or non-positive scale,
    /// doesn't fit, so a bad value falls back to the centred layout.
    ///
    /// Matches `hudStackFits` in hudSide.ts step for step: the same IEEE-754
    /// double multiplication and ceiling, compared with the same integer
    /// height, so both make the same decision from the same inputs.
    pub(super) fn stack_fits(physical_height: i32, scale: f64) -> bool {
        physical_height > 0
            && scale.is_finite()
            && scale > 0.0
            && (STACK_EXTENT * scale).ceil() <= f64::from(physical_height)
    }

    /// Whether the HUDs stack: both on one edge, and the pair fits
    /// (`stack_fits`, which takes the same physical height and scale). The
    /// overlay's `hudLayout` in hudSide.ts calls this layout `"stacked"`.
    pub(super) fn stacked(config: HudConfig, physical_height: i32, scale: f64) -> bool {
        config.volume_side == config.brightness_side && stack_fits(physical_height, scale)
    }

    /// A HUD's vertical offset from the monitor's centre, in CSS px before
    /// scaling. Stacked (`stacked`), the pair is centred as a group: volume
    /// in the upper slot, brightness in the lower one, whether or not the
    /// other HUD is showing. Otherwise both stay centred. Matches
    /// `hudSlotOffsets` in hudSide.ts.
    pub(super) fn slot_offset(
        config: HudConfig,
        hud: Hud,
        physical_height: i32,
        scale: f64,
    ) -> f64 {
        if !stacked(config, physical_height, scale) {
            return 0.0;
        }
        match hud {
            Hud::Volume => -STACK_OFFSET,
            Hud::Brightness => STACK_OFFSET,
        }
    }

    /// The physical rect `(x, y, width, height)` of `hud`'s collapsed card in
    /// its slot: `hud_card_rect` moved by `slot_offset`, so with a zero
    /// offset it is exactly `hud_card_rect`. The offset is only non-zero when
    /// the pair fits the monitor, so it is bounded by the monitor's height;
    /// the move saturates regardless.
    pub(super) fn hud_slot_rect(
        config: HudConfig,
        hud: Hud,
        monitor: MonitorRect,
        scale: f64,
    ) -> (i32, i32, i32, i32) {
        let (x, y, width, height) = hud_card_rect(config.side(hud), monitor, scale);
        let offset = slot_offset(config, hud, monitor.3, scale) * scale;
        // `as` saturates a float that is out of range for i32.
        (x, y.saturating_add(offset.round() as i32), width, height)
    }

    /// Whether the cursor is over `hud`'s collapsed card in its slot
    /// (`hud_slot_rect`), edges included.
    pub(super) fn over_card(
        config: HudConfig,
        hud: Hud,
        cursor: (i32, i32),
        monitor: MonitorRect,
        scale: f64,
    ) -> bool {
        rect_contains(hud_slot_rect(config, hud, monitor, scale), cursor)
    }

    /// Whether the cursor is over either HUD's card, each in its slot: the
    /// overlay areas that take mouse input. On opposite edges these are the
    /// centred card at each edge, as before; on a shared edge they are the
    /// two stacked slots on that edge, or the one centred card there when
    /// the pair doesn't fit. A HUD whose overlay is off has no card, so it
    /// takes no input.
    pub(super) fn over_any_card(
        config: HudConfig,
        cursor: (i32, i32),
        monitor: MonitorRect,
        scale: f64,
    ) -> bool {
        [Hud::Volume, Hud::Brightness]
            .into_iter()
            .any(|hud| config.overlay_on(hud) && over_card(config, hud, cursor, monitor, scale))
    }

    /// Whether the cursor is at the edge each HUD claims (`edge_claims`), as
    /// `(volume, brightness)`. A HUD that doesn't claim its edge never hits.
    pub(super) fn edge_hits(
        config: HudConfig,
        cursor: (i32, i32),
        monitor: MonitorRect,
        stacked: bool,
    ) -> (bool, bool) {
        let hit = |hud: Hud| {
            let side = config.side(hud);
            edge_claims(config, hud, stacked) && at_side_edge(cursor, monitor, side)
        };
        (hit(Hud::Volume), hit(Hud::Brightness))
    }

    /// Whether `hud` takes hovers at its edge. Stacked (`stacked`), the two
    /// cards sit apart on the shared edge, so every HUD that can claim it
    /// (`HudConfig::edge_trigger`) does, and one hover opens both.
    /// Otherwise each edge has one owner (`HudConfig::edge_owner`): on a
    /// shared edge without room to stack, volume first. On opposite edges
    /// the two rules agree.
    pub(super) fn edge_claims(config: HudConfig, hud: Hud, stacked: bool) -> bool {
        if stacked {
            config.edge_trigger(hud)
        } else {
            config.edge_owner(config.side(hud)) == Some(hud)
        }
    }

    /// Whether the cursor left the open mixer: it is off it and not at the
    /// volume HUD's edge either. Without a monitor, only the mixer counts.
    pub(super) fn left_the_mixer(
        config: HudConfig,
        mixer: (i32, i32, i32, i32),
        cursor: (i32, i32),
        monitor: Option<MonitorRect>,
    ) -> bool {
        !rect_contains(mixer, cursor)
            && !monitor.is_some_and(|monitor| at_side_edge(cursor, monitor, config.volume_side))
    }

    /// A stored hover state: -1 is not yet reported, then 0 or 1.
    pub(super) fn reported(state: i32) -> Option<bool> {
        match state {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        }
    }

    /// Whether the mouse hook keeps `hud`'s edge hover alive this frame: the
    /// cursor is at the edge that HUD claims (`at_edge`), or its hover is
    /// already going (`hovering`) and the cursor is on that HUD's own card in
    /// its slot (`over_own_card`). A card reaches past the edge band, so
    /// pausing on it, for a slider or the mixer button, mustn't let the hover
    /// expire and the HUD hide mid-click. The open volume mixer (`in_mixer`)
    /// keeps only the volume hover. Each HUD is decided alone, so the cursor
    /// on one card never holds the other.
    pub(super) fn keeps_hover(
        hud: Hud,
        at_edge: bool,
        hovering: bool,
        over_own_card: bool,
        in_mixer: bool,
    ) -> bool {
        at_edge || (hovering && over_own_card) || (hud == Hud::Volume && in_mixer)
    }

    /// Whether `point` is inside `rect`, edges included. Saturating, so an
    /// extreme `bloom-scale` can't overflow the far edge.
    pub(super) fn rect_contains(rect: (i32, i32, i32, i32), point: (i32, i32)) -> bool {
        let (x, y, width, height) = rect;
        point.0 >= x
            && point.0 <= x.saturating_add(width)
            && point.1 >= y
            && point.1 <= y.saturating_add(height)
    }

    /// The hover events to emit when the HUDs' hover state goes from
    /// `previous` to `next`, as `(volume, brightness)`. `None` means not yet
    /// reported, so the first frame always reports. Ended hovers come first:
    /// an end that followed a start would hide the HUD that just took over.
    pub(super) fn ordered_hover_transitions(
        previous: (Option<bool>, Option<bool>),
        next: (bool, bool),
    ) -> [Option<(Hud, bool)>; 2] {
        let changes = [
            (Hud::Volume, previous.0, next.0),
            (Hud::Brightness, previous.1, next.1),
        ]
        .map(|(hud, before, now)| (before != Some(now)).then_some((hud, now)));
        let mut ordered = [None, None];
        let ended = changes.iter().flatten().filter(|(_, hovered)| !hovered);
        let started = changes.iter().flatten().filter(|(_, hovered)| *hovered);
        for (slot, change) in ordered.iter_mut().zip(ended.chain(started)) {
            *slot = Some(*change);
        }
        ordered
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use serde_json::json;

        fn settings(pairs: &[(&str, serde_json::Value)]) -> HashMap<String, serde_json::Value> {
            pairs
                .iter()
                .map(|(key, value)| (key.to_string(), value.clone()))
                .collect()
        }

        fn every_config() -> impl Iterator<Item = HudConfig> {
            (0u8..64).map(HudConfig::from_bits)
        }

        #[test]
        fn side_parsing_accepts_only_left_and_right() {
            assert_eq!(parse_side(Some("left"), HudSide::Right), HudSide::Left);
            assert_eq!(parse_side(Some("right"), HudSide::Left), HudSide::Right);
            for invalid in [None, Some(""), Some("top"), Some("Left"), Some(" right")] {
                assert_eq!(parse_side(invalid, HudSide::Left), HudSide::Left);
                assert_eq!(parse_side(invalid, HudSide::Right), HudSide::Right);
            }
        }

        #[test]
        fn missing_settings_keep_the_original_layout() {
            let config = HudConfig::from_settings(&HashMap::new());
            assert_eq!(config, HudConfig::DEFAULT);
            assert_eq!(config.volume_side, HudSide::Left);
            assert_eq!(config.brightness_side, HudSide::Right);
            assert!(config.edge_trigger(Hud::Volume));
            assert!(config.edge_trigger(Hud::Brightness));
        }

        #[test]
        fn well_formed_settings_are_read() {
            let config = HudConfig::from_settings(&settings(&[
                (VOLUME_POSITION_KEY, json!("right")),
                (BRIGHTNESS_POSITION_KEY, json!("left")),
                (VOLUME_OVERLAY_KEY, json!("false")),
                (BRIGHTNESS_OVERLAY_KEY, json!("true")),
                (VOLUME_EDGE_KEY, json!("true")),
                (BRIGHTNESS_EDGE_KEY, json!("false")),
            ]));
            assert_eq!(
                config,
                HudConfig {
                    volume_side: HudSide::Right,
                    brightness_side: HudSide::Left,
                    volume_overlay: false,
                    brightness_overlay: true,
                    volume_edge: true,
                    brightness_edge: false,
                }
            );
        }

        #[test]
        fn invalid_settings_fall_back_to_defaults() {
            let config = HudConfig::from_settings(&settings(&[
                (VOLUME_POSITION_KEY, json!("top")),
                (BRIGHTNESS_POSITION_KEY, json!("")),
                // A string other than "false" leaves a flag on, as
                // `overlay_enabled` reads it; so do other non-boolean values.
                (VOLUME_OVERLAY_KEY, json!("no")),
                (VOLUME_EDGE_KEY, json!("")),
                (BRIGHTNESS_OVERLAY_KEY, json!(0)),
                (BRIGHTNESS_EDGE_KEY, serde_json::Value::Null),
            ]));
            assert_eq!(config, HudConfig::DEFAULT);
        }

        #[test]
        fn json_booleans_are_taken_at_their_value() {
            let off = HudConfig::from_settings(&settings(&[
                (VOLUME_OVERLAY_KEY, json!(false)),
                (BRIGHTNESS_OVERLAY_KEY, json!(false)),
                (VOLUME_EDGE_KEY, json!(false)),
                (BRIGHTNESS_EDGE_KEY, json!(false)),
            ]));
            assert!(!off.volume_overlay && !off.brightness_overlay);
            assert!(!off.volume_edge && !off.brightness_edge);
            let on = HudConfig::from_settings(&settings(&[
                (VOLUME_OVERLAY_KEY, json!(true)),
                (BRIGHTNESS_OVERLAY_KEY, json!(true)),
                (VOLUME_EDGE_KEY, json!(true)),
                (BRIGHTNESS_EDGE_KEY, json!(true)),
            ]));
            assert_eq!(on, HudConfig::DEFAULT);
        }

        #[test]
        fn config_round_trips_through_its_bits() {
            for bits in 0u8..64 {
                assert_eq!(HudConfig::from_bits(bits).to_bits(), bits);
            }
            assert_eq!(
                HudConfig::from_bits(HudConfig::DEFAULT.to_bits()),
                HudConfig::DEFAULT
            );
            // Unused high bits don't change the decoded config.
            assert_eq!(
                HudConfig::from_bits(0b1100_0000 | 0b10_1010),
                HudConfig::from_bits(0b10_1010)
            );
        }

        fn config(
            volume: HudSide,
            brightness: HudSide,
            volume_on: bool,
            brightness_on: bool,
        ) -> HudConfig {
            HudConfig {
                volume_side: volume,
                brightness_side: brightness,
                volume_overlay: true,
                brightness_overlay: true,
                volume_edge: volume_on,
                brightness_edge: brightness_on,
            }
        }

        #[test]
        fn opposite_sides_each_own_their_edge() {
            let original = config(HudSide::Left, HudSide::Right, true, true);
            assert_eq!(original.edge_owner(HudSide::Left), Some(Hud::Volume));
            assert_eq!(original.edge_owner(HudSide::Right), Some(Hud::Brightness));
            let swapped = config(HudSide::Right, HudSide::Left, true, true);
            assert_eq!(swapped.edge_owner(HudSide::Left), Some(Hud::Brightness));
            assert_eq!(swapped.edge_owner(HudSide::Right), Some(Hud::Volume));
        }

        #[test]
        fn a_shared_edge_goes_to_volume_first() {
            for side in [HudSide::Left, HudSide::Right] {
                let other = if side == HudSide::Left {
                    HudSide::Right
                } else {
                    HudSide::Left
                };
                let both = config(side, side, true, true);
                assert_eq!(both.edge_owner(side), Some(Hud::Volume));
                assert_eq!(both.edge_owner(other), None);
                let volume_off = config(side, side, false, true);
                assert_eq!(volume_off.edge_owner(side), Some(Hud::Brightness));
                let brightness_off = config(side, side, true, false);
                assert_eq!(brightness_off.edge_owner(side), Some(Hud::Volume));
                let neither = config(side, side, false, false);
                assert_eq!(neither.edge_owner(side), None);
            }
        }

        #[test]
        fn a_disabled_overlay_cannot_claim_an_edge() {
            let mut shared = config(HudSide::Left, HudSide::Left, true, true);
            shared.volume_overlay = false;
            assert_eq!(shared.edge_owner(HudSide::Left), Some(Hud::Brightness));
            shared.brightness_overlay = false;
            assert_eq!(shared.edge_owner(HudSide::Left), None);
        }

        #[test]
        fn edge_ownership_holds_for_every_config() {
            for config in every_config() {
                for edge in [HudSide::Left, HudSide::Right] {
                    let owner = config.edge_owner(edge);
                    if let Some(hud) = owner {
                        assert_eq!(config.side(hud), edge, "{config:?} {edge:?}");
                        assert!(config.edge_trigger(hud), "{config:?} {edge:?}");
                    }
                    let volume_can = config.volume_side == edge && config.edge_trigger(Hud::Volume);
                    let brightness_can =
                        config.brightness_side == edge && config.edge_trigger(Hud::Brightness);
                    let expected = if volume_can {
                        Some(Hud::Volume)
                    } else if brightness_can {
                        Some(Hud::Brightness)
                    } else {
                        None
                    };
                    assert_eq!(owner, expected, "{config:?} {edge:?}");
                }
            }
        }

        #[test]
        fn edge_bands_match_the_side() {
            let monitor = (0, 0, 1920, 1080);
            assert!(at_side_edge((0, 540), monitor, HudSide::Left));
            assert!(at_side_edge((8, 540), monitor, HudSide::Left));
            assert!(!at_side_edge((9, 540), monitor, HudSide::Left));
            assert!(at_side_edge((1912, 540), monitor, HudSide::Right));
            assert!(at_side_edge((1919, 540), monitor, HudSide::Right));
            assert!(!at_side_edge((1911, 540), monitor, HudSide::Right));
            assert!(!at_side_edge((1919, 540), monitor, HudSide::Left));
            assert!(!at_side_edge((0, 540), monitor, HudSide::Right));
            // Vertically limited to the monitor's own rows.
            assert!(at_side_edge((0, 0), monitor, HudSide::Left));
            assert!(at_side_edge((0, 1079), monitor, HudSide::Left));
            assert!(!at_side_edge((0, 1080), monitor, HudSide::Left));
            assert!(!at_side_edge((0, -1), monitor, HudSide::Left));
            assert!(at_side_edge((1919, 0), monitor, HudSide::Right));
            assert!(at_side_edge((1919, 1079), monitor, HudSide::Right));
            assert!(!at_side_edge((1919, 1080), monitor, HudSide::Right));
            assert!(!at_side_edge((1919, -1), monitor, HudSide::Right));
        }

        #[test]
        fn edge_bands_stop_at_the_monitor_edge() {
            let monitor = (0, 0, 1920, 1080);
            // The column past the far edge belongs to the neighbouring monitor.
            assert!(at_side_edge((0, 540), monitor, HudSide::Left));
            assert!(!at_side_edge((-1, 540), monitor, HudSide::Left));
            assert!(at_side_edge((1919, 540), monitor, HudSide::Right));
            assert!(!at_side_edge((1920, 540), monitor, HudSide::Right));
            assert!(!at_side_edge((1921, 540), monitor, HudSide::Right));
        }

        #[test]
        fn neighbouring_monitors_are_not_the_primary_edge() {
            let primary = (0, 0, 1920, 1080);
            // A monitor to the left of the primary, x in -1920..0.
            for x in [-1920, -960, -9, -1] {
                assert!(!at_side_edge((x, 540), primary, HudSide::Left), "x={x}");
                assert!(!at_side_edge((x, 540), primary, HudSide::Right), "x={x}");
            }
            // A monitor to the right of the primary, x in 1920..3840.
            for x in [1921, 1928, 2880, 3839] {
                assert!(!at_side_edge((x, 540), primary, HudSide::Right), "x={x}");
                assert!(!at_side_edge((x, 540), primary, HudSide::Left), "x={x}");
            }
        }

        #[test]
        fn edge_bands_work_with_negative_virtual_desktop_coordinates() {
            // A primary monitor left of and above the virtual-desktop origin.
            let monitor = (-1920, -200, 1920, 1080);
            assert!(at_side_edge((-1920, 300), monitor, HudSide::Left));
            assert!(at_side_edge((-1912, 300), monitor, HudSide::Left));
            assert!(!at_side_edge((-1911, 300), monitor, HudSide::Left));
            assert!(!at_side_edge((-1921, 300), monitor, HudSide::Left));
            assert!(at_side_edge((-8, 300), monitor, HudSide::Right));
            assert!(at_side_edge((-1, 300), monitor, HudSide::Right));
            assert!(!at_side_edge((-9, 300), monitor, HudSide::Right));
            // The monitor at the origin to its right is not its right edge.
            assert!(!at_side_edge((0, 300), monitor, HudSide::Right));
            assert!(!at_side_edge((1, 300), monitor, HudSide::Right));
            assert!(!at_side_edge((500, 300), monitor, HudSide::Right));
            assert!(at_side_edge((-1920, -200), monitor, HudSide::Left));
            assert!(!at_side_edge((-1920, -201), monitor, HudSide::Left));
        }

        #[test]
        fn card_rects_hug_their_side_and_stay_centred() {
            let monitor = (0, 0, 1920, 1080);
            assert_eq!(
                hud_card_rect(HudSide::Left, monitor, 1.0),
                (0, 442, 42, 196)
            );
            assert_eq!(
                hud_card_rect(HudSide::Right, monitor, 1.0),
                (1878, 442, 42, 196)
            );
            assert_eq!(
                hud_card_rect(HudSide::Left, monitor, 1.5),
                (0, 393, 63, 294)
            );
            assert_eq!(
                hud_card_rect(HudSide::Right, monitor, 1.5),
                (1857, 393, 63, 294)
            );
            let negative = (-1920, -200, 1920, 1080);
            assert_eq!(
                hud_card_rect(HudSide::Left, negative, 1.0),
                (-1920, 242, 42, 196)
            );
            assert_eq!(
                hud_card_rect(HudSide::Right, negative, 1.0),
                (-42, 242, 42, 196)
            );
        }

        #[test]
        fn card_rects_match_the_original_inline_maths() {
            // The mouse hook computed the cards inline; the helper must agree.
            for (mon, scale) in [
                ((0, 0, 1920, 1080), 1.0),
                ((0, 0, 2560, 1440), 1.25),
                ((-2560, 0, 2560, 1440), 1.75),
                ((100, -50, 1366, 768), 0.8),
            ] {
                let (mx, my, mw, mh) = mon;
                let nw = (42.0 * scale) as i32;
                let nh = (196.0 * scale) as i32;
                let ny = my + (mh / 2) - (nh / 2);
                assert_eq!(hud_card_rect(HudSide::Left, mon, scale), (mx, ny, nw, nh));
                assert_eq!(
                    hud_card_rect(HudSide::Right, mon, scale),
                    (mx + mw - nw, ny, nw, nh)
                );
            }
        }

        fn sides(volume_side: HudSide, brightness_side: HudSide) -> HudConfig {
            HudConfig {
                volume_side,
                brightness_side,
                ..HudConfig::DEFAULT
            }
        }

        /// `(volume, brightness)` slot offsets on `height` physical px at `scale`.
        fn offsets(config: HudConfig, height: i32, scale: f64) -> (f64, f64) {
            (
                slot_offset(config, Hud::Volume, height, scale),
                slot_offset(config, Hud::Brightness, height, scale),
            )
        }

        const STACKED: (f64, f64) = (-114.0, 114.0);
        const CENTRED: (f64, f64) = (0.0, 0.0);

        #[test]
        fn stack_uses_a_196_card_a_32_gap_and_13_px_flares() {
            // The gap clearing both flares is checked at compile time.
            assert_eq!(CARD_HEIGHT, 196.0);
            assert_eq!(STACK_GAP, 32.0);
            assert_eq!(FLARE, 13.0);
            assert_eq!(STACK_HEIGHT, 424.0);
            assert_eq!(STACK_EXTENT, 450.0);
            assert_eq!(STACK_OFFSET, 114.0);
            assert_eq!(STACK_OFFSET, (CARD_HEIGHT + STACK_GAP) / 2.0);
        }

        #[test]
        fn both_hud_on_the_left_stack_volume_above_brightness() {
            let config = sides(HudSide::Left, HudSide::Left);
            assert_eq!(offsets(config, 1080, 1.0), STACKED);
        }

        #[test]
        fn both_hud_on_the_right_stack_volume_above_brightness() {
            let config = sides(HudSide::Right, HudSide::Right);
            assert_eq!(offsets(config, 1080, 1.0), STACKED);
        }

        #[test]
        fn volume_left_brightness_right_stay_centred() {
            let config = sides(HudSide::Left, HudSide::Right);
            assert_eq!(offsets(config, 1080, 1.0), CENTRED);
        }

        #[test]
        fn volume_right_brightness_left_stay_centred() {
            let config = sides(HudSide::Right, HudSide::Left);
            assert_eq!(offsets(config, 1080, 1.0), CENTRED);
        }

        #[test]
        fn default_settings_keep_the_centred_layout() {
            assert_eq!(offsets(HudConfig::DEFAULT, 1080, 1.0), CENTRED);
            let config = HudConfig::from_settings(&HashMap::new());
            assert_eq!(offsets(config, 1080, 1.0), CENTRED);
        }

        #[test]
        fn invalid_or_missing_settings_fall_back_to_the_centred_layout() {
            for invalid in [
                json!(""),
                json!("top"),
                json!("Left"),
                json!(" right"),
                json!(true),
                json!(0),
                json!(null),
            ] {
                let config = HudConfig::from_settings(&settings(&[
                    ("bloom-volume-overlay-position", invalid.clone()),
                    ("bloom-brightness-overlay-position", invalid),
                ]));
                assert_eq!(offsets(config, 1080, 1.0), CENTRED);
            }
            // One valid setting is still honoured next to an invalid one.
            let config = HudConfig::from_settings(&settings(&[
                ("bloom-volume-overlay-position", json!("right")),
                ("bloom-brightness-overlay-position", json!("nonsense")),
            ]));
            assert_eq!(offsets(config, 1080, 1.0), STACKED);
        }

        /// `(devicePixelRatio, bloom-scale, the fewest physical rows that
        /// fit)`. The same table is in scripts/hudSide.test.ts
        /// (`FIT_THRESHOLDS`), so both sides must reach the same decision at
        /// every boundary.
        const FIT_THRESHOLDS: [(f64, f64, i32); 12] = [
            (1.0, 1.0, 450),
            (1.25, 1.0, 563),
            (1.5, 1.0, 675),
            (1.75, 1.0, 788),
            (2.0, 1.0, 900),
            (1.25, 1.1, 619),
            (1.5, 1.1, 743),
            (1.75, 0.9, 709),
            // 1.5 * 0.8 is 1.2000000000000002 in binary, so 540.0000000000001 rows.
            (1.5, 0.8, 541),
            (1.0, 1.3, 585),
            (1.25, 1.15, 647),
            (1.75, 1.2, 945),
        ];

        #[test]
        fn stacks_from_exactly_the_threshold_for_whole_and_fractional_scales() {
            let left = sides(HudSide::Left, HudSide::Left);
            let right = sides(HudSide::Right, HudSide::Right);
            for (dpr, bloom_scale, threshold) in FIT_THRESHOLDS {
                let scale = dpr * bloom_scale;
                assert!(!stack_fits(threshold - 1, scale), "{dpr} x {bloom_scale}");
                assert!(stack_fits(threshold, scale), "{dpr} x {bloom_scale}");
                assert!(stack_fits(threshold + 1, scale), "{dpr} x {bloom_scale}");
                assert_eq!(offsets(left, threshold - 1, scale), CENTRED);
                assert_eq!(offsets(left, threshold, scale), STACKED);
                assert_eq!(offsets(right, threshold + 1, scale), STACKED);
            }
        }

        #[test]
        fn a_screen_too_short_for_the_pair_falls_back_to_centred() {
            let shared = sides(HudSide::Left, HudSide::Left);
            // 424 px of cards fit 440, but not with their flares.
            assert!(!stack_fits(440, 1.0));
            assert_eq!(offsets(shared, 440, 1.0), CENTRED);
            assert_eq!(
                offsets(sides(HudSide::Right, HudSide::Right), 300, 1.0),
                CENTRED
            );
            // 1366x768 at 175%: 788 rows needed.
            assert_eq!(offsets(shared, 768, 1.75), CENTRED);
        }

        #[test]
        fn a_scale_too_large_for_the_screen_falls_back_to_centred() {
            let shared = sides(HudSide::Left, HudSide::Left);
            // 450 * 2 = 900 rows: fits 1080, not 768.
            assert_eq!(offsets(shared, 1080, 2.0), STACKED);
            assert_eq!(offsets(shared, 768, 2.0), CENTRED);
            assert_eq!(
                offsets(sides(HudSide::Right, HudSide::Right), 1080, 3.0),
                CENTRED
            );
            assert_eq!(offsets(shared, 2160, 1e300), CENTRED);
        }

        #[test]
        fn invalid_screen_sizes_and_scales_fall_back_to_centred() {
            let shared = sides(HudSide::Left, HudSide::Left);
            for (height, scale) in [
                (1080, f64::NAN),
                (1080, f64::INFINITY),
                (1080, f64::NEG_INFINITY),
                (0, 1.0),
                (-1080, 1.0),
                (i32::MIN, 1.0),
                (1080, 0.0),
                (1080, -1.0),
            ] {
                assert!(!stack_fits(height, scale));
                assert_eq!(offsets(shared, height, scale), CENTRED);
            }
        }

        #[test]
        fn slot_rects_stack_as_a_centred_group_on_a_shared_edge() {
            let monitor = (0, 0, 1920, 1080);
            let left = sides(HudSide::Left, HudSide::Left);
            // Cards 424 tall, centred on 540: 328..752, a 32 px gap at 524..556;
            // the flares reach 315..765.
            assert_eq!(
                hud_slot_rect(left, Hud::Volume, monitor, 1.0),
                (0, 328, 42, 196)
            );
            assert_eq!(
                hud_slot_rect(left, Hud::Brightness, monitor, 1.0),
                (0, 556, 42, 196)
            );
            let right = sides(HudSide::Right, HudSide::Right);
            assert_eq!(
                hud_slot_rect(right, Hud::Volume, monitor, 1.0),
                (1878, 328, 42, 196)
            );
            assert_eq!(
                hud_slot_rect(right, Hud::Brightness, monitor, 1.0),
                (1878, 556, 42, 196)
            );
            // At 1.5x on a monitor below the origin: offset 171 physical px.
            let below = (-1920, -200, 1920, 1080);
            assert_eq!(
                hud_slot_rect(left, Hud::Volume, below, 1.5),
                (-1920, 22, 63, 294)
            );
            assert_eq!(
                hud_slot_rect(left, Hud::Brightness, below, 1.5),
                (-1920, 364, 63, 294)
            );
        }

        #[test]
        fn slot_rects_are_the_centred_card_without_a_shared_edge_or_room() {
            let monitors = [
                ((0, 0, 1920, 1080), 1.0),
                ((0, 0, 2560, 1440), 1.25),
                ((-2560, 0, 2560, 1440), 1.75),
                ((100, -50, 1366, 768), 0.8),
                // Too short for the pair: centred even on a shared edge.
                ((0, 0, 1366, 768), 2.0),
            ];
            for (monitor, scale) in monitors {
                for config in every_config() {
                    let shared = config.volume_side == config.brightness_side
                        && stack_fits(monitor.3, scale);
                    for hud in [Hud::Volume, Hud::Brightness] {
                        let centred = hud_card_rect(config.side(hud), monitor, scale);
                        let slot = hud_slot_rect(config, hud, monitor, scale);
                        if shared {
                            assert_eq!((slot.0, slot.2, slot.3), (centred.0, centred.2, centred.3));
                            assert_ne!(slot.1, centred.1);
                        } else {
                            assert_eq!(slot, centred);
                        }
                    }
                }
            }
        }

        #[test]
        fn slot_rects_cannot_overflow() {
            let shared = sides(HudSide::Left, HudSide::Left);
            for scale in [f64::INFINITY, f64::NAN, -1.0, 0.0, 1e300] {
                let volume = hud_slot_rect(shared, Hud::Volume, (100, 0, 1920, 1080), scale);
                assert_eq!(
                    volume,
                    hud_card_rect(HudSide::Left, (100, 0, 1920, 1080), scale)
                );
            }
            // A monitor at the bottom of the coordinate space still stacks.
            let edge = (0, i32::MAX - 1080, 1920, 1080);
            let brightness = hud_slot_rect(shared, Hud::Brightness, edge, 1.0);
            assert_eq!(brightness.1, i32::MAX - 1080 + 556);
        }

        const MONITOR: MonitorRect = (0, 0, 1920, 1080);

        /// What the mouse hook's click-through test took before the slots:
        /// the centred card at both edges, whatever sat there.
        fn centred_cards_hit(cursor: (i32, i32), monitor: MonitorRect, scale: f64) -> bool {
            rect_contains(hud_card_rect(HudSide::Left, monitor, scale), cursor)
                || rect_contains(hud_card_rect(HudSide::Right, monitor, scale), cursor)
        }

        /// A grid of points across `monitor`, including every card edge at
        /// 1x and the pixels just past them.
        fn grid(monitor: MonitorRect) -> Vec<(i32, i32)> {
            let (x, y, w, h) = monitor;
            let mut xs: Vec<i32> = (x - 2..=x + 45).collect();
            xs.extend(x + w - 45..=x + w + 2);
            xs.extend([x + w / 2]);
            let ys: Vec<i32> = (y - 2..=y + h + 2).collect();
            xs.iter()
                .flat_map(|&px| ys.iter().map(move |&py| (px, py)))
                .collect()
        }

        #[test]
        fn shared_left_edge_hits_volume_above_and_brightness_below() {
            let left = sides(HudSide::Left, HudSide::Left);
            // Volume 328..=524, brightness 556..=752, both 0..=42 wide.
            for (cursor, volume, brightness) in [
                ((0, 328), true, false),
                ((42, 524), true, false),
                ((21, 400), true, false),
                ((0, 327), false, false),
                ((43, 400), false, false),
                ((21, 525), false, false),
                ((21, 540), false, false),
                ((21, 555), false, false),
                ((0, 556), false, true),
                ((42, 752), false, true),
                ((21, 650), false, true),
                ((21, 753), false, false),
                ((43, 650), false, false),
            ] {
                assert_eq!(
                    over_card(left, Hud::Volume, cursor, MONITOR, 1.0),
                    volume,
                    "{cursor:?}"
                );
                assert_eq!(
                    over_card(left, Hud::Brightness, cursor, MONITOR, 1.0),
                    brightness,
                    "{cursor:?}"
                );
                assert_eq!(
                    over_any_card(left, cursor, MONITOR, 1.0),
                    volume || brightness,
                    "{cursor:?}"
                );
            }
        }

        #[test]
        fn shared_right_edge_hits_volume_above_and_brightness_below() {
            let right = sides(HudSide::Right, HudSide::Right);
            // Volume 328..=524, brightness 556..=752, both 1878..=1920 wide.
            for (cursor, volume, brightness) in [
                ((1878, 328), true, false),
                ((1920, 524), true, false),
                ((1900, 400), true, false),
                ((1877, 400), false, false),
                ((1900, 327), false, false),
                ((1900, 540), false, false),
                ((1878, 556), false, true),
                ((1920, 752), false, true),
                ((1900, 650), false, true),
                ((1877, 650), false, false),
                ((1900, 753), false, false),
            ] {
                assert_eq!(
                    over_card(right, Hud::Volume, cursor, MONITOR, 1.0),
                    volume,
                    "{cursor:?}"
                );
                assert_eq!(
                    over_card(right, Hud::Brightness, cursor, MONITOR, 1.0),
                    brightness,
                    "{cursor:?}"
                );
                assert_eq!(
                    over_any_card(right, cursor, MONITOR, 1.0),
                    volume || brightness,
                    "{cursor:?}"
                );
            }
        }

        #[test]
        fn opposite_edges_hit_exactly_the_centred_cards_as_before() {
            let monitors = [
                (MONITOR, 1.0),
                ((-2560, 0, 2560, 1440), 1.25),
                ((100, -50, 1366, 768), 1.75),
            ];
            // A HUD that is off has no card to hit: `an_off_hud_takes_no_clicks`.
            let both_on = |c: &HudConfig| c.volume_overlay && c.brightness_overlay;
            let opposite = |c: &HudConfig| c.volume_side != c.brightness_side;
            for config in every_config().filter(opposite).filter(both_on) {
                for (monitor, scale) in monitors {
                    for hud in [Hud::Volume, Hud::Brightness] {
                        assert_eq!(
                            hud_slot_rect(config, hud, monitor, scale),
                            hud_card_rect(config.side(hud), monitor, scale)
                        );
                    }
                    for cursor in grid(monitor) {
                        assert_eq!(
                            over_any_card(config, cursor, monitor, scale),
                            centred_cards_hit(cursor, monitor, scale),
                            "{config:?} {cursor:?}"
                        );
                    }
                }
            }
        }

        #[test]
        fn a_shared_edge_too_short_to_stack_hits_the_centred_card() {
            // 1366x768 at 175% needs 788 rows: both cards stay centred.
            let monitor = (0, 0, 1366, 768);
            let left = sides(HudSide::Left, HudSide::Left);
            let centred = hud_card_rect(HudSide::Left, monitor, 1.75);
            assert_eq!(hud_slot_rect(left, Hud::Volume, monitor, 1.75), centred);
            assert_eq!(hud_slot_rect(left, Hud::Brightness, monitor, 1.75), centred);
            for cursor in grid(monitor) {
                let on_card = rect_contains(centred, cursor);
                assert_eq!(over_card(left, Hud::Volume, cursor, monitor, 1.75), on_card);
                assert_eq!(over_any_card(left, cursor, monitor, 1.75), on_card);
            }
        }

        #[test]
        fn the_stack_fills_a_monitor_exactly_at_the_fit_boundary() {
            let left = sides(HudSide::Left, HudSide::Left);
            // 450 rows at 1x: the flares reach the top and bottom rows exactly.
            let exact = (0, 0, 800, 450);
            let volume = hud_slot_rect(left, Hud::Volume, exact, 1.0);
            let brightness = hud_slot_rect(left, Hud::Brightness, exact, 1.0);
            assert_eq!(volume, (0, 13, 42, 196));
            assert_eq!(brightness, (0, 241, 42, 196));
            assert_eq!(volume.1 - FLARE as i32, 0);
            assert_eq!(brightness.1 + brightness.3 + FLARE as i32, 450);
            assert!(over_card(left, Hud::Volume, (21, 13), exact, 1.0));
            assert!(over_card(left, Hud::Brightness, (21, 437), exact, 1.0));
            // One row short: centred, as before.
            let short = (0, 0, 800, 449);
            let centred = hud_card_rect(HudSide::Left, short, 1.0);
            assert_eq!(hud_slot_rect(left, Hud::Volume, short, 1.0), centred);
            assert_eq!(hud_slot_rect(left, Hud::Brightness, short, 1.0), centred);
            assert!(!over_card(left, Hud::Volume, (21, 13), short, 1.0));
            // One row more: still stacked.
            let tall = (0, 0, 800, 451);
            assert_ne!(
                hud_slot_rect(left, Hud::Volume, tall, 1.0),
                hud_card_rect(HudSide::Left, tall, 1.0)
            );
        }

        #[test]
        fn volume_hover_persists_over_the_upper_slot_only() {
            let left = sides(HudSide::Left, HudSide::Left);
            // Over the upper slot, including where it sits above the old centred card.
            assert!(over_card(left, Hud::Volume, (21, 330), MONITOR, 1.0));
            assert!(over_card(left, Hud::Volume, (21, 500), MONITOR, 1.0));
            // Not in the gap, nor over the brightness card, though both are
            // inside the old centred volume card (442..=638).
            assert!(rect_contains(
                hud_card_rect(HudSide::Left, MONITOR, 1.0),
                (21, 540)
            ));
            assert!(!over_card(left, Hud::Volume, (21, 540), MONITOR, 1.0));
            assert!(!over_card(left, Hud::Volume, (21, 600), MONITOR, 1.0));
            // On opposite edges it is the centred card, as before.
            for config in [HudConfig::DEFAULT, sides(HudSide::Right, HudSide::Left)] {
                let card = hud_card_rect(config.volume_side, MONITOR, 1.0);
                for cursor in grid(MONITOR) {
                    assert_eq!(
                        over_card(config, Hud::Volume, cursor, MONITOR, 1.0),
                        rect_contains(card, cursor)
                    );
                }
            }
        }

        #[test]
        fn an_off_hud_takes_no_clicks() {
            let mut config = sides(HudSide::Left, HudSide::Right);
            config.volume_overlay = false;
            config.brightness_overlay = true;
            let volume = hud_slot_rect(config, Hud::Volume, MONITOR, 1.0);
            let brightness = hud_slot_rect(config, Hud::Brightness, MONITOR, 1.0);
            let on_volume = (volume.0 + volume.2 / 2, volume.1 + volume.3 / 2);
            let on_brightness = (
                brightness.0 + brightness.2 / 2,
                brightness.1 + brightness.3 / 2,
            );
            assert!(!over_any_card(config, on_volume, MONITOR, 1.0));
            assert!(over_any_card(config, on_brightness, MONITOR, 1.0));
        }

        #[test]
        fn click_through_takes_both_stacked_cards_and_nothing_else() {
            for config in [
                sides(HudSide::Left, HudSide::Left),
                sides(HudSide::Right, HudSide::Right),
            ] {
                let volume = hud_slot_rect(config, Hud::Volume, MONITOR, 1.0);
                let brightness = hud_slot_rect(config, Hud::Brightness, MONITOR, 1.0);
                for cursor in grid(MONITOR) {
                    let expected =
                        rect_contains(volume, cursor) || rect_contains(brightness, cursor);
                    assert_eq!(
                        over_any_card(config, cursor, MONITOR, 1.0),
                        expected,
                        "{cursor:?}"
                    );
                }
                // Both slots take input; the gap and the edge with no HUD don't.
                let x = volume.0 + 21;
                assert!(over_any_card(config, (x, 400), MONITOR, 1.0));
                assert!(over_any_card(config, (x, 650), MONITOR, 1.0));
                assert!(!over_any_card(config, (x, 540), MONITOR, 1.0));
                let other_edge = if volume.0 == 0 { 1900 } else { 21 };
                assert!(!over_any_card(config, (other_edge, 540), MONITOR, 1.0));
                assert!(!over_any_card(config, (960, 540), MONITOR, 1.0));
            }
        }

        #[test]
        fn stacked_cards_never_overlap() {
            let monitors = [
                (0, 0, 1920, 1080),
                (0, 0, 2560, 1440),
                (-3840, -400, 3840, 2160),
                (100, -50, 1366, 768),
                (0, 0, 800, 450),
            ];
            let mut scales: Vec<f64> = FIT_THRESHOLDS.iter().map(|(d, b, _)| d * b).collect();
            scales.extend((5..=400).map(|step| f64::from(step) / 100.0));
            let mut stacked = 0;
            for monitor in monitors {
                for &scale in &scales {
                    if !stack_fits(monitor.3, scale) {
                        continue;
                    }
                    stacked += 1;
                    for config in [
                        sides(HudSide::Left, HudSide::Left),
                        sides(HudSide::Right, HudSide::Right),
                    ] {
                        let volume = hud_slot_rect(config, Hud::Volume, monitor, scale);
                        let brightness = hud_slot_rect(config, Hud::Brightness, monitor, scale);
                        // Containment includes the edges, so a shared row
                        // would hit both: the volume card must end above it.
                        assert!(volume.1 + volume.3 < brightness.1, "{monitor:?} x {scale}");
                        assert!(volume.1 < brightness.1);
                        let row = volume.1 + volume.3;
                        assert!(!over_card(
                            config,
                            Hud::Brightness,
                            (volume.0, row),
                            monitor,
                            scale
                        ));
                        assert!(!over_card(
                            config,
                            Hud::Volume,
                            (volume.0, brightness.1),
                            monitor,
                            scale
                        ));
                    }
                }
            }
            assert!(stacked > 500, "too few stacked layouts checked: {stacked}");
        }

        #[test]
        fn rect_containment_includes_the_edges() {
            let rect = (10, 20, 30, 40);
            assert!(rect_contains(rect, (10, 20)));
            assert!(rect_contains(rect, (40, 60)));
            assert!(!rect_contains(rect, (9, 20)));
            assert!(!rect_contains(rect, (41, 60)));
            assert!(!rect_contains(rect, (10, 61)));
        }

        #[test]
        fn rect_containment_cannot_overflow() {
            // An absurd `bloom-scale` saturates a card to i32::MAX wide.
            let huge = (100, 100, i32::MAX, i32::MAX);
            assert!(rect_contains(huge, (100, 100)));
            assert!(rect_contains(huge, (i32::MAX, i32::MAX)));
            assert!(!rect_contains(huge, (99, 100)));
            let card = hud_card_rect(HudSide::Left, (100, 0, 1920, 1080), f64::INFINITY);
            assert!(rect_contains(card, (100, 540)));
            assert!(!rect_contains(card, (99, 540)));
        }

        #[test]
        fn hover_ends_are_emitted_before_hover_starts() {
            // Ownership moves from brightness to volume on a shared edge.
            assert_eq!(
                ordered_hover_transitions((Some(false), Some(true)), (true, false)),
                [Some((Hud::Brightness, false)), Some((Hud::Volume, true))]
            );
            // And from volume to brightness.
            assert_eq!(
                ordered_hover_transitions((Some(true), Some(false)), (false, true)),
                [Some((Hud::Volume, false)), Some((Hud::Brightness, true))]
            );
        }

        #[test]
        fn hover_transitions_report_only_changes() {
            assert_eq!(
                ordered_hover_transitions((Some(true), Some(false)), (true, false)),
                [None, None]
            );
            assert_eq!(
                ordered_hover_transitions((Some(false), Some(false)), (false, true)),
                [Some((Hud::Brightness, true)), None]
            );
            assert_eq!(
                ordered_hover_transitions((Some(true), Some(true)), (false, false)),
                [Some((Hud::Volume, false)), Some((Hud::Brightness, false))]
            );
            // The first frame reports both HUDs even when nothing is hovered.
            assert_eq!(
                ordered_hover_transitions((None, None), (false, false)),
                [Some((Hud::Volume, false)), Some((Hud::Brightness, false))]
            );
        }

        #[test]
        fn hover_events_keep_their_existing_names() {
            assert_eq!(Hud::Volume.hover_event(), "volume-edge-hover");
            assert_eq!(Hud::Brightness.hover_event(), "brightness-edge-hover");
        }

        const PRIMARY: MonitorRect = (0, 0, 1920, 1080);
        const AT_LEFT: (i32, i32) = (0, 540);
        const AT_RIGHT: (i32, i32) = (1919, 540);
        const MIDDLE: (i32, i32) = (960, 540);

        #[test]
        fn each_side_combination_hovers_from_the_right_edges() {
            use HudSide::{Left, Right};
            // (volume side, brightness side, left edge hits, right edge hits)
            let cases = [
                (Left, Right, (true, false), (false, true)),
                (Right, Left, (false, true), (true, false)),
                (Left, Left, (true, false), (false, false)),
                (Right, Right, (false, false), (true, false)),
            ];
            for (volume, brightness, left, right) in cases {
                let config = config(volume, brightness, true, true);
                assert_eq!(
                    edge_hits(config, AT_LEFT, PRIMARY, false),
                    left,
                    "{config:?}"
                );
                assert_eq!(
                    edge_hits(config, AT_RIGHT, PRIMARY, false),
                    right,
                    "{config:?}"
                );
                assert_eq!(edge_hits(config, MIDDLE, PRIMARY, false), (false, false));
            }
        }

        #[test]
        fn a_shared_edge_hovers_volume_unless_it_cannot_claim_it() {
            for side in [HudSide::Left, HudSide::Right] {
                let at_edge = if side == HudSide::Left {
                    AT_LEFT
                } else {
                    AT_RIGHT
                };
                let hits = |config: HudConfig| edge_hits(config, at_edge, PRIMARY, false);
                assert_eq!(hits(config(side, side, true, true)), (true, false));
                assert_eq!(hits(config(side, side, false, true)), (false, true));
                assert_eq!(hits(config(side, side, true, false)), (true, false));
                assert_eq!(hits(config(side, side, false, false)), (false, false));
                let mut volume_overlay_off = config(side, side, true, true);
                volume_overlay_off.volume_overlay = false;
                assert_eq!(hits(volume_overlay_off), (false, true));
                let mut brightness_overlay_off = config(side, side, true, true);
                brightness_overlay_off.brightness_overlay = false;
                assert_eq!(hits(brightness_overlay_off), (true, false));
            }
        }

        #[test]
        fn edge_hits_follow_ownership_for_every_config() {
            for config in every_config() {
                for (edge, at_edge) in [(HudSide::Left, AT_LEFT), (HudSide::Right, AT_RIGHT)] {
                    let (volume, brightness) = edge_hits(config, at_edge, PRIMARY, false);
                    let owner = config.edge_owner(edge);
                    assert_eq!(volume, owner == Some(Hud::Volume), "{config:?} {edge:?}");
                    assert_eq!(
                        brightness,
                        owner == Some(Hud::Brightness),
                        "{config:?} {edge:?}"
                    );
                    assert!(!(volume && brightness), "{config:?} {edge:?}");
                }
                assert_eq!(edge_hits(config, MIDDLE, PRIMARY, false), (false, false));
            }
        }

        #[test]
        fn a_stacked_shared_left_edge_opens_both_huds() {
            let left = config(HudSide::Left, HudSide::Left, true, true);
            assert_eq!(edge_hits(left, AT_LEFT, PRIMARY, true), (true, true));
            assert_eq!(edge_hits(left, AT_RIGHT, PRIMARY, true), (false, false));
            assert_eq!(edge_hits(left, MIDDLE, PRIMARY, true), (false, false));
        }

        #[test]
        fn a_stacked_shared_right_edge_opens_both_huds() {
            let right = config(HudSide::Right, HudSide::Right, true, true);
            assert_eq!(edge_hits(right, AT_RIGHT, PRIMARY, true), (true, true));
            assert_eq!(edge_hits(right, AT_LEFT, PRIMARY, true), (false, false));
            assert_eq!(edge_hits(right, MIDDLE, PRIMARY, true), (false, false));
        }

        #[test]
        fn stacked_only_huds_that_can_claim_the_edge_open() {
            for (side, at_edge) in [(HudSide::Left, AT_LEFT), (HudSide::Right, AT_RIGHT)] {
                // Edge hover off for one HUD: the other still opens.
                let volume_only = config(side, side, true, false);
                assert_eq!(
                    edge_hits(volume_only, at_edge, PRIMARY, true),
                    (true, false)
                );
                let brightness_only = config(side, side, false, true);
                assert_eq!(
                    edge_hits(brightness_only, at_edge, PRIMARY, true),
                    (false, true)
                );
                let neither = config(side, side, false, false);
                assert_eq!(edge_hits(neither, at_edge, PRIMARY, true), (false, false));
                // An overlay that is off never opens, edge hover or not.
                let volume_off = HudConfig {
                    volume_overlay: false,
                    ..config(side, side, true, true)
                };
                assert_eq!(edge_hits(volume_off, at_edge, PRIMARY, true), (false, true));
                let brightness_off = HudConfig {
                    brightness_overlay: false,
                    ..config(side, side, true, true)
                };
                assert_eq!(
                    edge_hits(brightness_off, at_edge, PRIMARY, true),
                    (true, false)
                );
            }
        }

        #[test]
        fn a_shared_edge_without_room_to_stack_opens_one_hud_volume_first() {
            for (side, at_edge) in [(HudSide::Left, AT_LEFT), (HudSide::Right, AT_RIGHT)] {
                let both = config(side, side, true, true);
                assert_eq!(edge_hits(both, at_edge, PRIMARY, false), (true, false));
                let brightness_only = config(side, side, false, true);
                assert_eq!(
                    edge_hits(brightness_only, at_edge, PRIMARY, false),
                    (false, true)
                );
            }
        }

        #[test]
        fn opposite_edges_hover_the_same_whether_or_not_stacked_is_asked() {
            for config in every_config().filter(|c| c.volume_side != c.brightness_side) {
                for cursor in [AT_LEFT, AT_RIGHT, MIDDLE] {
                    assert_eq!(
                        edge_hits(config, cursor, PRIMARY, true),
                        edge_hits(config, cursor, PRIMARY, false),
                        "{config:?} {cursor:?}"
                    );
                }
            }
        }

        #[test]
        fn stacking_only_adds_the_hud_that_could_claim_the_edge() {
            for config in every_config() {
                for cursor in [AT_LEFT, AT_RIGHT, MIDDLE] {
                    let one = edge_hits(config, cursor, PRIMARY, false);
                    let both = edge_hits(config, cursor, PRIMARY, true);
                    // Everything that hit before still hits.
                    assert!(!one.0 || both.0, "{config:?} {cursor:?}");
                    assert!(!one.1 || both.1, "{config:?} {cursor:?}");
                    // A HUD only hits if it can claim an edge, at its own edge.
                    for (hud, hit) in [(Hud::Volume, both.0), (Hud::Brightness, both.1)] {
                        if hit {
                            assert!(config.edge_trigger(hud), "{config:?} {hud:?}");
                            assert!(
                                at_side_edge(cursor, PRIMARY, config.side(hud)),
                                "{config:?} {hud:?}"
                            );
                        }
                    }
                }
            }
        }

        #[test]
        fn the_hover_stacking_decision_is_the_slot_layout() {
            for config in every_config() {
                for (height, scale) in [(1080, 1.0), (768, 1.75), (450, 1.0), (449, 1.0)] {
                    let stacks = stacked(config, height, scale);
                    let offset = slot_offset(config, Hud::Volume, height, scale);
                    assert_eq!(stacks, offset != 0.0, "{config:?} {height} {scale}");
                }
            }
            let left = config(HudSide::Left, HudSide::Left, true, true);
            assert!(stacked(left, 1080, 1.0));
            assert!(!stacked(left, 768, 1.75));
            assert!(!stacked(
                config(HudSide::Left, HudSide::Right, true, true),
                1080,
                1.0
            ));
        }

        #[test]
        fn each_hud_keeps_its_hover_at_its_edge_or_on_its_own_card() {
            for hud in [Hud::Volume, Hud::Brightness] {
                // At the edge: always, hover going or not.
                assert!(keeps_hover(hud, true, false, false, false));
                // On its card: only once its hover is going.
                assert!(keeps_hover(hud, false, true, true, false));
                assert!(!keeps_hover(hud, false, false, true, false));
                // Neither: the hover is let go.
                assert!(!keeps_hover(hud, false, true, false, false));
            }
        }

        #[test]
        fn only_the_volume_hover_is_kept_by_the_open_mixer() {
            assert!(keeps_hover(Hud::Volume, false, true, false, true));
            assert!(keeps_hover(Hud::Volume, false, false, false, true));
            assert!(!keeps_hover(Hud::Brightness, false, true, false, true));
        }

        #[test]
        fn stacked_each_card_keeps_only_its_own_hud() {
            for side in [HudSide::Left, HudSide::Right] {
                let stacked = config(side, side, true, true);
                let x = if side == HudSide::Left { 21 } else { 1900 };
                // Volume's upper card, brightness's lower one, the gap between.
                for (cursor, volume, brightness) in [
                    ((x, 400), true, false),
                    ((x, 650), false, true),
                    ((x, 540), false, false),
                ] {
                    let keeps = |hud: Hud| {
                        let card = over_card(stacked, hud, cursor, MONITOR, 1.0);
                        keeps_hover(hud, false, true, card, false)
                    };
                    assert_eq!(keeps(Hud::Volume), volume, "{side:?} {cursor:?}");
                    assert_eq!(keeps(Hud::Brightness), brightness, "{side:?} {cursor:?}");
                }
            }
        }

        #[test]
        fn opposite_edges_each_card_keeps_its_own_hud() {
            let default = HudConfig::DEFAULT;
            // Brightness's centred card on the right, volume's on the left.
            let keeps = |hud: Hud, cursor: (i32, i32)| {
                let card = over_card(default, hud, cursor, MONITOR, 1.0);
                keeps_hover(hud, false, true, card, false)
            };
            assert!(keeps(Hud::Brightness, (1900, 540)));
            assert!(!keeps(Hud::Volume, (1900, 540)));
            assert!(keeps(Hud::Volume, (21, 540)));
            assert!(!keeps(Hud::Brightness, (21, 540)));
        }

        #[test]
        fn both_hovers_start_and_end_as_one_event_each() {
            // Reaching a stacked shared edge: one start per HUD, volume first.
            assert_eq!(
                ordered_hover_transitions((Some(false), Some(false)), (true, true)),
                [Some((Hud::Volume, true)), Some((Hud::Brightness, true))]
            );
            // Staying there sends nothing more, so no timer is reset.
            assert_eq!(
                ordered_hover_transitions((Some(true), Some(true)), (true, true)),
                [None, None]
            );
            // Onto the volume card, which keeps volume's hover: brightness ends alone.
            assert_eq!(
                ordered_hover_transitions((Some(true), Some(true)), (true, false)),
                [Some((Hud::Brightness, false)), None]
            );
            // Leaving the edge: each ends once.
            assert_eq!(
                ordered_hover_transitions((Some(true), Some(true)), (false, false)),
                [Some((Hud::Volume, false)), Some((Hud::Brightness, false))]
            );
        }

        #[test]
        fn edge_hits_stay_on_the_monitor() {
            let shared_left = config(HudSide::Left, HudSide::Left, true, true);
            let shared_right = config(HudSide::Right, HudSide::Right, true, true);
            // Neighbouring monitors on either side of the primary.
            assert_eq!(
                edge_hits(shared_left, (-1, 540), PRIMARY, false),
                (false, false)
            );
            assert_eq!(
                edge_hits(shared_right, (1921, 540), PRIMARY, false),
                (false, false)
            );
            // The last row and column are on the monitor; the next ones are not.
            assert_eq!(
                edge_hits(shared_left, (0, 0), PRIMARY, false),
                (true, false)
            );
            assert_eq!(
                edge_hits(shared_right, (1919, 1079), PRIMARY, false),
                (true, false)
            );
            assert_eq!(
                edge_hits(shared_right, (1920, 1080), PRIMARY, false),
                (false, false)
            );
            // A primary monitor in negative virtual-desktop coordinates.
            let negative = (-1920, -200, 1920, 1080);
            let swapped = config(HudSide::Right, HudSide::Left, true, true);
            assert_eq!(
                edge_hits(swapped, (-1920, 300), negative, false),
                (false, true)
            );
            assert_eq!(
                edge_hits(swapped, (-1, 300), negative, false),
                (true, false)
            );
            assert_eq!(
                edge_hits(swapped, (-1921, 300), negative, false),
                (false, false)
            );
            assert_eq!(
                edge_hits(swapped, (1, 300), negative, false),
                (false, false)
            );
        }

        #[test]
        fn ownership_moving_to_volume_ends_brightness_first() {
            // Both HUDs on the left; brightness owned the edge while volume's
            // edge hover was off. Turning it on hands the edge to volume.
            let before = config(HudSide::Left, HudSide::Left, false, true);
            let after = config(HudSide::Left, HudSide::Left, true, true);
            let previous = edge_hits(before, AT_LEFT, PRIMARY, false);
            assert_eq!(previous, (false, true));
            let next = edge_hits(after, AT_LEFT, PRIMARY, false);
            assert_eq!(
                ordered_hover_transitions((Some(previous.0), Some(previous.1)), next),
                [Some((Hud::Brightness, false)), Some((Hud::Volume, true))]
            );
        }

        #[test]
        fn leaving_the_mixer_minds_the_volume_side() {
            // An open mixer against the left edge, vertically centred.
            let mixer = (0, 442, 250, 196);
            let left = config(HudSide::Left, HudSide::Right, true, true);
            let right = config(HudSide::Right, HudSide::Right, true, true);
            let monitor = Some(PRIMARY);
            // On the mixer it never closes, whichever side volume is on.
            for config in [left, right] {
                assert!(!left_the_mixer(config, mixer, (100, 540), monitor));
            }
            // Volume on the left: its edge keeps the hover, the right doesn't.
            assert!(!left_the_mixer(left, mixer, (0, 100), monitor));
            assert!(left_the_mixer(left, mixer, AT_RIGHT, monitor));
            // Moved to the right while the mixer is open: the right edge keeps
            // the hover and the left one no longer does.
            assert!(!left_the_mixer(right, mixer, AT_RIGHT, monitor));
            assert!(left_the_mixer(right, mixer, (0, 100), monitor));
            // Off both the mixer and the edge, it closes on either side.
            assert!(left_the_mixer(left, mixer, MIDDLE, monitor));
            assert!(left_the_mixer(right, mixer, MIDDLE, monitor));
        }

        #[test]
        fn leaving_the_mixer_minds_the_monitor() {
            let mixer = (0, 442, 250, 196);
            let left = config(HudSide::Left, HudSide::Right, true, true);
            let right = config(HudSide::Right, HudSide::Right, true, true);
            // A neighbouring monitor is not the volume HUD's edge.
            assert!(left_the_mixer(left, mixer, (-5, 540), Some(PRIMARY)));
            assert!(left_the_mixer(right, mixer, (1925, 540), Some(PRIMARY)));
            // Negative virtual-desktop coordinates.
            let negative = (-1920, -200, 1920, 1080);
            let off_mixer = (-1, 0, 1, 1);
            assert!(!left_the_mixer(right, off_mixer, (-1, 300), Some(negative)));
            assert!(left_the_mixer(right, off_mixer, (5, 300), Some(negative)));
            // Without a monitor only the mixer counts, as before.
            assert!(left_the_mixer(left, mixer, (0, 100), None));
            assert!(!left_the_mixer(left, mixer, (100, 540), None));
        }

        #[test]
        fn stored_hover_states_read_back() {
            assert_eq!(reported(-1), None);
            assert_eq!(reported(0), Some(false));
            assert_eq!(reported(1), Some(true));
            assert_eq!(reported(2), None);
        }

        // These use a local cell: the global one is shared with every test
        // that saves settings, so asserting on it would be racy.
        #[test]
        fn a_new_cell_holds_the_default_layout() {
            let cell = AtomicU8::new(HudConfig::DEFAULT.to_bits());
            assert_eq!(load_config(&cell), HudConfig::DEFAULT);
        }

        #[test]
        fn storing_reports_only_real_changes() {
            let cell = AtomicU8::new(HudConfig::DEFAULT.to_bits());
            assert!(!store_config(&cell, HudConfig::DEFAULT));
            let moved = HudConfig {
                volume_side: HudSide::Right,
                ..HudConfig::DEFAULT
            };
            assert!(store_config(&cell, moved));
            assert_eq!(load_config(&cell), moved);
            assert!(!store_config(&cell, moved));
            assert!(store_config(&cell, HudConfig::DEFAULT));
            assert_eq!(load_config(&cell), HudConfig::DEFAULT);
        }

        #[test]
        fn every_config_survives_a_store_and_load() {
            let cell = AtomicU8::new(0);
            for config in every_config() {
                store_config(&cell, config);
                assert_eq!(load_config(&cell), config);
            }
        }

        #[test]
        fn unrelated_settings_do_not_change_the_published_config() {
            let cell = AtomicU8::new(HudConfig::DEFAULT.to_bits());
            let unrelated = settings(&[
                ("bloom-scale", json!("1.25")),
                ("bloom-dock-enabled", json!("false")),
            ]);
            assert!(!store_config(&cell, HudConfig::from_settings(&unrelated)));
        }

        #[test]
        fn concurrent_stores_never_publish_a_mixed_config() {
            // Two writers alternate between configs that differ in every
            // field; a reader must only ever see one of them whole.
            let a = HudConfig::DEFAULT;
            let b = HudConfig::from_bits(!a.to_bits() & 0b11_1111);
            let cell = std::sync::Arc::new(AtomicU8::new(a.to_bits()));
            let writers: Vec<_> = [a, b]
                .into_iter()
                .map(|config| {
                    let cell = cell.clone();
                    std::thread::spawn(move || {
                        for _ in 0..10_000 {
                            store_config(&cell, config);
                        }
                    })
                })
                .collect();
            for _ in 0..10_000 {
                let seen = load_config(&cell);
                assert!(seen == a || seen == b, "{seen:?}");
            }
            for writer in writers {
                writer.join().unwrap();
            }
        }
    }
}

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
}

/// Takes the published HUD config for this cursor-worker frame. When it
/// differs from the last one applied, the hover grace from the old edges is
/// dropped, so a hover that no longer applies ends this frame rather than
/// 500 ms later.
fn apply_hud_config() -> hud::HudConfig {
    let config = hud::current();
    if hud::store_config(&MH_APPLIED_HUD_CONFIG, config) {
        MH_VOLUME_EXPIRY_MS.store(0, Ordering::Relaxed);
        MH_BRIGHTNESS_EXPIRY_MS.store(0, Ordering::Relaxed);
    }
    config
}

/// Whether the volume and brightness HUDs need this frame although the pointer
/// did not move: one of them is open, or a published HUD config hasn't been
/// applied yet. (A publish whose wake found the worker's channel already full
/// has no happens-before edge to the frame that queued signal starts.) With
/// neither, a pointer at rest must not open one, as when a fullscreen app ends
/// with the pointer parked at that edge.
fn huds_need_frame() -> bool {
    hud::current().to_bits() != MH_APPLIED_HUD_CONFIG.load(Ordering::Relaxed)
        || MH_VOLUME_EDGE_HOVER.load(Ordering::Relaxed) != 0
        || MH_BRIGHTNESS_EDGE_HOVER.load(Ordering::Relaxed) != 0
}

fn hud_hover_state(hud: hud::Hud) -> &'static AtomicI32 {
    match hud {
        hud::Hud::Volume => &MH_VOLUME_EDGE_HOVER,
        hud::Hud::Brightness => &MH_BRIGHTNESS_EDGE_HOVER,
    }
}

/// Ends both HUD edge hovers at once: tells the frontend and clears the
/// expiries, so no HUD stays open after the hover that opened it is gone.
fn end_hud_edge_hovers(app_handle: &AppHandle) {
    let previous = (
        hud::reported(MH_VOLUME_EDGE_HOVER.load(Ordering::Relaxed)),
        hud::reported(MH_BRIGHTNESS_EDGE_HOVER.load(Ordering::Relaxed)),
    );
    MH_VOLUME_EXPIRY_MS.store(0, Ordering::Relaxed);
    MH_BRIGHTNESS_EXPIRY_MS.store(0, Ordering::Relaxed);
    for (which, hovered) in hud::ordered_hover_transitions(previous, (false, false))
        .into_iter()
        .flatten()
    {
        let _ = app_handle.emit(which.hover_event(), hovered);
        hud_hover_state(which).store(i32::from(hovered), Ordering::Relaxed);
    }
}

/// One of the handles in state.rs, once its window exists.
fn bloom_window(handle: &AtomicIsize) -> Option<HWND> {
    let raw = handle.load(Ordering::Relaxed);
    (raw != 0).then_some(HWND(raw as *mut _))
}

fn dpi_scale(dpi: u32) -> f64 {
    // 0 for a window that is gone.
    if dpi == 0 {
        1.0
    } else {
        f64::from(dpi) / 96.0
    }
}

/// The scale of the monitor `hwnd` is on, the same `Window::scale_factor` gives.
fn window_scale(hwnd: HWND) -> f64 {
    dpi_scale(unsafe { windows::Win32::UI::HiDpi::GetDpiForWindow(hwnd) })
}

/// The primary monitor's bounds in physical pixels, and its scale.
fn primary_monitor() -> Option<(hud::MonitorRect, f64)> {
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTOPRIMARY,
    };
    use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let (mut dpi, mut dpi_y) = (0, 0);
    unsafe {
        // The primary monitor's corner is the origin of the desktop.
        let monitor = MonitorFromPoint(Default::default(), MONITOR_DEFAULTTOPRIMARY);
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return None;
        }
        let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
    }
    let area = info.rcMonitor;
    let bounds = (
        area.left,
        area.top,
        area.right - area.left,
        area.bottom - area.top,
    );
    Some((bounds, dpi_scale(dpi)))
}

/// Physical bounds `(x, y, width, height)` of the expanded per-app volume
/// mixer (notch + panel), if it is open. The frontend reports the card in
/// overlay CSS pixels; scale and monitor offset convert it to virtual-desktop
/// coordinates.
fn volume_mixer_physical_rect() -> Option<(i32, i32, i32, i32)> {
    let (x, y, width, height) = (*crate::state::VOLUME_MIXER_RECT.lock().ok()?)?;
    let (monitor, monitor_scale) = primary_monitor()?;
    let scale = crate::state::webview_scale("overlay", monitor_scale);
    Some((
        monitor.0 + (x * scale) as i32,
        monitor.1 + (y * scale) as i32,
        (width * scale) as i32,
        (height * scale) as i32,
    ))
}

/// The primary monitor `(x, y, width, height)` in physical px and the
/// overlay's scale (its webview pixel ratio times `bloom-scale`): the
/// geometry the HUD slots are laid out and hit-tested with, as the overlay
/// reads it too (see `hudStackFits` in hudSide.ts).
fn overlay_hud_geometry(app_handle: &AppHandle) -> Option<(hud::MonitorRect, f64)> {
    let (monitor, monitor_scale) = primary_monitor()?;
    let scale = crate::state::webview_scale("overlay", monitor_scale)
        * crate::utils::get_bloom_scale(app_handle);
    Some((monitor, scale))
}

/// Once the pointer is off the open mixer (and off the volume HUD's edge, read
/// each time, so moving the HUD while the mixer is open counts at once) its hover
/// ends without the usual grace: the mixer covers a good part of the screen.
fn drop_left_mixer_grace(cursor: windows::Win32::Foundation::POINT) {
    let point = (cursor.x, cursor.y);
    if volume_mixer_physical_rect().is_some_and(|mixer| {
        let monitor = primary_monitor().map(|(monitor, _)| monitor);
        hud::left_the_mixer(hud::current(), mixer, point, monitor)
    }) {
        MH_VOLUME_EXPIRY_MS.store(0, Ordering::Relaxed);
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

fn apply_capture_ui_state(app: &AppHandle, active: bool) {
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    if active && DOCK_SHELL_INTERACTION.swap(false, Ordering::Relaxed) {
        let _ = app.emit_to("dock", "dock-shell-interaction", false);
    }
    if active {
        DOCK_START_PRESS_MS.store(0, Ordering::Relaxed);
    }
    if let Some(main_win) = app.get_webview_window("main") {
        if active {
            if let Ok(hwnd) = main_win.hwnd() {
                set_click_through(hwnd, true);
            }
            let _ = main_win.hide();
        } else {
            let _ = main_win.show();
            reconcile_main_appbar(app);
        }
    }
    if active {
        if let Some(hwnd) = app.get_webview_window("dock").and_then(|w| w.hwnd().ok()) {
            set_click_through(hwnd, true);
        }
        if let Some(hwnd) = app
            .get_webview_window("overlay")
            .and_then(|w| w.hwnd().ok())
        {
            set_click_through(hwnd, true);
        }
    }
    // Force the mouse hook to re-evaluate hit-testing on the next move.
    MH_LAST_MAIN_IGNORE.store(-1, Ordering::Relaxed);
    MH_LAST_DOCK_IGNORE.store(-1, Ordering::Relaxed);
    MH_LAST_OV_IGNORE.store(-1, Ordering::Relaxed);
    // Cancel any pending top/bottom-edge dwell so they cannot arm while Bloom
    // is click-through for the capture tool.
    MH_TOP_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
    MH_TOP_EDGE_ARMED.store(false, Ordering::Relaxed);
    MH_DOCK_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
    MH_DOCK_EDGE_ARMED.store(false, Ordering::Relaxed);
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
            while !SHUTTING_DOWN.load(Ordering::Relaxed) {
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
                // Not in every frame: a pointer that slips off the mixer for an
                // instant keeps it open.
                if last_mixer_check.elapsed() >= IDLE_POLL {
                    drop_left_mixer_grace(cursor);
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
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            if message.message == WM_TIMER && message.wParam.0 == timer {
                if SHUTTING_DOWN.load(Ordering::Relaxed) {
                    break;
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

/// True when the cursor sits inside the top-edge hot band on the primary
/// monitor. Shared by the dwell gate and top-edge hit-testing continuity.
fn in_top_edge_band(cursor: windows::Win32::Foundation::POINT, scale: f64) -> bool {
    primary_monitor().is_some_and(|(monitor, _)| {
        in_monitor_edge_band(
            cursor.x,
            cursor.y,
            monitor,
            ScreenEdge::Top,
            (TOP_EDGE_BAND_PX * scale) as i32,
        )
    })
}

#[derive(Clone, Copy)]
enum ScreenEdge {
    Left,
    Right,
    Top,
    Bottom,
}

/// True when `(x, y)` is inside the monitor `(mx, my, mw, mh)` and within
/// `band` px of `edge`. Bounding by the whole monitor keeps a neighbouring
/// monitor (e.g. one placed left of the primary) from counting as the edge.
fn in_monitor_edge_band(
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

/// True once the cursor has stayed inside the top band long enough to count as
/// a deliberate reveal. Mere contact does not arm: a pass through the top strip
/// on the way to a maximized window's tab/title-bar controls must not peek the
/// notch. Leaving the band disarms and restarts the clock.
///
/// The mouse hook only fires on movement, so the cursor worker also calls this
/// while a dwell is pending so it can complete on a stationary cursor.
fn top_edge_armed_for(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
    scale: f64,
) -> bool {
    if !in_top_edge_band(cursor, scale) {
        MH_TOP_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
        MH_TOP_EDGE_ARMED.store(false, Ordering::Relaxed);
        return false;
    }
    if MH_TOP_EDGE_ARMED.load(Ordering::Relaxed) {
        return true;
    }
    let dwell_ms = top_edge_dwell_ms(app_handle);
    if dwell_ms <= 0 {
        MH_TOP_EDGE_ARMED.store(true, Ordering::Relaxed);
        return true;
    }
    let enter = MH_TOP_EDGE_ENTER_MS.load(Ordering::Relaxed);
    if enter == 0 {
        MH_TOP_EDGE_ENTER_MS.store(now, Ordering::Relaxed);
        return false;
    }
    if now - enter >= dwell_ms {
        MH_TOP_EDGE_ARMED.store(true, Ordering::Relaxed);
        return true;
    }
    false
}

/// Hover + click-through state for the notch window. Returns whether it has to be
/// asked again soon even if the pointer stays put: a dwell or a hover's grace is
/// running.
fn update_main_interaction(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
    fg_fs: bool,
) -> bool {
    let Some(hwnd) = bloom_window(&MAIN_HWND) else {
        return false;
    };
    // The search opens over a fullscreen app too. While the notch has the
    // keyboard it takes the mouse as well.
    let has_keyboard =
        unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() } == hwnd;
    if fg_fs && !has_keyboard {
        // Fullscreen foreground app or capture overlay: Bloom steps aside and
        // any pending top-edge dwell is dropped.
        MH_TOP_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
        MH_TOP_EDGE_ARMED.store(false, Ordering::Relaxed);
        if MH_LAST_MAIN_IGNORE.swap(1, Ordering::Relaxed) != 1 {
            re_assert_topmost(hwnd);
        }
        set_click_through(hwnd, true);
        if MH_LAST_TOP_EDGE_HOVER.swap(0, Ordering::Relaxed) != 0 {
            let _ = app_handle.emit("notch-edge-hover", false);
        }
        // Bloom is fully click-through here, so the webview cannot clear its
        // own hover state; do it for it.
        if NOTCH_IS_HOVERED.swap(false, Ordering::Relaxed) {
            let _ = app_handle.emit("notch-pointer-left", ());
        }
        return false;
    }

    if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
        return false;
    }

    let in_notch_hover = NOTCH_IS_HOVERED.load(Ordering::Relaxed);
    let monitor_scale = window_scale(hwnd);
    // CSS-pixel rects must use the webview ratio (which includes Windows text
    // scaling); the physical edge bands below use the monitor DPI.
    let scale = crate::state::webview_scale("main", monitor_scale);
    // The top-edge reveal exists only to bring a hidden notch on screen: it is
    // dwell-gated, and fixed mode (always visible) skips it entirely. This is
    // about showing the notch — the hit-testing continuity below is separate
    // and must stay immediate.
    let edge_armed = if notch_mode_reserves_work_area(
        get_setting_str(app_handle, "bloom-notch-mode").as_deref(),
    ) {
        MH_TOP_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
        MH_TOP_EDGE_ARMED.store(false, Ordering::Relaxed);
        false
    } else {
        top_edge_armed_for(app_handle, cursor, now, monitor_scale)
    };

    let mut is_notch_hovered = false;
    if edge_armed || in_notch_hover {
        is_notch_hovered = true;
        MH_TOPBAR_EXPIRY_MS.store(now + 500, Ordering::Relaxed);
    }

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
    let main_rect_val = MAIN_WINDOW_RECT.lock().ok().and_then(|g| *g);

    if let Some((win_pos, _)) = main_rect_val {
        if let Ok(region) = NOTCH_RECT.try_lock() {
            if let Some(r) = *region {
                let pad_x = (20.0 * scale) as i32;
                let pad_y_bottom = (5.0 * scale) as i32;
                // Hysteresis keeps the notch interactive a little past its
                // bounds once grabbed, so removing the edge-forced
                // interactivity doesn't reintroduce boundary flicker.
                let hyst = if MH_LAST_MAIN_IGNORE.load(Ordering::Relaxed) == 0 {
                    (10.0 * scale) as i32
                } else {
                    0
                };
                let rx = win_pos.x + (r.x as f64 * scale) as i32 - pad_x - hyst;
                let rw = (r.width as f64 * scale) as i32 + (pad_x * 2) + (hyst * 2);
                let ry_top = win_pos.y;
                let ry_bottom = win_pos.y + (r.height as f64 * scale) as i32 + pad_y_bottom + hyst;

                let in_notch_rect = cursor.x >= rx
                    && cursor.x <= (rx + rw)
                    && cursor.y >= ry_top
                    && cursor.y <= ry_bottom;

                // Approaching along the top edge keeps the window interactive
                // while near the notch's horizontal span. This must stay
                // immediate (never dwell-gated): NOTCH_RECT lags the expand/
                // contract animation, and letting click-through flip mid-hover
                // makes the notch expand/contract repeatedly. It is gated on
                // the notch being on screen (or a live hover) so a hidden
                // notch still can't swallow pass-by clicks.
                let edge_pad = (60.0 * scale) as i32;
                let in_top_span = in_top_edge_band(cursor, monitor_scale)
                    && cursor.x >= rx - edge_pad
                    && cursor.x <= rx + rw + edge_pad;

                let notch_visible = NOTCH_IS_VISIBLE.load(Ordering::Relaxed);
                let hover_active =
                    is_notch_hovered || now < MH_TOPBAR_EXPIRY_MS.load(Ordering::Relaxed);
                if (notch_visible || hover_active) && (in_notch_rect || in_top_span) {
                    is_click_interactive = true;
                }

                // A held left button means a possible OS drag: OLE cannot
                // hit-test a click-through window, so force interactivity over
                // the notch or the drop target is unreachable.
                if drag_held && (in_notch_rect || in_top_span) {
                    is_click_interactive = true;
                }
            }
        }
    }

    let final_notch_hover = is_notch_hovered || now < MH_TOPBAR_EXPIRY_MS.load(Ordering::Relaxed);
    let prev = MH_LAST_TOP_EDGE_HOVER.load(Ordering::Relaxed);
    let new_val = if final_notch_hover { 1 } else { 0 };
    if prev != new_val {
        let _ = app_handle.emit("notch-edge-hover", final_notch_hover);
        MH_LAST_TOP_EDGE_HOVER.store(new_val, Ordering::Relaxed);
    }

    // An open dock menu no longer makes the notch take clicks: a press outside
    // the menu is caught by the mouse hook instead (see mouse_hook_proc).
    let final_ignore = !is_click_interactive;
    let prev_ignore = MH_LAST_MAIN_IGNORE.load(Ordering::Relaxed);
    let new_ignore = if final_ignore { 1 } else { 0 };
    if prev_ignore != new_ignore {
        // Z-order re-assertion is a synchronous window operation; skip it
        // while a drag may be active, where it can visibly hitch the drag.
        if !drag_held {
            re_assert_topmost(hwnd);
        }
        MH_LAST_MAIN_IGNORE.store(new_ignore, Ordering::Relaxed);
        // Once the window is click-through the webview can never receive the
        // mouseleave that would clear its hover state (it may already have
        // missed it if the pointer left in the same frame). Tell it explicitly
        // or the notch stays expanded in peek/smart mode.
        if new_ignore == 1 && NOTCH_IS_HOVERED.swap(false, Ordering::Relaxed) {
            let _ = app_handle.emit("notch-pointer-left", ());
        }
    }
    // Applied on every update, not only on a change: it writes only when the
    // window's actual style differs, so it also repairs a style that tao
    // rewrote behind the cache's back.
    set_click_through(hwnd, final_ignore);

    let dwelling = MH_TOP_EDGE_ENTER_MS.load(Ordering::Relaxed) != 0
        && !MH_TOP_EDGE_ARMED.load(Ordering::Relaxed);
    dwelling || (final_notch_hover && !is_notch_hovered)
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
/// dock. Leaving the band disarms and restarts the clock.
///
/// The mouse hook only fires on movement, so the cursor worker also calls this
/// while a dwell is pending so it can complete on a stationary cursor.
fn dock_edge_armed_for(app_handle: &AppHandle, in_band: bool, now: i64) -> bool {
    if !in_band {
        MH_DOCK_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
        MH_DOCK_EDGE_ARMED.store(false, Ordering::Relaxed);
        return false;
    }
    if MH_DOCK_EDGE_ARMED.load(Ordering::Relaxed) {
        return true;
    }
    let dwell_ms = dock_edge_dwell_ms(app_handle);
    if dwell_ms <= 0 {
        MH_DOCK_EDGE_ARMED.store(true, Ordering::Relaxed);
        return true;
    }
    let enter = MH_DOCK_EDGE_ENTER_MS.load(Ordering::Relaxed);
    if enter == 0 {
        MH_DOCK_EDGE_ENTER_MS.store(now, Ordering::Relaxed);
        return false;
    }
    if now - enter >= dwell_ms {
        MH_DOCK_EDGE_ARMED.store(true, Ordering::Relaxed);
        return true;
    }
    false
}

/// Hover + click-through state for the dock window. Returns whether it has to be
/// asked again soon even if the pointer stays put, as for the notch.
fn update_dock_interaction(
    app_handle: &AppHandle,
    cursor: windows::Win32::Foundation::POINT,
    now: i64,
    fg_fs: bool,
) -> bool {
    let Some(hwnd) = bloom_window(&DOCK_HWND) else {
        return false;
    };
    if fg_fs && !DOCK_SHELL_INTERACTION.load(Ordering::Relaxed) {
        // Fullscreen foreground app or capture overlay: the dock must not
        // intercept input (e.g. a Snipping Tool selection ending at the
        // bottom edge), so keep it click-through.
        MH_DOCK_EDGE_ENTER_MS.store(0, Ordering::Relaxed);
        MH_DOCK_EDGE_ARMED.store(false, Ordering::Relaxed);
        set_click_through(hwnd, true);
        MH_LAST_DOCK_IGNORE.store(1, Ordering::Relaxed);
        if MH_LAST_EDGE_HOVER.swap(0, Ordering::Relaxed) != 0 {
            let _ = app_handle.emit("dock-edge-hover", false);
        }
        return false;
    }

    if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
        return false;
    }
    let monitor_scale = window_scale(hwnd);

    let mut is_click_interactive = false;
    let mut is_hovered = false;
    let mut dock_span: Option<(i32, i32)> = None;

    let dock_rect_val = DOCK_WINDOW_RECT.lock().ok().and_then(|g| *g);

    if let Some((win_pos, win_size)) = dock_rect_val {
        let in_window = cursor.x >= win_pos.x
            && cursor.x <= (win_pos.x + win_size.width as i32)
            && cursor.y >= win_pos.y
            && cursor.y <= (win_pos.y + win_size.height as i32);

        if in_window {
            if let Ok(region) = DOCK_RECT.try_lock() {
                if let Some(r) = *region {
                    let scale = crate::state::webview_scale("dock", monitor_scale);
                    let pad_x = (5.0 * scale) as i32;
                    let pad_y_top = (8.0 * scale) as i32;
                    let pad_y_bottom = (5.0 * scale) as i32;
                    // Hysteresis keeps the dock interactive a little past
                    // its bounds once grabbed, so removing the edge-forced
                    // interactivity doesn't reintroduce boundary flicker.
                    let hyst = if MH_LAST_DOCK_IGNORE.load(Ordering::Relaxed) == 0 {
                        (10.0 * scale) as i32
                    } else {
                        0
                    };
                    let rx = win_pos.x + (r.x as f64 * scale) as i32 - pad_x - hyst;
                    let ry = win_pos.y + (r.y as f64 * scale) as i32 - pad_y_top - hyst;
                    let rw = (r.width as f64 * scale) as i32 + (pad_x * 2) + (hyst * 2);
                    let rh =
                        (r.height as f64 * scale) as i32 + pad_y_top + pad_y_bottom + (hyst * 2);
                    if cursor.x >= rx
                        && cursor.x <= (rx + rw)
                        && cursor.y >= ry
                        && cursor.y <= (ry + rh)
                    {
                        is_click_interactive = true;
                    }
                    dock_span = Some((rx, rx + rw));
                }
            }

            if !is_click_interactive && MENU_IS_OPEN.load(Ordering::Relaxed) {
                if let Ok(rect) = MENU_RECT.try_lock() {
                    if let Some(r) = *rect {
                        let scale = crate::state::webview_scale("dock", monitor_scale);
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
        }
    }

    // Hot-edge detection (Bottom edge). Only a dwelled (armed) edge, a dock
    // hover, or a recent hover reveals the dock — a pass through the band does
    // not.
    let in_dock_hover = DOCK_IS_HOVERED.load(Ordering::Relaxed);
    let at_bottom_edge = primary_monitor().is_some_and(|(monitor, _)| {
        in_monitor_edge_band(
            cursor.x,
            cursor.y,
            monitor,
            ScreenEdge::Bottom,
            (BOTTOM_EDGE_BAND_PX * monitor_scale) as i32,
        )
    });
    let edge_armed = dock_edge_armed_for(app_handle, at_bottom_edge, now)
        && dock_edge_reveals(get_setting_str(app_handle, "bloom-focus-mode").as_deref());

    if edge_armed || in_dock_hover {
        is_hovered = true;
        MH_DOCK_EXPIRY_MS.store(now + 500, Ordering::Relaxed);
    }

    // Approaching along the bottom edge keeps the dock interactive while near
    // its horizontal span, so the reveal can't be clicked through mid-animation.
    // Only an armed edge may claim the strip; the corners and a mere pass stay
    // click-through.
    if at_bottom_edge && edge_armed {
        if let Some((span_left, span_right)) = dock_span {
            let edge_pad = (60.0 * monitor_scale) as i32;
            if cursor.x >= span_left - edge_pad && cursor.x <= span_right + edge_pad {
                is_click_interactive = true;
            }
        }
    }

    let final_dock_hover = is_hovered || now < MH_DOCK_EXPIRY_MS.load(Ordering::Relaxed);
    let prev = MH_LAST_EDGE_HOVER.load(Ordering::Relaxed);
    let new_val = if final_dock_hover { 1 } else { 0 };
    if prev != new_val {
        let _ = app_handle.emit("dock-edge-hover", final_dock_hover);
        MH_LAST_EDGE_HOVER.store(new_val, Ordering::Relaxed);
    }

    // An open menu or popup takes clicks only over itself (MENU_RECT above);
    // a press anywhere else closes it through the mouse hook.
    let should_ignore = !is_click_interactive;
    let prev_ignore = MH_LAST_DOCK_IGNORE.load(Ordering::Relaxed);
    let new_ignore = if should_ignore { 1 } else { 0 };
    if prev_ignore != new_ignore {
        re_assert_topmost(hwnd);
        MH_LAST_DOCK_IGNORE.store(new_ignore, Ordering::Relaxed);
    }
    // Every update, as for the notch: writes only when the style differs, and
    // repairs a style tao rewrote.
    set_click_through(hwnd, should_ignore);

    let dwelling = MH_DOCK_EDGE_ENTER_MS.load(Ordering::Relaxed) != 0
        && !MH_DOCK_EDGE_ARMED.load(Ordering::Relaxed);
    dwelling || (final_dock_hover && !is_hovered)
}

/// Dock and notch, without the HUDs: all there is to look at while the pointer
/// rests. Returns whether either has to be asked again soon.
fn process_edges(app_handle: &AppHandle, cursor: windows::Win32::Foundation::POINT) -> bool {
    if CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) || SHUTTING_DOWN.load(Ordering::Relaxed) {
        return false;
    }
    let now = now_ms();
    let fg_fs = CURRENT_FOREGROUND_FULLSCREEN.load(Ordering::Relaxed);
    let dock = update_dock_interaction(app_handle, cursor, now, fg_fs);
    let notch = update_main_interaction(app_handle, cursor, now, fg_fs);
    dock || notch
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
        START_OPEN_AT_PRESS.store(crate::commands::is_start_menu_open(), Ordering::Relaxed);
    }
    if code >= 0 && wparam.0 == WM_RBUTTONDOWN as usize {
        let point = (*(lparam.0 as *const MSLLHOOKSTRUCT)).pt;
        let start_press = dock_takes_press(point) && crate::commands::is_start_menu_open();
        DOCK_START_PRESS_MS.store(if start_press { now_ms() } else { 0 }, Ordering::Relaxed);
    }
    // A dock menu or the Add App popup closes when you press outside it. The
    // dock window's region keeps it from catching that press, so the dock
    // can't see it; tell it here. The flag is cleared now, so it can't be left
    // set even if the dock webview never answers.
    if code >= 0
        && (wparam.0 == WM_LBUTTONDOWN as usize || wparam.0 == WM_RBUTTONDOWN as usize)
        && MENU_IS_OPEN.load(Ordering::Relaxed)
    {
        let point = (*(lparam.0 as *const MSLLHOOKSTRUCT)).pt;
        if !dock_takes_press(point) {
            MENU_IS_OPEN.store(false, Ordering::Relaxed);
            if let Some(app) = WINDOW_CHANGE_APP_HANDLE.get().cloned() {
                // Off the hook thread: a low-level hook must return quickly.
                std::thread::spawn(move || {
                    let _ = app.emit("dock-dismiss-menu", ());
                });
            }
        }
    }
    CallNextHookEx(None, code, wparam, lparam)
}

/// Whether the dock window takes a press at `point`: it isn't click-through
/// and the point is inside its window region. Such a press reaches the dock,
/// which closes its menus itself.
unsafe fn dock_takes_press(point: windows::Win32::Foundation::POINT) -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{CreateRectRgn, DeleteObject, GetWindowRgn, PtInRegion};
    use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;

    let hwnd = HWND(DOCK_HWND.load(Ordering::Relaxed) as *mut _);
    if hwnd.0.is_null() || GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TRANSPARENT.0 != 0 {
        return false;
    }
    let mut bounds = RECT::default();
    if GetWindowRect(hwnd, &mut bounds).is_err() {
        return false;
    }
    let region = CreateRectRgn(0, 0, 0, 0);
    // No region yet means the whole window.
    let inside = if GetWindowRgn(hwnd, region).0 == 0 {
        point.x >= bounds.left
            && point.x < bounds.right
            && point.y >= bounds.top
            && point.y < bounds.bottom
    } else {
        PtInRegion(region, point.x - bounds.left, point.y - bounds.top).as_bool()
    };
    let _ = DeleteObject(region.into());
    inside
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
    {
        // While a capture UI (Snipping Tool) is up, Bloom is fully
        // click-through and skipped entirely so the tool owns the screen.
        if CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) {
            if let Some(hwnd) = bloom_window(&MAIN_HWND) {
                set_click_through(hwnd, true);
            }
            MH_LAST_MAIN_IGNORE.store(1, Ordering::Relaxed);
            if let Some(hwnd) = bloom_window(&DOCK_HWND) {
                set_click_through(hwnd, true);
            }
            MH_LAST_DOCK_IGNORE.store(1, Ordering::Relaxed);
            if MH_LAST_OV_IGNORE.swap(1, Ordering::Relaxed) != 1 {
                if let Some(hwnd) = bloom_window(&OVERLAY_HWND) {
                    set_click_through(hwnd, true);
                }
            }
            if MH_LAST_EDGE_HOVER.swap(0, Ordering::Relaxed) != 0 {
                let _ = app_handle.emit("dock-edge-hover", false);
            }
            if MH_LAST_TOP_EDGE_HOVER.swap(0, Ordering::Relaxed) != 0 {
                let _ = app_handle.emit("notch-edge-hover", false);
            }
            // The volume and brightness HUDs must close too: this branch skips
            // the code that ends their edge hovers, so they would stay open.
            end_hud_edge_hovers(app_handle);
            return false;
        }

        let fg_fs = CURRENT_FOREGROUND_FULLSCREEN.load(Ordering::Relaxed);

        // --- Dock Interaction ---
        let dock_pending = update_dock_interaction(app_handle, cursor, now, fg_fs);

        // --- Main (TopBar) Interaction ---
        let notch_pending = update_main_interaction(app_handle, cursor, now, fg_fs);

        // Expanded per-app volume mixer (if open) — the reported rect covers
        // the notch plus panel, so it keeps the card alive and clickable.
        let point = (cursor.x, cursor.y);
        let mixer_rect = volume_mixer_physical_rect();
        let in_mixer = mixer_rect.is_some_and(|rect| hud::rect_contains(rect, point));

        // --- Volume and Brightness HUD edges ---
        // Each HUD hovers from the edge it sits on, when it claims that edge
        // (see `hud::edge_claims`): stacked on a shared edge, both do. A
        // fullscreen app ends both hovers.
        let edge_monitor = primary_monitor().filter(|_| !fg_fs);
        let mut hud_pending = false;
        let next_hover = if let Some((edge_monitor, _)) = edge_monitor {
            // Whether the pair stacks only matters with both HUDs able to
            // claim one shared edge, and only once the cursor is at it; then
            // it comes from the geometry the slots are hit-tested with.
            let stacked = hud_config.volume_side == hud_config.brightness_side
                && hud_config.edge_trigger(hud::Hud::Volume)
                && hud_config.edge_trigger(hud::Hud::Brightness)
                && hud::at_side_edge(point, edge_monitor, hud_config.volume_side)
                && overlay_hud_geometry(app_handle)
                    .is_some_and(|(monitor, scale)| hud::stacked(hud_config, monitor.3, scale));
            let (volume_edge, brightness_edge) =
                hud::edge_hits(hud_config, point, edge_monitor, stacked);

            // Each HUD's hover also holds while the cursor is on its own card
            // in its slot (see `hud::keeps_hover`): volume's upper and
            // brightness's lower one when they stack. The card is only looked
            // up while that hover is going and the edge alone doesn't hold it.
            let on_own_card = |hud: hud::Hud| {
                overlay_hud_geometry(app_handle).is_some_and(|(monitor, scale)| {
                    hud::over_card(hud_config, hud, point, monitor, scale)
                })
            };
            let volume_hovering = MH_VOLUME_EDGE_HOVER.load(Ordering::Relaxed) != 0;
            let volume_on_card =
                !volume_edge && !in_mixer && volume_hovering && on_own_card(hud::Hud::Volume);
            let brightness_hovering = MH_BRIGHTNESS_EDGE_HOVER.load(Ordering::Relaxed) != 0;
            let brightness_on_card =
                !brightness_edge && brightness_hovering && on_own_card(hud::Hud::Brightness);

            let volume_kept = hud::keeps_hover(
                hud::Hud::Volume,
                volume_edge,
                volume_hovering,
                volume_on_card,
                in_mixer,
            );
            if volume_kept {
                MH_VOLUME_EXPIRY_MS.store(now + 500, Ordering::Relaxed);
            }
            let brightness_kept = hud::keeps_hover(
                hud::Hud::Brightness,
                brightness_edge,
                brightness_hovering,
                brightness_on_card,
                in_mixer,
            );
            if brightness_kept {
                MH_BRIGHTNESS_EXPIRY_MS.store(now + 500, Ordering::Relaxed);
            }
            let volume = now < MH_VOLUME_EXPIRY_MS.load(Ordering::Relaxed);
            let brightness = now < MH_BRIGHTNESS_EXPIRY_MS.load(Ordering::Relaxed);
            hud_pending = (volume && !volume_kept) || (brightness && !brightness_kept);
            (volume, brightness)
        } else {
            (false, false)
        };
        let previous_hover = (
            hud::reported(MH_VOLUME_EDGE_HOVER.load(Ordering::Relaxed)),
            hud::reported(MH_BRIGHTNESS_EDGE_HOVER.load(Ordering::Relaxed)),
        );
        // Ended hovers first: an end after a start would hide the HUD that
        // just took over the edge.
        for (which, hovered) in hud::ordered_hover_transitions(previous_hover, next_hover)
            .into_iter()
            .flatten()
        {
            let _ = app_handle.emit(which.hover_event(), hovered);
            hud_hover_state(which).store(i32::from(hovered), Ordering::Relaxed);
        }

        // --- Overlay cursor passthrough ---
        if let Some(hwnd) = bloom_window(&OVERLAY_HWND) {
            if ONBOARDING_ACTIVE.load(Ordering::Relaxed) {
                // Setup owns keyboard and pointer input only inside its reported
                // window region. Do not reapply NOACTIVATE while it has focus.
                set_click_through(hwnd, false);
                MH_LAST_OV_IGNORE.store(0, Ordering::Relaxed);
            } else {
                // The overlay applies `bloom-scale` as CSS zoom, so the cards
                // are larger than 42x196 CSS px for non-default scales. Each
                // HUD's card takes input where it is drawn (see
                // `hud::over_any_card`); everywhere else clicks pass through,
                // and under a fullscreen app all of them do.
                let over_card = !fg_fs
                    && (in_mixer
                        || overlay_hud_geometry(app_handle).is_some_and(|(monitor, scale)| {
                            hud::over_any_card(hud_config, point, monitor, scale)
                        }));
                let should_ignore = !over_card;
                let new_val = i32::from(should_ignore);
                if MH_LAST_OV_IGNORE.swap(new_val, Ordering::Relaxed) != new_val {
                    re_assert_topmost(hwnd);
                }
                // Every update, as for the notch and dock.
                set_click_through(hwnd, should_ignore);
            }
        }
        dock_pending || notch_pending || hud_pending
    }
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

        if let Some(c) = INSTALLED_APPS_CACHE.get() {
            if let Ok(mut lock) = c.lock() {
                *lock = apps;
            }
        }
        IS_SCANNING.store(false, Ordering::Relaxed);
        // Pinned dock items saved under their executable's name pick up their
        // Start menu name once this list exists (see refresh_pinned_names).
        if let Some(app) = crate::state::DISPLAY_MONITOR_HANDLE.get() {
            let _ = app.emit("installed-apps-updated", ());
        }
    });
}

/// Filters out shell entries that are not real launchable apps (web links,
/// documents, protocol handlers, helpers) so the add-app list stays clean.
fn is_launchable_entry(name: &str, path: &str) -> bool {
    if name.is_empty() || name == "Unknown" || is_helper_name(name) {
        return false;
    }
    let lower = path.to_lowercase();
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

/// Companion/helper entries nobody pins: uninstallers, installers, help and
/// documentation, troubleshooters. Matched on whole words only — substring
/// matching would nuke legit names like "Helper" or "Remover".
fn is_helper_name(name: &str) -> bool {
    const HELPER_WORDS: &[&str] = &[
        "uninstall",
        "uninstaller",
        "installer",
        "setup",
        "help",
        "readme",
        "manual",
        "documentation",
        "troubleshoot",
        "troubleshooting",
        "repair",
    ];
    let lower = name.to_lowercase();
    if lower.contains("release notes") {
        return true;
    }
    lower
        .split(|c: char| !c.is_alphanumeric())
        .any(|token| HELPER_WORDS.contains(&token))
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
                if is_helper_name(&name) || name.starts_with("Install") {
                    continue;
                }

                // Keep the .lnk itself: its args identify PWAs and arguments must be
                // passed through when launching. The resolved target is stored as the
                // executable name so pinned entries still match running windows.
                let path_str = path.to_string_lossy().to_string();
                let executable =
                    crate::utils::resolve_shortcut(&path_str).and_then(|(target, _args)| {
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
                    });
                }
            } else if is_web_app_shortcut(&path, depth) {
                // Keep the .url itself: Windows opens it in the default browser
                // and reads its icon from the IconFile it names.
                let name = path.file_stem().unwrap().to_string_lossy().to_string();
                let path_str = path.to_string_lossy().to_string();
                if !is_helper_name(&name)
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
fn is_web_app_shortcut(path: &std::path::Path, depth: i32) -> bool {
    depth == 0
        && path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("url"))
}

pub fn sync_overlays(app: &AppHandle) {
    // Don't reposition while splash is playing
    if crate::state::OVERLAY_IN_SPLASH.load(Ordering::Relaxed) {
        return;
    }
    // Full-screen overlay — notches render at left/right edges via CSS
    // The window covers the entire primary monitor so it never needs repositioning
    if let Some(ov_win) = app.get_webview_window("overlay") {
        if let Ok(Some(monitor)) = ov_win.primary_monitor() {
            let size = monitor.size();
            let pos = monitor.position();
            let _ = ov_win.set_position(tauri::PhysicalPosition::new(pos.x, pos.y));
            let _ = ov_win.set_size(tauri::PhysicalSize::new(size.width, size.height));
        }
        if let Ok(hwnd) = ov_win.hwnd() {
            if !crate::state::ONBOARDING_ACTIVE.load(Ordering::Relaxed) {
                re_assert_topmost(hwnd);
            }
        }
    }
}

pub fn register_appbar(window: tauri::WebviewWindow) {
    if let Ok(Some(monitor)) = window.app_handle().primary_monitor() {
        let m_size = monitor.size();
        let m_pos = monitor.position();
        // The window can be mid-destruction during exit/restart races.
        let Ok(hwnd) = window.hwnd() else {
            return;
        };
        let scale = monitor.scale_factor();
        let bloom_scale = crate::utils::get_bloom_scale(window.app_handle());
        let ph = ((420.0 * bloom_scale) * scale) as i32;
        let pr = ((40.0 * bloom_scale) * scale) as i32; // Scale the reserved top screen space

        unsafe {
            use windows::Win32::Foundation::RECT;
            use windows::Win32::UI::Shell::{
                SHAppBarMessage, ABE_TOP, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA,
            };
            use windows::Win32::UI::WindowsAndMessaging::{
                GetWindowRect, SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOZORDER,
                WS_EX_NOACTIVATE as WS_EX_NA, WS_EX_TOOLWINDOW,
            };

            // Set styles first
            crate::utils::update_window_ex_style(hwnd, |ex| ex | WS_EX_TOOLWINDOW.0 | WS_EX_NA.0);

            let mut abd = APPBARDATA {
                cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                hWnd: hwnd,
                uCallbackMessage: 0x8041, // WM_APP + 0x41, reserved for the notch AppBar
                ..Default::default()
            };

            if !MAIN_APPBAR_REGISTERED.load(Ordering::Relaxed) {
                let _ = SHAppBarMessage(ABM_REMOVE, &mut abd);
                let registered = SHAppBarMessage(ABM_NEW, &mut abd);
                crate::diagnostics::record(
                    "main_appbar",
                    &format!("registration_result={registered}"),
                );
                if registered == 0 {
                    eprintln!("Bloom: notch AppBar registration failed");
                    return;
                }
                MAIN_APPBAR_REGISTERED.store(true, Ordering::Relaxed);
            }

            abd.uEdge = ABE_TOP;
            abd.rc = RECT {
                left: m_pos.x,
                top: m_pos.y,
                right: m_pos.x + m_size.width as i32,
                bottom: m_pos.y + pr,
            };

            SHAppBarMessage(ABM_QUERYPOS, &mut abd);
            SHAppBarMessage(ABM_SETPOS, &mut abd);

            // Use the shell-approved rect for the final position, but keep our ph height for the window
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

            // Re-assert topmost after repositioning — use re_assert_topmost instead of
            // set_always_on_top(true) to include SWP_NOACTIVATE and re-stamp WS_EX_NOACTIVATE.
            // This prevents WM_ACTIVATE from reaching WebView2, which caused bloom windows
            // to blank/hide when other windows were minimized or closed.
            re_assert_topmost(hwnd);

            if !window.is_visible().unwrap_or(false) {
                let _ = window.show();
            }
        }
    } else {
        let w = window.clone();
        tauri::async_runtime::spawn(async move {
            for _ in 0..10 {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                if let Ok(Some(_monitor)) = w.app_handle().primary_monitor() {
                    // Reconcile rather than register directly: the notch mode
                    // may have changed while waiting for the monitor.
                    reconcile_main_appbar(w.app_handle());
                    break;
                }
            }
        });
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

/// Apply a reservation decision to the main window. Callers must hold
/// `MAIN_APPBAR_LOCK`.
fn set_main_appbar_reservation(main_win: tauri::WebviewWindow, reserve: bool) {
    if reserve {
        register_appbar(main_win);
    } else if let Ok(hwnd) = main_win.hwnd() {
        // Ask the shell to remove the reservation unconditionally: the flag
        // may look clean while the shell still holds the strip.
        unregister_appbar_native(hwnd);
        MAIN_APPBAR_REGISTERED.store(false, Ordering::Relaxed);
        re_assert_topmost(hwnd);
    }
}

/// Whether the notch's 40px top strip should currently be reserved as an AppBar.
/// Only fixed mode reserves screen space; smart and peek hide the notch freely.
/// An unset mode defaults to fixed, matching SETTINGS.md and `re_register_appbars`.
fn notch_mode_reserves_work_area(mode: Option<&str>) -> bool {
    mode.map(|m| m == "fixed").unwrap_or(true)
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

/// Bring the main AppBar registration in line with the configured notch mode.
///
/// `MAIN_APPBAR_REGISTERED` can drift from the setting: a DPI/scale change used
/// to register the window unconditionally, and subsequent power/display events
/// kept re-registering it from the stale flag, leaving the work-area gap in
/// smart/peek mode until restart (issue #109). Deciding from the mode makes
/// every re-registration path self-healing.
pub fn reconcile_main_appbar(app: &AppHandle) {
    // A delayed task must not re-register an AppBar that shutdown released.
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    let _guard = lock_main_appbar();
    let mode = get_setting_str(app, "bloom-notch-mode");
    if let Some(main_win) = app.get_webview_window("main") {
        set_main_appbar_reservation(main_win, notch_mode_reserves_work_area(mode.as_deref()));
    }
}

/// Apply an explicit mode to the main AppBar. `change_notch_mode` knows the
/// target mode even when the settings cache has not caught up yet, so it cannot
/// rely on a reconcile read.
pub fn apply_main_appbar_mode(app: &AppHandle, reserve: bool) {
    let _guard = lock_main_appbar();
    if let Some(main_win) = app.get_webview_window("main") {
        set_main_appbar_reservation(main_win, reserve);
    }
}

pub fn register_dock_appbar(window: tauri::WebviewWindow) {
    register_dock_appbar_inner(window, 0);
}

static DOCK_APPBAR_LOCK: Mutex<()> = Mutex::new(());

fn lock_dock_appbar() -> std::sync::MutexGuard<'static, ()> {
    DOCK_APPBAR_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn disable_dock_appbar(window: tauri::WebviewWindow) {
    let _guard = lock_dock_appbar();
    let _ = window.hide();
    if let Ok(hwnd) = window.hwnd() {
        unregister_appbar_native(hwnd);
    }
    DOCK_APPBAR_REGISTERED.store(false, Ordering::Relaxed);
}

fn register_dock_appbar_inner(window: tauri::WebviewWindow, attempt: i32) {
    // A delayed retry must not re-register an AppBar that shutdown released.
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    // Registration retries may outlive a settings change that disabled the dock.
    if !crate::utils::dock_enabled() {
        return;
    }
    if let Ok(Some(monitor)) = window.app_handle().primary_monitor() {
        let m_size = monitor.size();
        let m_pos = monitor.position();
        let Ok(hwnd) = window.hwnd() else {
            return;
        };
        let scale = monitor.scale_factor();
        let bloom_scale = crate::utils::get_bloom_scale(window.app_handle());

        // ph = full physical window height. outer_size() can return 0 before the
        // window has rendered. Never guess a value — bail and let the retry wrapper handle it.
        let ph = window.outer_size().map(|s| s.height as i32).unwrap_or(0);
        if ph <= 0 {
            if attempt < 10 {
                let w = window.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(200)).await;
                    register_dock_appbar_inner(w, attempt + 1);
                });
            }
            return;
        }

        let pr = ((56.0 * bloom_scale) * scale) as i32;

        // Serialize with disable_dock_appbar, then check the setting again.
        // A pending registration must not outlive a dock-disable request.
        let _guard = lock_dock_appbar();
        if !crate::utils::dock_enabled() {
            return;
        }

        unsafe {
            use windows::Win32::Foundation::RECT;
            use windows::Win32::UI::Shell::{
                SHAppBarMessage, ABE_BOTTOM, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS,
                APPBARDATA,
            };
            use windows::Win32::UI::WindowsAndMessaging::{
                GetWindowRect, RegisterWindowMessageW, SetWindowPos, SWP_FRAMECHANGED,
                SWP_NOACTIVATE, SWP_NOZORDER, WS_EX_NOACTIVATE as WS_EX_NA, WS_EX_TOOLWINDOW,
            };

            // Set extended styles (ToolWindow and NoActivate)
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

            if !DOCK_APPBAR_REGISTERED.load(Ordering::Relaxed) {
                let _ = SHAppBarMessage(ABM_REMOVE, &mut abd);
                let registered = SHAppBarMessage(ABM_NEW, &mut abd);
                crate::diagnostics::record(
                    "dock_appbar",
                    &format!("registration_result={registered}"),
                );
                if registered == 0 {
                    eprintln!("Bloom: dock AppBar registration failed");
                    return;
                }
                DOCK_APPBAR_REGISTERED.store(true, Ordering::Relaxed);
            }

            abd.uEdge = ABE_BOTTOM;
            abd.rc = RECT {
                left: m_pos.x,
                top: m_pos.y + m_size.height as i32 - pr,
                right: m_pos.x + m_size.width as i32,
                bottom: m_pos.y + m_size.height as i32,
            };

            SHAppBarMessage(ABM_QUERYPOS, &mut abd);
            SHAppBarMessage(ABM_SETPOS, &mut abd);

            // Critical: Force the window to the actual bottom of the screen,
            // ignoring what ABM_SETPOS might have tried to "correct" (like stacking on invisible taskbar)
            let final_y = m_pos.y + m_size.height as i32 - ph;
            let final_width = abd.rc.right - abd.rc.left;
            if final_width <= 0 {
                return;
            }

            let mut current_rect = RECT::default();
            let mut already_positioned = false;
            if GetWindowRect(hwnd, &mut current_rect).is_ok() {
                let current_width = current_rect.right - current_rect.left;
                let current_height = current_rect.bottom - current_rect.top;
                if current_rect.left == abd.rc.left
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
                    abd.rc.left,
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
                || placed.left != abd.rc.left
                || placed.top != final_y
                || placed.right - placed.left != final_width
                || placed.bottom - placed.top != ph
            {
                return;
            }

            // Re-assert topmost — same reason as register_appbar.
            re_assert_topmost(hwnd);

            // Always ensure the window is visible — show() is idempotent
            if !window.is_visible().unwrap_or(false) && window.show().is_err() {
                return;
            }
            if window.is_visible().unwrap_or(false) && set_taskbar_visibility(false, false) {
                NATIVE_TASKBAR_HIDDEN.store(true, Ordering::Relaxed);
            }
        }
    } else {
        let w = window.clone();
        tauri::async_runtime::spawn(async move {
            for _ in 0..10 {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                if let Ok(Some(_monitor)) = w.app_handle().primary_monitor() {
                    register_dock_appbar(w);
                    break;
                }
            }
        });
    }
}

/// True when a top-level dialog is a Windows property sheet, detected by its
/// tab-control child. This is locale-independent, unlike matching the
/// "Properties" window title.
unsafe fn dialog_has_tab_control(hwnd: HWND) -> bool {
    unsafe extern "system" fn child_proc(child: HWND, lparam: LPARAM) -> BOOL {
        let found = &mut *(lparam.0 as *mut bool);
        let mut class_name = [0u8; 64];
        let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(child, &mut class_name);
        if std::str::from_utf8(&class_name[..len as usize]).unwrap_or("") == "SysTabControl32" {
            *found = true;
            return BOOL(0);
        }
        BOOL(1)
    }

    let mut found = false;
    let _ = windows::Win32::UI::WindowsAndMessaging::EnumChildWindows(
        Some(hwnd),
        Some(child_proc),
        LPARAM(&mut found as *mut bool as isize),
    );
    found
}

/// True if another window that is on screen owns `hwnd`.
unsafe fn has_visible_owner(hwnd: HWND) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetWindow, GW_OWNER};
    GetWindow(hwnd, GW_OWNER)
        .is_ok_and(|owner| !owner.is_invalid() && IsWindowVisible(owner).as_bool())
}

/// `lparam` points to the list to fill and the handle of Bloom's settings
/// window, the only window of its own that belongs in it.
pub unsafe extern "system" fn enum_windows_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let (apps, settings_hwnd) = &mut *(lparam.0 as *mut (Vec<AppInfo>, Option<isize>));

    if IsWindowVisible(hwnd).as_bool() {
        // DWM-cloaked windows are not actually on screen: closed/suspended UWP
        // apps keep a cloaked frame alive, and windows on other virtual desktops
        // are shell-cloaked. Neither belongs in the dock. IsWindowVisible stays
        // true for them, so this needs the DWM check.
        {
            let mut cloaked = 0u32;
            let size = std::mem::size_of::<u32>() as u32;
            if windows::Win32::Graphics::Dwm::DwmGetWindowAttribute(
                hwnd,
                windows::Win32::Graphics::Dwm::DWMWA_CLOAKED,
                &mut cloaked as *mut _ as *mut _,
                size,
            )
            .is_ok()
                && cloaked != 0
            {
                return true.into();
            }
        }

        let mut text = [0u16; 512];
        let len = windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(hwnd, &mut text);
        if len > 0 {
            let title = String::from_utf16_lossy(&text[..len as usize]);

            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;

            // Basic filter for top-level app windows
            // We include windows without captions if they don't have the ToolWindow style,
            // as many games and modern apps (like Spotify/Valorant) lack WS_CAPTION.
            if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
                return true.into();
            }

            // Dialogs such as Find or Save As belong to the window that owns
            // them, as on the taskbar, so they don't show as windows of their
            // own. Some frameworks give the real main window a hidden owner;
            // those, and windows that ask for a taskbar button, still show.
            if (ex_style & WS_EX_APPWINDOW.0) == 0 && has_visible_owner(hwnd) {
                return true.into();
            }

            // Filter out system containers and background stuff
            if title == "Program Manager" || title == "Bloom" || title == "Bloom Dock" {
                return true.into();
            }

            let mut process_id = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut process_id));

            if let Ok(process_handle) =
                OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id)
            {
                let mut path_buf = [0u16; 1024];
                let mut path_len = path_buf.len() as u32;
                if QueryFullProcessImageNameW(
                    process_handle,
                    PROCESS_NAME_WIN32,
                    windows::core::PWSTR(path_buf.as_mut_ptr()),
                    &mut path_len,
                )
                .is_ok()
                {
                    let path = String::from_utf16_lossy(&path_buf[..path_len as usize]);
                    let lowercase_path = path.to_lowercase();

                    let mut class_name = [0u8; 256];
                    let class_len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut class_name,
                    );
                    let window_class =
                        std::str::from_utf8(&class_name[..class_len as usize]).unwrap_or("");

                    // Explorer hosts folder windows (CabinetWClass/ExploreWClass) and
                    // shell property sheets (`#32770` dialogs that contain a tab
                    // control). Both are tracked so the Properties window shows up
                    // under the File Explorer dock item.
                    let is_explorer_window = window_class == "CabinetWClass"
                        || window_class == "ExploreWClass"
                        || (window_class == "#32770" && dialog_has_tab_control(hwnd));

                    // Filter out Bloom itself (except the Settings window) and some common background processes
                    if (lowercase_path.contains("bloom.exe")
                        && *settings_hwnd != Some(hwnd.0 as isize))
                        || lowercase_path.contains("conhost.exe")
                        || (lowercase_path.contains("explorer.exe") && !is_explorer_window)
                        || lowercase_path.contains("shellexperiencehost.exe")
                        || lowercase_path.contains("searchhost.exe")
                        || lowercase_path.contains("textinputhost.exe")
                        || (lowercase_path.contains("applicationframehost.exe")
                            && window_class != "ApplicationFrameWindow")
                    {
                        let _ = CloseHandle(process_handle);
                        return true.into();
                    }

                    let name = Path::new(&path)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or(&title)
                        .replace(".exe", "");

                    let exe_name = Path::new(&path)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|s| s.to_string());

                    // The visible top-level window of a UWP app is the
                    // ApplicationFrameWindow owned by ApplicationFrameHost.exe; the
                    // app's own Windows.UI.Core.CoreWindow is a separate top-level
                    // window and not the one users interact with. The frame carries
                    // the title and package identity, so track it and skip the inner
                    // core window to avoid duplicate dock items.
                    let is_uwp_core_window = window_class == "Windows.UI.Core.CoreWindow";
                    let is_uwp_frame = window_class == "ApplicationFrameWindow";

                    let is_browser_host = lowercase_path.contains("msedge.exe")
                        || lowercase_path.contains("chrome.exe")
                        || lowercase_path.contains("brave.exe");

                    // A browser window and an installed PWA running under the same
                    // browser can share a title, so the title alone cannot tell them
                    // apart. The window's AppUserModelID can: PWA windows carry a web
                    // app id (or a package id for Store-installed PWAs), while regular
                    // browser windows only carry the browser itself ("MSEdge", "Chrome",
                    // "Brave", ...). A missing id falls back to the title so unusual
                    // hosts keep the previous behaviour.
                    let window_aumid = if is_uwp_frame
                        || lowercase_path.contains("\\windowsapps\\")
                        || is_browser_host
                    {
                        crate::utils::get_window_app_user_model_id(hwnd).or_else(|| {
                            // A packaged app's window can carry no AUMID of its own
                            // (Snipping Tool); the taskbar then groups it by the
                            // package identity of its process.
                            if lowercase_path.contains("\\windowsapps\\") && !is_uwp_frame {
                                crate::utils::process_app_user_model_id(process_handle)
                            } else {
                                None
                            }
                        })
                    } else {
                        None
                    };
                    // Classic apps whose UI window belongs to a helper process name
                    // their real executable in the window's relaunch command, which
                    // is what the taskbar groups and pins (Steam's window belongs to
                    // steamwebhelper.exe and relaunches Steam.exe). Use it as the
                    // window's identity so it joins the app's dock item.
                    let relaunch_exe = if !is_uwp_frame
                        && !is_browser_host
                        && !lowercase_path.contains("\\windowsapps\\")
                    {
                        crate::utils::get_window_relaunch_command(hwnd)
                            .and_then(|command| crate::utils::relaunch_executable(&command))
                            .filter(|exe| !exe.eq_ignore_ascii_case(&path))
                            // Without a relaunch command, a helper program
                            // joins the app installed in a folder above it,
                            // as Start launches that app (Riot Client's window
                            // runs Riot Client.exe below RiotClientServices.exe).
                            .or_else(|| crate::utils::installed_owner_of(&path))
                    } else {
                        None
                    };
                    let (path, exe_name) = match relaunch_exe {
                        Some(exe) => {
                            let file = Path::new(&exe)
                                .file_name()
                                .and_then(|n| n.to_str())
                                .map(|s| s.to_string());
                            (exe, file)
                        }
                        None => (path, exe_name),
                    };
                    let is_browser_pwa = is_browser_host
                        && window_aumid
                            .as_deref()
                            .is_some_and(crate::commands::is_browser_pwa_aumid);

                    // A web app's own name, as it's registered in Start: its
                    // title changes with what it shows ("Inbox (12) - Gmail").
                    let web_app_name = window_aumid
                        .as_deref()
                        .filter(|_| is_browser_pwa)
                        .and_then(crate::commands::shell_app_name);

                    let final_name = if let Some(name) = web_app_name {
                        name
                    } else if ((is_browser_host && (is_browser_pwa || window_aumid.is_none()))
                        || name == "ApplicationFrameHost"
                        || name == "SystemSettings")
                        && !title.is_empty()
                    {
                        // Extract a cleaner name from the window title for host processes (PWAs, UWP apps)
                        title
                            .split(" - ")
                            .next()
                            .map(|s| s.trim())
                            .unwrap_or(&title)
                            .to_string()
                    } else if name == "explorer" && title.is_empty() {
                        "File Explorer".to_string()
                    } else {
                        // The Start menu name ("WhatsApp", "LocalSend") rather than
                        // the executable's ("WhatsApp.Root", "localsend_app").
                        crate::commands::app_display_name(&path, window_aumid.as_deref())
                    };

                    // Only avoid adding the exact same window handle (HWND) multiple times
                    let already_exists = apps.iter().any(|a| a.hwnd == Some(hwnd.0 as isize));

                    if !already_exists && !is_uwp_core_window {
                        // Packaged apps (Store/UWP/PWAs) and browser-installed web
                        // apps (Chrome._crx_<id>) expose their identity on the window.
                        // Using it as the path makes pinned shell-app entries match
                        // their running windows, gives the icon code an exact AUMID,
                        // and keeps a web app apart from its browser and other web apps.
                        let path = if is_uwp_frame
                            || lowercase_path.contains("\\windowsapps\\")
                            || is_browser_host
                        {
                            match window_aumid {
                                Some(aumid) if aumid.contains('!') || is_browser_pwa => aumid,
                                _ => path,
                            }
                        } else {
                            path
                        };
                        apps.push(AppInfo {
                            name: final_name,
                            path,
                            icon: None,
                            is_running: true,
                            hwnd: Some(hwnd.0 as isize),
                            executable: exe_name,
                            all_hwnds: None,
                        });
                    }
                }
                let _ = CloseHandle(process_handle);
            } else if process_exe_name(process_id)
                .is_some_and(|exe| exe.eq_ignore_ascii_case("consent.exe"))
            {
                // A UAC prompt that Windows parked because the program asking
                // for elevation wasn't in the foreground. The taskbar shows it
                // as a flashing button; with the taskbar hidden, the dock is
                // the only place to reach it besides Alt+Tab. consent.exe runs
                // as SYSTEM, so Bloom can't open it to read its path.
                if !apps.iter().any(|a| a.hwnd == Some(hwnd.0 as isize)) {
                    let system_root =
                        std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
                    apps.push(AppInfo {
                        name: title,
                        path: format!(r"{system_root}\System32\consent.exe"),
                        icon: None,
                        is_running: true,
                        hwnd: Some(hwnd.0 as isize),
                        executable: Some("consent.exe".into()),
                        all_hwnds: None,
                    });
                }
            }
        }
    }
    true.into()
}

/// The executable name of a process Bloom can't open, such as one running as
/// SYSTEM, from the system's process list, which needs no access to it.
unsafe fn process_exe_name(process_id: u32) -> Option<String> {
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    let mut found = None;
    let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
    while more {
        if entry.th32ProcessID == process_id {
            let len = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            found = Some(String::from_utf16_lossy(&entry.szExeFile[..len]));
            break;
        }
        more = Process32NextW(snapshot, &mut entry).is_ok();
    }
    let _ = CloseHandle(snapshot);
    found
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
}

fn reposition_all_windows(app_handle: &AppHandle) {
    if SHUTTING_DOWN.load(Ordering::Relaxed) {
        return;
    }
    reconcile_main_appbar(app_handle);
    // Only reposition the dock if it's enabled in settings.
    // Without this guard, power events (plug/unplug, wake) would re-show
    // a dock that the user had previously disabled.
    if crate::utils::dock_enabled() {
        if let Some(dock_win) = app_handle.get_webview_window("dock") {
            let saved_mode = get_setting_str(app_handle, "bloom-dock-mode").unwrap_or_default();
            let focus_mode = get_setting_str(app_handle, "bloom-focus-mode");
            if effective_dock_mode(&saved_mode, focus_mode.as_deref()) == "fixed" {
                register_dock_appbar(dock_win);
            } else {
                // Auto-hide mode: reposition dock at bottom of screen
                reposition_autohide_dock(app_handle, dock_win);
            }
        }
    }
    if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
        set_taskbar_visibility(false, false);
    }
    sync_overlays(app_handle);
    // Re-assert topmost on all windows after repositioning to recover from any z-order loss
    if let Some(main_win) = app_handle.get_webview_window("main") {
        if let Ok(hwnd) = main_win.hwnd() {
            re_assert_topmost(hwnd);
        }
    }
    if let Some(dock_win) = app_handle.get_webview_window("dock") {
        if let Ok(hwnd) = dock_win.hwnd() {
            re_assert_topmost(hwnd);
        }
    }
}

fn reposition_autohide_dock(app_handle: &AppHandle, dock_win: tauri::WebviewWindow) {
    let dock_clone = dock_win.clone();
    let ah = app_handle.clone();
    tauri::async_runtime::spawn(async move {
        for _attempt in 0..5 {
            tokio::time::sleep(std::time::Duration::from_millis(200)).await;
            if !crate::utils::dock_enabled() {
                return;
            }
            let hwnd_val = match dock_clone.hwnd() {
                Ok(h) => h.0 as isize,
                Err(_) => continue,
            };
            let ph = match dock_clone.outer_size() {
                Ok(s) => s.height as i32,
                Err(_) => continue,
            };
            if ph <= 10 {
                continue;
            }
            let monitor_info = dock_clone.primary_monitor().ok().flatten().map(|m| {
                let s = m.size();
                let p = m.position();
                (s.width as i32, s.height as i32, p.x, p.y)
            });
            if let Some((m_w, m_h, m_x, m_y)) = monitor_info {
                let final_y = m_y + m_h - ph;
                unsafe {
                    use windows::Win32::Foundation::HWND;
                    use windows::Win32::UI::WindowsAndMessaging::{
                        SetWindowPos, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOZORDER,
                    };
                    let _ = SetWindowPos(
                        HWND(hwnd_val as *mut _),
                        None,
                        m_x,
                        final_y,
                        m_w,
                        ph,
                        SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    );
                }
                if let Ok(hwnd) = dock_clone.hwnd() {
                    re_assert_topmost(hwnd);
                }
                if crate::utils::dock_enabled() {
                    let _ = dock_clone.show();
                }
                break;
            }
        }
        if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
            set_taskbar_visibility(false, false);
        }
        sync_overlays(&ah);
    });
}

static TASKBAR_CREATED_MESSAGE: AtomicU32 = AtomicU32::new(0);
thread_local! {
    /// The display monitor's hooks on Explorer; see `follow_native_taskbar`.
    static TASKBAR_HOOKS: std::cell::RefCell<Vec<windows::Win32::UI::Accessibility::HWINEVENTHOOK>> =
        const { std::cell::RefCell::new(Vec::new()) };
}

pub fn setup_display_change_monitor(app_handle: AppHandle) {
    let _ = crate::state::DISPLAY_MONITOR_HANDLE.set(app_handle);

    std::thread::spawn(|| unsafe {
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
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

        if hwnd.is_err() {
            return;
        }

        TASKBAR_HOOKS.with_borrow_mut(|hooks| follow_native_taskbar(hooks));

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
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

unsafe extern "system" fn display_monitor_proc(
    hwnd: HWND,
    msg: u32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::Foundation::LRESULT;
    use windows::Win32::UI::WindowsAndMessaging::*;

    const WM_DISPLAYCHANGE: u32 = 0x007E;
    const WM_POWERBROADCAST: u32 = 0x0218;
    const PBT_APMPOWERSTATUSCHANGE: u32 = 0x000A;
    const PBT_APMRESUMESUSPEND: u32 = 0x0007;
    const PBT_APMRESUMEAUTOMATIC: u32 = 0x0012;
    const WM_DWMCOLORIZATIONCOLORCHANGED: u32 = 0x0320;
    const WM_SETTINGCHANGE: u32 = 0x001A;

    if msg != 0 && msg == TASKBAR_CREATED_MESSAGE.load(Ordering::Relaxed) {
        // Explorer has rebuilt its AppBar list. A primary-monitor DPI change
        // can send the same broadcast, so re-register in either case.
        MAIN_APPBAR_REGISTERED.store(false, Ordering::Relaxed);
        DOCK_APPBAR_REGISTERED.store(false, Ordering::Relaxed);
        TASKBAR_HOOKS.with_borrow_mut(|hooks| follow_native_taskbar(hooks));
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
        WM_DISPLAYCHANGE => {
            schedule_display_reposition(200);
            LRESULT(0)
        }
        WM_POWERBROADCAST => {
            let pw = wparam.0 as u32;
            let resumed = pw == PBT_APMRESUMESUSPEND || pw == PBT_APMRESUMEAUTOMATIC;
            if pw == PBT_APMPOWERSTATUSCHANGE || resumed {
                // Longer delay for wake from sleep to allow display to fully initialize
                schedule_display_reposition(if resumed { 500 } else { 300 });
            }
            LRESULT(0)
        }
        WM_DWMCOLORIZATIONCOLORCHANGED | WM_SETTINGCHANGE => {
            if let Some(app_handle) = DISPLAY_MONITOR_HANDLE.get() {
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
                let _ = app_handle.emit("system-accent-changed", color_hex);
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
    let save = |low: bool| {
        let window = &*(data as *const tauri::WebviewWindow);
        tauri::async_runtime::spawn(async move { set_webview_memory_low(window, low) });
    };
    if msg == WM_WINDOWPOSCHANGED {
        let flags = (*(lparam.0 as *const WINDOWPOS)).flags;
        if flags.contains(SWP_HIDEWINDOW) {
            SetTimer(Some(hwnd), HIDDEN_WINDOW_ID, HIDDEN_BEFORE_SAVING_MS, None);
        } else if flags.contains(SWP_SHOWWINDOW) && KillTimer(Some(hwnd), HIDDEN_WINDOW_ID).is_err()
        {
            // No timer left to stop: it went off, and the memory was reduced.
            save(false);
        }
    } else if msg == WM_TIMER && wparam.0 == HIDDEN_WINDOW_ID {
        let _ = KillTimer(Some(hwnd), HIDDEN_WINDOW_ID);
        save(true);
        return windows::Win32::Foundation::LRESULT(0);
    }
    DefSubclassProc(hwnd, msg, wparam, lparam)
}

/// Lets WebView2 shrink the caches of a hidden window (`low`) or restore them
/// once it is shown again. Scripts and events keep running; nothing suspends.
fn set_webview_memory_low(window: &tauri::WebviewWindow, low: bool) {
    let _ = window.with_webview(move |webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;

        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        // Older WebView2 runtimes lack this interface: then there is nothing to set.
        let Ok(core19) = core.cast::<ICoreWebView2_19>() else {
            return;
        };
        let level = if low {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        };
        let _ = core19.SetMemoryUsageTargetLevel(level);
    });
}

pub fn watch_webview_process(app: &AppHandle, window: &tauri::WebviewWindow) {
    let handle = app.clone();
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
        // A crash every minute or so passes the startup check each time, and
        // each restart is a new process: the times are kept in a file.
        let now = now_ms();
        let mut stamps = recent_webview_restarts(&read_webview_restart_times(&handle), now);
        if stamps.len() >= WEBVIEW_RESTART_LIMIT {
            crate::diagnostics::record(
                "webview_recovery",
                &format!(
                    "limit reached: {} restarts in 5 minutes; exiting safely",
                    stamps.len()
                ),
            );
            crate::commands::restore_taskbar_and_exit(&handle);
            return;
        }
        stamps.push(now);
        write_webview_restart_times(&handle, &stamps);
        crate::diagnostics::record("webview_recovery", "restarting Bloom");
        crate::commands::restart_bloom(handle).await;
    });
}

/// How many WebView2 failure restarts Bloom allows within the window before it
/// exits instead, so a webview that keeps crashing cannot loop forever.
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

fn webview_restart_file(handle: &AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    handle
        .path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(WEBVIEW_RESTART_FILE))
}

fn read_webview_restart_times(handle: &AppHandle) -> Vec<i64> {
    webview_restart_file(handle)
        .and_then(|path| std::fs::read_to_string(path).ok())
        .map(|text| {
            text.lines()
                .filter_map(|line| line.trim().parse::<i64>().ok())
                .collect()
        })
        .unwrap_or_default()
}

fn write_webview_restart_times(handle: &AppHandle, times: &[i64]) {
    let Some(path) = webview_restart_file(handle) else {
        return;
    };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let text: String = times.iter().map(|time| format!("{time}\n")).collect();
    let _ = crate::utils::atomic_write_file(&path, text.as_bytes());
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
        let now = 10_000_000;
        let two = [now - 1000, now - 2000];
        assert!(recent_webview_restarts(&two, now).len() < WEBVIEW_RESTART_LIMIT);
        let three = [now - 1000, now - 2000, now - 3000];
        assert!(recent_webview_restarts(&three, now).len() >= WEBVIEW_RESTART_LIMIT);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    #[ignore = "changes the brightness of the real monitors"]
    fn real_monitors_take_every_brightness_write() {
        let original = super::read_physical_monitors_brightness().expect("no DDC/CI monitor");
        let mut silent = std::collections::HashSet::new();
        for value in [30, 70, 45, 90, 20, 60, 35, 80] {
            super::set_physical_monitors_brightness(value, &mut silent);
            assert_eq!(super::read_physical_monitors_brightness(), Some(value));
        }
        super::set_physical_monitors_brightness(original, &mut silent);
        assert_eq!(super::read_physical_monitors_brightness(), Some(original));
    }

    #[test]
    fn a_brightness_write_is_only_done_once_the_monitor_reports_it() {
        use super::{ddc_next_step, DdcStep};
        assert_eq!(ddc_next_step(Some(40), 40), DdcStep::Done);
        assert_eq!(ddc_next_step(Some(100), 40), DdcStep::Rewrite);
        assert_eq!(ddc_next_step(None, 40), DdcStep::ReadAgain);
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

    #[test]
    fn the_primary_monitor_is_the_one_at_the_origin() {
        use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};
        let (bounds, scale) = super::primary_monitor().expect("a monitor");
        let (width, height) =
            unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) };
        assert_eq!(bounds, (0, 0, width, height));
        assert!(scale >= 1.0);
        assert_eq!(super::dpi_scale(120), 1.25);
        // The answer for a window that is gone.
        assert_eq!(super::dpi_scale(0), 1.0);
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
        let settings = [("bloom-notch-mode".to_string(), serde_json::json!("peek"))];
        crate::utils::replace_settings_cache(settings.into());
        let windows = [&MAIN_HWND, &DOCK_HWND, &OVERLAY_HWND].map(|cell| {
            let style = (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, WS_POPUP | WS_VISIBLE);
            let class = windows::core::w!("STATIC");
            let made = unsafe {
                CreateWindowExW(
                    style.0, class, None, style.1, -32000, -32000, 1, 1, None, None, None, None,
                )
            };
            let hwnd = made.expect("window");
            cell.store(hwnd.0 as isize, Ordering::Relaxed);
            hwnd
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
        let (monitor, _) = primary_monitor().expect("monitor");
        let (right, bottom) = (monitor.2 - 1, monitor.3 - 1);
        let at = |x, y| POINT { x, y };
        let middle = at(right / 2, bottom / 2);

        let notch = |cursor, now| update_main_interaction(&app, cursor, now, false);
        let dock = |cursor, now| update_dock_interaction(&app, cursor, now, false);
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
        assert!(update_main_interaction(
            &app,
            at(right / 2, 0),
            5_000,
            false
        ));
        assert!(!update_main_interaction(
            &app,
            at(right / 2, 0),
            5_300,
            false
        ));
        assert!(!update_main_interaction(
            &app,
            at(right / 2, 0),
            5_400,
            true
        ));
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
    fn smart_dock_overlap_uses_the_expanded_bar_instead_of_the_live_pill() {
        let expanded = super::dock_span_px(
            crate::types::IntRect {
                x: 320,
                y: 0,
                width: 640,
                height: 56,
            },
            1.5,
        );
        assert_eq!(expanded, (480, 1440));
        let pill = (935, 985);
        let run_dialog = (12, 620, 1190);
        let trigger_y = 1116;
        assert!(super::window_reaches_dock(expanded, run_dialog, trigger_y));
        assert!(!super::window_reaches_dock(pill, run_dialog, trigger_y));
        assert!(!super::window_reaches_dock(
            expanded,
            (12, 620, 900),
            trigger_y
        ));
        assert!(!super::window_reaches_dock(
            expanded,
            (0, 400, 1190),
            trigger_y
        ));
        assert!(!super::window_reaches_dock(
            expanded,
            (1500, 1800, 1190),
            trigger_y
        ));
    }

    use super::{
        is_helper_name, is_launchable_entry, is_primary_monitor, is_start_menu_process_path,
        is_web_app_shortcut, notch_mode_reserves_work_area, pack_cursor, process_exe_name,
        trim_thumbnail_cache, unpack_cursor, win_number_index,
    };

    #[test]
    fn names_a_process_from_the_process_list() {
        let own = std::env::current_exe().unwrap();
        let expected = own.file_name().unwrap().to_string_lossy().to_string();
        let found = unsafe { process_exe_name(std::process::id()) };
        assert_eq!(found.as_deref(), Some(expected.as_str()));
        // Process IDs are multiples of 4, so this one is never in use.
        assert_eq!(unsafe { process_exe_name(u32::MAX - 3) }, None);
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
    fn overlap_detection_is_limited_to_the_primary_monitor() {
        assert!(is_primary_monitor(1));
        assert!(!is_primary_monitor(0));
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
