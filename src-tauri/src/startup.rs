//! "Start with Windows", as a task that runs at logon. Windows holds back the
//! programs in the `Run` key for several seconds after logon; a task starts right
//! away. Where tasks can't be created (some companies don't allow it) the `Run`
//! key is used, as always.
//!
//! It takes the place of the autostart plugin's commands, so the settings call
//! the same ones.

use serde_json::Value;
use tauri::ipc::Invoke;
use tauri::plugin::{Plugin, TauriPlugin};
use tauri::{AppHandle, Wry};
use tauri_plugin_autostart::ManagerExt;
use windows::core::BSTR;
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
use windows::Win32::System::TaskScheduler::{
    ITaskFolder, ITaskService, TaskScheduler, TASK_CREATE_OR_UPDATE, TASK_LOGON_INTERACTIVE_TOKEN,
};
use windows::Win32::System::Variant::VARIANT;

pub struct Startup(TauriPlugin<Wry>);

impl Startup {
    pub fn new() -> Self {
        Self(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
    }
}

impl Plugin<Wry> for Startup {
    fn name(&self) -> &'static str {
        self.0.name()
    }

    fn initialize(
        &mut self,
        app: &AppHandle,
        config: Value,
    ) -> Result<(), Box<dyn std::error::Error>> {
        self.0.initialize(app, config)
    }

    fn extend_api(&mut self, invoke: Invoke<Wry>) -> bool {
        let handler: fn(Invoke<Wry>) -> bool =
            tauri::generate_handler![enable, disable, is_enabled];
        handler(invoke)
    }
}

#[tauri::command(async)]
fn enable(app: AppHandle) -> Result<(), String> {
    let program = std::env::current_exe().map_err(|error| error.to_string())?;
    let run_key = app.autolaunch();
    match register(&task_name(), &task_xml(&user(), &program.to_string_lossy())) {
        Ok(()) => run_key.disable().map_err(|error| error.to_string()),
        Err(error) => {
            crate::diagnostics::record("startup_task", &format!("using Run instead: {error}"));
            run_key.enable().map_err(|error| error.to_string())
        }
    }
}

#[tauri::command(async)]
fn disable(app: AppHandle) -> Result<(), String> {
    if registered(&task_name()).is_some() {
        delete(&task_name()).map_err(|error| error.to_string())?;
    }
    app.autolaunch()
        .disable()
        .map_err(|error| error.to_string())
}

#[tauri::command(async)]
fn is_enabled(app: AppHandle) -> Result<bool, String> {
    if registered(&task_name()).is_some_and(|(on, _)| on) {
        return Ok(true);
    }
    app.autolaunch()
        .is_enabled()
        .map_err(|error| error.to_string())
}

/// Moves whoever starts with Windows through the `Run` key to the task, and the
/// task to this program if it is now in another folder.
pub fn follow_program(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    std::thread::spawn(move || {
        let program = std::env::current_exe().unwrap_or_default();
        let moved = registered(&task_name())
            .is_some_and(|(on, xml)| on && !xml.contains(&escape(&program.to_string_lossy())));
        if moved || app.autolaunch().is_enabled().unwrap_or(false) {
            if let Err(error) = enable(app) {
                crate::diagnostics::record("startup_task", &error);
            }
        }
    });
}

fn variable(name: &str) -> String {
    std::env::var(name).unwrap_or_default()
}

/// The folder of tasks is shared by everyone who uses the computer. The
/// uninstaller (`windows/hooks.nsh`) looks for this same name.
fn task_name() -> String {
    format!("Bloom Plus ({})", variable("USERNAME"))
}

fn user() -> String {
    format!("{}\\{}", variable("USERDOMAIN"), variable("USERNAME"))
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// Unless told otherwise, a task waits for the charger, ends after three days and
/// runs with less priority than other programs.
fn task_xml(user: &str, program: &str) -> String {
    let (user, program) = (escape(user), escape(program));
    format!(
        r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <LogonTrigger>
      <UserId>{user}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>{user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{program}</Command>
    </Exec>
  </Actions>
</Task>"#
    )
}

fn with_tasks<T>(
    f: impl FnOnce(&ITaskFolder) -> windows::core::Result<T>,
) -> windows::core::Result<T> {
    let _com = crate::com::ComGuard::mta();
    let none = VARIANT::default();
    unsafe {
        let service: ITaskService = CoCreateInstance(&TaskScheduler, None, CLSCTX_INPROC_SERVER)?;
        service.Connect(&none, &none, &none, &none)?;
        f(&service.GetFolder(&BSTR::from("\\"))?)
    }
}

fn register(name: &str, xml: &str) -> windows::core::Result<()> {
    let none = VARIANT::default();
    with_tasks(|tasks| unsafe {
        tasks.RegisterTask(
            &BSTR::from(name),
            &BSTR::from(xml),
            TASK_CREATE_OR_UPDATE.0,
            &none,
            &none,
            TASK_LOGON_INTERACTIVE_TOKEN,
            &none,
        )
    })
    .map(|_| ())
}

/// Whether the task is on, and what it says. `None` without a task.
fn registered(name: &str) -> Option<(bool, String)> {
    with_tasks(|tasks| unsafe {
        let task = tasks.GetTask(&BSTR::from(name))?;
        Ok((task.Enabled()?.as_bool(), task.Xml()?.to_string()))
    })
    .ok()
}

fn delete(name: &str) -> windows::core::Result<()> {
    with_tasks(|tasks| unsafe { tasks.DeleteTask(&BSTR::from(name), 0) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_with_symbols_stays_inside_the_xml() {
        let xml = task_xml("PC\\Tom & <Ana>", "C:\\R&D\\bloom.exe");
        assert!(xml.contains("<UserId>PC\\Tom &amp; &lt;Ana&gt;</UserId>"));
        assert!(xml.contains("<Command>C:\\R&amp;D\\bloom.exe</Command>"));
    }

    /// Another name than Bloom's own task, and a program that does nothing.
    #[test]
    #[ignore = "creates a real task and deletes it; run explicitly"]
    fn windows_takes_the_task_without_an_administrator() {
        let name = "Bloom Plus test (delete me)";
        let program = "C:\\Windows\\System32\\where.exe";
        register(name, &task_xml(&user(), program)).expect("register");
        let (on, xml) = registered(name).expect("registered");
        let deleted = delete(name);
        assert!(on);
        println!("{xml}");
        assert!(xml.contains(program) && xml.contains("<ExecutionTimeLimit>PT0S<"));
        deleted.expect("delete");
        assert!(registered(name).is_none());
    }
}
