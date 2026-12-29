//! Clips a Bloom window to the parts of the screen its UI actually draws on.
//!
//! Bloom's windows are large transparent rectangles (the notch window spans
//! the whole top band of the screen). Wherever such a window catches input,
//! it swallows clicks meant for the apps underneath, even where it draws
//! nothing. A window region (`SetWindowRgn`) limits both drawing and hit
//! testing to the given rectangles, so outside them the window doesn't exist
//! for input at all. Each webview reports the rectangles it needs, in its own
//! CSS pixels, whenever they change.

use std::collections::BTreeMap;
use std::sync::{PoisonError, RwLock};
use tauri::{Manager, Window};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::Gdi::{
    CombineRgn, CreateRectRgn, DeleteObject, SetWindowRgn, RGN_DIFF, RGN_OR,
};
use windows::Win32::UI::WindowsAndMessaging::{IsWindow, WS_EX_LAYERED};

use crate::state::{store_webview_scale, webview_scale};
use crate::types::IntRect;

/// The rectangles in physical window pixels: scaled by the window's DPI scale,
/// rounded outwards so nothing drawn at a fractional edge is clipped, and with
/// empty ones dropped.
fn physical_rects(rects: &[IntRect], scale: f64) -> Vec<RECT> {
    rects
        .iter()
        .filter(|r| r.width > 0 && r.height > 0)
        .map(|r| RECT {
            left: (r.x as f64 * scale).floor() as i32,
            top: (r.y as f64 * scale).floor() as i32,
            right: ((r.x + r.width) as f64 * scale).ceil() as i32,
            bottom: ((r.y + r.height) as f64 * scale).ceil() as i32,
        })
        .collect()
}

/// What a window shows: its rectangles, less the part it leaves to what is under it.
#[derive(Clone, Default)]
struct Shown {
    rects: Vec<RECT>,
    free: Option<RECT>,
}

/// The region of each window, for the mouse hook: reading it back from Windows
/// means making a GDI object on every click.
static REGIONS: RwLock<BTreeMap<isize, Shown>> = RwLock::new(BTreeMap::new());

fn note_region(hwnd: HWND, shown: Shown) {
    let mut regions = REGIONS.write().unwrap_or_else(PoisonError::into_inner);
    regions.retain(|&hwnd, _| unsafe { IsWindow(Some(HWND(hwnd as *mut _))) }.as_bool());
    regions.insert(hwnd.0 as isize, shown);
}

fn shown_by(hwnd: HWND) -> Option<Shown> {
    let regions = REGIONS.read().unwrap_or_else(PoisonError::into_inner);
    regions.get(&(hwnd.0 as isize)).cloned()
}

/// Whether a window's region has this point of the window. One without a region
/// yet is whole. Never waits: a region that is changing right now counts as whole.
pub fn region_contains(hwnd: HWND, x: i32, y: i32) -> bool {
    let Ok(regions) = REGIONS.try_read() else {
        return true;
    };
    let has = |r: &RECT| x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    regions
        .get(&(hwnd.0 as isize))
        .is_none_or(|shown| shown.rects.iter().any(has) && !shown.free.as_ref().is_some_and(has))
}

/// Gives a window its region. On the thread that owns it.
fn apply_region(hwnd: HWND, shown: Shown) {
    unsafe {
        let region = CreateRectRgn(0, 0, 0, 0);
        let combine = |rect: &RECT, how| {
            let part = CreateRectRgn(rect.left, rect.top, rect.right, rect.bottom);
            CombineRgn(Some(region), Some(region), Some(part), how);
            let _ = DeleteObject(part.into());
        };
        for rect in &shown.rects {
            combine(rect, RGN_OR);
        }
        if let Some(free) = &shown.free {
            combine(free, RGN_DIFF);
        }
        // The system owns the region from here on, so it isn't deleted on
        // success. Redraw so the newly uncovered parts paint.
        if SetWindowRgn(hwnd, Some(region), true) == 0 {
            let _ = DeleteObject(region.into());
        } else {
            note_region(hwnd, shown);
        }
    }
}

/// Leaves a part of a window, in its own pixels, to the one that is under it, until
/// told otherwise. A window without a region yet is left for later.
pub(crate) fn leave_free(app: &tauri::AppHandle, hwnd: HWND, free: Option<RECT>) {
    if shown_by(hwnd).is_none_or(|shown| shown.free == free) {
        return;
    }
    let hwnd = hwnd.0 as isize;
    // The page's own regions are set there too, one after the other.
    let _ = app.run_on_main_thread(move || {
        let hwnd = HWND(hwnd as *mut _);
        if let Some(shown) = shown_by(hwnd) {
            apply_region(hwnd, Shown { free, ..shown });
        }
    });
}

/// Sets the calling window's region to the union of `rects` (CSS pixels of
/// the window). An empty list leaves the window with an empty region: it draws
/// nothing and takes no input until the next call.
#[tauri::command]
pub fn set_window_region(window: Window, rects: Vec<IntRect>, scale: Option<f64>) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let label = window.label().to_string();
    let changed = store_webview_scale(&label, scale);
    if changed {
        crate::monitors::notify_webview_scale_changed(window.app_handle(), &label);
    }
    let monitor_scale = window.scale_factor().unwrap_or(1.0);
    let scale = scale
        .filter(|s| s.is_finite() && *s > 0.0)
        .map(|s| s.clamp(0.5, 8.0))
        .unwrap_or_else(|| webview_scale(window.label(), monitor_scale));
    // A region on a window that isn't layered turns its transparent pixels
    // opaque (see set_click_through). Make sure it's layered before the region
    // lands, keeping whatever click-through state it has.
    crate::utils::update_window_ex_style(hwnd, |ex| ex | WS_EX_LAYERED.0);
    let rects = physical_rects(&rects, scale);
    let free = shown_by(hwnd).and_then(|shown| shown.free);
    apply_region(hwnd, Shown { rects, free });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: i32, y: i32, width: i32, height: i32) -> IntRect {
        IntRect {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn scales_and_rounds_outwards() {
        let scaled = physical_rects(&[rect(10, 0, 101, 45)], 1.25);
        assert_eq!(
            scaled,
            vec![RECT {
                left: 12,
                top: 0,
                right: 139,
                bottom: 57
            }]
        );
    }

    #[test]
    fn a_press_counts_only_inside_the_region() {
        // Not a real window: it has no region until one is noted.
        let hwnd = HWND(0xB100_0001usize as *mut _);
        assert!(region_contains(hwnd, 5, 5));
        let mut shown = Shown {
            rects: physical_rects(&[rect(10, 0, 100, 40)], 1.0),
            free: None,
        };
        note_region(hwnd, shown.clone());
        assert!(region_contains(hwnd, 10, 0));
        assert!(!region_contains(hwnd, 110, 0));
        assert!(!region_contains(hwnd, 5, 5));
        // The buttons of the window under it.
        shown.free = physical_rects(&[rect(90, 0, 20, 30)], 1.0).pop();
        note_region(hwnd, shown);
        assert!(region_contains(hwnd, 89, 0));
        assert!(!region_contains(hwnd, 90, 0));
        assert!(region_contains(hwnd, 90, 30));
        note_region(hwnd, Shown::default());
        assert!(!region_contains(hwnd, 10, 0));
    }

    #[test]
    fn drops_empty_rectangles() {
        let scaled = physical_rects(&[rect(0, -100, 140, 0), rect(5, 5, 0, 10)], 2.0);
        assert!(scaled.is_empty());
    }

    #[test]
    fn uses_the_webview_ratio_not_just_the_monitor_dpi() {
        // 125% display + 114% Windows text size: WebView2 reports 1.425.
        // A 1797 CSS px viewport is 2560 physical px at that ratio; the old
        // monitor-only 1.25 scaled it to 2247, which is the clipping in #406.
        let css = rect(0, 0, 1797, 500);
        assert_eq!(physical_rects(&[css], 1.25)[0].right, 2247);
        assert_eq!(physical_rects(&[css], 1.425)[0].right, 2561);
        assert_eq!(physical_rects(&[css], 1.425)[0].bottom, 713);
    }
}
