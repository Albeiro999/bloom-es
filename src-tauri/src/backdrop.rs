//! Windows' own glass behind a window: what is under it, blurred or tinted.
//!
//! Windows draws it behind the whole window, inside its region (`window_region.rs`).

use tauri::{AppHandle, Manager};
use windows::core::w;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMSBT_MAINWINDOW, DWMSBT_NONE, DWMSBT_TABBEDWINDOW,
    DWMSBT_TRANSIENTWINDOW, DWMWA_SYSTEMBACKDROP_TYPE, DWM_SYSTEMBACKDROP_TYPE,
};
use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};

fn backdrop(mode: &str) -> Option<DWM_SYSTEMBACKDROP_TYPE> {
    Some(match mode {
        "none" => DWMSBT_NONE,
        "acrylic" => DWMSBT_TRANSIENTWINDOW,
        "mica" => DWMSBT_MAINWINDOW,
        "mica-alt" => DWMSBT_TABBEDWINDOW,
        _ => return None,
    })
}

/// "Transparency effects" in Windows' settings. On when it was never touched.
fn transparency_is_on() -> bool {
    let mut on = 1u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    unsafe {
        let _ = RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            w!("EnableTransparency"),
            RRF_RT_REG_DWORD,
            None,
            Some((&raw mut on).cast()),
            Some(&mut size),
        );
    }
    on != 0
}

/// Windows 10 and the first Windows 11 don't know this attribute and refuse it.
fn set(hwnd: HWND, backdrop: DWM_SYSTEMBACKDROP_TYPE) -> bool {
    unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_SYSTEMBACKDROP_TYPE,
            (&raw const backdrop).cast(),
            std::mem::size_of_val(&backdrop) as u32,
        )
    }
    .is_ok()
}

/// Puts `mode` behind a window, given its transparency setting. Whether it has a
/// glass now.
fn apply(hwnd: HWND, wanted: DWM_SYSTEMBACKDROP_TYPE, transparent: bool) -> bool {
    // Without transparency Windows would paint a solid sheet in its place.
    if wanted == DWMSBT_NONE || !transparent {
        set(hwnd, DWMSBT_NONE);
        return false;
    }
    set(hwnd, wanted)
}

/// Puts Windows' glass behind one of Bloom's windows: `acrylic`, `mica`, `mica-alt`,
/// or `none` to take it away. `false` when there is none: the page then draws its
/// own background, as always.
#[tauri::command(async)]
pub fn apply_window_backdrop(app: AppHandle, label: String, mode: String) -> Result<bool, String> {
    let wanted = backdrop(&mode).ok_or("Unknown backdrop")?;
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| crate::errors::coded(crate::errors::NOT_FOUND, "window"))?;
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    // The battery saver turns the transparency off too, without touching the setting.
    let transparent = transparency_is_on() && !crate::battery::saver_is_on();
    Ok(apply(hwnd, wanted, transparent))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_modes_are_taken() {
        assert_eq!(backdrop("acrylic"), Some(DWMSBT_TRANSIENTWINDOW));
        assert_eq!(backdrop("mica-alt"), Some(DWMSBT_TABBEDWINDOW));
        assert_eq!(backdrop("none"), Some(DWMSBT_NONE));
        assert_eq!(backdrop("Mica"), None);
        assert_eq!(backdrop(""), None);
    }

    #[test]
    fn there_is_no_glass_without_a_window_or_transparency() {
        let gone = HWND(0xB100_0002usize as *mut _);
        assert!(!apply(gone, DWMSBT_TRANSIENTWINDOW, true));
        assert!(!apply(gone, DWMSBT_TRANSIENTWINDOW, false));
        assert!(!apply(gone, DWMSBT_NONE, true));
    }
}
