//! Progress of browser downloads and Explorer copies, for the Island.
//!
//! Downloads: the real Downloads folder is watched for the files browsers
//! write while downloading (`.crdownload` in Chrome and Edge, `.part` in
//! Firefox). The total isn't known, so only the size so far is reported.
//!
//! Copies: Explorer's progress window (class `OperationStatusWindow`) exposes
//! a progress bar through UI Automation. It's only looked at while that window
//! exists. If UI Automation fails, the copy is reported without a percentage.
//! Explorer uses the same window for moves and deletes, so it's reported as a
//! file operation.
//!
//! Off by default (`bloom-notch-transfers-enabled`). While the setting is off
//! nothing is watched and nothing is emitted: the worker thread only wakes up
//! once a second to read the setting, and the folder watcher thread isn't even
//! created until the setting is first on.

use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter};
use windows::core::{w, Interface, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, ReadDirectoryChangesW, FILE_FLAG_BACKUP_SEMANTICS, FILE_LIST_DIRECTORY,
    FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE, FILE_SHARE_DELETE,
    FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::{
    CUIAutomation8, IUIAutomation, IUIAutomation2, TreeScope_Descendants,
    UIA_ControlTypePropertyId, UIA_ProgressBarControlTypeId, UIA_RangeValueMaximumPropertyId,
    UIA_RangeValueMinimumPropertyId, UIA_RangeValueValuePropertyId,
};
use windows::Win32::UI::Shell::{FOLDERID_Downloads, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, IsWindowVisible};

/// How often the worker looks: the setting, the copy window, and the size of
/// partial downloads.
const TICK: Duration = Duration::from_secs(1);
/// The id of the one copy the Island follows.
const COPY_ID: &str = "copy";
/// Set by the folder watcher when a file is created, renamed or deleted in
/// Downloads, so the worker looks at the folder. Starts set: the first look
/// finds downloads that were already in progress.
static FOLDER_CHANGED: AtomicBool = AtomicBool::new(true);
/// True while the folder watcher thread is running. It ends if the folder
/// can't be watched anymore (moved, renamed), and the worker starts a new one.
static WATCHER_ALIVE: AtomicBool = AtomicBool::new(false);
/// Ticks a partial download can go without growing before it's treated as
/// abandoned (paused, interrupted, left behind by a crash).
const STALE_TICKS: u32 = 30;
/// A partial not written to for this long is left over, not a download.
const STALE_AGE: Duration = Duration::from_secs(60);
/// Ticks to wait before starting a new folder watcher after one ended.
const WATCHER_RETRY_TICKS: u32 = 5;
/// How recently a file must have been written to be taken as the one a
/// vanished partial was renamed to.
const RENAME_WINDOW: Duration = Duration::from_secs(10);

/// A transfer's progress, as sent in `transfer-update`. A download that is
/// `done` with 0 bytes was cancelled; with bytes, it finished.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TransferUpdate {
    pub id: String,
    /// "download" or "copy".
    pub kind: &'static str,
    pub name: String,
    pub bytes: u64,
    pub percent: Option<u8>,
    pub done: bool,
}

/// The file a browser's partial download will become: `"x.zip.crdownload"`
/// is `"x.zip"`, `"x.part"` is `"x"`. Anything else isn't a partial.
pub fn classify_partial(file_name: &str) -> Option<String> {
    for suffix in [".crdownload", ".part"] {
        let Some(cut) = file_name.len().checked_sub(suffix.len()) else {
            continue;
        };
        if cut > 0
            && file_name.is_char_boundary(cut)
            && file_name[cut..].eq_ignore_ascii_case(suffix)
        {
            return Some(file_name[..cut].to_string());
        }
    }
    None
}

/// Chrome and Edge sometimes download to `Unconfirmed 123456.crdownload` and
/// only rename it to the real name at the end: that name means nothing.
pub fn is_placeholder_name(name: &str) -> bool {
    match (name.get(..12), name.get(12..)) {
        (Some(prefix), Some(digits)) => {
            prefix.eq_ignore_ascii_case("unconfirmed ")
                && !digits.is_empty()
                && digits.bytes().all(|b| b.is_ascii_digit())
        }
        _ => false,
    }
}

/// The name shown in the Island: empty for a placeholder name.
fn display_name(name: &str) -> String {
    if is_placeholder_name(name) {
        String::new()
    } else {
        name.to_string()
    }
}

/// The file a vanished partial was renamed to when it isn't its expected
/// final name: a regular file written in the last few seconds and at least as
/// big as the partial was. Candidates are (name, size, age); the closest in
/// size wins, then the newest.
pub fn pick_renamed(candidates: &[(String, u64, Duration)], min_size: u64) -> Option<String> {
    candidates
        .iter()
        .filter(|(name, size, age)| {
            *size >= min_size && *age <= RENAME_WINDOW && classify_partial(name).is_none()
        })
        .min_by_key(|(_, size, age)| (*size, *age))
        .map(|(name, _, _)| name.clone())
}

/// A progress bar's position as 0-100, or None when its range is unusable.
pub fn percent_from_range(value: f64, min: f64, max: f64) -> Option<u8> {
    if !value.is_finite() || !min.is_finite() || !max.is_finite() || max <= min {
        return None;
    }
    Some(
        ((value - min) / (max - min) * 100.0)
            .round()
            .clamp(0.0, 100.0) as u8,
    )
}

/// The partial downloads seen on the last look at the folder.
#[derive(Default)]
pub struct DownloadTracker {
    /// Partial file name -> (final name, last size, ticks without growing).
    active: HashMap<String, (String, u64, u32)>,
    /// Partials that stopped growing, with their size. Nothing is sent for
    /// them unless they grow again.
    stale: HashMap<String, u64>,
}

impl DownloadTracker {
    pub fn is_active(&self) -> bool {
        !self.active.is_empty()
    }

    pub fn clear(&mut self) {
        self.active.clear();
        self.stale.clear();
    }

    /// Takes the partials now in the folder (file name and size) and returns
    /// what changed: progress for each, and `done` for those that are gone.
    /// `finished_name` takes a gone partial's expected final name and last
    /// size, and returns the name of the file it became, if any: that
    /// separates a finished download from a cancelled one.
    pub fn update(
        &mut self,
        partials: &[(String, u64)],
        finished_name: impl Fn(&str, u64) -> Option<String>,
    ) -> Vec<TransferUpdate> {
        let mut updates = Vec::new();
        let mut seen: Vec<&str> = Vec::new();
        for (file, size) in partials {
            let Some(name) = classify_partial(file) else {
                continue;
            };
            seen.push(file);
            if let Some(&last) = self.stale.get(file) {
                if *size <= last {
                    continue;
                }
                self.stale.remove(file);
            }
            let idle = match self.active.get(file) {
                Some(&(_, last, idle)) if *size <= last => idle + 1,
                _ => 0,
            };
            let mut update = TransferUpdate {
                id: file.clone(),
                kind: "download",
                name: display_name(&name),
                bytes: *size,
                percent: None,
                done: false,
            };
            if idle >= STALE_TICKS {
                self.active.remove(file);
                self.stale.insert(file.clone(), *size);
                update.bytes = 0;
                update.done = true;
            } else {
                self.active.insert(file.clone(), (name, *size, idle));
            }
            updates.push(update);
        }
        self.stale.retain(|file, _| seen.contains(&file.as_str()));
        let mut gone: Vec<String> = self
            .active
            .keys()
            .filter(|file| !seen.contains(&file.as_str()))
            .cloned()
            .collect();
        gone.sort();
        for file in gone {
            if let Some((name, size, _)) = self.active.remove(&file) {
                let finished = finished_name(&name, size);
                updates.push(TransferUpdate {
                    id: file,
                    kind: "download",
                    bytes: if finished.is_some() { size.max(1) } else { 0 },
                    name: finished.unwrap_or_else(|| display_name(&name)),
                    percent: None,
                    done: true,
                });
            }
        }
        updates
    }
}

/// The real Downloads folder, wherever the user moved it.
fn downloads_dir() -> Option<PathBuf> {
    unsafe {
        let path = SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None).ok()?;
        let text = path.to_string().ok();
        CoTaskMemFree(Some(path.0 as *const core::ffi::c_void));
        text.filter(|p| !p.is_empty()).map(PathBuf::from)
    }
}

/// Partial downloads in the folder, with their size so far. Those not written
/// to for a minute are left over from interrupted downloads: not listed.
fn scan_partials(dir: &Path) -> Vec<(String, u64)> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let file = entry.file_name().to_string_lossy().into_owned();
            classify_partial(&file)?;
            // By path, not `entry.metadata()`: that one reads the directory
            // entry, which NTFS only updates when the browser closes the file.
            let meta = std::fs::metadata(entry.path())
                .ok()
                .filter(|m| m.is_file())?;
            let recent = meta
                .modified()
                .ok()
                .and_then(|time| SystemTime::now().duration_since(time).ok())
                .is_none_or(|age| age < STALE_AGE);
            recent.then_some((file, meta.len()))
        })
        .collect()
}

/// Files in the folder written or created in the last few seconds, with their
/// size and age, for `pick_renamed`.
fn scan_recent_files(dir: &Path) -> Vec<(String, u64, Duration)> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let now = SystemTime::now();
    let age_of = |time: std::io::Result<SystemTime>| {
        time.ok()
            .map(|time| now.duration_since(time).unwrap_or_default())
    };
    entries
        .flatten()
        .filter_map(|entry| {
            // By path, as in `scan_partials`.
            let meta = std::fs::metadata(entry.path())
                .ok()
                .filter(|m| m.is_file())?;
            let age = match (age_of(meta.modified()), age_of(meta.created())) {
                (Some(a), Some(b)) => a.min(b),
                (a, b) => a.or(b)?,
            };
            let name = entry.file_name().to_string_lossy().into_owned();
            (age <= RENAME_WINDOW).then_some((name, meta.len(), age))
        })
        .collect()
}

/// Blocks on the folder's changes and flags them. It only needs to know that
/// a file was created, renamed, deleted or written to (a resumed download):
/// sizes are polled while a download is going. Uses no CPU while nothing
/// changes in the folder. Ends if the folder can't be watched anymore.
fn watch_folder(dir: PathBuf) {
    watch_folder_inner(dir);
    WATCHER_ALIVE.store(false, Ordering::Relaxed);
}

fn watch_folder_inner(dir: PathBuf) {
    unsafe {
        let wide: Vec<u16> = dir
            .to_string_lossy()
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let Ok(handle) = CreateFileW(
            PCWSTR(wide.as_ptr()),
            FILE_LIST_DIRECTORY.0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS,
            None,
        ) else {
            return;
        };
        let mut buffer = [0u32; 1024];
        loop {
            let mut returned = 0u32;
            let read = ReadDirectoryChangesW(
                handle,
                buffer.as_mut_ptr().cast(),
                std::mem::size_of_val(&buffer) as u32,
                false,
                FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_LAST_WRITE,
                Some(&mut returned),
                None,
                None,
            );
            if read.is_err() {
                break;
            }
            FOLDER_CHANGED.store(true, Ordering::Relaxed);
        }
        let _ = CloseHandle(handle);
    }
}

/// The percentage on Explorer's progress window, or None if UI Automation
/// can't read it.
unsafe fn read_copy_percent(automation: &IUIAutomation, window: HWND) -> Option<u8> {
    let root = automation.ElementFromHandle(window).ok()?;
    let condition = automation
        .CreatePropertyCondition(
            UIA_ControlTypePropertyId,
            &VARIANT::from(UIA_ProgressBarControlTypeId.0),
        )
        .ok()?;
    let bar = root.FindFirst(TreeScope_Descendants, &condition).ok()?;
    let number = |property| -> Option<f64> {
        f64::try_from(&bar.GetCurrentPropertyValue(property).ok()?).ok()
    };
    let value = number(UIA_RangeValueValuePropertyId)?;
    let min = number(UIA_RangeValueMinimumPropertyId).unwrap_or(0.0);
    let max = number(UIA_RangeValueMaximumPropertyId).unwrap_or(100.0);
    percent_from_range(value, min, max)
}

fn new_automation() -> Option<IUIAutomation> {
    unsafe {
        let automation: IUIAutomation =
            CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).ok()?;
        // A stuck Explorer must not hang the worker.
        if let Ok(options) = automation.cast::<IUIAutomation2>() {
            let _ = options.SetConnectionTimeout(1000);
            let _ = options.SetTransactionTimeout(2000);
        }
        Some(automation)
    }
}

const SETTING: &str = "bloom-notch-transfers-enabled";
/// Whether the thread runs. It ends by itself when the setting goes off.
static RUNNING: AtomicBool = AtomicBool::new(false);

fn enabled(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, SETTING).as_deref() == Some("true")
}

fn send(app: &AppHandle, update: &TransferUpdate) {
    // Only the main window listens to this event.
    let _ = app.emit_to("main", "transfer-update", update);
}

/// What the worker keeps between ticks.
#[derive(Default)]
struct Worker {
    downloads: DownloadTracker,
    watching: bool,
    /// Ticks left before a new watcher is started, once the last one ended.
    watcher_wait: u32,
    dir: Option<PathBuf>,
    /// Some while an Explorer progress window was there on the last tick,
    /// holding the UI Automation client once it's created.
    copy: Option<Option<IUIAutomation>>,
    /// Last copy update sent, to skip identical ones.
    last_copy: Option<TransferUpdate>,
}

impl Worker {
    fn reset(&mut self) {
        self.downloads.clear();
        self.copy = None;
        self.last_copy = None;
        FOLDER_CHANGED.store(true, Ordering::Relaxed);
    }

    fn tick(&mut self, app: &AppHandle) {
        self.tick_downloads(app);
        self.tick_copy(app);
    }

    fn tick_downloads(&mut self, app: &AppHandle) {
        if self.watching && !WATCHER_ALIVE.load(Ordering::Relaxed) {
            if self.watcher_wait == 0 {
                self.watcher_wait = WATCHER_RETRY_TICKS;
            }
            self.watcher_wait -= 1;
            if self.watcher_wait == 0 {
                self.watching = false;
            }
        }
        if !self.watching {
            self.watching = true;
            self.dir = downloads_dir();
            FOLDER_CHANGED.store(true, Ordering::Relaxed);
            if let Some(dir) = self.dir.clone() {
                WATCHER_ALIVE.store(true, Ordering::Relaxed);
                std::thread::spawn(move || watch_folder(dir));
            }
        }
        let Some(dir) = self.dir.as_deref() else {
            return;
        };
        // The folder is only read after it changed, or while a download is
        // going, to follow its size.
        if !FOLDER_CHANGED.swap(false, Ordering::Relaxed) && !self.downloads.is_active() {
            return;
        }
        let partials = scan_partials(dir);
        for update in self.downloads.update(&partials, |name, size| {
            if dir.join(name).exists() {
                Some(name.to_string())
            } else {
                pick_renamed(&scan_recent_files(dir), size)
            }
        }) {
            send(app, &update);
        }
    }

    fn tick_copy(&mut self, app: &AppHandle) {
        // Looking for the window is cheap; UI Automation is only used while it exists.
        // Explorer creates the window before showing it: a hidden one isn't a copy.
        let window = unsafe { FindWindowW(w!("OperationStatusWindow"), None) }
            .ok()
            .filter(|window| unsafe { IsWindowVisible(*window) }.as_bool());
        let update = |percent, done| TransferUpdate {
            id: COPY_ID.into(),
            kind: "copy",
            name: String::new(),
            bytes: 0,
            percent,
            done,
        };
        match window {
            Some(window) => {
                let automation = self.copy.get_or_insert(None);
                if automation.is_none() {
                    *automation = new_automation();
                }
                let percent = automation
                    .as_ref()
                    .and_then(|automation| unsafe { read_copy_percent(automation, window) });
                let progress = update(percent, false);
                if self.last_copy.as_ref() != Some(&progress) {
                    send(app, &progress);
                    self.last_copy = Some(progress);
                }
            }
            None => {
                if self.copy.take().is_some() {
                    self.last_copy = None;
                    send(app, &update(None, true));
                }
            }
        }
    }
}

/// Starts the worker. It does nothing until the setting is on.
pub fn setup(app: AppHandle) {
    follow_setting(&app);
    crate::utils::on_setting_change(&app, SETTING, follow_setting);
}

fn follow_setting(app: &AppHandle) {
    if !enabled(app) || RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let _com = crate::com::ComGuard::mta();
        let mut worker = Worker::default();
        loop {
            std::thread::sleep(TICK);
            if enabled(&app) {
                worker.tick(&app);
                continue;
            }
            worker.reset();
            RUNNING.store(false, Ordering::SeqCst);
            // Turned on again meanwhile: go on, unless a new thread already did.
            if !enabled(&app) || RUNNING.swap(true, Ordering::SeqCst) {
                break;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_chrome_and_firefox_partials() {
        assert_eq!(classify_partial("x.zip.crdownload"), Some("x.zip".into()));
        assert_eq!(classify_partial("x.part"), Some("x".into()));
        assert_eq!(
            classify_partial("Unconfirmed 123.crdownload"),
            Some("Unconfirmed 123".into())
        );
        assert_eq!(
            classify_partial("Video.MP4.CRDOWNLOAD"),
            Some("Video.MP4".into())
        );
    }

    #[test]
    fn other_files_are_not_partials() {
        assert_eq!(classify_partial("notas.txt"), None);
        assert_eq!(classify_partial("x.part.txt"), None);
        assert_eq!(classify_partial(".part"), None);
        assert_eq!(classify_partial(".crdownload"), None);
        assert_eq!(classify_partial(""), None);
        assert_eq!(classify_partial("canción.part"), Some("canción".into()));
    }

    #[test]
    fn percent_scales_and_clamps() {
        assert_eq!(percent_from_range(50.0, 0.0, 100.0), Some(50));
        assert_eq!(percent_from_range(0.0, 0.0, 100.0), Some(0));
        assert_eq!(percent_from_range(33.6, 0.0, 100.0), Some(34));
        assert_eq!(percent_from_range(150.0, 0.0, 100.0), Some(100));
        assert_eq!(percent_from_range(-5.0, 0.0, 100.0), Some(0));
        assert_eq!(percent_from_range(5.0, 0.0, 10.0), Some(50));
    }

    #[test]
    fn percent_rejects_unusable_ranges() {
        assert_eq!(percent_from_range(5.0, 10.0, 10.0), None);
        assert_eq!(percent_from_range(5.0, 10.0, 0.0), None);
        assert_eq!(percent_from_range(f64::NAN, 0.0, 100.0), None);
    }

    fn partial(name: &str, size: u64) -> (String, u64) {
        (name.to_string(), size)
    }

    #[test]
    fn tracker_reports_growth() {
        let mut tracker = DownloadTracker::default();
        assert!(!tracker.is_active());
        let first = tracker.update(&[partial("a.zip.crdownload", 100)], |_, _| None);
        assert_eq!(
            first,
            vec![TransferUpdate {
                id: "a.zip.crdownload".into(),
                kind: "download",
                name: "a.zip".into(),
                bytes: 100,
                percent: None,
                done: false,
            }]
        );
        assert!(tracker.is_active());
        let second = tracker.update(&[partial("a.zip.crdownload", 250)], |_, _| None);
        assert_eq!(second.len(), 1);
        assert_eq!(second[0].bytes, 250);
    }

    #[test]
    fn tracker_reports_finished_when_the_final_file_exists() {
        let mut tracker = DownloadTracker::default();
        tracker.update(&[partial("a.zip.crdownload", 900)], |_, _| None);
        let done = tracker.update(&[], |name, _| (name == "a.zip").then(|| name.to_string()));
        assert_eq!(done.len(), 1);
        assert!(done[0].done);
        assert_eq!(done[0].name, "a.zip");
        assert_eq!(done[0].bytes, 900);
        assert!(!tracker.is_active());
        assert!(tracker
            .update(&[], |name, _| Some(name.to_string()))
            .is_empty());
    }

    #[test]
    fn tracker_reports_cancelled_with_zero_bytes() {
        let mut tracker = DownloadTracker::default();
        tracker.update(&[partial("a.zip.crdownload", 900)], |_, _| None);
        let done = tracker.update(&[], |_, _| None);
        assert_eq!(done.len(), 1);
        assert!(done[0].done);
        assert_eq!(done[0].bytes, 0);
    }

    #[test]
    fn tracker_follows_several_downloads_and_ignores_other_files() {
        let mut tracker = DownloadTracker::default();
        let updates = tracker.update(
            &[
                partial("a.zip.crdownload", 1),
                partial("b.part", 2),
                partial("notas.txt", 3),
            ],
            |_, _| None,
        );
        assert_eq!(updates.len(), 2);
        let after = tracker.update(&[partial("b.part", 5)], |name, _| {
            (name == "a.zip").then(|| name.to_string())
        });
        assert_eq!(after.len(), 2);
        assert!(after
            .iter()
            .any(|u| u.id == "a.zip.crdownload" && u.done && u.bytes == 1));
        assert!(after
            .iter()
            .any(|u| u.id == "b.part" && !u.done && u.bytes == 5));
    }

    #[test]
    fn tracker_drops_a_partial_that_never_grows() {
        let mut tracker = DownloadTracker::default();
        let file = [partial("old.crdownload", 500)];
        let first = tracker.update(&file, |_, _| None);
        assert_eq!(first.len(), 1);
        assert!(!first[0].done);
        for _ in 1..STALE_TICKS {
            let same = tracker.update(&file, |_, _| None);
            assert_eq!(same.len(), 1);
            assert!(!same[0].done);
        }
        let dropped = tracker.update(&file, |_, _| None);
        assert_eq!(dropped.len(), 1);
        assert!(dropped[0].done);
        assert_eq!(dropped[0].bytes, 0);
        assert!(!tracker.is_active());
        assert!(tracker.update(&file, |_, _| None).is_empty());
        assert!(tracker.update(&file, |_, _| None).is_empty());
    }

    #[test]
    fn tracker_revives_a_stale_partial_that_grows() {
        let mut tracker = DownloadTracker::default();
        let file = [partial("old.crdownload", 500)];
        for _ in 0..=STALE_TICKS {
            tracker.update(&file, |_, _| None);
        }
        assert!(!tracker.is_active());
        let grown = tracker.update(&[partial("old.crdownload", 900)], |_, _| None);
        assert_eq!(grown.len(), 1);
        assert!(!grown[0].done);
        assert_eq!(grown[0].bytes, 900);
        assert!(tracker.is_active());
    }

    #[test]
    fn tracker_forgets_a_stale_partial_that_is_deleted() {
        let mut tracker = DownloadTracker::default();
        let file = [partial("old.crdownload", 500)];
        for _ in 0..=STALE_TICKS {
            tracker.update(&file, |_, _| None);
        }
        assert!(tracker.update(&[], |_, _| None).is_empty());
        let again = tracker.update(&file, |_, _| None);
        assert_eq!(again.len(), 1);
        assert!(!again[0].done);
    }

    #[test]
    fn scan_skips_old_partials() {
        let dir = std::env::temp_dir().join(format!("bloom-transfers-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let old = dir.join("old.crdownload");
        let new = dir.join("new.crdownload");
        std::fs::write(&old, b"x").unwrap();
        std::fs::write(&new, b"x").unwrap();
        let long_ago = SystemTime::now() - Duration::from_secs(3600);
        std::fs::File::options()
            .write(true)
            .open(&old)
            .unwrap()
            .set_modified(long_ago)
            .unwrap();
        let found = scan_partials(&dir);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(found, vec![("new.crdownload".to_string(), 1)]);
    }

    #[test]
    fn scan_sees_growth_of_a_file_held_open() {
        use std::io::Write;
        let dir = std::env::temp_dir().join(format!("bloom-transfers-open-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut open = std::fs::File::create(dir.join("big.crdownload")).unwrap();
        open.write_all(b"x").unwrap();
        assert_eq!(scan_partials(&dir)[0].1, 1);
        open.write_all(&[0u8; 4096]).unwrap();
        let found = scan_partials(&dir);
        drop(open);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(found, vec![("big.crdownload".to_string(), 4097)]);
    }

    #[test]
    fn placeholder_names_are_hidden() {
        assert!(is_placeholder_name("Unconfirmed 123456"));
        assert!(!is_placeholder_name("Unconfirmed "));
        assert!(!is_placeholder_name("Unconfirmed report.pdf"));
        assert!(!is_placeholder_name("a.zip"));
        let mut tracker = DownloadTracker::default();
        let first = tracker.update(&[partial("Unconfirmed 42.crdownload", 10)], |_, _| None);
        assert_eq!(first[0].name, "");
    }

    #[test]
    fn picks_the_renamed_file_of_a_placeholder() {
        let recent = Duration::from_secs(1);
        let candidates = [
            ("small.txt".to_string(), 5_u64, recent),
            ("old.zip".to_string(), 900, Duration::from_secs(120)),
            ("x.zip.crdownload".to_string(), 900, recent),
            ("big.iso".to_string(), 5000, recent),
            ("setup.exe".to_string(), 1000, recent),
        ];
        assert_eq!(pick_renamed(&candidates, 900), Some("setup.exe".into()));
        assert_eq!(pick_renamed(&candidates, 6000), None);

        let mut tracker = DownloadTracker::default();
        tracker.update(&[partial("Unconfirmed 42.crdownload", 900)], |_, _| None);
        let done = tracker.update(&[], |_, size| pick_renamed(&candidates, size));
        assert_eq!(done[0].name, "setup.exe");
        assert_eq!(done[0].bytes, 900);
    }

    #[test]
    fn tracker_clear_forgets_everything() {
        let mut tracker = DownloadTracker::default();
        tracker.update(&[partial("a.part", 1)], |_, _| None);
        tracker.clear();
        assert!(!tracker.is_active());
        assert!(tracker
            .update(&[], |name, _| Some(name.to_string()))
            .is_empty());
    }
}
