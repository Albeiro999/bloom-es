//! Bloom from a terminal, a script or a Stream Deck, before any window opens:
//!
//! ```text
//! bloom --restore-taskbar          Windows' taskbar back, whatever happened
//! bloom notify <title> [body]
//! bloom profile <name>
//! bloom focus <on|off|toggle>
//! bloom search
//! ```
//!
//! All but the first talk to the Bloom that is running, through a named pipe that
//! only this user can open.

use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::io::{Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows::core::{w, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{
    CloseHandle, LocalFree, ERROR_PIPE_BUSY, ERROR_PIPE_CONNECTED, HANDLE, HLOCAL,
};
use windows::Win32::Security::Authorization::{
    ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
};
use windows::Win32::Security::{
    GetTokenInformation, TokenUser, PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES, TOKEN_QUERY,
    TOKEN_USER,
};
use windows::Win32::Storage::FileSystem::{
    FlushFileBuffers, ReadFile, WriteFile, FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX,
    SECURITY_IDENTIFICATION,
};
use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
use windows::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, DisconnectNamedPipe, PIPE_READMODE_MESSAGE,
    PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_MESSAGE, PIPE_WAIT,
};
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::System::Threading::{
    GetCurrentProcess, OpenMutexW, OpenProcessToken, SYNCHRONIZATION_SYNCHRONIZE,
};
use windows::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};

const MAX_MESSAGE: usize = 16 * 1024;
const MAX_TITLE: usize = 200;
const MAX_BODY: usize = 1000;
const FOCUS_KEY: &str = "bloom-focus-mode";
const USAGE: &str = "Usage:
  bloom --restore-taskbar
  bloom notify <title> [body]
  bloom profile <name>
  bloom focus <on|off|toggle>
  bloom search";

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Focus {
    On,
    Off,
    Toggle,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(tag = "command", rename_all = "lowercase")]
enum Request {
    Notify {
        title: String,
        body: String,
    },
    Profile {
        name: String,
    },
    Focus {
        to: Focus,
    },
    Search,
    /// Not one to type: `--restore-taskbar` closes the Bloom that hides it.
    Quit,
}

#[derive(Debug, PartialEq)]
enum Command {
    Restore,
    Send(Request),
    Wrong,
}

/// `None` when the arguments are not for here, and Bloom opens as always.
fn parse(args: &[String]) -> Option<Command> {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let cut = |text: &str, max| text.trim().chars().take(max).collect::<String>();
    Some(match args.as_slice() {
        ["--restore-taskbar", ..] => Command::Restore,
        ["notify", title, body @ ..] if body.len() < 2 && !title.trim().is_empty() => {
            Command::Send(Request::Notify {
                title: cut(title, MAX_TITLE),
                body: cut(body.first().unwrap_or(&""), MAX_BODY),
            })
        }
        // A name with spaces, with or without quotes.
        ["profile", name @ ..] if !name.is_empty() => Command::Send(Request::Profile {
            name: cut(&name.join(" "), MAX_TITLE),
        }),
        ["focus", to] => match *to {
            "on" => Command::Send(Request::Focus { to: Focus::On }),
            "off" => Command::Send(Request::Focus { to: Focus::Off }),
            "toggle" => Command::Send(Request::Focus { to: Focus::Toggle }),
            _ => Command::Wrong,
        },
        ["search"] => Command::Send(Request::Search),
        ["notify" | "profile" | "focus" | "search", ..] => Command::Wrong,
        _ => return None,
    })
}

/// Does what the arguments ask and gives the exit code: 0 when done, 1 when it
/// failed and 2 when they are wrong. `None` to open Bloom.
pub fn run(args: impl Iterator<Item = OsString>) -> Option<i32> {
    let args: Vec<String> = args.map(|arg| arg.to_string_lossy().into_owned()).collect();
    let command = parse(&args)?;
    // Bloom is not a console program: what it says goes to the one it was
    // called from, if any.
    let _ = unsafe { AttachConsole(ATTACH_PARENT_PROCESS) };
    let result = match command {
        Command::Restore => {
            restore();
            Ok(())
        }
        Command::Send(request) => send(&pipe_name(), &request),
        Command::Wrong => {
            eprintln!("{USAGE}");
            return Some(2);
        }
    };
    Some(match result {
        Ok(()) => 0,
        Err(error) => {
            eprintln!("bloom: {error}");
            1
        }
    })
}

/// Puts the taskbar back. A running Bloom would hide it again, so it is asked to
/// close first; one that hangs doesn't answer, and doesn't hide anything either.
fn restore() {
    if is_running() {
        // On its own thread: the one that hangs may never let go of the pipe.
        std::thread::spawn(|| send(&pipe_name(), &Request::Quit));
        let started = Instant::now();
        while is_running() && started.elapsed() < Duration::from_secs(5) {
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    crate::utils::restore_taskbar_cold();
}

fn is_running() -> bool {
    let mutex = unsafe {
        OpenMutexW(
            SYNCHRONIZATION_SYNCHRONIZE,
            false,
            w!("BloomSingleInstance"),
        )
    };
    mutex.is_ok_and(|mutex| {
        let _ = unsafe { CloseHandle(mutex) };
        true
    })
}

/// Pipes are of the whole PC, and there is one Bloom per session.
fn pipe_name() -> String {
    let mut session = 0;
    let _ = unsafe { ProcessIdToSessionId(std::process::id(), &mut session) };
    format!(r"\\.\pipe\com.sehaz.bloom.{session}")
}

fn send(pipe: &str, request: &Request) -> Result<(), String> {
    let message = serde_json::to_vec(request).map_err(|e| e.to_string())?;
    // Windows only lets the program the user is in give the keyboard away.
    let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
    let started = Instant::now();
    let mut pipe = loop {
        let opened = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            // Whoever is at the other end can't act as this user.
            .security_qos_flags(SECURITY_IDENTIFICATION.0)
            .open(pipe);
        match opened {
            Ok(pipe) => break pipe,
            // It is with another command.
            Err(e)
                if e.raw_os_error() == Some(ERROR_PIPE_BUSY.0 as i32)
                    && started.elapsed() < Duration::from_secs(2) =>
            {
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err("Bloom is not running".into());
            }
            Err(e) => return Err(e.to_string()),
        }
    };
    pipe.write_all(&message).map_err(|e| e.to_string())?;
    let mut answer = [0u8; 1024];
    let length = pipe.read(&mut answer).map_err(|e| e.to_string())?;
    match std::str::from_utf8(&answer[..length]) {
        Ok("") => Ok(()),
        Ok(error) => Err(error.to_string()),
        Err(e) => Err(e.to_string()),
    }
}

/// Who may open the pipe: this user, and nobody else. `P` keeps out what would
/// be added by inheritance.
fn only_this_user() -> windows::core::Result<String> {
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token)?;
        // The user's id goes after the structure; 68 bytes is the longest one.
        let mut buffer = [0u64; 16];
        let mut length = 0;
        let read = GetTokenInformation(
            token,
            TokenUser,
            Some(buffer.as_mut_ptr().cast()),
            std::mem::size_of_val(&buffer) as u32,
            &mut length,
        );
        let _ = CloseHandle(token);
        read?;
        let user = &*buffer.as_ptr().cast::<TOKEN_USER>();
        let mut sid = PWSTR::null();
        ConvertSidToStringSidW(user.User.Sid, &mut sid)?;
        let text = sid.to_string();
        LocalFree(Some(HLOCAL(sid.0.cast())));
        Ok(format!("D:P(A;;GA;;;{})", text?))
    }
}

struct Server(HANDLE);

// The handle is used by one thread at a time.
unsafe impl Send for Server {}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

impl Server {
    fn new(pipe: &str) -> windows::core::Result<Self> {
        let rules = HSTRING::from(only_this_user()?);
        unsafe {
            let mut descriptor = PSECURITY_DESCRIPTOR::default();
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                &rules,
                SDDL_REVISION_1,
                &mut descriptor,
                None,
            )?;
            let security = SECURITY_ATTRIBUTES {
                nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: descriptor.0,
                bInheritHandle: false.into(),
            };
            let handle = CreateNamedPipeW(
                PCWSTR(HSTRING::from(pipe).as_ptr()),
                // Fails if somebody already took the name.
                PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
                PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                1,
                1024,
                MAX_MESSAGE as u32,
                0,
                Some(&security),
            );
            let error = windows::core::Error::from_thread();
            LocalFree(Some(HLOCAL(descriptor.0)));
            if handle.is_invalid() {
                return Err(error);
            }
            Ok(Self(handle))
        }
    }

    /// Waits for a command, does it and answers: nothing when it went well.
    fn answer(&self, run: impl Fn(Request) -> Result<(), String>) -> windows::core::Result<()> {
        unsafe {
            if let Err(error) = ConnectNamedPipe(self.0, None) {
                // It came before Bloom started to wait.
                if error.code() != ERROR_PIPE_CONNECTED.to_hresult() {
                    return Err(error);
                }
            }
            let mut message = vec![0u8; MAX_MESSAGE];
            let mut length = 0;
            let read = ReadFile(self.0, Some(&mut message), Some(&mut length), None);
            // A longer message, or a caller that left, is no command.
            if read.is_ok() {
                let result = serde_json::from_slice(&message[..length as usize])
                    .map_err(|e| e.to_string())
                    .and_then(run);
                let answer: String = result.err().unwrap_or_default().chars().take(250).collect();
                let _ = WriteFile(self.0, Some(answer.as_bytes()), None, None);
                // Until it is read: disconnecting throws it away.
                let _ = FlushFileBuffers(self.0);
            }
            DisconnectNamedPipe(self.0)
        }
    }
}

#[derive(Clone, Serialize)]
struct Notice {
    title: String,
    body: String,
}

fn handle(app: &AppHandle, request: Request) -> Result<(), String> {
    match request {
        Request::Notify { title, body } => app
            .emit_to("main", "cli-notify", Notice { title, body })
            .map_err(|e| e.to_string()),
        Request::Profile { name } => crate::profiles::apply_by_name(app, &name),
        Request::Focus { to } => {
            let is_on = crate::utils::get_setting_str(app, FOCUS_KEY).as_deref() == Some("true");
            let on = match to {
                Focus::On => true,
                Focus::Off => false,
                Focus::Toggle => !is_on,
            };
            crate::commands::save_setting(app.clone(), FOCUS_KEY.into(), on.to_string().into())
        }
        Request::Search => {
            crate::launcher::open_search(app);
            Ok(())
        }
        Request::Quit => {
            let app = app.clone();
            // After the answer: closing takes this thread with it.
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(50));
                crate::diagnostics::record("shutdown", "source=restore-taskbar");
                crate::commands::restore_taskbar_and_exit(&app);
            });
            Ok(())
        }
    }
}

/// Listens for commands for as long as Bloom runs.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let served = Server::new(&pipe_name()).and_then(|server| {
            while !crate::state::SHUTTING_DOWN.load(Ordering::Relaxed) {
                server.answer(|request| handle(&app, request))?;
            }
            Ok(())
        });
        if let Err(error) = served {
            crate::diagnostics::record("cli", &format!("stopped listening: {error}"));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parsed(args: &[&str]) -> Option<Command> {
        parse(&args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>())
    }

    #[test]
    fn commands_are_told_from_a_normal_start() {
        let notify = |title: &str, body: &str| {
            Some(Command::Send(Request::Notify {
                title: title.into(),
                body: body.into(),
            }))
        };
        assert_eq!(parsed(&["--restore-taskbar"]), Some(Command::Restore));
        assert_eq!(parsed(&["notify", " Hola "]), notify("Hola", ""));
        assert_eq!(
            parsed(&["notify", "Hola", "ya está"]),
            notify("Hola", "ya está")
        );
        assert_eq!(
            parsed(&["notify", &"ñ".repeat(500)]),
            notify(&"ñ".repeat(MAX_TITLE), "")
        );
        assert_eq!(
            parsed(&["profile", "Modo", "cine"]),
            Some(Command::Send(Request::Profile {
                name: "Modo cine".into()
            }))
        );
        assert_eq!(
            parsed(&["focus", "toggle"]),
            Some(Command::Send(Request::Focus { to: Focus::Toggle }))
        );
        assert_eq!(parsed(&["search"]), Some(Command::Send(Request::Search)));
        let wrong: [&[&str]; 6] = [
            &["notify"],
            &["notify", " "],
            &["notify", "a", "b", "c"],
            &["profile"],
            &["focus", "maybe"],
            &["search", "x"],
        ];
        for args in wrong {
            assert_eq!(parsed(args), Some(Command::Wrong), "{args:?}");
        }
        // How Windows, the autostart or the updater open Bloom.
        assert_eq!(parsed(&[]), None);
        assert_eq!(parsed(&["--autostart"]), None);
        assert_eq!(parsed(&["quit"]), None);
    }

    #[test]
    fn only_this_user_can_open_the_pipe() {
        use windows::Win32::Security::Authorization::{
            ConvertSecurityDescriptorToStringSecurityDescriptorW, GetSecurityInfo, SE_KERNEL_OBJECT,
        };
        use windows::Win32::Security::DACL_SECURITY_INFORMATION;
        let name = format!(r"\\.\pipe\bloom-test-acl-{}", std::process::id());
        let server = Server::new(&name).unwrap();
        // Nobody can pass for Bloom while it runs.
        assert!(Server::new(&name).is_err());
        let written = |descriptor| unsafe {
            let mut text = PWSTR::null();
            ConvertSecurityDescriptorToStringSecurityDescriptorW(
                descriptor,
                SDDL_REVISION_1,
                DACL_SECURITY_INFORMATION,
                &mut text,
                None,
            )
            .unwrap();
            text.to_string().unwrap()
        };
        let mut descriptor = PSECURITY_DESCRIPTOR::default();
        unsafe {
            GetSecurityInfo(
                server.0,
                SE_KERNEL_OBJECT,
                DACL_SECURITY_INFORMATION,
                None,
                None,
                None,
                None,
                Some(&mut descriptor),
            )
            .ok()
            .unwrap();
        }
        let rules = written(descriptor);
        // Windows shortens some accounts (the built-in administrator is `LA`), so
        // what is expected goes through the same writing.
        let expected = only_this_user().unwrap().replace(";GA;", ";FA;");
        unsafe {
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                &HSTRING::from(expected),
                SDDL_REVISION_1,
                &mut descriptor,
                None,
            )
            .unwrap();
        }
        assert_eq!(rules, written(descriptor));
    }

    #[test]
    fn a_command_reaches_the_running_bloom_and_its_error_comes_back() {
        let name = format!(r"\\.\pipe\bloom-test-send-{}", std::process::id());
        assert_eq!(
            send(&name, &Request::Search),
            Err("Bloom is not running".into())
        );
        let server = Server::new(&name).unwrap();
        let served = std::thread::spawn(move || {
            for _ in 0..3 {
                server
                    .answer(|request| match request {
                        Request::Search => Ok(()),
                        other => Err(format!("got {other:?}")),
                    })
                    .unwrap();
            }
        });
        assert_eq!(send(&name, &Request::Search), Ok(()));
        let focus = send(&name, &Request::Focus { to: Focus::On });
        assert_eq!(focus, Err("got Focus { to: On }".into()));
        // One that says nothing and leaves doesn't stop the next.
        assert_eq!(send(&name, &Request::Search), Ok(()));
        served.join().unwrap();
    }
}
