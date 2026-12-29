//! A folder of icons the user chose, given to their programs by file name,
//! with a way back.
use crate::commands::{get_cache_key, get_custom_icons_dir, sanitize_filename};
use crate::errors::{self, ACCESS_DENIED};
use crate::state::INSTALLED_APPS_CACHE;
use crate::types::AppInfo;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use tauri::AppHandle;

const MAX_FILES: usize = 2000;
const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_KEY_CHARS: usize = 1024;
/// Sizes and words icon files carry after the program's name.
const NAME_SUFFIXES: &[&str] = &[
    "16", "24", "32", "48", "64", "96", "128", "256", "512", "1024", "icon", "logo",
];
/// Web apps run from these too, so the executable alone doesn't say which
/// program it is.
const BROWSERS: &[&str] = &["chrome", "msedge", "brave", "vivaldi", "firefox", "opera"];

/// The files of the last preview: a page can't name any other one.
static PREVIEWED: Mutex<Option<HashSet<String>>> = Mutex::new(None);
/// The icons' manifest is read and written back: one change at a time.
static CHANGING: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize)]
pub struct IconPackMatch {
    pub file_path: String,
    pub file_name: String,
    /// The icon's key (`get_cache_key`), as in `get_custom_icons`; it comes
    /// back as `IconPackEntry::app_key`.
    pub matched_app: Option<String>,
    pub already_custom: bool,
}

#[derive(Deserialize)]
pub struct IconPackEntry {
    pub app_key: String,
    pub file_path: String,
}

#[derive(Serialize, Deserialize)]
struct BackupEntry {
    key: String,
    had_icon: bool,
}

fn icon_name(key: &str) -> String {
    format!("{}.png", sanitize_filename(key))
}

/// Lowercase, with any run of separators as one space.
fn normalize(name: &str) -> String {
    name.to_lowercase()
        .split(|c: char| c.is_whitespace() || matches!(c, '-' | '_' | '.'))
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn is_size(word: &str) -> bool {
    let number = |n: &str| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit());
    NAME_SUFFIXES.contains(&word)
        || word
            .split_once('x')
            .is_some_and(|(w, h)| number(w) && number(h))
}

/// A file's name without what says its size: `chrome-256x256@2x` is `chrome`.
fn file_words(stem: &str) -> String {
    let stem = match stem.rsplit_once('@') {
        Some((name, scale)) if scale.ends_with(['x', 'X']) => name,
        _ => stem,
    };
    let mut name = normalize(stem);
    while let Some((rest, last)) = name.rsplit_once(' ') {
        if !is_size(last) {
            break;
        }
        let length = rest.len();
        name.truncate(length);
    }
    name
}

fn has_words(text: &str, words: &str) -> bool {
    format!(" {text} ").contains(&format!(" {words} "))
}

/// How well a file's name fits a program, lower being better.
fn rank(file: &str, name: &str, path: &str) -> Option<u8> {
    let name = normalize(name);
    let joined = file.replace(' ', "");
    if file.is_empty() {
        return None;
    }
    if name == file {
        return Some(0);
    }
    if name.replace(' ', "") == joined {
        return Some(1);
    }
    let path = path.to_lowercase();
    let exe = path
        .rsplit(['\\', '/'])
        .next()
        .and_then(|file_name| file_name.strip_suffix(".exe"));
    if let Some(exe) = exe.filter(|exe| normalize(exe).replace(' ', "") == joined) {
        // Edge's executable isn't called what Edge is.
        let called = if exe == "msedge" { "edge" } else { exe };
        if !BROWSERS.contains(&exe) || has_words(&name, called) {
            return Some(2);
        }
    }
    let inside = |long: &str, short: &str| short.chars().count() >= 4 && has_words(long, short);
    (inside(&name, file) || inside(file, &name)).then_some(3)
}

/// The program, as (name, executable or path), a file is named after.
fn best_match(stem: &str, apps: &[(String, String)]) -> Option<usize> {
    let file = file_words(stem);
    apps.iter()
        .enumerate()
        .filter_map(|(index, (name, path))| {
            let extra = normalize(name)
                .chars()
                .count()
                .abs_diff(file.chars().count());
            Some(((rank(&file, name, path)?, extra), index))
        })
        .min()
        .map(|(_, index)| index)
}

/// One program for each file, never the same for two: the better fit keeps it,
/// and between equals the file that comes first.
fn assign(stems: &[String], apps: &[(String, String)]) -> Vec<Option<usize>> {
    let mut found: Vec<(u8, usize, usize)> = stems
        .iter()
        .enumerate()
        .filter_map(|(file, stem)| {
            let app = best_match(stem, apps)?;
            let (name, path) = &apps[app];
            Some((rank(&file_words(stem), name, path)?, file, app))
        })
        .collect();
    found.sort_unstable();
    let mut taken = HashSet::new();
    let mut matches = vec![None; stems.len()];
    for (_, file, app) in found {
        if taken.insert(app) {
            matches[file] = Some(app);
        }
    }
    matches
}

/// Not a share nor a device path: listing those reaches out to another PC.
fn is_local_folder(folder: &str) -> bool {
    matches!(folder.as_bytes(), [drive, b':', b'\\' | b'/', ..] if drive.is_ascii_alphabetic())
}

/// The folder's own `.png` and `.ico` files, by name.
fn icon_files(folder: &str) -> Result<Vec<PathBuf>, String> {
    if !is_local_folder(folder) {
        return Err(errors::coded(ACCESS_DENIED, "not a local folder"));
    }
    let mut files: Vec<PathBuf> = std::fs::read_dir(folder)
        .map_err(|e| errors::from_io(&e, "read icon folder"))?
        .flatten()
        .filter(|entry| {
            entry
                .metadata()
                .is_ok_and(|data| data.is_file() && data.len() <= MAX_FILE_BYTES)
        })
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension().is_some_and(|ext| {
                ext.eq_ignore_ascii_case("png") || ext.eq_ignore_ascii_case("ico")
            })
        })
        .collect();
    files.sort_by_cached_key(|path| path.to_string_lossy().to_lowercase());
    files.truncate(MAX_FILES);
    Ok(files)
}

/// The dock's programs first, then the installed ones.
fn candidate_apps(app: &AppHandle) -> Result<Vec<AppInfo>, String> {
    let pinned = crate::utils::config_dir(app)
        .map_err(|e| e.to_string())?
        .join("pinned_apps.json");
    let mut apps: Vec<AppInfo> = std::fs::read_to_string(pinned)
        .ok()
        .and_then(|content| serde_json::from_str(&content).ok())
        .unwrap_or_default();
    if let Some(installed) = INSTALLED_APPS_CACHE.get().and_then(|c| c.lock().ok()) {
        apps.extend(installed.iter().cloned());
    }
    let mut seen = HashSet::new();
    apps.retain(|a| seen.insert(get_cache_key(&a.path, Some(&a.name))));
    Ok(apps)
}

fn preview(app: &AppHandle, folder: &str) -> Result<Vec<IconPackMatch>, String> {
    let files = icon_files(folder)?;
    let apps = candidate_apps(app)?;
    let icons_dir = get_custom_icons_dir(app)?;
    let names: Vec<(String, String)> = apps
        .iter()
        .map(|a| {
            let exe = a.executable.as_ref().unwrap_or(&a.path);
            (a.name.clone(), exe.clone())
        })
        .collect();
    let stems: Vec<String> = files
        .iter()
        .map(|file| {
            file.file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    let matches: Vec<IconPackMatch> = files
        .iter()
        .zip(assign(&stems, &names))
        .map(|(file, found)| {
            let key = found.map(|i| get_cache_key(&apps[i].path, Some(&apps[i].name)));
            IconPackMatch {
                file_path: file.to_string_lossy().into_owned(),
                file_name: file
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned(),
                already_custom: key
                    .as_ref()
                    .is_some_and(|key| icons_dir.join(icon_name(key)).is_file()),
                matched_app: key,
            }
        })
        .collect();
    *PREVIEWED.lock().unwrap_or_else(PoisonError::into_inner) =
        Some(matches.iter().map(|m| m.file_path.clone()).collect());
    Ok(matches)
}

/// Saves what these programs have now. It is built aside and swapped in, so
/// being cut short leaves no broken backup; the one before is left in `.old`.
fn write_backup(
    dir: &Path,
    icons_dir: &Path,
    targets: &[(String, PathBuf)],
) -> std::io::Result<()> {
    let backup = dir.join("icon_pack_backup");
    let new = dir.join("icon_pack_backup.new");
    let old = dir.join("icon_pack_backup.old");
    let _ = std::fs::remove_dir_all(&new);
    let _ = std::fs::remove_dir_all(&old);
    std::fs::create_dir_all(&new)?;
    let mut entries = Vec::new();
    for (key, _) in targets {
        let name = icon_name(key);
        let icon = icons_dir.join(&name);
        let had_icon = icon.is_file();
        if had_icon {
            std::fs::copy(icon, new.join(name))?;
        }
        entries.push(BackupEntry {
            key: key.clone(),
            had_icon,
        });
    }
    std::fs::write(new.join("backup.json"), serde_json::to_vec(&entries)?)?;
    if backup.exists() {
        std::fs::rename(&backup, &old)?;
    }
    std::fs::rename(new, &backup).inspect_err(|_| {
        let _ = std::fs::rename(old, &backup);
    })
}

/// Backs up, then puts each (key, file) icon; how many it could.
fn apply_with(
    dir: &Path,
    icons_dir: &Path,
    targets: &[(String, PathBuf)],
    mut put: impl FnMut(&str, &Path) -> Result<(), String>,
) -> Result<usize, String> {
    if targets.is_empty() {
        return Ok(0);
    }
    write_backup(dir, icons_dir, targets)
        .map_err(|e| errors::from_io(&e, "back up custom icons"))?;
    let mut count = 0;
    for (key, file) in targets {
        match put(key, file) {
            Ok(()) => count += 1,
            Err(error) => crate::diagnostics::record("icon_pack", &error),
        }
    }
    let backup = dir.join("icon_pack_backup");
    let old = dir.join("icon_pack_backup.old");
    if count == 0 {
        // Nothing changed: the backup from before still stands.
        let _ = std::fs::remove_dir_all(&backup);
        let _ = std::fs::rename(old, backup);
    } else {
        let _ = std::fs::remove_dir_all(old);
    }
    Ok(count)
}

/// Puts back what the backup holds, and drops it once all of it is back.
fn restore_with(
    dir: &Path,
    mut put: impl FnMut(&str, &Path) -> Result<(), String>,
    mut forget: impl FnMut(&str) -> Result<(), String>,
) -> Result<usize, String> {
    let backup = dir.join("icon_pack_backup");
    let content = match std::fs::read(backup.join("backup.json")) {
        Ok(content) => content,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(errors::from_io(&error, "read icon backup")),
    };
    let entries: Vec<BackupEntry> = serde_json::from_slice(&content).map_err(|e| e.to_string())?;
    for entry in &entries {
        if entry.had_icon {
            put(&entry.key, &backup.join(icon_name(&entry.key)))?;
        } else {
            forget(&entry.key)?;
        }
    }
    std::fs::remove_dir_all(backup).map_err(|e| errors::from_io(&e, "remove icon backup"))?;
    Ok(entries.len())
}

fn put_icon(app: &AppHandle, key: &str, file: &Path) -> Result<(), String> {
    use base64::Engine;
    let bytes = std::fs::read(file).map_err(|e| errors::from_io(&e, "read icon"))?;
    let data = base64::engine::general_purpose::STANDARD.encode(bytes);
    crate::commands::store_custom_icon(app, key.to_string(), data).map(|_| ())
}

fn apply(
    app: &AppHandle,
    entries: Vec<IconPackEntry>,
    overwrite_existing: bool,
) -> Result<usize, String> {
    let _changing = CHANGING.lock().unwrap_or_else(PoisonError::into_inner);
    {
        let previewed = PREVIEWED.lock().unwrap_or_else(PoisonError::into_inner);
        let allowed = entries.iter().all(|entry| {
            !entry.app_key.is_empty()
                && entry.app_key.chars().count() <= MAX_KEY_CHARS
                && previewed
                    .as_ref()
                    .is_some_and(|files| files.contains(&entry.file_path))
        });
        if !allowed {
            return Err(errors::coded(ACCESS_DENIED, "not in the icon preview"));
        }
    }
    let dir = crate::utils::config_dir(app).map_err(|e| e.to_string())?;
    let icons_dir = get_custom_icons_dir(app)?;
    let mut seen = HashSet::new();
    let targets: Vec<(String, PathBuf)> = entries
        .into_iter()
        .filter(|entry| {
            let name = icon_name(&entry.app_key);
            (overwrite_existing || !icons_dir.join(&name).is_file()) && seen.insert(name)
        })
        .map(|entry| (entry.app_key, PathBuf::from(entry.file_path)))
        .collect();
    apply_with(&dir, &icons_dir, &targets, |key, file| {
        put_icon(app, key, file)
    })
}

fn restore(app: &AppHandle) -> Result<usize, String> {
    let _changing = CHANGING.lock().unwrap_or_else(PoisonError::into_inner);
    let dir = crate::utils::config_dir(app).map_err(|e| e.to_string())?;
    restore_with(
        &dir,
        |key, file| put_icon(app, key, file),
        |key| crate::commands::forget_custom_icon(app, key),
    )
}

#[tauri::command]
pub async fn preview_icon_pack(
    app: AppHandle,
    folder: String,
) -> Result<Vec<IconPackMatch>, String> {
    tauri::async_runtime::spawn_blocking(move || preview(&app, &folder))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn apply_icon_pack(
    app: AppHandle,
    entries: Vec<IconPackEntry>,
    overwrite_existing: bool,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || apply(&app, entries, overwrite_existing))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn restore_icon_pack_backup(app: AppHandle) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || restore(&app))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn apps(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter()
            .map(|(name, path)| (name.to_string(), path.to_string()))
            .collect()
    }

    #[test]
    fn matches_by_each_rule() {
        let list = apps(&[
            ("Visual Studio Code", "C:\\VS\\Code.exe"),
            ("Google Chrome", "C:\\G\\chrome.exe"),
            ("Microsoft Edge", "C:\\E\\msedge.exe"),
            ("Adobe Photoshop 2025", "C:\\A\\ps.exe"),
        ]);
        assert_eq!(best_match("visual_studio-code", &list), Some(0));
        assert_eq!(best_match("VisualStudioCode-256x256@2x", &list), Some(0));
        assert_eq!(best_match("code.icon", &list), Some(0));
        assert_eq!(best_match("chrome", &list), Some(1));
        assert_eq!(best_match("msedge", &list), Some(2));
        assert_eq!(best_match("photoshop logo", &list), Some(3));
        assert_eq!(best_match("ado", &list), None);
        assert_eq!(best_match("shop", &list), None);
    }

    #[test]
    fn the_closest_name_wins() {
        let list = apps(&[("YouTube Music", "a"), ("YouTube", "b")]);
        assert_eq!(best_match("youtube", &list), Some(1));
        assert_eq!(best_match("youtube music", &list), Some(0));
    }

    #[test]
    fn a_web_app_does_not_take_its_browsers_icon() {
        let list = apps(&[("YouTube", "C:\\G\\chrome.exe")]);
        assert_eq!(best_match("chrome", &list), None);
    }

    #[test]
    fn a_program_is_not_given_two_files() {
        let list = apps(&[("Google Chrome", "C:\\G\\chrome.exe")]);
        let stems = ["chrome", "google chrome", "google-chrome"].map(String::from);
        assert_eq!(assign(&stems, &list), vec![None, Some(0), None]);
    }

    #[test]
    fn network_and_device_folders_are_rejected() {
        for folder in [
            "\\\\server\\icons",
            "\\\\?\\C:\\icons",
            "//server/x",
            "icons",
        ] {
            assert!(icon_files(folder)
                .unwrap_err()
                .starts_with("ERR_ACCESS_DENIED:"));
        }
        assert!(is_local_folder("C:\\icons"));
    }

    #[test]
    fn a_backup_brings_the_icons_back() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir =
            std::env::temp_dir().join(format!("bloom-icon-pack-{}-{nanos}", std::process::id()));
        let icons = dir.join("custom_icons");
        std::fs::create_dir_all(&icons).unwrap();
        std::fs::write(icons.join(icon_name("had")), "before").unwrap();
        let new = dir.join("new.png");
        std::fs::write(&new, "after").unwrap();
        let put = |key: &str, file: &Path| {
            std::fs::copy(file, icons.join(icon_name(key)))
                .map(|_| ())
                .map_err(|e| e.to_string())
        };
        let forget =
            |key: &str| std::fs::remove_file(icons.join(icon_name(key))).map_err(|e| e.to_string());

        let targets = [
            ("had".to_string(), new.clone()),
            ("none".to_string(), new.clone()),
        ];
        assert_eq!(apply_with(&dir, &icons, &targets, put), Ok(2));
        // A run that puts nothing leaves that backup alone.
        let fail = |_: &str, _: &Path| Err("unreadable".to_string());
        assert_eq!(apply_with(&dir, &icons, &targets, fail), Ok(0));

        assert_eq!(restore_with(&dir, put, forget), Ok(2));
        let had = std::fs::read_to_string(icons.join(icon_name("had"))).unwrap();
        assert_eq!(had, "before");
        assert!(!icons.join(icon_name("none")).exists());
        assert_eq!(restore_with(&dir, put, forget), Ok(0));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
