//! Minimizes a window from the Dock with a picture of it, so that the overlay can
//! make it fly to its icon in place of Windows' own animation.

use std::ffi::c_void;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::AppHandle;
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Dwm::{
    DwmGetWindowAttribute, DwmSetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS,
    DWMWA_TRANSITIONS_FORCEDISABLED,
};
use windows::Win32::UI::WindowsAndMessaging::{IsIconic, ShowWindowAsync, SW_MINIMIZE};

use crate::assets::{keep, Kind};
use crate::monitors::WindowRole;

/// Later than this, the click already feels slow: it minimizes without a picture.
const PICTURE_WAIT: Duration = Duration::from_millis(180);
const MINIMIZE_WAIT: Duration = Duration::from_millis(600);
/// The overlay covers its display this long: a flight of a quarter of a second and
/// what the page takes to start it.
const FLIGHT: Duration = Duration::from_millis(1000);

/// The picture is empty when the window was minimized as always. The rest is where
/// the window was, in physical pixels of the desktop.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct MinimizeCaptureResult {
    image_url: String,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

#[tauri::command]
pub async fn minimize_window_with_capture(
    app: AppHandle,
    hwnd: isize,
) -> Result<MinimizeCaptureResult, String> {
    tauri::async_runtime::spawn_blocking(move || minimize(&app, HWND(hwnd as *mut _)))
        .await
        .map_err(|e| e.to_string())?
}

fn minimize(app: &AppHandle, window: HWND) -> Result<MinimizeCaptureResult, String> {
    crate::commands::check_closable(app, window)?;
    if unsafe { IsIconic(window) }.as_bool() {
        return Ok(Default::default());
    }
    let flight = flight(app, window);
    let has_flight = flight.is_some();
    if has_flight {
        set_animated(window, false);
    }
    let _ = unsafe { ShowWindowAsync(window, SW_MINIMIZE) };
    let is_minimized = wait_for(MINIMIZE_WAIT, || unsafe { IsIconic(window) }.as_bool());
    if has_flight {
        let raw = window.0 as isize;
        std::thread::spawn(move || {
            // Once Windows has drawn it without the window.
            std::thread::sleep(Duration::from_millis(300));
            set_animated(HWND(raw as *mut _), true);
        });
    }
    if !is_minimized {
        return Err(crate::errors::refused(window, "it was not minimized"));
    }
    let Some((label, result)) = flight else {
        return Ok(Default::default());
    };
    if let Some(turn) = crate::services::spread_overlay(app, &label, false) {
        crate::services::wake_webview(app, &label);
        crate::services::release_overlay(app, turn, FLIGHT);
    }
    Ok(result)
}

/// The overlay to fly on, and what flies. None for a window on the whole screen,
/// a game above all, or when its picture takes too long.
fn flight(app: &AppHandle, window: HWND) -> Option<(String, MinimizeCaptureResult)> {
    if crate::utils::is_window_fullscreen(window)
        || crate::services::is_game_running()
        || !crate::services::dock_popup_allowed()
    {
        return None;
    }
    let raw = window.0 as isize;
    let monitor = crate::monitors::monitor_id_for_hwnd(raw)?;
    let label = crate::monitors::label_for_role_monitor(app, WindowRole::Overlay, &monitor)?;
    let mut rect = RECT::default();
    unsafe {
        DwmGetWindowAttribute(
            window,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            std::ptr::from_mut(&mut rect).cast::<c_void>(),
            size_of::<RECT>() as u32,
        )
    }
    .ok()?;
    let (sender, picture) = channel();
    std::thread::spawn(move || {
        let window = HWND(raw as *mut _);
        sender.send(crate::utils::capture_hwnd_to_jpeg(window, 1280, 800))
    });
    let picture = picture.recv_timeout(PICTURE_WAIT).ok()??;
    let result = MinimizeCaptureResult {
        image_url: keep(Kind::Window, "flight", "image/jpeg", picture),
        x: rect.left,
        y: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
    };
    Some((label, result))
}

/// Whether Windows animates this window when it is minimized.
fn set_animated(window: HWND, animated: bool) {
    let disabled = BOOL::from(!animated);
    let _ = unsafe {
        DwmSetWindowAttribute(
            window,
            DWMWA_TRANSITIONS_FORCEDISABLED,
            std::ptr::from_ref(&disabled).cast::<c_void>(),
            size_of::<BOOL>() as u32,
        )
    };
}

fn wait_for(limit: Duration, done: impl Fn() -> bool) -> bool {
    let start = Instant::now();
    loop {
        if done() {
            return true;
        }
        if start.elapsed() >= limit {
            return false;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waiting_ends_when_it_happens_or_when_time_is_up() {
        assert!(wait_for(Duration::ZERO, || true));
        assert!(!wait_for(Duration::from_millis(10), || false));
    }

    #[test]
    fn a_window_minimized_as_always_has_no_picture() {
        let result = serde_json::to_value(MinimizeCaptureResult::default()).unwrap();
        assert_eq!(
            result,
            serde_json::json!({ "image_url": "", "x": 0, "y": 0, "width": 0, "height": 0 })
        );
    }
}
