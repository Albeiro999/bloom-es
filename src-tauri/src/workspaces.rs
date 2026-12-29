//! Window sessions: save where the open programs' windows are and, later, open
//! the missing programs and put every window back.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowLongW, GetWindowPlacement, GetWindowRect, GetWindowTextW,
    IsHungAppWindow, IsIconic, IsZoomed, SetWindowPos, ShowWindow, ShowWindowAsync, GWL_EXSTYLE,
    SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOZORDER, SW_MAXIMIZE, SW_RESTORE, SW_SHOWNOACTIVATE,
    WINDOWPLACEMENT, WPF_RESTORETOMAXIMIZED, WS_EX_TOOLWINDOW,
};

use crate::errors::{coded, NOT_FOUND};
use crate::monitors::MonitorInfo;
use crate::types::AppInfo;

const MAX_WORKSPACES: usize = 20;
const MAX_WINDOWS: usize = 40;
const MAX_NAME: usize = 40;
const POLL: Duration = Duration::from_millis(250);
const LAUNCH_WAIT: Duration = Duration::from_secs(15);

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WorkspaceWindow {
    pub(crate) exe: String,
    pub(crate) title: String,
    pub(crate) monitor_index: usize,
    /// Physical pixels from the monitor's top-left corner.
    pub(crate) x: i32,
    pub(crate) y: i32,
    pub(crate) width: i32,
    pub(crate) height: i32,
    pub(crate) maximized: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WorkspaceSpec {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) created_at_ms: i64,
    pub(crate) windows: Vec<WorkspaceWindow>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct WorkspaceLaunchResult {
    pub(crate) launched: usize,
    pub(crate) positioned: usize,
    pub(crate) missing: Vec<String>,
}

struct Open {
    hwnd: isize,
    exe: String,
    title: String,
}

/// One read-modify-write of the file at a time.
static FILE: Mutex<()> = Mutex::new(());

fn lock() -> MutexGuard<'static, ()> {
    FILE.lock().unwrap_or_else(|e| e.into_inner())
}

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    crate::utils::config_dir(app)
        .map(|dir| dir.join("workspaces.json"))
        .map_err(|e| e.to_string())
}

/// An unreadable file is an error, so that it is never overwritten by an empty list.
fn read_file(path: &Path) -> Result<Vec<WorkspaceSpec>, String> {
    match std::fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(crate::errors::from_io(&e, path.display())),
    }
}

fn write_file(path: &Path, specs: &[WorkspaceSpec]) -> Result<(), String> {
    let bytes = serde_json::to_vec(specs).map_err(|e| e.to_string())?;
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    }
    crate::utils::atomic_write_file(path, &bytes)
}

pub(crate) fn read(app: &AppHandle) -> Result<Vec<WorkspaceSpec>, String> {
    read_file(&path(app)?)
}

/// Puts the ones of a backup in place of these. A file made by hand gets the same
/// limits.
pub(crate) fn replace(app: &AppHandle, mut specs: Vec<WorkspaceSpec>) -> Result<(), String> {
    specs.truncate(MAX_WORKSPACES);
    specs
        .iter_mut()
        .for_each(|spec| spec.windows.truncate(MAX_WINDOWS));
    let _file = lock();
    write_file(&path(app)?, &specs)
}

/// What leaves this PC in a backup: a title can say what someone was reading.
pub(crate) fn without_titles(mut specs: Vec<WorkspaceSpec>) -> Vec<WorkspaceSpec> {
    let windows = specs.iter_mut().flat_map(|spec| &mut spec.windows);
    windows.for_each(|window| window.title.clear());
    specs
}

/// Keeps the windows of the programs `keep` says yes to, by name and path.
pub(crate) fn retain_apps(
    specs: &mut Vec<WorkspaceSpec>,
    keep: &mut dyn FnMut(&str, &str) -> bool,
) {
    specs.retain_mut(|spec| {
        spec.windows.retain(|window| {
            let name = Path::new(&window.exe).file_stem();
            keep(&name.unwrap_or_default().to_string_lossy(), &window.exe)
        });
        !spec.windows.is_empty()
    });
}

/// The primary monitor first, then from left to right and from top to bottom.
fn ordered(mut monitors: Vec<MonitorInfo>) -> Vec<MonitorInfo> {
    monitors.sort_by_key(|m| (!m.is_primary, m.x, m.y));
    monitors
}

fn monitors(app: &AppHandle) -> Vec<MonitorInfo> {
    let mut monitors = crate::monitors::cached_monitors();
    if monitors.is_empty() {
        monitors = crate::monitors::refresh_monitor_cache(app);
    }
    ordered(monitors)
}

pub(crate) fn title_of(hwnd: isize) -> String {
    let mut text = [0u16; 512];
    let length = unsafe { GetWindowTextW(HWND(hwnd as *mut _), &mut text) };
    String::from_utf16_lossy(&text[..length.max(0) as usize])
}

/// The windows the dock would list.
fn open_windows() -> Vec<Open> {
    let mut scan: (Vec<AppInfo>, Option<isize>) = (Vec::new(), None);
    unsafe {
        let _ = EnumWindows(
            Some(crate::services::enum_windows_proc),
            LPARAM(&mut scan as *mut (Vec<AppInfo>, Option<isize>) as isize),
        );
    }
    scan.0
        .into_iter()
        .filter(|app| !app.path.to_lowercase().ends_with("consent.exe"))
        .filter_map(|app| {
            let hwnd = app.hwnd?;
            Some(Open {
                hwnd,
                exe: app.path,
                title: title_of(hwnd),
            })
        })
        .collect()
}

unsafe fn monitor_of(window: HWND) -> Option<MONITORINFO> {
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    GetMonitorInfoW(
        MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST),
        &mut info,
    )
    .as_bool()
    .then_some(info)
}

fn index_of(monitors: &[MonitorInfo], rect: &RECT) -> Option<usize> {
    monitors
        .iter()
        .position(|m| (m.x, m.y) == (rect.left, rect.top))
}

fn describe(open: Open, monitors: &[MonitorInfo]) -> Option<WorkspaceWindow> {
    let window = HWND(open.hwnd as *mut _);
    let info = unsafe { monitor_of(window) }?;
    let mut placement = WINDOWPLACEMENT {
        length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
        ..Default::default()
    };
    unsafe { GetWindowPlacement(window, &mut placement) }.ok()?;
    let minimized = unsafe { IsIconic(window) }.as_bool();
    let zoomed = unsafe { IsZoomed(window) }.as_bool();
    let mut rect = placement.rcNormalPosition;
    if minimized || zoomed {
        // Workspace coordinates are inset by the taskbars, except for tool windows.
        let style = unsafe { GetWindowLongW(window, GWL_EXSTYLE) } as u32;
        if style & WS_EX_TOOLWINDOW.0 == 0 {
            let dx = info.rcWork.left - info.rcMonitor.left;
            let dy = info.rcWork.top - info.rcMonitor.top;
            rect.left += dx;
            rect.right += dx;
            rect.top += dy;
            rect.bottom += dy;
        }
    } else {
        // What is on screen: the placement does not know about Snap.
        unsafe { GetWindowRect(window, &mut rect) }.ok()?;
    }
    let restores_maximized = placement.flags.0 & WPF_RESTORETOMAXIMIZED.0 != 0;
    Some(WorkspaceWindow {
        exe: open.exe,
        title: open.title,
        monitor_index: index_of(monitors, &info.rcMonitor).unwrap_or(0),
        x: rect.left - info.rcMonitor.left,
        y: rect.top - info.rcMonitor.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
        maximized: zoomed || (minimized && restores_maximized),
    })
}

/// For each wanted window, the open one of the same program that stands for it:
/// those with the same title first, and each open window only once.
fn pair(wanted: &[&WorkspaceWindow], open: &[Open]) -> Vec<Option<usize>> {
    let mut found = vec![None; wanted.len()];
    let mut taken = vec![false; open.len()];
    for same_title in [true, false] {
        for (slot, saved) in found.iter_mut().zip(wanted) {
            if slot.is_some() {
                continue;
            }
            let exe = saved.exe.to_lowercase();
            *slot = (0..open.len()).find(|&i| {
                !taken[i]
                    && open[i].exe.to_lowercase() == exe
                    && (!same_title || open[i].title == saved.title)
            });
            if let Some(i) = *slot {
                taken[i] = true;
            }
        }
    }
    found
}

/// Where a saved window goes on today's monitors (`ordered`): inside the work
/// area of its monitor, or of the primary one when that is gone.
fn slot_for<'a>(
    saved: &WorkspaceWindow,
    monitors: &'a [MonitorInfo],
) -> Option<(&'a MonitorInfo, RECT)> {
    let monitor = monitors.get(saved.monitor_index).or(monitors.first())?;
    // Snapped windows stick out by their invisible border, except at the top.
    let border = (8.0 * monitor.scale_factor).round() as i32;
    let along = |value: i32, size: i32, origin: i32, start: i32, room: i32| {
        let room = room.max(1);
        let size = size.clamp(1, room);
        let from = origin
            .saturating_add(value)
            .clamp(start, start + room - size);
        (from, from + size)
    };
    let (left, right) = along(
        saved.x,
        saved.width,
        monitor.x,
        monitor.work_x - border,
        monitor.work_width as i32 + 2 * border,
    );
    let (top, bottom) = along(
        saved.y,
        saved.height,
        monitor.y,
        monitor.work_y,
        monitor.work_height as i32 + border,
    );
    let slot = RECT {
        left,
        top,
        right,
        bottom,
    };
    Some((monitor, slot))
}

/// Whether the window went where it was saved. Windows of an administrator
/// refuse, and hung ones are left alone.
fn place(hwnd: isize, saved: &WorkspaceWindow, monitors: &[MonitorInfo]) -> bool {
    let window = HWND(hwnd as *mut _);
    if unsafe { IsHungAppWindow(window) }.as_bool() {
        return false;
    }
    let Some((target, slot)) = slot_for(saved, monitors) else {
        return false;
    };
    let rescaled = unsafe { monitor_of(window) }
        .and_then(|info| index_of(monitors, &info.rcMonitor))
        .is_some_and(|i| monitors[i].scale_factor != target.scale_factor);
    unsafe {
        if IsIconic(window).as_bool() {
            let _ = ShowWindow(window, SW_SHOWNOACTIVATE);
        } else if IsZoomed(window).as_bool() {
            let _ = ShowWindow(window, SW_RESTORE);
        }
    }
    // Twice for another scale: the window resizes itself when it gets there.
    for _ in 0..if rescaled { 2 } else { 1 } {
        let moved = unsafe {
            SetWindowPos(
                window,
                None,
                slot.left,
                slot.top,
                slot.right - slot.left,
                slot.bottom - slot.top,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS,
            )
        };
        if moved.is_err() {
            return false;
        }
    }
    if saved.maximized {
        // Async too, so that it can't get ahead of the move.
        let _ = unsafe { ShowWindowAsync(window, SW_MAXIMIZE) };
    }
    true
}

/// Opens a saved program. The file may come from someone else: only what passes
/// `check_launch`, and nothing from the network.
fn start(exe: &str) -> Result<(), String> {
    let path = exe.trim().trim_matches('"');
    if path.starts_with(r"\\") || path.starts_with("//") {
        return Err(coded(crate::errors::ACCESS_DENIED, path));
    }
    let target = crate::commands::check_launch(exe)?;
    crate::commands::open_with(&target, None, None)
}

fn program_name(exe: &str) -> String {
    // The dots of a Store app's id are not an extension.
    if crate::commands::is_aumid_path(exe) {
        return exe.to_string();
    }
    Path::new(exe).file_stem().map_or_else(
        || exe.to_string(),
        |name| name.to_string_lossy().into_owned(),
    )
}

fn launch(spec: &WorkspaceSpec, monitors: &[MonitorInfo]) -> WorkspaceLaunchResult {
    let mut result = WorkspaceLaunchResult::default();
    let open = open_windows();
    let wanted: Vec<&WorkspaceWindow> = spec.windows.iter().collect();
    let mut pending = Vec::new();
    for (saved, found) in wanted.iter().zip(pair(&wanted, &open)) {
        match found {
            Some(i) => result.positioned += usize::from(place(open[i].hwnd, saved, monitors)),
            None => pending.push(*saved),
        }
    }

    let mut tried: HashMap<String, bool> = HashMap::new();
    pending.retain(|saved| {
        *tried.entry(saved.exe.to_lowercase()).or_insert_with(|| {
            let opened = start(&saved.exe).is_ok();
            if opened {
                result.launched += 1;
            } else {
                let name = program_name(&saved.exe);
                if !result.missing.contains(&name) {
                    result.missing.push(name);
                }
            }
            opened
        })
    });

    // By program path and not by process: many open their window from another one.
    let mut known: HashSet<isize> = open.iter().map(|window| window.hwnd).collect();
    let deadline = Instant::now() + LAUNCH_WAIT;
    while !pending.is_empty() && Instant::now() < deadline {
        std::thread::sleep(POLL);
        let mut new = open_windows();
        new.retain(|window| !known.contains(&window.hwnd));
        let mut found = pair(&pending, &new).into_iter();
        pending.retain(|saved| match found.next().flatten() {
            Some(i) => {
                result.positioned += usize::from(place(new[i].hwnd, saved, monitors));
                known.insert(new[i].hwnd);
                false
            }
            None => true,
        });
    }
    result
}

fn capture(app: &AppHandle, name: &str) -> Result<WorkspaceSpec, String> {
    let name: String = name.trim().chars().take(MAX_NAME).collect();
    let name = name.trim_end().to_string();
    if name.is_empty() {
        return Err("The workspace needs a name".into());
    }
    let monitors = monitors(app);
    let windows: Vec<WorkspaceWindow> = {
        let _com = crate::com::ComGuard::mta();
        open_windows()
            .into_iter()
            .filter_map(|open| describe(open, &monitors))
            .take(MAX_WINDOWS)
            .collect()
    };
    if windows.is_empty() {
        return Err(coded(NOT_FOUND, "no windows to save"));
    }
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis() as i64;
    let spec = WorkspaceSpec {
        id: format!("workspace-{millis:x}"),
        name,
        created_at_ms: millis,
        windows,
    };
    let path = path(app)?;
    let _file = lock();
    let mut specs = read_file(&path)?;
    if specs.len() >= MAX_WORKSPACES {
        return Err(format!("There can be {MAX_WORKSPACES} workspaces at most"));
    }
    specs.push(spec.clone());
    write_file(&path, &specs)?;
    Ok(spec)
}

#[tauri::command]
pub async fn list_workspaces(app: AppHandle) -> Result<Vec<WorkspaceSpec>, String> {
    tauri::async_runtime::spawn_blocking(move || read(&app))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn capture_workspace(app: AppHandle, name: String) -> Result<WorkspaceSpec, String> {
    tauri::async_runtime::spawn_blocking(move || capture(&app, &name))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn launch_workspace(app: AppHandle, id: String) -> Result<WorkspaceLaunchResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let spec = read(&app)?
            .into_iter()
            .find(|spec| spec.id == id)
            .ok_or_else(|| coded(NOT_FOUND, &id))?;
        let _com = crate::com::ComGuard::mta();
        Ok(launch(&spec, &monitors(&app)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_workspace(app: AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = path(&app)?;
        let _file = lock();
        let mut specs = read_file(&path)?;
        specs.retain(|spec| spec.id != id);
        write_file(&path, &specs)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saved(exe: &str, title: &str) -> WorkspaceWindow {
        WorkspaceWindow {
            exe: exe.into(),
            title: title.into(),
            monitor_index: 0,
            x: 10,
            y: 20,
            width: 800,
            height: 600,
            maximized: false,
        }
    }

    fn open(hwnd: isize, exe: &str, title: &str) -> Open {
        Open {
            hwnd,
            exe: exe.into(),
            title: title.into(),
        }
    }

    fn monitor(x: i32, y: i32, is_primary: bool) -> MonitorInfo {
        MonitorInfo {
            id: format!("{x},{y}"),
            display_number: 1,
            x,
            y,
            width: 1920,
            height: 1080,
            work_x: x,
            work_y: y,
            work_width: 1920,
            work_height: 1040,
            scale_factor: 1.0,
            is_primary,
        }
    }

    #[test]
    fn a_backup_has_no_titles() {
        let spec = WorkspaceSpec {
            id: "w".into(),
            name: "Work".into(),
            created_at_ms: 1,
            windows: vec![saved("C:\\a.exe", "Private - Mail")],
        };
        let specs = without_titles(vec![spec]);
        assert_eq!(specs[0].windows, [saved("C:\\a.exe", "")]);
    }

    #[test]
    fn windows_pair_by_title_first_and_only_once() {
        let wanted = [
            saved(r"C:\A.exe", "one"),
            saved(r"C:\A.exe", "two"),
            saved(r"C:\A.exe", "three"),
        ];
        let wanted: Vec<&WorkspaceWindow> = wanted.iter().collect();
        let open = [
            open(1, r"c:\a.EXE", "other"),
            open(2, r"c:\a.exe", "one"),
            open(3, r"c:\b.exe", "two"),
        ];
        assert_eq!(pair(&wanted, &open), [Some(1), Some(0), None]);
    }

    #[test]
    fn a_window_stays_inside_the_work_area() {
        let monitors = [monitor(0, 0, true), monitor(-1920, -200, false)];
        let slot = |window: &WorkspaceWindow| {
            let (_, r) = slot_for(window, &monitors).unwrap();
            (r.left, r.top, r.right, r.bottom)
        };
        let mut window = saved("a.exe", "");
        window.monitor_index = 1;
        assert_eq!(slot(&window), (-1910, -180, -1110, 420));
        // The monitor is gone.
        window.monitor_index = 7;
        assert_eq!(slot(&window), (10, 20, 810, 620));
        (window.width, window.height) = (5000, 5000);
        assert_eq!(slot(&window), (-8, 0, 1928, 1048));
        // Snapped to the left half.
        (window.x, window.y) = (-7, 0);
        (window.width, window.height) = (974, 1047);
        assert_eq!(slot(&window), (-7, 0, 967, 1047));
        (window.x, window.y) = (i32::MIN, i32::MAX);
        (window.width, window.height) = (100, 100);
        assert_eq!(slot(&window), (-8, 948, 92, 1048));
        assert!(slot_for(&window, &[]).is_none());
    }

    #[test]
    fn the_primary_monitor_goes_first_then_by_position() {
        let monitors = ordered(vec![
            monitor(1920, 0, false),
            monitor(-1920, 0, false),
            monitor(0, 0, true),
            monitor(-1920, -1080, false),
        ]);
        let places: Vec<_> = monitors.iter().map(|m| (m.x, m.y)).collect();
        assert_eq!(places, [(0, 0), (-1920, -1080), (-1920, 0), (1920, 0)]);
    }

    #[test]
    fn the_file_comes_back_as_saved_and_a_broken_one_is_an_error() {
        let folder = std::env::temp_dir().join(format!("bloom-workspaces-{}", std::process::id()));
        let path = folder.join("workspaces.json");
        assert_eq!(read_file(&path).unwrap(), []);
        let specs = vec![WorkspaceSpec {
            id: "workspace-1".into(),
            name: "Work".into(),
            created_at_ms: 1,
            windows: vec![saved("a.exe", "A")],
        }];
        write_file(&path, &specs).unwrap();
        assert_eq!(read_file(&path).unwrap(), specs);
        std::fs::write(&path, "{").unwrap();
        assert!(read_file(&path).is_err());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
