//! Live previews: Windows draws another program's window inside one of Bloom's,
//! over the page (`DwmRegisterThumbnail`). When it can't, the page keeps the
//! picture `capture_window_thumbnail` gives it.
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{HWND, RECT, SIZE};
use windows::Win32::Graphics::Dwm::{
    DwmQueryThumbnailSourceSize, DwmRegisterThumbnail, DwmUnregisterThumbnail,
    DwmUpdateThumbnailProperties, DWM_THUMBNAIL_PROPERTIES, DWM_TNP_OPACITY,
    DWM_TNP_RECTDESTINATION, DWM_TNP_SOURCECLIENTAREAONLY, DWM_TNP_VISIBLE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetWindowThreadProcessId, IsIconic, IsWindow, GA_ROOT,
};

struct Thumb {
    handle: isize,
    /// The window it is drawn in.
    label: String,
}

impl Drop for Thumb {
    fn drop(&mut self) {
        // Fails when either window is gone, and the drawing with it.
        let _ = unsafe { DwmUnregisterThumbnail(self.handle) };
    }
}

static THUMBS: Mutex<BTreeMap<u64, Thumb>> = Mutex::new(BTreeMap::new());
static NEXT_ID: AtomicU64 = AtomicU64::new(1);
/// More than a program ever shows at once: past it, somebody forgot to let go.
const MAX_THUMBS: usize = 64;

fn thumbs() -> std::sync::MutexGuard<'static, BTreeMap<u64, Thumb>> {
    THUMBS
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// A box of the page (CSS pixels) in the window's own pixels.
fn to_physical((x, y, width, height): (i32, i32, i32, i32), scale: f64) -> RECT {
    let px = |css: i32| (f64::from(css) * scale).round() as i32;
    RECT {
        left: px(x),
        top: px(y),
        right: px(x.saturating_add(width)),
        bottom: px(y.saturating_add(height)),
    }
}

/// The largest box with the window's shape that fits in `area`, in its middle:
/// Windows would stretch it otherwise.
fn fit(source: SIZE, area: RECT) -> RECT {
    let (width, height) = (area.right - area.left, area.bottom - area.top);
    if source.cx <= 0 || source.cy <= 0 {
        return area;
    }
    let ratio =
        (f64::from(width) / f64::from(source.cx)).min(f64::from(height) / f64::from(source.cy));
    let w = (f64::from(source.cx) * ratio).round() as i32;
    let h = (f64::from(source.cy) * ratio).round() as i32;
    let left = area.left + (width - w) / 2;
    let top = area.top + (height - h) / 2;
    RECT {
        left,
        top,
        right: left + w,
        bottom: top + h,
    }
}

fn place(
    app: &AppHandle,
    thumb: &Thumb,
    area: (i32, i32, i32, i32),
    opacity: Option<u8>,
) -> Result<(), String> {
    if area.2 <= 0 || area.3 <= 0 {
        return Err("The preview has no size".into());
    }
    let monitor = crate::monitors::monitor_for_label(app, &thumb.label);
    let fallback = monitor.map_or(1.0, |monitor| monitor.scale_factor);
    let scale = crate::state::webview_scale(&thumb.label, fallback);
    let source = unsafe { DwmQueryThumbnailSourceSize(thumb.handle) }.map_err(|e| e.to_string())?;
    let mut properties = DWM_THUMBNAIL_PROPERTIES {
        dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE | DWM_TNP_SOURCECLIENTAREAONLY,
        rcDestination: fit(source, to_physical(area, scale)),
        fVisible: true.into(),
        ..Default::default()
    };
    if let Some(opacity) = opacity {
        properties.dwFlags |= DWM_TNP_OPACITY;
        properties.opacity = opacity;
    }
    unsafe { DwmUpdateThumbnailProperties(thumb.handle, &properties) }.map_err(|e| e.to_string())
}

/// Whether there is something live to show: another program's window, on screen.
fn check_source(source: HWND) -> Result<(), String> {
    unsafe {
        if !IsWindow(Some(source)).as_bool() {
            return Err(crate::errors::coded(crate::errors::NOT_FOUND, "window"));
        }
        if GetAncestor(source, GA_ROOT) != source {
            return Err("Not a top-level window".into());
        }
        let mut pid = 0;
        GetWindowThreadProcessId(source, Some(&mut pid));
        if pid == std::process::id() {
            return Err("Bloom's own windows have no live preview".into());
        }
        if IsIconic(source).as_bool() {
            return Err("The window is minimized".into());
        }
    }
    Ok(())
}

#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn register_live_thumbnail(
    app: AppHandle,
    target_label: String,
    source_hwnd: isize,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
) -> Result<u64, String> {
    let source = HWND(source_hwnd as *mut _);
    check_source(source)?;
    let target = app
        .get_webview_window(&target_label)
        .ok_or("No such window")?
        .hwnd()
        .map_err(|e| e.to_string())?;
    let mut thumbs = thumbs();
    if thumbs.len() >= MAX_THUMBS {
        thumbs.pop_first();
    }
    let handle = unsafe { DwmRegisterThumbnail(target, source) }.map_err(|e| e.to_string())?;
    // Let go by itself if it can't be placed.
    let thumb = Thumb {
        handle,
        label: target_label,
    };
    place(&app, &thumb, (x, y, width, height), Some(255))?;
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    thumbs.insert(id, thumb);
    Ok(id)
}

#[tauri::command(async)]
pub fn update_live_thumbnail(
    app: AppHandle,
    thumb_id: u64,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    opacity: Option<u8>,
) -> Result<(), String> {
    let thumbs = thumbs();
    let thumb = thumbs.get(&thumb_id).ok_or("No such preview")?;
    place(&app, thumb, (x, y, width, height), opacity)
}

#[tauri::command(async)]
pub fn unregister_live_thumbnail(thumb_id: u64) -> Result<(), String> {
    thumbs().remove(&thumb_id);
    Ok(())
}

/// Lets go of every preview, or of the ones in one window.
#[tauri::command(async)]
pub fn clear_live_thumbnails(target_label: Option<String>) -> Result<(), String> {
    thumbs().retain(|_, thumb| {
        target_label
            .as_ref()
            .is_some_and(|label| *label != thumb.label)
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT {
            left,
            top,
            right,
            bottom,
        }
    }

    #[test]
    fn a_box_of_the_page_lands_on_its_pixels() {
        assert_eq!(to_physical((10, 20, 200, 100), 1.0), rect(10, 20, 210, 120));
        assert_eq!(to_physical((10, 20, 200, 100), 1.5), rect(15, 30, 315, 180));
        // Neighbours share their edge at any scale.
        let (a, b) = (
            to_physical((0, 0, 33, 10), 1.25),
            to_physical((33, 0, 33, 10), 1.25),
        );
        assert_eq!(a.right, b.left);
    }

    #[test]
    fn a_window_keeps_its_shape() {
        let area = rect(100, 100, 300, 200);
        let wide = fit(SIZE { cx: 1920, cy: 480 }, area);
        assert_eq!(wide, rect(100, 125, 300, 175));
        let tall = fit(SIZE { cx: 500, cy: 1000 }, area);
        assert_eq!(tall, rect(175, 100, 225, 200));
        assert_eq!(fit(SIZE { cx: 0, cy: 0 }, area), area);
    }

    #[test]
    fn windows_without_a_live_picture_are_refused() {
        assert!(check_source(HWND::default())
            .unwrap_err()
            .starts_with("ERR_NOT_FOUND:"));
    }

    #[test]
    fn letting_go_twice_is_fine() {
        assert!(unregister_live_thumbnail(u64::MAX).is_ok());
        assert!(clear_live_thumbnails(Some("none".into())).is_ok());
    }
}
