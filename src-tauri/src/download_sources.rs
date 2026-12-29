//! What Steam and qBittorrent are downloading, read without touching either.
//! Nothing runs here on its own: whoever wants to know asks.

use std::collections::HashSet;
use std::path::Path;
use std::time::Duration;
use windows::core::{w, PCWSTR};
use windows::Win32::System::Registry::{
    RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
};

const MAX_NAME: usize = 120;
const MAX_MANIFEST: u64 = 256 * 1024;
/// `StateFlags` bits of a Steam app.
const INSTALLED: u32 = 4;
const PAUSED: u32 = 512;
const STARTED: u32 = 1024;
const QBITTORRENT: &str =
    "http://127.0.0.1:8080/api/v2/torrents/info?sort=added_on&reverse=true&limit=30";
const TIMEOUT: Duration = Duration::from_millis(1500);
const MAX_BODY: usize = 1024 * 1024;

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Download {
    pub id: String,
    pub name: String,
    pub progress: f32,
    pub done: bool,
}

fn clean_name(name: &str) -> Option<String> {
    let name: String = name
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_NAME)
        .collect();
    (!name.trim().is_empty()).then_some(name)
}

/// A piece of Valve's text format (VDF, ACF).
#[derive(Debug)]
enum Token {
    Open,
    Close,
    Text(String),
}

fn tokens(text: &str) -> Vec<Token> {
    let mut tokens = Vec::new();
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        match c {
            '{' => tokens.push(Token::Open),
            '}' => tokens.push(Token::Close),
            '"' => {
                let mut word = String::new();
                loop {
                    match chars.next() {
                        // Cut short: what is left is not a whole value.
                        None => return tokens,
                        Some('"') => break,
                        Some('\\') => word.extend(chars.next()),
                        Some(c) => word.push(c),
                    }
                }
                tokens.push(Token::Text(word));
            }
            _ => {}
        }
    }
    tokens
}

/// What an `appmanifest_*.acf` says, if it is downloading or installed.
fn manifest(text: &str) -> Option<Download> {
    let (mut id, mut name, mut flags, mut got, mut total) = (None, None, None, 0u64, 0u64);
    let mut depth = 0i32;
    let mut tokens = tokens(text).into_iter().peekable();
    while let Some(token) = tokens.next() {
        match token {
            Token::Open => depth += 1,
            Token::Close => depth -= 1,
            Token::Text(key) => {
                // A key with no text after it names a section.
                let Some(Token::Text(value)) = tokens.next_if(|t| matches!(t, Token::Text(_)))
                else {
                    continue;
                };
                if depth != 1 {
                    continue;
                }
                match key.to_ascii_lowercase().as_str() {
                    "appid" => id = Some(value),
                    "name" => name = clean_name(&value),
                    "stateflags" => flags = value.parse::<u32>().ok(),
                    "bytesdownloaded" => got = value.parse().unwrap_or(0),
                    "bytestodownload" => total = value.parse().unwrap_or(0),
                    _ => {}
                }
            }
        }
    }
    let id = id.filter(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))?;
    let flags = flags?;
    let done = flags == INSTALLED;
    let downloading = flags & STARTED != 0 && flags & PAUSED == 0 && got < total;
    if !done && !downloading {
        return None;
    }
    Some(Download {
        id: format!("steam:{id}"),
        name: name?,
        progress: if done {
            1.0
        } else {
            (got as f64 / total as f64) as f32
        },
        done,
    })
}

/// Steam's own folder and the ones `libraryfolders.vdf` adds, each once.
fn libraries(steam: &str, vdf: &str) -> Vec<String> {
    let mut listed = Vec::new();
    for pair in tokens(vdf).windows(2) {
        if let [Token::Text(key), Token::Text(path)] = pair {
            if key.eq_ignore_ascii_case("path") {
                listed.push(path.clone());
            }
        }
    }
    let mut seen = HashSet::new();
    std::iter::once(steam.to_string())
        .chain(listed)
        .filter(|path| {
            let key = path.replace('/', "\\").to_lowercase();
            // A network folder could take very long to answer.
            !key.is_empty()
                && !key.starts_with("\\\\")
                && seen.insert(key.trim_end_matches('\\').to_string())
        })
        .collect()
}

fn read_small(path: &Path) -> Option<String> {
    if std::fs::metadata(path).ok()?.len() > MAX_MANIFEST {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

fn steam_path() -> Option<String> {
    let mut units = [0u16; 1024];
    let mut size = std::mem::size_of_val(&units) as u32;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Valve\\Steam"),
            w!("SteamPath"),
            RRF_RT_REG_SZ,
            None,
            Some(units.as_mut_ptr().cast()),
            Some(&mut size),
        )
    }
    .ok()
    .ok()?;
    let end = units.iter().position(|&unit| unit == 0)?;
    Some(String::from_utf16_lossy(&units[..end]))
}

fn steam_is_running() -> bool {
    let key: PCWSTR = w!("Software\\Valve\\Steam\\ActiveProcess");
    let mut pid = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let read = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key,
            w!("pid"),
            RRF_RT_REG_DWORD,
            None,
            Some((&raw mut pid).cast()),
            Some(&mut size),
        )
    };
    read.is_ok() && pid != 0
}

pub(crate) fn steam() -> Vec<Download> {
    let Some(steam) = steam_path().filter(|_| steam_is_running()) else {
        return Vec::new();
    };
    let vdf = read_small(&Path::new(&steam).join("steamapps\\libraryfolders.vdf"));
    libraries(&steam, &vdf.unwrap_or_default())
        .iter()
        .filter_map(|library| std::fs::read_dir(Path::new(library).join("steamapps")).ok())
        .flat_map(|folder| folder.flatten())
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            name.starts_with("appmanifest_") && name.ends_with(".acf")
        })
        .filter_map(|entry| manifest(&read_small(&entry.path())?))
        .collect()
}

fn torrent(item: &serde_json::Value) -> Option<Download> {
    let text = |key: &str| item.get(key).and_then(serde_json::Value::as_str);
    let hash = text("hash")?;
    let hex = (1..=64).contains(&hash.len()) && hash.bytes().all(|b| b.is_ascii_hexdigit());
    let state = text("state")?;
    let waiting = ["paused", "stopped", "queued"]
        .iter()
        .any(|prefix| state.starts_with(prefix));
    let progress = item.get("progress")?.as_f64()?;
    let done = progress >= 1.0;
    let downloading = matches!(
        state,
        "downloading"
            | "forcedDL"
            | "stalledDL"
            | "metaDL"
            | "forcedMetaDL"
            | "allocating"
            | "checkingDL"
    );
    if !hex || waiting || !(done || downloading) {
        return None;
    }
    Some(Download {
        id: format!("qbittorrent:{hash}"),
        name: clean_name(text("name")?)?,
        progress: progress.clamp(0.0, 1.0) as f32,
        done,
    })
}

fn torrents(body: &str) -> Vec<Download> {
    let list: serde_json::Value = serde_json::from_str(body).unwrap_or_default();
    list.as_array()
        .map(|list| list.iter().filter_map(torrent).collect())
        .unwrap_or_default()
}

async fn torrent_list() -> Option<String> {
    // The updater installs it too, but only once it has looked for a version.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(TIMEOUT)
        .build()
        .ok()?;
    let mut response = client.get(QBITTORRENT).send().await.ok()?;
    let too_long = response
        .content_length()
        .is_some_and(|length| length > MAX_BODY as u64);
    // 403: it asks for a password.
    if response.status().as_u16() != 200 || too_long {
        return None;
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if body.len() + chunk.len() > MAX_BODY {
            return None;
        }
        body.extend_from_slice(&chunk);
    }
    String::from_utf8(body).ok()
}

pub(crate) async fn qbittorrent() -> Vec<Download> {
    torrent_list()
        .await
        .map(|body| torrents(&body))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn acf(flags: u32, got: u64, total: u64) -> String {
        format!(
            r#""AppState"
{{
	"appid"		"620"
	"name"		"Portal 2"
	"StateFlags"		"{flags}"
	"BytesToDownload"		"{total}"
	"BytesDownloaded"		"{got}"
	"UserConfig"
	{{
		"name"		"not this one"
		"appid"		"1"
		"StateFlags"		"0"
		"BytesDownloaded"		"999"
	}}
}}"#
        )
    }

    #[test]
    fn a_download_under_way_is_read_from_the_top_level_only() {
        assert_eq!(
            manifest(&acf(1026, 25, 100)),
            Some(Download {
                id: "steam:620".into(),
                name: "Portal 2".into(),
                progress: 0.25,
                done: false,
            })
        );
    }

    #[test]
    fn a_paused_download_is_left_out() {
        assert_eq!(manifest(&acf(1536, 25, 100)), None);
    }

    #[test]
    fn an_installed_game_is_done() {
        let installed = manifest(&acf(4, 100, 100)).unwrap();
        assert!(installed.done);
        assert_eq!(installed.progress, 1.0);
        // Installed with an update waiting is neither.
        assert_eq!(manifest(&acf(6, 0, 100)), None);
    }

    #[test]
    fn broken_manifests_give_nothing() {
        let whole = acf(1026, 25, 100);
        for (end, _) in whole.char_indices() {
            manifest(&whole[..end]);
        }
        for garbage in ["", "}}}{", "\"appid\"", "\"a\" { \"appid\" \"x\" }", "\"\\"] {
            assert_eq!(manifest(garbage), None);
            assert!(torrents(garbage).is_empty());
        }
    }

    #[test]
    fn libraries_are_listed_once_and_without_network_folders() {
        let vdf = r#""libraryfolders"
{
	"0" { "path" "c:\\program files (x86)\\steam\\" }
	"1" { "path" "D:\\Games" }
	"2" { "path" "\\\\server\\games" }
}"#;
        assert_eq!(
            libraries("C:/Program Files (x86)/Steam", vdf),
            ["C:/Program Files (x86)/Steam", "D:\\Games"]
        );
    }

    #[test]
    fn torrents_downloading_or_complete_are_listed() {
        let body = r#"[
            {"hash":"aa11","name":"One","progress":0.5,"state":"stalledDL"},
            {"hash":"bb22","name":"Two\u0007","progress":1,"state":"uploading"},
            {"hash":"cc33","name":"Paused","progress":0.5,"state":"pausedDL"},
            {"hash":"dd44","name":"Stopped","progress":1,"state":"stoppedUP"},
            {"hash":"ee55","name":"Queued","progress":0,"state":"queuedDL"},
            {"hash":"ff66","name":"Broken","progress":0.5,"state":"error"},
            {"hash":"not hex","name":"Bad","progress":0.5,"state":"downloading"},
            {"hash":"ab","name":"","progress":0.5,"state":"downloading"},
            {"hash":"cd"},
            7
        ]"#;
        let listed: Vec<_> = torrents(body)
            .into_iter()
            .map(|d| (d.id, d.name, d.progress, d.done))
            .collect();
        assert_eq!(
            listed,
            [
                ("qbittorrent:aa11".into(), "One".into(), 0.5, false),
                ("qbittorrent:bb22".into(), "Two".into(), 1.0, true),
            ]
        );
    }
}
