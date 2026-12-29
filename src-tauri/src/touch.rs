//! A finger on the edge of the screen calls a hidden Island or Dock, which a mouse
//! does by resting there. Nothing of Bloom's takes input while they are hidden, so a
//! thin strip that can't be seen waits for the finger at that edge.
//!
//! Only on a PC with a touch screen, and without `bloom-touch-mode` at `off`. The
//! mouse goes through the strips: they step aside when it comes near.

use crate::geometry::{DockPlace, DockSide};
use crate::monitors::{MonitorInfo, WindowRole};
use crate::state::{update_window_state, window_state};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::{Mutex, OnceLock, PoisonError};
use tauri::{AppHandle, Emitter};
use windows::core::w;
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetSystemMetrics,
    MsgWaitForMultipleObjectsEx, PeekMessageW, RegisterClassExW, SetLayeredWindowAttributes,
    SetWindowPos, LWA_ALPHA, MSG, MWMO_INPUTAVAILABLE, PM_REMOVE, QS_ALLINPUT,
    SM_CONVERTIBLESLATEMODE, SM_MAXIMUMTOUCHES, SM_SYSTEMDOCKED, SWP_NOACTIVATE, SWP_NOZORDER,
    SWP_SHOWWINDOW, WM_POINTERDOWN, WNDCLASSEXW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    WS_EX_TOPMOST, WS_POPUP,
};

const SETTING: &str = "bloom-touch-mode";
/// In CSS pixels: how thick a strip is, half of the Island's length and how near the
/// mouse has to be for it to step aside.
const THICK: f64 = 8.0;
const ISLAND_REACH: f64 = 280.0;
const MOUSE_NEAR: f64 = 48.0;
/// How long the Island or the Dock takes fingers after it was called.
pub(crate) const AWAKE_MS: i64 = 5000;
/// How often displays, modes and settings are looked at again.
const LOOK_AGAIN_MS: u32 = 2000;

fn is_tablet(slate: i32, touches: i32, docked: i32) -> bool {
    // A desktop PC says 0 too, which for a convertible means folded.
    slate == 0 && touches > 0 && docked == 0
}

/// Whether this is a tablet, or a convertible used as one.
#[tauri::command]
pub fn is_tablet_mode() -> bool {
    let metric = |index| unsafe { GetSystemMetrics(index) };
    is_tablet(
        metric(SM_CONVERTIBLESLATEMODE),
        metric(SM_MAXIMUMTOUCHES),
        metric(SM_SYSTEMDOCKED),
    )
}

#[derive(Clone, Debug, PartialEq)]
struct Strip {
    /// The window it calls.
    label: String,
    target: &'static str,
    rect: RECT,
    /// How near the mouse may come, in pixels.
    near: i32,
}

/// The strips there are, with their windows.
static STRIPS: Mutex<Vec<(isize, Strip)>> = Mutex::new(Vec::new());
static APP: OnceLock<AppHandle> = OnceLock::new();

/// Along the top, where the Island is.
fn island_strip((x, y, width, height): (i32, i32, i32, i32), middle: i32, scale: f64) -> RECT {
    let reach = (ISLAND_REACH * scale) as i32;
    RECT {
        left: (middle - reach).max(x),
        top: y,
        right: (middle + reach).min(x + width),
        bottom: y + ((THICK * scale) as i32).min(height),
    }
}

/// Along the middle half of the Dock's side: the corners belong to other things.
fn dock_strip((x, y, width, height): (i32, i32, i32, i32), side: DockSide, scale: f64) -> RECT {
    let thick = (THICK * scale) as i32;
    let (right, bottom) = (x + width, y + height);
    let along = |left, right| RECT {
        left,
        top: y + height / 4,
        right,
        bottom: bottom - height / 4,
    };
    match side {
        DockSide::Left => along(x, x + thick),
        DockSide::Right => along(right - thick, right),
        DockSide::Bottom => RECT {
            left: x + width / 4,
            top: bottom - thick,
            right: right - width / 4,
            bottom,
        },
    }
}

/// One for each Island and Dock that hides, on the displays without a full-screen
/// program.
fn wanted(app: &AppHandle) -> Vec<Strip> {
    let setting = |key| crate::utils::get_setting_str(app, key);
    let touches = unsafe { GetSystemMetrics(SM_MAXIMUMTOUCHES) };
    let quiet = crate::state::SHUTTING_DOWN.load(Ordering::Relaxed)
        || crate::services::CAPTURE_UI_ACTIVE.load(Ordering::Relaxed)
        || crate::services::away();
    if touches == 0 || quiet || setting(SETTING).as_deref() == Some("off") {
        return Vec::new();
    }
    let strip = |label: String, target, rect, monitor: &MonitorInfo| Strip {
        label,
        target,
        rect,
        near: (MOUSE_NEAR * monitor.scale_factor) as i32,
    };
    let hides = |mode: &str| mode == "smart" || mode == "peek";
    let mut strips = Vec::new();
    for (label, _, monitor) in crate::services::role_windows(app, WindowRole::Notch) {
        let mode = crate::monitors::notch_mode_for_monitor(app, &monitor.id);
        if hides(&mode) && !crate::state::is_monitor_fullscreen(&monitor.id) {
            let middle = crate::services::island_middle(
                &window_state(&label),
                crate::state::webview_scale(&label, monitor.scale_factor),
            );
            let middle = middle.unwrap_or(monitor.x + monitor.width as i32 / 2);
            let rect = island_strip(monitor.rect(), middle, monitor.scale_factor);
            strips.push(strip(label, "notch", rect, &monitor));
        }
    }
    if crate::utils::dock_enabled() && setting("bloom-focus-mode").as_deref() != Some("true") {
        let side = DockPlace::read(app).side;
        for (label, _, monitor) in crate::services::role_windows(app, WindowRole::Dock) {
            let mode = crate::monitors::dock_mode_for_label(app, &label, None);
            if hides(&mode) && !crate::state::is_monitor_fullscreen(&monitor.id) {
                let rect = dock_strip(monitor.rect(), side, monitor.scale_factor);
                strips.push(strip(label, "dock", rect, &monitor));
            }
        }
    }
    strips
}

fn strips() -> std::sync::MutexGuard<'static, Vec<(isize, Strip)>> {
    STRIPS.lock().unwrap_or_else(PoisonError::into_inner)
}

fn is_near(rect: RECT, near: i32, (x, y): (i32, i32)) -> bool {
    x >= rect.left - near && x < rect.right + near && y >= rect.top - near && y < rect.bottom + near
}

/// Lets the mouse through the strips it comes near to. Called as the pointer moves.
pub(crate) fn step_aside(x: i32, y: i32) {
    // Not with the list locked: this waits for the thread of the strips.
    let all: Vec<_> = strips()
        .iter()
        .map(|(hwnd, strip)| (*hwnd, is_near(strip.rect, strip.near, (x, y))))
        .collect();
    for (hwnd, near) in all {
        crate::utils::set_click_through(HWND(hwnd as *mut _), near);
    }
}

#[derive(Clone, Serialize)]
struct Touched {
    target: &'static str,
    /// In pixels of the screen.
    x: i32,
    y: i32,
}

/// Calls the Island or the Dock of a strip, which then takes fingers for a while.
fn call(hwnd: HWND, lparam: LPARAM) {
    let id = hwnd.0 as isize;
    let strip = strips().iter().find(|(own, _)| *own == id).cloned();
    let (Some((_, strip)), Some(app)) = (strip, APP.get()) else {
        return;
    };
    update_window_state(&strip.label, |state| {
        state.touch_until_ms = crate::utils::get_now_ms() + AWAKE_MS;
    });
    crate::services::wake_cursor_worker();
    let touched = Touched {
        target: strip.target,
        x: i32::from(lparam.0 as u16 as i16),
        y: i32::from((lparam.0 >> 16) as u16 as i16),
    };
    let _ = app.emit_to(strip.label, "touch-edge-trigger", touched);
}

unsafe extern "system" fn strip_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if message == WM_POINTERDOWN {
        call(hwnd, lparam);
        // Not passed on, or it would also be a click.
        return LRESULT(0);
    }
    DefWindowProcW(hwnd, message, wparam, lparam)
}

/// A window that is there for fingers and can't be seen.
fn strip_window(rect: RECT) -> Option<HWND> {
    static REGISTERED: OnceLock<bool> = OnceLock::new();
    let class = w!("BloomTouchEdge");
    unsafe {
        let instance = GetModuleHandleW(None).unwrap_or_default().into();
        let registered = REGISTERED.get_or_init(|| {
            let class = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                lpfnWndProc: Some(strip_proc),
                hInstance: instance,
                lpszClassName: class,
                ..Default::default()
            };
            RegisterClassExW(&class) != 0
        });
        if !registered {
            return None;
        }
        let hwnd = CreateWindowExW(
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED,
            class,
            None,
            WS_POPUP,
            rect.left,
            rect.top,
            rect.right - rect.left,
            rect.bottom - rect.top,
            None,
            None,
            Some(instance),
            None,
        )
        .ok()?;
        // With nothing at all to see, Windows would let the finger through.
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 1, LWA_ALPHA);
        Some(hwnd)
    }
}

fn place(hwnd: HWND, rect: RECT) {
    let (width, height) = (rect.right - rect.left, rect.bottom - rect.top);
    let flags = SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOZORDER;
    let _ = unsafe { SetWindowPos(hwnd, None, rect.left, rect.top, width, height, flags) };
}

/// Leaves the strips as they have to be now. On the thread that owns them.
fn arrange(wanted: Vec<Strip>) {
    let old = std::mem::take(&mut *strips());
    if old.iter().map(|(_, strip)| strip).eq(&wanted) {
        *strips() = old;
        return;
    }
    let mut windows = old.into_iter().map(|(hwnd, _)| HWND(hwnd as *mut _));
    let arranged: Vec<_> = wanted
        .into_iter()
        .filter_map(|strip| {
            let hwnd = windows.next().or_else(|| strip_window(strip.rect))?;
            place(hwnd, strip.rect);
            Some((hwnd.0 as isize, strip))
        })
        .collect();
    *strips() = arranged;
    for hwnd in windows {
        let _ = unsafe { DestroyWindow(hwnd) };
    }
}

fn pump(wait_ms: u32) {
    unsafe {
        MsgWaitForMultipleObjectsEx(None, wait_ms, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
        let mut message = MSG::default();
        while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
            DispatchMessageW(&message);
        }
    }
}

/// shortcut: a touch screen that is plugged in later is noticed when Bloom starts
/// again. Looking on `WM_DEVICECHANGE` would do it, if someone misses it.
pub fn start(app: &AppHandle) {
    if unsafe { GetSystemMetrics(SM_MAXIMUMTOUCHES) } == 0 || APP.set(app.clone()).is_err() {
        return;
    }
    let app = app.clone();
    let _ = std::thread::Builder::new()
        .name("bloom-touch-edges".into())
        .spawn(move || loop {
            arrange(wanted(&app));
            pump(LOOK_AGAIN_MS);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_desktop_pc_is_not_a_tablet() {
        // What a tower without a touch screen answers.
        assert!(!is_tablet(0, 0, 0));
        assert!(is_tablet(0, 10, 0));
        // Open as a laptop, or on its dock.
        assert!(!is_tablet(1, 10, 0));
        assert!(!is_tablet(0, 10, 1));
    }

    #[test]
    fn the_strips_are_at_their_edge_and_leave_the_corners() {
        let display = (-1920, 100, 1920, 1080);
        let rect = |left, top, right, bottom| RECT {
            left,
            top,
            right,
            bottom,
        };
        assert_eq!(
            island_strip(display, -960, 1.0),
            rect(-1240, 100, -680, 108)
        );
        assert_eq!(
            island_strip(display, -1900, 1.5),
            rect(-1920, 100, -1480, 112)
        );
        assert_eq!(
            dock_strip(display, DockSide::Bottom, 1.0),
            rect(-1440, 1172, -480, 1180)
        );
        assert_eq!(
            dock_strip(display, DockSide::Left, 1.0),
            rect(-1920, 370, -1912, 910)
        );
        assert_eq!(
            dock_strip(display, DockSide::Right, 2.0),
            rect(-16, 370, 0, 910)
        );
    }

    #[test]
    fn the_mouse_is_near_before_it_arrives() {
        let strip = RECT {
            left: 100,
            top: 0,
            right: 200,
            bottom: 8,
        };
        assert!(is_near(strip, 48, (150, 55)));
        assert!(!is_near(strip, 48, (150, 56)));
        assert!(!is_near(strip, 48, (51, 0)));
    }

    #[test]
    fn strips_keep_their_windows_and_leave_none_behind() {
        use windows::Win32::UI::WindowsAndMessaging::{GetWindowRect, IsWindow};
        let strip = |label: &str, left| Strip {
            label: label.into(),
            target: "dock",
            rect: RECT {
                left,
                top: -30_000,
                right: left + 40,
                bottom: -29_992,
            },
            near: 48,
        };
        let windows = || -> Vec<isize> { strips().iter().map(|(hwnd, _)| *hwnd).collect() };
        arrange(vec![strip("dock", -30_000), strip("dock-1", -29_000)]);
        let first = windows();
        assert_eq!(first.len(), 2);
        arrange(vec![strip("dock", -28_000)]);
        assert_eq!(windows(), first[..1]);
        let mut rect = RECT::default();
        unsafe { GetWindowRect(HWND(first[0] as *mut _), &mut rect) }.unwrap();
        assert_eq!(rect, strip("dock", -28_000).rect);
        let exists = |hwnd: isize| unsafe { IsWindow(Some(HWND(hwnd as *mut _))) }.as_bool();
        assert!(!exists(first[1]));
        arrange(Vec::new());
        assert!(!exists(first[0]));
    }
}
