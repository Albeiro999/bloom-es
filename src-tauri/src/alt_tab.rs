//! Bloom's own Alt+Tab, for whoever turns it on (`bloom-alt-tab-enabled`). The
//! keyboard hook of services.rs brings the keys, this says what they do, and the
//! overlay of the display with the pointer draws the windows. Its page brings the
//! chosen one forward (`focus_window`).

use std::cmp::Reverse;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, VIRTUAL_KEY, VK_CONTROL, VK_DOWN, VK_ESCAPE, VK_LCONTROL, VK_LEFT, VK_LMENU,
    VK_LSHIFT, VK_LWIN, VK_MENU, VK_RCONTROL, VK_RIGHT, VK_RMENU, VK_RSHIFT, VK_RWIN, VK_SHIFT,
    VK_TAB, VK_UP,
};
use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetForegroundWindow, IsIconic};

use crate::types::AppInfo;

/// Time for the page to say goodbye before its window goes back to its place.
const LEAVING: Duration = Duration::from_millis(300);
/// How often a held Alt is looked at: its release can get lost, as when the PC is
/// locked with the windows open.
const ALT_CHECK: Duration = Duration::from_millis(100);

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct AltTabWindow {
    hwnd: isize,
    title: String,
    /// Its program as the dock names it: a path, or the id of a Store app.
    exe: String,
    app_name: String,
    icon_url: Option<String>,
    thumb_url: Option<String>,
    minimized: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Key {
    Tab,
    Before,
    After,
    Escape,
    Alt,
    /// Shift, Ctrl and Win: programs have to hear of their release.
    Modifier,
    Other,
}

fn key_of(vk: VIRTUAL_KEY) -> Key {
    match vk {
        VK_TAB => Key::Tab,
        VK_LEFT | VK_UP => Key::Before,
        VK_RIGHT | VK_DOWN => Key::After,
        VK_ESCAPE => Key::Escape,
        VK_MENU | VK_LMENU | VK_RMENU => Key::Alt,
        VK_SHIFT | VK_LSHIFT | VK_RSHIFT | VK_CONTROL | VK_LCONTROL | VK_RCONTROL | VK_LWIN
        | VK_RWIN => Key::Modifier,
        _ => Key::Other,
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Step {
    Show { back: bool },
    Move(i32),
    Commit,
    Cancel,
}

/// What a key event does, and whether the program in front goes without it.
type Outcome = (Option<Step>, bool);
const PASS: Outcome = (None, false);

/// Follows Alt+Tab from its first press to the release of Alt.
#[derive(Default)]
struct Switcher {
    open: bool,
}

impl Switcher {
    /// `alt`: it was down when the key was pressed. `may_open` is only asked when
    /// Alt+Tab is pressed with nothing open.
    fn key(
        &mut self,
        key: Key,
        down: bool,
        (alt, shift): (bool, bool),
        may_open: impl FnOnce() -> bool,
    ) -> Outcome {
        if !self.open {
            if key == Key::Tab && down && alt && may_open() {
                self.open = true;
                return (Some(Step::Show { back: shift }), true);
            }
            return PASS;
        }
        if key == Key::Alt {
            if down {
                return PASS;
            }
            self.open = false;
            return (Some(Step::Commit), false);
        }
        if !alt {
            // Its release was missed. The keyboard goes back to the program.
            self.open = false;
            return (Some(Step::Cancel), false);
        }
        let step = match key {
            Key::Modifier | Key::Alt => return PASS,
            _ if !down => None,
            Key::Tab => Some(Step::Move(if shift { -1 } else { 1 })),
            Key::Before => Some(Step::Move(-1)),
            Key::After => Some(Step::Move(1)),
            Key::Escape => {
                self.open = false;
                Some(Step::Cancel)
            }
            Key::Other => None,
        };
        (step, true)
    }
}

static SWITCHER: Mutex<Switcher> = Mutex::new(Switcher { open: false });

/// Nothing is open: also where a new hook starts, whatever the last one saw.
pub(crate) fn set_closed() {
    SWITCHER.lock().unwrap_or_else(PoisonError::into_inner).open = false;
}

pub(crate) fn enabled(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, "bloom-alt-tab-enabled").as_deref() == Some("true")
}

fn is_down(key: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 }
}

/// Windows' own comes out over a game, or anything else on the whole screen, and
/// over an administrator's program, whose keys Bloom doesn't hear. With Ctrl it's
/// another shortcut, which AltGr also makes.
fn may_open(app: &AppHandle) -> bool {
    let front = unsafe { GetForegroundWindow() };
    enabled(app)
        && !is_down(VK_CONTROL)
        && !is_down(VK_LWIN)
        && !is_down(VK_RWIN)
        && crate::services::dock_popup_allowed()
        && crate::services::overlay_is_free()
        && !crate::services::is_game_running()
        && !crate::utils::is_window_fullscreen(front)
        && !crate::errors::is_elevated_window(front)
}

/// A key event of the hook. Returns whether the program in front goes without it.
/// Every key in Windows waits for this: the work is done elsewhere.
pub(crate) fn on_key(app: &AppHandle, vk: VIRTUAL_KEY, down: bool, alt: bool) -> bool {
    let mut switcher = SWITCHER.lock().unwrap_or_else(PoisonError::into_inner);
    if !switcher.open && vk != VK_TAB {
        return false;
    }
    let keys = (alt, is_down(VK_SHIFT));
    let (step, taken) = switcher.key(key_of(vk), down, keys, || may_open(app));
    drop(switcher);
    if let Some(step) = step {
        if matches!(step, Step::Show { .. }) {
            // The program in front saw Alt go down and won't see Tab: on its
            // release, it would open its menu.
            crate::services::send_start_menu_mask();
        }
        let _ = worker(app).send(step);
    }
    taken
}

fn worker(app: &AppHandle) -> &'static Sender<Step> {
    static WORKER: OnceLock<Sender<Step>> = OnceLock::new();
    WORKER.get_or_init(|| {
        let (sender, steps) = channel();
        let app = app.clone();
        std::thread::spawn(move || {
            let _com = crate::com::ComGuard::mta();
            run(&app, &steps);
        });
        sender
    })
}

fn run(app: &AppHandle, steps: &Receiver<Step>) {
    // The overlay it is on, and its turn on the whole display.
    let mut shown: Option<(String, u64)> = None;
    loop {
        let step = if shown.is_none() {
            steps.recv().ok()
        } else {
            match steps.recv_timeout(ALT_CHECK) {
                Err(RecvTimeoutError::Timeout) if is_down(VK_MENU) => continue,
                // The release may have come while looking.
                Err(RecvTimeoutError::Timeout) => Some(steps.try_recv().unwrap_or_else(|_| {
                    set_closed();
                    Step::Cancel
                })),
                step => step.ok(),
            }
        };
        let Some(step) = step else { return };
        match (step, &shown) {
            (Step::Show { back }, None) => {
                shown = show(app, back);
                if shown.is_none() {
                    set_closed();
                }
            }
            (Step::Move(delta), Some((label, _))) => {
                let _ = app.emit_to(label, "alt-tab-step", serde_json::json!({ "delta": delta }));
            }
            (Step::Commit | Step::Cancel, Some((label, turn))) => {
                let event = if step == Step::Commit {
                    // Windows only lets the program with the last input bring a
                    // window forward: that has to be this one, and not Alt.
                    std::thread::sleep(Duration::from_millis(10));
                    crate::services::send_start_menu_mask();
                    "alt-tab-commit"
                } else {
                    "alt-tab-cancel"
                };
                let _ = app.emit_to(label, event, serde_json::json!({}));
                crate::services::release_overlay(app, *turn, LEAVING);
                shown = None;
            }
            _ => {}
        }
    }
}

fn show(app: &AppHandle, back: bool) -> Option<(String, u64)> {
    let label = crate::monitors::active_overlay_label(app)?;
    let front = crate::services::dock_window_of(unsafe { GetForegroundWindow() }).0 as isize;
    let found = windows(app, front);
    if found.is_empty() {
        return None;
    }
    let is_front_listed = found[0].0.hwnd == front;
    let selected_index = first_choice(found.len(), is_front_listed, back);
    let (windows, apps): (Vec<_>, Vec<_>) = found.into_iter().unzip();
    let turn = crate::services::spread_overlay(app, &label, true)?;
    crate::services::wake_webview(app, &label);
    let show = serde_json::json!({ "windows": windows, "selected_index": selected_index });
    let _ = app.emit_to(&label, "alt-tab-show", show);
    // For the next time: getting an icon can take longer than the whole switch.
    for (window, scanned) in windows.iter().zip(apps) {
        if window.icon_url.is_none() {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let (path, name) = (scanned.path, Some(scanned.name));
                crate::commands::get_app_icon(app, path, name, scanned.hwnd, Some(true)).await
            });
        }
        if window.thumb_url.is_none() && !window.minimized {
            crate::services::queue_thumbnail(window.hwnd, 0, i64::MAX);
        }
    }
    Some((label, turn))
}

/// The one Alt+Tab goes to if nothing else is pressed: the last window used before
/// the one in front. Backwards, the oldest.
fn first_choice(count: usize, is_front_listed: bool, back: bool) -> usize {
    if back {
        count.saturating_sub(1)
    } else {
        usize::from(is_front_listed && count > 1)
    }
}

/// The one in front first, then from the last used to the oldest. Those nobody used
/// since Bloom started go after, from top to bottom as they are on the screen.
fn by_last_use(windows: &mut [AppInfo], front: isize, used: impl Fn(isize) -> i64) {
    windows.sort_by_key(|window| {
        let hwnd = window.hwnd.unwrap_or(0);
        Reverse((hwnd == front, used(hwnd)))
    });
}

fn windows(app: &AppHandle, front: isize) -> Vec<(AltTabWindow, AppInfo)> {
    let mut scan: (Vec<AppInfo>, Option<isize>) = (Vec::new(), crate::commands::settings_hwnd(app));
    unsafe {
        let _ = EnumWindows(
            Some(crate::services::enum_windows_proc),
            LPARAM(&mut scan as *mut (Vec<AppInfo>, Option<isize>) as isize),
        );
    }
    let mut found = scan.0;
    for window in &mut found {
        crate::settings_window::identify_running_window(window, scan.1);
    }
    let used = crate::state::FOCUS_TIMESTAMPS
        .get()
        .and_then(|used| Some(used.lock().ok()?.clone()))
        .unwrap_or_default();
    by_last_use(&mut found, front, |hwnd| {
        used.get(&hwnd).copied().unwrap_or(0)
    });
    let thumbs = crate::state::THUMBNAIL_CACHE
        .get()
        .and_then(|thumbs| Some(thumbs.lock().ok()?.clone()))
        .unwrap_or_default();
    found
        .into_iter()
        .filter_map(|scanned| {
            let hwnd = scanned.hwnd?;
            let window = AltTabWindow {
                hwnd,
                title: crate::workspaces::title_of(hwnd),
                app_name: crate::commands::app_display_name(&scanned.path, Some(&scanned.path)),
                icon_url: crate::commands::known_icon(
                    app,
                    &scanned.path,
                    Some(&scanned.name),
                    true,
                ),
                thumb_url: thumbs.get(&hwnd).map(|(url, _)| url.clone()),
                minimized: unsafe { IsIconic(HWND(hwnd as *mut _)) }.as_bool(),
                exe: scanned.path.clone(),
            };
            Some((window, scanned))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALT: (bool, bool) = (true, false);
    const ALT_SHIFT: (bool, bool) = (true, true);
    const NONE: (bool, bool) = (false, false);

    fn opened() -> Switcher {
        let mut switcher = Switcher::default();
        assert_eq!(
            switcher.key(Key::Tab, true, ALT, || true),
            (Some(Step::Show { back: false }), true)
        );
        switcher
    }

    #[test]
    fn only_alt_tab_opens_it_and_only_where_it_may() {
        let mut switcher = Switcher::default();
        assert_eq!(switcher.key(Key::Tab, true, NONE, || true), PASS);
        assert_eq!(switcher.key(Key::Escape, true, ALT, || true), PASS);
        assert_eq!(switcher.key(Key::Tab, false, ALT, || true), PASS);
        // In a game, Windows' own.
        assert_eq!(switcher.key(Key::Tab, true, ALT, || false), PASS);
        assert_eq!(switcher.key(Key::Alt, false, ALT, || true), PASS);
        assert_eq!(
            switcher.key(Key::Tab, true, ALT_SHIFT, || true),
            (Some(Step::Show { back: true }), true)
        );
    }

    #[test]
    fn keys_go_through_the_windows_until_alt_is_let_go() {
        let mut switcher = opened();
        let mut press = |key, down, held| switcher.key(key, down, held, || unreachable!());
        assert_eq!(press(Key::Tab, false, ALT), (None, true));
        assert_eq!(press(Key::Tab, true, ALT), (Some(Step::Move(1)), true));
        assert_eq!(press(Key::Modifier, true, ALT), PASS);
        assert_eq!(
            press(Key::Tab, true, ALT_SHIFT),
            (Some(Step::Move(-1)), true)
        );
        assert_eq!(press(Key::Modifier, false, ALT), PASS);
        assert_eq!(press(Key::Before, true, ALT), (Some(Step::Move(-1)), true));
        assert_eq!(press(Key::After, true, ALT), (Some(Step::Move(1)), true));
        // A letter is not for the program below.
        assert_eq!(press(Key::Other, true, ALT), (None, true));
        // The release of Alt always gets to it.
        assert_eq!(press(Key::Alt, false, ALT), (Some(Step::Commit), false));
        assert!(!switcher.open);
    }

    #[test]
    fn escape_leaves_everything_as_it_was() {
        let mut switcher = opened();
        let escape = switcher.key(Key::Escape, true, ALT, || true);
        assert_eq!(escape, (Some(Step::Cancel), true));
        assert_eq!(switcher.key(Key::Alt, false, ALT, || true), PASS);
    }

    #[test]
    fn a_lost_release_gives_the_keyboard_back() {
        let mut switcher = opened();
        let letter = switcher.key(Key::Other, true, NONE, || true);
        assert_eq!(letter, (Some(Step::Cancel), false));
        assert_eq!(switcher.key(Key::Other, true, NONE, || true), PASS);
    }

    #[test]
    fn windows_go_from_the_last_used_to_the_oldest() {
        let window = |hwnd| AppInfo {
            name: String::new(),
            path: String::new(),
            icon: None,
            is_running: true,
            hwnd: Some(hwnd),
            executable: None,
            all_hwnds: None,
            minimized_hwnds: Vec::new(),
        };
        let mut windows: Vec<AppInfo> = [1, 2, 3, 4, 5].map(window).into();
        by_last_use(&mut windows, 5, |hwnd| match hwnd {
            2 => 100,
            4 => 300,
            _ => 0,
        });
        let order: Vec<_> = windows.iter().filter_map(|window| window.hwnd).collect();
        assert_eq!(order, [5, 4, 2, 1, 3]);
    }

    #[test]
    fn the_first_choice_is_the_window_before_this_one() {
        assert_eq!(first_choice(4, true, false), 1);
        assert_eq!(first_choice(4, true, true), 3);
        assert_eq!(first_choice(1, true, false), 0);
        // With the desktop in front, the last window used.
        assert_eq!(first_choice(4, false, false), 0);
    }
}
