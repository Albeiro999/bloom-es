//! Colors of the desktop wallpaper: the average, for the Island glow
//! ("wallpaper"), and a small palette.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::core::{Interface, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, GENERIC_READ};
use windows::Win32::Graphics::Gdi::{GetSysColor, COLOR_DESKTOP};
use windows::Win32::Graphics::Imaging::{
    CLSID_WICImagingFactory, GUID_WICPixelFormat32bppBGRA, IWICBitmapSource, IWICImagingFactory,
    WICBitmapDitherTypeNone, WICBitmapInterpolationModeFant, WICBitmapPaletteTypeCustom,
    WICDecodeMetadataCacheOnDemand,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
    SystemParametersInfoW, SPI_GETDESKWALLPAPER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

/// Side of the scaled-down image the average color is taken from.
const SIDE: u32 = 16;

/// (cache key, "#rrggbb"). The key is the wallpaper path plus its modified
/// time (or the desktop color), so a changed wallpaper is noticed the next
/// time the color is asked for.
static CACHE: Mutex<Option<(String, String)>> = Mutex::new(None);

/// The saturation of a pixel that has color: not nearly gray, black or white.
fn colorful_weight(r: u8, g: u8, b: u8) -> Option<f64> {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let sat = if max == 0 {
        0.0
    } else {
        (max - min) as f64 / max as f64
    };
    (sat >= 0.25 && (40..=245).contains(&max)).then_some(sat)
}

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
        if let Some(sat) = colorful_weight(px[2], px[1], px[0]) {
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

/// The wallpaper scaled down to `side` x `side` BGRA, decoded with WIC. Needs COM
/// initialized on the calling thread.
///
/// An animation (more than one frame) yields up to 6 frames spread along it,
/// skipping the first (often a black fade-in); otherwise just frame 0.
fn decode_pixels(path: &str, side: u32) -> windows::core::Result<Vec<Vec<u8>>> {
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
        let count = decoder.GetFrameCount()?;
        let mut indexes: Vec<u32> = if count > 1 {
            (1..=6u32).map(|k| count * k / 7).collect()
        } else {
            vec![0]
        };
        indexes.dedup();
        let mut frames = Vec::new();
        for index in indexes {
            let frame = decoder.GetFrame(index)?;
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
            scaler.Initialize(&source, side, side, WICBitmapInterpolationModeFant)?;
            let mut pixels = vec![0u8; (side * side * 4) as usize];
            scaler.CopyPixels(std::ptr::null(), side * 4, &mut pixels)?;
            frames.push(pixels);
        }
        Ok(frames)
    }
}

/// The most vivid color: saturation times a factor that is 1 at mid
/// luminosity and falls to 0 at black/white. Nearly black or white colors are
/// discarded; None when nothing is left.
fn pick_best(colors: &[(u8, u8, u8)]) -> Option<(u8, u8, u8)> {
    let mut best: Option<(f64, (u8, u8, u8))> = None;
    for &(r, g, b) in colors {
        let lum = (r as f64 * 0.299 + g as f64 * 0.587 + b as f64 * 0.114) / 255.0;
        if !(0.1..=0.9).contains(&lum) {
            continue;
        }
        let max = r.max(g).max(b) as f64;
        let sat = if max == 0.0 {
            0.0
        } else {
            (max - r.min(g).min(b) as f64) / max
        };
        let score = sat * (1.0 - (lum - 0.5).abs() * 2.0);
        if best.is_none_or(|(s, _)| score > s) {
            best = Some((score, (r, g, b)));
        }
    }
    best.map(|(_, c)| c)
}

/// `decode_pixels`, initializing COM for the call.
fn frames_of(path: &str, side: u32) -> Result<Vec<Vec<u8>>, String> {
    let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
    let frames = decode_pixels(path, side);
    if com_initialized {
        unsafe { CoUninitialize() };
    }
    frames.map_err(|e| e.to_string())
}

/// Color of an image file. None when an animation has only near black or
/// white frames.
fn color_of(path: &str) -> Result<Option<(u8, u8, u8)>, String> {
    let colors: Vec<_> = frames_of(path, SIDE)?
        .iter()
        .map(|f| average_color(f))
        .collect();
    Ok(match colors.as_slice() {
        [single] => Some(*single),
        _ => pick_best(&colors),
    })
}

/// Folder of the wallpaper selected in Wallpaper Engine's config.json: the
/// first user with `selectedwallpapers`, preferring "Monitor0".
fn we_preview_from_config(config_json: &str) -> Option<String> {
    let config: serde_json::Value = serde_json::from_str(config_json).ok()?;
    let selected = config.as_object()?.values().find_map(|user| {
        user.pointer("/general/wallpaperconfig/selectedwallpapers")?
            .as_object()
    })?;
    let monitor = selected
        .get("Monitor0")
        .or_else(|| selected.values().next())?;
    let file = monitor.get("file")?.as_str()?;
    let dir = std::path::Path::new(file).parent()?;
    Some(dir.to_string_lossy().into_owned())
}

/// The `preview` file name from a Wallpaper Engine project.json (a bare name,
/// never a path).
fn preview_name(project_json: &str) -> Option<String> {
    let project: serde_json::Value = serde_json::from_str(project_json).ok()?;
    let name = project.get("preview")?.as_str()?;
    (std::path::Path::new(name).file_name()? == name).then(|| name.to_string())
}

/// Reads a small text file (at most 2 MB).
fn read_small(path: &std::path::Path) -> Option<String> {
    if std::fs::metadata(path).ok()?.len() > 2 * 1024 * 1024 {
        return None;
    }
    std::fs::read_to_string(path).ok()
}

fn is_wallpaper_engine(exe: &str) -> bool {
    exe.eq_ignore_ascii_case("wallpaper64.exe") || exe.eq_ignore_ascii_case("wallpaper32.exe")
}

/// Looks for Wallpaper Engine among all the programs that are running.
fn find_we_process() -> Option<u32> {
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
        let mut pid = None;
        while more && pid.is_none() {
            let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
            if is_wallpaper_engine(&String::from_utf16_lossy(&entry.szExeFile[..len])) {
                pid = Some(entry.th32ProcessID);
            }
            more = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);
        pid
    }
}

fn we_dir_of(pid: u32) -> Option<std::path::PathBuf> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut size = buf.len() as u32;
        let queried = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut size,
        );
        let _ = CloseHandle(process);
        queried.ok()?;
        let exe = std::path::PathBuf::from(String::from_utf16_lossy(&buf[..size as usize]));
        let name = exe.file_name()?.to_str()?;
        is_wallpaper_engine(name).then(|| exe.parent().map(|p| p.to_path_buf()))?
    }
}

/// Folder of the running Wallpaper Engine executable. Its process is looked for
/// once a minute at most, or when the one found has ended.
fn we_exe_dir() -> Option<std::path::PathBuf> {
    static FOUND: Mutex<Option<(Instant, Option<u32>)>> = Mutex::new(None);
    let mut found = FOUND.lock().ok()?;
    if let Some((at, pid)) = *found {
        let dir = pid.and_then(we_dir_of);
        if at.elapsed() < Duration::from_secs(60) && (pid.is_none() || dir.is_some()) {
            return dir;
        }
    }
    let pid = find_we_process();
    *found = Some((Instant::now(), pid));
    we_dir_of(pid?)
}

/// The preview image of the wallpaper currently shown by Wallpaper Engine.
fn we_preview_path() -> Option<String> {
    let dir = we_exe_dir()?;
    let config = read_small(&dir.join("config.json"))?;
    let wallpaper_dir = std::path::PathBuf::from(we_preview_from_config(&config)?);
    let project = read_small(&wallpaper_dir.join("project.json"))?;
    let preview = wallpaper_dir.join(preview_name(&project)?);
    preview
        .is_file()
        .then(|| preview.to_string_lossy().into_owned())
}

/// The wallpaper on screen now.
struct Shown {
    /// The image to read: Wallpaper Engine's preview, else the Windows one.
    path: Option<String>,
    windows_path: Option<String>,
    /// The desktop's solid color.
    desktop: (u8, u8, u8),
    /// Changes whenever the wallpaper does.
    key: String,
}

fn shown() -> Shown {
    let windows_path = wallpaper_path();
    let path = we_preview_path().or_else(|| windows_path.clone());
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
    Shown {
        path,
        windows_path,
        desktop: (
            (desktop & 0xff) as u8,
            ((desktop >> 8) & 0xff) as u8,
            ((desktop >> 16) & 0xff) as u8,
        ),
        key,
    }
}

/// Runs `read` on the shown image, falling back to the Windows wallpaper. None
/// when only the desktop color is left.
fn read_shown<T>(
    shown: &Shown,
    read: impl Fn(&str) -> Result<Option<T>, String>,
) -> Result<Option<T>, String> {
    let Some(p) = &shown.path else {
        return Ok(None);
    };
    match read(p) {
        Ok(Some(value)) => Ok(Some(value)),
        Err(e) if shown.windows_path.as_ref() == Some(p) => Err(e),
        // Only black/white animation frames, or a Wallpaper Engine preview
        // that can't be decoded: use the Windows wallpaper.
        _ => match &shown.windows_path {
            Some(w) => read(w),
            None => Ok(None),
        },
    }
}

fn compute() -> Result<String, String> {
    let shown = shown();
    if let Some((cached_key, hex)) = CACHE.lock().map_err(|e| e.to_string())?.as_ref() {
        if *cached_key == shown.key {
            return Ok(hex.clone());
        }
    }
    let hex = to_hex(read_shown(&shown, color_of)?.unwrap_or(shown.desktop));
    *CACHE.lock().map_err(|e| e.to_string())? = Some((shown.key, hex.clone()));
    Ok(hex)
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct WallpaperPalette {
    pub dominant: String,
    pub surface: String,
    pub accent: String,
    pub colors: Vec<String>,
}

/// Like CACHE. The palette is None for a wallpaper without color, whose answer
/// is Windows' accent: that one changes on its own, so it is never stored.
static PALETTE_CACHE: Mutex<Option<(String, Option<WallpaperPalette>)>> = Mutex::new(None);

/// Hue in degrees; 0 for grays.
fn hue((r, g, b): (u8, u8, u8)) -> f64 {
    let (r, g, b) = (r as f64, g as f64, b as f64);
    let max = r.max(g).max(b);
    let range = max - r.min(g).min(b);
    if range == 0.0 {
        0.0
    } else if max == r {
        60.0 * ((g - b) / range).rem_euclid(6.0)
    } else if max == g {
        60.0 * ((b - r) / range + 2.0)
    } else {
        60.0 * ((r - g) / range + 4.0)
    }
}

/// The color very darkened, as a background for white text. No channel ends up
/// above 76, which keeps the WCAG contrast with white well over 4.5.
fn surface_of((r, g, b): (u8, u8, u8)) -> (u8, u8, u8) {
    let dark = |c: u8| (c as f64 * 0.3) as u8;
    (dark(r), dark(g), dark(b))
}

/// `colors` goes from most to least present and is never empty.
fn palette_from(colors: &[(u8, u8, u8)]) -> WallpaperPalette {
    let dominant = colors[0];
    WallpaperPalette {
        dominant: to_hex(dominant),
        surface: to_hex(surface_of(dominant)),
        accent: to_hex(pick_best(colors).unwrap_or(dominant)),
        colors: colors.iter().map(|&c| to_hex(c)).collect(),
    }
}

/// Up to four distinct colors of BGRA pixels, from 24 hue buckets weighed by
/// saturation. None when too few pixels have color.
fn palette_of(pixels: &[u8]) -> Option<WallpaperPalette> {
    let mut buckets = [(0f64, 0f64, 0f64, 0f64); 24]; // r, g, b, weight
    let mut colorful = 0usize;
    for px in pixels.chunks_exact(4) {
        let (b, g, r) = (px[0], px[1], px[2]);
        let Some(sat) = colorful_weight(r, g, b) else {
            continue;
        };
        colorful += 1;
        let bucket = &mut buckets[(hue((r, g, b)) / 15.0) as usize % 24];
        bucket.0 += r as f64 * sat;
        bucket.1 += g as f64 * sat;
        bucket.2 += b as f64 * sat;
        bucket.3 += sat;
    }
    // The same 1/16 as average_color.
    if colorful == 0 || colorful * 16 < pixels.len() / 4 {
        return None;
    }
    buckets.sort_by(|a, b| b.3.total_cmp(&a.3));
    let mut colors: Vec<(u8, u8, u8)> = Vec::new();
    for (r, g, b, weight) in buckets {
        if weight == 0.0 || colors.len() == 4 {
            break;
        }
        let mean = |sum: f64| (sum / weight).round() as u8;
        let color = (mean(r), mean(g), mean(b));
        // Hues are a circle: 350 and 5 are neighbors.
        let near = |&other: &(u8, u8, u8)| {
            let apart = (hue(color) - hue(other)).abs();
            apart.min(360.0 - apart) < 30.0
        };
        if !colors.iter().any(near) {
            colors.push(color);
        }
    }
    Some(palette_from(&colors))
}

fn parse_hex(hex: &str) -> Option<(u8, u8, u8)> {
    let n = u32::from_str_radix(hex.strip_prefix('#')?, 16).ok()?;
    Some(((n >> 16) as u8, (n >> 8) as u8, n as u8))
}

/// The palette of the wallpaper itself, or None when it has no color.
fn wallpaper_palette() -> Result<Option<WallpaperPalette>, String> {
    let shown = shown();
    if let Some((cached_key, palette)) = PALETTE_CACHE.lock().map_err(|e| e.to_string())?.as_ref() {
        if *cached_key == shown.key {
            return Ok(palette.clone());
        }
    }
    // All the frames of an animation count together.
    let pixels = read_shown(&shown, |p| Ok(Some(frames_of(p, 64)?.concat())))?;
    let (r, g, b) = shown.desktop;
    let palette = palette_of(&pixels.unwrap_or_else(|| vec![b, g, r, 255]));
    *PALETTE_CACHE.lock().map_err(|e| e.to_string())? = Some((shown.key, palette.clone()));
    Ok(palette)
}

fn compute_palette() -> Result<WallpaperPalette, String> {
    if let Some(palette) = wallpaper_palette()? {
        return Ok(palette);
    }
    let accent = crate::commands::get_system_accent_color()?;
    let color = parse_hex(&accent).ok_or_else(|| format!("Invalid accent color: {accent}"))?;
    Ok(palette_from(&[color]))
}

#[tauri::command]
pub async fn get_wallpaper_palette() -> Result<WallpaperPalette, String> {
    tauri::async_runtime::spawn_blocking(compute_palette)
        .await
        .map_err(|e| e.to_string())?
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

    const CONFIG: &str = r#"{"ALBEIRO":{"general":{"wallpaperconfig":{"selectedwallpapers":{
        "Monitor1":{"file":"C:/ws/222/scene.pkg"},
        "Monitor0":{"file":"C:/ws/111/scene.pkg"}}}}}}"#;

    #[test]
    fn we_config_prefers_monitor0() {
        assert_eq!(we_preview_from_config(CONFIG).as_deref(), Some("C:/ws/111"));
    }

    #[test]
    fn we_config_falls_back_to_first_monitor() {
        let c = r#"{"U":{"general":{"wallpaperconfig":{"selectedwallpapers":{"Monitor1":{"file":"C:/ws/222/a.mp4"}}}}}}"#;
        assert_eq!(we_preview_from_config(c).as_deref(), Some("C:/ws/222"));
    }

    #[test]
    fn we_config_skips_user_without_selection() {
        let c = r#"{"A":{"general":{}},"B":{"general":{"wallpaperconfig":{"selectedwallpapers":{"Monitor0":{"file":"C:/ws/9/x.pkg"}}}}}}"#;
        assert_eq!(we_preview_from_config(c).as_deref(), Some("C:/ws/9"));
    }

    #[test]
    fn we_config_without_selection_is_none() {
        assert_eq!(we_preview_from_config(r#"{"A":{"general":{}}}"#), None);
    }

    #[test]
    fn we_config_invalid_json_is_none() {
        assert_eq!(we_preview_from_config("{nope"), None);
    }

    #[test]
    fn preview_name_reads_field() {
        assert_eq!(
            preview_name(r#"{"title":"x","preview":"preview.gif"}"#).as_deref(),
            Some("preview.gif")
        );
    }

    #[test]
    fn preview_name_missing_or_invalid_is_none() {
        assert_eq!(preview_name(r#"{"title":"x"}"#), None);
        assert_eq!(preview_name("{nope"), None);
        assert_eq!(preview_name(r#"{"preview":"../x.gif"}"#), None);
    }

    #[test]
    fn pick_best_prefers_red_over_black() {
        let colors = [(0, 0, 0), (200, 30, 30), (3, 3, 3)];
        assert_eq!(pick_best(&colors), Some((200, 30, 30)));
    }

    #[test]
    fn pick_best_all_black_or_white_is_none() {
        assert_eq!(pick_best(&[(0, 0, 0), (5, 5, 5), (255, 255, 255)]), None);
    }

    #[test]
    fn pick_best_empty_is_none() {
        assert_eq!(pick_best(&[]), None);
    }

    #[test]
    fn palette_orders_colors_by_presence() {
        let mut px = bgra(30, 30, 200, 100);
        px.extend(bgra(200, 30, 30, 200));
        let palette = palette_of(&px).unwrap();
        assert_eq!(palette.dominant, "#c81e1e");
        assert_eq!(palette.colors, ["#c81e1e", "#1e1ec8"]);
    }

    #[test]
    fn neighbor_hues_across_zero_are_one_color() {
        let mut px = bgra(220, 40, 70, 100); // 350 degrees
        px.extend(bgra(220, 55, 40, 100)); // 5 degrees
        assert_eq!(palette_of(&px).unwrap().colors.len(), 1);
    }

    #[test]
    fn palette_needs_enough_color() {
        assert_eq!(palette_of(&[]), None);
        assert_eq!(palette_of(&bgra(128, 128, 128, 256)), None);
        let mut px = bgra(10, 10, 10, 250);
        px.extend(bgra(30, 100, 220, 6));
        assert_eq!(palette_of(&px), None);
    }

    #[test]
    fn surface_contrasts_with_white() {
        let linear = |c: u8| {
            let c = c as f64 / 255.0;
            if c <= 0.04045 {
                c / 12.92
            } else {
                ((c + 0.055) / 1.055).powf(2.4)
            }
        };
        for color in [(255, 255, 0), (135, 206, 235), (255, 0, 0)] {
            let (r, g, b) = surface_of(color);
            let luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
            assert!(1.05 / (luminance + 0.05) >= 4.5, "{color:?}");
        }
    }

    #[test]
    fn palette_has_at_most_four_colors() {
        let px: Vec<u8> = [
            (220, 30, 30),
            (220, 220, 30),
            (30, 220, 30),
            (30, 220, 220),
            (30, 30, 220),
            (220, 30, 220),
        ]
        .iter()
        .flat_map(|&(r, g, b)| bgra(r, g, b, 10))
        .collect();
        assert_eq!(palette_of(&px).unwrap().colors.len(), 4);
    }

    #[test]
    fn parses_hex_colors() {
        assert_eq!(parse_hex("#01abff"), Some((1, 171, 255)));
        assert_eq!(parse_hex("01abff"), None);
    }

    #[test]
    #[ignore]
    fn print_current_color() {
        println!("we preview: {:?}", we_preview_path());
        println!("color: {:?}", compute());
    }
}
