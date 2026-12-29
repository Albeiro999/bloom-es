//! Other programs' windows: put them in a part of the screen, keep them on top
//! and make them see-through. What Bloom changes in how they look goes back to
//! what it was when Bloom closes.

use std::collections::BTreeMap;
use std::sync::Mutex;
use windows::Win32::Foundation::{COLORREF, HWND, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromWindow, RedrawWindow, HMONITOR, MONITORINFO,
    MONITOR_DEFAULTTONEAREST, RDW_ALLCHILDREN, RDW_ERASE, RDW_FRAME, RDW_INVALIDATE,
};
use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetLayeredWindowAttributes, GetWindowDisplayAffinity,
    GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsHungAppWindow, IsIconic, IsZoomed,
    SetLayeredWindowAttributes, SetWindowLongW, SetWindowPos, ShowWindow, GWL_EXSTYLE, GWL_STYLE,
    HWND_NOTOPMOST, HWND_TOPMOST, LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA, SET_WINDOW_POS_FLAGS,
    SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SW_MAXIMIZE,
    SW_SHOWNORMAL, WS_EX_LAYERED, WS_EX_TOPMOST, WS_THICKFRAME,
};

use crate::errors::{coded, from_hresult, ACCESS_DENIED, BUSY};

/// A part of the work area, in 24ths of its width and height: left, top, right
/// and bottom.
fn part(preset: &str) -> Option<[i32; 4]> {
    Some(match preset {
        "left" => [0, 0, 12, 24],
        "right" => [12, 0, 24, 24],
        "top" => [0, 0, 24, 12],
        "bottom" => [0, 12, 24, 24],
        "top-left" => [0, 0, 12, 12],
        "top-right" => [12, 0, 24, 12],
        "bottom-left" => [0, 12, 12, 24],
        "bottom-right" => [12, 12, 24, 24],
        "left-third" => [0, 0, 8, 24],
        "center-third" => [8, 0, 16, 24],
        "right-third" => [16, 0, 24, 24],
        "left-two-thirds" => [0, 0, 16, 24],
        "right-two-thirds" => [8, 0, 24, 24],
        "center-75" => [3, 3, 21, 21],
        _ => return None,
    })
}

fn width(rect: &RECT) -> i32 {
    rect.right - rect.left
}

fn height(rect: &RECT) -> i32 {
    rect.bottom - rect.top
}

fn part_of(work: &RECT, [left, top, right, bottom]: [i32; 4]) -> RECT {
    RECT {
        left: work.left + width(work) * left / 24,
        top: work.top + height(work) * top / 24,
        right: work.left + width(work) * right / 24,
        bottom: work.top + height(work) * bottom / 24,
    }
}

/// `rect` in the same place of another work area, as large in proportion.
fn moved(rect: &RECT, from: &RECT, to: &RECT) -> RECT {
    let along = |value: i32, start: i32, size: i32, to_start: i32, to_size: i32| {
        let size = i64::from(size.max(1));
        to_start + (i64::from(value - start) * i64::from(to_size) / size) as i32
    };
    let x = |value| along(value, from.left, width(from), to.left, width(to));
    let y = |value| along(value, from.top, height(from), to.top, height(to));
    RECT {
        left: x(rect.left),
        top: y(rect.top),
        right: x(rect.right),
        bottom: y(rect.bottom),
    }
}

/// Where a window that did not take the size of `slot` goes: a smaller one in
/// its middle, and a larger one from its corner, without leaving the work area.
fn settled(seen: &RECT, slot: &RECT, work: &RECT) -> (i32, i32) {
    let along = |size: i32, start: i32, end: i32, first: i32, last: i32| {
        let middle = start + ((end - start - size) / 2).max(0);
        middle.min(last - size).max(first)
    };
    (
        along(width(seen), slot.left, slot.right, work.left, work.right),
        along(height(seen), slot.top, slot.bottom, work.top, work.bottom),
    )
}

/// The monitor after `current`, from left to right and then from top to bottom.
/// `None` with a single one.
fn next_monitor(mut monitors: Vec<(isize, RECT)>, current: isize) -> Option<(isize, RECT)> {
    monitors.sort_by_key(|(_, work)| (work.left, work.top));
    let index = monitors.iter().position(|(id, _)| *id == current)?;
    let next = monitors[(index + 1) % monitors.len()];
    (next.0 != current).then_some(next)
}

/// The monitor without its taskbars, Bloom's included.
unsafe fn work_area(monitor: HMONITOR) -> Option<RECT> {
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    GetMonitorInfoW(monitor, &mut info)
        .as_bool()
        .then_some(info.rcWork)
}

/// A window of another program that can be changed now: not Bloom's, nor the
/// desktop or a taskbar, and one that answers (Windows waits for it).
fn changeable(hwnd: isize) -> Result<HWND, String> {
    let window = HWND(hwnd as *mut _);
    crate::commands::check_foreign_window(window)?;
    let mut class = [0u16; 64];
    let length = unsafe { GetClassNameW(window, &mut class) } as usize;
    let class = String::from_utf16_lossy(&class[..length]);
    let shell = [
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
    ];
    if shell.contains(&class.as_str()) {
        return Err(coded(ACCESS_DENIED, class));
    }
    if unsafe { IsHungAppWindow(window) }.as_bool() {
        return Err(coded(BUSY, "the window does not answer"));
    }
    Ok(window)
}

fn failed(error: windows::core::Error) -> String {
    from_hresult(error.code(), format!("window: {error}"))
}

/// The window as it is seen, and as Windows measures it: with the invisible
/// borders it is resized from.
unsafe fn bounds(window: HWND) -> Result<(RECT, RECT), String> {
    let mut whole = RECT::default();
    GetWindowRect(window, &mut whole).map_err(failed)?;
    let mut seen = RECT::default();
    let read = DwmGetWindowAttribute(
        window,
        DWMWA_EXTENDED_FRAME_BOUNDS,
        (&raw mut seen).cast(),
        std::mem::size_of::<RECT>() as u32,
    );
    if read.is_err() || width(&seen) <= 0 {
        seen = whole;
    }
    Ok((seen, whole))
}

/// Puts what is seen of the window in `slot`. Windows asks the window for its
/// smallest size (WM_GETMINMAXINFO) and does not go below it.
unsafe fn place(window: HWND, slot: &RECT, work: &RECT) -> Result<(), String> {
    // A window that can't be resized is only moved.
    let is_fixed = GetWindowLongW(window, GWL_STYLE) as u32 & WS_THICKFRAME.0 == 0;
    let flags = SWP_NOZORDER | SWP_NOACTIVATE;
    // Twice: on a monitor with another scale the window changes size by itself.
    for _ in 0..2 {
        let (seen, whole) = bounds(window)?;
        if is_fixed || seen == *slot {
            break;
        }
        let (left, top) = (seen.left - whole.left, seen.top - whole.top);
        let (right, bottom) = (whole.right - seen.right, whole.bottom - seen.bottom);
        SetWindowPos(
            window,
            None,
            slot.left - left,
            slot.top - top,
            width(slot) + left + right,
            height(slot) + top + bottom,
            flags,
        )
        .map_err(failed)?;
    }
    let (seen, whole) = bounds(window)?;
    if width(&seen) == width(slot) && height(&seen) == height(slot) {
        return Ok(());
    }
    let (x, y) = settled(&seen, slot, work);
    let (x, y) = (x + whole.left - seen.left, y + whole.top - seen.top);
    SetWindowPos(window, None, x, y, 0, 0, flags | SWP_NOSIZE).map_err(failed)
}

unsafe fn maximize(window: HWND) -> Result<(), String> {
    let _ = ShowWindow(window, SW_MAXIMIZE);
    // The window of a program with more rights stays as it was, without a word.
    if IsZoomed(window).as_bool() {
        Ok(())
    } else {
        Err(coded(ACCESS_DENIED, "maximize"))
    }
}

unsafe fn snap(window: HWND, preset: &str) -> Result<(), String> {
    let slot = part(preset);
    if slot.is_none() && !matches!(preset, "maximize" | "next-monitor") {
        return Err(format!("There is no place called {preset}"));
    }
    if preset == "maximize" {
        return maximize(window);
    }
    let was_maximized = IsZoomed(window).as_bool();
    if was_maximized || IsIconic(window).as_bool() {
        let _ = ShowWindow(window, SW_SHOWNORMAL);
    }
    let monitor = MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST);
    let work = work_area(monitor).ok_or("The monitor is gone")?;
    if let Some(slot) = slot {
        return place(window, &part_of(&work, slot), &work);
    }
    let monitors = crate::ddc::display_monitors()
        .into_iter()
        .filter_map(|monitor| Some((monitor.0 as isize, work_area(monitor)?)))
        .collect();
    if let Some((_, next)) = next_monitor(monitors, monitor.0 as isize) {
        let (seen, _) = bounds(window)?;
        place(window, &moved(&seen, &work, &next), &next)?;
    }
    if was_maximized {
        maximize(window)?;
    }
    Ok(())
}

/// Runs `f` on a window, away from the threads that draw Bloom.
async fn on_window(
    hwnd: isize,
    f: impl FnOnce(HWND) -> Result<bool, String> + Send + 'static,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || f(changeable(hwnd)?))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn snap_window(hwnd: isize, preset: String) -> Result<(), String> {
    let snapped = move |window| unsafe { snap(window, &preset) }.map(|()| true);
    on_window(hwnd, snapped).await.map(drop)
}

/// How see-through a window was, as `GetLayeredWindowAttributes` tells it.
/// `None` for one that was not layered at all, as most.
type Look = Option<(COLORREF, u8, LAYERED_WINDOW_ATTRIBUTES_FLAGS)>;

/// What a window was like before Bloom changed it.
struct Original {
    /// Windows gives the handle of a closed window to another one.
    process: u32,
    topmost: Option<bool>,
    look: Option<Look>,
}

static CHANGED: Mutex<BTreeMap<isize, Original>> = Mutex::new(BTreeMap::new());

unsafe fn process_of(window: HWND) -> u32 {
    let mut process = 0;
    GetWindowThreadProcessId(window, Some(&mut process));
    process
}

/// Lets `change` see and fill in what the window was like.
fn with_original<T>(window: HWND, change: impl FnOnce(&mut Original) -> T) -> T {
    let mut changed = CHANGED.lock().unwrap_or_else(|e| e.into_inner());
    let process = unsafe { process_of(window) };
    changed
        .retain(|hwnd, original| original.process == unsafe { process_of(HWND(*hwnd as *mut _)) });
    let key = window.0 as isize;
    let original = changed.entry(key).or_insert(Original {
        process,
        topmost: None,
        look: None,
    });
    let result = change(original);
    if original.topmost.is_none() && original.look.is_none() {
        changed.remove(&key);
    }
    result
}

unsafe fn has_ex_style(window: HWND, style: u32) -> bool {
    GetWindowLongW(window, GWL_EXSTYLE) as u32 & style != 0
}

unsafe fn set_topmost(window: HWND, on: bool, more: SET_WINDOW_POS_FLAGS) -> Result<(), String> {
    let place = if on { HWND_TOPMOST } else { HWND_NOTOPMOST };
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | more;
    SetWindowPos(window, Some(place), 0, 0, 0, 0, flags).map_err(failed)
}

/// Returns whether the window is now always on top.
#[tauri::command]
pub async fn toggle_always_on_top(hwnd: isize) -> Result<bool, String> {
    on_window(hwnd, |window| unsafe {
        let was = has_ex_style(window, WS_EX_TOPMOST.0);
        set_topmost(window, !was, SET_WINDOW_POS_FLAGS(0))?;
        if has_ex_style(window, WS_EX_TOPMOST.0) == was {
            return Err(coded(ACCESS_DENIED, "always on top"));
        }
        with_original(window, |original| {
            // Back to how it was: nothing left to undo.
            original.topmost = match original.topmost {
                Some(before) if before != was => None,
                _ => Some(was),
            };
        });
        Ok(!was)
    })
    .await
}

unsafe fn look_of(window: HWND) -> Result<Look, String> {
    if !has_ex_style(window, WS_EX_LAYERED.0) {
        return Ok(None);
    }
    let mut key = COLORREF(0);
    let mut alpha = 255;
    let mut flags = LAYERED_WINDOW_ATTRIBUTES_FLAGS(0);
    // Fails for a window that draws its own transparency, pixel by pixel, which
    // would lose it.
    GetLayeredWindowAttributes(window, Some(&mut key), Some(&mut alpha), Some(&mut flags))
        .map_err(|_| coded(ACCESS_DENIED, "the window draws its own transparency"))?;
    Ok(Some((key, alpha, flags)))
}

unsafe fn restore_look(window: HWND, look: &Look) {
    if let Some((key, alpha, flags)) = *look {
        let _ = SetLayeredWindowAttributes(window, key, alpha, flags);
        return;
    }
    let style = GetWindowLongW(window, GWL_EXSTYLE) & !(WS_EX_LAYERED.0 as i32);
    SetWindowLongW(window, GWL_EXSTYLE, style);
    let all = RDW_ERASE | RDW_INVALIDATE | RDW_FRAME | RDW_ALLCHILDREN;
    let _ = RedrawWindow(Some(window), None, None, all);
}

/// A game that owns the screen, or a window that hides from captures.
unsafe fn is_protected(window: HWND) -> bool {
    let mut affinity = 0;
    let hides = GetWindowDisplayAffinity(window, &mut affinity).is_ok() && affinity != 0;
    let owns_screen = GetForegroundWindow() == window
        && SHQueryUserNotificationState().is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN);
    hides || owns_screen
}

unsafe fn fade(window: HWND, percent: u8, original: &mut Original) -> Result<(), String> {
    if percent == 100 {
        if let Some(look) = original.look.take() {
            restore_look(window, &look);
        }
        return Ok(());
    }
    if is_protected(window) {
        return Err(coded(ACCESS_DENIED, "protected window"));
    }
    let look = match original.look {
        Some(look) => look,
        None => look_of(window)?,
    };
    if look.is_none() {
        let style = GetWindowLongW(window, GWL_EXSTYLE) | WS_EX_LAYERED.0 as i32;
        SetWindowLongW(window, GWL_EXSTYLE, style);
        if !has_ex_style(window, WS_EX_LAYERED.0) {
            return Err(coded(ACCESS_DENIED, "opacity"));
        }
    }
    let (key, _, flags) = look.unwrap_or_default();
    let alpha = (u32::from(percent) * 255 / 100) as u8;
    if let Err(error) = SetLayeredWindowAttributes(window, key, alpha, flags | LWA_ALPHA) {
        restore_look(window, &look);
        original.look = None;
        return Err(failed(error));
    }
    original.look = Some(look);
    Ok(())
}

/// `percent` from 30, so that the window can still be found, to 100, which leaves
/// it as it was.
#[tauri::command]
pub async fn set_window_opacity(hwnd: isize, percent: u8) -> Result<(), String> {
    if !(30..=100).contains(&percent) {
        return Err("The opacity goes from 30 to 100".into());
    }
    let faded = move |window| {
        with_original(window, |original| unsafe {
            fade(window, percent, original)
        })
        .map(|()| true)
    };
    on_window(hwnd, faded).await.map(drop)
}

/// Bloom closes: every window goes back to what it was like. Never waits for a
/// window that hangs, nor for a change under way.
pub fn restore_windows() {
    let Ok(mut changed) = CHANGED.try_lock() else {
        return;
    };
    for (hwnd, original) in std::mem::take(&mut *changed) {
        let window = HWND(hwnd as *mut _);
        unsafe {
            if process_of(window) != original.process || IsHungAppWindow(window).as_bool() {
                continue;
            }
            if let Some(topmost) = original.topmost {
                let _ = set_topmost(window, topmost, SWP_ASYNCWINDOWPOS);
            }
            if let Some(look) = original.look {
                restore_look(window, &look);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WORK: RECT = RECT {
        left: 0,
        top: 40,
        right: 1920,
        bottom: 1020,
    };

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT {
            left,
            top,
            right,
            bottom,
        }
    }

    #[test]
    fn places_leave_bloom_and_each_other_alone() {
        let place = |preset| part_of(&WORK, part(preset).unwrap());
        assert_eq!(place("left"), rect(0, 40, 960, 1020));
        assert_eq!(place("bottom-right"), rect(960, 530, 1920, 1020));
        assert_eq!(place("center-75"), rect(240, 162, 1680, 897));
        // On a monitor to the left, whose width can't be split in three.
        let work = rect(-3440, 0, 0, 1400);
        let third = |preset| part_of(&work, part(preset).unwrap());
        assert_eq!(third("left-third").right, third("center-third").left);
        assert_eq!(third("center-third").right, third("right-third").left);
        assert_eq!(third("left-two-thirds").right, third("right-third").left);
        assert_eq!(third("right-two-thirds").left, third("left-third").right);
        assert_eq!(third("right-third").right, 0);
        assert!(part("maximize").is_none() && part("").is_none());
    }

    #[test]
    fn a_window_that_does_not_fit_its_place_stays_on_the_monitor() {
        let right = rect(960, 40, 1920, 1020);
        // Its smallest width is more than half: it takes some of the left.
        assert_eq!(
            settled(&rect(960, 40, 2160, 1020), &right, &WORK),
            (720, 40)
        );
        // One that can't be resized goes to the middle of its half.
        assert_eq!(settled(&rect(0, 0, 400, 300), &right, &WORK), (1240, 380));
        // Larger than the monitor: its title bar is still at hand.
        assert_eq!(settled(&rect(0, 0, 2500, 1500), &right, &WORK), (0, 40));
    }

    #[test]
    fn the_next_monitor_keeps_the_proportions() {
        let (left, main) = (rect(-2560, 0, 0, 1400), rect(0, 0, 1280, 700));
        let monitors = || vec![(1, main), (2, left)];
        assert_eq!(next_monitor(monitors(), 2), Some((1, main)));
        assert_eq!(next_monitor(monitors(), 1), Some((2, left)));
        assert_eq!(next_monitor(vec![(1, main)], 1), None);
        assert_eq!(next_monitor(monitors(), 9), None);
        let moved_to_main = moved(&rect(-2560, 0, -1280, 1400), &left, &main);
        assert_eq!(moved_to_main, rect(0, 0, 640, 700));
    }

    /// A window of its own in another process, so that nothing of the user's is
    /// touched. Opens it on the screen, so it's run by hand.
    #[test]
    #[ignore]
    fn a_real_window_is_placed_and_left_as_it_was() {
        use windows::core::w;
        use windows::Win32::UI::WindowsAndMessaging::FindWindowW;
        let script = "Add-Type -A System.Windows.Forms; $f = New-Object Windows.Forms.Form; \
                      $f.Text = 'BloomSnapTest'; [Windows.Forms.Application]::Run($f)";
        let mut program = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-Command", script])
            .spawn()
            .unwrap();
        let window = (0..100)
            .find_map(|_| {
                std::thread::sleep(std::time::Duration::from_millis(100));
                unsafe { FindWindowW(None, w!("BloomSnapTest")) }.ok()
            })
            .expect("the window opens");
        let hwnd = window.0 as isize;
        let block = |preset: &str| {
            tauri::async_runtime::block_on(snap_window(hwnd, preset.into())).unwrap();
            unsafe { bounds(window) }.unwrap().0
        };
        let work =
            unsafe { work_area(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST)) }.unwrap();
        for preset in ["left", "maximize", "top-right", "center-75", "right-third"] {
            let seen = block(preset);
            if let Some(slot) = part(preset) {
                assert_eq!(seen, part_of(&work, slot), "{preset}");
            }
        }
        let top = || tauri::async_runtime::block_on(toggle_always_on_top(hwnd)).unwrap();
        assert!(top());
        assert!(!top());
        assert!(CHANGED.lock().unwrap().is_empty());
        assert!(top());
        tauri::async_runtime::block_on(set_window_opacity(hwnd, 50)).unwrap();
        assert_eq!(unsafe { look_of(window) }.unwrap().unwrap().1, 127);
        restore_windows();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(unsafe { look_of(window) }.unwrap().is_none());
        assert!(!unsafe { has_ex_style(window, WS_EX_TOPMOST.0) });
        program.kill().unwrap();
        program.wait().unwrap();
    }
}
