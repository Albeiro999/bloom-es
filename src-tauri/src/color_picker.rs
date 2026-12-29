//! The colors around the pointer, for the magnifier that picks one.

use serde::Serialize;
use windows::Win32::Foundation::POINT;
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    MonitorFromPoint, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    DIB_RGB_COLORS, MONITOR_DEFAULTTONULL, SRCCOPY,
};
use windows::Win32::UI::HiDpi::{
    SetThreadDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};

/// 15×15 pixels.
const DEFAULT_RADIUS: u32 = 7;
const MAX_RADIUS: u32 = 32;

#[derive(Debug, Serialize)]
pub struct PixelGrid {
    /// The color of the middle, `#rrggbb`.
    hex: String,
    r: u8,
    g: u8,
    b: u8,
    /// Pixels on each side: `2 * radius + 1`.
    size: u32,
    /// Row by row from the top left, four numbers per pixel: red, green, blue
    /// and 255, as `ImageData` takes them. Black outside the screens.
    pixels: Vec<u8>,
}

/// The pixels as Windows gives them: blue, green, red and an unused byte.
fn grid(mut pixels: Vec<u8>, size: u32) -> PixelGrid {
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
        pixel[3] = 255;
    }
    let middle = (size * size / 2 * 4) as usize;
    let (r, g, b) = (pixels[middle], pixels[middle + 1], pixels[middle + 2]);
    PixelGrid {
        hex: format!("#{r:02x}{g:02x}{b:02x}"),
        r,
        g,
        b,
        size,
        pixels,
    }
}

unsafe fn copy_screen(left: i32, top: i32, size: u32) -> Option<Vec<u8>> {
    let side = size as i32;
    let screen = GetDC(None);
    let memory = CreateCompatibleDC(Some(screen));
    let bitmap = CreateCompatibleBitmap(screen, side, side);
    let before = SelectObject(memory, bitmap.into());
    let copied = BitBlt(memory, 0, 0, side, side, Some(screen), left, top, SRCCOPY).is_ok();
    // GetDIBits wants the bitmap out of the DC.
    SelectObject(memory, before);
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: side,
            // Negative: from the top down.
            biHeight: -side,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (size * size * 4) as usize];
    let rows = GetDIBits(
        memory,
        bitmap,
        0,
        size,
        Some(pixels.as_mut_ptr().cast()),
        &mut info,
        DIB_RGB_COLORS,
    );
    let _ = DeleteObject(bitmap.into());
    let _ = DeleteDC(memory);
    ReleaseDC(None, screen);
    (copied && rows == side).then_some(pixels)
}

fn capture(x: i32, y: i32, radius: u32) -> Result<PixelGrid, String> {
    let size = radius * 2 + 1;
    let pixels = unsafe {
        // Real pixels, on monitors with different scales too.
        let before = SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let is_on_screen = !MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONULL).is_invalid();
        let pixels = is_on_screen
            .then(|| copy_screen(x - radius as i32, y - radius as i32, size))
            .flatten();
        SetThreadDpiAwarenessContext(before);
        pixels
    };
    Ok(grid(pixels.ok_or("There is no screen there")?, size))
}

/// `x` and `y` are real pixels of the whole desktop, as the pointer's.
#[tauri::command]
pub async fn capture_pixel_grid(x: i32, y: i32, radius: Option<u32>) -> Result<PixelGrid, String> {
    let radius = radius.unwrap_or(DEFAULT_RADIUS).min(MAX_RADIUS);
    tauri::async_runtime::spawn_blocking(move || capture(x, y, radius))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_middle_pixel_is_the_color() {
        let mut pixels = vec![0u8; 3 * 3 * 4];
        // Blue, green and red, as Windows writes them.
        pixels[16..20].copy_from_slice(&[0x33, 0x22, 0x11, 0]);
        let grid = grid(pixels, 3);
        assert_eq!(grid.hex, "#112233");
        assert_eq!((grid.r, grid.g, grid.b), (0x11, 0x22, 0x33));
        assert_eq!(grid.pixels[16..20], [0x11, 0x22, 0x33, 255]);
        assert_eq!(grid.pixels[..4], [0, 0, 0, 255]);
    }

    #[test]
    fn there_is_no_color_outside_the_screens() {
        assert!(capture(i32::MAX / 2, i32::MAX / 2, 7).is_err());
    }

    /// Needs a screen that can be read, which a locked PC doesn't have.
    #[test]
    #[ignore]
    fn reads_the_screen() {
        let grid = capture(0, 0, DEFAULT_RADIUS).unwrap();
        assert_eq!((grid.size, grid.pixels.len()), (15, 15 * 15 * 4));
    }
}
