//! The door for other programs of this PC to show their progress in the Island and
//! their cards on the desktop. It only listens at 127.0.0.1, only while
//! `bloom-open-api-enabled` is on and only to who has the key of `api.json`. What
//! comes in is data to show: nothing in it is run or opened.

use crate::errors::{coded, ACCESS_DENIED};
use crate::live_activities::LiveActivityItem;
use crate::local_http::{new_key, read_request, respond, BAD_REQUEST, NOT_FOUND};
use crate::monitors::{emit_to_role, WindowRole};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const SETTING: &str = "bloom-open-api-enabled";
/// A whole card; an activity is far smaller.
const MAX_BODY: usize = 32 * 1024;
const MAX_ACTIVITIES: usize = 20;
const MAX_CARDS: usize = 20;
/// How deep a card's JSON may go. The page counts its pieces and is stricter.
const MAX_DEPTH: usize = 16;
/// Requests taken every `RATE_WINDOW`, the refused ones included.
const RATE_LIMIT: u32 = 60;
const RATE_WINDOW: Duration = Duration::from_secs(10);
/// How long an activity stays without news, in seconds.
const DEFAULT_TTL: u64 = 600;
const DONE_TTL: u64 = 10;
const STATES: [&str; 5] = ["live", "recording", "downloading", "waiting", "done"];

/// Why a request was refused: the status, and a word for whoever wrote the program.
type Refusal = (&'static str, String);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActivityInput {
    id: Option<String>,
    title: String,
    subtitle: Option<String>,
    progress: Option<f32>,
    state: Option<String>,
    accent: Option<String>,
    /// In seconds.
    ttl: Option<u64>,
}

#[derive(Default)]
struct Shown {
    activities: Vec<(LiveActivityItem, Instant)>,
    cards: Vec<Value>,
}

static SHOWN: Mutex<Shown> = Mutex::new(Shown {
    activities: Vec::new(),
    cards: Vec::new(),
});

#[derive(Debug, PartialEq)]
enum Changed {
    Activities,
    Cards,
}

fn shown() -> MutexGuard<'static, Shown> {
    SHOWN.lock().unwrap_or_else(PoisonError::into_inner)
}

fn bad(why: impl Into<String>) -> Refusal {
    (BAD_REQUEST, why.into())
}

fn is_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

/// One line of text without the characters that hide or turn around what it says.
pub(crate) fn plain_line(text: &str, max: usize) -> String {
    let hidden = |c: char| {
        c.is_control()
            || matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2069}' | '\u{FEFF}')
    };
    let line: String = text.chars().filter(|c| !hidden(*c)).take(max).collect();
    line.trim().to_string()
}

fn depth_within(value: &Value, left: usize) -> bool {
    match value {
        Value::Array(items) => left > 0 && items.iter().all(|item| depth_within(item, left - 1)),
        Value::Object(fields) => {
            left > 0 && fields.values().all(|item| depth_within(item, left - 1))
        }
        _ => true,
    }
}

fn activity(body: &[u8]) -> Result<(LiveActivityItem, Duration), Refusal> {
    let input: ActivityInput = serde_json::from_slice(body).map_err(|e| bad(e.to_string()))?;
    let id = match input.id {
        Some(id) if is_id(&id) => id,
        Some(_) => return Err(bad("id: 1 to 64 letters, digits, '.', '_' or '-'")),
        None => new_key().map_err(bad)?[..12].to_string(),
    };
    let title = plain_line(&input.title, 80);
    if title.is_empty() {
        return Err(bad("title: it is empty"));
    }
    let state = match input.state.as_deref() {
        None => STATES[0],
        Some(state) => STATES
            .into_iter()
            .find(|known| *known == state)
            .ok_or_else(|| bad(format!("state: one of {}", STATES.join(", "))))?,
    };
    let is_color = |color: &str| {
        color.len() == 7
            && color.starts_with('#')
            && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
    };
    if input
        .accent
        .as_deref()
        .is_some_and(|color| !is_color(color))
    {
        return Err(bad("accent: a color such as #7c5cff"));
    }
    let ttl = input
        .ttl
        .unwrap_or(if state == "done" {
            DONE_TTL
        } else {
            DEFAULT_TTL
        })
        .clamp(5, 24 * 60 * 60);
    let item = LiveActivityItem {
        id: format!("api:{id}"),
        source: "api",
        title,
        subtitle: input
            .subtitle
            .map(|text| plain_line(&text, 120))
            .filter(|text| !text.is_empty()),
        progress: input.progress.map(|progress| progress.clamp(0.0, 1.0)),
        state,
        accent: input.accent,
        actions: None,
    };
    Ok((item, Duration::from_secs(ttl)))
}

fn card(body: &[u8]) -> Result<Value, Refusal> {
    let card: Value = serde_json::from_slice(body).map_err(|e| bad(e.to_string()))?;
    if !card["id"].as_str().is_some_and(is_id) {
        return Err(bad("id: 1 to 64 letters, digits, '.', '_' or '-'"));
    }
    if !depth_within(&card, MAX_DEPTH) {
        return Err(bad("the card goes too deep"));
    }
    Ok(card)
}

/// Puts `new` where the one with its id is, or at the end if there is room.
fn put<T>(all: &mut Vec<T>, new: T, max: usize, same: impl Fn(&T) -> bool) -> Result<(), Refusal> {
    match all.iter().position(same) {
        Some(index) => all[index] = new,
        None if all.len() >= max => {
            return Err(("409 Conflict", format!("there are already {max}")))
        }
        None => all.push(new),
    }
    Ok(())
}

/// What a request asks for. Returns what changed and the id it has.
fn route(
    shown: &mut Shown,
    (method, path): (&str, &str),
    body: &[u8],
    now: Instant,
) -> Result<(Changed, String), Refusal> {
    let missing = || (NOT_FOUND, String::from("nothing here"));
    let mut parts = path.strip_prefix("/v1/").ok_or_else(missing)?.split('/');
    match (method, parts.next(), parts.next(), parts.next()) {
        ("POST", Some("activities"), None, _) => {
            let (item, ttl) = activity(body)?;
            let id = item.id.clone();
            shown.activities.retain(|(_, until)| *until > now);
            let new = (item, now + ttl);
            put(&mut shown.activities, new, MAX_ACTIVITIES, |(old, _)| {
                old.id == id
            })?;
            Ok((Changed::Activities, id["api:".len()..].to_string()))
        }
        ("POST", Some("cards"), None, _) => {
            let card = card(body)?;
            let id = card["id"].as_str().unwrap_or_default().to_string();
            put(&mut shown.cards, card, MAX_CARDS, |old| {
                old["id"] == id.as_str()
            })?;
            Ok((Changed::Cards, id))
        }
        ("DELETE", Some("activities"), Some(id), None) => {
            let before = shown.activities.len();
            let full = format!("api:{id}");
            shown.activities.retain(|(item, _)| item.id != full);
            if shown.activities.len() == before {
                return Err(missing());
            }
            Ok((Changed::Activities, id.into()))
        }
        ("DELETE", Some("cards"), Some(id), None) => {
            let before = shown.cards.len();
            shown.cards.retain(|card| card["id"] != id);
            if shown.cards.len() == before {
                return Err(missing());
            }
            Ok((Changed::Cards, id.into()))
        }
        (_, Some("activities" | "cards"), _, _) => {
            Err(("405 Method Not Allowed", "POST or DELETE".into()))
        }
        _ => Err(missing()),
    }
}

/// What the programs want shown now.
pub(crate) fn activities() -> Vec<LiveActivityItem> {
    let now = Instant::now();
    let shown = shown();
    let current = shown.activities.iter().filter(|(_, until)| *until > now);
    current.map(|(item, _)| item.clone()).collect()
}

/// Tells the windows. `emit` reaches a window only if it is open.
fn publish(app: &AppHandle, changed: &Changed) {
    match changed {
        Changed::Activities => {
            let items = activities();
            let _ = app.emit_to(crate::desktop_widgets::LABEL, "open-api-activities", &items);
            emit_to_role(app, WindowRole::Notch, "open-api-activities", items);
            crate::live_activities::publish(app);
        }
        Changed::Cards => {
            let cards = shown().cards.clone();
            let _ = app.emit_to(crate::desktop_widgets::LABEL, "bloom-cards-update", &cards);
            emit_to_role(app, WindowRole::Notch, "bloom-cards-update", cards);
        }
    }
}

/// The cards there are, for a window that opens after they came.
#[tauri::command]
pub fn get_bloom_cards() -> Vec<Value> {
    shown().cards.clone()
}

/// Takes activities away when their time is up. Lives only while there is one.
fn watch_expiry(app: &AppHandle) {
    static WATCHING: AtomicBool = AtomicBool::new(false);
    if WATCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        let (expired, empty) = {
            let mut shown = shown();
            let (before, now) = (shown.activities.len(), Instant::now());
            shown.activities.retain(|(_, until)| *until > now);
            let left = shown.activities.len();
            if left == 0 {
                // With the list locked: who adds the next one starts another.
                WATCHING.store(false, Ordering::SeqCst);
            }
            (left != before, left == 0)
        };
        if expired {
            publish(&app, &Changed::Activities);
        }
        if empty {
            break;
        }
    });
}

struct Rate {
    since: Instant,
    count: u32,
}

impl Rate {
    fn allows(&mut self, now: Instant) -> bool {
        if now.duration_since(self.since) >= RATE_WINDOW {
            *self = Self {
                since: now,
                count: 0,
            };
        }
        self.count += 1;
        self.count <= RATE_LIMIT
    }
}

fn answer(app: &AppHandle, stream: &mut TcpStream, key: &str, rate: &mut Rate) {
    if !rate.allows(Instant::now()) {
        respond(stream, "429 Too Many Requests", "");
        return;
    }
    let result = read_request(stream, key, MAX_BODY)
        .map_err(|status| (status, String::new()))
        .and_then(|(head, body)| {
            let asked = (head.method.as_str(), head.path.as_str());
            route(&mut shown(), asked, &body, Instant::now())
        });
    match result {
        Ok((changed, id)) => {
            respond(stream, "200 OK", &json!({ "id": id }).to_string());
            publish(app, &changed);
            if changed == Changed::Activities {
                watch_expiry(app);
            }
        }
        Err((status, why)) if why.is_empty() => respond(stream, status, ""),
        Err((status, why)) => respond(stream, status, &json!({ "error": why }).to_string()),
    }
}

/// What `api.json` tells the programs: where to call and with which key.
#[derive(Clone, Deserialize, Serialize)]
struct Door {
    port: u16,
    token: String,
}

struct Server {
    port: u16,
    key: Arc<Mutex<String>>,
    stop: Arc<AtomicBool>,
    thread: JoinHandle<()>,
}

static SERVER: Mutex<Option<Server>> = Mutex::new(None);

fn server() -> MutexGuard<'static, Option<Server>> {
    SERVER.lock().unwrap_or_else(PoisonError::into_inner)
}

fn door_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = crate::utils::config_dir(app).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| crate::errors::from_io(&e, "create folder"))?;
    Ok(dir.join("api.json"))
}

fn saved_door(app: &AppHandle) -> Option<Door> {
    let bytes = std::fs::read(door_path(app).ok()?).ok()?;
    let door: Door = serde_json::from_slice(&bytes).ok()?;
    let is_key = door.token.len() == 64 && door.token.bytes().all(|b| b.is_ascii_hexdigit());
    is_key.then_some(door)
}

fn save_door(app: &AppHandle, door: &Door) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(door).map_err(|e| e.to_string())?;
    crate::utils::atomic_write_file(&door_path(app)?, &bytes)
}

/// The port it had last time if it is free, so that a script keeps working.
fn listen(port: u16) -> std::io::Result<TcpListener> {
    TcpListener::bind((Ipv4Addr::LOCALHOST, port))
        .or_else(|_| TcpListener::bind((Ipv4Addr::LOCALHOST, 0)))
}

fn open(app: &AppHandle) -> Result<Server, String> {
    let saved = saved_door(app);
    let listener = listen(saved.as_ref().map_or(0, |door| door.port)).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = match saved {
        Some(door) => door.token,
        None => new_key()?,
    };
    save_door(
        app,
        &Door {
            port,
            token: token.clone(),
        },
    )?;
    let key = Arc::new(Mutex::new(token));
    let stop = Arc::new(AtomicBool::new(false));
    let (app, shared, stopped) = (app.clone(), key.clone(), stop.clone());
    let thread = std::thread::Builder::new()
        .name("bloom-open-api".into())
        .spawn(move || {
            let mut rate = Rate {
                since: Instant::now(),
                count: 0,
            };
            for stream in listener.incoming() {
                if stopped.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(mut stream) = stream else {
                    std::thread::sleep(Duration::from_millis(50));
                    continue;
                };
                let key = shared
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .clone();
                answer(&app, &mut stream, &key, &mut rate);
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(Server {
        port,
        key,
        stop,
        thread,
    })
}

impl Server {
    /// Returns once the port is closed.
    fn close(self) {
        self.stop.store(true, Ordering::SeqCst);
        // It waits for a call: this is the last one.
        let address = SocketAddr::from((Ipv4Addr::LOCALHOST, self.port));
        if TcpStream::connect_timeout(&address, Duration::from_secs(1)).is_ok() {
            let _ = self.thread.join();
        }
    }
}

/// Opens or closes the door as the setting says. Returns the port, 0 if closed.
fn follow(app: &AppHandle) -> u16 {
    let mut server = server();
    let wanted = crate::utils::get_setting_str(app, SETTING).as_deref() == Some("true");
    if wanted && server.is_none() {
        match open(app) {
            Ok(opened) => *server = Some(opened),
            Err(error) => crate::diagnostics::record("open_api", &error),
        }
    } else if !wanted {
        if let Some(closing) = server.take() {
            closing.close();
            *shown() = Shown::default();
            publish(app, &Changed::Activities);
            publish(app, &Changed::Cards);
        }
    }
    server.as_ref().map_or(0, |server| server.port)
}

pub fn start(app: AppHandle) {
    // Off the thread that saved the setting: closing waits for the last request.
    let apart = |app: &AppHandle| {
        let app = app.clone();
        std::thread::spawn(move || follow(&app));
    };
    apart(&app);
    crate::utils::on_setting_change(&app, SETTING, apart);
}

#[derive(Serialize)]
pub struct OpenApiInfo {
    enabled: bool,
    /// 0 while it is closed.
    port: u16,
    token_path: String,
}

#[tauri::command(async)]
pub fn get_open_api_info(app: AppHandle) -> Result<OpenApiInfo, String> {
    // The setting may have been saved a moment ago.
    let port = follow(&app);
    Ok(OpenApiInfo {
        enabled: port != 0,
        port,
        token_path: door_path(&app)?.to_string_lossy().into_owned(),
    })
}

/// A new key: the programs that had the old one are left out at once.
#[tauri::command(async)]
pub fn rotate_open_api_token(app: AppHandle, window: tauri::Window) -> Result<String, String> {
    if window.label() != "settings" {
        return Err(coded(ACCESS_DENIED, "only from the settings"));
    }
    let server = server();
    let token = new_key()?;
    let port = match server.as_ref() {
        Some(server) => server.port,
        None => saved_door(&app).map_or(0, |door| door.port),
    };
    save_door(
        &app,
        &Door {
            port,
            token: token.clone(),
        },
    )?;
    if let Some(server) = server.as_ref() {
        server
            .key
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone_from(&token);
    }
    Ok(token)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post(shown: &mut Shown, path: &str, body: &str) -> Result<(Changed, String), Refusal> {
        route(shown, ("POST", path), body.as_bytes(), Instant::now())
    }

    #[test]
    fn an_activity_is_added_updated_and_taken_away() {
        let mut shown = Shown::default();
        let body =
            r##"{"id":"build","title":"Compiling\u202e\n","progress":7,"accent":"#7c5cff"}"##;
        let added = post(&mut shown, "/v1/activities", body).unwrap();
        assert_eq!(added, (Changed::Activities, "build".into()));
        let item = &shown.activities[0].0;
        assert_eq!((item.id.as_str(), item.source), ("api:build", "api"));
        assert_eq!((item.title.as_str(), item.state), ("Compiling", "live"));
        assert_eq!(item.progress, Some(1.0));
        assert!(item.actions.is_none());

        let done = r#"{"id":"build","title":"Ready","state":"done"}"#;
        post(&mut shown, "/v1/activities", done).unwrap();
        assert_eq!(shown.activities.len(), 1);
        assert_eq!(shown.activities[0].0.state, "done");

        let now = Instant::now();
        let delete = |shown: &mut Shown| route(shown, ("DELETE", "/v1/activities/build"), b"", now);
        assert!(delete(&mut shown).is_ok());
        assert_eq!(delete(&mut shown).unwrap_err().0, NOT_FOUND);
        // Without an id it gets one, to update it later.
        let (_, id) = post(&mut shown, "/v1/activities", r#"{"title":"x"}"#).unwrap();
        assert!(is_id(&id));
    }

    #[test]
    fn what_is_not_an_activity_is_refused() {
        let mut shown = Shown::default();
        for body in [
            "",
            "[]",
            r#"{"id":"a"}"#,
            r#"{"title":" \n "}"#,
            r#"{"title":"x","id":"../x"}"#,
            r#"{"title":"x","id":""}"#,
            r#"{"title":"x","state":"exploding"}"#,
            r#"{"title":"x","accent":"red;}"}"#,
            r##"{"title":"x","accent":"#12345é"}"##,
            r#"{"title":"x","command":"calc.exe"}"#,
            r#"{"title":"x","actions":[{"id":"allow","label":"Yes"}]}"#,
        ] {
            let refused = post(&mut shown, "/v1/activities", body).unwrap_err();
            assert_eq!(refused.0, BAD_REQUEST, "{body}");
        }
        assert!(shown.activities.is_empty());
    }

    #[test]
    fn there_is_a_limit_and_the_old_ones_leave_room() {
        let mut shown = Shown::default();
        for number in 0..MAX_ACTIVITIES {
            let body = format!(r#"{{"id":"a{number}","title":"x","ttl":5}}"#);
            post(&mut shown, "/v1/activities", &body).unwrap();
        }
        let more = br#"{"id":"more","title":"x"}"#;
        let ask = ("POST", "/v1/activities");
        let now = Instant::now();
        assert!(route(&mut shown, ask, more, now)
            .unwrap_err()
            .0
            .starts_with("409"));
        let later = now + Duration::from_secs(6);
        assert!(route(&mut shown, ask, more, later).is_ok());
        assert_eq!(shown.activities.len(), 1);
    }

    #[test]
    fn cards_are_kept_as_they_came_if_they_are_not_too_deep() {
        let mut shown = Shown::default();
        let body = r#"{"id":"home","type":"metric","value":21.5}"#;
        post(&mut shown, "/v1/cards", body).unwrap();
        post(&mut shown, "/v1/cards", body).unwrap();
        assert_eq!(shown.cards, [serde_json::from_str::<Value>(body).unwrap()]);
        let deep = format!(
            r#"{{"id":"d","x":{}{}}}"#,
            "[".repeat(MAX_DEPTH),
            "]".repeat(MAX_DEPTH)
        );
        for bad in [deep.as_str(), "[]", "3", r#"{"id":7}"#, "{}"] {
            assert_eq!(
                post(&mut shown, "/v1/cards", bad).unwrap_err().0,
                BAD_REQUEST
            );
        }
        let gone = ("DELETE", "/v1/cards/home");
        assert!(route(&mut shown, gone, b"", Instant::now()).is_ok());
        assert!(shown.cards.is_empty());
    }

    #[test]
    fn other_addresses_lead_nowhere() {
        let mut shown = Shown::default();
        let mut status = |method, path| {
            route(&mut shown, (method, path), b"{}", Instant::now())
                .unwrap_err()
                .0
        };
        assert_eq!(status("POST", "/"), NOT_FOUND);
        assert_eq!(status("POST", "/v1/scripts"), NOT_FOUND);
        assert_eq!(status("DELETE", "/v1/cards/a/b"), "405 Method Not Allowed");
        assert_eq!(status("GET", "/v1/cards"), "405 Method Not Allowed");
        assert_eq!(status("POST", "/v2/cards"), NOT_FOUND);
    }

    #[test]
    fn a_program_that_calls_too_much_waits() {
        let start = Instant::now();
        let mut rate = Rate {
            since: start,
            count: 0,
        };
        assert!((0..RATE_LIMIT).all(|_| rate.allows(start)));
        assert!(!rate.allows(start + Duration::from_secs(9)));
        assert!(rate.allows(start + RATE_WINDOW));
    }

    #[test]
    fn it_only_listens_inside_this_pc() {
        let first = listen(0).unwrap();
        let address = first.local_addr().unwrap();
        assert!(address.ip().is_loopback());
        // With its port taken it finds another one.
        let second = listen(address.port()).unwrap().local_addr().unwrap();
        assert!(second.ip().is_loopback() && second.port() != address.port());
    }
}
