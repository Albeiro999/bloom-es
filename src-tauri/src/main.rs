#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent_alerts;
mod alt_tab;
mod assets;
mod audio_pro;
mod backdrop;
mod backup;
mod battery;
mod bluetooth;
mod bookmarks;
mod buds;
mod calendar_ics;
mod captures;
mod cli;
mod clipboard_history;
mod color_picker;
mod com;
mod commands;
mod ddc;
mod desktop_widgets;
mod diagnostics;
mod dock_drop;
mod dock_extras;
mod download_sources;
mod dwm_thumb;
mod errors;
mod everything;
mod geometry;
mod hud_service;
mod i18n;
mod icon_packs;
mod jack;
mod jump_list;
mod keyboard_layout;
mod launcher;
mod live_activities;
mod local_http;
mod media_session;
mod minimize;
mod monitors;
mod network;
mod night_light;
mod notifications;
mod obs;
mod onboarding;
mod open_api;
mod pinned;
mod privacy_watch;
mod processes;
mod profiles;
mod quick_actions;
mod script_commands;
mod services;
mod settings_window;
mod share_sheet;
mod shelf;
mod shelf_actions;
mod shelf_preview;
mod startup;
mod state;
mod system;
mod taskbar_pins;
mod touch;
mod transfers;
mod translate;
mod tray;
mod types;
mod updater;
mod usb;
mod utils;
mod virtual_desktops;
mod voice_memo;
mod wallpaper;
mod weather;
mod wifi;
mod window_region;
mod window_snap;
mod window_tracker;
mod workspaces;

use std::sync::atomic::Ordering;
use tauri::Manager;
use windows::core::BOOL;
use windows::Win32::System::Console::SetConsoleCtrlHandler;
use windows::Win32::System::Console::{CTRL_BREAK_EVENT, CTRL_CLOSE_EVENT, CTRL_C_EVENT};

use crate::commands::*;
use crate::services::*;
use crate::state::*;
use crate::utils::*;

unsafe extern "system" fn ctrl_handler(ctrl_type: u32) -> BOOL {
    if ctrl_type == CTRL_C_EVENT || ctrl_type == CTRL_BREAK_EVENT || ctrl_type == CTRL_CLOSE_EVENT {
        SHUTTING_DOWN.store(true, Ordering::Relaxed);
        let _ = flush_settings_now();
        window_snap::restore_windows();
        crate::utils::release_recorded_appbars_native();
        set_taskbar_visibility(true, true);
        NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
        set_native_osd_suppressed(false);
    }
    BOOL(0)
}

fn main() {
    let mut args = std::env::args_os();
    match args.nth(1).as_deref() {
        Some(mode) if mode == std::ffi::OsStr::new("--taskbar-watchdog") => {
            if let (Some(pid), Some(marker)) = (args.next(), args.next()) {
                if let Ok(pid) = pid.to_string_lossy().parse::<u32>() {
                    utils::run_taskbar_watchdog(pid, marker.into());
                }
            }
            return;
        }
        Some(mode) if mode == std::ffi::OsStr::new("--watchdog-spawner") => {
            if let (Some(pid), Some(marker)) = (args.next(), args.next()) {
                if let Ok(pid) = pid.to_string_lossy().parse::<u32>() {
                    utils::spawn_detached_watchdog(pid, marker.into());
                }
            }
            return;
        }
        Some(mode) if mode == "--agent-hook" || mode == "--agent-ask" => {
            let agent = args.next().unwrap_or_default();
            agent_alerts::run_agent_hook(&agent.to_string_lossy(), mode == "--agent-ask");
            return;
        }
        _ => {}
    }
    if let Some(code) = cli::run(std::env::args_os().skip(1)) {
        std::process::exit(code);
    }
    if let Some(dir) = utils::portable_dir() {
        // The interface keeps things of its own (localStorage) with WebView2.
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", dir);
    }
    unsafe {
        let _ = SetConsoleCtrlHandler(Some(ctrl_handler), true);
    }

    // Single-instance enforcement
    unsafe {
        use windows::Win32::Foundation::{CloseHandle, GetLastError};
        use windows::Win32::System::Threading::{
            CreateEventW, CreateMutexW, OpenEventW, SetEvent, SYNCHRONIZATION_ACCESS_RIGHTS,
        };

        let mutex_name: Vec<u16> = "BloomSingleInstance"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let event_name: Vec<u16> = "BloomOpenSettings"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();

        let h_mutex = CreateMutexW(None, true, windows::core::PCWSTR(mutex_name.as_ptr())).ok();
        let err = GetLastError();

        if err.0 == 183 {
            // Another instance is already running — signal it to open settings
            if let Ok(h_event) = OpenEventW(
                SYNCHRONIZATION_ACCESS_RIGHTS(0x00100002),
                false,
                windows::core::PCWSTR(event_name.as_ptr()),
            ) {
                let _ = SetEvent(h_event);
                let _ = CloseHandle(h_event);
            }
            if let Some(h) = h_mutex {
                let _ = CloseHandle(h);
            }
            return;
        }

        if let Ok(h_event) = CreateEventW(
            None,
            false,
            false,
            windows::core::PCWSTR(event_name.as_ptr()),
        ) {
            let _ = SINGLE_INSTANCE_EVENT_HANDLE.set(h_event.0 as isize);
        }
        if let Some(h) = h_mutex {
            let _ = SINGLE_INSTANCE_MUTEX_HANDLE.set(h.0 as isize);
        }
    }

    diagnostics::initialize();
    setup_brightness_worker();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_drag::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(startup::Startup::new())
        .register_asynchronous_uri_scheme_protocol(assets::SCHEME, |context, request, responder| {
            assets::serve(context.app_handle(), request, responder)
        })
        .invoke_handler(tauri::generate_handler![
            agent_alerts::agent_alert_status,
            agent_alerts::configure_agent_alert,
            agent_alerts::test_agent_alert,
            agent_alerts::agent_alerts_quiet,
            hide_native_osd,
            open_settings_window,
            close_settings_window,
            monitors::get_monitors,
            monitors::get_window_monitor,
            open_wifi_settings,
            open_sound_settings,
            open_notification_center,
            open_system_tray,
            set_ignore_cursor_events,
            set_window_height,
            resize_settings_window,
            hide_overlay,
            set_splash_fullscreen,
            onboarding::get_onboarding_completed,
            onboarding::complete_onboarding,
            onboarding::open_onboarding,
            onboarding::set_onboarding_active,
            sync_overlay_position,
            media_play_pause,
            media_next,
            media_previous,
            media_seek,
            media_select,
            open_media_source_app,
            get_media_source_icon,
            init_dock,
            toggle_dock,
            change_dock_mode,
            change_notch_mode,
            sync_appbar,
            open_app,
            launch_new_instance,
            update_dock_rect,
            update_notch_rect,
            window_region::set_window_region,
            set_dock_hovered,
            set_dock_popup_active,
            set_dock_keyboard_focus,
            set_notch_hovered,
            set_notch_visible,
            setup_shelf_drop,
            shelf_thumbnail,
            shelf_drag_icon,
            shelf_prune,
            shelf_open,
            shelf_actions::shelf_zip_files,
            shelf_actions::shelf_convert_image,
            shelf_actions::shelf_file_hash,
            shelf_actions::shelf_file_base64,
            get_active_windows,
            get_active_window_hwnd,
            launch_app_as_admin,
            close_single_window,
            commands::hide_notch_for_capture,
            get_tray_apps,
            show_tray_context_menu,
            activate_tray_icon,
            open_system_action,
            get_app_icon,
            get_installed_apps,
            refresh_installed_apps,
            save_pinned_apps,
            load_pinned_apps,
            dock_drop::setup_dock_drop,
            dock_drop::dock_pins_for_dropped,
            dock_drop::raise_window_for_drag,
            dock_drop::open_files_with_app,
            refresh_pinned_apps,
            clear_icon_cache,
            assets::asset_data_url,
            set_custom_icon,
            remove_custom_icon,
            get_custom_icons,
            set_menu_open,
            focus_window,
            focus_app_windows,
            get_window_titles,
            close_window,
            window_snap::snap_window,
            window_snap::toggle_always_on_top,
            window_snap::set_window_opacity,
            minimize::minimize_window_with_capture,
            workspaces::list_workspaces,
            workspaces::capture_workspace,
            workspaces::launch_workspace,
            workspaces::delete_workspace,
            virtual_desktops::get_virtual_desktops,
            virtual_desktops::switch_virtual_desktop,
            color_picker::capture_pixel_grid,
            processes::get_top_processes,
            processes::kill_process_tree,
            quit_bloom,
            restart_bloom,
            get_volume,
            get_volume_state,
            get_brightness,
            set_volume,
            set_volume_muted,
            get_audio_sessions,
            set_app_volume,
            set_app_mute,
            audio_pro::get_audio_meters,
            audio_pro::set_app_muted,
            audio_pro::set_app_audio_output,
            set_volume_mixer_rect,
            clear_volume_mixer_rect,
            save_setting,
            save_settings_batch,
            diagnostics::recent_events,
            i18n::set_tray_language,
            load_settings,
            settings_file_readable,
            capture_window_thumbnail,
            get_wifi_status,
            set_wifi_state,
            get_bluetooth_state,
            set_bluetooth_state,
            open_bluetooth_settings,
            open_airplane_mode_settings,
            set_brightness,
            ddc::get_brightness_capabilities,
            ddc::set_monitor_brightness,
            ddc::set_monitor_contrast,
            ddc::set_monitor_input,
            get_battery_saver_state,
            open_battery_saver_settings,
            battery::get_battery_details,
            get_system_accent_color,
            wallpaper::get_wallpaper_color,
            wallpaper::get_wallpaper_palette,
            backdrop::apply_window_backdrop,
            get_cpu_usage,
            get_ram_usage,
            get_disk_space,
            get_network_speed,
            system::get_system_snapshot,
            export_settings_to_file,
            import_settings_from_file,
            reset_settings,
            updater::check_for_updates,
            updater::install_update,
            updater::get_update_state,
            dock_extras::get_dock_extras,
            dock_extras::open_dock_extra,
            dock_extras::eject_dock_extra,
            dock_extras::empty_recycle_bin,
            clipboard_history::paste_text,
            clipboard_history::copy_clipboard_image,
            clipboard_history::load_clipboard_history,
            clipboard_history::save_clipboard_history,
            clipboard_history::load_clipboard_rich_history,
            clipboard_history::save_clipboard_rich_history,
            profiles::save_profile_from_current,
            profiles::hold_profile,
            dock_extras::get_dock_drives,
            dock_extras::list_folder_entries,
            wifi::wifi_list_networks,
            wifi::wifi_scan,
            wifi::wifi_connect,
            wifi::wifi_disconnect,
            wifi::wifi_forget,
            wifi::wifi_open_settings,
            bluetooth::bluetooth_list_devices,
            bluetooth::bluetooth_set_connected,
            bluetooth::bluetooth_discovery,
            bluetooth::bluetooth_pair,
            bluetooth::bluetooth_pairing_respond,
            bluetooth::bluetooth_unpair,
            bluetooth::bluetooth_refresh_buds,
            usb::usb_list_devices,
            jack::jack_list_devices,
            launcher::apply_search_hotkey,
            launcher::search_focus,
            launcher::search_files,
            launcher::reveal_path,
            bookmarks::get_browser_bookmarks,
            privacy_watch::get_privacy_use,
            quick_actions::get_quick_state,
            quick_actions::set_mic_muted,
            quick_actions::list_audio_inputs,
            quick_actions::set_mic_volume,
            quick_actions::set_keep_awake,
            quick_actions::set_windows_dark_mode,
            night_light::set_night_light,
            quick_actions::start_screenshot,
            quick_actions::lock_windows,
            quick_actions::get_audio_outputs,
            quick_actions::set_audio_output,
            quick_actions::set_audio_input,
            quick_actions::user_is_here,
            quick_actions::power_action,
            quick_actions::hung_window,
            quick_actions::end_hung_program,
            quick_actions::terminate_app_windows,
            quick_actions::toggle_desktop,
            captures::ocr_image,
            captures::clean_captures,
            captures::save_annotated_capture,
            pinned::open_pinned_capture,
            shelf_preview::quick_look_file,
            share_sheet::share_shelf_files,
            voice_memo::save_voice_memo,
            calendar_ics::set_ics_calendar_urls,
            calendar_ics::get_ics_calendar_urls,
            calendar_ics::get_calendar_events,
            calendar_ics::refresh_calendar_ics,
            notifications::set_app_notifications_enabled,
            icon_packs::preview_icon_pack,
            icon_packs::apply_icon_pack,
            icon_packs::restore_icon_pack_backup,
            jump_list::get_jump_list,
            jump_list::launch_jump_list_item,
            dwm_thumb::register_live_thumbnail,
            dwm_thumb::update_live_thumbnail,
            dwm_thumb::unregister_live_thumbnail,
            dwm_thumb::clear_live_thumbnails,
            keyboard_layout::get_keyboard_layout,
            keyboard_layout::cycle_keyboard_layout,
            system::get_system_locale_defaults,
            weather::fetch_weather_met_norway,
            network::get_network_status,
            monitors::set_hide_from_capture,
            battery::get_battery_saver_active,
            backup::export_full_backup,
            backup::inspect_full_backup,
            backup::apply_full_backup,
            live_activities::get_live_activities,
            live_activities::respond_live_activity_action,
            everything::is_everything_available,
            everything::search_everything,
            open_api::get_open_api_info,
            open_api::rotate_open_api_token,
            open_api::get_bloom_cards,
            script_commands::list_script_commands,
            script_commands::run_script_command,
            script_commands::install_script_command,
            script_commands::open_scripts_folder,
            desktop_widgets::open_desktop_widgets,
            desktop_widgets::close_desktop_widgets,
            desktop_widgets::sync_desktop_widgets,
            touch::is_tablet_mode,
            translate::translate_text
        ])
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                resend_overlap_for_new_page();
                if monitors::role_of_label(webview.label()) == Some(monitors::WindowRole::Notch) {
                    resend_media_for_new_page();
                    shelf::page_loaded();
                }
            }
        })
        .setup(|app| {
            init_taskbar_marker(app.handle());
            // Always keep a detached watchdog alive for the whole session so a
            // force-killed Bloom still releases AppBars and restores the taskbar.
            let _ = start_taskbar_watchdog();
            // Remove stale AppBar reservations from a previous process that
            // exited without unregistering them (crash, dev rebuild, taskkill).
            crate::utils::recover_stale_appbars();
            agent_alerts::setup(app.handle());
            startup::follow_program(app.handle().clone());
            transfers::setup(app.handle().clone());
            privacy_watch::setup(app.handle().clone());
            // Crash-recovery: if a previous session was force-killed while the native
            // taskbar was hidden, restore it now. Runs before the frontend re-hides it
            // (init_dock fires after a delay), so the flag must be removed first.
            if taskbar_marker_exists() {
                restore_taskbar_after_crash();
                NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
            }

            // Update check on startup (non-blocking). Always runs so the UI can
            // show an update badge; auto-install only happens when the user
            // enabled it and the release has aged past the rollout gate.
            {
                let app_handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    updater::run_startup_check(app_handle).await;
                });
            }

            // Attach handlers to the base windows from tauri.conf.json, then
            // bind them to their displays and build any additional windows the
            // saved monitor selection needs on other displays.
            if let Some(window) = app.get_webview_window("main") {
                monitors::attach_existing_window(
                    app.handle(),
                    &window,
                    monitors::WindowRole::Notch,
                );
            }
            if let Some(dock_win) = app.get_webview_window("dock") {
                monitors::attach_existing_window(
                    app.handle(),
                    &dock_win,
                    monitors::WindowRole::Dock,
                );
            }
            if let Some(ov_win) = app.get_webview_window("overlay") {
                // Layered from the start, like the notch and dock (see
                // set_click_through): the overlay has a window region too.
                monitors::attach_existing_window(
                    app.handle(),
                    &ov_win,
                    monitors::WindowRole::Overlay,
                );
                // On Windows, set_position doesn't take effect on a window
                // that has never been shown. Show it once to register it with
                // the compositor, then hide immediately.
                let _ = ov_win.show();
                let _ = ov_win.hide();
            }
            monitors::initialize_monitor_windows(app.handle());
            sync_overlays(app.handle());

            watch_webview_processes(app.handle());
            setup_mouse_hook(app.handle().clone());
            setup_display_change_monitor(app.handle().clone());
            setup_window_change_hook(app.handle().clone());
            {
                let _ = crate::state::THUMBNAIL_CACHE
                    .set(std::sync::Mutex::new(std::collections::HashMap::new()));
                let _ = crate::state::FOCUS_TIMESTAMPS
                    .set(std::sync::Mutex::new(std::collections::HashMap::new()));
                // Initialize before the scan so its results are actually stored.
                let _ = crate::state::INSTALLED_APPS_CACHE.set(std::sync::Mutex::new(Vec::new()));
            }
            setup_thumbnail_capture(app.handle().clone());
            trigger_app_scan();
            let tx = setup_system_worker(app.handle().clone());
            let _ = COMMAND_SENDER.set(tx.clone());
            setup_audio_visualization(app.handle().clone());
            setup_settings_watcher(app.handle().clone());
            diagnostics::record("services_ready", "hooks and settings watcher initialized");
            wifi::setup_wifi_notifications(app.handle().clone());
            bluetooth::setup_bluetooth_notifications(app.handle().clone());
            usb::setup_usb_notifications(app.handle().clone());
            clipboard_history::start(app.handle().clone());
            calendar_ics::start(app.handle().clone());
            profiles::start(app.handle().clone());
            jack::setup_jack_notifications(app.handle().clone());
            network::start(app.handle().clone());
            battery::start(app.handle().clone());
            keyboard_layout::start(app.handle().clone());
            cli::start(app.handle().clone());
            open_api::start(app.handle().clone());
            live_activities::start(app.handle());
            desktop_widgets::start(app.handle());
            touch::start(app.handle());

            // Listen for second-instance signal to open settings
            if let Some(&h_event) = SINGLE_INSTANCE_EVENT_HANDLE.get() {
                if h_event != 0 {
                    let app_handle = app.handle().clone();
                    std::thread::spawn(move || {
                        use windows::Win32::Foundation::{HANDLE, WAIT_OBJECT_0};
                        use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
                        let h_event = HANDLE(h_event as *mut _);
                        loop {
                            let result = unsafe { WaitForSingleObject(h_event, INFINITE) };
                            if result != WAIT_OBJECT_0 {
                                // The handle was closed during shutdown/restart:
                                // stop instead of spinning on WAIT_FAILED.
                                break;
                            }
                            crate::commands::open_settings_window(app_handle.clone());
                        }
                    });
                }
            }

            {
                use tauri::menu::{Menu, MenuItem};
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
                let quit_item = MenuItem::with_id(app, "quit", "Quit Bloom", true, None::<&str>)?;
                let restart_item =
                    MenuItem::with_id(app, "restart", "Restart Bloom", true, None::<&str>)?;
                let settings_item =
                    MenuItem::with_id(app, "settings", "Open Settings", true, None::<&str>)?;
                let menu = Menu::with_items(app, &[&settings_item, &restart_item, &quit_item])?;
                app.manage(i18n::TrayMessages {
                    settings: settings_item,
                    restart: restart_item,
                    quit: quit_item,
                });
                let locale = get_setting_str(app.handle(), "bloom-language").unwrap_or_default();
                let _ = i18n::set_tray_language(app.handle().clone(), locale);
                let ah = app.handle().clone();
                TrayIconBuilder::new()
                    .icon(app.default_window_icon().unwrap().clone())
                    .tooltip("Bloom")
                    .menu(&menu)
                    .on_menu_event(move |_, event| match event.id().as_ref() {
                        "quit" => {
                            diagnostics::record("shutdown", "source=tray");
                            SHUTTING_DOWN.store(true, Ordering::Relaxed);
                            crate::commands::release_appbars(&ah);
                            set_taskbar_visibility(true, true);
                            NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
                            set_native_osd_suppressed(false);

                            ah.exit(0);
                        }
                        "restart" => {
                            diagnostics::record("restart", "source=tray");
                            let _ = flush_settings_now();
                            SHUTTING_DOWN.store(true, Ordering::Relaxed);
                            crate::commands::release_appbars(&ah);
                            if let Some(w) = ah.get_webview_window("settings") {
                                let _ = w.destroy();
                            }
                            set_taskbar_visibility(true, true);
                            NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
                            set_native_osd_suppressed(false);
                            close_single_instance_handles();

                            ah.restart();
                        }
                        "settings" => {
                            crate::commands::open_settings_window(ah.clone());
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            crate::commands::open_settings_window(tray.app_handle().clone());
                        }
                    })
                    .build(app)?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");
    // Before run() opens the windows. Their pages call commands as soon as they
    // load, which is before the setup hook: a setting read then has to be there.
    if let Err(error) = onboarding::initialize(app.handle()) {
        diagnostics::record("onboarding_state", &error);
    }
    init_settings_cache(app.handle());
    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            diagnostics::record("exit", "releasing AppBars and restoring native taskbar");
            let _ = flush_settings_now();
            // Windows shutdown reaches here without the tray's quit path; a
            // WebView2 failure now must not relaunch Bloom.
            SHUTTING_DOWN.store(true, Ordering::Relaxed);
            crate::commands::release_appbars(app_handle);
            set_taskbar_visibility(true, true);
            NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
            set_native_osd_suppressed(false);
            stop_display_change_monitor();
        }
    });
}
