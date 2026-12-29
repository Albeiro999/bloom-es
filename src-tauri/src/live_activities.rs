//! What is going on right now, as one list for the Island and the Dock: OBS
//! recording or live, what Steam and qBittorrent download, an agent that asks for
//! permission and what other programs tell through the open API. Each part is off
//! until its setting is on, and with all of them off there is no thread.

use crate::download_sources::Download;
use crate::errors::{coded, ACCESS_DENIED, NOT_FOUND};
use crate::monitors::{emit_to_role, labels_for_role_with_windows, role_of_label, WindowRole};
use crate::obs::{Obs, Status};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{sync_channel, RecvTimeoutError, SyncSender};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};
use tauri::AppHandle;

const OBS: &str = "bloom-live-obs";
const STEAM: &str = "bloom-live-steam";
const QBITTORRENT: &str = "bloom-live-qbit";
const SETTINGS: [&str; 3] = [OBS, STEAM, QBITTORRENT];

const TICK: Duration = Duration::from_secs(2);
/// With OBS closed, how long until it is looked for again.
const OBS_RETRY: Duration = Duration::from_secs(10);
const DOWNLOADS_EVERY: Duration = Duration::from_secs(5);
const DONE_SHOWN: Duration = Duration::from_secs(10);
const MAX_DOWNLOADS: usize = 10;

/// How long an agent waits for an answer from the Island. Its hook gives up later
/// than this (see `agent_alerts`), so what the user presses always arrives.
pub(crate) const ANSWER_WAIT: Duration = Duration::from_secs(45);
const MAX_QUESTIONS: usize = 8;
/// The last one decides nothing: the agent asks in its own terminal.
const ANSWERS: [LiveActivityAction; 3] = [
    LiveActivityAction {
        id: "allow",
        label: "Allow",
    },
    LiveActivityAction {
        id: "deny",
        label: "Deny",
    },
    LiveActivityAction {
        id: "terminal",
        label: "Terminal",
    },
];

/// The page translates `label` by the `id`.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct LiveActivityAction {
    pub id: &'static str,
    pub label: &'static str,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LiveActivityItem {
    pub id: String,
    /// `obs`, `steam`, `qbittorrent`, `agent` or `api`.
    pub source: &'static str,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    /// From 0 to 1.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub progress: Option<f32>,
    /// `live`, `recording`, `downloading`, `waiting` or `done`.
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actions: Option<Vec<LiveActivityAction>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

// ── The list ──

/// What the worker saw last.
static WATCHED: Mutex<Vec<LiveActivityItem>> = Mutex::new(Vec::new());

fn current() -> Vec<LiveActivityItem> {
    let mut items: Vec<_> = lock(&QUESTIONS).iter().map(|q| q.item.clone()).collect();
    items.extend(lock(&WATCHED).iter().cloned());
    items.extend(crate::open_api::activities());
    items
}

/// Sends the whole list. One at a time, so that the last one sent is the newest.
pub(crate) fn publish(app: &AppHandle) {
    static SENDING: Mutex<()> = Mutex::new(());
    let _one = lock(&SENDING);
    let items = current();
    for role in [WindowRole::Notch, WindowRole::Dock] {
        emit_to_role(app, role, "live-activities-update", items.clone());
    }
}

#[tauri::command]
pub fn get_live_activities() -> Vec<LiveActivityItem> {
    current()
}

// ── An agent that asks for permission ──

/// Allowed or not, or `None` to let the agent ask in its terminal.
type Answer = Option<bool>;

struct Question {
    /// `agent:session`, to drop it when that session goes on without an answer.
    session: String,
    item: LiveActivityItem,
    answer: SyncSender<Answer>,
}

static QUESTIONS: Mutex<Vec<Question>> = Mutex::new(Vec::new());

/// Shows what an agent wants to do and waits for the user. `gone` tells whether the
/// agent stopped waiting.
pub(crate) fn ask(
    app: &AppHandle,
    session: String,
    title: String,
    subtitle: String,
    gone: impl Fn() -> bool,
) -> Answer {
    let seen = |role| !labels_for_role_with_windows(app, role).is_empty();
    if crate::services::away() || !(seen(WindowRole::Notch) || seen(WindowRole::Dock)) {
        return None;
    }
    let id = format!("agent:{}", crate::local_http::new_key().ok()?);
    let (answer, answers) = sync_channel(1);
    {
        let mut questions = lock(&QUESTIONS);
        if questions.len() >= MAX_QUESTIONS {
            return None;
        }
        questions.push(Question {
            session,
            item: LiveActivityItem {
                id: id.clone(),
                source: "agent",
                title,
                subtitle: Some(subtitle),
                progress: None,
                state: "waiting",
                accent: None,
                actions: Some(ANSWERS.to_vec()),
            },
            answer,
        });
    }
    publish(app);
    let until = Instant::now() + ANSWER_WAIT;
    let answer = loop {
        match answers.recv_timeout(Duration::from_millis(250)) {
            Ok(answer) => break answer,
            Err(RecvTimeoutError::Disconnected) => break None,
            Err(RecvTimeoutError::Timeout) if Instant::now() >= until || gone() => {
                lock(&QUESTIONS).retain(|question| question.item.id != id);
                // Answered just before it was taken away.
                break answers.try_recv().ok().flatten();
            }
            Err(RecvTimeoutError::Timeout) => {}
        }
    };
    publish(app);
    answer
}

/// The session went on: whatever it was asking is settled.
pub(crate) fn drop_questions(session: &str) {
    lock(&QUESTIONS).retain(|question| question.session != session);
}

/// Hands the user's answer to the agent that waits for it, once.
fn settle(questions: &mut Vec<Question>, id: &str, action: &str) -> Result<(), String> {
    let answer = match action {
        "allow" => Some(true),
        "deny" => Some(false),
        "terminal" => None,
        _ => return Err(coded(NOT_FOUND, "unknown action")),
    };
    let index = questions
        .iter()
        .position(|question| question.item.id == id)
        .ok_or_else(|| coded(NOT_FOUND, "nobody waits for this answer"))?;
    let question = questions.remove(index);
    question
        .answer
        .try_send(answer)
        .map_err(|_| coded(NOT_FOUND, "nobody waits for this answer"))
}

/// Only from the windows where the question is shown.
#[tauri::command]
pub fn respond_live_activity_action(
    window: tauri::Window,
    id: String,
    action_id: String,
) -> Result<(), String> {
    let role = role_of_label(window.label());
    if !matches!(role, Some(WindowRole::Notch | WindowRole::Dock)) {
        return Err(coded(ACCESS_DENIED, "only from the Island or the Dock"));
    }
    settle(&mut lock(&QUESTIONS), &id, &action_id)
}

// ── OBS and downloads ──

fn from_obs(status: Status) -> Vec<LiveActivityItem> {
    let item = |id: &str, state, time| LiveActivityItem {
        id: id.into(),
        source: "obs",
        title: "OBS Studio".into(),
        subtitle: Some(time),
        progress: None,
        state,
        accent: None,
        actions: None,
    };
    let live = status.live.map(|time| item("obs:stream", "live", time));
    let state = if status.paused {
        "waiting"
    } else {
        "recording"
    };
    let recording = status.recording.map(|time| item("obs:record", state, time));
    live.into_iter().chain(recording).collect()
}

/// Which downloads to show: the ones under way, and for a moment the ones that were
/// seen under way and ended. What was complete from the start says nothing new.
#[derive(Default)]
struct Downloads {
    going: HashSet<String>,
    ended: HashMap<String, Instant>,
}

impl Downloads {
    fn show(&mut self, found: Vec<Download>, now: Instant) -> Vec<LiveActivityItem> {
        if self.going.len() > 500 {
            self.going.clear();
        }
        for download in &found {
            if !download.done {
                self.going.insert(download.id.clone());
                self.ended.remove(&download.id);
            } else if self.going.remove(&download.id) {
                self.ended.insert(download.id.clone(), now);
            }
        }
        self.ended
            .retain(|_, at| now.duration_since(*at) < DONE_SHOWN);
        found
            .into_iter()
            .filter(|download| !download.done || self.ended.contains_key(&download.id))
            .take(MAX_DOWNLOADS)
            .map(|download| LiveActivityItem {
                source: if download.id.starts_with("steam:") {
                    "steam"
                } else {
                    "qbittorrent"
                },
                id: download.id,
                title: download.name,
                subtitle: None,
                progress: Some(download.progress),
                state: if download.done { "done" } else { "downloading" },
                accent: None,
                actions: None,
            })
            .collect()
    }
}

#[derive(Default)]
struct Watcher {
    obs: Option<Obs>,
    obs_tried: Option<Instant>,
    downloads: Downloads,
    downloads_seen: Option<(Instant, Vec<LiveActivityItem>)>,
}

impl Watcher {
    fn obs(&mut self) -> Vec<LiveActivityItem> {
        if self.obs.is_none() {
            if self.obs_tried.is_some_and(|at| at.elapsed() < OBS_RETRY) {
                return Vec::new();
            }
            self.obs_tried = Some(Instant::now());
            self.obs = Obs::connect().ok();
        }
        let status = self.obs.as_mut().map(Obs::status);
        match status {
            Some(Ok(status)) => from_obs(status),
            // Closed, or it stopped answering.
            _ => {
                self.obs = None;
                Vec::new()
            }
        }
    }

    fn downloads(&mut self, steam: bool, qbittorrent: bool) -> Vec<LiveActivityItem> {
        if let Some((at, seen)) = &self.downloads_seen {
            if at.elapsed() < DOWNLOADS_EVERY {
                return seen.clone();
            }
        }
        let mut found = Vec::new();
        if steam {
            found.extend(crate::download_sources::steam());
        }
        if qbittorrent {
            let torrents = crate::download_sources::qbittorrent();
            found.extend(tauri::async_runtime::block_on(torrents));
        }
        let shown = self.downloads.show(found, Instant::now());
        self.downloads_seen = Some((Instant::now(), shown.clone()));
        shown
    }

    fn look(&mut self, [obs, steam, qbittorrent]: [bool; 3]) -> Vec<LiveActivityItem> {
        let mut items = Vec::new();
        if obs {
            items = self.obs();
        } else {
            self.obs = None;
        }
        if steam || qbittorrent {
            items.extend(self.downloads(steam, qbittorrent));
        }
        items
    }
}

fn wanted(app: &AppHandle) -> [bool; 3] {
    SETTINGS.map(|key| crate::utils::get_setting_str(app, key).as_deref() == Some("true"))
}

fn note(app: &AppHandle, items: Vec<LiveActivityItem>) {
    let changed = {
        let mut watched = lock(&WATCHED);
        let changed = *watched != items;
        *watched = items;
        changed
    };
    if changed {
        publish(app);
    }
}

static RUNNING: AtomicBool = AtomicBool::new(false);

fn follow(app: &AppHandle) {
    if wanted(app) == [false; 3] || RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut watcher = Watcher::default();
        loop {
            let on = wanted(&app);
            if on != [false; 3] {
                // Nobody looks at a locked PC.
                if !crate::services::away() {
                    note(&app, watcher.look(on));
                }
                std::thread::sleep(TICK);
                continue;
            }
            watcher = Watcher::default();
            note(&app, Vec::new());
            RUNNING.store(false, Ordering::SeqCst);
            // Turned on again meanwhile: go on, unless a new thread already did.
            if wanted(&app) == [false; 3] || RUNNING.swap(true, Ordering::SeqCst) {
                break;
            }
        }
    });
}

pub fn start(app: &AppHandle) {
    follow(app);
    for key in SETTINGS {
        crate::utils::on_setting_change(app, key, follow);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn download(id: &str, done: bool) -> Download {
        Download {
            id: id.into(),
            name: "Portal 2".into(),
            progress: if done { 1.0 } else { 0.5 },
            done,
        }
    }

    #[test]
    fn a_download_that_ends_stays_a_moment_and_old_ones_never_show() {
        let mut downloads = Downloads::default();
        let start = Instant::now();
        let mut states = |found: Vec<Download>, seconds: u64| -> Vec<(String, &'static str)> {
            let now = start + Duration::from_secs(seconds);
            let shown = downloads.show(found, now).into_iter();
            shown.map(|item| (item.id, item.state)).collect()
        };
        let old = || download("qbittorrent:aa", true);
        assert_eq!(
            states(vec![old(), download("steam:620", false)], 0),
            [("steam:620".into(), "downloading")]
        );
        // Steam goes through a moment that is neither one nor the other.
        assert!(states(vec![old()], 5).is_empty());
        let ended = || vec![old(), download("steam:620", true)];
        assert_eq!(states(ended(), 10), [("steam:620".into(), "done")]);
        assert_eq!(states(ended(), 19).len(), 1);
        assert!(states(ended(), 20).is_empty());
        // Updated later: it counts as new.
        assert_eq!(states(vec![download("steam:620", false)], 30).len(), 1);
    }

    #[test]
    fn obs_shows_what_it_does_and_nothing_when_idle() {
        assert!(from_obs(Status::default()).is_empty());
        let both = from_obs(Status {
            live: Some("00:01:00".into()),
            recording: Some("00:00:30".into()),
            paused: true,
        });
        let states: Vec<_> = both.iter().map(|i| (i.id.as_str(), i.state)).collect();
        assert_eq!(states, [("obs:stream", "live"), ("obs:record", "waiting")]);
        assert_eq!(both[1].subtitle.as_deref(), Some("00:00:30"));
    }

    #[test]
    fn an_answer_reaches_its_question_only_once() {
        let question = |id: &str| {
            let (answer, answers) = sync_channel(1);
            let mut item = from_obs(Status {
                live: Some(String::new()),
                ..Status::default()
            })
            .remove(0);
            item.id = id.into();
            let session = "claude:s1".into();
            let question = Question {
                session,
                item,
                answer,
            };
            (question, answers)
        };
        let (first, first_answers) = question("agent:1");
        let (second, second_answers) = question("agent:2");
        let mut questions = vec![first, second];
        for (id, action) in [
            ("agent:1", "always"),
            ("agent:3", "allow"),
            ("obs:record", "allow"),
        ] {
            assert!(settle(&mut questions, id, action).is_err());
        }
        assert_eq!(questions.len(), 2);
        settle(&mut questions, "agent:2", "allow").unwrap();
        assert_eq!(second_answers.try_recv(), Ok(Some(true)));
        assert!(settle(&mut questions, "agent:2", "deny").is_err());
        settle(&mut questions, "agent:1", "terminal").unwrap();
        assert_eq!(first_answers.try_recv(), Ok(None));
        assert!(questions.is_empty());
        // What each button does is known.
        for action in ANSWERS {
            let (waiting, _answers) = question("agent:4");
            assert!(settle(&mut vec![waiting], "agent:4", action.id).is_ok());
        }
    }

    #[test]
    fn what_is_not_known_is_left_out_of_the_json() {
        let item = from_obs(Status {
            live: Some("00:01:00".into()),
            ..Status::default()
        });
        assert_eq!(
            serde_json::to_value(&item[0]).unwrap(),
            serde_json::json!({
                "id": "obs:stream", "source": "obs", "title": "OBS Studio",
                "subtitle": "00:01:00", "state": "live"
            })
        );
    }
}
