//! Automatic profiles: a named bundle of settings (and pinned apps) that
//! Bloom applies by itself, by time of day or by the app in the foreground.
//!
//! The rules are pure (`pick_profile`, `next_active`) and tested; the worker
//! only reads the clock and the foreground window and applies the result
//! through the same path as `save_setting`, so every window updates.

use crate::types::AppInfo;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// Id of the profile that holds the settings from before any other applied.
const NORMAL_ID: &str = "normal";
const PROFILES_KEY: &str = "bloom-profiles";
const ENABLED_KEY: &str = "bloom-profiles-enabled";
const ACTIVE_KEY: &str = "bloom-profile-active";
/// Full check at least this often; also whenever the foreground window changes.
const CHECK_EVERY: Duration = Duration::from_secs(15);
/// An app profile is released this long after its app stops matching.
const RELEASE_DELAY: Duration = Duration::from_secs(10);
const MAX_NAME_CHARS: usize = 40;

/// Whether the worker runs. It ends by itself when profiles are turned off.
static STARTED: AtomicBool = AtomicBool::new(false);
/// A profile chosen by hand holds until the rules pick another one than they did
/// when it was chosen. What they picked then, once the worker looks.
static HELD: Mutex<Option<Option<String>>> = Mutex::new(None);

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Rule {
    Time { from: String, to: String },
    App { exe: String },
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Profile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub settings: HashMap<String, String>,
    #[serde(default)]
    pub pinned_apps: Option<Vec<AppInfo>>,
    #[serde(default)]
    pub rules: Vec<Rule>,
}

/// "HH:MM" as minutes since midnight.
fn parse_minutes(text: &str) -> Option<u16> {
    let (h, m) = text.trim().split_once(':')?;
    let (h, m) = (h.parse::<u16>().ok()?, m.parse::<u16>().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// `from > to` crosses midnight; `from == to` is an empty range.
fn time_in_range(from: &str, to: &str, now_minutes: u16) -> bool {
    let (Some(from), Some(to)) = (parse_minutes(from), parse_minutes(to)) else {
        return false;
    };
    if from <= to {
        from <= now_minutes && now_minutes < to
    } else {
        now_minutes >= from || now_minutes < to
    }
}

/// The profile that fits now, and whether an app rule picked it. App rules
/// beat time rules; between equals the first in the list wins. `foreground`
/// holds every name of the program in front (see `program_names`).
fn pick_detail<'a>(
    profiles: &'a [Profile],
    now_minutes: u16,
    foreground: &[String],
) -> Option<(&'a str, bool)> {
    let is_in_front = |rule: &Rule| {
        matches!(rule, Rule::App { exe }
            if foreground.iter().any(|name| name.eq_ignore_ascii_case(exe.trim())))
    };
    let by_app = profiles.iter().find(|p| p.rules.iter().any(is_in_front));
    if let Some(profile) = by_app {
        return Some((profile.id.as_str(), true));
    }
    profiles
        .iter()
        .find(|p| {
            p.rules.iter().any(
                |r| matches!(r, Rule::Time { from, to } if time_in_range(from, to, now_minutes)),
            )
        })
        .map(|p| (p.id.as_str(), false))
}

/// The profile id alone. The worker uses `pick_detail`, which also tells whether
/// an app rule picked it.
#[cfg_attr(not(test), allow(dead_code))]
pub fn pick_profile<'a>(
    profiles: &'a [Profile],
    now_minutes: u16,
    foreground: &[&str],
) -> Option<&'a str> {
    let foreground: Vec<String> = foreground.iter().map(|name| name.to_string()).collect();
    pick_detail(profiles, now_minutes, &foreground).map(|(id, _)| id)
}

/// The profile that should be active. An app profile holds on for
/// `RELEASE_DELAY` after its app stops matching, so alt-tabbing does not
/// flicker; another app profile takes over at once.
fn next_active(
    profiles: &[Profile],
    active: &str,
    picked: Option<(&str, bool)>,
    unmatched_for: Duration,
) -> String {
    let target = picked.map_or(NORMAL_ID, |(id, _)| id);
    if target == active {
        return active.to_string();
    }
    let active_has_app_rule = profiles
        .iter()
        .find(|p| p.id == active)
        .is_some_and(|p| p.rules.iter().any(|r| matches!(r, Rule::App { .. })));
    let target_by_app = picked.is_some_and(|(_, by_app)| by_app);
    if active_has_app_rule && !target_by_app && unmatched_for < RELEASE_DELAY {
        return active.to_string();
    }
    target.to_string()
}

/// Keys that never travel in a profile: the profiles themselves, content the
/// user typed, per-install facts, caches, histories and internal state.
fn is_profile_key(key: &str) -> bool {
    const EXCLUDED: &[&str] = &[
        "bloom-notes-text",
        "bloom-reminders",
        "bloom-first-run",
        "bloom-app-version",
        "bloom-whats-new-seen",
        "bloom-language",
        "bloom-auto-update",
        "bloom-focus-mode",
        "bloom-notch-last-panel",
        "bloom-timer-last-duration",
        "bloom-shelf-items",
        "bloom-shelf-persist",
        "bloom-notch-clipboard-enabled",
        "bloom-clipboard-persist",
        "bloom-clipboard-images",
        "bloom-device-looks",
        "bloom-weather-city",
        "bloom-weather-lat",
        "bloom-weather-lon",
        "bloom-weather-ip-allowed",
        "bloom-search-snippets",
        "bloom-search-extra-roots",
        "bloom-search-translate",
        "bloom-search-translate-url",
        "bloom-privacy-ignored",
        "bloom-desktop-widgets",
        // Doors for others: a profile, which can come from someone else or change by
        // itself, never opens them.
        "bloom-agent-interactive",
        "bloom-open-api-enabled",
        "bloom-scripts-enabled",
    ];
    key.starts_with("bloom-")
        && !key.starts_with("bloom-profile")
        && !key.starts_with("bloom-announcement")
        && !key.starts_with("bloom-weather-cached")
        && !key.starts_with("bloom-settings-")
        && !key.ends_with("-history")
        && !EXCLUDED.contains(&key)
}

fn settings_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = crate::utils::config_dir(app).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| crate::errors::from_io(&e, "create folder"))?;
    Ok(dir.join("settings.json"))
}

fn pinned_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    crate::utils::config_dir(app)
        .ok()
        .map(|dir| dir.join("pinned_apps.json"))
}

/// The settings that belong in a profile, from the in-memory cache.
fn snapshot_settings() -> HashMap<String, String> {
    let Some(cache) = crate::state::SETTINGS_CACHE.get() else {
        return HashMap::new();
    };
    let Ok(guard) = cache.lock() else {
        return HashMap::new();
    };
    guard
        .iter()
        .filter(|(key, _)| is_profile_key(key))
        .filter_map(|(key, value)| Some((key.clone(), value.as_str()?.to_string())))
        .collect()
}

pub(crate) fn read_pinned(app: &AppHandle) -> Option<Vec<AppInfo>> {
    let content = std::fs::read_to_string(pinned_path(app)?).ok()?;
    let mut apps: Vec<AppInfo> = serde_json::from_str(&content).ok()?;
    apps.iter_mut().for_each(forget_running);
    Some(apps)
}

/// Leaves only the pin's identity: window titles, handles and icons are runtime
/// data (and titles may be private) that must not enter profiles or copies.
pub(crate) fn forget_running(app: &mut AppInfo) {
    app.hwnd = None;
    app.all_hwnds = None;
    app.minimized_hwnds.clear();
    app.is_running = false;
    app.icon = None;
}

fn setting_string(key: &str) -> Option<String> {
    let guard = crate::state::SETTINGS_CACHE.get()?.lock().ok()?;
    guard.get(key)?.as_str().map(str::to_string)
}

fn read_profiles() -> Vec<Profile> {
    setting_string(PROFILES_KEY)
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn capture(app: &AppHandle, id: String, name: String) -> Profile {
    Profile {
        id,
        name,
        settings: snapshot_settings(),
        pinned_apps: read_pinned(app),
        rules: Vec::new(),
    }
}

#[tauri::command]
pub fn save_profile_from_current(app: AppHandle, name: String) -> Result<Profile, String> {
    let name: String = name.trim().chars().take(MAX_NAME_CHARS).collect();
    if name.is_empty() {
        return Err("The profile needs a name".into());
    }
    let millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis());
    Ok(capture(&app, format!("profile-{millis:x}"), name))
}

/// Writes the changes through the same file path as `save_setting` and
/// broadcasts each one as `settings-changed`, so every window follows.
fn commit(
    app: &AppHandle,
    changes: Vec<(String, Option<serde_json::Value>)>,
) -> Result<(), String> {
    let keys: Vec<String> = changes.iter().map(|(key, _)| key.clone()).collect();
    // Same lock as save_setting, so events leave in the order files were written.
    let _save_guard = crate::commands::SAVE_COMMAND_LOCK
        .lock()
        .map_err(|e| e.to_string())?;
    let settings = crate::utils::save_settings_batch_file(&settings_path(app)?, changes)?;
    for key in &keys {
        let _ = app.emit(
            "settings-changed",
            serde_json::json!({ "key": key, "value": settings.get(key) }),
        );
        // A removed key must also leave each window's localStorage mirror.
        if !settings.contains_key(key) {
            let _ = app.emit(
                "settings-external-changed",
                serde_json::json!({ "key": key, "value": null }),
            );
        }
    }
    if keys
        .iter()
        .any(|key| crate::commands::is_monitor_setting_key(key))
    {
        crate::commands::re_register_appbars(app, &settings);
    }
    Ok(())
}

/// The settings `target` needs written, as (key, value). Keys another profile
/// sets that `target` lacks take the value from "Normal"; when "Normal" never
/// had them (default value) they are removed (`None`). Values already in place
/// are left out.
fn plan_changes(
    profiles: &[Profile],
    target: &Profile,
    current: impl Fn(&str) -> Option<String>,
) -> Vec<(String, Option<String>)> {
    let mut wanted: Vec<(String, Option<String>)> = target
        .settings
        .iter()
        .filter(|(key, _)| is_profile_key(key))
        // Back to "Normal": only restore keys some other profile manages, so
        // manual changes to unmanaged settings survive.
        .filter(|(key, _)| {
            target.id != NORMAL_ID
                || profiles
                    .iter()
                    .any(|p| p.id != NORMAL_ID && p.settings.contains_key(*key))
        })
        .map(|(key, value)| (key.clone(), Some(value.clone())))
        .collect();
    if let Some(normal) = profiles.iter().find(|p| p.id == NORMAL_ID) {
        for key in profiles
            .iter()
            .filter(|p| p.id != NORMAL_ID)
            .flat_map(|p| p.settings.keys())
            .filter(|key| is_profile_key(key) && !target.settings.contains_key(*key))
        {
            if wanted.iter().any(|(k, _)| k == key) {
                continue;
            }
            wanted.push((key.clone(), normal.settings.get(key).cloned()));
        }
    }
    wanted.retain(|(key, value)| current(key) != *value);
    wanted
}

/// Whether switching to `target` sets the pins. Every profile manages pins
/// (`None` means the Dock's default pins); back to "Normal" they are restored
/// only if another profile exists.
fn applies_pins(profiles: &[Profile], target: &Profile) -> bool {
    target.id != NORMAL_ID || profiles.iter().any(|p| p.id != NORMAL_ID)
}

/// Switches to `target`, writing only what differs from the current settings,
/// and `list` with it when the list of profiles changes too.
fn apply(
    app: &AppHandle,
    profiles: &[Profile],
    target: &Profile,
    list: Option<&serde_json::Value>,
) -> Result<(), String> {
    let mut changes: Vec<(String, Option<serde_json::Value>)> =
        plan_changes(profiles, target, setting_string)
            .into_iter()
            .map(|(key, value)| (key, value.map(serde_json::Value::String)))
            .collect();
    changes.push((
        ACTIVE_KEY.into(),
        Some(serde_json::Value::String(target.id.clone())),
    ));
    changes.extend(list.map(|list| (PROFILES_KEY.into(), Some(list.clone()))));
    commit(app, changes)?;
    if !applies_pins(profiles, target) {
        return Ok(());
    }
    if let Some(apps) = &target.pinned_apps {
        let current = read_pinned(app).and_then(|pins| serde_json::to_value(pins).ok());
        if current != serde_json::to_value(apps).ok() {
            crate::commands::save_pinned_apps(app.clone(), apps.clone())?;
            crate::monitors::emit_to_role(
                app,
                crate::monitors::WindowRole::Dock,
                "pinned-apps-changed",
                (),
            );
        }
    } else {
        // The profile was captured without a pinned_apps.json: the Dock used
        // its default pins. Deleting the file brings those back.
        if let Some(path) = pinned_path(app) {
            let _guard = crate::state::PINNED_FILE_LOCK
                .lock()
                .map_err(|e| e.to_string())?;
            match std::fs::remove_file(&path) {
                Ok(()) => {
                    crate::monitors::emit_to_role(
                        app,
                        crate::monitors::WindowRole::Dock,
                        "pinned-apps-changed",
                        (),
                    );
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(crate::errors::from_io(&e, "remove pins")),
            }
        }
    }
    Ok(())
}

/// "Normal", when the profile in effect is in the `old` list but not in `new`.
fn normal_after_delete<'a>(
    old: &'a [Profile],
    active: &str,
    new: &[Profile],
) -> Option<&'a Profile> {
    let has_active = |profiles: &[Profile]| profiles.iter().any(|p| p.id == active);
    if active == NORMAL_ID || !has_active(old) || has_active(new) {
        return None;
    }
    old.iter().find(|p| p.id == NORMAL_ID)
}

/// Saves a list that no longer has the profile in effect, going back to
/// "Normal" in the same write: once the profile is gone, nothing tells which
/// settings and pins were its own. `false` when `list` is not one of those;
/// it's then up to the caller to save it.
pub(crate) fn save_without_active(
    app: &AppHandle,
    list: &serde_json::Value,
) -> Result<bool, String> {
    let old = read_profiles();
    let active = setting_string(ACTIVE_KEY).unwrap_or_default();
    let new: Vec<Profile> = list
        .as_str()
        .and_then(|raw| serde_json::from_str(raw).ok())
        .unwrap_or_default();
    let Some(normal) = normal_after_delete(&old, &active, &new) else {
        return Ok(false);
    };
    apply(app, &old, normal, Some(list))?;
    Ok(true)
}

/// Profiles were turned off (or are about to be erased) with one in effect: go
/// back to "Normal" (or just forget the active id when there is no "Normal" to
/// return to).
pub(crate) fn release_to_normal(app: &AppHandle) -> Result<(), String> {
    match setting_string(ACTIVE_KEY) {
        Some(active) if !active.is_empty() && active != NORMAL_ID => {}
        _ => return Ok(()),
    }
    let profiles = read_profiles();
    match profiles.iter().find(|p| p.id == NORMAL_ID) {
        Some(normal) => apply(app, &profiles, normal, None),
        None => commit(app, vec![(ACTIVE_KEY.into(), None)]),
    }
}

fn now_minutes() -> u16 {
    let time = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    time.wHour * 60 + time.wMinute
}

/// The foreground window and its process id, unless it is Bloom's own.
fn foreground_window() -> Option<(isize, u32)> {
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        (pid != GetCurrentProcessId()).then_some((hwnd.0 as isize, pid))
    }
}

/// Whether the window `window` (a window handle) still exists.
fn window_exists(window: isize) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::IsWindow;
    unsafe { IsWindow(Some(HWND(window as *mut _))).as_bool() }
}

/// What a rule may call the program of a window: its file, the file of the
/// program it belongs to (Steam's window is steamwebhelper.exe's) and its id,
/// the only thing that tells one Store or web app from another.
fn program_names(window: isize, pid: u32) -> Vec<String> {
    use crate::utils;
    use windows::Win32::Foundation::{CloseHandle, HWND};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    let hwnd = HWND(window as *mut _);
    let file = unsafe { crate::commands::process_image_path(pid) };
    let owner = utils::get_window_relaunch_command(hwnd)
        .and_then(|command| utils::relaunch_executable(&command))
        .or_else(|| utils::installed_owner_of(file.as_deref()?));
    let id = utils::get_window_app_user_model_id(hwnd).or_else(|| unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let id = utils::process_app_user_model_id(process);
        let _ = CloseHandle(process);
        id
    });
    let name = |path: String| {
        let name = std::path::Path::new(&path).file_name()?;
        Some(name.to_string_lossy().into_owned())
    };
    let files = [file, owner].into_iter().flatten().filter_map(name);
    files.chain(id).collect()
}

/// Whether what the rules pick now has to wait: they already picked it when the
/// profile in effect was chosen by hand.
fn is_held(held: &mut Option<Option<String>>, picked: &str) -> bool {
    let Some(then) = held else {
        return false;
    };
    let holds = then.get_or_insert_with(|| picked.to_string()) == picked;
    if !holds {
        *held = None;
    }
    holds
}

/// The profile called `name`, in any case; "Normal" always exists.
fn id_by_name(profiles: &[Profile], name: &str) -> Option<String> {
    let name = name.trim().to_lowercase();
    profiles
        .iter()
        .find(|p| p.name.trim().to_lowercase() == name)
        .map(|p| p.id.clone())
        .or_else(|| (name == NORMAL_ID).then(|| NORMAL_ID.into()))
}

/// Switches to the profile called `name`, and leaves it until the rules pick
/// another one.
pub(crate) fn apply_by_name(app: &AppHandle, name: &str) -> Result<(), String> {
    hold(app, |profiles| {
        id_by_name(profiles, name).ok_or("There is no profile with that name".into())
    })
}

/// The same by id: a profile chosen by hand, or the one from before a rule changed
/// it. It switches by itself; the page has nothing to write first.
#[tauri::command(async)]
pub fn hold_profile(app: AppHandle, id: String) -> Result<(), String> {
    hold(&app, |profiles| {
        // "Normal" is only written down once there was another one.
        let known = id == NORMAL_ID || profiles.iter().any(|p| p.id == id);
        known
            .then(|| id.clone())
            .ok_or_else(|| crate::errors::coded(crate::errors::NOT_FOUND, &id))
    })
}

fn hold(
    app: &AppHandle,
    find: impl FnOnce(&[Profile]) -> Result<String, String>,
) -> Result<(), String> {
    if !is_on() {
        return Err("Profiles are off in Settings".into());
    }
    let profiles = read_profiles();
    let next = find(&profiles)?;
    // Held while it changes, so the worker doesn't change it back halfway.
    let mut held = HELD.lock().unwrap_or_else(PoisonError::into_inner);
    let active = setting_string(ACTIVE_KEY).unwrap_or_else(|| NORMAL_ID.into());
    if next != active {
        switch(app, profiles, &active, &next)?;
    }
    *held = Some(None);
    Ok(())
}

/// One check: picks the profile that fits and switches if it differs.
fn evaluate(
    app: &AppHandle,
    foreground: &[String],
    unmatched_since: &mut Option<Instant>,
) -> Result<(), String> {
    let mut held = HELD.lock().unwrap_or_else(PoisonError::into_inner);
    let profiles = read_profiles();
    let active = setting_string(ACTIVE_KEY).unwrap_or_else(|| NORMAL_ID.into());
    let picked = pick_detail(&profiles, now_minutes(), foreground);
    if is_held(&mut held, picked.map_or(NORMAL_ID, |(id, _)| id)) {
        *unmatched_since = None;
        return Ok(());
    }
    if picked.map_or(NORMAL_ID, |(id, _)| id) == active {
        *unmatched_since = None;
        return Ok(());
    }
    let since = *unmatched_since.get_or_insert_with(Instant::now);
    let next = next_active(&profiles, &active, picked, since.elapsed());
    if next == active {
        return Ok(());
    }
    *unmatched_since = None;
    switch(app, profiles, &active, &next)
}

fn switch(
    app: &AppHandle,
    mut profiles: Vec<Profile>,
    active: &str,
    next: &str,
) -> Result<(), String> {
    if active == NORMAL_ID {
        // Leaving the normal state: remember it as it is now, to come back to.
        let normal = capture(app, NORMAL_ID.into(), "Normal".into());
        match profiles.iter_mut().find(|p| p.id == NORMAL_ID) {
            Some(existing) => {
                existing.settings = normal.settings;
                existing.pinned_apps = normal.pinned_apps;
            }
            None => profiles.insert(0, normal),
        }
        let json = serde_json::to_string(&profiles).map_err(|e| e.to_string())?;
        commit(
            app,
            vec![(PROFILES_KEY.into(), Some(serde_json::Value::String(json)))],
        )?;
    }
    match profiles.iter().find(|p| p.id == next) {
        Some(target) => apply(app, &profiles, target, None),
        // A deleted profile was active and there is no "Normal" to go back to.
        None => commit(app, vec![(ACTIVE_KEY.into(), None)]),
    }
}

/// Runs the worker while `bloom-profiles-enabled` is on.
pub fn start(app: AppHandle) {
    // Also when off: a profile may have been left in effect.
    run_worker(&app);
    crate::utils::on_setting_change(&app, ENABLED_KEY, run_worker);
}

fn is_on() -> bool {
    setting_string(ENABLED_KEY).as_deref() == Some("true")
}

fn run_worker(app: &AppHandle) {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        // Reading a window's shell properties needs COM.
        let _com = crate::com::ComGuard::mta();
        let mut last_window = 0isize;
        let mut last_names: Vec<String> = Vec::new();
        let mut last_check: Option<Instant> = None;
        let mut unmatched_since: Option<Instant> = None;
        loop {
            std::thread::sleep(Duration::from_secs(1));
            if crate::state::SHUTTING_DOWN.load(Ordering::Relaxed) {
                continue;
            }
            if !is_on() {
                last_check = None;
                unmatched_since = None;
                *HELD.lock().unwrap_or_else(PoisonError::into_inner) = None;
                if let Err(error) = release_to_normal(&app) {
                    crate::diagnostics::record("profiles_apply_failed", &error);
                }
                STARTED.store(false, Ordering::SeqCst);
                // Turned on again meanwhile: go on, unless a new thread already did.
                if !is_on() || STARTED.swap(true, Ordering::SeqCst) {
                    break;
                }
            }
            let due = last_check.is_none_or(|at| at.elapsed() >= CHECK_EVERY);
            let mut changed = false;
            if let Some((window, pid)) = foreground_window() {
                // Again now and then: a window may get its id after it shows.
                if window != last_window || due {
                    last_window = window;
                    last_names = program_names(window, pid);
                    changed = true;
                }
            } else if last_window != 0 && !window_exists(last_window) {
                // The app closed and focus went to a Bloom window: forget it.
                last_window = 0;
                last_names.clear();
                changed = true;
            }
            if !(changed || due || unmatched_since.is_some()) {
                continue;
            }
            last_check = Some(Instant::now());
            if let Err(error) = evaluate(&app, &last_names, &mut unmatched_since) {
                crate::diagnostics::record("profiles_apply_failed", &error);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn time(from: &str, to: &str) -> Rule {
        Rule::Time {
            from: from.into(),
            to: to.into(),
        }
    }

    fn app(exe: &str) -> Rule {
        Rule::App { exe: exe.into() }
    }

    fn profile(id: &str, rules: Vec<Rule>) -> Profile {
        Profile {
            id: id.into(),
            name: id.into(),
            settings: HashMap::new(),
            pinned_apps: None,
            rules,
        }
    }

    fn at(h: u16, m: u16) -> u16 {
        h * 60 + m
    }

    #[test]
    fn a_profile_chosen_by_hand_waits_for_the_rules_to_change() {
        let mut held = None;
        assert!(!is_held(&mut held, "work"));
        held = Some(None);
        assert!(is_held(&mut held, NORMAL_ID));
        assert!(is_held(&mut held, NORMAL_ID));
        // Another rule fits now: back to the rules, for good.
        assert!(!is_held(&mut held, "work"));
        assert!(!is_held(&mut held, NORMAL_ID));
    }

    #[test]
    fn a_profile_is_found_by_its_name() {
        let profiles: Vec<Profile> =
            serde_json::from_str(r#"[{"id": "profile-1", "name": "Modo Cine"}]"#).unwrap();
        let id = |name| id_by_name(&profiles, name);
        assert_eq!(id(" modo cine ").as_deref(), Some("profile-1"));
        assert_eq!(id("Normal").as_deref(), Some(NORMAL_ID));
        assert_eq!(id("cine"), None);
    }

    #[test]
    fn pick_profile_time_inside_and_outside_the_range() {
        let profiles = [profile("work", vec![time("09:00", "17:00")])];
        assert_eq!(pick_profile(&profiles, at(12, 0), &[]), Some("work"));
        assert_eq!(pick_profile(&profiles, at(9, 0), &[]), Some("work"));
        assert_eq!(pick_profile(&profiles, at(17, 0), &[]), None);
        assert_eq!(pick_profile(&profiles, at(8, 59), &[]), None);
    }

    #[test]
    fn pick_profile_range_crossing_midnight() {
        let profiles = [profile("night", vec![time("22:00", "06:00")])];
        assert_eq!(pick_profile(&profiles, at(23, 30), &[]), Some("night"));
        assert_eq!(pick_profile(&profiles, at(5, 0), &[]), Some("night"));
        assert_eq!(pick_profile(&profiles, at(6, 0), &[]), None);
        assert_eq!(pick_profile(&profiles, at(12, 0), &[]), None);
    }

    #[test]
    fn pick_profile_app_rule_beats_time_rule() {
        let profiles = [
            profile("work", vec![time("00:00", "23:59")]),
            profile("games", vec![app("steam.exe")]),
        ];
        assert_eq!(
            pick_profile(&profiles, at(12, 0), &["steam.exe"]),
            Some("games")
        );
        assert_eq!(
            pick_profile(&profiles, at(12, 0), &["notepad.exe"]),
            Some("work")
        );
    }

    #[test]
    fn pick_profile_first_of_two_matches_wins() {
        let profiles = [
            profile("a", vec![time("08:00", "20:00")]),
            profile("b", vec![time("10:00", "12:00")]),
        ];
        assert_eq!(pick_profile(&profiles, at(11, 0), &[]), Some("a"));
        let by_app = [
            profile("a", vec![app("x.exe")]),
            profile("b", vec![app("x.exe")]),
        ];
        assert_eq!(pick_profile(&by_app, at(11, 0), &["x.exe"]), Some("a"));
    }

    #[test]
    fn pick_profile_without_match_is_none() {
        let profiles = [
            profile("work", vec![time("09:00", "17:00")]),
            profile("games", vec![app("steam.exe")]),
            profile("empty", vec![]),
        ];
        assert_eq!(pick_profile(&profiles, at(20, 0), &["notepad.exe"]), None);
        assert_eq!(pick_profile(&[], at(12, 0), &["a.exe"]), None);
    }

    #[test]
    fn pick_profile_exe_ignores_case() {
        let profiles = [profile("games", vec![app("Steam.EXE")])];
        assert_eq!(
            pick_profile(&profiles, at(1, 0), &["steam.exe"]),
            Some("games")
        );
    }

    #[test]
    fn pick_profile_knows_a_program_by_any_of_its_names() {
        let calculator = "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App";
        let profiles = [
            profile("games", vec![app("steam.exe")]),
            profile("sums", vec![app(&calculator.to_lowercase())]),
        ];
        let in_front =
            |names: &[&str]| pick_profile(&profiles, at(1, 0), names).map(str::to_string);
        // Its window is of a helper's file.
        assert_eq!(
            in_front(&["steamwebhelper.exe", "Steam.exe"]).as_deref(),
            Some("games")
        );
        // The file of a Store app's window is the same for all of them.
        assert_eq!(
            in_front(&["ApplicationFrameHost.exe", calculator]).as_deref(),
            Some("sums")
        );
        assert_eq!(in_front(&["ApplicationFrameHost.exe", "Other!App"]), None);
    }

    #[test]
    fn pick_profile_ignores_invalid_or_empty_ranges() {
        let profiles = [
            profile("bad", vec![time("25:00", "26:00")]),
            profile("same", vec![time("10:00", "10:00")]),
        ];
        assert_eq!(pick_profile(&profiles, at(10, 0), &[]), None);
    }

    #[test]
    fn next_active_holds_an_app_profile_for_ten_seconds() {
        let profiles = [profile("games", vec![app("steam.exe")])];
        let held = next_active(&profiles, "games", None, Duration::from_secs(9));
        assert_eq!(held, "games");
        let released = next_active(&profiles, "games", None, Duration::from_secs(10));
        assert_eq!(released, NORMAL_ID);
    }

    #[test]
    fn next_active_switches_at_once_without_an_app_profile_or_to_another_app() {
        let profiles = [
            profile("work", vec![time("09:00", "17:00")]),
            profile("games", vec![app("steam.exe")]),
            profile("video", vec![app("vlc.exe")]),
        ];
        assert_eq!(
            next_active(&profiles, "work", Some(("games", true)), Duration::ZERO),
            "games"
        );
        assert_eq!(
            next_active(&profiles, "games", Some(("video", true)), Duration::ZERO),
            "video"
        );
        assert_eq!(
            next_active(&profiles, "work", None, Duration::ZERO),
            NORMAL_ID
        );
    }

    #[test]
    fn profile_keys_leave_out_what_must_not_travel() {
        for key in [
            "bloom-profiles",
            "bloom-profiles-enabled",
            "bloom-profile-active",
            "bloom-notes-text",
            "bloom-reminders",
            "bloom-first-run",
            "bloom-app-version",
            "bloom-whats-new-seen",
            "bloom-clipboard-history",
            "bloom-search-history",
            "bloom-language",
            "bloom-weather-cached-temp",
            "bloom-shelf-items",
            "bloom-notch-last-panel",
            "bloom-notch-clipboard-enabled",
            "bloom-clipboard-persist",
            "bloom-shelf-persist",
            "other-key",
        ] {
            assert!(!is_profile_key(key), "{key}");
        }
        for key in [
            "bloom-dock-mode",
            "bloom-theme-color",
            "bloom-scale",
            "bloom-notch-glow",
        ] {
            assert!(is_profile_key(key), "{key}");
        }
    }

    fn with_settings(id: &str, pairs: &[(&str, &str)]) -> Profile {
        let mut p = profile(id, vec![]);
        for (k, v) in pairs {
            p.settings.insert(k.to_string(), v.to_string());
        }
        p
    }

    #[test]
    fn plan_changes_takes_missing_keys_from_normal_and_removes_what_normal_lacks() {
        let normal = with_settings(NORMAL_ID, &[("bloom-dock-mode", "smart")]);
        let work = with_settings(
            "work",
            &[("bloom-dock-mode", "fixed"), ("bloom-scale", "2")],
        );
        let games = with_settings("games", &[]);
        let profiles = [normal, work, games.clone()];
        let planned = plan_changes(&profiles, &games, |_| None);
        // bloom-dock-mode comes back from Normal; bloom-scale is not in Normal,
        // so it is removed (back to its default) when it is currently set.
        let mut expected = vec![
            ("bloom-dock-mode".to_string(), Some("smart".to_string())),
            ("bloom-scale".to_string(), None),
        ];
        let mut planned_sorted = plan_changes(&profiles, &games, |key| {
            (key == "bloom-scale").then(|| "2".to_string())
        });
        planned_sorted.sort();
        expected.sort();
        assert_eq!(planned_sorted, expected);
        // Not set now: nothing to remove.
        assert_eq!(
            planned,
            vec![("bloom-dock-mode".to_string(), Some("smart".to_string()))]
        );
    }

    #[test]
    fn plan_changes_to_normal_only_restores_keys_other_profiles_manage() {
        let normal = with_settings(
            NORMAL_ID,
            &[("bloom-dock-mode", "smart"), ("bloom-theme-color", "red")],
        );
        let work = with_settings("work", &[("bloom-dock-mode", "fixed")]);
        let profiles = [normal.clone(), work];
        let planned = plan_changes(&profiles, &normal, |_| None);
        assert_eq!(
            planned,
            vec![("bloom-dock-mode".to_string(), Some("smart".to_string()))]
        );
    }

    #[test]
    fn plan_changes_skips_values_already_in_place() {
        let target = with_settings(
            "work",
            &[("bloom-dock-mode", "fixed"), ("bloom-scale", "2")],
        );
        let planned = plan_changes(std::slice::from_ref(&target), &target, |key| {
            (key == "bloom-scale").then(|| "2".to_string())
        });
        assert_eq!(
            planned,
            vec![("bloom-dock-mode".to_string(), Some("fixed".to_string()))]
        );
    }

    #[test]
    fn deleting_the_profile_in_effect_puts_normal_back() {
        let normal = with_settings(NORMAL_ID, &[("bloom-dock-mode", "smart")]);
        let work = with_settings(
            "work",
            &[("bloom-dock-mode", "fixed"), ("bloom-scale", "2")],
        );
        let only_normal = std::slice::from_ref(&normal);
        let old = [normal.clone(), work.clone()];

        let target = normal_after_delete(&old, "work", only_normal).unwrap();
        let mut planned = plan_changes(&old, target, |key| work.settings.get(key).cloned());
        planned.sort();
        assert_eq!(
            planned,
            vec![
                ("bloom-dock-mode".to_string(), Some("smart".to_string())),
                ("bloom-scale".to_string(), None),
            ]
        );
        assert!(applies_pins(&old, target));

        // Any other save of the list leaves the settings alone.
        assert!(normal_after_delete(&old, "work", &old).is_none());
        assert!(normal_after_delete(&old, NORMAL_ID, only_normal).is_none());
        assert!(normal_after_delete(&old, "", only_normal).is_none());
        // Without a "Normal" there is nothing to go back to.
        assert!(normal_after_delete(std::slice::from_ref(&work), "work", &[]).is_none());
    }

    #[test]
    fn pins_follow_every_profile_but_normal_alone_leaves_them() {
        let normal = profile(NORMAL_ID, vec![]);
        let work = profile("work", vec![]);
        assert!(!applies_pins(std::slice::from_ref(&normal), &normal));
        let profiles = [normal.clone(), work.clone()];
        // `work` has no pins captured: it still takes over (default pins).
        assert!(applies_pins(&profiles, &work));
        assert!(applies_pins(&profiles, &normal));
    }

    #[test]
    fn rules_round_trip_as_json() {
        let json = r#"[{"id":"g","name":"G","settings":{"bloom-dock-mode":"fixed"},"pinned_apps":null,"rules":[{"kind":"time","from":"22:00","to":"06:00"},{"kind":"app","exe":"steam.exe"}]}]"#;
        let profiles: Vec<Profile> = serde_json::from_str(json).unwrap();
        assert_eq!(profiles[0].rules.len(), 2);
        assert!(matches!(&profiles[0].rules[1], Rule::App { exe } if exe == "steam.exe"));
        assert_eq!(serde_json::to_string(&profiles).unwrap(), json);
    }
}
