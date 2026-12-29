//! Which windows the docks list: the scan that finds them and the hook that says
//! when something in that list may have changed.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, AtomicI64, Ordering},
    Mutex, OnceLock,
};
use tauri::{AppHandle, Emitter};
use windows::core::BOOL;
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowLongW, GetWindowThreadProcessId, IsWindowVisible, GWL_EXSTYLE, WS_EX_APPWINDOW,
    WS_EX_TOOLWINDOW,
};

use crate::monitors::{labels_for_role, WindowRole};
use crate::services::{is_asleep, recheck_capture, wake_visibility_worker, VISIBILITY_HWND};
use crate::types::AppInfo;
use crate::utils::get_window_app_user_model_id;

pub(crate) static WINDOW_CHANGE_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
static LAST_WINDOW_CHANGE_MS: AtomicI64 = AtomicI64::new(0);
static WINDOW_CHANGE_SCHEDULED: AtomicBool = AtomicBool::new(false);

pub fn setup_window_change_hook(app_handle: AppHandle) {
    unsafe {
        let _ = WINDOW_CHANGE_APP_HANDLE.set(app_handle);

        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_CLOAKED, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE,
            EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
            EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZESTART, WINEVENT_OUTOFCONTEXT,
        };

        // Store apps come and go cloaked, without being shown or hidden.
        let _cloak_hook = SetWinEventHook(
            EVENT_OBJECT_CLOAKED,
            EVENT_OBJECT_UNCLOAKED,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _destroy_hook = SetWinEventHook(
            EVENT_OBJECT_DESTROY,
            EVENT_OBJECT_DESTROY,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        // Hook show/hide events (fires when windows become visible/invisible)
        let _show_hook = SetWinEventHook(
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_SHOW,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _hide_hook = SetWinEventHook(
            EVENT_OBJECT_HIDE,
            EVENT_OBJECT_HIDE,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        // Moving a window to another display changes which dock owns it. The
        // debounce below coalesces the burst of location events into one poll.
        let _loc_hook = SetWinEventHook(
            EVENT_OBJECT_LOCATIONCHANGE,
            EVENT_OBJECT_LOCATIONCHANGE,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );

        // From one window at a time, and only when the user drags it.
        SetWinEventHook(
            EVENT_SYSTEM_MOVESIZESTART,
            EVENT_SYSTEM_MOVESIZEEND,
            None,
            Some(move_size_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );

        // Store hooks to prevent them from being dropped
        Box::leak(Box::new(_cloak_hook));
        Box::leak(Box::new(_loc_hook));
    }
}

/// A window is being moved or resized: the button is down, but nothing is dragged.
pub(crate) static MOVING_WINDOW: AtomicBool = AtomicBool::new(false);

unsafe extern "system" fn move_size_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    event: u32,
    _hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _ms_event_time: u32,
) {
    use windows::Win32::UI::WindowsAndMessaging::EVENT_SYSTEM_MOVESIZESTART;
    MOVING_WINDOW.store(event == EVENT_SYSTEM_MOVESIZESTART, Ordering::Relaxed);
}

/// The windows the docks listed last, on every display, each with the display it
/// was on. Only their changes can take something out of a dock.
pub(crate) static LISTED_WINDOWS: Mutex<BTreeMap<isize, isize>> = Mutex::new(BTreeMap::new());
/// The program of each window: its process and its path.
static WINDOW_PROGRAMS: Mutex<BTreeMap<isize, (u32, String)>> = Mutex::new(BTreeMap::new());

unsafe fn monitor_of(hwnd: HWND) -> isize {
    use windows::Win32::Graphics::Gdi::{MonitorFromWindow, MONITOR_DEFAULTTONEAREST};
    MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST).0 as isize
}

/// Called after each scan with everything it found.
pub fn note_listed_windows(apps: &[AppInfo]) {
    use windows::Win32::UI::WindowsAndMessaging::IsWindow;
    let listed = apps
        .iter()
        .filter_map(|app| app.hwnd)
        .map(|hwnd| (hwnd, unsafe { monitor_of(HWND(hwnd as *mut _)) }))
        .collect();
    if let Ok(mut windows) = LISTED_WINDOWS.lock() {
        *windows = listed;
    }
    if let Ok(mut programs) = WINDOW_PROGRAMS.lock() {
        programs.retain(|hwnd, _| unsafe { IsWindow(Some(HWND(*hwnd as *mut _))) }.as_bool());
    }
}

pub fn listed_windows() -> Vec<isize> {
    LISTED_WINDOWS
        .lock()
        .map(|listed| listed.keys().copied().collect())
        .unwrap_or_default()
}

/// The ones that are minimized.
pub(crate) fn minimized(windows: &[(isize, String)]) -> Vec<isize> {
    use windows::Win32::UI::WindowsAndMessaging::IsIconic;
    let all = windows.iter().map(|(hwnd, _)| *hwnd);
    all.filter(|&hwnd| unsafe { IsIconic(HWND(hwnd as *mut _)) }.as_bool())
        .collect()
}

pub(crate) fn is_listed_window(hwnd: HWND) -> bool {
    LISTED_WINDOWS
        .lock()
        .is_ok_and(|listed| listed.contains_key(&(hwnd.0 as isize)))
}

/// The window the dock lists for this one: a dialog counts as the program window
/// it belongs to.
pub fn dock_window_of(hwnd: HWND) -> HWND {
    use windows::Win32::UI::WindowsAndMessaging::{GetAncestor, GA_ROOTOWNER};
    if is_listed_window(hwnd) {
        return hwnd;
    }
    let owner = unsafe { GetAncestor(hwnd, GA_ROOTOWNER) };
    if unsafe { IsWindowVisible(owner) }.as_bool() {
        owner
    } else {
        hwnd
    }
}

/// The path of a window's program, asked once per window. `None` when its
/// process can't be opened.
unsafe fn window_program(hwnd: HWND, process_id: u32) -> Option<String> {
    let key = hwnd.0 as isize;
    if let Ok(programs) = WINDOW_PROGRAMS.lock() {
        if let Some((_, path)) = programs.get(&key).filter(|(pid, _)| *pid == process_id) {
            return Some(path.clone());
        }
    }
    let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id).ok()?;
    let mut buffer = [0u16; 1024];
    let mut length = buffer.len() as u32;
    let read = QueryFullProcessImageNameW(
        process,
        PROCESS_NAME_WIN32,
        windows::core::PWSTR(buffer.as_mut_ptr()),
        &mut length,
    );
    let _ = CloseHandle(process);
    read.ok()?;
    let path = String::from_utf16_lossy(&buffer[..length as usize]);
    if let Ok(mut programs) = WINDOW_PROGRAMS.lock() {
        programs.insert(key, (process_id, path.clone()));
    }
    Some(path)
}

/// The ids of the open windows of a program: it can have one for each profile.
pub(crate) fn window_app_ids(exe: &str) -> Vec<String> {
    let windows = listed_windows().into_iter().filter(|&hwnd| unsafe {
        let hwnd = HWND(hwnd as *mut _);
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        window_program(hwnd, pid).is_some_and(|program| program.eq_ignore_ascii_case(exe))
    });
    windows
        .filter_map(|hwnd| get_window_app_user_model_id(HWND(hwnd as *mut _)))
        .collect()
}

/// Whether this event can change what a dock lists. Dialogs, menus, tooltips and
/// the controls inside a window come and go all the time without doing so.
unsafe fn changes_the_dock(event: u32, hwnd: HWND) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetAncestor, EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, EVENT_OBJECT_UNCLOAKED,
        GA_ROOT,
    };
    if event == EVENT_OBJECT_SHOW || event == EVENT_OBJECT_UNCLOAKED {
        return IsWindowVisible(hwnd).as_bool()
            && GetAncestor(hwnd, GA_ROOT) == hwnd
            && ((GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_APPWINDOW.0) != 0
                || !has_visible_owner(hwnd));
    }
    let Ok(mut listed) = LISTED_WINDOWS.lock() else {
        return true;
    };
    let Some(monitor) = listed.get_mut(&(hwnd.0 as isize)) else {
        return false;
    };
    // A window that moves only matters once it is on another display.
    event != EVENT_OBJECT_LOCATIONCHANGE
        || std::mem::replace(monitor, monitor_of(hwnd)) != monitor_of(hwnd)
}

unsafe extern "system" fn window_change_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _event_thread: u32,
    _ms_event_time: u32,
) {
    if hwnd.0.is_null() {
        return;
    }

    // WinEvent reports child controls under a valid parent HWND too. Their
    // create/show/hide activity is not an app-window change and can otherwise
    // queue hundreds of dock rescans during slider interaction.
    if id_object != 0 || id_child != 0 {
        return;
    }

    // The window that decides moved, was maximized, went away...
    if hwnd.0 as isize == VISIBILITY_HWND.load(Ordering::Relaxed) {
        wake_visibility_worker();
    }

    // A top-level window appeared/disappeared (or focus moved): capture UI
    // state may have changed. Cheap flag; the worker thread does the scan.
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
        };
        if event == EVENT_OBJECT_SHOW || event == EVENT_OBJECT_HIDE || event == EVENT_OBJECT_DESTROY
        {
            recheck_capture();
        }
    }
    if !changes_the_dock(event, hwnd) {
        return;
    }

    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameA, GetWindowLongW, GetWindowThreadProcessId, IsWindow, GWL_EXSTYLE,
        WS_EX_TOOLWINDOW,
    };

    if !IsWindow(Some(hwnd)).as_bool() {
        // A destroyed window is no longer queryable, but the dock still needs
        // to remove its app. Other notifications with an invalid HWND are stale.
        if event != windows::Win32::UI::WindowsAndMessaging::EVENT_OBJECT_DESTROY {
            return;
        }
    } else {
        // Windows recreates its native volume/brightness flyout during slider
        // changes. It is not a taskbar app.
        let mut class_name = [0u8; 256];
        let len = GetClassNameA(hwnd, &mut class_name);
        if &class_name[..len as usize] == b"NativeHWNDHost"
            || &class_name[..len as usize] == b"#32768"
        {
            return;
        }

        // Skip tool windows (docks, trays, etc.) and our own process.
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
            return;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() {
            return;
        }
    }

    schedule_window_change();
}

pub(crate) fn schedule_window_change() {
    // Debounce bursts: closing a window (especially a UWP app) emits several
    // show/hide/destroy events within milliseconds. Every event stores its
    // timestamp and schedules an emit; only the newest one actually fires, so
    // the final state of a burst is always reported. Dropping the trailing
    // events would leave closed apps visible in the dock.
    let now = crate::utils::get_now_ms();
    LAST_WINDOW_CHANGE_MS.store(now, Ordering::Relaxed);

    if let Some(app_handle) = WINDOW_CHANGE_APP_HANDLE.get().cloned() {
        if !WINDOW_CHANGE_SCHEDULED.swap(true, Ordering::Relaxed) {
            tauri::async_runtime::spawn(async move {
                loop {
                    let stamp = LAST_WINDOW_CHANGE_MS.load(Ordering::Relaxed);
                    tokio::time::sleep(tokio::time::Duration::from_millis(200)).await;
                    if LAST_WINDOW_CHANGE_MS.load(Ordering::Relaxed) == stamp {
                        WINDOW_CHANGE_SCHEDULED.store(false, Ordering::Relaxed);
                        // A sleeping dock asks again by itself when it comes out.
                        for label in labels_for_role(WindowRole::Dock) {
                            if !is_asleep(&label) {
                                let _ = app_handle.emit_to(label, "windows-changed", ());
                            }
                        }
                        break;
                    }
                }
            });
        }
    }
}

unsafe fn dialog_has_tab_control(hwnd: HWND) -> bool {
    unsafe extern "system" fn child_proc(child: HWND, lparam: LPARAM) -> BOOL {
        let found = &mut *(lparam.0 as *mut bool);
        let mut class_name = [0u8; 64];
        let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(child, &mut class_name);
        if std::str::from_utf8(&class_name[..len as usize]).unwrap_or("") == "SysTabControl32" {
            *found = true;
            return BOOL(0);
        }
        BOOL(1)
    }

    let mut found = false;
    let _ = windows::Win32::UI::WindowsAndMessaging::EnumChildWindows(
        Some(hwnd),
        Some(child_proc),
        LPARAM(&mut found as *mut bool as isize),
    );
    found
}

/// True if another window that is on screen owns `hwnd`.
unsafe fn has_visible_owner(hwnd: HWND) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetWindow, GW_OWNER};
    GetWindow(hwnd, GW_OWNER)
        .is_ok_and(|owner| !owner.is_invalid() && IsWindowVisible(owner).as_bool())
}

unsafe fn process_aumid(process_id: u32) -> Option<String> {
    let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id).ok()?;
    let id = crate::utils::process_app_user_model_id(process);
    let _ = CloseHandle(process);
    id
}

/// `lparam` points to the list to fill and the handle of Bloom's settings
/// window, the only window of its own that belongs in it.
pub unsafe extern "system" fn enum_windows_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let (apps, settings_hwnd) = &mut *(lparam.0 as *mut (Vec<AppInfo>, Option<isize>));

    if IsWindowVisible(hwnd).as_bool() {
        // DWM-cloaked windows are not actually on screen: closed/suspended UWP
        // apps keep a cloaked frame alive, and windows on other virtual desktops
        // are shell-cloaked. Neither belongs in the dock. IsWindowVisible stays
        // true for them, so this needs the DWM check.
        {
            let mut cloaked = 0u32;
            let size = std::mem::size_of::<u32>() as u32;
            if windows::Win32::Graphics::Dwm::DwmGetWindowAttribute(
                hwnd,
                windows::Win32::Graphics::Dwm::DWMWA_CLOAKED,
                &mut cloaked as *mut _ as *mut _,
                size,
            )
            .is_ok()
                && cloaked != 0
            {
                return true.into();
            }
        }

        let mut text = [0u16; 512];
        let len = windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(hwnd, &mut text);
        if len > 0 {
            let title = String::from_utf16_lossy(&text[..len as usize]);

            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;

            // Basic filter for top-level app windows
            // We include windows without captions if they don't have the ToolWindow style,
            // as many games and modern apps (like Spotify/Valorant) lack WS_CAPTION.
            if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
                return true.into();
            }

            // Dialogs such as Find or Save As belong to the window that owns
            // them, as on the taskbar, so they don't show as windows of their
            // own. Some frameworks give the real main window a hidden owner;
            // those, and windows that ask for a taskbar button, still show.
            if (ex_style & WS_EX_APPWINDOW.0) == 0 && has_visible_owner(hwnd) {
                return true.into();
            }

            // Filter out system containers and background stuff
            if title == "Program Manager" || title == "Bloom" || title == "Bloom Dock" {
                return true.into();
            }

            let mut process_id = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut process_id));

            if let Some(path) = window_program(hwnd, process_id) {
                let lowercase_path = path.to_lowercase();

                let mut class_name = [0u8; 256];
                let class_len =
                    windows::Win32::UI::WindowsAndMessaging::GetClassNameA(hwnd, &mut class_name);
                let window_class =
                    std::str::from_utf8(&class_name[..class_len as usize]).unwrap_or("");

                // Explorer hosts folder windows (CabinetWClass/ExploreWClass) and
                // shell property sheets (`#32770` dialogs that contain a tab
                // control). Both are tracked so the Properties window shows up
                // under the File Explorer dock item.
                let is_explorer_window = window_class == "CabinetWClass"
                    || window_class == "ExploreWClass"
                    || (window_class == "#32770" && dialog_has_tab_control(hwnd));

                // Filter out Bloom itself (except the Settings window) and some common background processes
                if (lowercase_path.contains("bloom.exe") && *settings_hwnd != Some(hwnd.0 as isize))
                    || lowercase_path.contains("conhost.exe")
                    || (lowercase_path.contains("explorer.exe") && !is_explorer_window)
                    || lowercase_path.contains("shellexperiencehost.exe")
                    || lowercase_path.contains("searchhost.exe")
                    || lowercase_path.contains("textinputhost.exe")
                    || (lowercase_path.contains("applicationframehost.exe")
                        && window_class != "ApplicationFrameWindow")
                {
                    return true.into();
                }

                let name = Path::new(&path)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or(&title)
                    .replace(".exe", "");

                let exe_name = Path::new(&path)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|s| s.to_string());

                // The visible top-level window of a UWP app is the
                // ApplicationFrameWindow owned by ApplicationFrameHost.exe; the
                // app's own Windows.UI.Core.CoreWindow is a separate top-level
                // window and not the one users interact with. The frame carries
                // the title and package identity, so track it and skip the inner
                // core window to avoid duplicate dock items.
                let is_uwp_core_window = window_class == "Windows.UI.Core.CoreWindow";
                let is_uwp_frame = window_class == "ApplicationFrameWindow";

                let is_browser_host = lowercase_path.contains("msedge.exe")
                    || lowercase_path.contains("chrome.exe")
                    || lowercase_path.contains("brave.exe");

                // A browser window and an installed PWA running under the same
                // browser can share a title, so the title alone cannot tell them
                // apart. The window's AppUserModelID can: PWA windows carry a web
                // app id (or a package id for Store-installed PWAs), while regular
                // browser windows only carry the browser itself ("MSEdge", "Chrome",
                // "Brave", ...). A missing id falls back to the title so unusual
                // hosts keep the previous behaviour.
                let window_aumid = if is_uwp_frame
                    || lowercase_path.contains("\\windowsapps\\")
                    || is_browser_host
                {
                    crate::utils::get_window_app_user_model_id(hwnd).or_else(|| {
                        // A packaged app's window can carry no AUMID of its own
                        // (Snipping Tool); the taskbar then groups it by the
                        // package identity of its process.
                        if lowercase_path.contains("\\windowsapps\\") && !is_uwp_frame {
                            process_aumid(process_id)
                        } else {
                            None
                        }
                    })
                } else {
                    None
                };
                // Classic apps whose UI window belongs to a helper process name
                // their real executable in the window's relaunch command, which
                // is what the taskbar groups and pins (Steam's window belongs to
                // steamwebhelper.exe and relaunches Steam.exe). Use it as the
                // window's identity so it joins the app's dock item.
                let relaunch_exe = if !is_uwp_frame
                    && !is_browser_host
                    && !lowercase_path.contains("\\windowsapps\\")
                {
                    crate::utils::get_window_relaunch_command(hwnd)
                        .and_then(|command| crate::utils::relaunch_executable(&command))
                        .filter(|exe| !exe.eq_ignore_ascii_case(&path))
                        // Without a relaunch command, a helper program
                        // joins the app installed in a folder above it,
                        // as Start launches that app (Riot Client's window
                        // runs Riot Client.exe below RiotClientServices.exe).
                        .or_else(|| crate::utils::installed_owner_of(&path))
                } else {
                    None
                };
                let (path, exe_name) = match relaunch_exe {
                    Some(exe) => {
                        let file = Path::new(&exe)
                            .file_name()
                            .and_then(|n| n.to_str())
                            .map(|s| s.to_string());
                        (exe, file)
                    }
                    None => (path, exe_name),
                };
                let is_browser_pwa = is_browser_host
                    && window_aumid
                        .as_deref()
                        .is_some_and(crate::commands::is_browser_pwa_aumid);

                // A web app's own name, as it's registered in Start: its
                // title changes with what it shows ("Inbox (12) - Gmail").
                let web_app_name = window_aumid
                    .as_deref()
                    .filter(|_| is_browser_pwa)
                    .and_then(crate::commands::shell_app_name);

                let final_name = if let Some(name) = web_app_name {
                    name
                } else if ((is_browser_host && (is_browser_pwa || window_aumid.is_none()))
                    || name == "ApplicationFrameHost"
                    || name == "SystemSettings")
                    && !title.is_empty()
                {
                    // Extract a cleaner name from the window title for host processes (PWAs, UWP apps)
                    title
                        .split(" - ")
                        .next()
                        .map(|s| s.trim())
                        .unwrap_or(&title)
                        .to_string()
                } else if name == "explorer" && title.is_empty() {
                    "File Explorer".to_string()
                } else {
                    // The Start menu name ("WhatsApp", "LocalSend") rather than
                    // the executable's ("WhatsApp.Root", "localsend_app").
                    crate::commands::app_display_name(&path, window_aumid.as_deref())
                };

                // Only avoid adding the exact same window handle (HWND) multiple times
                let already_exists = apps.iter().any(|a| a.hwnd == Some(hwnd.0 as isize));

                if !already_exists && !is_uwp_core_window {
                    // Packaged apps (Store/UWP/PWAs) and browser-installed web
                    // apps (Chrome._crx_<id>) expose their identity on the window.
                    // Using it as the path makes pinned shell-app entries match
                    // their running windows, gives the icon code an exact AUMID,
                    // and keeps a web app apart from its browser and other web apps.
                    let path = if is_uwp_frame
                        || lowercase_path.contains("\\windowsapps\\")
                        || is_browser_host
                    {
                        match window_aumid {
                            Some(aumid) if aumid.contains('!') || is_browser_pwa => aumid,
                            _ => path,
                        }
                    } else {
                        path
                    };
                    apps.push(AppInfo {
                        name: final_name,
                        path,
                        icon: None,
                        is_running: true,
                        hwnd: Some(hwnd.0 as isize),
                        executable: exe_name,
                        all_hwnds: None,
                        minimized_hwnds: Vec::new(),
                    });
                }
            } else if process_exe_name(process_id)
                .is_some_and(|exe| exe.eq_ignore_ascii_case("consent.exe"))
            {
                // A UAC prompt that Windows parked because the program asking
                // for elevation wasn't in the foreground. The taskbar shows it
                // as a flashing button; with the taskbar hidden, the dock is
                // the only place to reach it besides Alt+Tab. consent.exe runs
                // as SYSTEM, so Bloom can't open it to read its path.
                if !apps.iter().any(|a| a.hwnd == Some(hwnd.0 as isize)) {
                    let system_root =
                        std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
                    apps.push(AppInfo {
                        name: title,
                        path: format!(r"{system_root}\System32\consent.exe"),
                        icon: None,
                        is_running: true,
                        hwnd: Some(hwnd.0 as isize),
                        executable: Some("consent.exe".into()),
                        all_hwnds: None,
                        minimized_hwnds: Vec::new(),
                    });
                }
            }
        }
    }
    true.into()
}

/// The executable name of a process Bloom can't open, such as one running as
/// SYSTEM. Windows says it without giving access to the process.
unsafe fn process_exe_name(process_id: u32) -> Option<String> {
    use windows::Wdk::System::SystemInformation::{
        NtQuerySystemInformation, SYSTEM_INFORMATION_CLASS,
    };
    use windows::Win32::Foundation::UNICODE_STRING;
    const SYSTEM_PROCESS_ID_INFORMATION: SYSTEM_INFORMATION_CLASS = SYSTEM_INFORMATION_CLASS(88);
    #[repr(C)]
    struct ProcessIdInformation {
        process_id: usize,
        image: UNICODE_STRING,
    }
    // Its path as the system knows it: \Device\HarddiskVolume3\Windows\...
    let mut path = [0u16; 1024];
    let mut info = ProcessIdInformation {
        process_id: process_id as usize,
        image: UNICODE_STRING {
            Length: 0,
            MaximumLength: std::mem::size_of_val(&path) as u16,
            Buffer: windows::core::PWSTR(path.as_mut_ptr()),
        },
    };
    NtQuerySystemInformation(
        SYSTEM_PROCESS_ID_INFORMATION,
        (&raw mut info).cast(),
        std::mem::size_of::<ProcessIdInformation>() as u32,
        std::ptr::null_mut(),
    )
    .ok()
    .ok()?;
    let path = String::from_utf16_lossy(&path[..usize::from(info.image.Length) / 2]);
    let name = path.rsplit('\\').next().unwrap_or_default();
    (!name.is_empty()).then(|| name.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_a_process_from_the_process_list() {
        let own = std::env::current_exe().unwrap();
        let expected = own.file_name().unwrap().to_string_lossy().to_string();
        let found = unsafe { process_exe_name(std::process::id()) };
        assert_eq!(found.as_deref(), Some(expected.as_str()));
        // Process IDs are multiples of 4, so this one is never in use.
        assert_eq!(unsafe { process_exe_name(u32::MAX - 3) }, None);
    }
}

#[cfg(test)]
mod minimized_tests {
    use super::*;
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, WINDOW_EX_STYLE, WINDOW_STYLE, WS_MINIMIZE, WS_POPUP,
    };

    #[test]
    fn only_the_minimized_windows_are_told_apart() {
        // Never shown: being minimized is part of its style.
        let window = |style: WINDOW_STYLE| unsafe {
            let ex = WINDOW_EX_STYLE::default();
            let class = w!("STATIC");
            CreateWindowExW(ex, class, None, style, 0, 0, 9, 9, None, None, None, None).unwrap()
        };
        let (open, small) = (window(WS_POPUP), window(WS_POPUP | WS_MINIMIZE));
        let listed = [open, small].map(|hwnd| (hwnd.0 as isize, String::new()));
        assert_eq!(minimized(&listed), [small.0 as isize]);
        for hwnd in [open, small] {
            unsafe { DestroyWindow(hwnd) }.unwrap();
        }
        // Closed since it was listed.
        assert!(minimized(&listed).is_empty());
    }
}
