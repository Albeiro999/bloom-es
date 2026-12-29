//! Local, opt-in agent notifications. The bridge accepts data only, never commands.
use crate::local_http::{read_request, respond, BAD_REQUEST, NOT_FOUND};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};
use tauri::{Manager, State};

const MAX_BODY: usize = 4096;
const HOOK_SCRIPT: &str = include_str!("../../integrations/agent-hook.ps1");
const OPENCODE_PLUGIN: &str = include_str!("../../integrations/opencode-bloom.js");
const OPENCODE_PLUGIN_V1: &str = include_str!("../../integrations/legacy/opencode-bloom-v1.js");

const OPENCODE_PLUGIN_V2: &str = include_str!("../../integrations/opencode-bloom-v2.js");

fn same_plugin(left: &str, right: &str) -> bool {
    left.replace("\r\n", "\n") == right.replace("\r\n", "\n")
}

fn render_opencode_plugin(app: &tauri::AppHandle, source: &str) -> Result<String, String> {
    let path = bridge_dir(app)?.join("bridge.json");
    Ok(source.replace(
        "\"__BLOOM_BRIDGE_FILE__\"",
        &serde_json::to_string(&path).map_err(|e| e.to_string())?,
    ))
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AgentAlert {
    pub agent: String,
    pub session: String,
    pub project: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activity: Option<String>,
    /// When the agent launched the hook (Unix ms). Claude's hooks run in the
    /// background and can finish out of order; this restores the event order.
    #[serde(default, skip_serializing)]
    pub at: Option<u64>,
}

/// Latest launch time seen per agent session, so a slow background hook
/// (a late "working") can't overwrite a newer state such as "ready".
static EVENT_ORDER: Mutex<Option<HashMap<String, u64>>> = Mutex::new(None);

/// True if this event was launched before one already shown for its session.
fn is_stale(order: &mut HashMap<String, u64>, session: &str, at: u64) -> bool {
    if order.get(session).is_some_and(|last| at < *last) {
        return true;
    }
    if order.len() >= 512 && !order.contains_key(session) {
        order.clear();
    }
    order.insert(session.to_string(), at);
    false
}

/// The agent process (Claude Code, Codex, OpenCode) a session's events come
/// from. When it exits the session is over, even if its exit hook never ran:
/// agents end hooks early on shutdown, and a crash or closed terminal sends nothing.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Owner {
    pid: u32,
    /// Process creation time (Unix ms); tells a reused process ID apart.
    started: u64,
}

/// Sessions whose agent process is known, keyed by `agent:session`.
static OWNERS: Mutex<Option<HashMap<String, (AgentAlert, Owner)>>> = Mutex::new(None);

/// Processes that only relay a hook (shells, and Bloom called as one), never the
/// agent itself.
const RELAY_PROCESSES: &[&str] = &[
    "bloom.exe",
    "powershell.exe",
    "pwsh.exe",
    "cmd.exe",
    "bash.exe",
    "sh.exe",
    "dash.exe",
    "zsh.exe",
    "env.exe",
];

/// Where an event came from.
#[derive(Debug, PartialEq)]
enum Origin {
    /// The agent process that is still running the session.
    Agent(Owner),
    /// Sent through relay shells whose agent has already exited, e.g. a slow
    /// background hook that finishes after the agent quit: the session is over.
    Ended,
    /// Could not be determined; the event is shown but not tracked.
    Unknown,
}

/// Walks from the process that sent an event up past relay shells to the
/// agent. `info` returns (parent pid, exe name, creation time) for a running
/// process. A parent that is missing, or started after its child (its pid was
/// reused), means the agent has exited.
fn find_owner(sender: u32, info: impl Fn(u32) -> Option<(u32, String, u64)>) -> Origin {
    let Some((mut parent, mut name, mut started)) = info(sender) else {
        return Origin::Unknown;
    };
    let mut pid = sender;
    for _ in 0..8 {
        if !RELAY_PROCESSES.contains(&name.to_ascii_lowercase().as_str()) {
            return if pid > 4 {
                Origin::Agent(Owner { pid, started })
            } else {
                Origin::Unknown
            };
        }
        match info(parent) {
            Some((next_parent, next_name, next_started)) if next_started <= started => {
                (pid, parent, name, started) = (parent, next_parent, next_name, next_started);
            }
            _ => return Origin::Ended,
        }
    }
    Origin::Unknown
}

/// The agent already known to run an alert's session.
fn known_owner(alert: &AgentAlert) -> Option<Owner> {
    let owners = OWNERS.lock().ok()?;
    let key = format!("{}:{}", alert.agent, alert.session);
    owners.as_ref()?.get(&key).map(|(_, owner)| *owner)
}

/// Registers or forgets the owner of an event's session. Returns true if the
/// session is now tracked.
fn track_owner(
    owners: &mut HashMap<String, (AgentAlert, Owner)>,
    alert: &AgentAlert,
    owner: Option<Owner>,
) -> bool {
    let key = format!("{}:{}", alert.agent, alert.session);
    if alert.kind == "resolved" || alert.kind == "stopped" {
        owners.remove(&key);
        return false;
    }
    let Some(owner) = owner else { return false };
    if owners.len() >= 256 && !owners.contains_key(&key) {
        return false;
    }
    let mut stopped = alert.clone();
    stopped.kind = "stopped".into();
    stopped.activity = None;
    stopped.at = None;
    owners.insert(key, (stopped, owner));
    true
}

/// Removes sessions whose agent process has exited and returns a "stopped"
/// event for each.
fn take_ended(
    owners: &mut HashMap<String, (AgentAlert, Owner)>,
    alive: impl Fn(Owner) -> bool,
) -> Vec<AgentAlert> {
    let ended: Vec<String> = owners
        .iter()
        .filter(|(_, (_, owner))| !alive(*owner))
        .map(|(key, _)| key.clone())
        .collect();
    ended
        .into_iter()
        .filter_map(|key| owners.remove(&key).map(|(alert, _)| alert))
        .collect()
}

fn filetime_to_unix_ms(time: windows::Win32::Foundation::FILETIME) -> u64 {
    ticks_to_unix_ms(((time.dwHighDateTime as u64) << 32) | time.dwLowDateTime as u64)
}

/// Windows counts time in tenths of a microsecond since 1601.
pub(crate) fn ticks_to_unix_ms(ticks: u64) -> u64 {
    (ticks / 10_000).saturating_sub(11_644_473_600_000)
}

/// Creation time (Unix ms) of a running process.
fn process_started(pid: u32) -> Option<u64> {
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Threading::{
        GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let (mut created, mut exited, mut kernel, mut user) = (
            FILETIME::default(),
            FILETIME::default(),
            FILETIME::default(),
            FILETIME::default(),
        );
        let result = GetProcessTimes(process, &mut created, &mut exited, &mut kernel, &mut user);
        let _ = CloseHandle(process);
        result.ok().map(|_| filetime_to_unix_ms(created))
    }
}

/// True while the owner process is still running. A process Bloom may not
/// inspect counts as alive, so a session is never cleared on a guess.
fn process_alive(owner: Owner) -> bool {
    use windows::Win32::Foundation::{CloseHandle, ERROR_INVALID_PARAMETER, FILETIME};
    use windows::Win32::System::Threading::{
        GetExitCodeProcess, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    const STILL_ACTIVE: u32 = 259;
    unsafe {
        let process = match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, owner.pid) {
            Ok(process) => process,
            Err(error) => return error.code() != ERROR_INVALID_PARAMETER.to_hresult(),
        };
        let mut code = 0;
        let running = GetExitCodeProcess(process, &mut code).is_err() || code == STILL_ACTIVE;
        let (mut created, mut exited, mut kernel, mut user) = (
            FILETIME::default(),
            FILETIME::default(),
            FILETIME::default(),
            FILETIME::default(),
        );
        let same = GetProcessTimes(process, &mut created, &mut exited, &mut kernel, &mut user)
            .map_or(true, |_| {
                filetime_to_unix_ms(created).abs_diff(owner.started) < 1_000
            });
        let _ = CloseHandle(process);
        running && same
    }
}

/// (parent pid, exe name) for every running process.
fn process_table() -> HashMap<u32, (u32, String)> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    let mut table = HashMap::new();
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return table;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
        while more {
            let len = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            table.insert(
                entry.th32ProcessID,
                (
                    entry.th32ParentProcessID,
                    String::from_utf16_lossy(&entry.szExeFile[..len]),
                ),
            );
            more = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);
    }
    table
}

/// The process on the other end of a loopback connection to the bridge.
fn connection_sender(stream: &TcpStream) -> Option<u32> {
    use windows::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_CONNECTIONS,
    };
    const AF_INET: u32 = 2;
    let peer = stream.peer_addr().ok()?.port();
    let local = stream.local_addr().ok()?.port();
    let mut size = 0u32;
    unsafe {
        GetExtendedTcpTable(
            None,
            &mut size,
            false,
            AF_INET,
            TCP_TABLE_OWNER_PID_CONNECTIONS,
            0,
        );
    }
    // u32 storage keeps the table rows aligned; leave room for new connections.
    let mut buffer = vec![0u32; size as usize / 4 + 256];
    size = (buffer.len() * 4) as u32;
    let status = unsafe {
        GetExtendedTcpTable(
            Some(buffer.as_mut_ptr().cast()),
            &mut size,
            false,
            AF_INET,
            TCP_TABLE_OWNER_PID_CONNECTIONS,
            0,
        )
    };
    if status != 0 {
        return None;
    }
    let count = buffer[0] as usize;
    let rows = unsafe {
        std::slice::from_raw_parts(
            buffer.as_ptr().add(1).cast::<MIB_TCPROW_OWNER_PID>(),
            count.min((buffer.len() - 1) * 4 / std::mem::size_of::<MIB_TCPROW_OWNER_PID>()),
        )
    };
    let port = |value: u32| u16::from_be(value as u16);
    rows.iter()
        .find(|row| port(row.dwLocalPort) == peer && port(row.dwRemotePort) == local)
        .map(|row| row.dwOwningPid)
}

/// The agent process behind a bridge connection.
fn connection_origin(stream: &TcpStream) -> Origin {
    let Some(sender) = connection_sender(stream) else {
        return Origin::Unknown;
    };
    let table = process_table();
    find_owner(sender, |pid| {
        let (parent, name) = table.get(&pid)?.clone();
        Some((parent, name, process_started(pid)?))
    })
}

impl AgentAlert {
    fn validate(&mut self) -> Result<(), String> {
        if !["claude", "codex", "opencode"].contains(&self.agent.as_str())
            || ![
                "working",
                "ready",
                "attention",
                "error",
                "resolved",
                "stopped",
            ]
            .contains(&self.kind.as_str())
            || self.activity.as_deref().is_some_and(|value| {
                ![
                    "thinking", "reading", "editing", "running", "working", "checking",
                ]
                .contains(&value)
            })
            || self.session.is_empty()
            || self.session.len() > 256
        {
            return Err("Invalid agent, event or session".into());
        }
        self.project = self
            .project
            .chars()
            .filter(|c| !c.is_control())
            .take(64)
            .collect();
        if self.project.is_empty() {
            self.project = "Agent session".into();
        }
        Ok(())
    }
}

#[derive(Default)]
pub struct AgentBridge {
    error: Mutex<Option<String>>,
    // Serializes read/merge/write so two Settings requests cannot lose hooks.
    config_lock: Mutex<()>,
    verified_agents: Mutex<HashMap<String, u64>>,
}

fn bridge_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    crate::utils::config_dir(app)
        .map(|p| p.join("agents"))
        .map_err(|e| e.to_string())
}

fn agent_home(agent: &str) -> Result<PathBuf, String> {
    if !["claude", "codex", "opencode"].contains(&agent) {
        return Err("Unknown agent".into());
    }
    let home = std::env::var_os("USERPROFILE").ok_or("USERPROFILE is unavailable")?;
    Ok(match agent {
        "codex" => std::env::var_os("CODEX_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(&home).join(".codex")),
        "claude" => std::env::var_os("CLAUDE_CONFIG_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(&home).join(".claude")),
        _ => std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(home).join(".config"))
            .join("opencode"),
    })
}

fn config_path(agent: &str) -> Result<PathBuf, String> {
    Ok(agent_home(agent)?.join(match agent {
        "claude" => "settings.json",
        "codex" => "hooks.json",
        _ => "plugins/bloom-notifications.js",
    }))
}

fn opencode_v2_path(v1_path: &Path) -> PathBuf {
    v1_path.with_extension("").join("index.js")
}

fn configure_opencode(app: &tauri::AppHandle, v1_path: &Path, install: bool) -> Result<(), String> {
    let files = [
        (
            v1_path.to_path_buf(),
            render_opencode_plugin(app, OPENCODE_PLUGIN)?,
        ),
        (
            opencode_v2_path(v1_path),
            render_opencode_plugin(app, OPENCODE_PLUGIN_V2)?,
        ),
    ];
    let legacy = render_opencode_plugin(app, OPENCODE_PLUGIN_V1)?;
    let mut originals = Vec::new();
    for (index, (path, source)) in files.iter().enumerate() {
        match std::fs::read_to_string(path) {
            Ok(old) if same_plugin(&old, source) || (index == 0 && same_plugin(&old, &legacy)) => {
                originals.push(Some(old));
            }
            Ok(_) => return Err(format!("The Bloom plugin at {} was modified. Move it aside before changing this integration.", path.display())),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => originals.push(None),
            Err(error) => return Err(error.to_string()),
        }
    }

    for (index, (path, source)) in files.iter().enumerate() {
        let result = if install {
            save(path, source.as_bytes())
        } else if originals[index].is_some() {
            std::fs::remove_file(path).map_err(|e| e.to_string())
        } else {
            Ok(())
        };
        if let Err(error) = result {
            if index == 1 {
                let rollback = match &originals[0] {
                    Some(original) => save(v1_path, original.as_bytes()),
                    None if install => std::fs::remove_file(v1_path).map_err(|e| e.to_string()),
                    None => Ok(()),
                };
                if let Err(rollback_error) = rollback {
                    return Err(format!(
                        "{error}. Could not restore the OpenCode 1 plugin: {rollback_error}"
                    ));
                }
            }
            return Err(error);
        }
    }
    if !install {
        if let Some(dir) = files[1].0.parent() {
            let _ = std::fs::remove_dir(dir);
        }
    }
    Ok(())
}

fn save(path: &Path, bytes: &[u8]) -> Result<(), String> {
    std::fs::create_dir_all(path.parent().ok_or("Invalid path")?).map_err(|e| e.to_string())?;
    crate::utils::atomic_write_file(path, bytes)
}

fn save_verified_agents(app: &tauri::AppHandle, agents: &HashMap<String, u64>) {
    let result = bridge_dir(app).and_then(|dir| {
        let bytes = serde_json::to_vec(agents).map_err(|e| e.to_string())?;
        save(&dir.join("verified-agents.json"), &bytes)
    });
    if let Err(error) = result {
        eprintln!("Agent verification could not be saved: {error}");
    }
}

fn clear_agent_verification(app: &tauri::AppHandle, state: &AgentBridge, agent: &str) {
    if let Ok(mut agents) = state.verified_agents.lock() {
        if agents.remove(agent).is_some() {
            save_verified_agents(app, &agents);
        }
    }
}

/// Bloom itself as an agent's hook (`run_agent_hook`), which starts in far less
/// time than PowerShell. The agents run it through cmd, bash or PowerShell, and
/// each one reads quotes and backslashes its own way: None where the path would
/// need them.
fn native_hook_command(exe: &Path, agent: &str) -> Option<String> {
    let path = exe.to_str()?.replace('\\', "/");
    let command = format!("{path} --agent-hook {agent}");
    let plain = path
        .chars()
        .all(|c| c.is_alphanumeric() || matches!(c, ':' | '/' | '.' | '_' | '-'));
    (plain && is_native_hook(&command, agent)).then_some(command)
}

/// Whether a command is Bloom as a hook, wherever it was when it was installed.
fn is_native_hook(command: &str, agent: &str) -> bool {
    let command = command.to_ascii_lowercase();
    ["--agent-hook", "--agent-ask"]
        .iter()
        .any(|mode| command.ends_with(&format!("/bloom.exe {mode} {agent}")))
}

/// What a hook of `agent` has to tell, from the event it received. Follows
/// integrations/agent-hook.ps1.
fn hook_alert(agent: &str, event: &Value) -> Option<Value> {
    let text = |key: &str| event[key].as_str().unwrap_or_default();
    let (kind, activity) = match text("hook_event_name") {
        "Stop" => ("ready", None),
        // This fires before the approval decision, including automatic review.
        "PermissionRequest" if agent == "codex" => ("working", Some("working")),
        "PermissionRequest" => ("attention", None),
        "Notification" => match text("notification_type") {
            "permission_prompt" | "elicitation_dialog" => ("attention", None),
            _ => return None,
        },
        "StopFailure" => ("error", None),
        "UserPromptSubmit" | "PostToolUse" => ("working", Some("thinking")),
        "PreToolUse" => {
            let activity = match text("tool_name").to_ascii_lowercase().as_str() {
                "edit" | "write" | "apply_patch" => "editing",
                "read" | "glob" | "grep" | "read_file" | "list_dir" | "search" => "reading",
                "bash" | "powershell" | "exec_command" => "running",
                _ => "thinking",
            };
            ("working", Some(activity))
        }
        "PostToolUseFailure" if event["is_interrupt"] == true => ("stopped", None),
        "PostToolUseFailure" => ("working", Some("thinking")),
        "Interrupt" | "SessionEnd" => ("stopped", None),
        _ => return None,
    };
    let session = [text("session_id"), text("thread_id")]
        .into_iter()
        .find(|id| !id.is_empty())?;
    let folder = text("cwd").trim_end_matches(['\\', '/']);
    let project = folder.rsplit(['\\', '/']).next().unwrap_or_default();
    let mut alert = json!({"agent": agent, "session": session, "project": project, "kind": kind});
    if let Some(activity) = activity {
        alert["activity"] = json!(activity);
    }
    Some(alert)
}

/// The longest request that is asked from the Island, which shows it on a few lines.
const MAX_DETAIL: usize = 400;

/// What a tool is about to do, only if it can be read whole: who answers has to see
/// what they allow. Anything else is asked by the agent in its terminal.
fn request_detail(tool: &str, input: &Value) -> Option<String> {
    let field = match tool {
        "Bash" | "PowerShell" => "command",
        "Read" | "Edit" | "Write" | "MultiEdit" => "file_path",
        "NotebookEdit" => "notebook_path",
        "WebFetch" => "url",
        "WebSearch" => "query",
        _ => return None,
    };
    // Such as running outside the sandbox.
    let known = [field, "description", "timeout", "run_in_background"];
    if field == "command" && input.as_object()?.keys().any(|k| !known.contains(&&**k)) {
        return None;
    }
    let detail = input[field].as_str()?.trim();
    is_whole_line(detail, MAX_DETAIL).then(|| detail.to_string())
}

/// Whether the Island shows this text complete, with nothing hidden in it.
fn is_whole_line(text: &str, max: usize) -> bool {
    !text.is_empty() && crate::open_api::plain_line(text, max) == text
}

/// A permission that an agent asks for.
#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Approval {
    session: String,
    project: String,
    tool: String,
    detail: String,
}

/// The question in a permission event, given the alert that was made from it.
fn approval(event: &Value, alert: &Value) -> Option<Approval> {
    if event["hook_event_name"] != "PermissionRequest" {
        return None;
    }
    let tool = event["tool_name"].as_str()?;
    Some(Approval {
        session: alert["session"].as_str()?.into(),
        project: alert["project"].as_str()?.into(),
        tool: tool.into(),
        detail: request_detail(tool, &event["tool_input"])?,
    })
}

/// What Claude Code reads as the answer to its permission event.
fn decision(allow: bool) -> Value {
    let decision = if allow {
        json!({"behavior": "allow"})
    } else {
        json!({"behavior": "deny", "message": "Denied by the user from Bloom."})
    };
    json!({"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": decision}})
}

/// Hands something to the Bloom that is running and waits for what it says.
fn post(
    (port, token): (u16, &str),
    path: &str,
    body: &impl Serialize,
    limit: Duration,
) -> std::io::Result<Vec<u8>> {
    // Within the PC it takes no time, and with Bloom closed Windows keeps trying
    // until the limit, with the agent waiting.
    let mut stream =
        TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_millis(250))?;
    stream.set_read_timeout(Some(limit))?;
    stream.set_write_timeout(Some(limit))?;
    let body = serde_json::to_string(body)?;
    let request = format!(
        "POST {path} HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer {token}\r\n\
         Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(request.as_bytes())?;
    let mut answer = Vec::new();
    stream.take(MAX_BODY as u64).read_to_end(&mut answer)?;
    Ok(answer)
}

/// Hands an alert to Bloom, and waits for its answer: it looks at who sent it.
fn post_alert(port: u16, token: &str, alert: &Value) -> std::io::Result<()> {
    let limit = Duration::from_secs(2);
    post((port, token), "/agent-alert", alert, limit).map(|_| ())
}

/// Asks Bloom and waits for the user. `None` leaves it to the agent.
fn post_approval(door: (u16, &str), approval: &Approval) -> Option<bool> {
    let limit = crate::live_activities::ANSWER_WAIT + Duration::from_secs(5);
    let answer = post(door, "/agent-approval", approval, limit).ok()?;
    let answer = std::str::from_utf8(&answer).ok()?;
    let (head, body) = answer.split_once("\r\n\r\n")?;
    if !head.starts_with("HTTP/1.1 200 ") {
        return None;
    }
    serde_json::from_str::<Value>(body).ok()?["allow"].as_bool()
}

/// `bloom.exe --agent-hook claude`: called by the agent with the event on its
/// input. Advisory: it decides nothing, and the agent goes on whether or not Bloom
/// is running. With `--agent-ask` a permission can also be answered from the Island;
/// without an answer the agent asks for it as always.
pub fn run_agent_hook(agent: &str, asks: bool) {
    let tell = || -> Option<Value> {
        let mut event = Vec::new();
        std::io::stdin().read_to_end(&mut event).ok()?;
        let event = serde_json::from_slice(&event).ok()?;
        let mut alert = hook_alert(agent, &event)?;
        if let Some(started) = process_started(std::process::id()) {
            alert["at"] = json!(started);
        }
        let installed = || {
            let roaming = std::env::var_os("APPDATA")?;
            Some(PathBuf::from(roaming).join("com.sehaz.bloom"))
        };
        let portable = crate::utils::portable_dir().map(Path::to_path_buf);
        let dir = portable.or_else(installed)?;
        let bridge = std::fs::read(dir.join("agents").join("bridge.json")).ok()?;
        let bridge: Value = serde_json::from_slice(&bridge).ok()?;
        let port = u16::try_from(bridge["port"].as_u64()?).ok()?;
        let token = bridge["token"].as_str()?;
        post_alert(port, token, &alert).ok()?;
        let approval = approval(&event, &alert).filter(|_| asks && agent == "claude")?;
        post_approval((port, token), &approval).map(decision)
    };
    let known = ["claude", "codex"].contains(&agent);
    // Codex Stop requires valid JSON on stdout; {} makes no lifecycle decisions.
    let answer = known.then(tell).flatten().unwrap_or_else(|| json!({}));
    let _ = std::io::stdout().write_all(answer.to_string().as_bytes());
}

// Only remove exact commands generated by Bloom, preserving other handlers in a group.
fn merge_hooks(
    config: &mut Value,
    command: &str,
    agent: &str,
    install: bool,
    asks: bool,
) -> Result<(), String> {
    let root = config
        .as_object_mut()
        .ok_or("Agent configuration must be a JSON object")?;
    let hooks = root
        .entry("hooks")
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .ok_or("hooks must be an object")?;
    for groups in hooks.values_mut() {
        let groups = groups.as_array_mut().ok_or("Hook event must be an array")?;
        for group in groups.iter_mut() {
            let handlers = group
                .get_mut("hooks")
                .and_then(Value::as_array_mut)
                .ok_or("Invalid hook group")?;
            handlers.retain(|h| {
                h.get("command")
                    .and_then(Value::as_str)
                    .is_none_or(|own| own != command && !is_native_hook(own, agent))
            });
        }
        groups.retain(|g| g["hooks"].as_array().is_some_and(|h| !h.is_empty()));
    }
    hooks.retain(|_, groups| groups.as_array().is_some_and(|g| !g.is_empty()));
    if install {
        for event in hook_events(agent) {
            let mut group = json!({"hooks": [hook_handler(command, agent, event, asks)]});
            if *event == "Notification" {
                group["matcher"] = json!("permission_prompt|elicitation_dialog");
            }
            hooks
                .entry(*event)
                .or_insert_with(|| json!([]))
                .as_array_mut()
                .ok_or("Invalid hook event")?
                .push(group);
        }
    }
    Ok(())
}

fn hook_events(agent: &str) -> &'static [&'static str] {
    if agent == "claude" {
        &[
            "Stop",
            "PermissionRequest",
            "Notification",
            "UserPromptSubmit",
            "PreToolUse",
            "PostToolUse",
            "PostToolUseFailure",
            "StopFailure",
            "SessionEnd",
        ]
    } else {
        &[
            "Stop",
            "PermissionRequest",
            "UserPromptSubmit",
            "PreToolUse",
            "PostToolUse",
            "Interrupt",
            "SessionEnd",
        ]
    }
}

// Claude runs async hooks in the background, so a slow PowerShell start never
// delays the agent; the `at` launch time in the payload restores event order.
// Only the one that `asks` holds it, because only so can it answer.
fn hook_handler(command: &str, agent: &str, event: &str, asks: bool) -> Value {
    let path = command.strip_suffix("--agent-hook claude");
    if let Some(path) = path.filter(|_| asks && event == "PermissionRequest") {
        json!({"type": "command", "command": format!("{path}--agent-ask claude"), "timeout": 60})
    } else if agent == "claude" {
        json!({"type": "command", "command": command, "async": true})
    } else {
        json!({"type": "command", "command": command, "timeout": 3})
    }
}

/// True if the event has Bloom's handler exactly as this version installs it.
fn has_current_hook(config: &Value, event: &str, command: &str, agent: &str, asks: bool) -> bool {
    let expected = hook_handler(command, agent, event, asks);
    config["hooks"][event].as_array().is_some_and(|groups| {
        groups.iter().any(|g| {
            g["hooks"]
                .as_array()
                .is_some_and(|hs| hs.contains(&expected))
        })
    })
}

fn has_hook(config: &Value, event: &str, is_it: impl Fn(&str) -> bool) -> bool {
    config["hooks"][event].as_array().is_some_and(|groups| {
        groups.iter().any(|g| {
            g["hooks"]
                .as_array()
                .is_some_and(|hs| hs.iter().any(|h| h["command"].as_str().is_some_and(&is_it)))
        })
    })
}

fn own_hook_command(agent: &str) -> Option<String> {
    native_hook_command(&std::env::current_exe().ok()?, agent)
}

fn hook_command(script: &Path, agent: &str) -> Result<String, String> {
    let path = script.to_str().ok_or("Script path is not UTF-8")?;
    // This command is interpreted by agent shells. Reject shell metacharacters in
    // unusual profile paths rather than constructing an unsafe hook command.
    if path
        .chars()
        .any(|c| matches!(c, '"' | '$' | '`' | '%' | '\n' | '\r'))
    {
        return Err("Your profile path contains characters unsupported by agent hooks".into());
    }
    Ok(format!("powershell.exe -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File \"{path}\" -Agent {agent}"))
}

/// Whether the user wants to answer the agents from the Island.
fn interactive(app: &tauri::AppHandle) -> bool {
    crate::utils::get_setting_str(app, "bloom-agent-interactive").as_deref() == Some("true")
}

#[derive(Serialize)]
pub struct IntegrationStatus {
    agent: String,
    installed: bool,
    needs_update: bool,
    verified_at: Option<u64>,
    path: String,
}

#[derive(Serialize)]
pub struct BridgeStatus {
    error: Option<String>,
    integrations: Vec<IntegrationStatus>,
}

#[tauri::command]
pub fn agent_alert_status(
    app: tauri::AppHandle,
    state: State<'_, AgentBridge>,
) -> Result<BridgeStatus, String> {
    let mut integrations = Vec::new();
    let verified_agents = state.verified_agents.lock().map_err(|e| e.to_string())?;
    for agent in ["claude", "codex", "opencode"] {
        let path = config_path(agent)?;
        let content = std::fs::read_to_string(&path).unwrap_or_default();
        let (installed, needs_update) = if agent == "opencode" {
            let current_v1 = same_plugin(&content, &render_opencode_plugin(&app, OPENCODE_PLUGIN)?);
            let legacy = same_plugin(&content, &render_opencode_plugin(&app, OPENCODE_PLUGIN_V1)?);
            let v2_content = std::fs::read_to_string(opencode_v2_path(&path)).unwrap_or_default();
            let current_v2 = same_plugin(
                &v2_content,
                &render_opencode_plugin(&app, OPENCODE_PLUGIN_V2)?,
            );
            let installed = current_v1 || legacy || current_v2;
            (installed, installed && !(current_v1 && current_v2))
        } else {
            let script = hook_command(&bridge_dir(&app)?.join("agent-hook.ps1"), agent)?;
            let command = own_hook_command(agent).unwrap_or_else(|| script.clone());
            let config = serde_json::from_str::<Value>(&content).unwrap_or(Value::Null);
            let installed = has_hook(&config, "Stop", |own| {
                own == script || is_native_hook(own, agent)
            });
            let complete = hook_events(agent)
                .iter()
                .all(|event| has_current_hook(&config, event, &command, agent, interactive(&app)));
            (installed, installed && !complete)
        };
        integrations.push(IntegrationStatus {
            agent: agent.into(),
            installed,
            needs_update,
            verified_at: verified_agents.get(agent).copied(),
            path: path.display().to_string(),
        });
    }
    Ok(BridgeStatus {
        error: state.error.lock().map_err(|e| e.to_string())?.clone(),
        integrations,
    })
}

#[tauri::command]
pub async fn configure_agent_alert(
    app: tauri::AppHandle,
    state: State<'_, AgentBridge>,
    agent: String,
    install: bool,
) -> Result<(), String> {
    let _guard = state.config_lock.lock().map_err(|e| e.to_string())?;
    let path = config_path(&agent)?;
    if install {
        start_bridge(&app);
    }
    if agent == "opencode" {
        configure_opencode(&app, &path, install)?;
        clear_agent_verification(&app, &state, &agent);
        return Ok(());
    }
    let script = hook_command(&bridge_dir(&app)?.join("agent-hook.ps1"), &agent)?;
    let command = own_hook_command(&agent).unwrap_or_else(|| script.clone());
    let original = match std::fs::read(&path) {
        Ok(bytes) => Some(bytes),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e.to_string()),
    };
    if !install && original.is_none() {
        return Ok(());
    }
    let mut config = match &original {
        Some(bytes) => serde_json::from_slice(bytes)
            .map_err(|e| format!("Cannot read {}: {e}", path.display()))?,
        None => json!({}),
    };
    merge_hooks(&mut config, &script, &agent, false, false)?;
    merge_hooks(&mut config, &command, &agent, install, interactive(&app))?;
    if let Some(bytes) = original {
        // One pre-install backup. Never replace an existing backup.
        let backup = path.with_extension("json.bloom-backup");
        if !backup.exists() {
            save(&backup, &bytes)?;
        }
    }
    save(
        &path,
        &serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?,
    )?;
    clear_agent_verification(&app, &state, &agent);
    Ok(())
}

#[tauri::command]
pub fn test_agent_alert(
    app: tauri::AppHandle,
    agent: String,
    kind: String,
    activity: Option<String>,
) -> Result<(), String> {
    let mut alert = AgentAlert {
        agent,
        kind,
        session: "bloom-preview".into(),
        project: "Bloom preview".into(),
        activity,
        at: None,
    };
    alert.validate()?;
    crate::monitors::emit_to_role(
        &app,
        crate::monitors::WindowRole::Notch,
        "agent-alert",
        alert,
    );
    Ok(())
}

#[tauri::command]
pub fn agent_alerts_quiet() -> bool {
    use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_ACCEPTS_NOTIFICATIONS};
    // Includes presentation/fullscreen/quiet states exposed by Windows.
    unsafe { SHQueryUserNotificationState().is_ok_and(|s| s != QUNS_ACCEPTS_NOTIFICATIONS) }
}

fn read_alert(body: &[u8]) -> Result<AgentAlert, &'static str> {
    let mut alert: AgentAlert = serde_json::from_slice(body).map_err(|_| BAD_REQUEST)?;
    alert.validate().map_err(|_| BAD_REQUEST)?;
    Ok(alert)
}

fn read_approval(body: &[u8]) -> Result<Approval, &'static str> {
    let approval: Approval = serde_json::from_slice(body).map_err(|_| BAD_REQUEST)?;
    let whole = is_whole_line(&approval.detail, MAX_DETAIL)
        && is_whole_line(&approval.tool, 32)
        && (1..=256).contains(&approval.session.len());
    whole.then_some(approval).ok_or(BAD_REQUEST)
}

/// Shows a permission in the Island and answers with what the user says, or with
/// nothing (204) for the agent to ask in its terminal.
fn answer_approval(app: &tauri::AppHandle, stream: &mut TcpStream, approval: Approval) {
    let wanted = interactive(app)
        && crate::utils::get_setting_str(app, "bloom-agent-alerts-enabled").as_deref()
            != Some("false")
        && !agent_alerts_quiet()
        && matches!(connection_origin(stream), Origin::Agent(_));
    let answer = wanted
        .then(|| {
            // Nothing more comes from the hook: if this changes, it was closed.
            let waiting = stream.try_clone().ok()?;
            waiting.set_nonblocking(true).ok()?;
            let gone = || {
                !waiting
                    .peek(&mut [0])
                    .is_err_and(|e| e.kind() == std::io::ErrorKind::WouldBlock)
            };
            let session = format!("claude:{}", approval.session);
            let title = crate::open_api::plain_line(&approval.project, 64);
            let subtitle = format!("{}: {}", approval.tool, approval.detail);
            let answer = crate::live_activities::ask(app, session, title, subtitle, gone);
            let _ = stream.set_nonblocking(false);
            answer
        })
        .flatten();
    match answer {
        Some(allow) => respond(stream, "200 OK", &json!({ "allow": allow }).to_string()),
        None => respond(stream, "204 No Content", ""),
    }
}

fn receive(
    app: &tauri::AppHandle,
    mut stream: TcpStream,
    token: &str,
    recent: &mut HashMap<String, Instant>,
) {
    let (head, body) = match read_request(&mut stream, token, MAX_BODY) {
        Ok(request) => request,
        Err(status) => return respond(&mut stream, status, ""),
    };
    let alert = match (head.method.as_str(), head.path.as_str()) {
        ("POST", "/agent-alert") => read_alert(&body),
        ("POST", "/agent-approval") => match read_approval(&body) {
            Ok(approval) => {
                // Apart: the user takes their time, and there are more agents.
                let app = app.clone();
                std::thread::spawn(move || answer_approval(&app, &mut stream, approval));
                return;
            }
            Err(status) => Err(status),
        },
        _ => Err(NOT_FOUND),
    };
    let status = match alert {
        Ok(mut alert) => {
            if let Ok(mut agents) = app.state::<AgentBridge>().verified_agents.lock() {
                if let std::collections::hash_map::Entry::Vacant(entry) =
                    agents.entry(alert.agent.clone())
                {
                    entry.insert(
                        std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .unwrap_or_default()
                            .as_secs(),
                    );
                    save_verified_agents(app, &agents);
                }
            }
            let stale = alert.at.is_some_and(|at| {
                let session = format!("{}:{}", alert.agent, alert.session);
                EVENT_ORDER.lock().is_ok_and(|mut order| {
                    is_stale(order.get_or_insert_with(HashMap::new), &session, at)
                })
            });
            if !stale {
                if alert.kind != "attention" {
                    let session = format!("{}:{}", alert.agent, alert.session);
                    crate::live_activities::drop_questions(&session);
                }
                let mut owner = None;
                if alert.kind != "resolved" && alert.kind != "stopped" {
                    // Looking for it goes through every process of the PC.
                    let origin = known_owner(&alert)
                        .filter(|owner| process_alive(*owner))
                        .map_or_else(|| connection_origin(&stream), Origin::Agent);
                    match origin {
                        Origin::Agent(agent) => owner = Some(agent),
                        // A late hook from an agent that already exited: clear
                        // its session instead of bringing it back.
                        Origin::Ended => {
                            alert.kind = "stopped".into();
                            alert.activity = None;
                        }
                        Origin::Unknown => {}
                    }
                }
                if let Ok(mut owners) = OWNERS.lock() {
                    track_owner(owners.get_or_insert_with(HashMap::new), &alert, owner);
                }
            }
            let key = format!(
                "{}:{}:{}:{}",
                alert.agent,
                alert.session,
                alert.kind,
                alert.activity.as_deref().unwrap_or_default()
            );
            recent.retain(|_, time| time.elapsed() < Duration::from_secs(2));
            let enabled = crate::utils::get_setting_str(app, "bloom-agent-alerts-enabled")
                .as_deref()
                != Some("false");
            if enabled && !stale && !recent.contains_key(&key) {
                recent.insert(key, Instant::now());
                crate::monitors::emit_to_role(
                    app,
                    crate::monitors::WindowRole::Notch,
                    "agent-alert",
                    alert,
                );
            }
            "204 No Content"
        }
        Err(status) => status,
    };
    respond(&mut stream, status, "");
}

pub fn setup(app: &tauri::AppHandle) {
    let verified_agents = bridge_dir(app)
        .ok()
        .and_then(|dir| std::fs::read(dir.join("verified-agents.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    app.manage(AgentBridge {
        verified_agents: Mutex::new(verified_agents),
        ..AgentBridge::default()
    });
    // Without an agent connected nobody calls: no port and no thread.
    let app = app.clone();
    std::thread::spawn(move || {
        let connected = agent_alert_status(app.clone(), app.state()).map_or(true, |status| {
            status.integrations.iter().any(|i| i.installed)
        });
        if connected {
            start_bridge(&app);
        }
    });
}

/// Opens the port the agents call and writes the script they call it with. Once.
fn start_bridge(app: &tauri::AppHandle) {
    static STARTED: Mutex<bool> = Mutex::new(false);
    let mut started = STARTED.lock().unwrap_or_else(PoisonError::into_inner);
    if *started {
        return;
    }
    let start = || -> Result<(TcpListener, String), String> {
        let dir = bridge_dir(app)?;
        let token = format!(
            "{:?}",
            unsafe { windows::Win32::System::Com::CoCreateGuid() }.map_err(|e| e.to_string())?
        );
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        save(&dir.join("agent-hook.ps1"), HOOK_SCRIPT.as_bytes())?;
        save(
            &dir.join("bridge.json"),
            &serde_json::to_vec(&json!({"port": port, "token": token}))
                .map_err(|e| e.to_string())?,
        )?;
        Ok((listener, token))
    };
    match start() {
        Ok((listener, token)) => {
            *started = true;
            if let Ok(mut state) = app.state::<AgentBridge>().error.lock() {
                *state = None;
            }
            let watcher = app.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(3));
                let ended = OWNERS.lock().map_or_else(
                    |_| Vec::new(),
                    |mut owners| take_ended(owners.get_or_insert_with(HashMap::new), process_alive),
                );
                for alert in ended {
                    crate::monitors::emit_to_role(
                        &watcher,
                        crate::monitors::WindowRole::Notch,
                        "agent-alert",
                        alert,
                    );
                }
            });
            let app = app.clone();
            std::thread::spawn(move || {
                let mut recent = HashMap::new();
                for stream in listener.incoming().flatten() {
                    receive(&app, stream, &token, &mut recent);
                }
            });
        }
        Err(error) => {
            eprintln!("Agent notification bridge: {error}");
            if let Ok(mut state) = app.state::<AgentBridge>().error.lock() {
                *state = Some(error);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// An alert as it comes in, from anything that can be read.
    fn read_request(stream: &mut impl Read, token: &str) -> Result<AgentAlert, &'static str> {
        let head = crate::local_http::read_head(stream, token, MAX_BODY)?;
        read_alert(&crate::local_http::read_body(stream, &head)?)
    }
    fn request(extra: &str, body: &str) -> Vec<u8> {
        format!("POST /agent-alert HTTP/1.1\r\nAuthorization: Bearer test-token\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{extra}\r\n{body}", body.len()).into_bytes()
    }
    const BODY: &str = r#"{"agent":"claude","session":"s1","project":"bloom","kind":"ready"}"#;
    #[test]
    fn receiver_requires_auth_and_rejects_browser_requests() {
        assert!(read_request(&mut &request("", BODY)[..], "test-token").is_ok());
        assert_eq!(
            read_request(&mut &request("", BODY)[..], "wrong").unwrap_err(),
            "401 Unauthorized"
        );
        assert_eq!(
            read_request(
                &mut &request("Origin: http://evil.test\r\n", BODY)[..],
                "test-token"
            )
            .unwrap_err(),
            "403 Forbidden"
        );
        assert!(read_request(
            &mut &request("Transfer-Encoding: chunked\r\n", BODY)[..],
            "test-token"
        )
        .is_err());
    }
    #[test]
    fn receiver_bounds_input_and_validates_events() {
        let working = BODY.replace("\"ready\"", "\"working\",\"activity\":\"editing\"");
        assert_eq!(
            read_request(&mut &request("", &working)[..], "test-token")
                .unwrap()
                .activity
                .as_deref(),
            Some("editing")
        );
        assert!(read_request(
            &mut &request("", &working.replace("editing", "execute-arbitrary"))[..],
            "test-token"
        )
        .is_err());
        assert!(read_request(
            &mut &request("Content-Length: 1\r\n", BODY)[..],
            "test-token"
        )
        .is_err());
        assert!(read_request(
            &mut &request("", &"x".repeat(MAX_BODY + 1))[..],
            "test-token"
        )
        .is_err());
        assert!(read_request(
            &mut &request("", &BODY.replace("claude", "unknown"))[..],
            "test-token"
        )
        .is_err());
        assert!(read_request(
            &mut &request("", &BODY.replace("ready", "execute"))[..],
            "test-token"
        )
        .is_err());
        let mut truncated = request("", BODY);
        truncated.pop();
        assert!(read_request(&mut &truncated[..], "test-token").is_err());
    }
    #[test]
    fn hook_install_is_idempotent_and_removal_preserves_user_hooks() {
        let mut config = json!({"permissions": {"allow": ["Read"]}, "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "my-hook"}]}]}});
        let original = config.clone();
        merge_hooks(&mut config, "bloom-hook", "claude", true, false).unwrap();
        let installed = config.clone();
        merge_hooks(&mut config, "bloom-hook", "claude", true, false).unwrap();
        assert_eq!(config, installed);
        merge_hooks(&mut config, "bloom-hook", "claude", false, false).unwrap();
        assert_eq!(config, original);
    }
    #[test]
    fn connecting_again_replaces_the_script_and_older_places_of_bloom() {
        let mut config = json!({});
        merge_hooks(&mut config, "powershell script", "claude", true, false).unwrap();
        let old = "D:/old/bloom.exe --agent-hook claude";
        config["hooks"]["Stop"][0]["hooks"]
            .as_array_mut()
            .unwrap()
            .push(json!({"type": "command", "command": old}));
        let native =
            native_hook_command(Path::new(r"C:\Users\José\bloom\bloom.exe"), "claude").unwrap();
        assert_eq!(native, "C:/Users/José/bloom/bloom.exe --agent-hook claude");
        merge_hooks(&mut config, "powershell script", "claude", false, false).unwrap();
        merge_hooks(&mut config, &native, "claude", true, false).unwrap();
        let mut clean = json!({});
        merge_hooks(&mut clean, &native, "claude", true, false).unwrap();
        assert_eq!(config, clean);
        // The other agent's stays.
        assert!(!is_native_hook(&native, "codex"));
        // These would need quotes.
        for path in [
            r"C:\Program Files\bloom.exe",
            r"C:\a&b\bloom.exe",
            r"C:\x\other.exe",
        ] {
            assert_eq!(native_hook_command(Path::new(path), "codex"), None);
        }
    }
    #[test]
    fn a_hook_tells_what_the_agent_does() {
        let tell = |agent: &str, event: Value| hook_alert(agent, &event);
        let event = json!({
            "hook_event_name": "PreToolUse", "tool_name": "Edit",
            "session_id": "s1", "cwd": "C:\\dev\\bloom-es\\"
        });
        assert_eq!(
            tell("claude", event).unwrap(),
            json!({
                "agent": "claude", "session": "s1", "project": "bloom-es",
                "kind": "working", "activity": "editing"
            })
        );
        let named = |name: &str| json!({"hook_event_name": name, "thread_id": "t", "cwd": "/x/y"});
        let kind = |agent: &str, name: &str| {
            tell(agent, named(name)).map(|alert| alert["kind"].as_str().unwrap().to_string())
        };
        assert_eq!(kind("claude", "PermissionRequest").unwrap(), "attention");
        assert_eq!(kind("codex", "PermissionRequest").unwrap(), "working");
        assert_eq!(kind("claude", "Notification"), None);
        assert_eq!(kind("claude", "Unknown"), None);
        // Whatever the events are, Bloom takes what is told about them.
        for agent in ["claude", "codex"] {
            for name in hook_events(agent) {
                if let Some(alert) = tell(agent, named(name)) {
                    let mut alert: AgentAlert = serde_json::from_value(alert).unwrap();
                    alert.validate().unwrap();
                }
            }
        }
        assert_eq!(tell("claude", json!({"hook_event_name": "Stop"})), None);
    }
    #[test]
    fn a_posted_alert_reaches_the_receiver() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let alert = read_request(&mut stream, "test-token");
            stream
                .write_all(b"HTTP/1.1 204 No Content\r\n\r\n")
                .unwrap();
            alert.unwrap()
        });
        let mut alert: Value = serde_json::from_str(BODY).unwrap();
        alert["at"] = json!(5);
        post_alert(port, "test-token", &alert).unwrap();
        let received = server.join().unwrap();
        assert_eq!((received.kind.as_str(), received.at), ("ready", Some(5)));
    }
    #[test]
    fn claude_hooks_run_async_and_codex_hooks_keep_a_timeout() {
        for (agent, is_async) in [("claude", true), ("codex", false)] {
            let mut config = json!({});
            merge_hooks(&mut config, "bloom", agent, true, false).unwrap();
            for event in hook_events(agent) {
                let handler = &config["hooks"][*event][0]["hooks"][0];
                assert_eq!(handler["async"].as_bool().unwrap_or(false), is_async);
                assert_eq!(handler.get("timeout").is_some(), !is_async);
            }
        }
    }
    #[test]
    fn only_claude_waits_for_an_answer_and_only_on_permissions() {
        let native = "C:/bloom/bloom.exe --agent-hook claude";
        let mut config = json!({});
        merge_hooks(&mut config, native, "claude", true, true).unwrap();
        for event in hook_events("claude") {
            let handler = &config["hooks"][*event][0]["hooks"][0];
            let command = handler["command"].as_str().unwrap();
            assert!(is_native_hook(command, "claude"));
            assert_eq!(
                command.ends_with(" --agent-ask claude"),
                *event == "PermissionRequest"
            );
            assert_eq!(handler["async"] == true, *event != "PermissionRequest");
            assert!(has_current_hook(&config, event, native, "claude", true));
        }
        // Turned off, it has to be updated, and that leaves nothing behind.
        let event = "PermissionRequest";
        assert!(!has_current_hook(&config, event, native, "claude", false));
        merge_hooks(&mut config, native, "claude", true, false).unwrap();
        assert!(has_current_hook(&config, event, native, "claude", false));
        assert!(!config.to_string().contains("--agent-ask"));
        merge_hooks(&mut config, native, "claude", true, true).unwrap();
        merge_hooks(&mut config, native, "claude", false, true).unwrap();
        assert_eq!(config, json!({"hooks": {}}));
        // The script and the other agents only tell.
        for (command, agent) in [
            ("powershell script -Agent claude", "claude"),
            ("C:/bloom/bloom.exe --agent-hook codex", "codex"),
        ] {
            let mut config = json!({});
            merge_hooks(&mut config, command, agent, true, true).unwrap();
            assert!(has_current_hook(&config, event, command, agent, false));
        }
    }
    #[test]
    fn a_permission_is_asked_only_if_it_can_be_read_whole() {
        let ask = |tool: &str, input: Value| {
            let event = json!({
                "hook_event_name": "PermissionRequest", "session_id": "s1", "cwd": "C:/x/bloom",
                "tool_name": tool, "tool_input": input
            });
            let alert = hook_alert("claude", &event).unwrap();
            approval(&event, &alert).map(|approval| {
                let sent = serde_json::to_vec(&approval).unwrap();
                read_approval(&sent).unwrap().detail
            })
        };
        let bash = |command: &str| ask("Bash", json!({"command": command, "description": "x"}));
        assert_eq!(bash("cargo test").as_deref(), Some("cargo test"));
        for hidden in [
            "echo hi\nrm -rf /",
            "echo \u{202e}hi",
            "echo\u{200b} hi",
            "",
            &"x".repeat(MAX_DETAIL + 1),
        ] {
            assert_eq!(bash(hidden), None, "{hidden:?}");
        }
        let outside = json!({"command": "ls", "dangerouslyDisableSandbox": true});
        assert_eq!(ask("Bash", outside), None);
        let edit = json!({"file_path": "C:/x/a.rs", "old_string": "a", "new_string": "b"});
        assert_eq!(ask("Edit", edit).as_deref(), Some("C:/x/a.rs"));
        assert_eq!(ask("ExitPlanMode", json!({"plan": "x"})), None);
        assert_eq!(ask("mcp__mail__send", json!({"command": "x"})), None);
        // What comes in is looked at again.
        let hidden = br#"{"session":"s","project":"p","tool":"Bash","detail":"a\nb"}"#;
        assert!(read_approval(hidden).is_err());
        let other = json!({"hook_event_name": "PreToolUse", "tool_name": "Bash"});
        assert!(approval(&other, &json!({})).is_none());
    }
    #[test]
    fn an_answer_goes_back_to_the_agent_and_anything_else_decides_nothing() {
        let ask = |answer: &'static str| {
            let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            let port = listener.local_addr().unwrap().port();
            let server = std::thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                let (head, body) =
                    crate::local_http::read_request(&mut stream, "test-token", MAX_BODY).unwrap();
                assert_eq!(head.path, "/agent-approval");
                read_approval(&body).unwrap();
                stream.write_all(answer.as_bytes()).unwrap();
            });
            let approval = Approval {
                session: "s1".into(),
                project: "bloom".into(),
                tool: "Bash".into(),
                detail: "ls".into(),
            };
            let said = post_approval((port, "test-token"), &approval);
            server.join().unwrap();
            said
        };
        assert_eq!(ask("HTTP/1.1 200 OK\r\n\r\n{\"allow\":true}"), Some(true));
        assert_eq!(ask("HTTP/1.1 200 OK\r\n\r\n{\"allow\":false}"), Some(false));
        assert_eq!(ask("HTTP/1.1 204 No Content\r\n\r\n"), None);
        assert_eq!(
            ask("HTTP/1.1 401 Unauthorized\r\n\r\n{\"allow\":true}"),
            None
        );
        assert_eq!(ask("HTTP/1.1 200 OK\r\n\r\n{\"allow\":\"true\"}"), None);
        assert_eq!(ask(""), None);
        assert_eq!(
            decision(true),
            json!({"hookSpecificOutput": {
                "hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}
            }})
        );
        let denied = &decision(false)["hookSpecificOutput"]["decision"];
        assert_eq!(denied["behavior"], "deny");
    }
    #[test]
    fn older_blocking_claude_hooks_are_reported_as_outdated() {
        let mut config = json!({});
        merge_hooks(&mut config, "bloom", "claude", true, false).unwrap();
        assert!(has_current_hook(
            &config,
            "PreToolUse",
            "bloom",
            "claude",
            false
        ));
        config["hooks"]["PreToolUse"][0]["hooks"][0] =
            json!({"type": "command", "command": "bloom", "timeout": 3});
        assert!(has_hook(&config, "PreToolUse", |own| own == "bloom"));
        assert!(!has_current_hook(
            &config,
            "PreToolUse",
            "bloom",
            "claude",
            false
        ));
    }
    fn alert(session: &str, kind: &str) -> AgentAlert {
        AgentAlert {
            agent: "claude".into(),
            session: session.into(),
            project: "bloom".into(),
            kind: kind.into(),
            activity: (kind == "working").then(|| "thinking".into()),
            at: Some(1),
        }
    }
    #[test]
    fn owner_lookup_skips_relay_shells_and_rejects_reused_parents() {
        // claude.exe (10) -> bash.exe (20) -> powershell.exe (30) sends the event.
        let tree = |pid| match pid {
            10 => Some((1, "claude.exe".to_string(), 100)),
            20 => Some((10, "bash.exe".to_string(), 200)),
            30 => Some((20, "PowerShell.EXE".to_string(), 300)),
            // pid 40's parent id now belongs to a process that started later.
            40 => Some((50, "cmd.exe".to_string(), 400)),
            50 => Some((1, "claude.exe".to_string(), 500)),
            60 => Some((99, "pwsh.exe".to_string(), 600)),
            _ => None,
        };
        let claude = Origin::Agent(Owner {
            pid: 10,
            started: 100,
        });
        assert_eq!(find_owner(30, tree), claude);
        // An agent connecting directly (OpenCode's plugin) owns its own events.
        assert_eq!(find_owner(10, tree), claude);
        // A late hook whose agent exited: its parent id was reused or is gone.
        assert_eq!(find_owner(40, tree), Origin::Ended);
        assert_eq!(find_owner(60, tree), Origin::Ended);
        assert_eq!(find_owner(77, tree), Origin::Unknown);
        // System processes and endless relay chains are never treated as agents.
        assert_eq!(
            find_owner(4, |_| Some((0, "System".into(), 1))),
            Origin::Unknown
        );
        assert_eq!(
            find_owner(5, |pid| Some((pid + 1, "cmd.exe".into(), 1))),
            Origin::Unknown
        );
    }
    #[test]
    fn ended_agent_processes_clear_their_sessions() {
        let mut owners = HashMap::new();
        let a = Owner {
            pid: 100,
            started: 1,
        };
        let b = Owner {
            pid: 200,
            started: 2,
        };
        assert!(track_owner(&mut owners, &alert("s1", "working"), Some(a)));
        assert!(track_owner(&mut owners, &alert("s2", "ready"), Some(b)));
        assert!(!track_owner(&mut owners, &alert("s3", "working"), None));
        assert!(take_ended(&mut owners, |_| true).is_empty());
        let ended = take_ended(&mut owners, |owner| owner != a);
        assert_eq!(ended.len(), 1);
        assert_eq!(
            (
                ended[0].session.as_str(),
                ended[0].kind.as_str(),
                ended[0].activity.as_deref()
            ),
            ("s1", "stopped", None)
        );
        assert_eq!(owners.len(), 1);
        // A session that ends normally is forgotten, so it is not stopped twice.
        assert!(!track_owner(&mut owners, &alert("s2", "stopped"), Some(b)));
        assert!(take_ended(&mut owners, |_| false).is_empty());
    }
    #[test]
    fn process_liveness_follows_a_real_process_and_detects_reused_ids() {
        use std::process::{Command, Stdio};
        let me = std::process::id();
        let started = process_started(me).expect("own creation time");
        assert!(process_alive(Owner { pid: me, started }));
        let mut child = Command::new("ping")
            .args(["-n", "30", "127.0.0.1"])
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let owner = Owner {
            pid: child.id(),
            started: process_started(child.id()).expect("child creation time"),
        };
        assert!(process_alive(owner));
        // Same pid, different start time: a reused id is not the same agent.
        assert!(!process_alive(Owner {
            started: owner.started - 5_000,
            ..owner
        }));
        child.kill().unwrap();
        child.wait().unwrap();
        assert!(!process_alive(owner));
    }
    #[test]
    fn connection_owner_identifies_the_connecting_process() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (server, _) = listener.accept().unwrap();
        let Origin::Agent(owner) = connection_origin(&server) else {
            panic!("connecting process not identified")
        };
        assert_eq!(owner.pid, std::process::id());
        assert!(process_alive(owner));
        drop(client);
    }
    #[test]
    fn late_background_events_cannot_overwrite_newer_state() {
        let mut order = HashMap::new();
        assert!(!is_stale(&mut order, "claude:s1", 100)); // working
        assert!(!is_stale(&mut order, "claude:s1", 300)); // ready
        assert!(is_stale(&mut order, "claude:s1", 200)); // slow "working" lands last
        assert!(!is_stale(&mut order, "claude:s1", 300)); // same launch time is kept
        assert!(!is_stale(&mut order, "claude:s2", 50)); // sessions are independent
    }
    #[test]
    fn malformed_config_is_rejected() {
        assert!(merge_hooks(&mut json!({"hooks": []}), "bloom", "codex", true, false).is_err());
        assert!(merge_hooks(
            &mut json!({"hooks": {"Stop": "bad"}}),
            "bloom",
            "codex",
            true,
            false
        )
        .is_err());
    }

    #[test]
    fn live_hooks_cover_work_and_stop_and_preserve_existing_handlers() {
        for agent in ["claude", "codex"] {
            let mut config = json!({"hooks": {"Stop": [{"hooks": [{"type":"command", "command":"bloom"}, {"type":"command", "command":"my-hook"}]}]}});
            merge_hooks(&mut config, "bloom", agent, true, false).unwrap();
            assert!(hook_events(agent)
                .iter()
                .all(|event| has_hook(&config, event, |own| own == "bloom")));
            assert!(has_hook(&config, "Stop", |own| own == "my-hook"));
            assert!(has_hook(&config, "PreToolUse", |own| own == "bloom"));
            assert!(has_hook(&config, "SessionEnd", |own| own == "bloom"));
            merge_hooks(&mut config, "bloom", agent, false, false).unwrap();
            assert!(hook_events(agent)
                .iter()
                .all(|event| !has_hook(&config, event, |own| own == "bloom")));
            assert!(has_hook(&config, "Stop", |own| own == "my-hook"));
        }
        assert!(same_plugin("known\r\nplugin\r\n", "known\nplugin\n"));
        assert!(!same_plugin("known plugin", "modified plugin"));
    }

    #[test]
    fn powershell_adapter_sends_authenticated_metadata_and_returns_neutral_json() {
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        let id = unsafe { windows::Win32::System::Com::CoCreateGuid() }.unwrap();
        let dir = std::env::temp_dir().join(format!("bloom-agent-hook-{id:?}"));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("agent-hook.ps1"),
            HOOK_SCRIPT.replace(
                "# Bloom closed or unavailable: the agent should continue normally.",
                "[Console]::Error.WriteLine($_.Exception.ToString())",
            ),
        )
        .unwrap();
        for (agent, event, kind) in [
            ("claude", "Stop", "ready"),
            ("codex", "PermissionRequest", "working"),
            ("claude", "PermissionRequest", "attention"),
            ("claude", "UserPromptSubmit", "working"),
            ("codex", "PreToolUse", "working"),
            ("codex", "Interrupt", "stopped"),
        ] {
            let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            listener.set_nonblocking(true).unwrap();
            std::fs::write(
                dir.join("bridge.json"),
                serde_json::to_vec(&json!({
                    "port": listener.local_addr().unwrap().port(), "token": "test-token"
                }))
                .unwrap(),
            )
            .unwrap();
            let server = std::thread::spawn(move || {
                // A cold powershell.exe on a busy CI runner can take more than
                // 10 s to reach the connect; the loop returns as soon as it does.
                let deadline = Instant::now() + Duration::from_secs(60);
                let mut stream = loop {
                    match listener.accept() {
                        Ok((stream, _)) => break stream,
                        Err(e)
                            if e.kind() == std::io::ErrorKind::WouldBlock
                                && Instant::now() < deadline =>
                        {
                            std::thread::sleep(Duration::from_millis(10))
                        }
                        Err(e) => panic!("Hook did not connect: {e}"),
                    }
                };
                // Accepted Winsock sockets inherit the listener's nonblocking mode.
                stream.set_nonblocking(false).unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(2)))
                    .unwrap();
                struct RecordingReader<'a> {
                    stream: &'a mut TcpStream,
                    bytes: Vec<u8>,
                }
                impl Read for RecordingReader<'_> {
                    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
                        let count = self.stream.read(buffer)?;
                        self.bytes.extend_from_slice(&buffer[..count]);
                        Ok(count)
                    }
                }
                let mut reader = RecordingReader {
                    stream: &mut stream,
                    bytes: Vec::new(),
                };
                let payload = read_request(&mut reader, "test-token").unwrap_or_else(|error| {
                    panic!("{error}: {}", String::from_utf8_lossy(&reader.bytes))
                });
                // While the hook waits for the reply, Bloom can see who sent it.
                let owner = connection_origin(&stream);
                stream.write_all(b"HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
                (payload, owner)
            });
            let mut child = Command::new("powershell.exe")
                .args([
                    "-NoLogo",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                ])
                .arg(dir.join("agent-hook.ps1"))
                .args(["-Agent", agent])
                .creation_flags(0x08000000)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .unwrap();
            child.stdin.take().unwrap().write_all(&serde_json::to_vec(&json!({
                "hook_event_name": event, "session_id": "session-test", "cwd": "C:\\work\\bloom", "tool_name": "apply_patch",
                "last_assistant_message": "private response must never be sent"
            })).unwrap()).unwrap();
            let output = child.wait_with_output().unwrap();
            assert!(output.status.success());
            assert_eq!(String::from_utf8_lossy(&output.stdout), "{}");
            assert!(
                output.stderr.is_empty(),
                "{}",
                String::from_utf8_lossy(&output.stderr)
            );
            let (payload, owner) = server.join().unwrap();
            // The hook runs in powershell.exe, which is skipped as a relay: the
            // owner is the process that launched it, here the test binary.
            assert!(
                matches!(owner, Origin::Agent(Owner { pid, .. }) if pid == std::process::id()),
                "{owner:?}"
            );
            assert_eq!(payload.agent, agent);
            assert_eq!(payload.kind, kind);
            assert_eq!(payload.project, "bloom");
            assert_eq!(payload.session, "session-test");
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_millis() as u64;
            let at = payload.at.expect("hook sends its launch time");
            assert!(at <= now && now - at < 120_000, "at={at} now={now}");
            if event == "PermissionRequest" && agent == "codex" {
                assert_eq!(payload.activity.as_deref(), Some("working"));
            }
            if event == "PreToolUse" {
                assert_eq!(payload.activity.as_deref(), Some("editing"));
            }
            if event == "UserPromptSubmit" {
                assert_eq!(payload.activity.as_deref(), Some("thinking"));
            }
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}
