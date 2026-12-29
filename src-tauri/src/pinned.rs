//! Captures pinned on top of everything. Each one is a plain window that only draws
//! its picture, not a WebView2: it takes the memory of the picture while it's open
//! and nothing once it closes.
//!
//! It is dragged from anywhere. The wheel changes its size, Ctrl and the wheel how
//! much shows through it, and a double click or Escape closes it.

use image::RgbaImage;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{channel, Sender};
use tauri::AppHandle;
use windows::core::{w, HSTRING};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    BeginPaint, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, EndPaint,
    GetMonitorInfoW, InvalidateRect, MonitorFromPoint, SelectObject, SetBrushOrgEx,
    SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HALFTONE, HBITMAP,
    HDC, MONITORINFO, MONITOR_DEFAULTTONEAREST, PAINTSTRUCT, SRCCOPY,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetCursorPos, GetMessageW,
    GetWindowLongPtrW, GetWindowRect, LoadCursorW, PostQuitMessage, RegisterClassExW,
    SetLayeredWindowAttributes, SetWindowLongPtrW, SetWindowPos, TranslateMessage, GWLP_USERDATA,
    HTCAPTION, IDC_SIZEALL, LWA_ALPHA, MSG, SWP_NOACTIVATE, SWP_NOZORDER, SWP_SHOWWINDOW,
    WM_ERASEBKGND, WM_KEYDOWN, WM_MOUSEWHEEL, WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDBLCLK,
    WM_PAINT, WNDCLASSEXW, WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
};

/// Smallest side, in pixels: one smaller could not be found again.
const MIN_SIDE: f64 = 48.0;
/// Largest side: four 4K screens.
const MAX_SIDE: f64 = 15_360.0;
/// How much a notch of the wheel changes the size, and the opacity (of 255).
const SIZE_STEP: f64 = 1.1;
const OPACITY_STEP: i32 = 20;
const MIN_OPACITY: i32 = 50;
/// Part of the screen a new pin can take: a whole-screen one would hide it all.
const MAX_SHARE: f64 = 0.8;
const MK_CONTROL: usize = 0x0008;

struct Pin {
    /// The picture, ready to be drawn.
    dc: HDC,
    bitmap: HBITMAP,
    width: i32,
    height: i32,
    scale: f64,
    opacity: i32,
}

impl Pin {
    unsafe fn new(picture: &RgbaImage) -> windows::core::Result<Self> {
        let (width, height) = (picture.width() as i32, picture.height() as i32);
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                // Negative: the first row is the top one.
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits = std::ptr::null_mut();
        let bitmap = CreateDIBSection(None, &info, DIB_RGB_COLORS, &mut bits, None, 0)?;
        let bytes = std::slice::from_raw_parts_mut(bits.cast::<u8>(), picture.as_raw().len());
        for (to, from) in bytes
            .chunks_exact_mut(4)
            .zip(picture.as_raw().chunks_exact(4))
        {
            to.copy_from_slice(&[from[2], from[1], from[0], 255]);
        }
        let dc = CreateCompatibleDC(None);
        SelectObject(dc, bitmap.into());
        Ok(Self {
            dc,
            bitmap,
            width,
            height,
            scale: 1.0,
            opacity: 255,
        })
    }
}

impl Drop for Pin {
    fn drop(&mut self) {
        unsafe {
            let _ = DeleteDC(self.dc);
            let _ = DeleteObject(self.bitmap.into());
        }
    }
}

/// `scale` within what a picture of this size can have.
fn fit_scale(scale: f64, width: i32, height: i32) -> f64 {
    let (short, long) = (width.min(height).max(1), width.max(height).max(1));
    // A long strip is as thin as it is: it never grows only to be wide enough.
    let least = (MIN_SIDE / f64::from(short)).min(1.0);
    scale.clamp(least, (MAX_SIDE / f64::from(long)).max(least))
}

fn scaled((width, height): (i32, i32), scale: f64) -> (i32, i32) {
    let side = |side: i32| ((f64::from(side) * scale).round() as i32).max(1);
    (side(width), side(height))
}

/// Where a side starts after going from `old` to `new` pixels, so what is under the
/// pointer stays there.
fn anchored(start: i32, old: i32, new: i32, pointer: i32) -> i32 {
    let share = f64::from(pointer - start) / f64::from(old.max(1));
    pointer - (share * f64::from(new)).round() as i32
}

/// The first size of a picture and its place, in the middle of the screen's `area`.
/// Each pin is a little lower than the one before.
fn first_place((width, height): (i32, i32), area: RECT, number: u32) -> (f64, RECT) {
    let (wide, high) = (area.right - area.left, area.bottom - area.top);
    let room = |side: i32, picture: i32| f64::from(side) * MAX_SHARE / f64::from(picture.max(1));
    let scale = room(wide, width).min(room(high, height)).min(1.0);
    let scale = fit_scale(scale, width, height);
    let (width, height) = scaled((width, height), scale);
    let step = (number % 8) as i32 * 24;
    let left = area.left + (wide - width) / 2 + step;
    let top = area.top + (high - height) / 2 + step;
    let place = RECT {
        left,
        top,
        right: left + width,
        bottom: top + height,
    };
    (scale, place)
}

unsafe fn pin_of<'a>(hwnd: HWND) -> Option<&'a mut Pin> {
    (GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut Pin).as_mut()
}

unsafe fn wheel(hwnd: HWND, pin: &mut Pin, turns: f64, ctrl: bool) {
    if ctrl {
        let opacity = pin.opacity + (turns * f64::from(OPACITY_STEP)) as i32;
        pin.opacity = opacity.clamp(MIN_OPACITY, 255);
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), pin.opacity as u8, LWA_ALPHA);
        return;
    }
    let (mut place, mut pointer) = (RECT::default(), POINT::default());
    if GetWindowRect(hwnd, &mut place).is_err() || GetCursorPos(&mut pointer).is_err() {
        return;
    }
    pin.scale = fit_scale(pin.scale * SIZE_STEP.powf(turns), pin.width, pin.height);
    let (width, height) = scaled((pin.width, pin.height), pin.scale);
    let left = anchored(place.left, place.right - place.left, width, pointer.x);
    let top = anchored(place.top, place.bottom - place.top, height, pointer.y);
    let flags = SWP_NOACTIVATE | SWP_NOZORDER;
    let _ = SetWindowPos(hwnd, None, left, top, width, height, flags);
    let _ = InvalidateRect(Some(hwnd), None, false);
}

unsafe fn paint(hwnd: HWND, pin: &Pin) {
    let mut paint = PAINTSTRUCT::default();
    let dc = BeginPaint(hwnd, &mut paint);
    let (width, height) = scaled((pin.width, pin.height), pin.scale);
    SetStretchBltMode(dc, HALFTONE);
    let _ = SetBrushOrgEx(dc, 0, 0, None);
    let _ = StretchBlt(
        dc,
        0,
        0,
        width,
        height,
        Some(pin.dc),
        0,
        0,
        pin.width,
        pin.height,
        SRCCOPY,
    );
    let _ = EndPaint(hwnd, &paint);
}

unsafe extern "system" fn pin_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let Some(pin) = pin_of(hwnd) else {
        return DefWindowProcW(hwnd, message, wparam, lparam);
    };
    match message {
        // Dragged from anywhere, as from a title bar.
        WM_NCHITTEST => return LRESULT(HTCAPTION as isize),
        WM_ERASEBKGND => return LRESULT(1),
        WM_PAINT => paint(hwnd, pin),
        WM_MOUSEWHEEL => {
            let turns = f64::from((wparam.0 >> 16) as u16 as i16) / 120.0;
            wheel(hwnd, pin, turns, wparam.0 & MK_CONTROL != 0);
        }
        WM_NCLBUTTONDBLCLK => {
            let _ = DestroyWindow(hwnd);
        }
        WM_KEYDOWN if wparam.0 == usize::from(VK_ESCAPE.0) => {
            let _ = DestroyWindow(hwnd);
        }
        WM_NCDESTROY => {
            let pin = SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0) as *mut Pin;
            drop(Box::from_raw(pin));
            PostQuitMessage(0);
            return DefWindowProcW(hwnd, message, wparam, lparam);
        }
        _ => return DefWindowProcW(hwnd, message, wparam, lparam),
    }
    LRESULT(0)
}

unsafe fn open(picture: &RgbaImage, label: &str, number: u32) -> windows::core::Result<HWND> {
    let instance = GetModuleHandleW(None)?.into();
    let class_name = w!("BloomPin");
    let class = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
        lpfnWndProc: Some(pin_proc),
        hInstance: instance,
        hCursor: LoadCursorW(None, IDC_SIZEALL)?,
        lpszClassName: class_name,
        ..Default::default()
    };
    // Fails from the second one on: the class is already there.
    RegisterClassExW(&class);

    let mut pointer = POINT::default();
    let _ = GetCursorPos(&mut pointer);
    let mut screen = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let _ = GetMonitorInfoW(
        MonitorFromPoint(pointer, MONITOR_DEFAULTTONEAREST),
        &mut screen,
    );
    let mut pin = Box::new(Pin::new(picture)?);
    let (scale, place) = first_place((pin.width, pin.height), screen.rcWork, number);
    pin.scale = scale;
    let (width, height) = (place.right - place.left, place.bottom - place.top);
    let hwnd = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_LAYERED,
        class_name,
        &HSTRING::from(label),
        WS_POPUP,
        place.left,
        place.top,
        width,
        height,
        None,
        None,
        Some(instance),
        None,
    )?;
    SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA)?;
    SetWindowLongPtrW(hwnd, GWLP_USERDATA, Box::into_raw(pin) as isize);
    // Who was writing keeps the keyboard.
    let flags = SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW;
    let _ = SetWindowPos(hwnd, None, place.left, place.top, width, height, flags);
    let _ = InvalidateRect(Some(hwnd), None, false);
    Ok(hwnd)
}

/// The life of a pin, in a thread that ends with it.
fn run(picture: RgbaImage, label: &str, number: u32, opened: Sender<Result<isize, String>>) {
    let window = unsafe { open(&picture, label, number) };
    // From here on the window has its own.
    drop(picture);
    let ready = window.is_ok();
    let _ = opened.send(
        window
            .map(|hwnd| hwnd.0 as isize)
            .map_err(|e| e.to_string()),
    );
    if !ready {
        return;
    }
    let mut message = MSG::default();
    unsafe {
        while GetMessageW(&mut message, None, 0, 0).0 > 0 {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
}

/// Pins a picture and returns the name of its window (`pin-<id>`) and its handle.
fn pin(path: &Path) -> Result<(String, isize), String> {
    static NEXT: AtomicU32 = AtomicU32::new(1);
    let picture = crate::captures::open_image(path)?.into_rgba8();
    let number = NEXT.fetch_add(1, Ordering::Relaxed);
    let label = format!("pin-{number}");
    let (opened, window) = channel();
    let title = label.clone();
    std::thread::spawn(move || run(picture, &title, number, opened));
    let hwnd = window.recv().map_err(|e| e.to_string())??;
    Ok((label, hwnd))
}

/// Pins a capture, or a picture of the shelf, on top of every window.
#[tauri::command]
pub async fn open_pinned_capture(app: AppHandle, path: String) -> Result<String, String> {
    if !crate::shelf::holds(&path) && !crate::captures::is_in_folder(&app, Path::new(&path)) {
        return Err(crate::errors::coded(
            crate::errors::ACCESS_DENIED,
            "not a capture",
        ));
    }
    tauri::async_runtime::spawn_blocking(move || pin(&PathBuf::from(path)))
        .await
        .map_err(|e| e.to_string())?
        .map(|(label, _)| label)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};
    use windows::Win32::UI::WindowsAndMessaging::{IsWindow, SendMessageW};

    const SCREEN: RECT = RECT {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1040,
    };

    #[test]
    fn a_pin_starts_whole_in_its_screen() {
        let (scale, place) = first_place((400, 300), SCREEN, 0);
        assert_eq!(scale, 1.0);
        assert_eq!((place.left, place.top), (760, 370));
        // A capture of the whole screen leaves room around it.
        let (scale, place) = first_place((1920, 1080), SCREEN, 0);
        assert!(scale < 0.8);
        assert!(place.top > 0 && place.bottom < 1040);
        let (_, next) = first_place((400, 300), SCREEN, 1);
        assert_eq!((next.left, next.top), (784, 394));
    }

    #[test]
    fn the_size_has_limits() {
        assert_eq!(fit_scale(0.0001, 480, 960), 0.1);
        assert_eq!(fit_scale(1000.0, 1536, 100), 10.0);
        assert_eq!(fit_scale(2.0, 300, 200), 2.0);
        // A thin strip is not made bigger than it is.
        assert_eq!(fit_scale(1.0, 1000, 10), 1.0);
        assert_eq!(scaled((1, 1), 0.1), (1, 1));
    }

    #[test]
    fn what_is_under_the_pointer_stays_there() {
        assert_eq!(anchored(100, 200, 400, 200), 0);
        assert_eq!(anchored(100, 200, 400, 100), 100);
        assert_eq!(anchored(100, 200, 100, 300), 200);
    }

    /// Shows a small window for a moment, where nobody clicks.
    #[test]
    #[ignore = "shows a window for a moment; run explicitly"]
    fn a_closed_pin_leaves_nothing() {
        let path = std::env::temp_dir().join(format!("bloom-pin-{}.png", std::process::id()));
        RgbaImage::from_pixel(120, 80, image::Rgba([200, 40, 40, 255]))
            .save(&path)
            .unwrap();
        let (label, hwnd) = pin(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert!(label.starts_with("pin-"));
        let hwnd = HWND(hwnd as *mut _);
        let send = |message, wparam| unsafe {
            SendMessageW(hwnd, message, Some(WPARAM(wparam)), Some(LPARAM(0)))
        };
        let size = || {
            let mut place = RECT::default();
            unsafe { GetWindowRect(hwnd, &mut place) }.unwrap();
            (place.right - place.left, place.bottom - place.top)
        };
        assert_eq!(size(), (120, 80));
        send(WM_MOUSEWHEEL, 120 << 16);
        assert_eq!(size(), (132, 88));
        send(WM_MOUSEWHEEL, 120 << 16 | MK_CONTROL);
        assert_eq!(size(), (132, 88));
        send(WM_KEYDOWN, usize::from(VK_ESCAPE.0));
        let closing = Instant::now();
        while unsafe { IsWindow(Some(hwnd)) }.as_bool() {
            assert!(closing.elapsed() < Duration::from_secs(5));
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}
