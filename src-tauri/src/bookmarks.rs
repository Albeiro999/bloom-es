//! The bookmarks of Chrome, Edge and Brave, read from the file each one keeps in
//! the user's folder. Nothing leaves the PC.

use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::SystemTime;
use tauri::AppHandle;

/// Off unless the user turns it on: whoever looks at the screen may see them.
const ENABLED_KEY: &str = "bloom-search-bookmarks";

const BROWSERS: [(&str, &str); 3] = [
    ("Chrome", r"Google\Chrome\User Data"),
    ("Edge", r"Microsoft\Edge\User Data"),
    ("Brave", r"BraveSoftware\Brave-Browser\User Data"),
];

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Bookmark {
    title: String,
    url: String,
    browser: String,
    /// The folders it is in, `Work/Clients`.
    folder: String,
}

/// What each file had, and when it was last changed.
type Files = BTreeMap<PathBuf, (SystemTime, Vec<Bookmark>)>;

static READ: Mutex<Files> = Mutex::new(Files::new());

fn collect(node: &Value, browser: &str, folder: &str, found: &mut Vec<Bookmark>) {
    let text = |key: &str| node[key].as_str().unwrap_or_default();
    if let Some(children) = node["children"].as_array() {
        let folder = match (folder, text("name")) {
            (folder, "") => folder.to_string(),
            ("", name) => name.to_string(),
            (folder, name) => format!("{folder}/{name}"),
        };
        for child in children {
            collect(child, browser, &folder, found);
        }
        return;
    }
    let url = text("url");
    // Pages only: a bookmark can also be a script, or a page of the browser that
    // no other program can open.
    if url.starts_with("https://") || url.starts_with("http://") {
        let title = Some(text("name")).filter(|name| !name.trim().is_empty());
        found.push(Bookmark {
            title: title.unwrap_or(url).to_string(),
            url: url.to_string(),
            browser: browser.to_string(),
            folder: folder.to_string(),
        });
    }
}

fn parse(contents: &[u8], browser: &str) -> Option<Vec<Bookmark>> {
    let file: Value = serde_json::from_slice(contents).ok()?;
    let mut found = Vec::new();
    for root in file["roots"].as_object()?.values() {
        collect(root, browser, "", &mut found);
    }
    Some(found)
}

/// The file of every profile of a browser.
fn files(user_data: &Path) -> Vec<PathBuf> {
    let Ok(profiles) = std::fs::read_dir(user_data) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> = profiles
        .flatten()
        .map(|profile| profile.path().join("Bookmarks"))
        .filter(|file| file.is_file())
        .collect();
    files.sort();
    files
}

/// The bookmarks of the browsers under `local`, the same page of a browser once.
/// A file that has not changed is not read again.
fn read_all(local: &Path) -> Vec<Bookmark> {
    let mut read = READ.lock().unwrap_or_else(PoisonError::into_inner);
    let mut before = std::mem::take(&mut *read);
    let mut all = Vec::new();
    for (browser, folder) in BROWSERS {
        for path in files(&local.join(folder)) {
            let Ok(changed) = std::fs::metadata(&path).and_then(|meta| meta.modified()) else {
                continue;
            };
            let parsed = || parse(&std::fs::read(&path).ok()?, browser);
            let file = match before.remove(&path) {
                Some(file) if file.0 == changed => file,
                known => match parsed() {
                    Some(bookmarks) => (changed, bookmarks),
                    // Read while the browser writes it, it is cut short: what
                    // was known stays, and the next search tries again.
                    None => (
                        SystemTime::UNIX_EPOCH,
                        known.map(|file| file.1).unwrap_or_default(),
                    ),
                },
            };
            all.extend(file.1.iter().cloned());
            read.insert(path, file);
        }
    }
    let mut seen = HashSet::new();
    all.retain(|bookmark| seen.insert((bookmark.browser.clone(), bookmark.url.clone())));
    all
}

#[tauri::command]
pub async fn get_browser_bookmarks(app: AppHandle) -> Result<Vec<Bookmark>, String> {
    if crate::utils::get_setting_str(&app, ENABLED_KEY).as_deref() != Some("true") {
        READ.lock().unwrap_or_else(PoisonError::into_inner).clear();
        return Ok(Vec::new());
    }
    let local = std::env::var_os("LOCALAPPDATA").ok_or("The user's folder is unknown")?;
    tauri::async_runtime::spawn_blocking(move || read_all(Path::new(&local)))
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = r#"{"roots": {
        "bookmark_bar": {"type": "folder", "name": "Bar", "children": [
            {"type": "url", "name": "Mail", "url": "https://mail.example/"},
            {"type": "url", "name": "Script", "url": "javascript:alert(1)"},
            {"type": "url", "name": "Flags", "url": "chrome://flags"},
            {"type": "folder", "name": "Work", "children": [
                {"type": "url", "name": " ", "url": "http://intranet/"},
                {"type": "url", "name": "Mail again", "url": "https://mail.example/"}
            ]}
        ]},
        "other": {"type": "folder", "name": "Other", "children": []}
    }, "version": 1}"#;

    #[test]
    fn pages_come_with_their_folder() {
        let found = parse(FILE.as_bytes(), "Edge").unwrap();
        let seen: Vec<_> = found
            .iter()
            .map(|b| (b.title.as_str(), b.url.as_str(), b.folder.as_str()))
            .collect();
        assert_eq!(
            seen,
            [
                ("Mail", "https://mail.example/", "Bar"),
                ("http://intranet/", "http://intranet/", "Bar/Work"),
                ("Mail again", "https://mail.example/", "Bar/Work"),
            ]
        );
        assert!(parse(b"{\"roots\": {\"bookm", "Edge").is_none());
        assert!(parse(b"[]", "Edge").is_none());
    }

    #[test]
    fn every_profile_is_read_and_a_page_shows_once() {
        let local = std::env::temp_dir().join(format!("bloom-bookmarks-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&local);
        let write = |folder: &str, contents: &str| {
            let folder = local.join(folder);
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::write(folder.join("Bookmarks"), contents).unwrap();
        };
        write(r"Google\Chrome\User Data\Default", FILE);
        write(r"Google\Chrome\User Data\Profile 1", FILE);
        write(r"Microsoft\Edge\User Data\Default", FILE);
        let count = |browser: &str| {
            let all = read_all(&local);
            all.iter().filter(|b| b.browser == browser).count()
        };
        assert_eq!((count("Chrome"), count("Edge"), count("Brave")), (2, 2, 0));
        // Cut short while the browser writes it: what was known stays.
        write(r"Microsoft\Edge\User Data\Default", "{\"roots\"");
        assert_eq!(count("Edge"), 2);
        write(r"Microsoft\Edge\User Data\Default", r#"{"roots": {}}"#);
        assert_eq!(count("Edge"), 0);
        std::fs::remove_dir_all(&local).unwrap();
    }
}
