//! A whole Bloom in one file, for another PC or after reinstalling Windows: the
//! settings, the pinned programs, the groups, the workspaces, the icons the user
//! chose and, if asked, their notes and reminders.
//!
//! The file can come from anybody. It is looked at before anything is applied,
//! with the list of its programs on screen; what was looked at is what is applied;
//! and nothing in it is ever opened, not even to see whether a network path exists.
use crate::errors;
use crate::types::AppInfo;
use crate::workspaces::WorkspaceSpec;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Window};

const FORMAT: &str = "bloom-full-backup";
const VERSION: u32 = 1;
const MAX_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ICONS: usize = 500;

const GROUPS_KEY: &str = "bloom-dock-groups";
const PROFILES_KEY: &str = "bloom-profiles";
const PERSONAL: [&str; 2] = ["bloom-notes-text", "bloom-reminders"];

/// What stays on its PC: where it is, what was searched or copied, and what
/// says which version ran there.
fn stays_home(key: &str) -> bool {
    const KEYS: [&str; 13] = [
        "bloom-weather-city",
        "bloom-weather-lat",
        "bloom-weather-lon",
        "bloom-weather-ip-allowed",
        "bloom-first-run",
        "bloom-app-version",
        "bloom-whats-new-seen",
        // Privacy switches: a file never turns them on.
        "bloom-notch-clipboard-enabled",
        "bloom-clipboard-persist",
        "bloom-clipboard-images",
        "bloom-agent-interactive",
        "bloom-open-api-enabled",
        "bloom-scripts-enabled",
    ];
    !key.starts_with("bloom-")
        || key.starts_with("bloom-weather-cached")
        || key.ends_with("-history")
        || KEYS.contains(&key)
}

#[derive(Serialize, Deserialize, Clone, Default)]
struct Backup {
    format: String,
    version: u32,
    exported_at: String,
    settings: HashMap<String, String>,
    #[serde(default)]
    pinned_apps: Option<Vec<AppInfo>>,
    /// PNG pictures in base64, by the program they stand for.
    #[serde(default)]
    custom_icons: HashMap<String, String>,
    #[serde(default)]
    personal: HashMap<String, String>,
    /// The workspaces of `workspaces.json`. Copies made before them have none.
    #[serde(default)]
    workspaces: Option<Vec<WorkspaceSpec>>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct BackupApp {
    name: String,
    path: String,
    exists: bool,
}

#[derive(Serialize)]
pub struct BackupInspection {
    path: String,
    exported_at: String,
    settings_count: usize,
    apps: Vec<BackupApp>,
    custom_icons_count: usize,
    has_personal: bool,
}

/// The file that was looked at last, the only one that can be applied.
static INSPECTED: Mutex<Option<(String, Backup)>> = Mutex::new(None);

/// Splits the settings in what every copy has and the user's own writing.
fn split_settings(
    settings: HashMap<String, Value>,
) -> (HashMap<String, String>, HashMap<String, String>) {
    settings
        .into_iter()
        .filter(|(key, _)| !stays_home(key))
        .filter_map(|(key, value)| Some((key, value.as_str()?.to_string())))
        .partition(|(key, _)| !PERSONAL.contains(&key.as_str()))
}

fn parse(reader: impl Read) -> Result<Backup, String> {
    let mut bytes = Vec::new();
    reader
        .take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| errors::from_io(&e, "read backup"))?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("The backup is too large".into());
    }
    let mut backup: Backup =
        serde_json::from_slice(&bytes).map_err(|e| format!("Not a Bloom backup: {e}"))?;
    if backup.format != FORMAT || backup.version > VERSION {
        return Err("Not a Bloom backup, or one from a newer Bloom".into());
    }
    if backup.custom_icons.len() > MAX_ICONS {
        return Err("The backup has too many icons".into());
    }
    // The export leaves these out; a file made by hand may not have.
    backup.settings.retain(|key, _| !stays_home(key));
    for key in PERSONAL {
        backup.settings.remove(key);
    }
    backup
        .personal
        .retain(|key, _| PERSONAL.contains(&key.as_str()));
    Ok(backup)
}

// The programs inside. Pins, groups and profiles hold them, and the last two are
// JSON inside a setting.

/// Keeps the programs `keep` says yes to, everywhere they are.
fn retain_apps(backup: &mut Backup, keep: &mut dyn FnMut(&str, &str) -> bool) {
    if let Some(pins) = &mut backup.pinned_apps {
        pins.retain(|app| keep(&app.name, &app.path));
    }
    if let Some(groups) = backup.settings.get_mut(GROUPS_KEY) {
        *groups = retain_in_groups(groups, keep);
    }
    if let Some(profiles) = backup.settings.get_mut(PROFILES_KEY) {
        let mut list: Vec<Value> = serde_json::from_str(profiles).unwrap_or_default();
        for profile in &mut list {
            if let Some(pins) = profile.get_mut("pinned_apps").and_then(Value::as_array_mut) {
                retain_pins(pins, keep);
            }
            let groups = profile
                .get_mut("settings")
                .and_then(|settings| settings.get_mut(GROUPS_KEY));
            if let Some(Value::String(groups)) = groups {
                *groups = retain_in_groups(groups, keep);
            }
        }
        *profiles = Value::Array(list).to_string();
    }
    if let Some(workspaces) = &mut backup.workspaces {
        crate::workspaces::retain_apps(workspaces, keep);
    }
}

fn retain_pins(pins: &mut Vec<Value>, keep: &mut dyn FnMut(&str, &str) -> bool) {
    let text = |pin: &Value, key: &str| pin[key].as_str().unwrap_or_default().to_string();
    pins.retain(|pin| keep(&text(pin, "name"), &text(pin, "path")));
}

fn retain_in_groups(groups: &str, keep: &mut dyn FnMut(&str, &str) -> bool) -> String {
    let mut list: Vec<Value> = serde_json::from_str(groups).unwrap_or_default();
    list.retain_mut(|group| {
        // First the pins, which know the program's name.
        if let Some(pins) = group.get_mut("pins").and_then(Value::as_array_mut) {
            retain_pins(pins, keep);
        }
        let Some(apps) = group.get_mut("apps").and_then(Value::as_array_mut) else {
            return false;
        };
        apps.retain(|app| {
            let path = app.as_str().unwrap_or_default();
            keep(&name_from_path(path), path)
        });
        !apps.is_empty()
    });
    Value::Array(list).to_string()
}

fn name_from_path(path: &str) -> String {
    Path::new(path)
        .file_stem()
        .map_or_else(|| path.to_string(), |stem| stem.to_string_lossy().into())
}

fn is_network_path(path: &str) -> bool {
    let path = path.trim().replace('/', "\\");
    // `\\?\C:\…` and `\\.\…` are ruled out with them: no pin is written so.
    path.starts_with("\\\\")
}

/// Whether a program of the file is on this PC. A network path is never looked
/// at: Windows would introduce the user to whatever server the file names.
fn is_here(path: &str) -> bool {
    match path {
        "start" | "bloom-settings" => true,
        _ if is_network_path(path) => false,
        _ => crate::commands::check_launch(path).is_ok_and(|target| {
            match target.strip_prefix("shell:AppsFolder\\") {
                Some(id) => crate::commands::shell_app_name(id).is_some(),
                None => !is_network_path(&target),
            }
        }),
    }
}

fn apps_in(backup: &Backup, is_here: impl Fn(&str) -> bool) -> Vec<BackupApp> {
    let mut apps: Vec<BackupApp> = Vec::new();
    let mut seen = HashSet::new();
    retain_apps(&mut backup.clone(), &mut |name, path| {
        if !path.is_empty() && seen.insert(path.to_lowercase()) {
            apps.push(BackupApp {
                name: name.to_string(),
                path: path.to_string(),
                exists: is_here(path),
            });
        }
        true
    });
    apps
}

// The commands

fn now() -> String {
    let t = unsafe { windows::Win32::System::SystemInformation::GetSystemTime() };
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond
    )
}

fn only_settings(window: &Window) -> Result<(), String> {
    if window.label() == "settings" {
        return Ok(());
    }
    Err(errors::coded(
        errors::ACCESS_DENIED,
        "only from the Settings window",
    ))
}

fn collect(app: &AppHandle, include_personal: bool) -> Result<Backup, String> {
    let (settings, personal) = split_settings(crate::utils::settings_snapshot());
    let icons = crate::commands::custom_icon_files(app)?;
    Ok(Backup {
        format: FORMAT.into(),
        version: VERSION,
        exported_at: now(),
        settings,
        pinned_apps: crate::profiles::read_pinned(app),
        custom_icons: icons
            .into_iter()
            .take(MAX_ICONS)
            .map(|(key, png)| (key, STANDARD.encode(png)))
            .collect(),
        personal: if include_personal {
            personal
        } else {
            HashMap::new()
        },
        // A file of them that can't be read doesn't keep the rest from being saved.
        workspaces: crate::workspaces::read(app)
            .ok()
            .map(crate::workspaces::without_titles),
    })
}

/// Asks where, and saves the copy there. `None` when the user changed their mind.
#[tauri::command]
pub async fn export_full_backup(
    app: AppHandle,
    window: Window,
    include_personal: bool,
) -> Result<Option<String>, String> {
    only_settings(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_dialog::DialogExt;
        let content =
            serde_json::to_vec(&collect(&app, include_personal)?).map_err(|e| e.to_string())?;
        let picked = app
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name("bloom-backup.json")
            .add_filter("JSON", &["json"])
            .blocking_save_file();
        let Some(picked) = picked else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        crate::utils::atomic_write_file(&path, &content)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Asks which file, and says what is in it. Nothing changes yet.
#[tauri::command]
pub async fn inspect_full_backup(
    app: AppHandle,
    window: Window,
) -> Result<Option<BackupInspection>, String> {
    only_settings(&window)?;
    crate::quick_actions::with_com(move || {
        use tauri_plugin_dialog::DialogExt;
        let picked = app
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("JSON", &["json"])
            .blocking_pick_file();
        let Some(picked) = picked else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        let file = std::fs::File::open(&path).map_err(|e| errors::from_io(&e, "open backup"))?;
        let backup = parse(file)?;
        let path = path.to_string_lossy().into_owned();
        let inspection = BackupInspection {
            path: path.clone(),
            exported_at: backup.exported_at.clone(),
            settings_count: backup.settings.len(),
            apps: apps_in(&backup, is_here),
            custom_icons_count: backup.custom_icons.len(),
            has_personal: !backup.personal.is_empty(),
        };
        *INSPECTED.lock().map_err(|e| e.to_string())? = Some((path, backup));
        Ok(Some(inspection))
    })
    .await
}

/// The settings to put in place, from the ones the user has now.
fn settings_to_apply(
    mut backup: HashMap<String, String>,
    personal: HashMap<String, String>,
    current: &HashMap<String, Value>,
    include_personal: bool,
) -> HashMap<String, Value> {
    if include_personal {
        backup.extend(personal);
    }
    let mut settings: HashMap<String, Value> = backup
        .into_iter()
        .map(|(key, value)| (key, value.into()))
        .collect();
    // What the file never has, or doesn't have to replace.
    for (key, value) in current {
        if stays_home(key) || PERSONAL.contains(&key.as_str()) {
            settings.entry(key.clone()).or_insert_with(|| value.clone());
        }
    }
    settings
}

/// Puts the copy just looked at in place of what this PC has.
#[tauri::command]
pub async fn apply_full_backup(
    app: AppHandle,
    window: Window,
    path: String,
    include_personal: bool,
    skip_missing_apps: bool,
) -> Result<(), String> {
    only_settings(&window)?;
    crate::quick_actions::with_com(move || {
        let inspected = INSPECTED.lock().map_err(|e| e.to_string())?.clone();
        let mut backup = match inspected {
            Some((known, backup)) if known == path => backup,
            _ => return Err(errors::coded(errors::NOT_FOUND, "inspect the backup first")),
        };
        if skip_missing_apps {
            retain_apps(&mut backup, &mut |_, path| is_here(path));
        }
        // With a profile in effect the pins and settings are its own.
        crate::profiles::release_to_normal(&app)?;
        crate::commands::replace_settings(&app, |current| {
            settings_to_apply(backup.settings, backup.personal, current, include_personal)
        })?;
        if let Some(mut pins) = backup.pinned_apps {
            for pin in &mut pins {
                crate::profiles::forget_running(pin);
            }
            crate::commands::save_pinned_apps(app.clone(), pins)?;
        }
        if let Some(workspaces) = backup.workspaces {
            crate::workspaces::replace(&app, workspaces)?;
        }
        for (key, picture) in backup.custom_icons {
            // A picture that can't be read leaves the program with its own icon.
            if let Err(error) = crate::commands::store_custom_icon(&app, key, picture) {
                crate::diagnostics::record("backup_icon", &error);
            }
        }
        *INSPECTED.lock().map_err(|e| e.to_string())? = None;
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn map<T: serde::de::DeserializeOwned>(value: Value) -> T {
        serde_json::from_value(value).unwrap()
    }

    fn sample() -> Value {
        let pin = |name: &str, path: &str| {
            json!({ "name": name, "path": path, "icon": null, "is_running": false,
                "hwnd": null, "executable": null, "all_hwnds": null })
        };
        let groups = json!([
            { "id": "g1", "name": "Work", "apps": ["C:\\a.exe", "C:\\gone.exe"],
              "pins": [pin("A", "C:\\a.exe")] },
            { "id": "g2", "name": "Old", "apps": ["C:\\gone.exe"] }
        ]);
        let profiles = json!([{ "id": "normal", "name": "Normal",
            "pinned_apps": [pin("P", "C:\\p.exe"), pin("Gone", "C:\\gone.exe")],
            "settings": { "bloom-dock-groups": groups.to_string() }, "rules": [] }]);
        let workspace = |id: &str, programs: &[&str]| {
            let window = |exe: &&str| {
                json!({ "exe": exe, "title": "", "monitor_index": 0, "x": 0, "y": 0,
                    "width": 800, "height": 600, "maximized": false })
            };
            json!({ "id": id, "name": id, "created_at_ms": 1,
                "windows": programs.iter().map(window).collect::<Vec<_>>() })
        };
        json!({
            "workspaces": [
                workspace("both", &["C:\\a.exe", "C:\\gone.exe"]),
                workspace("old", &["C:\\gone.exe"])
            ],
            "format": FORMAT, "version": 1, "exported_at": "2026-12-28T00:00:00Z",
            "settings": {
                "bloom-scale": "1.2",
                "bloom-dock-groups": groups.to_string(),
                "bloom-profiles": profiles.to_string(),
                "bloom-clipboard-persist": "true",
                "bloom-weather-lat": "-16.5",
                "bloom-notes-text": "smuggled",
                "other": "x"
            },
            "pinned_apps": [pin("A", "C:\\a.exe"), pin("Gone", "C:\\gone.exe")],
            "personal": { "bloom-notes-text": "mine", "bloom-scale": "9" }
        })
    }

    fn parsed() -> Backup {
        parse(sample().to_string().as_bytes()).unwrap()
    }

    #[test]
    fn a_copy_leaves_private_things_at_home() {
        let (settings, personal) = split_settings(map(json!({
            "bloom-scale": "1",
            "bloom-notes-text": "note",
            "bloom-reminders": "[]",
            "bloom-weather-lat": "-16.5",
            "bloom-weather-city": "La Paz",
            "bloom-weather-ip-allowed": "true",
            "bloom-weather-cached-data": "{}",
            "bloom-search-history": "[]",
            "bloom-clipboard-history": "[]",
            "bloom-first-run": "false",
            "not-bloom": "x"
        })));
        assert_eq!(settings, map(json!({ "bloom-scale": "1" })));
        assert_eq!(
            personal,
            map(json!({ "bloom-notes-text": "note", "bloom-reminders": "[]" }))
        );
    }

    #[test]
    fn a_file_made_by_hand_gets_the_same_rules() {
        let backup = parsed();
        for key in [
            "other",
            "bloom-clipboard-persist",
            "bloom-weather-lat",
            "bloom-notes-text",
        ] {
            assert!(!backup.settings.contains_key(key), "{key}");
        }
        assert_eq!(backup.personal, map(json!({ "bloom-notes-text": "mine" })));
    }

    #[test]
    fn other_files_are_refused() {
        assert!(parse(&b"{\"bloom-scale\":\"1\"}"[..]).is_err());
        assert!(parse(&b"not json"[..]).is_err());
        let mut newer = sample();
        newer["version"] = json!(2);
        assert!(parse(newer.to_string().as_bytes()).is_err());
        assert!(parse(std::io::repeat(b' ')).is_err_and(|error| error.contains("large")));
    }

    #[test]
    fn every_program_is_listed_once_wherever_it_is() {
        let apps = apps_in(&parsed(), |path| path != "C:\\gone.exe");
        let mut listed: Vec<_> = apps
            .iter()
            .map(|app| (app.name.as_str(), app.exists))
            .collect();
        listed.sort();
        assert_eq!(listed, [("A", true), ("Gone", false), ("P", true)]);
    }

    #[test]
    fn missing_programs_can_be_left_out_everywhere() {
        let mut backup = parsed();
        retain_apps(&mut backup, &mut |_, path| path != "C:\\gone.exe");
        assert_eq!(backup.pinned_apps.as_ref().unwrap().len(), 1);
        assert!(!serde_json::to_string(&backup).unwrap().contains("gone.exe"));
        let workspaces = backup.workspaces.unwrap();
        assert_eq!(workspaces.len(), 1);
        assert_eq!(workspaces[0].windows.len(), 1);
        let groups: Vec<Value> = serde_json::from_str(&backup.settings[GROUPS_KEY]).unwrap();
        // The group left empty goes too.
        assert_eq!(groups.len(), 1);
        assert_eq!(groups[0]["apps"], json!(["C:\\a.exe"]));
        assert_eq!(groups[0]["name"], "Work");
    }

    #[test]
    fn a_network_path_is_never_looked_at() {
        for path in [
            "\\\\server\\share\\a.exe",
            "//server/share/a.exe",
            "\\\\?\\UNC\\server\\a.exe",
        ] {
            let started = std::time::Instant::now();
            assert!(!is_here(path));
            assert!(started.elapsed().as_millis() < 200);
        }
        assert!(is_here("C:\\Windows\\explorer.exe"));
        assert!(is_here("bloom-settings"));
        assert!(!is_here("C:\\bloom-no-such-program.exe"));
    }

    #[test]
    fn what_the_file_lacks_stays_as_it_was() {
        let current = map(json!({
            "bloom-notes-text": "here",
            "bloom-weather-lat": "1",
            "bloom-clipboard-persist": "false",
            "bloom-theme-blur": "3"
        }));
        let backup = parsed();
        let apply = |personal| {
            settings_to_apply(
                backup.settings.clone(),
                backup.personal.clone(),
                &current,
                personal,
            )
        };
        let without = apply(false);
        assert_eq!(without["bloom-notes-text"], "here");
        assert_eq!(without["bloom-weather-lat"], "1");
        assert_eq!(without["bloom-clipboard-persist"], "false");
        assert_eq!(without["bloom-scale"], "1.2");
        // A preference the copy didn't have goes back to its default.
        assert!(!without.contains_key("bloom-theme-blur"));
        assert_eq!(apply(true)["bloom-notes-text"], "mine");
    }

    #[test]
    fn the_date_is_one_a_page_can_read() {
        let now = now();
        assert_eq!(now.len(), 20);
        assert!(now.ends_with('Z') && now.as_bytes()[10] == b'T');
    }
}
