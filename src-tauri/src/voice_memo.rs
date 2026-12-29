//! Voice notes recorded in the Island, saved for the shelf to open and drag.

use crate::errors::{coded, from_io, ACCESS_DENIED};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use windows::Win32::Foundation::SYSTEMTIME;
use windows::Win32::System::SystemInformation::GetLocalTime;

/// More than an hour, as WebView2 records it.
const MAX_BYTES: usize = 64 * 1024 * 1024;

/// What the recorder can make. Any other extension could be a program.
fn extension(ext: &str) -> Option<&'static str> {
    let ext = ext.trim_start_matches('.').to_ascii_lowercase();
    ["webm", "ogg", "m4a", "mp4", "mp3", "wav"]
        .into_iter()
        .find(|known| *known == ext)
}

fn save(folder: &Path, now: &SYSTEMTIME, bytes: &[u8], ext: &str) -> Result<PathBuf, String> {
    let ext = extension(ext).ok_or_else(|| coded(ACCESS_DENIED, "not a sound"))?;
    if bytes.is_empty() || bytes.len() > MAX_BYTES {
        return Err("The recording is empty or too long".into());
    }
    std::fs::create_dir_all(folder).map_err(|e| from_io(&e, "voice notes"))?;
    // The same word in every language Bloom speaks with this alphabet.
    let name = format!(
        "Audio {:04}-{:02}-{:02} {:02}.{:02}.{:02}",
        now.wYear, now.wMonth, now.wDay, now.wHour, now.wMinute, now.wSecond
    );
    let mut copy = 1;
    let (path, mut file) = loop {
        let path = folder.join(match copy {
            1 => format!("{name}.{ext}"),
            _ => format!("{name} ({copy}).{ext}"),
        });
        match File::create_new(&path) {
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && copy < 1000 => copy += 1,
            created => break (path, created.map_err(|e| from_io(&e, "voice note"))?),
        }
    };
    if let Err(error) = file.write_all(bytes) {
        drop(file);
        let _ = std::fs::remove_file(&path);
        return Err(from_io(&error, "voice note"));
    }
    Ok(path)
}

/// Saves a recording and returns its path, which the shelf may open from now on.
#[tauri::command(async)]
pub fn save_voice_memo(
    app: AppHandle,
    bytes_base64: String,
    ext: String,
) -> Result<String, String> {
    // Before decoding: four letters for every three bytes.
    if bytes_base64.len() > MAX_BYTES / 3 * 4 + 4 {
        return Err("The recording is empty or too long".into());
    }
    let bytes = STANDARD.decode(bytes_base64).map_err(|e| e.to_string())?;
    let folder = crate::utils::local_data_dir(&app)
        .map_err(|e| e.to_string())?
        .join("voice_notes");
    let path = save(&folder, &unsafe { GetLocalTime() }, &bytes, &ext)?;
    let path = path.to_string_lossy().into_owned();
    crate::shelf::note(std::slice::from_ref(&path));
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notes_of_the_same_second_are_both_kept() {
        let folder = std::env::temp_dir().join(format!("bloom-voice-{}", std::process::id()));
        let now = SYSTEMTIME {
            wYear: 2026,
            wMonth: 12,
            wDay: 28,
            wHour: 9,
            wMinute: 5,
            wSecond: 1,
            ..Default::default()
        };
        let first = save(&folder, &now, b"one", ".WebM").unwrap();
        let second = save(&folder, &now, b"two", "webm").unwrap();
        assert!(first.ends_with("Audio 2026-12-28 09.05.01.webm"));
        assert!(second.ends_with("Audio 2026-12-28 09.05.01 (2).webm"));
        assert_eq!(std::fs::read(&first).unwrap(), b"one");
        assert_eq!(std::fs::read(&second).unwrap(), b"two");
        for ext in ["exe", "", "webm.lnk", "..\\a", "webm:x"] {
            assert!(save(&folder, &now, b"x", ext).is_err(), "{ext}");
        }
        assert!(save(&folder, &now, b"", "wav").is_err());
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 2);
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
