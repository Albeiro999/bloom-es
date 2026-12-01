//! Average color of the desktop wallpaper, for the Island glow ("wallpaper").

use std::sync::Mutex;

use windows::core::{Interface, PCWSTR};
use windows::Win32::Foundation::GENERIC_READ;
use windows::Win32::Graphics::Gdi::{GetSysColor, COLOR_DESKTOP};
use windows::Win32::Graphics::Imaging::{
    CLSID_WICImagingFactory, GUID_WICPixelFormat32bppBGRA, IWICBitmapSource, IWICImagingFactory,
    WICBitmapDitherTypeNone, WICBitmapInterpolationModeFant, WICBitmapPaletteTypeCustom,
    WICDecodeMetadataCacheOnDemand,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
use windows::Win32::UI::WindowsAndMessaging::{
    SystemParametersInfoW, SPI_GETDESKWALLPAPER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

const SIDE: u32 = 16;

/// (cache key, "#rrggbb"). The key is the wallpaper path plus its modified
/// time (or the desktop color), so a changed wallpaper is noticed the next
/// time the color is asked for.
static CACHE: Mutex<Option<(String, String)>> = Mutex::new(None);

/// Weighted average of BGRA pixels. Nearly gray, black or white pixels are
/// ignored when enough colorful ones exist; colorful pixels weigh by their
/// saturation. Otherwise it is a plain average.
pub fn average_color(pixels: &[u8]) -> (u8, u8, u8) {
    let mut colorful = (0f64, 0f64, 0f64, 0f64); // r, g, b, weight
    let mut all = (0u64, 0u64, 0u64, 0u64); // r, g, b, count
    let mut colorful_count = 0usize;
    for px in pixels.chunks_exact(4) {
        let (b, g, r) = (px[0] as u64, px[1] as u64, px[2] as u64);
        all = (all.0 + r, all.1 + g, all.2 + b, all.3 + 1);
        let max = r.max(g).max(b);
        let min = r.min(g).min(b);
        let sat = if max == 0 {
            0.0
        } else {
            (max - min) as f64 / max as f64
        };
        if sat >= 0.25 && (40..=245).contains(&max) {
            colorful_count += 1;
            colorful = (
                colorful.0 + r as f64 * sat,
                colorful.1 + g as f64 * sat,
                colorful.2 + b as f64 * sat,
                colorful.3 + sat,
            );
        }
    }
    if all.3 == 0 {
        return (128, 128, 128);
    }
    // At least 1/16 of the pixels, so a few stray colored ones don't win.
    if colorful_count * 16 >= all.3 as usize {
        return (
            (colorful.0 / colorful.3).round() as u8,
            (colorful.1 / colorful.3).round() as u8,
            (colorful.2 / colorful.3).round() as u8,
        );
    }
    (
        (all.0 / all.3) as u8,
        (all.1 / all.3) as u8,
        (all.2 / all.3) as u8,
    )
}

fn to_hex((r, g, b): (u8, u8, u8)) -> String {
    format!("#{:02x}{:02x}{:02x}", r, g, b)
}

fn wallpaper_path() -> Option<String> {
    let mut buf = [0u16; 260];
    unsafe {
        SystemParametersInfoW(
            SPI_GETDESKWALLPAPER,
            buf.len() as u32,
            Some(buf.as_mut_ptr() as *mut _),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .ok()?;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    (len > 0).then(|| String::from_utf16_lossy(&buf[..len]))
}

/// The wallpaper scaled down to 16x16 BGRA, decoded with WIC. Needs COM
/// initialized on the calling thread.
fn decode_pixels(path: &str) -> windows::core::Result<Vec<u8>> {
    unsafe {
        let factory: IWICImagingFactory =
            CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)?;
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        let decoder = factory.CreateDecoderFromFilename(
            PCWSTR(wide.as_ptr()),
            None,
            GENERIC_READ,
            WICDecodeMetadataCacheOnDemand,
        )?;
        let frame = decoder.GetFrame(0)?;
        let converter = factory.CreateFormatConverter()?;
        converter.Initialize(
            &frame,
            &GUID_WICPixelFormat32bppBGRA,
            WICBitmapDitherTypeNone,
            None,
            0.0,
            WICBitmapPaletteTypeCustom,
        )?;
        let scaler = factory.CreateBitmapScaler()?;
        let source: IWICBitmapSource = converter.cast()?;
        scaler.Initialize(&source, SIDE, SIDE, WICBitmapInterpolationModeFant)?;
        let mut pixels = vec![0u8; (SIDE * SIDE * 4) as usize];
        scaler.CopyPixels(std::ptr::null(), SIDE * 4, &mut pixels)?;
        Ok(pixels)
    }
}

fn compute() -> Result<String, String> {
    let path = wallpaper_path();
    let desktop = unsafe { GetSysColor(COLOR_DESKTOP) }; // 0x00BBGGRR
    let key = match &path {
        Some(p) => {
            let modified = std::fs::metadata(p)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis())
                .unwrap_or(0);
            format!("{p}|{modified}")
        }
        None => format!("solid|{desktop}"),
    };
    if let Some((cached_key, hex)) = CACHE.lock().map_err(|e| e.to_string())?.as_ref() {
        if *cached_key == key {
            return Ok(hex.clone());
        }
    }

    let hex = match path {
        Some(p) => {
            let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
            let pixels = decode_pixels(&p);
            if com_initialized {
                unsafe { CoUninitialize() };
            }
            to_hex(average_color(&pixels.map_err(|e| e.to_string())?))
        }
        None => to_hex((
            (desktop & 0xff) as u8,
            ((desktop >> 8) & 0xff) as u8,
            ((desktop >> 16) & 0xff) as u8,
        )),
    };
    *CACHE.lock().map_err(|e| e.to_string())? = Some((key, hex.clone()));
    Ok(hex)
}

#[tauri::command]
pub async fn get_wallpaper_color() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(compute)
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bgra(r: u8, g: u8, b: u8, count: usize) -> Vec<u8> {
        (0..count).flat_map(|_| [b, g, r, 255]).collect()
    }

    #[test]
    fn empty_is_neutral_gray() {
        assert_eq!(average_color(&[]), (128, 128, 128));
    }

    #[test]
    fn solid_color_is_itself() {
        assert_eq!(average_color(&bgra(200, 40, 40, 256)), (200, 40, 40));
    }

    #[test]
    fn only_gray_falls_back_to_plain_average() {
        let mut px = bgra(0, 0, 0, 128);
        px.extend(bgra(255, 255, 255, 128));
        assert_eq!(average_color(&px), (127, 127, 127));
    }

    #[test]
    fn colorful_pixels_win_over_dark_background() {
        let mut px = bgra(10, 10, 10, 200);
        px.extend(bgra(30, 100, 220, 56));
        assert_eq!(average_color(&px), (30, 100, 220));
    }

    #[test]
    fn few_colorful_pixels_do_not_win() {
        let mut px = bgra(10, 10, 10, 250);
        px.extend(bgra(30, 100, 220, 6));
        let (r, g, b) = average_color(&px);
        assert!(r < 20 && g < 20 && b < 20, "{r} {g} {b}");
    }

    #[test]
    fn more_saturated_pixels_weigh_more() {
        let mut px = bgra(230, 0, 0, 32);
        px.extend(bgra(160, 120, 120, 32));
        let (r, g, _) = average_color(&px);
        assert!(r > 200 && g < 60, "{r} {g}");
    }

    #[test]
    fn hex_is_lowercase_padded() {
        assert_eq!(to_hex((1, 171, 255)), "#01abff");
    }
}
