//! The user's own scripts as commands of the search: files in the `scripts` folder of
//! Bloom's settings that say in a comment what they are called.
//!
//! ```text
//! # @bloom.title Resize a photo
//! # @bloom.keywords image picture
//! # @bloom.mode toast
//! # @bloom.arg1 Width
//! ```
//!
//! Nothing runs by itself: only with `bloom-scripts-enabled` on, from the Island and
//! by the id of a file that is in that folder at that moment. What is saved from the
//! gallery is only saved.

use crate::errors::{coded, from_io, ACCESS_DENIED, EXISTS, NOT_FOUND};
use crate::monitors::{role_of_label, WindowRole};
use crate::open_api::plain_line;
use serde::Serialize;
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{sync_channel, Receiver};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};
use tauri::AppHandle;
use windows::Win32::Globalization::{MultiByteToWideChar, CP_OEMCP, MULTI_BYTE_TO_WIDE_CHAR_FLAGS};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;

const SETTING: &str = "bloom-scripts-enabled";
/// Where the comments have to be: this many lines, within this many bytes.
const HEAD_LINES: usize = 20;
const HEAD_BYTES: u64 = 8 * 1024;
const MAX_SCRIPTS: usize = 200;
const MAX_SOURCE: usize = 64 * 1024;
const MAX_ARGUMENT: usize = 2000;
/// Kept of each thing it writes. The rest is read and thrown away.
const MAX_OUTPUT: usize = 64 * 1024;
const TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ScriptCommand {
    /// Its file name.
    pub id: String,
    pub title: String,
    pub keywords: Vec<String>,
    /// What to do with what it writes: `silent`, `toast` or `clipboard`.
    pub mode: &'static str,
    /// What it asks for, if it does.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub arg1: Option<String>,
    pub filename: String,
    /// `ps1`, `py`, `js` or `bat`.
    pub kind: &'static str,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct ScriptRunResult {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
    /// -1 if it was stopped for taking too long.
    pub exit_code: i32,
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    crate::utils::config_dir(app)
        .map(|dir| dir.join("scripts"))
        .map_err(|e| e.to_string())
}

fn kind_of(filename: &str) -> Option<&'static str> {
    let (_, extension) = filename.rsplit_once('.')?;
    match extension.to_ascii_lowercase().as_str() {
        "ps1" => Some("ps1"),
        "py" => Some("py"),
        "js" => Some("js"),
        "bat" | "cmd" => Some("bat"),
        _ => None,
    }
}

/// What a script says of itself. Without a title it isn't a command.
fn describe(filename: &str, head: &str) -> Option<ScriptCommand> {
    let field = |name: &str, max: usize| {
        let value = head.lines().take(HEAD_LINES).find_map(|line| {
            let (_, field) = line.split_once("@bloom.")?;
            field
                .strip_prefix(name)?
                .strip_prefix([' ', '\t', ':', '='])
        })?;
        // The end of the comment, where it needs one.
        let value = value.trim_end().trim_end_matches("*/");
        let value = plain_line(value.trim_start_matches([' ', '\t', ':', '=']), max);
        (!value.is_empty()).then_some(value)
    };
    let kind = kind_of(filename)?;
    let keywords = field("keywords", 400).unwrap_or_default();
    // With commas a keyword can have more than one word.
    let separator = |c: char| c == ',' || (c.is_whitespace() && !keywords.contains(','));
    Some(ScriptCommand {
        id: filename.into(),
        title: field("title", 80)?,
        keywords: keywords
            .split(separator)
            .map(|word| word.trim().to_string())
            .filter(|word| !word.is_empty())
            .take(20)
            .collect(),
        mode: match field("mode", 20).as_deref() {
            Some("silent") => "silent",
            Some("clipboard") => "clipboard",
            _ => "toast",
        },
        arg1: field("arg1", 80),
        filename: filename.into(),
        kind,
    })
}

fn read_head(path: &Path) -> Option<String> {
    let mut head = Vec::new();
    let file = std::fs::File::open(path).ok()?;
    file.take(HEAD_BYTES).read_to_end(&mut head).ok()?;
    Some(String::from_utf8_lossy(&head).into_owned())
}

fn scripts_in(folder: &Path) -> Vec<ScriptCommand> {
    let Ok(entries) = std::fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut scripts: Vec<_> = entries
        .flatten()
        // Only files that are here: a link could point anywhere.
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            kind_of(&name)?;
            describe(&name, &read_head(&entry.path())?)
        })
        .take(MAX_SCRIPTS)
        .collect();
    scripts.sort_by_cached_key(|script| (script.title.to_lowercase(), script.id.clone()));
    scripts
}

fn enabled(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, SETTING).as_deref() == Some("true")
}

#[tauri::command(async)]
pub fn list_script_commands(app: AppHandle) -> Result<Vec<ScriptCommand>, String> {
    if !enabled(&app) {
        return Ok(Vec::new());
    }
    Ok(scripts_in(&folder(&app)?))
}

/// The programs that can run a script, in the order they are looked for.
fn runners(kind: &str, path: &Path) -> Vec<Command> {
    let with = |program: &Path, arguments: &[&str]| {
        let mut command = Command::new(program);
        command.args(arguments).arg(path);
        command
    };
    match kind {
        "ps1" => {
            // By its whole path: another one with that name could be first in PATH.
            let system = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
            let program =
                Path::new(&system).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
            let arguments = [
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "RemoteSigned",
                "-File",
            ];
            vec![with(&program, &arguments)]
        }
        "py" => ["py", "python"]
            .map(|program| {
                let mut command = with(Path::new(program), &[]);
                command.env("PYTHONIOENCODING", "utf-8");
                command
            })
            .into(),
        "js" => vec![with(Path::new("node"), &[])],
        // `Command` runs it with cmd and escapes the argument for it, or refuses it.
        _ => vec![Command::new(path)],
    }
}

/// UTF-8, or else the code page Windows' own console programs write with.
fn text(bytes: &[u8]) -> String {
    let text = match std::str::from_utf8(bytes) {
        Ok(text) => text.to_string(),
        // Cut in the middle of the last letter.
        Err(error) if error.error_len().is_none() => {
            String::from_utf8_lossy(&bytes[..error.valid_up_to()]).into_owned()
        }
        Err(_) => {
            let mut units = vec![0; bytes.len()];
            let flags = MULTI_BYTE_TO_WIDE_CHAR_FLAGS(0);
            let length =
                unsafe { MultiByteToWideChar(CP_OEMCP, flags, bytes, Some(&mut units)) } as usize;
            String::from_utf16_lossy(&units[..length])
        }
    };
    text.trim_start_matches('\u{FEFF}').to_string()
}

/// Reads everything a script writes, so that it never waits for room, and keeps the
/// beginning.
struct Output {
    kept: Arc<Mutex<Vec<u8>>>,
    ended: Receiver<()>,
}

impl Output {
    fn of(stream: Option<impl Read + Send + 'static>) -> Self {
        let kept = Arc::new(Mutex::new(Vec::new()));
        let (end, ended) = sync_channel(1);
        if let Some(mut stream) = stream {
            let kept = kept.clone();
            std::thread::spawn(move || {
                let mut piece = [0; 8192];
                while let Ok(count @ 1..) = stream.read(&mut piece) {
                    let mut kept = kept.lock().unwrap_or_else(PoisonError::into_inner);
                    let room = MAX_OUTPUT - kept.len();
                    kept.extend_from_slice(&piece[..count.min(room)]);
                }
                let _ = end.send(());
            });
        }
        Self { kept, ended }
    }

    /// What it wrote. A program it left running can keep the stream open for hours:
    /// that one isn't waited for.
    fn take(self) -> String {
        let _ = self.ended.recv_timeout(Duration::from_millis(500));
        text(&self.kept.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

fn run(
    script: &ScriptCommand,
    folder: &Path,
    argument: Option<&str>,
    timeout: Duration,
) -> Result<ScriptRunResult, String> {
    let path = folder.join(&script.filename);
    let mut missing = coded(NOT_FOUND, script.kind);
    let mut child = None;
    for mut command in runners(script.kind, &path) {
        command
            .args(argument)
            .current_dir(folder)
            .creation_flags(CREATE_NO_WINDOW.0)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        match command.spawn() {
            Ok(started) => {
                child = Some(started);
                break;
            }
            Err(error) => {
                missing = from_io(&error, command.get_program().to_string_lossy());
                if error.kind() != std::io::ErrorKind::NotFound {
                    break;
                }
            }
        }
    }
    let mut child = child.ok_or(missing)?;
    let stdout = Output::of(child.stdout.take());
    let stderr = Output::of(child.stderr.take());
    let until = Instant::now() + timeout;
    let code = loop {
        match child.try_wait().map_err(|e| from_io(&e, "wait"))? {
            Some(status) => break Some(status.code().unwrap_or(-1)),
            None if Instant::now() >= until => {
                // With everything it started.
                let _ = crate::processes::end_tree(child.id());
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
            None => std::thread::sleep(Duration::from_millis(20)),
        }
    };
    let mut stderr = stderr.take();
    if code.is_none() {
        stderr = format!("Stopped after {} s\n{stderr}", timeout.as_secs());
    }
    Ok(ScriptRunResult {
        ok: code == Some(0),
        stdout: stdout.take(),
        stderr,
        exit_code: code.unwrap_or(-1),
    })
}

/// The argument as it may reach a script: only if it asks for one.
fn argument(script: &ScriptCommand, argument: Option<String>) -> Result<Option<String>, String> {
    let given = argument.filter(|_| script.arg1.is_some());
    match given {
        Some(text) if text.chars().count() > MAX_ARGUMENT || text.contains('\0') => {
            Err("the argument is too long or not text".into())
        }
        given => Ok(given),
    }
}

/// Runs one, and only because the user chose it in the search.
#[tauri::command]
pub async fn run_script_command(
    app: AppHandle,
    window: tauri::Window,
    id: String,
    arg: Option<String>,
) -> Result<ScriptRunResult, String> {
    if role_of_label(window.label()) != Some(WindowRole::Notch) {
        return Err(coded(ACCESS_DENIED, "only from the Island"));
    }
    if !enabled(&app) {
        return Err(coded(ACCESS_DENIED, "scripts are off"));
    }
    let folder = folder(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        // By what is in the folder now, never by a path that comes from outside.
        let script = scripts_in(&folder)
            .into_iter()
            .find(|script| script.id == id)
            .ok_or_else(|| coded(NOT_FOUND, "script"))?;
        let argument = argument(&script, arg)?;
        run(&script, &folder, argument.as_deref(), TIMEOUT)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A plain file name for a script, that stays inside its folder on any Windows.
fn is_safe_name(filename: &str) -> bool {
    // Windows opens these as devices, with any extension.
    let name = filename.split('.').next().unwrap_or_default();
    let name = name.trim_end().to_ascii_uppercase();
    let port = name.strip_prefix("COM").or(name.strip_prefix("LPT"));
    let device = matches!(name.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || port.is_some_and(|number| matches!(number.as_bytes(), [b'0'..=b'9']));
    let allowed = |c: char| c.is_alphabetic() || c.is_ascii_digit() || " -_.()".contains(c);
    !device
        && kind_of(filename).is_some()
        && filename.chars().count() <= 80
        && filename.chars().all(allowed)
        && !filename.starts_with(['.', ' '])
        && !filename.contains("..")
}

/// Saves a script and nothing else. One that is there already is left as it is.
fn save(folder: &Path, filename: &str, source: &str) -> Result<String, String> {
    if !is_safe_name(filename) {
        return Err(coded(ACCESS_DENIED, "not a name for a script"));
    }
    if source.len() > MAX_SOURCE || source.contains('\0') {
        return Err("the script is too long or not text".into());
    }
    if describe(filename, source).is_none() {
        return Err("the script has no @bloom.title".into());
    }
    // Without the mark Windows PowerShell reads the accents wrong.
    let marked = kind_of(filename) == Some("ps1") && !source.is_ascii();
    let mark = if marked && !source.starts_with('\u{FEFF}') {
        "\u{FEFF}"
    } else {
        ""
    };
    let bytes = [mark, source].concat();
    std::fs::create_dir_all(folder).map_err(|e| from_io(&e, "create folder"))?;
    let path = folder.join(filename);
    let created = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path);
    match created {
        Ok(mut file) => {
            if let Err(error) = file.write_all(bytes.as_bytes()) {
                drop(file);
                let _ = std::fs::remove_file(&path);
                return Err(from_io(&error, "save script"));
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
            let same = std::fs::read(&path).is_ok_and(|old| old == bytes.as_bytes());
            if !same {
                return Err(coded(EXISTS, filename));
            }
        }
        Err(error) => return Err(from_io(&error, "save script")),
    }
    Ok(filename.into())
}

/// For the gallery of the settings, which shows the whole script first.
#[tauri::command(async)]
pub fn install_script_command(
    app: AppHandle,
    window: tauri::Window,
    filename: String,
    source: String,
) -> Result<String, String> {
    if window.label() != "settings" {
        return Err(coded(ACCESS_DENIED, "only from the settings"));
    }
    save(&folder(&app)?, &filename, &source)
}

#[tauri::command(async)]
pub fn open_scripts_folder(app: AppHandle) -> Result<(), String> {
    let folder = folder(&app)?;
    std::fs::create_dir_all(&folder).map_err(|e| from_io(&e, "create folder"))?;
    tauri_plugin_opener::open_path(&folder, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let id = crate::local_http::new_key().unwrap();
            let path = std::env::temp_dir().join(format!("bloom-scripts-{name}-{}", &id[..8]));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn run(&self, filename: &str, source: &str, arg: Option<&str>) -> ScriptRunResult {
            save(&self.0, filename, source).unwrap();
            let script = scripts_in(&self.0)
                .into_iter()
                .find(|script| script.id == filename)
                .unwrap();
            run(&script, &self.0, arg, Duration::from_secs(20)).unwrap()
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_script_says_what_it_is() {
        let head = "\u{FEFF}#!shebang\n# @bloom.title  My IP \u{202E}\r\n# @bloom.keywords ip red\r\n# @bloom.mode clipboard\n# @bloom.arg1 Name\n";
        let script = describe("ip.PS1", head).unwrap();
        assert_eq!((script.title.as_str(), script.kind), ("My IP", "ps1"));
        assert_eq!(script.keywords, ["ip", "red"]);
        assert_eq!(script.mode, "clipboard");
        assert_eq!(script.arg1.as_deref(), Some("Name"));

        let script = describe(
            "a.js",
            "/* @bloom.title: Two words */\n// @bloom.keywords: ip publica, red",
        )
        .unwrap();
        assert_eq!(script.title, "Two words");
        assert_eq!(script.keywords, ["ip publica", "red"]);
        assert_eq!((script.mode, script.arg1), ("toast", None));

        assert_eq!(describe("a.cmd", "rem @bloom.title x").unwrap().kind, "bat");
        assert!(describe("a.ps1", "Write-Host hi").is_none());
        assert!(describe("a.ps1", "# @bloom.titles x\n# @bloom.title ").is_none());
        assert!(describe("a.exe", "# @bloom.title x").is_none());
        // Further down it is no longer a description.
        let late = format!("{}# @bloom.title x", "\n".repeat(HEAD_LINES));
        assert!(describe("a.py", &late).is_none());
    }

    #[test]
    fn a_script_is_saved_only_with_a_safe_name_and_never_over_another() {
        let folder = Folder::new("save");
        let source = "# @bloom.title x\n";
        for bad in [
            "../x.ps1",
            r"..\x.ps1",
            r"C:\x.ps1",
            "C:x.ps1",
            "x.ps1:stream.ps1",
            "x.exe",
            "x.ps1 ",
            "x.ps1.",
            "ps1",
            ".ps1",
            "con.ps1",
            "Com1.x.bat",
            "lpt9 .py",
            "a%PATH%.bat",
            "a&b.bat",
            "",
        ] {
            assert!(save(&folder.0, bad, source).is_err(), "{bad:?}");
        }
        assert_eq!(std::fs::read_dir(&folder.0).unwrap().count(), 0);
        for good in ["my-ip.ps1", "Tamaño (2).py", "console.js", "com10.bat"] {
            assert_eq!(save(&folder.0, good, source).as_deref(), Ok(good));
        }
        assert!(save(&folder.0, "my-ip.ps1", source).is_ok());
        let other = save(&folder.0, "MY-IP.ps1", "# @bloom.title other");
        assert_eq!(other, Err("ERR_EXISTS:MY-IP.ps1".into()));
        let kept = std::fs::read_to_string(folder.0.join("my-ip.ps1")).unwrap();
        assert_eq!(kept, source);
        assert!(save(&folder.0, "no-title.ps1", "Remove-Item x").is_err());
        assert!(save(&folder.0, "big.ps1", &"#".repeat(MAX_SOURCE + 1)).is_err());
        assert_eq!(scripts_in(&folder.0).len(), 4);
    }

    #[test]
    fn a_script_runs_with_its_argument_as_only_text() {
        let folder = Folder::new("run");
        let source = "@echo off\nrem @bloom.title x\nrem @bloom.arg1 y\necho [%1]\nexit /b 3\n";
        let result = folder.run("say.cmd", source, Some("a b & echo out"));
        assert_eq!(result.stdout.trim(), "[\"a b & echo out\"]");
        assert_eq!((result.ok, result.exit_code), (false, 3));

        let source =
            "# @bloom.title x\nparam([string]$x)\n[Console]::Error.WriteLine('bad')\n\"<$x> ñ\"\n";
        let result = folder.run("say.ps1", source, Some("$(1+1); 'q'"));
        assert_eq!(result.stdout.trim(), "<$(1+1); 'q'> ñ");
        assert_eq!((result.stderr.trim(), result.ok), ("bad", true));
    }

    #[test]
    fn a_script_that_never_ends_is_stopped_with_what_it_started() {
        let folder = Folder::new("stop");
        let source =
            "@echo off\nrem @bloom.title x\necho first\nping -n 60 127.0.0.1 >nul\necho last\n";
        save(&folder.0, "slow.bat", source).unwrap();
        let script = scripts_in(&folder.0).remove(0);
        let start = Instant::now();
        let result = run(&script, &folder.0, None, Duration::from_secs(1)).unwrap();
        assert!(start.elapsed() < Duration::from_secs(10));
        assert_eq!((result.ok, result.exit_code), (false, -1));
        assert_eq!(result.stdout.trim(), "first");
        assert!(result.stderr.starts_with("Stopped after 1 s"));
    }

    #[test]
    fn only_a_script_that_asks_gets_an_argument() {
        let asks = describe("a.ps1", "# @bloom.title x\n# @bloom.arg1 y").unwrap();
        let quiet = describe("a.ps1", "# @bloom.title x").unwrap();
        assert_eq!(argument(&asks, Some("z".into())), Ok(Some("z".into())));
        assert_eq!(argument(&quiet, Some("z".into())), Ok(None));
        assert!(argument(&asks, Some("z\0".into())).is_err());
        assert!(argument(&asks, Some("z".repeat(MAX_ARGUMENT + 1))).is_err());
    }

    #[test]
    fn what_a_script_writes_is_text_in_any_encoding() {
        assert_eq!(text("\u{FEFF}añ".as_bytes()), "añ");
        assert_eq!(text(&"añ".as_bytes()[..2]), "a");
        // Not UTF-8: whatever the letter is on this PC, the rest stays.
        let old = text(b"a\xA4b");
        assert!(old.starts_with('a') && old.ends_with('b'));
        assert_eq!(text(b""), "");
    }
}
