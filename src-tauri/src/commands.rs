use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, Window};
use windows::core::Interface;
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::WindowsAndMessaging::EnumWindows;

use crate::services::{enum_windows_proc, unregister_appbar_native};
use crate::state::*;
use crate::types::{AppInfo, AudioSessionInfo, IntRect, VolumeChangeEvent, WifiStatus};
use crate::utils::*;
use std::collections::HashMap;

#[tauri::command]
pub async fn set_menu_open(window: Window, open: bool, rect: Option<IntRect>, scale: Option<f64>) {
    let label = window.label().to_string();
    store_webview_scale(&label, scale);
    update_window_state(&label, |state| {
        state.menu_open = open;
        state.menu_rect = rect;
    });
    crate::services::wake_cursor_worker();
}

#[tauri::command]
pub async fn set_dock_hovered(window: Window, hovered: bool) {
    let label = window.label().to_string();
    update_window_state(&label, |state| state.dock_hovered = hovered);
    crate::services::wake_cursor_worker();
}

/// Gives a dock the keyboard, which it otherwise never takes, and remembers who
/// had it.
pub(crate) fn take_dock_keyboard(window: &tauri::WebviewWindow) -> Result<(), String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, SetForegroundWindow, WS_EX_NOACTIVATE,
    };
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    DOCK_KEYBOARD_FOCUS.store(true, Ordering::Relaxed);
    DOCK_KEYBOARD_HWND.store(hwnd.0 as isize, Ordering::Relaxed);
    unsafe {
        let foreground = GetForegroundWindow();
        if foreground != hwnd {
            DOCK_PREVIOUS_FOREGROUND.store(foreground.0 as isize, Ordering::Relaxed);
        }
    }
    crate::utils::update_window_ex_style(hwnd, |style| style & !WS_EX_NOACTIVATE.0);
    crate::utils::set_click_through(hwnd, false);
    window.set_focus().map_err(|e| e.to_string())?;
    unsafe {
        let _ = SetForegroundWindow(hwnd);
    }
    Ok(())
}

#[tauri::command]
pub fn set_dock_keyboard_focus(window: tauri::WebviewWindow, active: bool) -> Result<(), String> {
    if !crate::monitors::is_dock_label(window.label()) {
        return Err("Only the dock can change popup keyboard focus".into());
    }
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, IsWindow, SetForegroundWindow,
    };
    if active {
        take_dock_keyboard(&window)?;
    } else {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        DOCK_KEYBOARD_FOCUS.store(false, Ordering::Relaxed);
        DOCK_KEYBOARD_HWND.store(0, Ordering::Relaxed);
        let dock_is_foreground = unsafe { GetForegroundWindow() == hwnd };
        let previous = DOCK_PREVIOUS_FOREGROUND.swap(0, Ordering::Relaxed);
        crate::utils::re_assert_topmost(hwnd);
        // Only return focus if the dock still owns it. If the user clicked
        // another app, that app already has focus and must keep it.
        if dock_is_foreground && previous != 0 {
            unsafe {
                let previous = HWND(previous as *mut _);
                if IsWindow(Some(previous)).as_bool() {
                    let _ = SetForegroundWindow(previous);
                }
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_dock_popup_active(app: AppHandle, window: Window, active: bool) {
    if !crate::monitors::is_dock_label(window.label()) {
        return;
    }
    let label = window.label().to_string();
    let active = active && crate::services::dock_popup_allowed();
    let start_open = active && is_start_menu_open();
    let press_ms = DOCK_START_PRESS_MS.swap(0, Ordering::Relaxed);
    let now = get_now_ms();
    let recent_start_press = press_ms > 0 && now >= press_ms && now - press_ms <= 1000;
    let had_shell = window_state(&label).shell_interaction;
    let keep_visible = active && (start_open || recent_start_press || had_shell);
    update_window_state(&label, |state| {
        state.shell_interaction = keep_visible;
    });
    if had_shell != keep_visible {
        let _ = app.emit_to(&label, "dock-shell-interaction", keep_visible);
    }
    if start_open {
        // Start's shell surface may live above ordinary topmost windows. Close
        // it on deliberate dock use, rather than endlessly fighting its z-order.
        send_key_tap(windows::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE);
    }
    if active {
        if let Ok(hwnd) = window.hwnd() {
            re_assert_topmost(hwnd);
        }
    }
}

#[tauri::command]
pub async fn set_notch_hovered(window: Window, hovered: bool) {
    let label = window.label().to_string();
    update_window_state(&label, |state| state.notch_hovered = hovered);
    // Re-evaluate right away. During a native drag the webview never sees the
    // pointer leave, so waiting for the next mouse move can leave the notch
    // (and its edge-hover state) stuck expanded in peek/smart mode.
    crate::services::wake_cursor_worker();
}

#[tauri::command]
pub async fn set_notch_visible(window: Window, visible: bool) {
    let label = window.label().to_string();
    update_window_state(&label, |state| state.notch_visible = visible);
    crate::services::wake_cursor_worker();
    crate::services::wake_visualizer();
    let app = window.app_handle();
    if !crate::state::NOTCH_ACTIVE.load(Ordering::Relaxed)
        || crate::monitors::notch_mode_for_label(app, &label) != "off"
    {
        return;
    }
    if !visible {
        // It has yet to finish leaving.
        tokio::time::sleep(tokio::time::Duration::from_millis(400)).await;
    }
    // A capture hides it, and shows it again when it ends.
    if crate::services::dock_popup_allowed() {
        if let Some(island) = app.get_webview_window(&label) {
            crate::monitors::show_notch(app, &island);
        }
    }
}

#[tauri::command]
pub fn setup_shelf_drop(app: AppHandle) {
    let first = app.clone();
    let _ = app.run_on_main_thread(move || crate::shelf::setup(&first));
    // WebView2 can create or recreate its render child after first paint;
    // re-register once it has settled so the drop target tracks the live window.
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(1500)).await;
        let late = app.clone();
        let _ = app.run_on_main_thread(move || crate::shelf::setup(&late));
    });
}

/// Preview for a shelf item: a picture, the opening text, or neither (the
/// frontend then shows an icon for the file type). See shelf_preview.rs.
#[tauri::command]
pub async fn shelf_thumbnail(path: String) -> crate::shelf_preview::ShelfPreview {
    tauri::async_runtime::spawn_blocking(move || crate::shelf_preview::preview(&path))
        .await
        .unwrap_or(crate::shelf_preview::ShelfPreview {
            thumb: None,
            text: None,
            folder: false,
        })
}

/// Opens a shelf file in its default app. Uses the opener plugin's Rust API
/// directly: its JS `open_path` command additionally requires a path scope,
/// which an empty capability would deny for every file. Only what was dropped on
/// the Island or captured by Bloom can be opened (see shelf.rs).
#[tauri::command]
pub async fn shelf_open(path: String) -> Result<(), String> {
    if !crate::shelf::holds(&path) {
        return Err(crate::errors::coded(
            crate::errors::ACCESS_DENIED,
            "not on the shelf",
        ));
    }
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

/// Drops shelf entries whose files no longer exist (moved, deleted, drive
/// unplugged). Called once at startup so the shelf does not accumulate dead
/// references across sessions.
#[tauri::command]
pub async fn shelf_prune(window: Window, paths: Vec<String>) -> Vec<String> {
    crate::shelf::note_kept(window.label(), &paths);
    // exists() on an unreachable network path can block for tens of seconds.
    let fallback = paths.clone();
    tauri::async_runtime::spawn_blocking(move || {
        paths
            .into_iter()
            .filter(|p| std::path::Path::new(p).exists())
            .collect::<Vec<String>>()
    })
    .await
    .unwrap_or(fallback)
}

/// Generic document icon used as the native drag preview for shelf items that
/// have no thumbnail. Returned as a PNG data URI.
#[tauri::command]
pub fn shelf_drag_icon() -> Option<String> {
    static ICON: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    ICON.get_or_init(draw_shelf_drag_icon).clone()
}

fn draw_shelf_drag_icon() -> Option<String> {
    use base64::Engine;

    let page = image::Rgba([246, 246, 246, 255]);
    let fold = image::Rgba([198, 198, 198, 255]);
    let line = image::Rgba([152, 152, 152, 255]);
    let mut img = image::RgbaImage::from_pixel(64, 64, image::Rgba([0, 0, 0, 0]));

    for y in 6..58u32 {
        for x in 14..50u32 {
            let in_fold = x >= 38 && y <= 18 && (x - 38) + (y - 6) >= 12;
            img.put_pixel(x, y, if in_fold { fold } else { page });
        }
    }
    for (i, y) in [22u32, 30, 38, 46].into_iter().enumerate() {
        let end = if i == 3 { 36 } else { 42 };
        for x in 20..end {
            img.put_pixel(x, y, line);
        }
    }

    let mut png_bytes: Vec<u8> = Vec::new();
    img.write_to(
        &mut std::io::Cursor::new(&mut png_bytes),
        image::ImageFormat::Png,
    )
    .ok()?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    Some(format!("data:image/png;base64,{}", b64))
}

#[tauri::command]
pub async fn update_dock_rect(
    app: AppHandle,
    window: Window,
    rect: IntRect,
    overlap_rect: Option<IntRect>,
    scale: Option<f64>,
) {
    let label = window.label().to_string();
    let changed = store_webview_scale(&label, scale);
    update_window_state(&label, |state| {
        state.dock_rect = Some(rect);
        if let Some(rect) = overlap_rect {
            state.dock_overlap_rect = Some(rect);
        }
    });
    if changed {
        crate::monitors::notify_webview_scale_changed(&app, &label);
    }
    crate::services::wake_cursor_worker();
}

#[tauri::command]
pub async fn update_notch_rect(app: AppHandle, window: Window, rect: IntRect, scale: Option<f64>) {
    let label = window.label().to_string();
    let changed = store_webview_scale(&label, scale);
    update_window_state(&label, |state| {
        state.notch_rect = Some(rect);
    });
    if changed {
        crate::monitors::notify_webview_scale_changed(&app, &label);
    }
    crate::services::wake_cursor_worker();
}

#[tauri::command]
pub fn set_window_height(window: Window, height: f64, scale: Option<f64>) {
    let fallback = window.scale_factor().unwrap_or(1.0);
    let scale = scale
        .filter(|s| s.is_finite() && *s > 0.0)
        .map(|s| s.clamp(0.5, 8.0))
        .unwrap_or(fallback);
    if let Ok(physical_size) = window.inner_size() {
        // `height` is the webview's CSS height. Convert it to physical pixels
        // with the ratio the webview reported, not the monitor DPI alone.
        let physical_height = (height * scale).round().max(0.0) as u32;
        let _ = window.set_size(tauri::PhysicalSize::new(
            physical_size.width,
            physical_height,
        ));
    }
}

#[tauri::command]
pub fn resize_settings_window(app: AppHandle, width: f64, height: f64) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.set_size(tauri::LogicalSize::new(width, height));
        // It grows from its top-left corner, off the edge of a small screen.
        if let Ok(hwnd) = win.hwnd() {
            unsafe { bring_inside_work_area(hwnd) };
        }
    }
}

#[tauri::command]
pub fn set_ignore_cursor_events(window: Window, ignore: bool) {
    let _ = window.set_ignore_cursor_events(ignore);
}

#[tauri::command]
pub async fn init_dock(app: AppHandle, mode: String) {
    if !dock_enabled() {
        disable_dock(&app);
        return;
    }
    DOCK_ACTIVE.store(true, Ordering::Relaxed);
    sync_dock_windows(&app, &mode);
}

/// Creates/positions every selected dock window using its effective behavior
/// (the global dock mode or that display's override).
fn sync_dock_windows(app: &AppHandle, _mode: &str) {
    crate::monitors::reconcile_monitor_windows(app);
    let labels =
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Dock);
    let mut any_visible = false;
    for label in &labels {
        crate::monitors::apply_dock_window_behavior(app, label);
        let Some(dock_win) = app.get_webview_window(label) else {
            continue;
        };
        if dock_win.is_visible().unwrap_or(false) {
            any_visible = true;
        }
        let _ = app.emit_to(label, "dock-overlap", false);
        let maximized = window_state(label).dock_maximized;
        let _ = app.emit_to(label, "dock-maximized", maximized);
        // Unknown again, so the visibility worker says the real one.
        update_window_state(label, |state| state.dock_overlap = -1);
        crate::services::wake_cursor_worker();
    }
    if dock_enabled() && any_visible && set_taskbar_visibility(false, false) {
        NATIVE_TASKBAR_HIDDEN.store(true, Ordering::Relaxed);
    }
    // Retry once after layout/WebView sizing settles, matching the old
    // init_dock retry cadence for autostart before the shell finishes.
    let app_retry = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(400)).await;
        if SHUTTING_DOWN.load(Ordering::Relaxed) || !dock_enabled() {
            return;
        }
        for label in crate::monitors::labels_for_role_with_windows(
            &app_retry,
            crate::monitors::WindowRole::Dock,
        ) {
            crate::monitors::apply_dock_window_behavior(&app_retry, &label);
        }
        if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) {
            let _ = set_taskbar_visibility(false, false);
        }
    });
}

fn disable_dock(app: &AppHandle) {
    // Clear this before showing the native taskbar: the WinEvent hook can run
    // during ShowWindow and would otherwise immediately hide it again.
    NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
    DOCK_ACTIVE.store(false, Ordering::Relaxed);
    // Keep Bloom's dock available if Explorer has not made its taskbar visible.
    if !set_taskbar_visibility(true, true) {
        return;
    }
    DOCK_START_PRESS_MS.store(0, Ordering::Relaxed);
    for label in
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Dock)
    {
        let had_shell = window_state(&label).shell_interaction;
        update_window_state(&label, |state| state.shell_interaction = false);
        if had_shell {
            let _ = app.emit_to(&label, "dock-shell-interaction", false);
        }
        if let Some(dock_win) = app.get_webview_window(&label) {
            crate::services::disable_dock_appbar(dock_win);
        }
    }
    if let Ok(mut registrations) = crate::state::dock_appbar_registrations().lock() {
        registrations.clear();
    }
    crate::monitors::reconcile_monitor_windows(app);
    crate::services::reconcile_main_appbar(app);
}

#[tauri::command]
pub async fn toggle_dock(app: AppHandle, enable: bool) {
    if enable {
        // Load the saved dock mode; "smart" is the fresh-install default.
        let saved_mode = crate::utils::get_setting_str(&app, "bloom-dock-mode")
            .unwrap_or_else(|| "smart".to_string());
        let focus_mode = crate::utils::get_setting_str(&app, "bloom-focus-mode");
        let saved_mode = crate::services::effective_dock_mode(&saved_mode, focus_mode.as_deref());
        init_dock(app, saved_mode).await;
    } else {
        disable_dock(&app);
    }
}

#[tauri::command]
pub async fn sync_appbar(app: AppHandle) {
    // Reconcile every notch AppBar against the configured mode so a stale
    // registration cannot survive DPI/power events (issue #109).
    crate::services::reconcile_main_appbar(&app);
    if dock_enabled() && DOCK_ACTIVE.load(Ordering::Relaxed) {
        for label in
            crate::monitors::labels_for_role_with_windows(&app, crate::monitors::WindowRole::Dock)
        {
            crate::monitors::apply_dock_window_behavior(&app, &label);
        }
    }
    crate::services::sync_overlays(&app);
}

#[tauri::command]
pub async fn change_dock_mode(app: AppHandle, mode: String) {
    // A disabled dock keeps the new mode in settings (init_dock applies it on
    // re-enable) but must not be shown or replace the native taskbar now.
    if !dock_enabled() {
        return;
    }
    DOCK_ACTIVE.store(true, Ordering::Relaxed);
    sync_dock_windows(&app, &mode);
}

#[tauri::command]
pub async fn change_notch_mode(app: AppHandle, mode: String) {
    crate::state::NOTCH_ACTIVE.store(true, Ordering::Relaxed);
    let _ = mode;
    crate::services::reconcile_main_appbar(&app);
    for label in
        crate::monitors::labels_for_role_with_windows(&app, crate::monitors::WindowRole::Notch)
    {
        let Some(main_win) = app.get_webview_window(&label) else {
            continue;
        };
        crate::monitors::show_notch(&app, &main_win);
        if let Some(monitor) = crate::monitors::monitor_for_label(&app, &label) {
            crate::monitors::place_window(
                &app,
                &main_win,
                crate::monitors::WindowRole::Notch,
                &monitor,
            );
        }
        if let Ok(hwnd) = main_win.hwnd() {
            re_assert_topmost(hwnd);
        }
        // Unknown again, so the visibility worker says it to the page.
        update_window_state(&label, |state| state.notch_overlap = -1);
        crate::services::wake_cursor_worker();
    }
    // Re-assert topmost shortly after switching modes.
    let app_retry = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
        for label in crate::monitors::labels_for_role_with_windows(
            &app_retry,
            crate::monitors::WindowRole::Notch,
        ) {
            if let Some(main_win) = app_retry.get_webview_window(&label) {
                if let Ok(hwnd) = main_win.hwnd() {
                    re_assert_topmost(hwnd);
                }
            }
        }
    });
}

fn get_uwp_launch_cmd(exe_path: &str) -> Option<String> {
    // A packaged app can only be started through its AppUserModelID, and the
    // application part after `!` is whatever the package declares ("Claude",
    // not always "App"). Look the real one up; guess `!App` only if that fails.
    if let Some(family) = package_family_from_windows_apps_path(exe_path) {
        let _com = crate::com::ComGuard::mta();
        if let Some(aumid) = find_aumid_by_family(&family) {
            return Some(format!("shell:AppsFolder\\{aumid}"));
        }
    }

    let path = std::path::Path::new(exe_path);
    let mut is_windows_apps = false;
    let mut package_folder = String::new();

    for component in path.components() {
        if let std::path::Component::Normal(s) = component {
            let s_str = s.to_string_lossy();
            if is_windows_apps {
                package_folder = s_str.to_string();
                break;
            }
            if s_str.eq_ignore_ascii_case("WindowsApps") {
                is_windows_apps = true;
            }
        }
    }

    if !package_folder.is_empty() {
        // package_folder format: PackageName_Version_Architecture__PublisherId
        // We want: PackageName_PublisherId!App
        if let Some(publisher_idx) = package_folder.rfind("__") {
            let publisher_id = &package_folder[publisher_idx + 2..];
            if let Some(first_underscore) = package_folder.find('_') {
                let package_name = &package_folder[..first_underscore];
                return Some(format!(
                    "shell:AppsFolder\\{}_{}!App",
                    package_name, publisher_id
                ));
            }
        }
    }
    None
}

fn send_key_tap(vk: windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, KEYBDINPUT, KEYEVENTF_KEYUP,
    };
    let down = [INPUT {
        r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: Default::default(),
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }];
    let up = [INPUT {
        r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: KEYEVENTF_KEYUP,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }];
    unsafe {
        SendInput(&down, std::mem::size_of::<INPUT>() as i32);
        SendInput(&up, std::mem::size_of::<INPUT>() as i32);
    }
}

/// True while the native Start menu owns the foreground window.
/// Depending on the Windows build it is hosted by StartMenuExperienceHost
/// (older) or SearchHost (Windows 11 24H2+), so match both. The dock is
/// WS_EX_NOACTIVATE, so clicking it never steals focus from an open menu.
pub fn is_start_menu_open() -> bool {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(fg, Some(&mut pid));
        if pid == 0 {
            return false;
        }
        if let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut buf = [0u16; 260];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                process,
                PROCESS_NAME_WIN32,
                windows::core::PWSTR(buf.as_mut_ptr()),
                &mut len,
            );
            let _ = CloseHandle(process);
            if ok.is_ok() {
                let path = String::from_utf16_lossy(&buf[..len as usize]);
                let file = path.rsplit('\\').next().unwrap_or("").to_lowercase();
                return file == "startmenuexperiencehost.exe" || file == "searchhost.exe";
            }
        }
        false
    }
}

/// Open Start through Explorer, independently of the foreground app's integrity
/// level. An open menu is dismissed with Escape rather than another open request.
///
/// Start also closes itself on the press of a click outside it, the Start
/// button included, so by the time the click arrives the menu is often gone.
/// The mouse hook records whether Start was open at this click's press: if it
/// was, the press closed it and the click leaves it closed, however long the
/// button was held.
fn toggle_start_menu() {
    // Taken here, so a press is only ever used by the click it started.
    let open_at_press = START_OPEN_AT_PRESS.swap(false, Ordering::Relaxed);

    tauri::async_runtime::spawn_blocking(move || {
        use windows::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE;
        use windows::Win32::UI::WindowsAndMessaging::{
            FindWindowW, PostMessageW, SC_TASKLIST, WM_SYSCOMMAND,
        };
        if is_start_menu_open() {
            send_key_tap(VK_ESCAPE);
        } else if !open_at_press {
            // Ask Explorer directly. SendInput can be blocked while an elevated
            // app owns the foreground; opening Settings happened to avoid that.
            unsafe {
                if let Ok(tray) = FindWindowW(windows::core::w!("Shell_TrayWnd"), None) {
                    let _ = PostMessageW(
                        Some(tray),
                        WM_SYSCOMMAND,
                        windows::Win32::Foundation::WPARAM(SC_TASKLIST as usize),
                        windows::Win32::Foundation::LPARAM(0),
                    );
                }
            }
        }
    });
}

#[tauri::command]
pub async fn open_app(app: AppHandle, app_name: String) -> Result<(), String> {
    if app_name == "start" {
        toggle_start_menu();
        return Ok(());
    }

    if is_bloom_launch_target(&app_name, &app.config().identifier) {
        open_settings_window(app);
        return Ok(());
    }

    tauri::async_runtime::spawn_blocking(move || launch_path(&app_name))
        .await
        .map_err(|e| e.to_string())?
}

fn is_bloom_launch_target(target: &str, identifier: &str) -> bool {
    target == "bloom-settings"
        || target.eq_ignore_ascii_case(identifier)
        || std::path::Path::new(target)
            .file_name()
            .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("bloom.exe"))
}

/// Launches another instance of an app instead of focusing an existing window.
/// Running browser PWAs are relaunched through their Start Menu shortcut so the
/// new window belongs to the web app rather than the bare browser.
#[tauri::command]
pub async fn launch_new_instance(
    app: AppHandle,
    app_path: String,
    app_name: Option<String>,
) -> Result<(), String> {
    if app_path == "start" {
        return Ok(());
    }

    if is_bloom_launch_target(&app_path, &app.config().identifier) {
        open_settings_window(app);
        return Ok(());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let target = pwa_launch_target(&app_path, app_name.as_deref()).unwrap_or(app_path);
        launch_path(&target)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Finds the Start Menu shortcut of an installed PWA that matches a running
/// browser-host window: same web app title, hosted by the same browser.
fn pwa_launch_target(path: &str, name: Option<&str>) -> Option<String> {
    let name = name?.trim();
    if name.is_empty() || !is_browser_host_process(path) {
        return None;
    }
    let host_exe = std::path::Path::new(path)
        .file_name()?
        .to_str()?
        .to_lowercase();
    let apps = INSTALLED_APPS_CACHE.get()?.lock().ok()?;
    apps.iter()
        .find(|app| is_pwa_shortcut_for(app, name, &host_exe))
        .map(|app| app.path.clone())
}

fn is_pwa_shortcut_for(app: &AppInfo, name: &str, host_exe: &str) -> bool {
    app.name.eq_ignore_ascii_case(name)
        && app
            .executable
            .as_deref()
            .is_some_and(|exe| exe.eq_ignore_ascii_case(host_exe))
}

/// Maps a ShellExecuteExW result to the launch outcome. A cancelled UAC
/// prompt (`ERROR_CANCELLED`) is the user's choice, not a failure.
fn launch_result(result: windows::core::Result<()>, target: &str) -> Result<(), String> {
    use windows::Win32::Foundation::ERROR_CANCELLED;
    match result {
        Err(error) if error.code() != ERROR_CANCELLED.to_hresult() => Err(
            crate::errors::from_hresult(error.code(), format!("Failed to open {target}: {error}")),
        ),
        _ => Ok(()),
    }
}

/// Opens `target` with the "open" verb. `SEE_MASK_FLAG_NO_UI` keeps the shell
/// from showing its own modal error dialogs; the caller reports failures.
/// ShellExecuteEx needs COM on the calling thread: shell namespaces such as
/// `shell:AppsFolder\<AUMID>` (Store apps) fail without it. Blocking-pool
/// threads may have no COM (or be MTA), so the call runs on a fresh STA thread.
unsafe fn shell_open(target: &str) -> Result<(), String> {
    shell_execute("open", target, None, None)
}

/// Opens `target` with a command line and from a folder of its own.
pub(crate) fn open_with(
    target: &str,
    args: Option<String>,
    folder: Option<String>,
) -> Result<(), String> {
    unsafe { shell_execute("open", target, args, folder) }
}

unsafe fn shell_execute(
    verb: &'static str,
    target: &str,
    args: Option<String>,
    folder: Option<String>,
) -> Result<(), String> {
    let owned = target.to_string();
    std::thread::spawn(move || {
        use windows::Win32::System::Com::{
            CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
        };
        use windows::Win32::UI::Shell::{
            ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW,
        };
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let com_initialized =
            CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).is_ok();
        let verb = windows::core::HSTRING::from(verb);
        let file = windows::core::HSTRING::from(&owned);
        let args = windows::core::HSTRING::from(args.unwrap_or_default());
        // An empty folder is Bloom's own.
        let folder = windows::core::HSTRING::from(folder.unwrap_or_default());
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC,
            lpVerb: windows::core::PCWSTR(verb.as_ptr()),
            lpFile: windows::core::PCWSTR(file.as_ptr()),
            lpParameters: windows::core::PCWSTR(args.as_ptr()),
            lpDirectory: windows::core::PCWSTR(folder.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        let result = launch_result(ShellExecuteExW(&mut info), &owned);
        if com_initialized {
            CoUninitialize();
        }
        result
    })
    .join()
    .unwrap_or_else(|_| Err(format!("Failed to open {target}")))
}

/// Opens a file path, shortcut, or shell application id through the shell.
fn launch_path(path: &str) -> Result<(), String> {
    let target = check_launch(path)?;
    unsafe { shell_open(&target) }
}

/// What to give the shell to open `path`, if it is something Bloom opens: a file,
/// folder or program that exists, an installed app, a page of Windows' settings
/// or a web address. Any other address could make a program do anything.
pub(crate) fn check_launch(path: &str) -> Result<String, String> {
    const SCHEMES: [&str; 4] = ["http", "https", "ms-settings", "codex"];
    let target = launch_target(path);
    if target.starts_with("shell:AppsFolder\\") {
        return Ok(target);
    }
    // One letter before the colon is a drive.
    let scheme = target.split_once(':').map(|(scheme, _)| scheme);
    if let Some(scheme) = scheme.filter(|scheme| scheme.len() > 1 && !scheme.contains(['\\', '/']))
    {
        let known = SCHEMES.iter().any(|known| scheme.eq_ignore_ascii_case(known))
            // Steam's games are addresses, and Windows lists them as programs.
            || INSTALLED_APPS_CACHE.get().is_some_and(|apps| {
                apps.lock()
                    .is_ok_and(|apps| apps.iter().any(|app| app.path == target))
            });
        return if known {
            Ok(target)
        } else {
            Err(crate::errors::coded(crate::errors::ACCESS_DENIED, target))
        };
    }
    let found = if target.contains(['\\', '/']) {
        // What can't be looked at (a protected folder) is left to the shell.
        std::path::Path::new(&target).try_exists().unwrap_or(true)
    } else {
        crate::utils::resolve_executable_path(&target).is_some()
    };
    if found {
        Ok(target)
    } else {
        Err(crate::errors::coded(crate::errors::NOT_FOUND, target))
    }
}

/// What to give the shell to open `path`.
fn launch_target(path: &str) -> String {
    // Shortcuts and shell app ids must be launched through the shell itself so
    // that arguments (Chrome/Edge PWAs) and package identities (Store apps) survive.
    let shell_target = if path.to_lowercase().ends_with(".lnk") {
        Some(path.to_string())
    } else if is_aumid_path(path) {
        let id = path.trim().trim_start_matches("shell:AppsFolder\\");
        Some(format!("shell:AppsFolder\\{}", id))
    } else {
        None
    };

    if let Some(target) = shell_target {
        return target;
    }

    if let Some(uwp_cmd) = crate::commands::get_uwp_launch_cmd(path) {
        return uwp_cmd;
    }

    use std::path::Path;
    // AppsFolder entries of classic programs can be saved as a path under a
    // known-folder GUID (`{7C5A40EF-…}\\Steam\\Steam.exe`), which
    // ShellExecute cannot open. Resolve it to the real file first.
    let mut final_path = if path.starts_with('{') {
        unsafe { crate::tray::resolve_path(path) }
            .filter(|resolved| Path::new(resolved).exists())
            .unwrap_or_else(|| path.to_string())
    } else {
        path.to_string()
    };

    // An app installed by Squirrel moves to a new version folder when it
    // updates (Discord, Slack, GitHub Desktop).
    if let Some(moved) = crate::utils::moved_squirrel_exe(&final_path) {
        final_path = moved;
    }

    final_path
}

/// Opens a program as administrator. Windows asks the user first; saying no is
/// not an error.
#[tauri::command]
pub async fn launch_app_as_admin(path: String, args: Option<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = check_launch(&path)?;
        unsafe { shell_execute("runas", &target, args, None) }
    })
    .await
    .map_err(|error| error.to_string())?
}

/// The current title of a top-level window, or an empty string.
fn window_title(hwnd: isize) -> String {
    if hwnd == 0 {
        return String::new();
    }
    let mut text = [0u16; 512];
    let len = unsafe {
        windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(HWND(hwnd as *mut _), &mut text)
    };
    String::from_utf16_lossy(&text[..len.max(0) as usize])
}

/// The label for one window in the dock's hover preview: its own title, or the
/// app name when the window has none.
fn preview_title(window_title: &str, app_name: &str) -> String {
    let title = window_title.trim();
    if title.is_empty() {
        app_name.to_string()
    } else {
        title.to_string()
    }
}

#[tauri::command]
pub async fn get_active_windows(app: AppHandle, window: Window) -> Vec<AppInfo> {
    let target_monitor = if crate::monitors::dock_apps_per_monitor(&app) {
        crate::monitors::binding_for_label(window.label()).map(|(_, monitor_id)| monitor_id)
    } else {
        None
    };
    // Windows on a display without a dock are listed in the first one: with a
    // single dock, all of them.
    let takes_the_rest = crate::monitors::labels_for_role(crate::monitors::WindowRole::Dock)
        .first()
        .is_none_or(|first| first == window.label());
    tauri::async_runtime::spawn_blocking(move || {
        // COM is required while enumerating: each window's AppUserModelID is read
        // through the shell property store.
        let _com = crate::com::ComGuard::mta();
        let settings_hwnd = app
            .get_webview_window("settings")
            .and_then(|window| window.hwnd().ok())
            .map(|hwnd| hwnd.0 as isize);

        let mut scan: (Vec<AppInfo>, Option<isize>) = (Vec::new(), settings_hwnd);
        unsafe {
            let _ = EnumWindows(
                Some(enum_windows_proc),
                LPARAM(&mut scan as *mut (Vec<AppInfo>, Option<isize>) as isize),
            );
        }
        crate::services::note_listed_windows(&scan.0);

        // Per-display dock lists: keep only windows on the calling dock's
        // display, so grouping below only carries that display's windows.
        if let Some(target_monitor) = target_monitor.as_deref() {
            scan.0.retain(|app| {
                app.hwnd.is_none_or(|hwnd| {
                    crate::monitors::monitor_id_for_app_hwnd(hwnd).is_none_or(|id| {
                        id.eq_ignore_ascii_case(target_monitor)
                            || (takes_the_rest && !crate::monitors::has_dock_on_monitor(&id))
                    })
                })
            });
        }

        let mut grouped: HashMap<String, AppInfo> = HashMap::new();

        for mut app in scan.0 {
            crate::settings_window::identify_running_window(&mut app, settings_hwnd);
            let path = app.path.to_lowercase();
            let name = app.name.to_lowercase();

            // For host processes (Edge, Chrome, Brave, ApplicationFrameHost), use path + name
            // so that different PWAs/UWP apps are separate dock items.
            let key = if path.contains("msedge.exe")
                || path.contains("chrome.exe")
                || path.contains("brave.exe")
                || path.contains("applicationframehost.exe")
            {
                format!("{}:{}", path, name)
            } else if let Some(ref exe) = app.executable {
                format!("{}:{}", path, exe.to_lowercase())
            } else {
                path.clone()
            };

            // `all_hwnds` labels each window in the hover preview, so it carries
            // the window's own title ("Report.docx - Word"), not the app name
            // every window of the app shares ("Microsoft Word").
            let hwnd = app.hwnd.unwrap_or(0);
            let title = preview_title(&window_title(hwnd), &app.name);
            if let Some(existing) = grouped.get_mut(&key) {
                if let Some(ref mut hwnds) = existing.all_hwnds {
                    hwnds.push((hwnd, title));
                }
            } else {
                let mut new_app = app.clone();
                new_app.all_hwnds = Some(vec![(hwnd, title)]);
                grouped.insert(key, new_app);
            }
        }

        let focus_guard = if let Some(map) = crate::state::FOCUS_TIMESTAMPS.get() {
            map.lock().ok()
        } else {
            None
        };

        let mut result_apps: Vec<AppInfo> = grouped.into_values().collect();

        for app in &mut result_apps {
            if let Some(ref mut hwnds) = app.all_hwnds {
                hwnds.sort_by(|a, b| {
                    let ts_a = focus_guard
                        .as_ref()
                        .and_then(|g| g.get(&a.0))
                        .copied()
                        .unwrap_or(0);
                    let ts_b = focus_guard
                        .as_ref()
                        .and_then(|g| g.get(&b.0))
                        .copied()
                        .unwrap_or(0);
                    ts_b.cmp(&ts_a)
                });
            }
        }

        result_apps
    })
    .await
    .unwrap_or_default()
}

/// Where to put a window whose restore rectangle is on no screen, in screen
/// coordinates: centered in `work`, at its own size if that is at least a
/// third of the work area each way (shrunk to fit), otherwise at two thirds
/// of the work area. An off-screen restore rectangle usually carries a broken
/// size too, such as an app's minimum size.
fn on_screen_restore_rect(
    normal: windows::Win32::Foundation::RECT,
    work: windows::Win32::Foundation::RECT,
) -> windows::Win32::Foundation::RECT {
    let work_w = work.right - work.left;
    let work_h = work.bottom - work.top;
    let fit = |size: i32, available: i32| {
        if size >= available / 3 {
            size.min(available)
        } else {
            available * 2 / 3
        }
    };
    let w = fit(normal.right - normal.left, work_w);
    let h = fit(normal.bottom - normal.top, work_h);
    let left = work.left + (work_w - w) / 2;
    let top = work.top + (work_h - h) / 2;
    windows::Win32::Foundation::RECT {
        left,
        top,
        right: left + w,
        bottom: top + h,
    }
}

/// `rect` moved just enough to lie inside `work`, and shrunk where it doesn't fit.
fn rect_inside(
    rect: windows::Win32::Foundation::RECT,
    work: windows::Win32::Foundation::RECT,
) -> windows::Win32::Foundation::RECT {
    let w = (rect.right - rect.left).min(work.right - work.left);
    let h = (rect.bottom - rect.top).min(work.bottom - work.top);
    let left = rect.left.clamp(work.left, work.right - w);
    let top = rect.top.clamp(work.top, work.bottom - h);
    windows::Win32::Foundation::RECT {
        left,
        top,
        right: left + w,
        bottom: top + h,
    }
}

/// Moves a window (and shrinks it if it must) so all of it lies in its
/// monitor's work area.
unsafe fn bring_inside_work_area(hwnd: HWND) {
    use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTONEAREST};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, IsIconic, SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER,
    };

    let mut rect = windows::Win32::Foundation::RECT::default();
    // Windows parks a minimized window off every screen.
    if IsIconic(hwnd).as_bool() || GetWindowRect(hwnd, &mut rect).is_err() {
        return;
    }
    let Some(monitor) = monitor_info(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST)) else {
        return;
    };
    let inside = rect_inside(rect, monitor.rcWork);
    if inside != rect {
        let _ = SetWindowPos(
            hwnd,
            None,
            inside.left,
            inside.top,
            inside.right - inside.left,
            inside.bottom - inside.top,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}

unsafe fn monitor_info(
    monitor: windows::Win32::Graphics::Gdi::HMONITOR,
) -> Option<windows::Win32::Graphics::Gdi::MONITORINFO> {
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITORINFO};
    let mut info = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    GetMonitorInfoW(monitor, &mut info)
        .as_bool()
        .then_some(info)
}

/// Before the dock restores a minimized window: if the position Windows will
/// restore it to lies on no monitor, move that position onto the monitor
/// under the cursor (the dock's), so the window doesn't come back off-screen.
/// Apps can leave the off-screen spot Windows parks minimized windows at
/// (-32000, -32000) as their restore position, and the taskbar would restore
/// them there too.
unsafe fn bring_restore_position_on_screen(hwnd: HWND) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::{
        MonitorFromPoint, MonitorFromRect, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTONULL,
        MONITOR_DEFAULTTOPRIMARY,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetWindowLongW, GetWindowPlacement, SetWindowPlacement, GWL_EXSTYLE,
        WINDOWPLACEMENT, WS_EX_TOOLWINDOW,
    };

    let mut placement = WINDOWPLACEMENT {
        length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
        ..Default::default()
    };
    if GetWindowPlacement(hwnd, &mut placement).is_err() {
        return;
    }

    // The restore rectangle is in workspace coordinates, which are offset by
    // the work area of the monitor it belongs to, unless the window is a tool
    // window. An off-screen rectangle has no monitor; the nearest one is it.
    let tool_window = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0;
    let normal = placement.rcNormalPosition;
    let Some(source) = monitor_info(MonitorFromRect(&normal, MONITOR_DEFAULTTONEAREST)) else {
        return;
    };
    let source_offset = workspace_offset(&source, tool_window);
    let on_screen = shift_rect(normal, source_offset);
    if !MonitorFromRect(&on_screen, MONITOR_DEFAULTTONULL).is_invalid() {
        return;
    }

    let mut cursor = POINT::default();
    let _ = GetCursorPos(&mut cursor);
    let Some(target) = monitor_info(MonitorFromPoint(cursor, MONITOR_DEFAULTTOPRIMARY)) else {
        return;
    };
    placement.rcNormalPosition = restore_rect_on_monitor(on_screen, &target, tool_window);
    let _ = SetWindowPlacement(hwnd, &placement);
}

/// How far `monitor`'s work area is inset from its top-left corner: what
/// separates screen from workspace coordinates on it. Tool windows use
/// screen coordinates, so none.
fn workspace_offset(
    monitor: &windows::Win32::Graphics::Gdi::MONITORINFO,
    tool_window: bool,
) -> (i32, i32) {
    if tool_window {
        (0, 0)
    } else {
        (
            monitor.rcWork.left - monitor.rcMonitor.left,
            monitor.rcWork.top - monitor.rcMonitor.top,
        )
    }
}

fn shift_rect(
    rect: windows::Win32::Foundation::RECT,
    (dx, dy): (i32, i32),
) -> windows::Win32::Foundation::RECT {
    windows::Win32::Foundation::RECT {
        left: rect.left + dx,
        top: rect.top + dy,
        right: rect.right + dx,
        bottom: rect.bottom + dy,
    }
}

/// The restore rectangle, in the target monitor's workspace coordinates, that
/// centers a window (sized from its screen rectangle `on_screen`) in that
/// monitor's work area.
fn restore_rect_on_monitor(
    on_screen: windows::Win32::Foundation::RECT,
    target: &windows::Win32::Graphics::Gdi::MONITORINFO,
    tool_window: bool,
) -> windows::Win32::Foundation::RECT {
    let (dx, dy) = workspace_offset(target, tool_window);
    shift_rect(on_screen_restore_rect(on_screen, target.rcWork), (-dx, -dy))
}

/// The window outside Bloom that most recently became the foreground window.
fn last_focused_window() -> Option<HWND> {
    let map = crate::state::FOCUS_TIMESTAMPS.get()?.lock().ok()?;
    let (&last, _) = map.iter().max_by_key(|(_, &at)| at)?;
    let last = HWND(last as *mut _);
    unsafe { windows::Win32::UI::WindowsAndMessaging::IsWindow(Some(last)) }
        .as_bool()
        .then_some(last)
}

pub(crate) fn is_settings_hwnd(app: &AppHandle, hwnd: HWND) -> bool {
    app.get_webview_window("settings")
        .and_then(|window| window.hwnd().ok())
        .is_some_and(|settings| settings.0 == hwnd.0)
}

/// The window in front, as the dock lists it, or the last one that was while one
/// of Bloom's has the focus. `0` without any.
#[tauri::command]
pub async fn get_active_window_hwnd(app: AppHandle) -> u64 {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let front = unsafe { GetForegroundWindow() };
    let mut process_id = 0u32;
    unsafe { GetWindowThreadProcessId(front, Some(&mut process_id)) };
    let active = if process_id == std::process::id() && !is_settings_hwnd(&app, front) {
        last_focused_window()
    } else {
        Some(front)
    };
    active.map_or(0, |hwnd| crate::services::dock_window_of(hwnd).0 as u64)
}

fn is_dock_hwnd(hwnd: isize) -> bool {
    crate::monitors::labels_for_role(crate::monitors::WindowRole::Dock)
        .into_iter()
        .any(|label| window_state(&label).hwnd == hwnd)
}

#[tauri::command]
pub async fn focus_window(hwnd: isize, toggle: Option<bool>) -> bool {
    let toggle = toggle.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{
            BringWindowToTop, FlashWindow, GetAncestor, GetForegroundWindow, IsIconic, IsWindow,
            IsWindowVisible, SetForegroundWindow, ShowWindow, GA_ROOTOWNER, SW_MINIMIZE,
            SW_RESTORE, SW_SHOW,
        };
        let hwnd = HWND(hwnd as *mut _);
        if !IsWindow(Some(hwnd)).as_bool() {
            return false;
        }

        // A second click toggles only this exact foreground window. Another
        // window from the same process (or a recently focused target) is not
        // grounds to minimize it. A popup or dialog the window owns (a WinUI
        // flyout, a Save dialog) counts as the window itself, as on the taskbar.
        let mut foreground = GetForegroundWindow();
        // Clicking a dock can make it the foreground window for a moment.
        // The window in front is then the one focused last before the click.
        if is_dock_hwnd(foreground.0 as isize) {
            if let Some(last) = last_focused_window() {
                foreground = last;
            }
        }
        if toggle
            && (foreground == hwnd || GetAncestor(foreground, GA_ROOTOWNER) == hwnd)
            && IsWindowVisible(hwnd).as_bool()
            && !IsIconic(hwnd).as_bool()
        {
            let _ = ShowWindow(hwnd, SW_MINIMIZE);
            return IsIconic(hwnd).as_bool();
        }

        if !IsWindowVisible(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_SHOW);
        }
        if IsIconic(hwnd).as_bool() {
            bring_restore_position_on_screen(hwnd);
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }

        if SetForegroundWindow(hwnd).as_bool() && GetForegroundWindow() == hwnd {
            return true;
        }
        // Foreground activation is restricted by Windows. Uncover the window,
        // retry once, then request attention instead of silently claiming focus.
        let _ = BringWindowToTop(hwnd);
        if GetForegroundWindow() == hwnd
            || (SetForegroundWindow(hwnd).as_bool() && GetForegroundWindow() == hwnd)
        {
            return true;
        }
        let _ = FlashWindow(hwnd, true);
        false
    })
    .await
    .unwrap_or(false)
}

/// Current titles of the given windows, for the unread badges in the dock.
/// Windows that no longer exist or have no title are left out.
#[tauri::command]
pub async fn get_window_titles(hwnds: Vec<isize>) -> Vec<(isize, String)> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{GetWindowTextW, IsWindow};
        hwnds
            .into_iter()
            .filter_map(|raw| {
                let hwnd = HWND(raw as *mut _);
                if !IsWindow(Some(hwnd)).as_bool() {
                    return None;
                }
                let mut text = [0u16; 512];
                let len = GetWindowTextW(hwnd, &mut text);
                (len > 0).then(|| (raw, String::from_utf16_lossy(&text[..len as usize])))
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

/// Brings one window of a multi-window dock item forward, like the taskbar's
/// Win+number button. `hwnds` comes most-recently-focused first: when none of
/// them is in front, that one is activated.
///
/// When one of the app's windows *is* in front the click minimizes it, as the
/// taskbar's button does, so a multi-window app keeps the same hide/show toggle
/// a single-window app has. Popups and dialogs the window owns count as the
/// window itself, like `focus_window`. With `toggle: false` it never minimizes:
/// it only restores and focuses.
#[tauri::command]
pub async fn focus_app_windows(hwnds: Vec<isize>, toggle: Option<bool>) {
    let toggle = toggle.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{
            GetAncestor, GetForegroundWindow, IsIconic, IsWindow, IsWindowVisible,
            SetForegroundWindow, ShowWindow, GA_ROOTOWNER, SW_MINIMIZE, SW_RESTORE, SW_SHOW,
        };
        let Some(&most_recent) = hwnds.first() else {
            return;
        };

        let mut foreground = GetForegroundWindow();
        // Clicking a dock can make it the foreground window for a moment.
        // The window in front is then the one focused last before the click.
        if is_dock_hwnd(foreground.0 as isize) {
            if let Some(last) = last_focused_window() {
                foreground = last;
            }
        }

        let active = hwnds
            .iter()
            .map(|&h| HWND(h as *mut _))
            .find(|h| foreground == *h || GetAncestor(foreground, GA_ROOTOWNER) == *h);

        if let Some(active) = active.filter(|_| toggle) {
            if IsWindow(Some(active)).as_bool()
                && IsWindowVisible(active).as_bool()
                && !IsIconic(active).as_bool()
            {
                let _ = ShowWindow(active, SW_MINIMIZE);
            }
            return;
        }

        let hwnd = HWND(most_recent as *mut _);
        if !IsWindowVisible(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_SHOW);
        }
        if IsIconic(hwnd).as_bool() {
            bring_restore_position_on_screen(hwnd);
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        let _ = SetForegroundWindow(hwnd);
    })
    .await
    .unwrap_or_default();
}

/// The resolved-icon cache in the config folder. Version 2 dropped icons
/// resolved before windows' own and relaunch icons took precedence over their
/// class icon, which had cached helper programs' icons (VSCodium's for
/// Windhawk) for good.
const ICON_CACHE_FILE: &str = "icons_cache_v2.json";
/// More than the programs of a full PC, in both sizes.
const MAX_CACHED_ICONS: usize = 800;
const OLD_ICON_CACHE_FILES: &[&str] = &["icons_cache.json"];

pub(crate) fn get_cache_key(path: &str, name: Option<&str>) -> String {
    let path_lc = path.to_lowercase();
    let name_lc = name.map(|n| n.to_lowercase()).unwrap_or_default();
    if path_lc.contains("msedge.exe")
        || path_lc.contains("chrome.exe")
        || path_lc.contains("brave.exe")
        || path_lc.contains("applicationframehost.exe")
    {
        format!("{}:{}", path, name_lc)
    } else {
        path.to_string()
    }
}

pub(crate) fn get_custom_icons_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = crate::utils::config_dir(app)
        .map_err(|e| e.to_string())?
        .join("custom_icons");
    let _ = std::fs::create_dir_all(&dir);
    Ok(dir)
}

pub(crate) fn sanitize_filename(key: &str) -> String {
    key.replace(
        |c: char| {
            c == ':'
                || c == '\\'
                || c == '/'
                || c == '*'
                || c == '?'
                || c == '"'
                || c == '<'
                || c == '>'
                || c == '|'
        },
        "_",
    )
}

/// Reads a `--flag=value` style argument from a command line, honoring quotes.
fn extract_arg(args: &str, key: &str) -> Option<String> {
    let idx = args.find(key)?;
    let rest = &args[idx + key.len()..];
    let value = if let Some(stripped) = rest.strip_prefix('"') {
        stripped.split('"').next().unwrap_or("")
    } else {
        rest.split_whitespace().next().unwrap_or("")
    };
    let value = value.trim().trim_matches('"');
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

/// True for shell application ids (`PackageFamily!App`, `Company.Product`, ...)
/// that are not real file system paths.
pub fn is_aumid_path(path: &str) -> bool {
    let p = path.trim().trim_matches('"');
    if p.is_empty() || p.len() < 3 {
        return false;
    }
    if p.to_lowercase().starts_with("shell:appsfolder\\") {
        return true;
    }
    if p.contains('\\') || p.contains('/') || p.contains(':') {
        return false;
    }
    if p.to_lowercase().ends_with(".exe") {
        return false;
    }
    if std::path::Path::new(p).exists() {
        return false;
    }
    true
}

fn is_browser_host_process(path: &str) -> bool {
    let p = path.to_lowercase();
    p.contains("msedge.exe")
        || p.contains("chrome.exe")
        || p.contains("brave.exe")
        || p.contains("vivaldi.exe")
        || p.contains("firefox.exe")
}

/// Names already read for shell application ids.
static SHELL_APP_NAMES: std::sync::Mutex<Option<HashMap<String, String>>> =
    std::sync::Mutex::new(None);

/// The name a shell application id is registered under in Start ("Gmail"
/// for `Chrome._crx_<id>`). A web app's window title changes with what it
/// shows ("Inbox (12) - you@gmail.com - Gmail"), so this is its stable name.
/// Cached, as it's read for every web app window on each window scan.
pub(crate) fn shell_app_name(aumid: &str) -> Option<String> {
    if let Some(name) = SHELL_APP_NAMES
        .lock()
        .ok()
        .and_then(|names| names.as_ref()?.get(aumid).cloned())
    {
        return Some(name);
    }
    let name = unsafe {
        use windows::Win32::UI::Shell::{
            IShellItem, SHCreateItemFromParsingName, SIGDN_NORMALDISPLAY,
        };
        let parsing_name: Vec<u16> = format!("shell:AppsFolder\\{aumid}")
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let item: IShellItem =
            SHCreateItemFromParsingName(windows::core::PCWSTR(parsing_name.as_ptr()), None).ok()?;
        let text = item.GetDisplayName(SIGDN_NORMALDISPLAY).ok()?;
        let name = text.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(text.0 as *const _));
        name?
    };
    let name = name.trim().to_string();
    if name.is_empty() {
        return None;
    }
    if let Ok(mut names) = SHELL_APP_NAMES.lock() {
        names
            .get_or_insert_with(HashMap::new)
            .insert(aumid.to_string(), name.clone());
    }
    Some(name)
}

/// Resolves the icon of a shell application id (Store/UWP/packaged PWA) through
/// `shell:AppsFolder`. `SHGetFileInfoW` cannot handle these; `IShellItemImageFactory` can.
fn icon_from_aumid(aumid: &str) -> Option<String> {
    let id = aumid.trim().trim_start_matches("shell:AppsFolder\\");
    if id.is_empty() {
        return None;
    }
    shell_item_icon(&format!("shell:AppsFolder\\{}", id), false)
}

/// Size of a 32-bit bitmap and the box around its pixels that have any opacity,
/// as `(width, height, [left, top, right, bottom])` with an inclusive box.
/// `None` when the bitmap can't be read or is fully transparent.
unsafe fn opaque_bounds(
    hbitmap: windows::Win32::Graphics::Gdi::HBITMAP,
) -> Option<(i32, i32, [i32; 4])> {
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER,
        BI_RGB, DIB_RGB_COLORS,
    };

    let mut bitmap = BITMAP::default();
    if GetObjectW(
        hbitmap.into(),
        std::mem::size_of::<BITMAP>() as i32,
        Some(&mut bitmap as *mut BITMAP as *mut _),
    ) == 0
    {
        return None;
    }
    let (width, height) = (bitmap.bmWidth, bitmap.bmHeight.abs());
    if width <= 0 || height <= 0 {
        return None;
    }

    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let dc = CreateCompatibleDC(None);
    let rows = GetDIBits(
        dc,
        hbitmap,
        0,
        height as u32,
        Some(pixels.as_mut_ptr() as *mut _),
        &mut info,
        DIB_RGB_COLORS,
    );
    let _ = DeleteDC(dc);
    if rows == 0 {
        return None;
    }

    let (mut left, mut top, mut right, mut bottom) = (width, height, -1, -1);
    for y in 0..height {
        for x in 0..width {
            if pixels[((y * width + x) * 4 + 3) as usize] != 0 {
                left = left.min(x);
                right = right.max(x);
                top = top.min(y);
                bottom = bottom.max(y);
            }
        }
    }
    if right < 0 {
        return None;
    }
    Some((width, height, [left, top, right, bottom]))
}

/// The smallest standard icon size whose square, centered in a `width` x
/// `height` bitmap, holds the whole inclusive `bounds` box. `None` when only the
/// full bitmap does.
fn centered_icon_size(width: i32, height: i32, bounds: [i32; 4]) -> Option<i32> {
    let [left, top, right, bottom] = bounds;
    [16, 20, 24, 32, 40, 48, 64, 72, 96, 128]
        .into_iter()
        .find(|&size| {
            let (x, y) = ((width - size) / 2, (height - size) / 2);
            size < width.min(height)
                && left >= x
                && top >= y
                && right < x + size
                && bottom < y + size
        })
}

/// Renders a shell item's icon (an app id or a file path) at 256x256 through
/// `IShellItemImageFactory`. With `trim_small`, a file whose largest icon is
/// smaller comes back as just that icon: the shell draws it in the middle of
/// the 256 px canvas, which would otherwise show up as a dot in the dock.
fn shell_item_icon(parsing_name: &str, trim_small: bool) -> Option<String> {
    unsafe {
        use windows::Win32::Foundation::SIZE;
        use windows::Win32::UI::Shell::{
            IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF, SIIGBF_BIGGERSIZEOK,
            SIIGBF_ICONONLY,
        };

        let wide: Vec<u16> = parsing_name
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(windows::core::PCWSTR(wide.as_ptr()), None).ok()?;

        let size = SIZE { cx: 256, cy: 256 };
        let hbitmap = factory
            .GetImage(size, SIIGBF(SIIGBF_ICONONLY.0 | SIIGBF_BIGGERSIZEOK.0))
            .or_else(|_| factory.GetImage(size, SIIGBF_BIGGERSIZEOK))
            .ok()?;
        if hbitmap.0.is_null() {
            return None;
        }
        let region = if trim_small {
            let Some((width, height, bounds)) = opaque_bounds(hbitmap) else {
                let _ = windows::Win32::Graphics::Gdi::DeleteObject(hbitmap.into());
                return None;
            };
            centered_icon_size(width, height, bounds)
                .map(|size| ((width - size) / 2, (height - size) / 2, size))
        } else {
            None
        };

        let result = match region {
            Some((x, y, size)) => crate::utils::hbitmap_region_to_base64(hbitmap, x, y, size, size),
            None => crate::utils::hbitmap_to_base64(hbitmap),
        };
        let _ = windows::Win32::Graphics::Gdi::DeleteObject(hbitmap.into());
        result
    }
}

/// Derives the package family name (`Name_PublisherId`) from a WindowsApps exe path.
/// Package folders look like `Name_Version_Architecture__PublisherId`.
fn package_family_from_windows_apps_path(path: &str) -> Option<String> {
    // ASCII lowering keeps byte offsets identical, so `idx` is valid in `path`.
    let lower = path.to_ascii_lowercase();
    let idx = lower.find("\\windowsapps\\")?;
    let rest = &path[idx + "\\windowsapps\\".len()..];
    let folder = rest.split(['\\', '/']).next()?;
    let (before_publisher, publisher) = folder.rsplit_once("__")?;
    let name = before_publisher.split('_').next()?;
    if name.is_empty() || publisher.is_empty() {
        return None;
    }
    Some(format!("{}_{}", name, publisher))
}

/// Finds the exact AppUserModelID of an installed app from its package family name
/// by enumerating `shell:AppsFolder` (the `!App` suffix is not guaranteed).
fn find_aumid_by_family(family: &str) -> Option<String> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{
        FOLDERID_AppsFolder, IEnumIDList, ILCombine, ILFree, IShellFolder, SHGetDesktopFolder,
        SHGetKnownFolderIDList, SHGetNameFromIDList, SHCONTF_FOLDERS, SHCONTF_NONFOLDERS,
        SIGDN_DESKTOPABSOLUTEPARSING,
    };

    unsafe {
        let pidl_apps = SHGetKnownFolderIDList(&FOLDERID_AppsFolder, 0, None).ok()?;
        let result = (|| -> Option<String> {
            let desktop = SHGetDesktopFolder().ok()?;
            let apps_folder: IShellFolder = desktop.BindToObject(pidl_apps, None).ok()?;
            let mut enum_id: Option<IEnumIDList> = None;
            if apps_folder
                .EnumObjects(
                    HWND(std::ptr::null_mut()),
                    (SHCONTF_FOLDERS.0 | SHCONTF_NONFOLDERS.0) as u32,
                    &mut enum_id,
                )
                .is_err()
            {
                return None;
            }
            let enum_id = enum_id?;

            let prefix = format!("{}!", family);
            let mut pidl_buf: [*mut windows::Win32::UI::Shell::Common::ITEMIDLIST; 1] =
                [std::ptr::null_mut()];
            let mut fetched = 0;
            while enum_id.Next(&mut pidl_buf, Some(&mut fetched)).is_ok() && fetched > 0 {
                let pidl_item = pidl_buf[0];
                pidl_buf[0] = std::ptr::null_mut();
                if pidl_item.is_null() {
                    continue;
                }

                let absolute_pidl =
                    ILCombine(Some(pidl_apps as *const _), Some(pidl_item as *const _));
                if absolute_pidl.is_null() {
                    CoTaskMemFree(Some(pidl_item as *const _));
                    continue;
                }

                let mut found = None;
                if let Ok(p_ptr) = SHGetNameFromIDList(absolute_pidl, SIGDN_DESKTOPABSOLUTEPARSING)
                {
                    let s = String::from_utf16_lossy(windows::core::PCWSTR(p_ptr.0).as_wide());
                    CoTaskMemFree(Some(p_ptr.0 as *const _));
                    if s.starts_with(&prefix) {
                        found = Some(s);
                    }
                }
                ILFree(Some(absolute_pidl as *const _));
                CoTaskMemFree(Some(pidl_item as *const _));
                if found.is_some() {
                    return found;
                }
            }
            None
        })();
        CoTaskMemFree(Some(pidl_apps as *const _));
        result
    }
}

/// Icon for executables that live inside an MSIX package (`\WindowsApps\...`).
/// Those exes carry no app icon; the package manifest logo is the real icon.
fn packaged_exe_icon(path: &str) -> Option<String> {
    let family = package_family_from_windows_apps_path(path)?;
    let aumid = find_aumid_by_family(&family)?;
    icon_from_aumid(&aumid)
}

/// Command line of a process. Used to identify PWAs hosted inside browser processes.
fn process_command_line(pid: u32) -> Option<String> {
    use windows::Wdk::System::Threading::{
        NtQueryInformationProcess, ProcessCommandLineInformation,
    };
    use windows::Win32::Foundation::{CloseHandle, UNICODE_STRING};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut size = 0u32;
        let null = std::ptr::null_mut();
        let _ =
            NtQueryInformationProcess(process, ProcessCommandLineInformation, null, 0, &mut size);
        // A UNICODE_STRING, aligned as one, and the text it points to.
        let mut buffer = vec![0u64; (size as usize).div_ceil(8).max(2)];
        let read = NtQueryInformationProcess(
            process,
            ProcessCommandLineInformation,
            buffer.as_mut_ptr().cast(),
            (buffer.len() * 8) as u32,
            &mut size,
        );
        let _ = CloseHandle(process);
        read.ok().ok()?;
        let line = &*buffer.as_ptr().cast::<UNICODE_STRING>();
        (!line.Buffer.is_null()).then(|| {
            let text = std::slice::from_raw_parts(line.Buffer.0, usize::from(line.Length) / 2);
            String::from_utf16_lossy(text)
        })
    }
}

#[cfg(test)]
mod command_line_tests {
    #[test]
    fn reads_the_command_line_of_a_process() {
        let mine = super::process_command_line(std::process::id()).unwrap();
        let program = std::env::args().next().unwrap();
        assert!(mine.contains(&program), "{mine}");
        // Without access to it there is nothing to read.
        assert_eq!(super::process_command_line(4), None);
    }
}

fn pwa_icon_from_command_line(process_path: &str, command_line: &str) -> Option<String> {
    // Store PWAs launched by Edge carry their package identity inline.
    if let Some(aumid) = extract_arg(command_line, "--ip-aumid=") {
        if let Some(icon) = icon_from_aumid(&aumid) {
            return Some(icon);
        }
    }
    // Chrome/Edge/Brave "installed app" windows carry the web app id.
    if command_line.contains("--app-id=") {
        if let Some(icon_path) = find_browser_pwa_icon(process_path, command_line) {
            if let Some(icon) = crate::utils::image_file_to_base64(&icon_path) {
                return Some(icon);
            }
        }
    }
    None
}

/// Browser web app ids are 32 characters from the range a-p.
pub(crate) fn browser_web_app_id_from_aumid(id: &str) -> Option<String> {
    let is_web_app_id = |s: &str| s.len() == 32 && s.bytes().all(|b| (b'a'..=b'p').contains(&b));
    if let Some(segment) = id.rsplit('.').next() {
        if is_web_app_id(segment) {
            return Some(segment.to_string());
        }
    }
    if let Some(idx) = id.find("_crx_") {
        if let Some(segment) = id[idx + 5..].split('.').next() {
            if is_web_app_id(segment) {
                return Some(segment.to_string());
            }
        }
    }
    None
}

/// True when a window AppUserModelID belongs to a browser-hosted app (installed
/// PWA or Store PWA) instead of the browser itself. Regular Chromium windows
/// carry only the browser id ("Chrome", "MSEdge", "Brave", ...), while PWA
/// windows carry a web app id or a package AUMID. Browser-generated ids are not
/// always the canonical 32-character form (Brave uses `Brave._crx_<id>` with a
/// shortened id), so the `_crx_` marker is checked directly.
pub(crate) fn is_browser_pwa_aumid(id: &str) -> bool {
    id.contains('!') || id.contains("_crx_") || browser_web_app_id_from_aumid(id).is_some()
}

unsafe fn pwa_icon_for_window(hwnd: HWND, process_path: &str) -> Option<String> {
    // The window's own AppUserModelID is the most reliable identity: it is always
    // present, unlike the process command line (Edge reuses its browser process).
    match crate::utils::get_window_app_user_model_id(hwnd) {
        Some(id) if id.contains('!') => {
            if let Some(icon) = icon_from_aumid(&id) {
                return Some(icon);
            }
        }
        Some(id) if is_browser_pwa_aumid(&id) => {
            // PWA window. The canonical app id is in the AUMID when available,
            // otherwise it must come from the command line. That is safe here
            // because this window is known to be a PWA and the profile lookup
            // requires the `--app-id=` form of the executable's arguments.
            let mut pid = 0u32;
            windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                return None;
            }
            if let Some(app_id) = browser_web_app_id_from_aumid(&id) {
                if let Some(icon_path) =
                    find_browser_pwa_icon(process_path, &format!("--app-id={}", app_id))
                {
                    if let Some(icon) = crate::utils::image_file_to_base64(&icon_path) {
                        return Some(icon);
                    }
                }
            }
            // Chrome shortens the app id in a window's AppUserModelID
            // ("Chrome._crx_eppojlglocmnohnlnionkobfln" for Netflix), so it can't
            // name the profile folder. The browser registers the app under that
            // same id in Start, though, and the shell has its icon.
            if id.contains("_crx_") {
                if let Some(icon) = icon_from_aumid(&id) {
                    return Some(icon);
                }
            }
            if let Some(command_line) = process_command_line(pid) {
                if let Some(icon) = pwa_icon_from_command_line(process_path, &command_line) {
                    return Some(icon);
                }
            }
            return None;
        }
        // A regular browser window ("Chrome", "MSEdge", "Brave", ...). Chromium can
        // host PWA windows in the same process as the browser, so the process
        // command line may advertise an `--app-id` that does not belong to this
        // window. Do not consult it; let the caller fall back to the window icon.
        Some(_) => return None,
        None => {}
    }
    // Fall back to the process command line for hosts that don't stamp the window.
    let mut pid = 0u32;
    windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 {
        return None;
    }
    let command_line = process_command_line(pid)?;
    pwa_icon_from_command_line(process_path, &command_line)
}

/// Finds the icon Chromium stores for an installed web app in the browser profile.
///
/// Current layout: `<profile>/Web Applications/Manifest Resources/<app-id>/Icons/*.png`.
/// Older Chrome builds used `Web Applications/<app-id>` / `_crx_<app-id>` with an `icon_256.png`.
fn find_browser_pwa_icon(executable_path: &str, args: &str) -> Option<String> {
    let app_id = extract_arg(args, "--app-id=")?;
    let local = std::env::var("LOCALAPPDATA").ok()?;

    let chrome_base = format!("{}\\Google\\Chrome\\User Data", local);
    let edge_base = format!("{}\\Microsoft\\Edge\\User Data", local);
    let brave_base = format!("{}\\BraveSoftware\\Brave-Browser\\User Data", local);
    let vivaldi_base = format!("{}\\Vivaldi\\User Data", local);
    let browser_path = executable_path.to_lowercase();
    let bases = if browser_path.contains("msedge") {
        vec![edge_base, chrome_base]
    } else if browser_path.contains("brave") {
        vec![brave_base, chrome_base]
    } else if browser_path.contains("vivaldi") {
        vec![vivaldi_base, chrome_base]
    } else {
        vec![chrome_base, edge_base]
    };

    let profile =
        extract_arg(args, "--profile-directory=").unwrap_or_else(|| "Default".to_string());

    for base in bases {
        if !std::path::Path::new(&base).is_dir() {
            continue;
        }

        let mut profiles = vec![profile.clone()];
        if let Ok(entries) = std::fs::read_dir(&base) {
            for entry in entries.flatten() {
                if entry.path().is_dir() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    if !profiles.iter().any(|p| p.eq_ignore_ascii_case(&name)) {
                        profiles.push(name);
                    }
                }
            }
        }

        for prof in profiles {
            let web_apps = std::path::Path::new(&base)
                .join(&prof)
                .join("Web Applications");
            if !web_apps.is_dir() {
                continue;
            }

            let candidates = [
                web_apps.join("Manifest Resources").join(&app_id),
                web_apps.join(&app_id),
                web_apps.join(format!("_crx_{}", app_id)),
            ];
            for dir in candidates {
                if let Some(icon) = find_largest_image_in_dir(&dir) {
                    return Some(icon);
                }
            }
        }
    }
    None
}

fn find_largest_image_in_dir(dir: &std::path::Path) -> Option<String> {
    if !dir.is_dir() {
        return None;
    }
    let mut best: Option<(u64, String)> = None;
    collect_images(dir, 0, &mut best);
    best.map(|(_, path)| path)
}

fn collect_images(dir: &std::path::Path, depth: u32, best: &mut Option<(u64, String)>) {
    if depth > 3 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_images(&path, depth + 1, best);
            continue;
        }
        let Some(ext) = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
        else {
            continue;
        };
        if !matches!(
            ext.as_str(),
            "png" | "ico" | "jpg" | "jpeg" | "bmp" | "webp"
        ) {
            continue;
        }
        let score = image_size_score(&path);
        let is_better = match best.as_ref() {
            Some((best_score, _)) => score > *best_score,
            None => true,
        };
        if is_better {
            *best = Some((score, path.to_string_lossy().to_string()));
        }
    }
}

/// Scores an icon file by the pixel dimensions encoded in its name (e.g. `256.png`, `192x192.png`).
fn image_size_score(path: &std::path::Path) -> u64 {
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mut score: u64 = 0;
    for token in name.split(|c: char| !c.is_ascii_digit() && c != 'x') {
        if token.is_empty() {
            continue;
        }
        if let Some(idx) = token.find('x') {
            let (w, h) = token.split_at(idx);
            let h = &h[1..];
            if let (Ok(w), Ok(h)) = (w.parse::<u64>(), h.parse::<u64>()) {
                score = score.max(w * h);
            }
        } else if let Ok(n) = token.parse::<u64>() {
            score = score.max(n * n);
        }
    }
    score
}

static LAST_ICON_SAVE_REQUEST: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);

pub fn schedule_icon_cache_save(app: AppHandle) {
    let now = crate::utils::get_now_ms();
    LAST_ICON_SAVE_REQUEST.store(now, Ordering::Relaxed);

    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
        let last = LAST_ICON_SAVE_REQUEST.load(Ordering::Relaxed);
        if now == last || crate::utils::get_now_ms() - last >= 950 {
            if let Ok(dir) = crate::utils::config_dir(&app) {
                let cache_path = dir.join(ICON_CACHE_FILE);
                if let Some(c) = crate::state::ICON_CACHE.get() {
                    let snapshot = if let Ok(lock) = c.lock() {
                        serde_json::to_string(&lock.all()).unwrap_or_default()
                    } else {
                        String::new()
                    };
                    if !snapshot.is_empty() {
                        let _ = tauri::async_runtime::spawn_blocking(move || {
                            let _ = std::fs::write(&cache_path, snapshot);
                        })
                        .await;
                    }
                }
            }
        }
    });
}

/// The icon a window shows for itself, in the order the taskbar uses: the
/// window's own icon, which apps set per window, before the generic icon of its
/// window class.
unsafe fn window_icon(hwnd: HWND) -> Option<String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassLongPtrW, SendMessageTimeoutW, GCLP_HICON, HICON, ICON_BIG, ICON_SMALL2,
        SMTO_ABORTIFHUNG, WM_GETICON,
    };

    let own_icon = |kind: u32| {
        let mut res = 0usize;
        let _ = SendMessageTimeoutW(
            hwnd,
            WM_GETICON,
            windows::Win32::Foundation::WPARAM(kind as usize),
            windows::Win32::Foundation::LPARAM(0),
            SMTO_ABORTIFHUNG,
            250,
            Some(&mut res),
        );
        HICON(res as *mut _)
    };
    let mut h_icon = own_icon(ICON_BIG);
    if h_icon.is_invalid() {
        h_icon = HICON(GetClassLongPtrW(hwnd, GCLP_HICON) as *mut _);
    }
    if h_icon.is_invalid() {
        h_icon = own_icon(ICON_SMALL2);
    }

    if h_icon.is_invalid() {
        None
    } else {
        icon_to_base64(h_icon)
    }
}

/// Whether an executable is a runtime that hosts other apps' windows, so its
/// file icon (the Java cup) isn't the app's.
fn is_app_runtime(path: &str) -> bool {
    let name = path.rsplit(['\\', '/']).next().unwrap_or(path);
    ["java.exe", "javaw.exe", "python.exe", "pythonw.exe"]
        .iter()
        .any(|runtime| name.eq_ignore_ascii_case(runtime))
}

#[tauri::command]
pub async fn get_app_icon(
    app: AppHandle,
    path: String,
    name: Option<String>,
    hwnd: Option<isize>,
    large: Option<bool>,
) -> Result<Option<String>, String> {
    let cache_dir = crate::utils::config_dir(&app).map_err(|e| e.to_string())?;
    let cache_path = cache_dir.join(ICON_CACHE_FILE);
    let cache_key = get_cache_key(&path, name.as_deref());
    // Only the dock asks for 256 px file icons; the tray popup and other lists
    // keep the shell's 32 px icon, which every app provides. The two are cached
    // separately because the same exe can show in both.
    let large = large.unwrap_or(false);
    let memo_key = if large {
        format!("{cache_key}|256")
    } else {
        cache_key.clone()
    };

    // Strategy 0: Check for custom icon first
    let custom_icons_dir = cache_dir.join("custom_icons");
    let custom_file = custom_icons_dir.join(format!("{}.png", sanitize_filename(&cache_key)));
    if custom_file.exists() {
        if let Ok(data) = std::fs::read(&custom_file) {
            use base64::Engine;
            let b64 = base64::engine::general_purpose::STANDARD.encode(&data);
            return Ok(Some(format!("data:image/png;base64,{}", b64)));
        }
    }

    let cache = ICON_CACHE.get_or_init(|| {
        for old in OLD_ICON_CACHE_FILES {
            let _ = std::fs::remove_file(cache_dir.join(old));
        }
        let mut map = std::collections::HashMap::new();
        if let Ok(content) = std::fs::read_to_string(&cache_path) {
            if let Ok(existing) =
                serde_json::from_str::<std::collections::HashMap<String, String>>(&content)
            {
                map = existing;
            }
        }
        std::sync::Mutex::new(crate::state::RecentTexts::new(MAX_CACHED_ICONS, map))
    });

    // Strategy 1: Check persistent in-memory cache
    if let Ok(mut c) = cache.lock() {
        if let Some(icon) = c.get(&memo_key) {
            return Ok(Some(icon));
        }
    }

    // Bare executable names (default pins such as "notepad.exe") are resolved first,
    // so a Store-package resolution can use the package logo instead of a System32 stub.
    let mut path = path;
    if !path.contains('\\') && !path.contains('/') {
        if let Some(resolved) = resolve_executable_path(&path) {
            path = resolved;
        }
    }
    // A pin to a Squirrel app (Discord, Slack) can point at a version folder
    // its updater has since deleted. The icon was cached under that path, so
    // this only shows once the cache is cleared; take the current version's.
    if let Some(moved) = crate::utils::moved_squirrel_exe(&path) {
        path = moved;
    }

    // Strategy 2: Shell-resolved app icons (Store/UWP/PWA packages) and executables
    // inside an MSIX package. Neither has a usable icon on disk; the shell resolves
    // the package logo through `shell:AppsFolder`.
    let aumid_opt = if is_aumid_path(&path) {
        Some(
            path.trim()
                .trim_start_matches("shell:AppsFolder\\")
                .to_string(),
        )
    } else {
        None
    };
    let packaged_exe = path.to_lowercase().contains("\\windowsapps\\");
    if aumid_opt.is_some() || packaged_exe {
        let path_owned = path.clone();
        let result = tauri::async_runtime::spawn_blocking(move || {
            let _com = crate::com::ComGuard::mta();
            match aumid_opt {
                Some(aumid) => icon_from_aumid(&aumid),
                None => packaged_exe_icon(&path_owned),
            }
        })
        .await
        .unwrap_or(None);

        if let Some(base64) = result {
            if let Ok(mut c) = cache.lock() {
                c.insert(memo_key.clone(), base64.clone());
            }
            schedule_icon_cache_save(app);
            return Ok(Some(base64));
        }
    }

    // Strategy 3: Extract icon from live window HWND
    if let Some(h) = hwnd {
        let path_owned = path.clone();
        let result = tauri::async_runtime::spawn_blocking(move || unsafe {
            let _com = crate::com::ComGuard::mta();

            // Browser-hosted PWAs (Store apps, installed web apps) only expose the
            // browser icon on the window itself; resolve the app identity from the
            // window's AppUserModelID (or the process command line as fallback).
            if is_browser_host_process(&path_owned) {
                if let Some(icon) = pwa_icon_for_window(HWND(h as *mut _), &path_owned) {
                    return Some((icon, true));
                }
            }

            let h_hwnd = HWND(h as *mut _);

            // The icon the window names for the taskbar comes first: apps whose
            // window belongs to a helper process (Windhawk runs in VSCodium.exe)
            // set it to their own icon, while the window class carries the
            // helper's.
            if let Some(icon) = crate::utils::get_window_relaunch_icon(h_hwnd)
                .and_then(|location| crate::utils::icon_location_to_base64(&location))
            {
                return Some((icon, true));
            }

            // The window icon is usually 32 px, so dock requests try the 256 px
            // file icon first and use this one as a fallback in Strategy 4. A
            // runtime's own icon says nothing about the app it runs, so there
            // the window icon stays first; it isn't cached under the runtime's
            // 256 px key, which every app it runs shares.
            if large && !is_app_runtime(&path_owned) {
                None
            } else {
                window_icon(h_hwnd).map(|icon| (icon, !large))
            }
        })
        .await
        .unwrap_or(None);

        if let Some((base64, cacheable)) = result {
            if cacheable {
                if let Ok(mut c) = cache.lock() {
                    c.insert(memo_key.clone(), base64.clone());
                }
                schedule_icon_cache_save(app);
            }
            return Ok(Some(base64));
        }
    }

    // Strategy 4: Extract icon from file path
    let path_clone = path.clone();
    let ck_clone = memo_key.clone();
    let extract = move || unsafe {
        use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
        use windows::Win32::UI::WindowsAndMessaging::DestroyIcon;

        let ((actual_path, args), is_lnk) = if path_clone.to_lowercase().ends_with(".lnk") {
            (
                resolve_shortcut(&path_clone).unwrap_or((path_clone.clone(), String::new())),
                true,
            )
        } else {
            ((path_clone.clone(), String::new()), false)
        };

        // A shortcut can carry its own icon file (Firefox web apps, user edits).
        let mut icon_data = if is_lnk {
            get_shortcut_icon_location(&path_clone).and_then(|p| image_file_to_base64(&p))
        } else if path_clone.to_lowercase().ends_with(".url") {
            // A web app installed as an Internet shortcut names its icon file.
            crate::utils::url_shortcut_icon_file(&path_clone).and_then(|p| image_file_to_base64(&p))
        } else {
            None
        };

        // Chrome/Edge/Brave installed web apps keep the site icon in the browser profile.
        if icon_data.is_none() {
            if let Some(pwa_icon_path) = find_browser_pwa_icon(&actual_path, &args) {
                icon_data = image_file_to_base64(&pwa_icon_path);
            }
        }

        // UWP shortcuts launch `explorer.exe shell:AppsFolder\<AUMID>`.
        if icon_data.is_none() {
            if let Some(aumid) = extract_arg(&args, "shell:AppsFolder\\") {
                icon_data = icon_from_aumid(&aumid);
            }
        }

        // A 256 px icon stays sharp when the dock is scaled above 100%;
        // SHGetFileInfoW's large icon is only 32x32 and stays as the fallback.
        if large && icon_data.is_none() {
            icon_data = shell_item_icon(&actual_path, true);
        }

        // Without a file icon of its own, a running app keeps its window icon,
        // as outside the dock. It belongs to that window, so it isn't cached
        // under the path's 256 px key.
        let mut cache_result = true;
        if large && icon_data.is_none() {
            if let Some(h) = hwnd {
                icon_data = window_icon(HWND(h as *mut _));
                cache_result = icon_data.is_none();
            }
        }

        if icon_data.is_none() {
            let mut shfi: SHFILEINFOW = std::mem::zeroed();
            let path_u16: Vec<u16> = actual_path
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            let res = SHGetFileInfoW(
                windows::core::PCWSTR(path_u16.as_ptr()),
                Default::default(),
                Some(&mut shfi),
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_LARGEICON,
            );

            if res != 0 && !shfi.hIcon.is_invalid() {
                icon_data = icon_to_base64(shfi.hIcon);
                let _ = DestroyIcon(shfi.hIcon);
            }
        }

        if let Some(ref base64) = icon_data {
            if cache_result {
                if let Ok(mut lock) = ICON_CACHE.get().unwrap().lock() {
                    lock.insert(ck_clone, base64.clone());
                }
            }
        }
        icon_data
    };
    // A server that is off can hold its icon for a long time; there it holds
    // nothing but its own thread.
    let file_icon = if crate::dock_extras::is_remote_path(&path) {
        tauri::async_runtime::spawn_blocking(move || {
            let _com = crate::com::ComGuard::mta();
            extract()
        })
        .await
        .map_err(|e| e.to_string())?
    } else {
        crate::com::ICONS.run(extract).await?
    };

    if file_icon.is_some() {
        schedule_icon_cache_save(app);
    }
    Ok(file_icon)
}

#[tauri::command(async)]
pub fn save_pinned_apps(app: AppHandle, apps: Vec<AppInfo>) -> Result<(), String> {
    let path = crate::utils::config_dir(&app)
        .map_err(|e| e.to_string())?
        .join("pinned_apps.json");
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let _guard = PINNED_FILE_LOCK.lock().map_err(|e| e.to_string())?;
    if path.exists() {
        let old = std::fs::read(&path).map_err(|e| e.to_string())?;
        // An unreadable file is kept aside instead of blocking every save
        // (the dock already shows the default pins for it).
        if serde_json::from_slice::<Vec<AppInfo>>(&old).is_err() {
            std::fs::rename(&path, path.with_extension("json.bak")).map_err(|e| e.to_string())?;
        }
    }
    let content = serde_json::to_string(&apps).map_err(|e| e.to_string())?;
    crate::utils::atomic_write_file(&path, content.as_bytes())?;
    drop(_guard);
    crate::monitors::emit_to_role(
        &app,
        crate::monitors::WindowRole::Dock,
        "pinned-apps-changed",
        (),
    );
    Ok(())
}

/// The installed web app a pin saved as its browser stands for: one whose
/// shell id is a browser web app (`Chrome._crx_<id>`) and whose name is the
/// pin's. A pin of the browser itself keeps its path.
fn web_app_id_for_pin(path: &str, name: &str, installed: &[AppInfo]) -> Option<String> {
    let exe = std::path::Path::new(path)
        .file_name()?
        .to_str()?
        .to_ascii_lowercase();
    if !matches!(
        exe.as_str(),
        "chrome.exe" | "msedge.exe" | "brave.exe" | "vivaldi.exe"
    ) {
        return None;
    }
    installed
        .iter()
        .find(|app| {
            app.name.eq_ignore_ascii_case(name)
                && app.path.to_ascii_lowercase().contains("_crx_")
                && !app.path.contains('\\')
        })
        .map(|app| app.path.clone())
}

/// Apps pinned while running were saved under their executable's name
/// ("WhatsApp.Root", "localsend_app"). Gives those their Start menu name, once
/// the installed-apps scan has results: the dock loads its pins again when the
/// scan emits `installed-apps-updated`, then saves the corrected list. Names
/// that differ from the file name are kept as they are.
fn refresh_pinned_names(mut apps: Vec<AppInfo>) -> Vec<AppInfo> {
    // A Windows program that only starts a Store app (notepad.exe on
    // Windows 11) is pinned as that app, so its window matches the pin.
    for app in &mut apps {
        if let Some(id) = crate::utils::packaged_app_for_program(&app.path) {
            app.path = id;
            app.executable = None;
        }
    }
    // A web app pinned from its running window was saved as its browser
    // (chrome.exe), so it launched the browser and showed its icon; it gets
    // the installed web app's id instead.
    if let Some(installed) = INSTALLED_APPS_CACHE.get().and_then(|c| c.lock().ok()) {
        for app in &mut apps {
            if let Some(id) = web_app_id_for_pin(&app.path, &app.name, &installed) {
                app.path = id;
            }
        }
    }
    for app in &mut apps {
        // Before 4.0 it was saved as "Settings" in every language.
        if app.path == "bloom-settings" {
            app.name = crate::i18n::native_text("/settings/title");
            continue;
        }
        // So were the other two it starts with, in English.
        let id = match app.name.as_str() {
            "File Explorer" => "Microsoft.Windows.Explorer",
            "Notepad" => app.path.as_str(),
            _ => "",
        };
        if let Some(name) = (!id.is_empty()).then(|| shell_app_name(id)).flatten() {
            app.name = name;
            continue;
        }
        let stem = std::path::Path::new(&app.path)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default();
        if stem.is_empty() || !app.name.eq_ignore_ascii_case(stem) {
            continue;
        }
        if let Some(name) = installed_app_name(&app.path) {
            app.name = name;
        }
    }
    apps
}

#[tauri::command]
pub async fn refresh_pinned_apps(apps: Vec<AppInfo>) -> Result<Vec<AppInfo>, String> {
    crate::quick_actions::with_com(move || Ok(refresh_pinned_names(apps))).await
}

#[tauri::command]
pub async fn load_pinned_apps(app: AppHandle, raw: Option<bool>) -> Vec<AppInfo> {
    let path = crate::utils::config_dir(&app)
        .unwrap_or_default()
        .join("pinned_apps.json");
    let apps = match std::fs::read_to_string(&path) {
        Ok(content) => serde_json::from_str::<Vec<AppInfo>>(&content).ok(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            taskbar_pins_for_new_user(&app, &path).await
        }
        Err(_) => None,
    };
    if let Some(apps) = apps {
        return if raw == Some(true) {
            apps
        } else {
            refresh_pinned_apps(apps).await.unwrap_or_default()
        };
    }
    crate::quick_actions::with_com(|| Ok(default_pinned_apps()))
        .await
        .unwrap_or_default()
}

/// A new installation's dock starts with the apps pinned to the taskbar,
/// saved once so later taskbar changes don't move it. Existing installations
/// keep the dock they had, and a taskbar with no readable pins gets the
/// default dock.
async fn taskbar_pins_for_new_user(
    app: &AppHandle,
    path: &std::path::Path,
) -> Option<Vec<AppInfo>> {
    if crate::onboarding::get_onboarding_completed(app.clone()).unwrap_or(true) {
        return None;
    }
    let shortcut_folder = path.with_file_name("pinned shortcuts");
    let pins = crate::com::SHELL
        .run(move || crate::taskbar_pins::read(&shortcut_folder))
        .await
        .ok()
        .filter(|pins| !pins.is_empty())?;

    let _guard = PINNED_FILE_LOCK.lock().ok()?;
    // The dock and the settings preview can both get here first.
    if let Ok(content) = std::fs::read_to_string(path) {
        return serde_json::from_str(&content).ok();
    }
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let content = serde_json::to_string(&pins).ok()?;
    crate::utils::atomic_write_file(path, content.as_bytes()).ok()?;
    crate::diagnostics::record("dock", &format!("source=taskbar-pins count={}", pins.len()));
    Some(pins)
}

/// The dock of an installation without readable pins, under the names Start
/// shows. Needs COM on the calling thread.
fn default_pinned_apps() -> Vec<AppInfo> {
    let name = |path: &str, app_id: Option<&str>| {
        app_id
            .and_then(shell_app_name)
            .unwrap_or_else(|| app_display_name(path, None))
    };
    let notepad = crate::utils::packaged_app_for_program("notepad.exe");
    vec![
        AppInfo {
            name: name(
                "C:\\Windows\\explorer.exe",
                Some("Microsoft.Windows.Explorer"),
            ),
            path: "C:\\Windows\\explorer.exe".into(),
            icon: None,
            is_running: false,
            hwnd: None,
            executable: Some("explorer.exe".into()),
            all_hwnds: None,
        },
        AppInfo {
            name: "Microsoft Edge".into(),
            path: "msedge".into(),
            icon: None,
            is_running: false,
            hwnd: None,
            executable: Some("msedge.exe".into()),
            all_hwnds: None,
        },
        AppInfo {
            name: name("notepad.exe", notepad.as_deref()),
            path: "notepad.exe".into(),
            icon: None,
            is_running: false,
            hwnd: None,
            executable: Some("notepad.exe".into()),
            all_hwnds: None,
        },
        AppInfo {
            name: crate::i18n::native_text("/settings/title"),
            path: "bloom-settings".into(),
            icon: None,
            is_running: false,
            hwnd: None,
            executable: None,
            all_hwnds: None,
        },
    ]
}

#[tauri::command]
pub async fn clear_icon_cache(app: AppHandle) -> Result<(), String> {
    let cache_dir = crate::utils::config_dir(&app).map_err(|e| e.to_string())?;
    let cache_path = cache_dir.join(ICON_CACHE_FILE);
    let _ = std::fs::remove_file(&cache_path);
    if let Some(c) = ICON_CACHE.get() {
        if let Ok(mut lock) = c.lock() {
            lock.clear();
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn set_custom_icon(
    app: AppHandle,
    cache_key: String,
    icon_data: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || store_custom_icon(&app, cache_key, icon_data))
        .await
        .map_err(|e| e.to_string())?
}

pub(crate) fn store_custom_icon(
    app: &AppHandle,
    cache_key: String,
    icon_data: String,
) -> Result<String, String> {
    use base64::Engine;
    use image::GenericImageView;

    // Validate and decode the base64 data URI
    let b64_str = if icon_data.starts_with("data:") {
        icon_data.split(',').nth(1).ok_or("Invalid data URI")?
    } else {
        &icon_data
    };

    let raw_bytes = base64::engine::general_purpose::STANDARD
        .decode(b64_str)
        .map_err(|e| format!("Invalid base64: {}", e))?;

    // Decode image to validate and get dimensions
    let img = image::load_from_memory(&raw_bytes).map_err(|e| format!("Invalid image: {}", e))?;

    let (w, h) = img.dimensions();
    if w < 16 || h < 16 {
        return Err("Icon must be at least 16x16 pixels".into());
    }

    // Resize to fit within 256x256 preserving aspect ratio, then center on transparent canvas
    let target = 256u32;
    let final_img = if w > target || h > target {
        let scaled = img.resize(target, target, image::imageops::FilterType::Lanczos3);
        let (sw, sh) = scaled.dimensions();
        let mut canvas = image::RgbaImage::new(target, target);
        let ox = (target - sw) / 2;
        let oy = (target - sh) / 2;
        image::imageops::overlay(&mut canvas, &scaled, ox as i64, oy as i64);
        image::DynamicImage::ImageRgba8(canvas)
    } else {
        img
    };

    // Encode to PNG bytes
    let mut png_bytes: Vec<u8> = Vec::new();
    final_img
        .write_to(
            &mut std::io::Cursor::new(&mut png_bytes),
            image::ImageFormat::Png,
        )
        .map_err(|e| format!("Failed to encode PNG: {}", e))?;

    // Save to custom_icons directory
    let icons_dir = get_custom_icons_dir(app)?;
    let filename = format!("{}.png", sanitize_filename(&cache_key));
    let file_path = icons_dir.join(&filename);
    std::fs::write(&file_path, &png_bytes).map_err(|e| e.to_string())?;

    // Update manifest mapping sanitized filename -> original cache key
    let manifest_path = icons_dir.join("custom_icons.json");
    let mut manifest: std::collections::HashMap<String, String> =
        if let Ok(content) = std::fs::read_to_string(&manifest_path) {
            serde_json::from_str(&content).unwrap_or_default()
        } else {
            std::collections::HashMap::new()
        };
    manifest.insert(sanitize_filename(&cache_key), cache_key);
    let _ = std::fs::write(
        &manifest_path,
        serde_json::to_string(&manifest).unwrap_or_default(),
    );

    // Return the data URI for immediate use
    let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    Ok(format!("data:image/png;base64,{}", b64))
}

#[tauri::command]
pub async fn remove_custom_icon(
    app: AppHandle,
    path: String,
    name: Option<String>,
) -> Result<(), String> {
    forget_custom_icon(&app, &get_cache_key(&path, name.as_deref()))
}

/// Takes a program's custom icon away, so its own one shows again.
pub(crate) fn forget_custom_icon(app: &AppHandle, cache_key: &str) -> Result<(), String> {
    let icons_dir = get_custom_icons_dir(app)?;
    let sanitized = sanitize_filename(cache_key);
    let filename = format!("{}.png", sanitized);
    let file_path = icons_dir.join(&filename);
    if file_path.exists() {
        std::fs::remove_file(&file_path).map_err(|e| e.to_string())?;
    }
    // Remove from manifest
    let manifest_path = icons_dir.join("custom_icons.json");
    if let Ok(content) = std::fs::read_to_string(&manifest_path) {
        if let Ok(mut manifest) =
            serde_json::from_str::<std::collections::HashMap<String, String>>(&content)
        {
            manifest.remove(&sanitized);
            let _ = std::fs::write(
                &manifest_path,
                serde_json::to_string(&manifest).unwrap_or_default(),
            );
        }
    }
    // Also remove from persistent cache so the original icon is re-fetched
    if let Some(c) = ICON_CACHE.get() {
        if let Ok(mut lock) = c.lock() {
            lock.remove(cache_key);
        }
    }
    schedule_icon_cache_save(app.clone());
    Ok(())
}

/// Notepad, Paint, Snipping Tool and Calculator are pinned as their Store app
/// since 4.0 (see `refresh_pinned_names`): the icon the user gave them goes along.
fn move_icons_to_packaged(
    dir: &std::path::Path,
    manifest: &HashMap<String, String>,
    packaged: impl Fn(&str) -> Option<String>,
) {
    for (stem, key) in manifest {
        let Some(id) = packaged(key) else { continue };
        let to = dir.join(format!("{}.png", sanitize_filename(&id)));
        if !to.exists() {
            let _ = std::fs::rename(dir.join(format!("{stem}.png")), to);
        }
    }
}

/// The icons the user chose: PNG files, by the program they stand for.
pub(crate) fn custom_icon_files(app: &AppHandle) -> Result<HashMap<String, Vec<u8>>, String> {
    let icons_dir = get_custom_icons_dir(app)?;
    let manifest_path = icons_dir.join("custom_icons.json");
    let manifest: std::collections::HashMap<String, String> =
        if let Ok(content) = std::fs::read_to_string(&manifest_path) {
            serde_json::from_str(&content).unwrap_or_default()
        } else {
            std::collections::HashMap::new()
        };
    move_icons_to_packaged(
        &icons_dir,
        &manifest,
        crate::utils::packaged_app_for_program,
    );
    let mut result = HashMap::new();
    if let Ok(entries) = std::fs::read_dir(&icons_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("png") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    // Use original cache key from manifest, fallback to sanitized stem
                    let key = manifest
                        .get(stem)
                        .cloned()
                        .unwrap_or_else(|| stem.to_string());
                    if let Ok(data) = std::fs::read(&path) {
                        result.insert(key, data);
                    }
                }
            }
        }
    }
    // A group of the dock made before keeps the program's old name.
    for key in manifest.values() {
        let icon =
            crate::utils::packaged_app_for_program(key).and_then(|id| result.get(&id).cloned());
        if let Some(icon) = icon {
            result.entry(key.clone()).or_insert(icon);
        }
    }
    Ok(result)
}

#[tauri::command]
pub async fn get_custom_icons(app: AppHandle) -> Result<HashMap<String, String>, String> {
    use base64::Engine;
    let icons = custom_icon_files(&app)?.into_iter().map(|(key, data)| {
        let b64 = base64::engine::general_purpose::STANDARD.encode(&data);
        (key, format!("data:image/png;base64,{b64}"))
    });
    Ok(icons.collect())
}

/// Scans the installed apps again, so ones installed since startup (a web app
/// installed from the browser a moment ago) show up; `installed-apps-updated`
/// follows. At most once every 10 seconds.
#[tauri::command]
pub fn refresh_installed_apps() {
    static LAST: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
    if let Ok(mut last) = LAST.lock() {
        if last.is_some_and(|at| at.elapsed() < std::time::Duration::from_secs(10)) {
            return;
        }
        *last = Some(std::time::Instant::now());
    }
    crate::services::trigger_app_scan();
}

/// The installed apps, from the scan made at startup (or the latest
/// refresh). See `refresh_installed_apps` for picking up apps installed since.
#[tauri::command]
pub async fn get_installed_apps() -> Vec<AppInfo> {
    let cache = INSTALLED_APPS_CACHE.get_or_init(|| std::sync::Mutex::new(Vec::new()));
    let is_empty = if let Ok(lock) = cache.lock() {
        lock.is_empty()
    } else {
        true
    };
    if is_empty && !IS_SCANNING.load(Ordering::Relaxed) {
        crate::services::trigger_app_scan();
    }
    let start = std::time::Instant::now();
    while IS_SCANNING.load(Ordering::Relaxed) && start.elapsed() < std::time::Duration::from_secs(5)
    {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    if let Ok(cache_lock) = cache.lock() {
        cache_lock.clone()
    } else {
        Vec::new()
    }
}

#[tauri::command]
pub fn hide_native_osd() {
    unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{
            FindWindowA, IsWindowVisible, ShowWindow, SW_HIDE,
        };
        let class1 = windows::core::PCSTR(c"NativeHWNDHost".as_ptr() as *const u8);
        if let Ok(hwnd) = FindWindowA(class1, windows::core::PCSTR::null()) {
            if IsWindowVisible(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
    }
}

/// Mica behind a window. Windows 10 has none and refuses both attributes.
fn apply_mica(hwnd: HWND) {
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMSBT_MAINWINDOW, DWMWA_SYSTEMBACKDROP_TYPE, DWMWINDOWATTRIBUTE,
    };
    // The first Windows 11 (21H2) only knows this undocumented attribute.
    const DWMWA_MICA_EFFECT: DWMWINDOWATTRIBUTE = DWMWINDOWATTRIBUTE(1029);
    let set = |attribute, value: i32| unsafe {
        DwmSetWindowAttribute(hwnd, attribute, (&raw const value).cast(), 4)
    };
    let _ =
        set(DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_MAINWINDOW.0).or_else(|_| set(DWMWA_MICA_EFFECT, 1));
}

#[tauri::command]
pub fn open_settings_window(app: AppHandle) {
    // WebView2 creation must run off the Windows UI thread, including tray callbacks.
    tauri::async_runtime::spawn_blocking(move || {
        let result = crate::settings_window::with_window(&app, |win, created| {
            if SHUTTING_DOWN.load(Ordering::Relaxed) {
                return;
            }
            if created {
                if let Ok(hwnd) = win.hwnd() {
                    apply_mica(hwnd);
                }
                crate::services::watch_webview_process(&app, win);
            }
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
            if let Ok(hwnd) = win.hwnd() {
                unsafe {
                    use windows::Win32::UI::WindowsAndMessaging::{
                        SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
                    };
                    let _ = ShowWindow(hwnd, SW_SHOW);
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                    let _ = SetForegroundWindow(hwnd);
                }
            }
        });
        if let Err(error) = result {
            eprintln!("Failed to open Bloom settings: {error}");
        }
    });
}

#[tauri::command]
pub async fn close_settings_window(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || crate::settings_window::close(&app))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn hide_overlay(app: AppHandle) {
    for label in
        crate::monitors::labels_for_role_with_windows(&app, crate::monitors::WindowRole::Overlay)
    {
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.hide();
        }
    }
}

#[tauri::command]
pub fn set_splash_fullscreen(app: AppHandle, fullscreen: bool) {
    crate::state::OVERLAY_IN_SPLASH.store(fullscreen, Ordering::Relaxed);
    let Some(label) =
        crate::monitors::primary_role_label(&app, crate::monitors::WindowRole::Overlay)
    else {
        return;
    };
    if let Some(win) = app.get_webview_window(&label) {
        if fullscreen {
            let _ = win.hide();
            if let Some(monitor) = crate::monitors::monitor_for_label(&app, &label) {
                let _ = win.set_position(tauri::PhysicalPosition::new(monitor.x, monitor.y));
                let _ = win.set_size(tauri::PhysicalSize::new(monitor.width, monitor.height));
            }
            let _ = win.show();
        } else {
            let _ = win.hide();
            crate::services::sync_overlays(&app);
        }
    }
}

#[tauri::command]
pub fn sync_overlay_position(app: AppHandle) {
    crate::services::sync_overlays(&app);
}

/// Opens a page of Windows' own. Windows can take a while to answer, so not on
/// the main thread.
async fn open_windows_page(uri: &'static str) {
    let opened = tauri::async_runtime::spawn_blocking(move || unsafe { shell_open(uri) }).await;
    if let Ok(Err(error)) = opened {
        crate::diagnostics::record("open_windows_page", &error);
    }
}

#[tauri::command]
pub async fn open_wifi_settings() {
    open_windows_page("ms-availablenetworks:").await;
}

#[tauri::command]
pub async fn open_sound_settings() {
    open_windows_page("ms-settings:sound").await;
}

#[tauri::command]
pub async fn open_notification_center() {
    open_windows_page("ms-actioncenter:").await;
}

/// Win+B focuses the notification area and Space opens its hidden-icons menu.
fn send_tray_overflow_keys() {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_LWIN, VK_SPACE,
    };
    let b_key = VIRTUAL_KEY(0x42); // 'B' key

    let inputs = [
        // Win+B
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VK_LWIN,
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: b_key,
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: b_key,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VK_LWIN,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ];
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }

    std::thread::sleep(std::time::Duration::from_millis(150));

    // Space to open the popup
    let space_inputs = [
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VK_SPACE,
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VK_SPACE,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ];
    unsafe {
        SendInput(&space_inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

#[tauri::command]
pub fn open_system_tray() {
    // With the dock disabled the native taskbar is already visible: only open
    // its hidden-icons menu, without showing or hiding the bar.
    if !dock_enabled() {
        tauri::async_runtime::spawn_blocking(send_tray_overflow_keys);
        return;
    }
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use std::sync::atomic::Ordering;
        use windows::core::PCSTR;
        use windows::Win32::UI::WindowsAndMessaging::{
            FindWindowA, GetWindowLongA, IsWindowVisible, SetLayeredWindowAttributes,
            SetWindowLongA, ShowWindow, GWL_EXSTYLE, LWA_ALPHA, SW_SHOW, WS_EX_LAYERED,
            WS_EX_TRANSPARENT,
        };

        if !dock_enabled() {
            return;
        }

        let tray_class = PCSTR(c"Shell_TrayWnd".as_ptr() as *const u8);
        let hwnd = FindWindowA(tray_class, windows::core::PCSTR::null()).unwrap_or_default();
        if hwnd.0.is_null() {
            return;
        }

        let currently_hidden = crate::state::NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
            && !IsWindowVisible(hwnd).as_bool();
        if currently_hidden {
            // 1. Make the taskbar completely invisible and click-through
            let exstyle = GetWindowLongA(hwnd, GWL_EXSTYLE);
            let _ = SetWindowLongA(
                hwnd,
                GWL_EXSTYLE,
                exstyle | WS_EX_LAYERED.0 as i32 | WS_EX_TRANSPARENT.0 as i32,
            );
            let _ = SetLayeredWindowAttributes(
                hwnd,
                windows::Win32::Foundation::COLORREF(0),
                0,
                LWA_ALPHA,
            );

            // 2. Show the taskbar window WITHOUT calling ABM_SETSTATE (prevents work-area
            //    recalculation which would displace the notch/dock appbars).
            use crate::utils::ORIGINAL_TRAY_RECT;
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER,
            };
            if let Ok(guard) = ORIGINAL_TRAY_RECT.lock() {
                if let Some(rect) = *guard {
                    let _ = SetWindowPos(
                        hwnd,
                        None,
                        rect.left,
                        rect.top,
                        0,
                        0,
                        SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                    );
                }
            }
            let _ = ShowWindow(hwnd, SW_SHOW);
            crate::state::NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);

            // Give Windows a moment to realize the taskbar is "there"
            std::thread::sleep(std::time::Duration::from_millis(50));

            // 3. Send the Win+B and Space macro to open the tray chevron
            send_tray_overflow_keys();

            // 4. Start monitoring for the tray popup to close
            std::thread::spawn(move || {
                let overflow_class =
                    PCSTR(c"TopLevelWindowForOverflowXamlIsland".as_ptr() as *const u8);
                let win10_overflow_class = PCSTR(c"NotifyIconOverflowWindow".as_ptr() as *const u8);

                // Wait for it to appear
                let mut found = false;
                for _ in 0..50 {
                    let h1 = FindWindowA(overflow_class, PCSTR::null()).unwrap_or_default();
                    let h2 = FindWindowA(win10_overflow_class, PCSTR::null()).unwrap_or_default();
                    if (!h1.0.is_null() && IsWindowVisible(h1).as_bool())
                        || (!h2.0.is_null() && IsWindowVisible(h2).as_bool())
                    {
                        found = true;
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }

                if found {
                    // Wait for it to disappear, but not forever: a popup stuck
                    // "visible" would leave the taskbar shown and transparent.
                    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(30);
                    while std::time::Instant::now() < deadline {
                        std::thread::sleep(std::time::Duration::from_millis(200));
                        let h1 = FindWindowA(overflow_class, PCSTR::null()).unwrap_or_default();
                        let h2 =
                            FindWindowA(win10_overflow_class, PCSTR::null()).unwrap_or_default();
                        let visible = (!h1.0.is_null() && IsWindowVisible(h1).as_bool())
                            || (!h2.0.is_null() && IsWindowVisible(h2).as_bool());
                        if !visible {
                            break;
                        }
                    }
                }

                // Once closed, hide the taskbar only if the dock is still enabled.
                if dock_enabled() {
                    let hidden = crate::utils::set_taskbar_visibility(false, false);
                    crate::state::NATIVE_TASKBAR_HIDDEN.store(hidden, Ordering::Relaxed);
                }

                // Revert transparency
                let tray_class = PCSTR(c"Shell_TrayWnd".as_ptr() as *const u8);
                let hwnd = FindWindowA(tray_class, PCSTR::null()).unwrap_or_default();
                if !hwnd.0.is_null() {
                    let exstyle = GetWindowLongA(hwnd, GWL_EXSTYLE);
                    let _ = SetLayeredWindowAttributes(
                        hwnd,
                        windows::Win32::Foundation::COLORREF(0),
                        255,
                        LWA_ALPHA,
                    );
                    let _ = SetWindowLongA(
                        hwnd,
                        GWL_EXSTYLE,
                        exstyle & !(WS_EX_LAYERED.0 as i32) & !(WS_EX_TRANSPARENT.0 as i32),
                    );
                }
            });
        } else {
            // If already toggled on manually, toggle off
            let hidden = crate::utils::set_taskbar_visibility(false, false);
            crate::state::NATIVE_TASKBAR_HIDDEN.store(hidden, Ordering::Relaxed);

            let exstyle = GetWindowLongA(hwnd, GWL_EXSTYLE);
            let _ = SetLayeredWindowAttributes(
                hwnd,
                windows::Win32::Foundation::COLORREF(0),
                255,
                LWA_ALPHA,
            );
            let _ = SetWindowLongA(
                hwnd,
                GWL_EXSTYLE,
                exstyle & !(WS_EX_LAYERED.0 as i32) & !(WS_EX_TRANSPARENT.0 as i32),
            );
        }
    });
}

#[tauri::command]
pub fn media_play_pause() {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaPlayPause);
    }
}

#[tauri::command]
pub fn media_next() {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaNext);
    }
}

#[tauri::command]
pub fn media_previous() {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaPrevious);
    }
}

#[tauri::command]
pub fn media_seek(position_ms: f64) {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaSeek(position_ms as i64));
    }
}

/// Shows and controls another of the players in `MediaInfo::players`.
#[tauri::command]
pub fn media_select(player: String) {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaSelect(player));
    }
}

/// Brings the player behind the media session Bloom displays to the front.
///
/// The target is the session the media worker selected and published in
/// `SELECTED_MEDIA_SOURCE`, never Windows' own current session, which can be a
/// different app. Only an existing window is activated; no process is started.
/// Returns whether a window was activated.
#[tauri::command]
pub async fn open_media_source_app() -> bool {
    let aumid = SELECTED_MEDIA_SOURCE.lock().ok().and_then(|id| id.clone());
    let Some(aumid) = aumid.filter(|id| !id.trim().is_empty()) else {
        return false;
    };
    tauri::async_runtime::spawn_blocking(move || {
        // Reading a window's AppUserModelID goes through the shell property
        // store, which needs COM on this pooled thread. The guard balances only
        // the initialization it made itself.
        let _com = crate::utils::ComGuard::new();
        unsafe { activate_source_window(&aumid) }
    })
    .await
    .unwrap_or(false)
}

/// Icon of the app playing the selected media, shown in place of album art when
/// the session has none. The session's AppUserModelID resolves packaged apps
/// and PWAs through the shell and bare executable names through App Paths; a
/// player the shell can't resolve falls back to the executable of its visible
/// window. Returns a base64 data URL, or `None` when no icon is found.
#[tauri::command]
pub async fn get_media_source_icon(
    app: AppHandle,
    aumid: String,
) -> Result<Option<String>, String> {
    let id = aumid.trim().to_string();
    if id.is_empty() {
        return Ok(None);
    }
    if let Some(icon) = get_app_icon(app.clone(), id.clone(), None, None, Some(true)).await? {
        return Ok(Some(icon));
    }
    let lookup = id.clone();
    let window = tauri::async_runtime::spawn_blocking(move || unsafe {
        let _com = crate::utils::ComGuard::new();
        let hwnd = find_visible_source_window(&lookup)?;
        let mut pid = 0u32;
        windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }
        let exe = process_image_path(pid)?;
        Some((exe, hwnd.0 as isize))
    })
    .await
    .unwrap_or(None);
    let Some((exe, hwnd)) = window else {
        return Ok(None);
    };
    get_app_icon(app, exe, None, Some(hwnd), Some(true)).await
}

/// Brings the player with this AppUserModelID to the front: its visible
/// window, or, for a player hidden in the notification area, its own tray
/// icon so the app restores itself. Nothing is ever launched. The order is in
/// [`crate::media_session::activate_source`].
unsafe fn activate_source_window(aumid: &str) -> bool {
    struct Desktop<'a> {
        aumid: &'a str,
    }
    impl crate::media_session::SourceActivator for Desktop<'_> {
        type Window = HWND;
        fn visible_window(&mut self) -> Option<HWND> {
            unsafe { find_visible_source_window(self.aumid) }
        }
        fn activate(&mut self, window: HWND) -> bool {
            unsafe { activate_window(window) }
        }
        fn tray_icon(&mut self) -> Option<String> {
            unsafe { source_tray_icon(self.aumid) }
        }
        fn invoke_tray_icon(&mut self, key: &str) -> bool {
            crate::tray::interact(key, false).is_ok()
        }
        fn wait(&mut self) {
            std::thread::sleep(crate::media_session::TRAY_RESTORE_POLL_INTERVAL);
        }
    }
    crate::media_session::activate_source(
        &mut Desktop { aumid },
        crate::media_session::TRAY_RESTORE_POLLS,
    )
}

/// A visible, titled, unowned top-level window of the app with this
/// AppUserModelID. A window whose own or process AUMID matches (packaged and
/// Store apps, including those hosted by ApplicationFrameHost) wins over a
/// window of a process whose executable matches (unpackaged apps like
/// `Spotify.exe`). Hidden windows are never returned.
unsafe fn find_visible_source_window(aumid: &str) -> Option<HWND> {
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindow, GetWindowTextLengthW, GetWindowThreadProcessId, IsWindowVisible, GW_OWNER,
    };

    struct Search {
        aumid: String,
        by_aumid: Option<HWND>,
        by_exe: Option<HWND>,
    }

    unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
        let search = &mut *(lparam.0 as *mut Search);
        let owned = GetWindow(hwnd, GW_OWNER)
            .map(|owner| !owner.is_invalid())
            .unwrap_or(false);
        if !IsWindowVisible(hwnd).as_bool() || owned || GetWindowTextLengthW(hwnd) == 0 {
            return windows::core::BOOL(1);
        }
        let matches = |id: &str| crate::media_session::aumid_matches(id, &search.aumid);
        if get_window_app_user_model_id(hwnd).is_some_and(|id| matches(&id)) {
            search.by_aumid = Some(hwnd);
            return windows::core::BOOL(0);
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return windows::core::BOOL(1);
        }
        if let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let process_id = process_app_user_model_id(process);
            let _ = windows::Win32::Foundation::CloseHandle(process);
            if process_id.is_some_and(|id| matches(&id)) {
                search.by_aumid = Some(hwnd);
                return windows::core::BOOL(0);
            }
        }
        if search.by_exe.is_none() {
            if let Some(exe) = process_image_path(pid) {
                if crate::media_session::source_matches_executable(&search.aumid, &exe, None) {
                    search.by_exe = Some(hwnd);
                }
            }
        }
        windows::core::BOOL(1)
    }

    let mut search = Search {
        aumid: aumid.to_string(),
        by_aumid: None,
        by_exe: None,
    };
    let callback: unsafe extern "system" fn(HWND, LPARAM) -> windows::core::BOOL = visit;
    let _ = EnumWindows(Some(callback), LPARAM(&mut search as *mut Search as isize));

    search.by_aumid.or(search.by_exe)
}

/// Restores a minimised window and brings it to the front. Returns whether the
/// window actually became the foreground window.
unsafe fn activate_window(hwnd: HWND) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, FlashWindow, GetForegroundWindow, IsIconic, SetForegroundWindow,
        ShowWindow, SW_RESTORE,
    };
    if IsIconic(hwnd).as_bool() {
        bring_restore_position_on_screen(hwnd);
        let _ = ShowWindow(hwnd, SW_RESTORE);
    }
    if SetForegroundWindow(hwnd).as_bool() && GetForegroundWindow() == hwnd {
        return true;
    }
    // Windows may refuse foreground activation; uncover the window, retry once,
    // then request attention instead of silently claiming focus.
    let _ = BringWindowToTop(hwnd);
    if GetForegroundWindow() == hwnd
        || (SetForegroundWindow(hwnd).as_bool() && GetForegroundWindow() == hwnd)
    {
        return true;
    }
    let _ = FlashWindow(hwnd, true);
    false
}

/// The single live notification icon of the app with this AppUserModelID, via
/// the dock's tray discovery (Windows 11; none elsewhere). A packaged app's
/// icon is matched by its owning process's AUMID, an unpackaged one's by its
/// executable. Ambiguous matches give none.
unsafe fn source_tray_icon(aumid: &str) -> Option<String> {
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

    let owner_aumid = |handles: &[isize]| -> Option<String> {
        handles.iter().find_map(|&handle| {
            let mut pid = 0u32;
            GetWindowThreadProcessId(HWND(handle as *mut _), Some(&mut pid));
            if pid == 0 {
                return None;
            }
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let id = process_app_user_model_id(process);
            let _ = windows::Win32::Foundation::CloseHandle(process);
            id
        })
    };
    let apps = crate::tray::enumerate();
    let matching = apps.iter().filter(|app| {
        crate::media_session::source_matches_executable(
            aumid,
            &app.path,
            owner_aumid(&app.window_handles).as_deref(),
        )
    });
    crate::media_session::choose_tray_icon(matching.map(|app| app.tray_ids.as_slice()))
}

#[tauri::command]
pub fn set_volume(volume: f32) {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::SetVolume(volume));
    }
}

#[tauri::command]
pub fn set_volume_muted(muted: bool) {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::SetMuted(muted));
    }
}

/// Full path of a running process. A process this user can't open (one
/// running elevated or as a service, such as NVIDIA's tray host, #476) is
/// looked up in the system's process list instead. `None` when neither works.
pub(crate) unsafe fn process_image_path(pid: u32) -> Option<String> {
    opened_process_image_path(pid).or_else(|| listed_process_image_path(pid))
}

unsafe fn opened_process_image_path(pid: u32) -> Option<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let mut buf = [0u16; 1024];
    let mut size = buf.len() as u32;
    let res = QueryFullProcessImageNameW(
        handle,
        PROCESS_NAME_WIN32,
        windows::core::PWSTR(buf.as_mut_ptr()),
        &mut size,
    );
    let _ = CloseHandle(handle);
    res.ok()?;
    Some(String::from_utf16_lossy(&buf[..size as usize]))
}

/// A process's image path from the system's process list
/// (`SystemProcessIdInformation`), which needs no handle to the process. The
/// kernel names the file by its device (`\Device\HarddiskVolume3\...`);
/// that is mapped back to a drive letter.
unsafe fn listed_process_image_path(pid: u32) -> Option<String> {
    use windows::Win32::Foundation::STATUS_INFO_LENGTH_MISMATCH;
    if pid == 0 {
        return None;
    }
    let nt_path = match listed_device_path(pid, &mut [0; 512]) {
        // The longest path a UNICODE_STRING can hold.
        Err(STATUS_INFO_LENGTH_MISMATCH) => {
            listed_device_path(pid, &mut vec![0; (u16::MAX / 2) as usize])
        }
        path => path,
    }
    .ok()
    .filter(|path| !path.is_empty())?;
    // Tray polls look up every window, so the drive map is reused briefly.
    type DriveMap = Vec<(String, String)>;
    static DEVICES: std::sync::Mutex<Option<(std::time::Instant, DriveMap)>> =
        std::sync::Mutex::new(None);
    let mut cached = DEVICES.lock().ok()?;
    if cached
        .as_ref()
        .is_none_or(|(at, _)| at.elapsed() > std::time::Duration::from_secs(10))
    {
        *cached = Some((std::time::Instant::now(), dos_devices()));
    }
    dos_path_from_device_path(&nt_path, &cached.as_ref()?.1)
}

/// `STATUS_INFO_LENGTH_MISMATCH` when the path doesn't fit in `buffer`.
unsafe fn listed_device_path(
    pid: u32,
    buffer: &mut [u16],
) -> Result<String, windows::Win32::Foundation::NTSTATUS> {
    use windows::Wdk::System::SystemInformation::{
        NtQuerySystemInformation, SYSTEM_INFORMATION_CLASS,
    };

    #[repr(C)]
    struct UnicodeString {
        length: u16,
        maximum_length: u16,
        buffer: *mut u16,
    }
    #[repr(C)]
    struct SystemProcessIdInformation {
        process_id: usize,
        image_name: UnicodeString,
    }
    const SYSTEM_PROCESS_ID_INFORMATION: SYSTEM_INFORMATION_CLASS = SYSTEM_INFORMATION_CLASS(88);

    let mut info = SystemProcessIdInformation {
        process_id: pid as usize,
        image_name: UnicodeString {
            length: 0,
            maximum_length: (buffer.len() * 2) as u16,
            buffer: buffer.as_mut_ptr(),
        },
    };
    let status = NtQuerySystemInformation(
        SYSTEM_PROCESS_ID_INFORMATION,
        &mut info as *mut SystemProcessIdInformation as *mut std::ffi::c_void,
        std::mem::size_of::<SystemProcessIdInformation>() as u32,
        std::ptr::null_mut(),
    );
    if status.is_err() {
        return Err(status);
    }
    Ok(String::from_utf16_lossy(
        &buffer[..info.image_name.length as usize / 2],
    ))
}

/// Each drive letter with the device it maps to (`C:` → `\Device\HarddiskVolume3`).
unsafe fn dos_devices() -> Vec<(String, String)> {
    use windows::Win32::Storage::FileSystem::QueryDosDeviceW;
    let mut devices = Vec::new();
    let mut target = vec![0u16; 1024];
    for letter in b'A'..=b'Z' {
        let drive = format!("{}:", letter as char);
        let wide: Vec<u16> = drive.encode_utf16().chain(std::iter::once(0)).collect();
        let len = QueryDosDeviceW(windows::core::PCWSTR(wide.as_ptr()), Some(&mut target));
        if len == 0 {
            continue;
        }
        // The first of the NUL-separated targets is the current one.
        let first = target[..len as usize]
            .split(|&c| c == 0)
            .next()
            .unwrap_or_default();
        if !first.is_empty() {
            devices.push((drive, String::from_utf16_lossy(first)));
        }
    }
    devices
}

/// A kernel device path as a Win32 path, given the drive letters' devices.
/// Network paths (`\Device\Mup\server\share`) become UNC paths.
fn dos_path_from_device_path(nt_path: &str, devices: &[(String, String)]) -> Option<String> {
    let starts_with = |path: &str, prefix: &str| {
        path.as_bytes().get(prefix.len()) == Some(&b'\\')
            && path
                .get(..prefix.len())
                .is_some_and(|start| start.eq_ignore_ascii_case(prefix))
    };
    for (drive, device) in devices {
        if starts_with(nt_path, device) {
            return Some(format!("{drive}{}", &nt_path[device.len()..]));
        }
    }
    if starts_with(nt_path, "\\Device\\Mup") {
        return Some(format!("\\{}", &nt_path["\\Device\\Mup".len()..]));
    }
    None
}

/// The name an app goes by in the Start menu, from the installed-apps scan:
/// a packaged app by its AppUserModelID or package family, a desktop app by
/// its executable. Programs often leave their own description unset or set it
/// to an internal name ("WhatsApp.Root", "localsend_app"), so this is the
/// preferred label for running and tray apps. `None` when the scan has no
/// single answer, e.g. a browser executable shared by several web apps.
pub(crate) fn installed_app_name(path_or_aumid: &str) -> Option<String> {
    let apps = INSTALLED_APPS_CACHE.get()?.lock().ok()?;
    let unique = |names: Vec<&str>| -> Option<String> {
        let (first, rest) = names.split_first()?;
        rest.iter()
            .all(|n| n.eq_ignore_ascii_case(first))
            .then(|| first.to_string())
    };

    if path_or_aumid.contains('!') && !path_or_aumid.contains('\\') {
        return apps
            .iter()
            .find(|app| app.path.eq_ignore_ascii_case(path_or_aumid))
            .map(|app| app.name.clone());
    }
    if let Some(family) = package_family_from_windows_apps_path(path_or_aumid) {
        let prefix = format!("{}!", family.to_lowercase());
        if let Some(name) = unique(
            apps.iter()
                .filter(|app| app.path.to_lowercase().starts_with(&prefix))
                .map(|app| app.name.as_str())
                .collect(),
        ) {
            return Some(name);
        }
    }
    let exe = std::path::Path::new(path_or_aumid).file_name()?.to_str()?;
    // Two programs can have a file of the same name ("Launcher.exe"): with both
    // files at hand, what they say of themselves tells them apart.
    let same_program = |path: &str| {
        !path_or_aumid.contains('\\')
            || !path.to_lowercase().ends_with(".exe")
            || path.eq_ignore_ascii_case(path_or_aumid)
            || !std::path::Path::new(path).exists()
            || unsafe { friendly_process_name(path) == friendly_process_name(path_or_aumid) }
    };
    unique(
        apps.iter()
            .filter(|app| {
                app.executable
                    .as_deref()
                    .is_some_and(|e| e.eq_ignore_ascii_case(exe))
                    && same_program(&app.path)
            })
            .map(|app| app.name.as_str())
            .collect(),
    )
}

/// Label for a running or tray app: its Start menu name when known, else the
/// executable's own description, else its file name.
pub(crate) fn app_display_name(exe_path: &str, aumid: Option<&str>) -> String {
    aumid
        .filter(|id| id.contains('!'))
        .and_then(installed_app_name)
        .or_else(|| installed_app_name(exe_path))
        .unwrap_or_else(|| unsafe { friendly_process_name(exe_path) })
}

/// Friendly name for an executable: the shell's `FileDescription` from version
/// info ("Google Chrome"), falling back to the prettified file stem. Results are
/// cached by path because the mixer polls while it is open.
pub(crate) unsafe fn friendly_process_name(path: &str) -> String {
    let cache = PROCESS_NAME_CACHE
        .get_or_init(|| std::sync::Mutex::new(crate::state::RecentTexts::new(512, HashMap::new())));
    if let Some(name) = cache.lock().ok().and_then(|mut names| names.get(path)) {
        return name;
    }
    let name = friendly_process_name_uncached(path);
    if let Ok(mut guard) = cache.lock() {
        guard.insert(path.to_string(), name.clone());
    }
    name
}

unsafe fn friendly_process_name_uncached(path: &str) -> String {
    use windows::Win32::Storage::FileSystem::{
        GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
    };

    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    let filename = windows::core::PCWSTR(wide.as_ptr());

    'description: {
        let size = GetFileVersionInfoSizeW(filename, None);
        if size == 0 {
            break 'description;
        }
        let mut data = vec![0u8; size as usize];
        if GetFileVersionInfoW(filename, None, size, data.as_mut_ptr() as *mut _).is_err() {
            break 'description;
        }

        // FileDescription lives under a language/codepage pair taken from the
        // translation table; the first entry is what Explorer shows.
        let mut trans_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut trans_len = 0u32;
        if !VerQueryValueW(
            data.as_ptr() as *const _,
            windows::core::w!("\\VarFileInfo\\Translation"),
            &mut trans_ptr,
            &mut trans_len,
        )
        .as_bool()
            || trans_len < 4
            || trans_ptr.is_null()
        {
            break 'description;
        }
        // Translation entries are (LANGID, codepage) u16 pairs. Require a full
        // four-byte pair, then read it byte-wise so the pointer can't be
        // dereferenced short or with an alignment assumption.
        let translation = std::slice::from_raw_parts(trans_ptr as *const u8, 4);
        let lang = u16::from_le_bytes([translation[0], translation[1]]);
        let codepage = u16::from_le_bytes([translation[2], translation[3]]);

        let query = format!("\\StringFileInfo\\{lang:04x}{codepage:04x}\\FileDescription");
        let query_wide: Vec<u16> = query.encode_utf16().chain(std::iter::once(0)).collect();
        let mut value_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut value_len = 0u32;
        if !VerQueryValueW(
            data.as_ptr() as *const _,
            windows::core::PCWSTR(query_wide.as_ptr()),
            &mut value_ptr,
            &mut value_len,
        )
        .as_bool()
            || value_len == 0
            || value_ptr.is_null()
        {
            break 'description;
        }

        let chars = std::slice::from_raw_parts(value_ptr as *const u16, value_len as usize);
        let description = String::from_utf16_lossy(chars)
            .trim_end_matches('\0')
            .trim()
            .to_string();
        if !description.is_empty() {
            return description;
        }
    }

    std::path::Path::new(path)
        .file_stem()
        .and_then(|s| s.to_str())
        .map(|stem| {
            let mut chars = stem.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => stem.to_string(),
            }
        })
        .unwrap_or_else(|| "Unknown app".to_string())
}

/// Calls `f` for every live audio session on every active render endpoint.
/// Initializes COM on the calling thread and balances it before returning.
pub(crate) unsafe fn for_each_audio_session<
    F: FnMut(&windows::Win32::Media::Audio::IAudioSessionControl2),
>(
    mut f: F,
) -> Result<(), String> {
    use windows::Win32::Media::Audio::{
        eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};

    let _com = crate::com::ComGuard::mta();
    (|| -> Result<(), String> {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(
            &windows::Win32::Media::Audio::MMDeviceEnumerator,
            None,
            CLSCTX_ALL,
        )
        .map_err(|e| e.to_string())?;
        // Windows' volume mixer lists sessions per output device, and per-app
        // output routing (Windows 11) can put an app on a non-default device,
        // so scan every active render endpoint instead of only the default one.
        let devices = enumerator
            .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
            .map_err(|e| e.to_string())?;
        let device_count = devices.GetCount().map_err(|e| e.to_string())?;
        for i in 0..device_count {
            let Ok(device) = devices.Item(i) else {
                continue;
            };
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else {
                continue;
            };
            let Ok(sessions) = manager.GetSessionEnumerator() else {
                continue;
            };
            let Ok(count) = sessions.GetCount() else {
                continue;
            };
            for j in 0..count {
                let Ok(control) = sessions.GetSession(j) else {
                    continue;
                };
                let Ok(control) = control.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                f(&control);
            }
        }
        Ok(())
    })()
}

/// Active windows with an audio session on the default output device,
/// de-duplicated by process and sorted with currently-playing apps first.
#[tauri::command]
pub async fn get_audio_sessions() -> Result<Vec<AudioSessionInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| unsafe {
        use std::collections::HashSet;
        use windows::Win32::Media::Audio::{
            AudioSessionStateActive, AudioSessionStateExpired, ISimpleAudioVolume,
        };

        let own_pid = std::process::id();
        let mut seen: HashSet<u32> = HashSet::new();
        let mut found: Vec<(AudioSessionInfo, bool)> = Vec::new();

        for_each_audio_session(|control| {
            // Only S_OK marks the system-sounds session; S_FALSE is an ordinary app.
            if control.IsSystemSoundsSession() == windows::Win32::Foundation::S_OK {
                return;
            }
            let Ok(pid) = control.GetProcessId() else {
                return;
            };
            if pid == 0 || pid == own_pid || !seen.insert(pid) {
                return;
            }
            let state = control.GetState().unwrap_or_default();
            if state == AudioSessionStateExpired {
                seen.remove(&pid);
                return;
            }
            let Ok(volume_ctl) = control.cast::<ISimpleAudioVolume>() else {
                return;
            };
            let process_path = process_image_path(pid);
            let name = match process_path.as_deref() {
                Some(path) => friendly_process_name(path),
                None => format!("Process {pid}"),
            };
            found.push((
                AudioSessionInfo {
                    pid,
                    name,
                    process_path,
                    volume: volume_ctl.GetMasterVolume().unwrap_or(1.0),
                    is_muted: volume_ctl.GetMute().map(|m| m.as_bool()).unwrap_or(false),
                },
                state == AudioSessionStateActive,
            ));
        })?;

        found.sort_by(|a, b| {
            b.1.cmp(&a.1)
                .then_with(|| a.0.name.to_lowercase().cmp(&b.0.name.to_lowercase()))
        });
        Ok(found.into_iter().map(|(info, _)| info).collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_app_volume(pid: u32, volume: f32) -> Result<(), String> {
    let volume = volume.clamp(0.0, 1.0);
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::Media::Audio::ISimpleAudioVolume;

        for_each_audio_session(|control| {
            if control.GetProcessId().ok() != Some(pid) {
                return;
            }
            if let Ok(volume_ctl) = control.cast::<ISimpleAudioVolume>() {
                let _ = volume_ctl.SetMasterVolume(volume, std::ptr::null());
                if volume > 0.0 {
                    let _ = volume_ctl.SetMute(false, std::ptr::null());
                }
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_app_mute(pid: u32, muted: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::Media::Audio::ISimpleAudioVolume;

        for_each_audio_session(|control| {
            if control.GetProcessId().ok() != Some(pid) {
                return;
            }
            if let Ok(volume_ctl) = control.cast::<ISimpleAudioVolume>() {
                let _ = volume_ctl.SetMute(muted, std::ptr::null());
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Reports the on-screen bounds of the expanded mixer panel (overlay CSS px)
/// so the mouse hook keeps forwarding cursor events while it is open.
#[tauri::command]
pub fn set_volume_mixer_rect(
    window: Window,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    scale: Option<f64>,
) {
    let label = window.label().to_string();
    store_webview_scale(&label, scale);
    update_window_state(&label, |state| {
        state.volume_mixer_rect = Some((x, y, width, height));
    });
}

#[tauri::command]
pub fn clear_volume_mixer_rect(window: Window) {
    let label = window.label().to_string();
    update_window_state(&label, |state| {
        state.volume_mixer_rect = None;
    });
}

/// Bloom closes: unregisters every notch and dock AppBar so Windows gives the
/// work areas back, and undoes what Bloom did to other programs' windows.
pub fn release_appbars(handle: &AppHandle) {
    crate::window_snap::restore_windows();
    for role in [
        crate::monitors::WindowRole::Notch,
        crate::monitors::WindowRole::Dock,
    ] {
        for label in crate::monitors::labels_for_role(role) {
            if let Some(w) = handle.get_webview_window(&label) {
                if let Ok(hwnd) = w.hwnd() {
                    unregister_appbar_native(hwnd);
                }
            }
        }
    }
    if let Ok(mut registrations) = crate::state::main_appbar_registrations().lock() {
        registrations.clear();
    }
    if let Ok(mut registrations) = crate::state::dock_appbar_registrations().lock() {
        registrations.clear();
    }
    // Catch any AppBar recorded on disk whose window is already gone.
    crate::utils::release_recorded_appbars_native();
}

/// Restore the native taskbar, unregister Bloom's appbars, and exit gracefully.
/// Shared by the tray menu, the in-app Quit button, and the window CloseRequested
/// handlers so that any shutdown path (including Task Manager's WM_CLOSE) behaves
/// identically.
pub fn restore_taskbar_and_exit(handle: &AppHandle) {
    crate::diagnostics::record("shutdown", "restoring taskbar and releasing AppBars");
    SHUTTING_DOWN.store(true, Ordering::Relaxed);
    release_appbars(handle);
    set_taskbar_visibility(true, true);
    NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
    crate::services::set_native_osd_suppressed(false);
    // Destroy all webview windows before exiting so Chromium's UnregisterClass for
    // Chrome_WidgetWin_0 finds no open windows (avoids the harmless Error=1412 log).
    for (_, w) in handle.webview_windows() {
        let _ = w.destroy();
    }
    handle.exit(0);
}

#[tauri::command]
pub async fn quit_bloom(handle: AppHandle) {
    restore_taskbar_and_exit(&handle);
}

#[tauri::command]
pub async fn restart_bloom(handle: AppHandle) {
    crate::diagnostics::record("restart", "restoring taskbar and releasing AppBars");
    let _ = crate::utils::flush_settings_now();
    SHUTTING_DOWN.store(true, Ordering::Relaxed);
    release_appbars(&handle);
    if let Some(w) = handle.get_webview_window("settings") {
        let _ = w.destroy();
    }
    set_taskbar_visibility(true, true);
    NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
    crate::services::set_native_osd_suppressed(false);
    close_single_instance_handles();
    handle.restart();
}

/// Whether a page may close this window: another program's, or Bloom's settings,
/// which are in the dock like any program.
fn check_closable(app: &AppHandle, window: HWND) -> Result<(), String> {
    if is_settings_hwnd(app, window) {
        return Ok(());
    }
    check_foreign_window(window)
}

pub(crate) fn check_foreign_window(window: HWND) -> Result<(), String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetAncestor, GetWindowThreadProcessId, IsWindow, GA_ROOT,
    };
    unsafe {
        if !IsWindow(Some(window)).as_bool() {
            return Err(crate::errors::coded(crate::errors::NOT_FOUND, "window"));
        }
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        if pid == std::process::id() || GetAncestor(window, GA_ROOT) != window {
            return Err(crate::errors::coded(crate::errors::ACCESS_DENIED, "window"));
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn close_window(app: AppHandle, hwnd: isize) -> Result<(), String> {
    check_closable(&app, HWND(hwnd as *mut _))?;
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
        let window = HWND(hwnd as *mut _);
        PostMessageW(
            Some(window),
            WM_CLOSE,
            windows::Win32::Foundation::WPARAM(0),
            windows::Win32::Foundation::LPARAM(0),
        )
        .map_err(|error| crate::errors::on_window(error, window))
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Closes one window the way its own close button does. A bare WM_CLOSE, which
/// some programs take as closing all of theirs, is for windows without a button.
#[tauri::command]
pub async fn close_single_window(app: AppHandle, hwnd: u64) -> Result<(), String> {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, PostMessageW, GWL_STYLE, SC_CLOSE, WM_CLOSE, WM_SYSCOMMAND, WS_SYSMENU,
    };
    let window = HWND(hwnd as *mut _);
    check_closable(&app, window)?;
    let has_button = unsafe { GetWindowLongW(window, GWL_STYLE) } as u32 & WS_SYSMENU.0 != 0;
    let (message, command) = if has_button {
        (WM_SYSCOMMAND, SC_CLOSE as usize)
    } else {
        (WM_CLOSE, 0)
    };
    unsafe { PostMessageW(Some(window), message, WPARAM(command), LPARAM(0)) }
        .map_err(|error| crate::errors::on_window(error, window))
}

#[tauri::command]
pub async fn hide_notch_for_capture(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || crate::services::hide_notch_for_capture(&app))
        .await
        .map_err(|error| error.to_string())?
}

pub(crate) fn is_monitor_setting_key(key: &str) -> bool {
    matches!(
        key,
        crate::monitors::NOTCH_MONITORS_KEY
            | crate::monitors::NOTCH_MONITOR_IDS_KEY
            | crate::monitors::DOCK_MONITORS_KEY
            | crate::monitors::DOCK_MONITOR_IDS_KEY
            | crate::monitors::NOTCH_MONITOR_MODES_KEY
            | crate::monitors::DOCK_MONITOR_MODES_KEY
            | "bloom-scale"
            | "bloom-notch-mode"
            | "bloom-dock-mode"
            | "bloom-dock-enabled"
            | "bloom-focus-mode"
            | "bloom-dock-scale"
            | "bloom-dock-shape"
            | "bloom-dock-side"
            | "bloom-notch-position"
            | "bloom-notch-offset-x"
            | "bloom-notch-shape"
            | "bloom-notch-reserve-space"
    )
}

pub(crate) fn re_register_appbars(app: &AppHandle, _settings: &HashMap<String, serde_json::Value>) {
    // Repositions/resizes every monitor-bound window with the new scale and
    // reconciles all notch/dock AppBars for their display and mode.
    crate::monitors::request_reconcile(app);
}

/// Async command workers must emit in commit order: a later save must not
/// broadcast before an earlier one and leave windows on an older value.
pub(crate) static SAVE_COMMAND_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[tauri::command(async)]
pub fn save_setting(app: AppHandle, key: String, value: serde_json::Value) -> Result<(), String> {
    save_entries(&app, vec![(key, value)])
}

/// Several settings at once: every window hears of the first with the rest
/// already in place, and the file is written once.
#[tauri::command(async)]
pub fn save_settings_batch(app: AppHandle, entries: HashMap<String, String>) -> Result<(), String> {
    let entries = entries
        .into_iter()
        .map(|(key, value)| (key, value.into()))
        .collect();
    save_entries(&app, entries)
}

fn save_entries(
    app: &AppHandle,
    mut entries: Vec<(String, serde_json::Value)>,
) -> Result<(), String> {
    if let Some(index) = entries.iter().position(|(key, _)| key == "bloom-profiles") {
        if crate::profiles::save_without_active(app, &entries[index].1)? {
            entries.remove(index);
        }
    }
    let _save_guard = SAVE_COMMAND_LOCK.lock().map_err(|e| e.to_string())?;
    let settings = crate::utils::queue_settings(entries.clone());

    // Broadcast so all windows sync — emit the key as-is (bloom-prefixed)
    for (key, value) in &entries {
        let _ = app.emit(
            "settings-changed",
            serde_json::json!({ "key": key, "value": value }),
        );
    }

    if entries.iter().any(|(key, _)| is_monitor_setting_key(key)) {
        re_register_appbars(app, &settings);
    }
    if entries
        .iter()
        .any(|(key, _)| key == crate::monitors::DOCK_PER_MONITOR_APPS_KEY)
    {
        crate::monitors::emit_to_role(
            app,
            crate::monitors::WindowRole::Dock,
            "dock-apps-changed",
            (),
        );
    }
    if crate::utils::settings_write_failed() {
        return crate::utils::flush_settings_now();
    }
    Ok(())
}

#[tauri::command]
pub fn load_settings(app: AppHandle) -> Result<HashMap<String, serde_json::Value>, String> {
    let settings = crate::utils::settings_snapshot();
    if !settings.is_empty() {
        return Ok(settings);
    }
    // Nothing saved yet, or the file could not be read at startup.
    let path = match crate::utils::config_dir(&app) {
        Ok(p) => p.join("settings.json"),
        Err(_) => return Ok(HashMap::new()),
    };
    crate::utils::read_settings_file(&path)
}

/// Whether settings.json exists and parses, which load_settings can't tell
/// apart from a missing file since both load as an empty map.
#[tauri::command(async)]
pub fn settings_file_readable(app: AppHandle) -> bool {
    crate::utils::config_dir(&app).ok().is_some_and(|dir| {
        let path = dir.join("settings.json");
        std::fs::read_to_string(&path)
            .is_ok_and(|content| !crate::utils::settings_content_is_blank(&content))
            && crate::utils::read_settings_file(&path).is_ok()
    })
}

#[tauri::command]
pub async fn capture_window_thumbnail(
    hwnd: isize,
    max_width: u32,
    max_height: u32,
) -> Result<Option<(String, i64)>, String> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{IsIconic, IsWindow};

        let hwnd = HWND(hwnd as *mut _);
        if !IsWindow(Some(hwnd)).as_bool() {
            return None;
        }

        let hwnd_key = hwnd.0 as isize;
        let is_minimized = IsIconic(hwnd).as_bool();

        let mut focus_time = 0i64;
        if let Some(map) = crate::state::FOCUS_TIMESTAMPS.get() {
            if let Ok(guard) = map.lock() {
                focus_time = guard.get(&hwnd_key).copied().unwrap_or(0);
            }
        }

        if is_minimized {
            // Never restore a minimized window to capture it: that briefly
            // un-minimizes it on screen. Thumbnails are kept warm by the
            // minimize/focus window hooks, so minimized windows normally have
            // a cached image already; without one we simply show no preview.
            let cached_img = if let Some(cache) = crate::state::THUMBNAIL_CACHE.get() {
                cache
                    .lock()
                    .ok()
                    .and_then(|g| g.get(&hwnd_key).map(|(img, _)| img.clone()))
            } else {
                None
            };
            return cached_img.map(|img| (img, focus_time));
        }

        let result = crate::utils::capture_hwnd_to_base64(hwnd, max_width, max_height);

        if let Some(ref img) = result {
            crate::services::cache_thumbnail(hwnd_key, img.clone());
        }

        result.map(|img| (img, focus_time))
    })
    .await
    .map_err(|e| e.to_string())
}

// ── Radio helpers — Windows Runtime Windows.Devices.Radios ───────────────────
// Replaces PowerShell -ExecutionPolicy Bypass scripts for WiFi/Bluetooth state.

fn get_radio_state_sync(kind: windows::Devices::Radios::RadioKind) -> Result<bool, String> {
    use windows::Devices::Radios::{Radio, RadioState};
    let _com = crate::com::ComGuard::mta();
    let radios = Radio::GetRadiosAsync()
        .and_then(|op| op.join())
        .map_err(|e| e.to_string())?;
    for i in 0..radios.Size().unwrap_or(0) {
        if let Ok(radio) = radios.GetAt(i) {
            if radio.Kind().ok() == Some(kind) {
                return Ok(radio.State().ok() == Some(RadioState::On));
            }
        }
    }
    Ok(false)
}

fn set_radio_state_sync(
    kind: windows::Devices::Radios::RadioKind,
    enabled: bool,
) -> Result<(), String> {
    use windows::Devices::Radios::{Radio, RadioState};
    let _com = crate::com::ComGuard::mta();
    let radios = Radio::GetRadiosAsync()
        .and_then(|op| op.join())
        .map_err(|e| e.to_string())?;
    for i in 0..radios.Size().unwrap_or(0) {
        if let Ok(radio) = radios.GetAt(i) {
            if radio.Kind().ok() == Some(kind) {
                let target = if enabled {
                    RadioState::On
                } else {
                    RadioState::Off
                };
                let status = radio
                    .SetStateAsync(target)
                    .and_then(|op| op.join())
                    .map_err(|e| e.to_string())?;
                return radio_access_result(status);
            }
        }
    }
    Err("no-adapter".to_string())
}

fn radio_access_result(status: windows::Devices::Radios::RadioAccessStatus) -> Result<(), String> {
    use windows::Devices::Radios::RadioAccessStatus;
    match status {
        RadioAccessStatus::Allowed => Ok(()),
        RadioAccessStatus::DeniedByUser | RadioAccessStatus::DeniedBySystem => {
            Err("denied".to_string())
        }
        _ => Err("failed".to_string()),
    }
}

#[tauri::command]
pub fn get_volume() -> f32 {
    crate::state::CURRENT_VOLUME.load(std::sync::atomic::Ordering::Relaxed) as f32 / 100.0
}

/// Live volume and mute state of the default render endpoint, also refreshing
/// the cache `get_volume` reads. The system worker only emits `volume-change`
/// when the value differs from its last poll, and its first poll happens before
/// the overlay webview can register listeners, so HUDs must seed themselves
/// with this instead of the cached default.
#[tauri::command]
pub async fn get_volume_state() -> Result<VolumeChangeEvent, String> {
    tauri::async_runtime::spawn_blocking(|| unsafe {
        use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
        use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator};
        use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};

        let _com = crate::com::ComGuard::mta();
        (|| -> Result<VolumeChangeEvent, String> {
            let enumerator: IMMDeviceEnumerator = CoCreateInstance(
                &windows::Win32::Media::Audio::MMDeviceEnumerator,
                None,
                CLSCTX_ALL,
            )
            .map_err(|e| e.to_string())?;
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .map_err(|e| e.to_string())?;
            let endpoint: IAudioEndpointVolume = device
                .Activate(CLSCTX_ALL, None)
                .map_err(|e| e.to_string())?;
            let volume = endpoint
                .GetMasterVolumeLevelScalar()
                .map_err(|e| e.to_string())?;
            let is_muted = endpoint.GetMute().map(|m| m.as_bool()).unwrap_or(false);
            CURRENT_VOLUME.store((volume * 100.0) as u32, Ordering::Relaxed);
            Ok(VolumeChangeEvent { volume, is_muted })
        })()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_brightness() -> Result<u32, String> {
    // The windows ask as they open, and a monitor takes a while to answer.
    tauri::async_runtime::spawn_blocking(|| {
        crate::state::BRIGHTNESS_READ.wait();
        crate::state::CURRENT_BRIGHTNESS.load(Ordering::Relaxed)
    })
    .await
    .map_err(|e| e.to_string())
}

/// Wi-Fi radio and association state, so the notch quick settings tile can show
/// Off / On / the connected network. The radio state alone only says Wi-Fi is
/// on, so the WLAN API supplies the association.
#[tauri::command]
pub async fn get_wifi_status() -> Result<WifiStatus, String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<WifiStatus, String> {
        let enabled = get_radio_state_sync(windows::Devices::Radios::RadioKind::WiFi)?;
        let ssid = if enabled {
            crate::wifi::connected_ssid()
        } else {
            None
        };
        Ok(WifiStatus {
            enabled,
            connected: ssid.is_some(),
            ssid,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_wifi_state(enabled: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        set_radio_state_sync(windows::Devices::Radios::RadioKind::WiFi, enabled)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_bluetooth_state() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(|| {
        get_radio_state_sync(windows::Devices::Radios::RadioKind::Bluetooth)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_bluetooth_state(enabled: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        set_radio_state_sync(windows::Devices::Radios::RadioKind::Bluetooth, enabled)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn open_bluetooth_settings() {
    open_windows_page("ms-settings:bluetooth").await;
}

#[tauri::command]
pub async fn open_airplane_mode_settings() {
    open_windows_page("ms-settings:network-airplanemode").await;
}

#[tauri::command]
pub fn set_brightness(app: AppHandle, brightness: u32) {
    let val = brightness.min(100);
    crate::state::CURRENT_BRIGHTNESS.store(val, Ordering::Relaxed);
    crate::state::LAST_BRIGHTNESS_CHANGE.store(crate::utils::get_now_ms(), Ordering::Relaxed);
    crate::services::emit_brightness_change(&app, val);
    if let Some(tx) = crate::state::BRIGHTNESS_SENDER.get() {
        let _ = tx.send(val);
    }
}

#[tauri::command]
pub async fn get_battery_saver_state() -> Result<bool, String> {
    // Uses Windows Runtime PowerManager — no PowerShell required.
    tauri::async_runtime::spawn_blocking(|| {
        let _com = crate::com::ComGuard::mta();
        use windows::System::Power::{EnergySaverStatus, PowerManager};
        match PowerManager::EnergySaverStatus() {
            Ok(status) => Ok(status == EnergySaverStatus::On),
            Err(_) => Ok(false), // No battery / not supported on this device
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn open_battery_saver_settings() {
    open_windows_page("ms-settings:batterysaver").await;
}

// --- System metrics for status widgets ---

#[tauri::command]
pub fn get_cpu_usage() -> Result<u32, String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static LAST_IDLE: AtomicU64 = AtomicU64::new(0);
    static LAST_KERNEL: AtomicU64 = AtomicU64::new(0);
    static LAST_USER: AtomicU64 = AtomicU64::new(0);

    unsafe {
        let mut idle = windows::Win32::Foundation::FILETIME::default();
        let mut kernel = windows::Win32::Foundation::FILETIME::default();
        let mut user = windows::Win32::Foundation::FILETIME::default();
        windows::Win32::System::Threading::GetSystemTimes(
            Some(&mut idle),
            Some(&mut kernel),
            Some(&mut user),
        )
        .map_err(|e| format!("GetSystemTimes failed: {e}"))?;

        let idle_u64 = (idle.dwHighDateTime as u64) << 32 | idle.dwLowDateTime as u64;
        let kernel_u64 = (kernel.dwHighDateTime as u64) << 32 | kernel.dwLowDateTime as u64;
        let user_u64 = (user.dwHighDateTime as u64) << 32 | user.dwLowDateTime as u64;

        let prev_idle = LAST_IDLE.swap(idle_u64, Ordering::Relaxed);
        let prev_kernel = LAST_KERNEL.swap(kernel_u64, Ordering::Relaxed);
        let prev_user = LAST_USER.swap(user_u64, Ordering::Relaxed);

        let idle_delta = idle_u64.saturating_sub(prev_idle);
        let kernel_delta = kernel_u64.saturating_sub(prev_kernel);
        let user_delta = user_u64.saturating_sub(prev_user);
        let total = kernel_delta + user_delta;

        if total == 0 {
            return Ok(0);
        }
        let usage = ((total - idle_delta) * 100) / total;
        Ok(usage as u32)
    }
}

#[tauri::command]
pub fn get_ram_usage() -> Result<f32, String> {
    unsafe {
        let mut mem = windows::Win32::System::SystemInformation::MEMORYSTATUSEX::default();
        mem.dwLength =
            std::mem::size_of::<windows::Win32::System::SystemInformation::MEMORYSTATUSEX>() as u32;
        windows::Win32::System::SystemInformation::GlobalMemoryStatusEx(&mut mem)
            .map_err(|e| format!("GlobalMemoryStatusEx failed: {e}"))?;
        Ok(mem.dwMemoryLoad as f32)
    }
}

/// Root of the Windows drive (`SystemDrive` is "C:" without the backslash).
fn system_drive_root(system_drive: Option<String>) -> String {
    let drive = system_drive
        .map(|d| d.trim().trim_end_matches('\\').to_string())
        .filter(|d| !d.is_empty())
        .unwrap_or_else(|| "C:".to_string());
    format!("{drive}\\")
}

#[tauri::command]
pub fn get_disk_space() -> Result<u64, String> {
    let root: Vec<u16> = system_drive_root(std::env::var("SystemDrive").ok())
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let mut free_bytes = 0u64;
        let mut total_bytes = 0u64;
        let mut total_free = 0u64;
        windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
            windows::core::PCWSTR(root.as_ptr()),
            Some(&mut free_bytes),
            Some(&mut total_bytes),
            Some(&mut total_free),
        )
        .map_err(|e| format!("GetDiskFreeSpaceEx failed: {e}"))?;
        Ok(free_bytes / (1024 * 1024 * 1024))
    }
}

/// Whether a `GetIfTable2` row is a real, connected adapter. Filter layers
/// (WFP, QoS, ...) repeat the counters of the adapter beneath them, so summing
/// every row multiplies the speed. Bit 0 of the flags is HardwareInterface and
/// bit 1 FilterInterface.
fn counts_for_network_speed(flags: u8, oper_up: bool, if_type: u32) -> bool {
    let hardware = flags & 0b01 != 0;
    let filter = flags & 0b10 != 0;
    hardware
        && !filter
        && oper_up
        && if_type != windows::Win32::NetworkManagement::IpHelper::IF_TYPE_SOFTWARE_LOOPBACK
}

#[tauri::command]
pub fn get_network_speed() -> Result<(u64, u64), String> {
    static LAST_SAMPLE: std::sync::Mutex<Option<NetworkSample>> = std::sync::Mutex::new(None);
    let mut last = LAST_SAMPLE.lock().map_err(|e| e.to_string())?;
    network_speed(&mut last, std::time::Instant::now(), network_totals)
}

/// Bytes sent and received up to `at`, and the speeds told then.
struct NetworkSample {
    at: std::time::Instant,
    totals: (u64, u64),
    speed: (u64, u64),
}

/// Upload and download speed since the `last` sample. Several widgets ask on
/// their own: one that asks right after another gets the same answer, instead of
/// what went through in that instant.
fn network_speed(
    last: &mut Option<NetworkSample>,
    now: std::time::Instant,
    read_totals: impl FnOnce() -> Result<(u64, u64), String>,
) -> Result<(u64, u64), String> {
    let since = last.as_ref().map(|last| now.duration_since(last.at));
    if let (Some(last), Some(since)) = (last.as_ref(), since) {
        if since < std::time::Duration::from_millis(800) {
            return Ok(last.speed);
        }
    }
    let totals = read_totals()?;
    let speed = match (last.as_ref(), since) {
        (Some(last), Some(since)) => {
            let rate = |current: u64, previous: u64| {
                let bytes = u128::from(current.saturating_sub(previous));
                (bytes * 1000 / since.as_millis()).min(u128::from(u64::MAX)) as u64
            };
            (rate(totals.0, last.totals.0), rate(totals.1, last.totals.1))
        }
        _ => (0, 0),
    };
    *last = Some(NetworkSample {
        at: now,
        totals,
        speed,
    });
    Ok(speed)
}

#[cfg(test)]
mod network_sample_tests {
    use super::{network_speed, NetworkSample};
    use std::time::{Duration, Instant};

    #[test]
    fn asking_twice_in_a_row_gives_the_same_speed() {
        let start = Instant::now();
        let after = |ms| start + Duration::from_millis(ms);
        let mut last: Option<NetworkSample> = None;
        let mut ask = |ms, totals| network_speed(&mut last, after(ms), || Ok(totals)).unwrap();
        assert_eq!(ask(0, (1_000, 5_000)), (0, 0));
        assert_eq!(ask(2_000, (3_000, 15_000)), (1_000, 5_000));
        // 50 ms later there are no new bytes: that isn't a speed of zero.
        assert_eq!(ask(2_050, (3_000, 15_000)), (1_000, 5_000));
        // And it didn't shorten the time of the next one.
        assert_eq!(ask(3_000, (4_000, 15_000)), (1_000, 0));
    }
}

/// Bytes sent and received by the PC's adapters since they started.
fn network_totals() -> Result<(u64, u64), String> {
    let (mut total_in, mut total_out) = (0u64, 0u64);
    unsafe {
        // GetIfTable2 allocates the table and writes its address here.
        let mut out = std::mem::MaybeUninit::<
            *mut windows::Win32::NetworkManagement::IpHelper::MIB_IF_TABLE2,
        >::uninit();
        let ret = windows::Win32::NetworkManagement::IpHelper::GetIfTable2(out.as_mut_ptr());
        if !ret.is_ok() {
            return Err(format!("GetIfTable2 failed: {ret:?}"));
        }
        let Some(table) = std::ptr::NonNull::new(out.assume_init()) else {
            return Err("GetIfTable2 returned no table".to_string());
        };
        let table_ptr = table.as_ptr();
        // `Table` is declared with one element but holds `NumEntries` rows, so
        // read them through a pointer to the whole allocation, not the array.
        let rows = std::slice::from_raw_parts(
            std::ptr::addr_of!((*table_ptr).Table)
                .cast::<windows::Win32::NetworkManagement::IpHelper::MIB_IF_ROW2>(),
            table.as_ref().NumEntries as usize,
        );
        for row in rows {
            let flags = row.InterfaceAndOperStatusFlags._bitfield;
            let up = row.OperStatus == windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
            if !counts_for_network_speed(flags, up, row.Type) {
                continue;
            }
            total_in = total_in.saturating_add(row.InOctets);
            total_out = total_out.saturating_add(row.OutOctets);
        }
        windows::Win32::NetworkManagement::IpHelper::FreeMibTable(table_ptr as *const _);
    }

    Ok((total_out, total_in))
}

#[tauri::command]
pub fn get_windows_accent_color() -> Option<String> {
    unsafe {
        use windows::Win32::System::Registry::{
            RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY_CURRENT_USER, KEY_READ, REG_BINARY,
            REG_DWORD,
        };

        // 1. Try reading AccentPalette from Explorer\Accent for the true system accent color
        let subkey =
            windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Accent");
        let mut hkey = windows::Win32::System::Registry::HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey, Some(0), KEY_READ, &mut hkey).is_ok() {
            let mut value_type = REG_BINARY;
            let mut palette = [0u8; 32];
            let mut value_size = 32u32;
            let val_name = windows::core::w!("AccentPalette");
            if RegQueryValueExW(
                hkey,
                val_name,
                None,
                Some(&mut value_type),
                Some(palette.as_mut_ptr()),
                Some(&mut value_size),
            )
            .is_ok()
            {
                let _ = RegCloseKey(hkey);
                if value_size >= 15 {
                    // bytes 12, 13, 14 are R, G, B of the active accent color
                    let r = palette[12];
                    let g = palette[13];
                    let b = palette[14];
                    return Some(format!("#{:02x}{:02x}{:02x}", r, g, b));
                }
            } else {
                let _ = RegCloseKey(hkey);
            }
        }

        // 2. Fallback to DWM\AccentColor
        let subkey = windows::core::w!("Software\\Microsoft\\Windows\\DWM");
        let mut hkey = windows::Win32::System::Registry::HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey, Some(0), KEY_READ, &mut hkey).is_ok() {
            let mut value_type = REG_DWORD;
            let mut color_val = 0u32;
            let mut value_size = std::mem::size_of::<u32>() as u32;
            let val_name = windows::core::w!("AccentColor");
            if RegQueryValueExW(
                hkey,
                val_name,
                None,
                Some(&mut value_type),
                Some(&mut color_val as *mut u32 as *mut u8),
                Some(&mut value_size),
            )
            .is_ok()
            {
                let _ = RegCloseKey(hkey);
                // color_val is AABBGGRR (ABGR format)
                let r = (color_val & 0xff) as u8;
                let g = ((color_val >> 8) & 0xff) as u8;
                let b = ((color_val >> 16) & 0xff) as u8;
                return Some(format!("#{:02x}{:02x}{:02x}", r, g, b));
            }
            let _ = RegCloseKey(hkey);
        }
    }
    None
}

#[tauri::command]
pub fn get_system_accent_color() -> Result<String, String> {
    // Try reading registry first for exact Windows accent color
    if let Some(color) = get_windows_accent_color() {
        return Ok(color);
    }

    // Fallback to DwmGetColorizationColor
    unsafe {
        let mut color = 0u32;
        let mut opaque = windows::core::BOOL(0);
        if windows::Win32::Graphics::Dwm::DwmGetColorizationColor(&mut color, &mut opaque).is_ok() {
            let r = ((color >> 16) & 0xff) as u8;
            let g = ((color >> 8) & 0xff) as u8;
            let b = (color & 0xff) as u8;
            let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
            Ok(hex)
        } else {
            Err("Failed to query colorization color".into())
        }
    }
}

/// Export and import both pick their file in a native dialog opened from
/// Rust, so the path a webview can influence never reaches the filesystem
/// commands. A script injection in any Bloom window would otherwise turn
/// these into arbitrary file read/write as the user.
#[tauri::command]
pub async fn export_settings_to_file(
    app: AppHandle,
    window: Window,
    title: String,
) -> Result<Option<String>, String> {
    if window.label() != "settings" {
        return Err("Settings export is only available from the Settings window".into());
    }
    crate::utils::flush_settings_now()?;
    let source = crate::utils::config_dir(&app)
        .map_err(|e| e.to_string())?
        .join("settings.json");
    if !source.exists() {
        return Err("No settings file found".into());
    }
    // Validates it's valid JSON (a UTF-8 BOM is tolerated) before offering it for export.
    let mut exported = crate::utils::read_settings_file(&source)?;
    // Notes, reminders and past searches are the user's own content, not a
    // preference to share. Import keeps the notes and the reminders already on
    // the machine (see `is_reset_kept`).
    for key in [
        "bloom-notes-text",
        "bloom-reminders",
        "bloom-search-history",
    ] {
        exported.remove(key);
    }
    let content = serde_json::to_string_pretty(&exported).map_err(|e| e.to_string())?;

    let picked = tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_dialog::DialogExt;
        app.dialog()
            .file()
            .set_parent(&window)
            .set_title(title)
            .set_file_name("bloom-settings.json")
            .add_filter("JSON", &["json"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| e.to_string())?;

    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path = file_path.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn import_settings_from_file(
    app: AppHandle,
    window: Window,
    title: String,
) -> Result<Option<String>, String> {
    if window.label() != "settings" {
        return Err("Settings import is only available from the Settings window".into());
    }
    let picked = tauri::async_runtime::spawn_blocking({
        let app = app.clone();
        move || {
            use tauri_plugin_dialog::DialogExt;
            app.dialog()
                .file()
                .set_parent(&window)
                .set_title(title)
                .add_filter("JSON", &["json"])
                .blocking_pick_file()
        }
    })
    .await
    .map_err(|e| e.to_string())?;

    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path = file_path.into_path().map_err(|e| e.to_string())?;
    let file = std::fs::File::open(&path).map_err(|e| format!("Failed to open file: {}", e))?;
    let size = file
        .metadata()
        .map_err(|e| format!("Failed to inspect file: {}", e))?
        .len();
    if size > MAX_SETTINGS_IMPORT_BYTES {
        return Err("Settings file exceeds the 1 MiB import limit".into());
    }
    let content = read_settings_import(file)?;
    apply_imported_settings(&app, &content)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

const MAX_SETTINGS_IMPORT_BYTES: u64 = 1024 * 1024;

fn read_settings_import(reader: impl std::io::Read) -> Result<String, String> {
    use std::io::Read;

    // Bound the read as well as checking metadata, in case the file grows.
    let mut bytes = Vec::new();
    reader
        .take(MAX_SETTINGS_IMPORT_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Failed to read file: {}", e))?;
    if bytes.len() as u64 > MAX_SETTINGS_IMPORT_BYTES {
        return Err("Settings file exceeds the 1 MiB import limit".into());
    }
    String::from_utf8(bytes).map_err(|e| format!("Settings file is not valid UTF-8: {}", e))
}

fn apply_imported_settings(app: &AppHandle, settings: &str) -> Result<(), String> {
    let mut imported: HashMap<String, serde_json::Value> =
        serde_json::from_str(settings.trim_start_matches('\u{feff}'))
            .map_err(|e| format!("Invalid JSON: {}", e))?;
    // Under a profile the settings and the pins are its own: the imported ones
    // would be lost, and yours with them, on going back to "Normal".
    crate::profiles::release_to_normal(app)?;
    replace_settings(app, |previous| {
        merge_kept_keys(previous, &mut imported);
        keep_protected_keys(previous, &mut imported);
        imported
    })
}

fn keep_protected_keys(
    previous: &HashMap<String, serde_json::Value>,
    imported: &mut HashMap<String, serde_json::Value>,
) {
    // Profiles, dock groups and custom folders can launch arbitrary paths;
    // never take them from a foreign file. Keep the current ones. The two
    // clipboard keys are opt-in privacy switches: an import never turns them on.
    for key in [
        "bloom-profiles",
        "bloom-profiles-enabled",
        "bloom-profile-active",
        "bloom-dock-groups",
        "bloom-dock-extras-custom-folders",
        "bloom-notch-clipboard-enabled",
        "bloom-clipboard-persist",
    ] {
        imported.remove(key);
        if let Some(value) = previous.get(key) {
            imported.insert(key.to_string(), value.clone());
        }
    }
}

/// Puts the settings `next` makes from the current ones in their place, and tells
/// every window.
pub(crate) fn replace_settings(
    app: &AppHandle,
    next: impl FnOnce(&HashMap<String, serde_json::Value>) -> HashMap<String, serde_json::Value>,
) -> Result<(), String> {
    let path = crate::utils::config_dir(app)
        .map_err(|e| e.to_string())?
        .join("settings.json");
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    crate::utils::flush_settings_now()?;
    let _guard = SETTINGS_FILE_LOCK.lock().map_err(|e| e.to_string())?;
    let previous = crate::utils::read_settings_file(&path)?;
    let imported = next(&previous);
    crate::utils::write_settings_file(&path, &imported)?;
    crate::utils::replace_settings_cache(imported.clone());
    drop(_guard);

    // Broadcast changes for every imported key so all windows re-sync
    let mut reconcile_monitors = false;
    let mut per_monitor_changed = false;
    for (key, value) in &imported {
        if is_monitor_setting_key(key) {
            reconcile_monitors = true;
        }
        if key == crate::monitors::DOCK_PER_MONITOR_APPS_KEY {
            per_monitor_changed = true;
        }
        let _ = app.emit(
            "settings-changed",
            serde_json::json!({ "key": key, "value": value }),
        );
    }

    // Keys the imported file doesn't have must leave each window's localStorage
    // mirror too, or they come back from it on the next start. Same sentinels
    // as reset_settings are kept.
    for key in previous.keys().filter(|key| {
        key.starts_with("bloom-") && !is_reset_kept(key) && !imported.contains_key(*key)
    }) {
        let _ = app.emit(
            "settings-external-changed",
            serde_json::json!({ "key": key, "value": null }),
        );
    }

    if reconcile_monitors {
        re_register_appbars(app, &imported);
    }
    if per_monitor_changed {
        crate::monitors::emit_to_role(
            app,
            crate::monitors::WindowRole::Dock,
            "dock-apps-changed",
            (),
        );
    }

    Ok(())
}

/// Keys that survive "Reset settings": lifecycle sentinels and user content.
fn is_reset_kept(key: &str) -> bool {
    [
        "bloom-first-run",
        "bloom-app-version",
        "bloom-whats-new-seen",
        "bloom-notes-text",
        "bloom-reminders",
        "bloom-dock-groups",
        "bloom-dock-flowers",
    ]
    .contains(&key)
}

/// Copies the keys that survive a reset from `current` into `imported`,
/// unless the imported file already has them (the imported value wins).
fn merge_kept_keys(
    current: &HashMap<String, serde_json::Value>,
    imported: &mut HashMap<String, serde_json::Value>,
) {
    for (key, value) in current.iter().filter(|(key, _)| is_reset_kept(key)) {
        imported.entry(key.clone()).or_insert_with(|| value.clone());
    }
}

#[tauri::command(async)]
pub fn reset_settings(app: AppHandle) -> Result<(), String> {
    // The profiles go too. With one in effect, the pins and groups that stay
    // must be the user's own, which only "Normal" remembers.
    crate::profiles::release_to_normal(&app)?;
    let path = crate::utils::config_dir(&app)
        .map_err(|e| e.to_string())?
        .join("settings.json");
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    // Keep non-Bloom keys (the file is user-editable), the first-run/version
    // sentinels (lifecycle markers, not preferences — keeping them avoids
    // replaying the splash after a reset) and what the user wrote or arranged
    // by hand (see is_reset_kept). Everything else falls back to defaults in
    // both the backend and the frontends.
    crate::utils::flush_settings_now()?;
    let _guard = SETTINGS_FILE_LOCK.lock().map_err(|e| e.to_string())?;
    let mut settings = crate::utils::read_settings_file(&path)?;
    let removed: Vec<String> = settings
        .keys()
        .filter(|key| key.starts_with("bloom-") && !is_reset_kept(key))
        .cloned()
        .collect();
    for key in &removed {
        settings.remove(key);
    }

    crate::utils::write_settings_file(&path, &settings)?;
    crate::utils::replace_settings_cache(settings);
    drop(_guard);

    // Mirror the external-edit watcher so every open window drops the removed
    // keys from localStorage. The caller restarts Bloom right after, but this
    // keeps the reset correct even if a window lingers.
    for key in removed {
        let _ = app.emit(
            "settings-external-changed",
            serde_json::json!({ "key": key, "value": null }),
        );
    }
    Ok(())
}

/// Whether a batch of `FILE_NOTIFY_INFORMATION` records names settings.json.
/// Bloom keeps other files in the same folder, and each save goes through a
/// temporary one. An empty batch means Windows dropped the details, so
/// anything may have changed.
fn settings_file_changed(mut records: &[u8]) -> bool {
    loop {
        // NextEntryOffset, Action and FileNameLength (in bytes), then the name.
        let Some((header, rest)) = records.split_first_chunk::<12>() else {
            return true;
        };
        let field = |at: usize| u32::from_le_bytes([0, 1, 2, 3].map(|i| header[at + i])) as usize;
        let Some(name) = rest.get(..field(8)) else {
            return true;
        };
        let name = name.as_chunks::<2>().0.iter().copied();
        let name = String::from_utf16_lossy(&name.map(u16::from_le_bytes).collect::<Vec<_>>());
        if name.eq_ignore_ascii_case("settings.json") {
            return true;
        }
        match field(0) {
            0 => return false,
            next => records = records.get(next..).unwrap_or_default(),
        }
    }
}

pub fn setup_settings_watcher(app: AppHandle) {
    let config_dir = match crate::utils::config_dir(&app) {
        Ok(p) => p,
        Err(_) => return,
    };
    let settings_path = config_dir.join("settings.json");

    // Initialize SETTINGS_CACHE if not yet set (backup for race with init_settings_cache)
    let _ = crate::state::SETTINGS_CACHE.set(std::sync::Mutex::new(HashMap::new()));

    std::thread::spawn(move || {
        use windows::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows::Win32::Storage::FileSystem::{
            CreateFileW, ReadDirectoryChangesW, FILE_FLAG_BACKUP_SEMANTICS, FILE_LIST_DIRECTORY,
            FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE, OPEN_EXISTING,
        };

        unsafe {
            let dir_path: Vec<u16> = config_dir
                .to_string_lossy()
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();

            let dir_handle = match CreateFileW(
                windows::core::PCWSTR(dir_path.as_ptr()),
                FILE_LIST_DIRECTORY.0,
                windows::Win32::Storage::FileSystem::FILE_SHARE_READ
                    | windows::Win32::Storage::FileSystem::FILE_SHARE_WRITE
                    | windows::Win32::Storage::FileSystem::FILE_SHARE_DELETE,
                None,
                OPEN_EXISTING,
                FILE_FLAG_BACKUP_SEMANTICS,
                None,
            ) {
                Ok(h) if h != INVALID_HANDLE_VALUE => h,
                _ => return,
            };

            // ReadDirectoryChangesW requires DWORD-aligned storage.
            let mut notify_buffer = [0u32; 1024];
            let mut bytes_returned = 0u32;

            loop {
                let success = ReadDirectoryChangesW(
                    dir_handle,
                    notify_buffer.as_mut_ptr() as *mut _,
                    std::mem::size_of_val(&notify_buffer) as u32,
                    false,
                    FILE_NOTIFY_CHANGE_LAST_WRITE | FILE_NOTIFY_CHANGE_FILE_NAME,
                    Some(&mut bytes_returned),
                    None,
                    None,
                );

                if success.is_err() {
                    break;
                }
                let records = std::slice::from_raw_parts(
                    notify_buffer.as_ptr() as *const u8,
                    bytes_returned as usize,
                );
                if !settings_file_changed(records) {
                    continue;
                }

                // The directory was opened synchronously: ReadDirectoryChangesW
                // already waited. An OVERLAPPED event on this handle is ignored
                // and waiting on it would stall the watcher after its first change.
                std::thread::sleep(std::time::Duration::from_millis(200));

                // Keep the file read and cache comparison in the same
                // transaction as writes from the four webviews. Otherwise a
                // delayed watcher read can roll the cache back after a save.
                let changes = {
                    let Ok(_file_guard) = SETTINGS_FILE_LOCK.lock() else {
                        continue;
                    };
                    crate::utils::read_settings_changed_outside(&settings_path).map(
                        |mut new_settings| {
                            // What Bloom has not written yet is newer.
                            let _pending =
                                crate::utils::overlay_pending_settings(&mut new_settings);
                            let mut cache = crate::state::SETTINGS_CACHE
                                .get_or_init(|| std::sync::Mutex::new(HashMap::new()))
                                .lock()
                                .unwrap_or_else(|poisoned| poisoned.into_inner());

                            let mut changed = Vec::new();
                            for (key, value) in &new_settings {
                                if cache.get(key) != Some(value) {
                                    changed.push((key.clone(), value.clone()));
                                }
                            }

                            let removed: Vec<String> = cache
                                .keys()
                                .filter(|k| !new_settings.contains_key(*k))
                                .cloned()
                                .collect();

                            *cache = new_settings.clone();
                            let hud_changed = crate::services::publish_hud_config(&cache);
                            (changed, removed, hud_changed)
                        },
                    )
                };
                if let Some((changed, removed, hud_changed)) = changes {
                    // Both file and cache locks are released before emitting.
                    if hud_changed {
                        crate::services::wake_cursor_worker();
                    }
                    let mut reconcile_monitors = false;
                    let mut per_monitor_changed = false;
                    for (key, value) in &changed {
                        if is_monitor_setting_key(key) {
                            reconcile_monitors = true;
                        }
                        if key == crate::monitors::DOCK_PER_MONITOR_APPS_KEY {
                            per_monitor_changed = true;
                        }
                        let _ = app.emit(
                            "settings-external-changed",
                            serde_json::json!({ "key": key, "value": value }),
                        );
                    }
                    for key in removed {
                        if is_monitor_setting_key(&key) {
                            reconcile_monitors = true;
                        }
                        if key == crate::monitors::DOCK_PER_MONITOR_APPS_KEY {
                            per_monitor_changed = true;
                        }
                        let _ = app.emit(
                            "settings-external-changed",
                            serde_json::json!({ "key": key, "value": null }),
                        );
                    }
                    if reconcile_monitors {
                        crate::monitors::request_reconcile(&app);
                    }
                    if per_monitor_changed {
                        crate::monitors::emit_to_role(
                            &app,
                            crate::monitors::WindowRole::Dock,
                            "dock-apps-changed",
                            (),
                        );
                    }
                }
            }

            let _ = CloseHandle(dir_handle);
        }
    });
}

#[cfg(test)]
mod settings_watcher_tests {
    use super::settings_file_changed;

    /// Records chained as `ReadDirectoryChangesW` writes them, DWORD-aligned.
    fn records(names: &[&str]) -> Vec<u8> {
        let mut bytes = Vec::new();
        for (index, name) in names.iter().enumerate() {
            let name: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
            let size = (12 + name.len()).next_multiple_of(4);
            let next = if index + 1 == names.len() { 0 } else { size };
            let start = bytes.len();
            for field in [next, 1, name.len()] {
                bytes.extend((field as u32).to_le_bytes());
            }
            bytes.extend(name);
            bytes.resize(start + size, 0);
        }
        bytes
    }

    #[test]
    fn only_settings_json_counts() {
        assert!(settings_file_changed(&records(&["settings.json"])));
        assert!(settings_file_changed(&records(&["Settings.JSON"])));
        assert!(!settings_file_changed(&records(&[
            "icon_cache.json",
            "settings.json.tmp-12-0",
            "settings.json.corrupt"
        ])));
    }

    #[test]
    fn an_atomic_save_is_found_at_the_end_of_the_chain() {
        assert!(settings_file_changed(&records(&[
            "settings.json.tmp-12-0",
            "settings.json.tmp-12-0",
            "a",
            "settings.json"
        ])));
    }

    #[test]
    fn a_batch_without_details_counts_as_a_change() {
        assert!(settings_file_changed(&[]));
    }
}

#[cfg(test)]
mod app_runtime_tests {
    use super::is_app_runtime;

    #[test]
    fn matches_runtimes_by_file_name() {
        assert!(is_app_runtime(r"C:\Program Files\Java\bin\javaw.exe"));
        assert!(is_app_runtime(r"C:\Python\PYTHONW.EXE"));
        assert!(!is_app_runtime(r"C:\Java\launcher.exe"));
        assert!(!is_app_runtime(r"C:\apps\notjavaw.exe"));
    }
}

#[cfg(test)]
mod centered_icon_size_tests {
    use super::centered_icon_size;

    #[test]
    fn keeps_a_full_size_icon_whole() {
        assert_eq!(centered_icon_size(256, 256, [8, 8, 247, 247]), None);
        assert_eq!(centered_icon_size(256, 256, [0, 0, 255, 255]), None);
    }

    #[test]
    fn finds_a_small_icon_drawn_in_the_middle() {
        // A 32 px icon centered on 256 px starts at 112.
        assert_eq!(centered_icon_size(256, 256, [112, 112, 143, 143]), Some(32));
        // Its own transparent margin doesn't change the square.
        assert_eq!(centered_icon_size(256, 256, [115, 113, 140, 142]), Some(32));
        assert_eq!(centered_icon_size(256, 256, [64, 64, 191, 191]), Some(128));
    }

    #[test]
    fn uses_the_next_size_when_the_box_is_off_center() {
        assert_eq!(centered_icon_size(256, 256, [111, 112, 143, 143]), Some(40));
    }
}

#[cfg(test)]
mod settings_import_tests {
    use super::{merge_kept_keys, read_settings_import, MAX_SETTINGS_IMPORT_BYTES};
    use serde_json::json;
    use std::collections::HashMap;
    use std::io::{Cursor, Read};

    fn map(value: serde_json::Value) -> HashMap<String, serde_json::Value> {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn import_keeps_current_notes_when_file_has_none() {
        let current = map(json!({
            "bloom-notes-text": "mis notas",
            "bloom-first-run": false,
            "bloom-theme-blur": 3
        }));
        let mut imported = map(json!({ "bloom-scale": 1.5 }));
        merge_kept_keys(&current, &mut imported);
        assert_eq!(imported["bloom-notes-text"], json!("mis notas"));
        assert_eq!(imported["bloom-first-run"], json!(false));
        assert!(!imported.contains_key("bloom-theme-blur"));
        assert_eq!(imported["bloom-scale"], json!(1.5));
    }

    #[test]
    fn import_prefers_notes_from_file() {
        let current = map(json!({ "bloom-notes-text": "viejas" }));
        let mut imported = map(json!({ "bloom-notes-text": "importadas" }));
        merge_kept_keys(&current, &mut imported);
        assert_eq!(imported["bloom-notes-text"], json!("importadas"));
    }

    #[test]
    fn accepts_utf8_settings_at_the_size_limit() {
        let mut content = String::from("{\"bloom-weather-city\":\"Montréal\"}");
        content.extend(std::iter::repeat_n(
            ' ',
            MAX_SETTINGS_IMPORT_BYTES as usize - content.len(),
        ));
        assert_eq!(read_settings_import(content.as_bytes()).unwrap(), content);
    }

    #[test]
    fn rejects_oversized_input_without_reading_the_rest() {
        let mut reader = Cursor::new(vec![b' '; MAX_SETTINGS_IMPORT_BYTES as usize + 100]);
        let error = read_settings_import(&mut reader).unwrap_err();
        assert!(error.contains("1 MiB"));
        assert_eq!(reader.position(), MAX_SETTINGS_IMPORT_BYTES + 1);
    }

    #[test]
    fn rejects_invalid_utf8_and_read_errors() {
        assert!(read_settings_import(&[0xff][..])
            .unwrap_err()
            .contains("UTF-8"));
        struct FailedReader;
        impl Read for FailedReader {
            fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
                Err(std::io::Error::other("read failed"))
            }
        }
        assert!(read_settings_import(FailedReader)
            .unwrap_err()
            .contains("read failed"));
    }
}

#[cfg(test)]
mod reset_kept_tests {
    use super::is_reset_kept;

    #[test]
    fn keeps_lifecycle_sentinels_and_notes() {
        assert!(is_reset_kept("bloom-first-run"));
        assert!(is_reset_kept("bloom-app-version"));
        assert!(is_reset_kept("bloom-whats-new-seen"));
        assert!(is_reset_kept("bloom-notes-text"));
        assert!(is_reset_kept("bloom-reminders"));
    }

    #[test]
    fn keeps_the_dock_apps_and_icons_the_dialog_promises() {
        assert!(is_reset_kept("bloom-dock-groups"));
        assert!(is_reset_kept("bloom-dock-flowers"));
        assert!(!is_reset_kept("bloom-dock-icon-style"));
    }

    #[test]
    fn drops_other_bloom_preferences() {
        assert!(!is_reset_kept("bloom-theme-blur"));
        assert!(!is_reset_kept("bloom-notch-notes-enabled"));
    }
}

#[cfg(test)]
mod restore_rect_tests {
    use super::*;
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::MONITORINFO;

    fn rect(left: i32, top: i32, w: i32, h: i32) -> RECT {
        RECT {
            left,
            top,
            right: left + w,
            bottom: top + h,
        }
    }

    fn monitor(screen: RECT, work: RECT) -> MONITORINFO {
        MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            rcMonitor: screen,
            rcWork: work,
            dwFlags: 0,
        }
    }

    #[test]
    fn converts_with_each_monitors_own_reservation() {
        // Primary with no reservation; a secondary to its right with a 60px
        // bar along its top, so its workspace origin is 60px below its screen
        // origin.
        let primary = monitor(rect(0, 0, 2880, 1800), rect(0, 0, 2880, 1800));
        let secondary = monitor(rect(2880, 0, 1920, 1080), rect(2880, 60, 1920, 1020));
        assert_eq!(workspace_offset(&primary, false), (0, 0));
        assert_eq!(workspace_offset(&secondary, false), (0, 60));

        // A 945x200 stub restored on the secondary keeps its width (over a
        // third of 1920) and gets two thirds of the height, 680. Centered in
        // the work area that is (3367, 230) on screen, (3367, 170) in that
        // monitor's workspace coordinates.
        let stub = rect(-32000, -32000, 945, 200);
        assert_eq!(
            restore_rect_on_monitor(stub, &secondary, false),
            rect(3367, 170, 945, 680)
        );
        // On the primary, screen and workspace coordinates coincide.
        assert_eq!(
            restore_rect_on_monitor(stub, &primary, false),
            rect(480, 300, 1920, 1200)
        );
    }

    #[test]
    fn keeps_tool_windows_in_screen_coordinates() {
        let secondary = monitor(rect(2880, 0, 1920, 1080), rect(2960, 0, 1840, 1080));
        assert_eq!(workspace_offset(&secondary, true), (0, 0));
        let stub = rect(-32000, -32000, 945, 200);
        // Centered in the work area right of an 80px bar along the left edge,
        // and returned in screen coordinates.
        assert_eq!(
            restore_rect_on_monitor(stub, &secondary, true),
            rect(3407, 180, 945, 720)
        );
    }

    #[test]
    fn keeps_a_usable_size_and_centers_it() {
        let work = rect(0, 0, 2880, 1800);
        assert_eq!(
            on_screen_restore_rect(rect(-32000, -32000, 1200, 800), work),
            rect(840, 500, 1200, 800)
        );
    }

    #[test]
    fn replaces_a_stub_size_with_two_thirds_of_the_work_area() {
        // A Windows Terminal left at its minimum size at the parking spot.
        let work = rect(0, 0, 2880, 1800);
        assert_eq!(
            on_screen_restore_rect(rect(-32000, -32000, 945, 200), work),
            rect(480, 300, 1920, 1200)
        );
    }

    #[test]
    fn an_icon_of_a_windows_program_follows_it_to_its_store_app() {
        let dir = std::env::temp_dir().join(format!("bloom-icons-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let write = |name: &str| std::fs::write(dir.join(name), name).unwrap();
        let read = |name: &str| std::fs::read_to_string(dir.join(name)).ok();
        let manifest: HashMap<String, String> = ["notepad.exe", "mspaint.exe", "C__Apps_a.exe"]
            .map(|stem| (stem.to_string(), stem.replace("C__Apps_", "C:\\Apps\\")))
            .into();
        let packaged = |key: &str| match key {
            "notepad.exe" => Some("Store.Notepad_1!App".to_string()),
            "mspaint.exe" => Some("Store.Paint_1!App".to_string()),
            _ => None,
        };
        for name in ["notepad.exe.png", "mspaint.exe.png", "C__Apps_a.exe.png"] {
            write(name);
        }
        // Paint already has a newer one, given to it since the update.
        write("Store.Paint_1!App.png");
        for _ in 0..2 {
            move_icons_to_packaged(&dir, &manifest, packaged);
            assert_eq!(
                read("Store.Notepad_1!App.png").as_deref(),
                Some("notepad.exe.png")
            );
            assert_eq!(read("notepad.exe.png"), None);
            assert_eq!(
                read("Store.Paint_1!App.png").as_deref(),
                Some("Store.Paint_1!App.png")
            );
            assert!(read("C__Apps_a.exe.png").is_some());
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_window_that_grew_moves_only_as_far_as_its_work_area() {
        // Settings at 130 % (962x728) from where it opened at 100 % on a
        // 1366x768 screen, with 32px kept for the notch.
        let work = rect(0, 32, 1366, 736);
        assert_eq!(
            rect_inside(rect(313, 104, 962, 728), work),
            rect(313, 40, 962, 728)
        );
        // Already inside: it stays where the user left it.
        let inside = rect(100, 90, 962, 600);
        assert_eq!(rect_inside(inside, work), inside);
        // Past the right edge, on a monitor to the left of the main one.
        assert_eq!(
            rect_inside(rect(-500, 200, 962, 728), rect(-1920, 0, 1920, 1080)),
            rect(-962, 200, 962, 728)
        );
        // Taller than the work area: as tall as it.
        assert_eq!(
            rect_inside(rect(313, 104, 962, 728), rect(0, 32, 1366, 646)),
            rect(313, 32, 962, 646)
        );
    }

    #[test]
    fn a_window_past_the_corner_of_its_screen_comes_back_whole() {
        use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTOPRIMARY};
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, GetWindowRect, WINDOW_EX_STYLE, WS_POPUP,
        };
        unsafe {
            let main = MonitorFromWindow(HWND::default(), MONITOR_DEFAULTTOPRIMARY);
            let work = monitor_info(main).unwrap().rcWork;
            // Never shown.
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                windows::core::w!("STATIC"),
                None,
                WS_POPUP,
                work.right - 200,
                work.bottom - 200,
                300,
                250,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            bring_inside_work_area(hwnd);
            let mut placed = RECT::default();
            GetWindowRect(hwnd, &mut placed).unwrap();
            let _ = DestroyWindow(hwnd);
            assert_eq!(placed, rect(work.right - 300, work.bottom - 250, 300, 250));
        }
    }

    #[test]
    fn shrinks_an_oversized_window_to_the_work_area_of_its_monitor() {
        let work = rect(2880, 100, 1920, 980);
        assert_eq!(
            on_screen_restore_rect(rect(-32000, -32000, 3000, 2000), work),
            work
        );
    }
}

#[cfg(test)]
mod pwa_icon_tests {
    use super::*;

    fn app(name: &str, path: &str) -> AppInfo {
        AppInfo {
            name: name.into(),
            path: path.into(),
            icon: None,
            is_running: false,
            hwnd: None,
            executable: None,
            all_hwnds: None,
        }
    }

    #[test]
    fn repairs_web_apps_pinned_as_their_browser() {
        let installed = [
            app("Google Chrome", "Chrome"),
            app("Netflix", "Chrome._crx_eppojlglocmnohnlnionkobfln"),
            app(
                "Netflix",
                r"C:\Users\x\Start Menu\Programs\Chrome Apps\Netflix.lnk",
            ),
        ];
        let chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe";
        assert_eq!(
            web_app_id_for_pin(chrome, "Netflix", &installed).as_deref(),
            Some("Chrome._crx_eppojlglocmnohnlnionkobfln")
        );
        // Chrome itself, a name with no web app, and apps that aren't browsers stay.
        assert_eq!(
            web_app_id_for_pin(chrome, "Google Chrome", &installed),
            None
        );
        assert_eq!(web_app_id_for_pin(chrome, "YouTube", &installed), None);
        assert_eq!(
            web_app_id_for_pin(r"C:\Apps\Netflix.exe", "Netflix", &installed),
            None
        );
    }

    #[test]
    fn the_settings_pin_takes_its_name_in_the_current_language() {
        let pins = refresh_pinned_names(vec![
            app("Ajustes", "bloom-settings"),
            app("Mi editor", r"C:\Apps\editor.exe"),
        ]);
        assert_eq!(pins[0].name, crate::i18n::native_text("/settings/title"));
        assert_eq!(pins[1].name, "Mi editor");
    }

    #[test]
    fn bloom_launch_targets_reuse_the_running_settings_window() {
        let identifier = "com.sehaz.bloom";
        assert!(is_bloom_launch_target(identifier, identifier));
        assert!(is_bloom_launch_target("bloom-settings", identifier));
        assert!(is_bloom_launch_target(
            "C:\\Users\\test\\AppData\\Local\\bloom\\bloom.exe",
            identifier
        ));
        assert!(!is_bloom_launch_target("C:\\Apps\\Discord.exe", identifier));
        assert!(!is_bloom_launch_target("com.other.app", identifier));
    }

    #[test]
    fn aumid_detection() {
        assert!(is_aumid_path("4DF9E0F8.Netflix_mcm4njqhnhss8!Netflix.App"));
        assert!(is_aumid_path("Microsoft.VisualStudioCode"));
        assert!(is_aumid_path(
            "shell:AppsFolder\\4DF9E0F8.Netflix_mcm4njqhnhss8!Netflix.App"
        ));
        assert!(!is_aumid_path("C:\\Windows\\explorer.exe"));
        assert!(!is_aumid_path("msedge.exe"));
        assert!(!is_aumid_path(""));
    }

    #[test]
    fn command_line_arg_parsing() {
        let args = "--profile-directory=\"Profile 1\" --app-id=abcdef --ip-aumid=Package_Pub!App";
        assert_eq!(extract_arg(args, "--app-id="), Some("abcdef".into()));
        assert_eq!(
            extract_arg(args, "--profile-directory="),
            Some("Profile 1".into())
        );
        assert_eq!(
            extract_arg(args, "--ip-aumid="),
            Some("Package_Pub!App".into())
        );
        assert_eq!(extract_arg(args, "--missing="), None);
        assert_eq!(
            extract_arg(
                "shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App",
                "shell:AppsFolder\\"
            ),
            Some("Microsoft.WindowsCalculator_8wekyb3d8bbwe!App".into())
        );
    }

    #[test]
    fn package_family_from_paths() {
        assert_eq!(
            package_family_from_windows_apps_path("C:\\Program Files\\WindowsApps\\5319275A.WhatsAppDesktop_2.2634.101.0_x64__cv1g1gvanyjgm\\WhatsApp.Root.exe").as_deref(),
            Some("5319275A.WhatsAppDesktop_cv1g1gvanyjgm")
        );
        assert_eq!(
            package_family_from_windows_apps_path("C:\\Windows\\explorer.exe"),
            None
        );
        assert_eq!(
            package_family_from_windows_apps_path("C:\\Program Files\\App\\app.exe"),
            None
        );
    }

    #[test]
    fn browser_web_app_ids_from_aumids() {
        assert_eq!(
            browser_web_app_id_from_aumid("Chrome.edhbnieanoeijlkpgkminebadpibapgm").as_deref(),
            Some("edhbnieanoeijlkpgkminebadpibapgm")
        );
        assert_eq!(
            browser_web_app_id_from_aumid("Chrome._crx_edhbnieanoeijlkpgkminebadpibapgm")
                .as_deref(),
            Some("edhbnieanoeijlkpgkminebadpibapgm")
        );
        assert_eq!(
            browser_web_app_id_from_aumid("4DF9E0F8.Netflix_mcm4njqhnhss8!Netflix.App"),
            None
        );
        assert_eq!(browser_web_app_id_from_aumid("MSEdge"), None);
    }

    #[test]
    fn browser_pwa_aumid_detection() {
        assert!(is_browser_pwa_aumid(
            "Chrome.edhbnieanoeijlkpgkminebadpibapgm"
        ));
        assert!(is_browser_pwa_aumid(
            "Brave._crx_edhbnieanoeijlkpgkminebadpibapgm"
        ));
        assert!(is_browser_pwa_aumid(
            "Brave._crx_agimnkijcamfeangaknmldooml"
        ));
        assert!(is_browser_pwa_aumid(
            "4DF9E0F8.Netflix_mcm4njqhnhss8!Netflix.App"
        ));
        assert!(!is_browser_pwa_aumid("MSEdge"));
        assert!(!is_browser_pwa_aumid("Chrome"));
        assert!(!is_browser_pwa_aumid("Brave"));
    }

    #[test]
    fn image_size_scoring_prefers_larger_dimensions() {
        use std::path::Path;
        assert!(
            image_size_score(Path::new("C:\\x\\Icons\\256.png"))
                > image_size_score(Path::new("C:\\x\\Icons\\64.png"))
        );
        assert!(
            image_size_score(Path::new("C:\\x\\512x512.png"))
                > image_size_score(Path::new("C:\\x\\192x192.png"))
        );
        assert_eq!(image_size_score(Path::new("C:\\x\\icon.png")), 0);
    }

    #[test]
    fn pwa_shortcut_matching() {
        let app = AppInfo {
            name: "YouTube".into(),
            path: "C:\\Users\\x\\Start Menu\\Programs\\YouTube.lnk".into(),
            icon: None,
            is_running: false,
            hwnd: None,
            executable: Some("brave.exe".into()),
            all_hwnds: None,
        };
        assert!(is_pwa_shortcut_for(&app, "youtube", "brave.exe"));
        assert!(is_pwa_shortcut_for(&app, "YouTube", "BRAVE.EXE"));
        assert!(!is_pwa_shortcut_for(&app, "YouTube", "msedge.exe"));
        assert!(!is_pwa_shortcut_for(&app, "YouTube Music", "brave.exe"));
    }

    #[test]
    fn pwa_launch_target_resolution() {
        // Non-browser paths and missing titles never resolve through the cache.
        assert_eq!(
            pwa_launch_target("C:\\Windows\\notepad.exe", Some("Notepad")),
            None
        );
        assert_eq!(
            pwa_launch_target(
                "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
                None
            ),
            None
        );
        assert_eq!(
            pwa_launch_target(
                "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
                Some("   ")
            ),
            None
        );

        // With the installed-apps cache populated, a running PWA resolves to its
        // Start Menu shortcut and a same-titled app under another browser does not.
        let _ = INSTALLED_APPS_CACHE.set(std::sync::Mutex::new(vec![
            AppInfo {
                name: "YouTube".into(),
                path: "C:\\Start Menu\\YouTube.lnk".into(),
                icon: None,
                is_running: false,
                hwnd: None,
                executable: Some("brave.exe".into()),
                all_hwnds: None,
            },
            AppInfo {
                name: "Netflix".into(),
                path: "C:\\Start Menu\\Netflix.lnk".into(),
                icon: None,
                is_running: false,
                hwnd: None,
                executable: Some("msedge.exe".into()),
                all_hwnds: None,
            },
        ]));
        assert_eq!(
            pwa_launch_target(
                "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
                Some("YouTube")
            ),
            Some("C:\\Start Menu\\YouTube.lnk".into())
        );
        assert_eq!(
            pwa_launch_target(
                "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
                Some("YouTube")
            ),
            None
        );
        assert_eq!(
            pwa_launch_target(
                "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
                Some("Netflix")
            ),
            Some("C:\\Start Menu\\Netflix.lnk".into())
        );
    }
}

#[tauri::command]
pub async fn get_tray_apps() -> Vec<crate::tray::TrayApp> {
    tauri::async_runtime::spawn_blocking(crate::tray::enumerate)
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn show_tray_context_menu(tray_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || crate::tray::interact(&tray_id, true))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SystemAction {
    TaskManager,
    DiskManagement,
    DeviceManager,
    ComputerManagement,
    Settings,
    TaskbarSettings,
    InstalledApps,
    PowerOptions,
    NetworkConnections,
    TaskView,
}

#[tauri::command]
pub async fn open_system_action(action: SystemAction) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let mut directory = [0u16; 32768];
        let length =
            windows::Win32::System::SystemInformation::GetSystemDirectoryW(Some(&mut directory));
        if length == 0 || length as usize >= directory.len() {
            return Err("Windows system directory is unavailable.".into());
        }
        let system = String::from_utf16_lossy(&directory[..length as usize]);
        let (file, args) = match action {
            SystemAction::TaskManager => (format!("{system}\\Taskmgr.exe"), String::new()),
            SystemAction::DiskManagement => (
                format!("{system}\\mmc.exe"),
                format!("\"{system}\\diskmgmt.msc\""),
            ),
            SystemAction::DeviceManager => (
                format!("{system}\\mmc.exe"),
                format!("\"{system}\\devmgmt.msc\""),
            ),
            SystemAction::ComputerManagement => (
                format!("{system}\\mmc.exe"),
                format!("\"{system}\\compmgmt.msc\""),
            ),
            SystemAction::Settings => ("ms-settings:".into(), String::new()),
            SystemAction::TaskbarSettings => ("ms-settings:taskbar".into(), String::new()),
            SystemAction::InstalledApps => ("ms-settings:appsfeatures".into(), String::new()),
            SystemAction::PowerOptions => ("ms-settings:powersleep".into(), String::new()),
            SystemAction::NetworkConnections => ("ms-settings:network".into(), String::new()),
            // Task View's shell folder opens Task View like the taskbar's
            // button, without sending Win+Tab, which a held Ctrl or Shift
            // would turn into a different shortcut.
            SystemAction::TaskView => (
                "explorer.exe".into(),
                "shell:::{3080F90E-D7AD-11D9-BD98-0000947B0257}".into(),
            ),
        };
        let file: Vec<u16> = file.encode_utf16().chain(Some(0)).collect();
        let args: Vec<u16> = args.encode_utf16().chain(Some(0)).collect();
        let result = ShellExecuteW(
            None,
            windows::core::w!("open"),
            windows::core::PCWSTR(file.as_ptr()),
            windows::core::PCWSTR(args.as_ptr()),
            windows::core::PCWSTR::null(),
            SW_SHOWNORMAL,
        );
        if result.0 as usize <= 32 {
            Err("Windows could not open this system tool.".into())
        } else {
            Ok(())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn activate_tray_icon(tray_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || crate::tray::interact(&tray_id, false))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod launch_result_tests {
    use super::launch_result;
    use windows::core::Error;
    use windows::Win32::Foundation::{ERROR_CANCELLED, ERROR_FILE_NOT_FOUND};

    #[test]
    fn success_is_ok() {
        assert!(launch_result(Ok(()), "app.exe").is_ok());
    }

    #[test]
    fn cancelled_uac_prompt_is_ok() {
        let cancelled = Error::from_hresult(ERROR_CANCELLED.to_hresult());
        assert!(launch_result(Err(cancelled), "app.exe").is_ok());
    }

    #[test]
    fn other_errors_name_the_target() {
        let missing = Error::from_hresult(ERROR_FILE_NOT_FOUND.to_hresult());
        let error = launch_result(Err(missing), "gone.exe").unwrap_err();
        assert!(error.starts_with("ERR_NOT_FOUND:"));
        assert!(error.contains("gone.exe"));
    }

    #[test]
    fn only_known_things_are_opened() {
        use super::check_launch;
        for path in [
            "C:\\Windows\\explorer.exe",
            "C:\\Windows",
            "notepad.exe",
            "msedge",
            "https://example.com/?q=a b",
            "ms-settings:network-status",
            "codex://settings",
            "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App",
        ] {
            assert!(check_launch(path).is_ok(), "{path}");
        }
        for path in ["C:\\bloom-gone.exe", "bloom-gone.exe", "C:\\bloom-gone.lnk"] {
            let error = check_launch(path).unwrap_err();
            assert!(error.starts_with("ERR_NOT_FOUND:"), "{error}");
        }
        for path in [
            "file:///C:/Windows/System32/cmd.exe",
            "search-ms:query=a",
            "javascript:alert(1)",
            "shell:Startup",
        ] {
            let error = check_launch(path).unwrap_err();
            assert!(error.starts_with("ERR_ACCESS_DENIED:"), "{error}");
        }
    }

    #[test]
    fn only_windows_of_other_programs_are_closed() {
        use super::check_foreign_window;
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, WINDOW_EX_STYLE, WINDOW_STYLE,
        };
        assert!(check_foreign_window(HWND::default())
            .unwrap_err()
            .starts_with("ERR_NOT_FOUND:"));
        unsafe {
            let own = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                windows::core::w!("STATIC"),
                None,
                WINDOW_STYLE(0),
                0,
                0,
                1,
                1,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            let refused = check_foreign_window(own);
            let _ = DestroyWindow(own);
            assert!(refused.unwrap_err().starts_with("ERR_ACCESS_DENIED:"));
        }
    }
}

#[cfg(test)]
mod network_speed_tests {
    use super::counts_for_network_speed;
    use windows::Win32::NetworkManagement::IpHelper::IF_TYPE_SOFTWARE_LOOPBACK;

    const ETHERNET: u32 = 6;

    #[test]
    fn counts_only_connected_hardware_adapters() {
        assert!(counts_for_network_speed(0b01, true, ETHERNET));
        assert!(!counts_for_network_speed(0b01, false, ETHERNET));
        assert!(!counts_for_network_speed(0b00, true, ETHERNET));
    }

    #[test]
    fn skips_filter_layers_and_loopback() {
        assert!(!counts_for_network_speed(0b11, true, ETHERNET));
        assert!(!counts_for_network_speed(
            0b01,
            true,
            IF_TYPE_SOFTWARE_LOOPBACK
        ));
    }
}

#[cfg(test)]
mod radio_and_disk_tests {
    use super::{radio_access_result, system_drive_root};
    use windows::Devices::Radios::RadioAccessStatus;

    #[test]
    fn only_allowed_radio_access_is_ok() {
        assert!(radio_access_result(RadioAccessStatus::Allowed).is_ok());
        assert_eq!(
            radio_access_result(RadioAccessStatus::DeniedByUser),
            Err("denied".to_string())
        );
        assert_eq!(
            radio_access_result(RadioAccessStatus::Unspecified),
            Err("failed".to_string())
        );
    }

    #[test]
    fn system_drive_root_falls_back_to_c() {
        assert_eq!(system_drive_root(Some("D:".to_string())), "D:\\");
        assert_eq!(system_drive_root(Some(" ".to_string())), "C:\\");
        assert_eq!(system_drive_root(None), "C:\\");
    }
}

#[cfg(test)]
mod preview_title_tests {
    use super::preview_title;

    #[test]
    fn uses_the_window_title() {
        assert_eq!(
            preview_title("Report.docx - Word", "Microsoft Word"),
            "Report.docx - Word"
        );
    }

    #[test]
    fn falls_back_to_the_app_name_for_untitled_windows() {
        assert_eq!(preview_title("", "Microsoft Word"), "Microsoft Word");
        assert_eq!(preview_title("   ", "Microsoft Word"), "Microsoft Word");
    }
}

#[cfg(test)]
mod process_path_tests {
    use super::{dos_path_from_device_path, listed_device_path, listed_process_image_path};
    use windows::Win32::Foundation::STATUS_INFO_LENGTH_MISMATCH;

    #[test]
    fn maps_a_device_path_to_its_drive() {
        let devices = vec![
            ("C:".to_string(), r"\Device\HarddiskVolume3".to_string()),
            ("D:".to_string(), r"\Device\HarddiskVolume12".to_string()),
        ];
        assert_eq!(
            dos_path_from_device_path(
                r"\Device\HarddiskVolume3\Windows\System32\DriverStore\NVDisplay.Container.exe",
                &devices
            ),
            Some(r"C:\Windows\System32\DriverStore\NVDisplay.Container.exe".into())
        );
        // Volume3 must not claim Volume12's paths.
        assert_eq!(
            dos_path_from_device_path(r"\Device\HarddiskVolume12\Games\game.exe", &devices),
            Some(r"D:\Games\game.exe".into())
        );
        assert_eq!(
            dos_path_from_device_path(r"\Device\Mup\server\share\app.exe", &devices),
            Some(r"\\server\share\app.exe".into())
        );
        assert_eq!(
            dos_path_from_device_path(r"\Device\HarddiskVolume9\ü.exe", &devices),
            None
        );
    }

    #[test]
    fn a_path_longer_than_the_buffer_asks_for_a_bigger_one() {
        let short = unsafe { listed_device_path(std::process::id(), &mut [0; 4]) };
        assert_eq!(short, Err(STATUS_INFO_LENGTH_MISMATCH));
    }

    #[test]
    fn finds_a_process_path_without_opening_it() {
        let own = std::env::current_exe().unwrap();
        let listed = unsafe { listed_process_image_path(std::process::id()) }.unwrap();
        assert!(
            listed.eq_ignore_ascii_case(&own.to_string_lossy()),
            "{listed} != {}",
            own.display()
        );
    }
}
