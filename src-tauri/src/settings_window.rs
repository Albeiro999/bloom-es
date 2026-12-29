//! A closed settings window must not keep a WebView2 renderer alive.
//! Call with_window from a worker, never a synchronous Windows event handler.
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager, Runtime, WebviewWindow, WebviewWindowBuilder};

static CREATION_LOCK: Mutex<()> = Mutex::new(());

fn settings_icon() -> Result<tauri::image::Image<'static>, String> {
    static ICON: OnceLock<Result<tauri::image::Image<'static>, String>> = OnceLock::new();
    ICON.get_or_init(|| {
        tauri::image::Image::from_bytes(include_bytes!("../../public/bloom-settings-sliders.png"))
            .map_err(|e| e.to_string())
    })
    .clone()
}

/// Use the internal launch target for our own settings HWND, never a title match.
pub fn identify_running_window(app: &mut crate::types::AppInfo, settings_hwnd: Option<isize>) {
    if settings_hwnd.is_some() && app.hwnd == settings_hwnd {
        app.path = "bloom-settings".into();
        app.name = crate::i18n::native_text("/settings/title");
        app.executable = None;
        app.icon = None;
    }
}

pub fn with_window<R: Runtime, T>(
    app: &AppHandle<R>,
    action: impl FnOnce(&WebviewWindow<R>, bool) -> T,
) -> Result<T, String> {
    // Tray clicks, dock clicks and the second-instance signal can arrive together.
    let _guard = CREATION_LOCK.lock().map_err(|e| e.to_string())?;
    if crate::state::SHUTTING_DOWN.load(std::sync::atomic::Ordering::Relaxed) {
        return Err("Bloom is shutting down".into());
    }
    if let Some(window) = app.get_webview_window("settings") {
        window
            .set_icon(settings_icon()?)
            .map_err(|e| e.to_string())?;
        return Ok(action(&window, false));
    }
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "settings")
        .ok_or_else(|| "Missing settings window template".to_string())?;
    let window = WebviewWindowBuilder::from_config(app, config)
        .map_err(|e| e.to_string())?
        .title(crate::i18n::native_text("/settings/title"))
        .icon(settings_icon()?)
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?;
    // Initialize and show while still holding the lock, so close cannot destroy
    // the window between creation and the caller's appearance/focus operations.
    Ok(action(&window, true))
}

pub fn close<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let _guard = CREATION_LOCK.lock().map_err(|e| e.to_string())?;
    destroy(app, "settings")
}

/// Takes a window away and waits until it is gone. Whoever calls keeps it from being
/// made again meanwhile.
pub(crate) fn destroy<R: Runtime>(app: &AppHandle<R>, label: &str) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(label) {
        window.destroy().map_err(|e| e.to_string())?;
        // Destruction is dispatched to the UI thread. Do not let a fast reopen
        // reuse the dying window while its label is still registered.
        let started = std::time::Instant::now();
        while app.get_webview_window(label).is_some() {
            if started.elapsed() > std::time::Duration::from_secs(5) {
                return Err(format!("The {label} window did not finish closing"));
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    #[test]
    fn running_settings_uses_its_pin_identity_without_matching_other_windows() {
        let mut settings = crate::types::AppInfo {
            name: "Bloom Settings".into(),
            path: "C:\\Apps\\bloom.exe".into(),
            icon: Some("old executable icon".into()),
            is_running: true,
            hwnd: Some(42),
            executable: Some("bloom.exe".into()),
            all_hwnds: None,
            minimized_hwnds: Vec::new(),
        };
        let mut other = settings.clone();
        other.hwnd = Some(43);
        identify_running_window(&mut other, Some(42));
        assert_eq!(other.path, "C:\\Apps\\bloom.exe");
        identify_running_window(&mut settings, Some(42));
        assert_eq!(settings.path, "bloom-settings");
        assert_eq!(settings.name, "Settings");
        assert!(settings.executable.is_none());
        assert!(settings.icon.is_none());
        assert_eq!(settings.hwnd, Some(42));
        assert!(settings.is_running);
        identify_running_window(&mut other, None);
        assert_eq!(other.path, "C:\\Apps\\bloom.exe");
    }

    #[test]
    fn settings_window_icon_has_visible_pixels_and_transparent_padding() {
        let icon = settings_icon().unwrap();
        assert!(icon.width() > 0 && icon.height() > 0);
        assert!(icon.rgba().chunks_exact(4).any(|pixel| pixel[3] == 0));
        assert!(icon.rgba().chunks_exact(4).any(|pixel| pixel[3] == 255));
    }

    #[test]
    fn closed_settings_does_not_load_a_webview_at_startup() {
        let config: tauri::Config =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let settings = config
            .app
            .windows
            .iter()
            .find(|w| w.label == "settings")
            .unwrap();
        assert!(!settings.create);
        assert!(!settings.visible);
    }

    fn get_or_create<R: Runtime>(app: &AppHandle<R>) -> (WebviewWindow<R>, bool) {
        with_window(app, |window, created| (window.clone(), created)).unwrap()
    }

    /// The tests below use real WebView2, but only about:blank windows that
    /// nobody sees, in an application profile of their own. They never open or
    /// click the user's Bloom windows.
    pub(crate) fn context(test: &str) -> tauri::Context {
        let mut context = tauri::generate_context!();
        context.config_mut().identifier = format!("com.sehaz.bloom.{test}");
        context
    }

    #[test]
    #[ignore = "real WebView2 window off the screen; run explicitly"]
    fn a_window_left_hidden_gives_memory_back_until_it_is_shown() {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, ICoreWebView2_3, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW as LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL as NORMAL,
        };
        use windows::core::Interface;
        use windows::Win32::Foundation::WPARAM;
        use windows::Win32::UI::WindowsAndMessaging::{
            SendMessageW, ShowWindow, SW_HIDE, SW_SHOWNA, WM_TIMER,
        };

        let mut context = context("hidden-memory-test");
        context.config_mut().app.windows.clear();
        let app = tauri::Builder::default()
            .any_thread()
            .setup(|app| {
                let url = tauri::WebviewUrl::External("about:blank".parse().unwrap());
                let window = tauri::WebviewWindowBuilder::new(app, "hidden", url)
                    .visible(false)
                    .focused(false)
                    .skip_taskbar(true)
                    .position(-32000.0, -32000.0)
                    .build()?;
                crate::services::save_memory_while_hidden(&window);
                Ok(())
            })
            .build(context)
            .unwrap();
        let handle = app.handle().clone();
        let worker = std::thread::spawn(move || {
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let window = loop {
                    if let Some(window) = handle.get_webview_window("hidden") {
                        break window;
                    }
                    std::thread::sleep(Duration::from_millis(10));
                };
                let hwnd = window.hwnd().unwrap();
                let level = || {
                    let (tx, rx) = std::sync::mpsc::channel();
                    window
                        .with_webview(move |webview| unsafe {
                            let core = webview.controller().CoreWebView2().unwrap();
                            let core: ICoreWebView2_19 = core.cast().unwrap();
                            let mut level = NORMAL;
                            core.MemoryUsageTargetLevel(&mut level).unwrap();
                            tx.send(level).unwrap();
                        })
                        .unwrap();
                    rx.recv_timeout(Duration::from_secs(10)).unwrap()
                };
                let becomes = |wanted| {
                    let started = Instant::now();
                    while level() != wanted {
                        assert!(started.elapsed() < Duration::from_secs(5), "{wanted:?}");
                        std::thread::sleep(Duration::from_millis(25));
                    }
                };
                // Whether the page sleeps, and its title: scripts reach it anyway.
                let page = || {
                    let (tx, rx) = std::sync::mpsc::channel();
                    window
                        .with_webview(move |webview| unsafe {
                            let core = webview.controller().CoreWebView2().unwrap();
                            let core: ICoreWebView2_3 = core.cast().unwrap();
                            let mut asleep = windows::core::BOOL(0);
                            core.IsSuspended(&mut asleep).unwrap();
                            let mut title = windows::core::PWSTR::null();
                            core.DocumentTitle(&mut title).unwrap();
                            tx.send((asleep.as_bool(), title.to_string().unwrap()))
                                .unwrap();
                        })
                        .unwrap();
                    rx.recv_timeout(Duration::from_secs(10)).unwrap()
                };
                let page_becomes = |asleep: bool, title: &str| {
                    let started = Instant::now();
                    while page() != (asleep, title.to_string()) {
                        assert!(started.elapsed() < Duration::from_secs(5), "{:?}", page());
                        std::thread::sleep(Duration::from_millis(25));
                    }
                };
                let time_is_up = || unsafe {
                    let id = WPARAM(crate::services::HIDDEN_WINDOW_ID);
                    SendMessageW(hwnd, WM_TIMER, Some(id), None);
                };
                assert_eq!(level(), NORMAL);
                for _ in 0..2 {
                    // Hidden from the start, and then hidden again.
                    time_is_up();
                    becomes(LOW);
                    window.eval("document.title = 'told'").unwrap();
                    page_becomes(true, "told");
                    // What it has to act on: awake before it hears it.
                    crate::services::wake_webview(&handle, "hidden");
                    window.eval("document.title = 'woken'").unwrap();
                    page_becomes(false, "woken");
                    time_is_up();
                    becomes(LOW);
                    let _ = unsafe { ShowWindow(hwnd, SW_SHOWNA) };
                    becomes(NORMAL);
                    page_becomes(false, "woken");
                    let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
                    assert_eq!(level(), NORMAL, "not at once");
                }
            }));
            handle.exit(0);
            result.is_ok()
        });
        assert_eq!(app.run_return(|_, _| {}), 0);
        assert!(worker.join().unwrap());
    }

    #[test]
    #[ignore = "real hidden WebView2 lifecycle; run explicitly"]
    fn settings_can_be_created_reused_destroyed_and_reopened() {
        let mut context = context("settings-lifecycle-test");
        context
            .config_mut()
            .app
            .windows
            .retain(|w| w.label == "settings");
        let config = &mut context.config_mut().app.windows[0];
        config.url = tauri::WebviewUrl::External("about:blank".parse().unwrap());
        config.visible = false;
        config.focus = false;
        let app = tauri::Builder::default()
            .any_thread()
            .setup(|app| {
                tauri::WebviewWindowBuilder::new(
                    app,
                    "test-keepalive",
                    tauri::WebviewUrl::External("about:blank".parse().unwrap()),
                )
                .visible(false)
                .focused(false)
                .build()?;
                Ok(())
            })
            .build(context)
            .unwrap();
        let handle = app.handle().clone();
        let (tx, rx) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                assert!(handle.get_webview_window("settings").is_none());
                // Closing an already closed settings window is harmless.
                close(&handle).unwrap();
                for _ in 0..3 {
                    let (first, created) = get_or_create(&handle);
                    assert!(created);
                    assert!(!first.is_visible().unwrap());
                    let (same, created_again) = get_or_create(&handle);
                    assert!(!created_again);
                    assert_eq!(first.hwnd().unwrap(), same.hwnd().unwrap());
                    assert_eq!(handle.webview_windows().len(), 2);
                    drop(first);
                    drop(same);
                    close(&handle).unwrap();
                    let started = Instant::now();
                    while handle.get_webview_window("settings").is_some() {
                        assert!(
                            started.elapsed() < Duration::from_secs(10),
                            "Settings renderer did not close"
                        );
                        std::thread::sleep(Duration::from_millis(25));
                    }
                    assert_eq!(handle.webview_windows().len(), 1);
                }

                // Simultaneous dock/tray/second-instance requests create once.
                let barrier = std::sync::Arc::new(std::sync::Barrier::new(4));
                let requests: Vec<_> = (0..4)
                    .map(|_| {
                        let handle = handle.clone();
                        let barrier = barrier.clone();
                        std::thread::spawn(move || {
                            barrier.wait();
                            with_window(&handle, |window, created| {
                                (window.hwnd().unwrap().0 as usize, created)
                            })
                            .unwrap()
                        })
                    })
                    .collect();
                let results: Vec<_> = requests.into_iter().map(|r| r.join().unwrap()).collect();
                assert_eq!(results.iter().filter(|(_, created)| *created).count(), 1);
                assert!(results.iter().all(|(hwnd, _)| *hwnd == results[0].0));

                // Either serialized ordering is valid, but the next open must
                // always yield a live window rather than a dying registered label.
                for _ in 0..3 {
                    let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
                    let close_handle = handle.clone();
                    let close_barrier = barrier.clone();
                    let closing = std::thread::spawn(move || {
                        close_barrier.wait();
                        close(&close_handle).unwrap();
                    });
                    barrier.wait();
                    with_window(&handle, |window, _| assert!(window.hwnd().is_ok())).unwrap();
                    closing.join().unwrap();
                    with_window(&handle, |window, _| assert!(window.hwnd().is_ok())).unwrap();
                    assert_eq!(handle.webview_windows().len(), 2);
                }
                close(&handle).unwrap();
            }));
            tx.send(result.is_ok()).unwrap();
            handle.exit(0);
        });
        let exit_code = app.run_return(|_, _| {});
        assert_eq!(exit_code, 0);
        worker.join().unwrap();
        assert!(
            rx.recv_timeout(Duration::from_secs(5)).unwrap(),
            "Hidden settings lifecycle failed"
        );
    }
}
