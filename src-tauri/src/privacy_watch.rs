//! Which programs are using the microphone or the camera right now.
//!
//! The microphone is in use while a program has an active recording session on
//! an input device. For cameras, Media Foundation's activity monitor says who is
//! streaming from each one. Both report every change, so nothing is polled.
//!
//! Windows used to write the same in the registry (`CapabilityAccessManager\
//! ConsentStore`, `LastUsedTimeStop` = 0), but recent builds (seen in 26300) keep
//! it in a database that only the system can read.
//!
//! The same says when there is a call: a program made for them, or a browser, that
//! has been using the microphone for a while.
//!
//! Both are off by default (`bloom-privacy-indicator`, `bloom-call-indicator`).
//! While they're off there is no thread and Windows reports nothing to Bloom.

use serde::Serialize;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Listener};
use windows::core::{implement, s, w, Interface, Ref, BOOL, GUID, HRESULT, PCSTR, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, E_POINTER, PROPERTYKEY};
use windows::Win32::Media::Audio::{
    eCapture, AudioSessionDisconnectReason, AudioSessionState, AudioSessionStateActive, EDataFlow,
    ERole, IAudioSessionControl, IAudioSessionControl2, IAudioSessionEvents,
    IAudioSessionEvents_Impl, IAudioSessionManager2, IAudioSessionNotification,
    IAudioSessionNotification_Impl, IMMDeviceEnumerator, IMMNotificationClient,
    IMMNotificationClient_Impl, MMDeviceEnumerator, DEVICE_STATE, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::LibraryLoader::{
    GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32,
};

const SETTING: &str = "bloom-privacy-indicator";
/// Programs that never count, as a JSON list of file names ("obs64.exe"): the ones
/// that keep a virtual microphone open all day.
const IGNORED_SETTING: &str = "bloom-privacy-ignored";
/// Starting a call opens and closes the devices a few times in a row; changes
/// are gathered for this long before looking.
const GATHER: Duration = Duration::from_millis(200);

const CALLS_SETTING: &str = "bloom-call-indicator";
/// A voice message or a search by voice are shorter than this.
const CALL_AFTER_MS: i64 = 20_000;
/// During a call, how often to see whether the microphone was muted elsewhere.
const MUTE_CHECK: Duration = Duration::from_secs(2);
/// The programs whose recordings are calls. The ones that do nothing else go
/// first: a browser may be recording at the same time.
const CALL_PROGRAMS: [&str; 15] = [
    "ms-teams.exe",
    "teams.exe",
    "zoom.exe",
    "discord.exe",
    "discordptb.exe",
    "discordcanary.exe",
    "whatsapp.root.exe",
    "whatsapp.exe",
    "slack.exe",
    "chrome.exe",
    "msedge.exe",
    "firefox.exe",
    "brave.exe",
    "opera.exe",
    "vivaldi.exe",
];

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct PrivacyUse {
    /// Program names, as shown to the user.
    pub mic: Vec<String>,
    pub camera: Vec<String>,
}

enum Change {
    /// A recording started or ended, or an input device came or went. Names are
    /// looked up again too.
    Microphone,
    /// The processes streaming from a camera now.
    Camera(Vec<u32>),
    /// The setting was turned off.
    Off,
}

/// What of all this is on.
#[derive(Clone, Copy, Default, PartialEq)]
struct Wanted {
    indicator: bool,
    calls: bool,
}

/// Sent as `call-status-changed`.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct CallStatus {
    active: bool,
    app_name: String,
    /// When the program took the microphone, in milliseconds since 1970.
    started_at_ms: i64,
    /// The PC's microphone, for every program. The call may have its own button.
    muted: bool,
}

/// The call under way, from who has the microphone.
#[derive(Default)]
struct Calls {
    /// The program and since when.
    caller: Option<(String, i64)>,
    /// The last thing told.
    told: Option<CallStatus>,
}

impl Calls {
    /// Takes who has the microphone now, and returns what changed, if anything.
    fn update(&mut self, caller: Option<String>, muted: bool, now: i64) -> Option<CallStatus> {
        if self.caller.as_ref().map(|(name, _)| name) != caller.as_ref() {
            self.caller = caller.map(|name| (name, now));
        }
        let call = self
            .caller
            .as_ref()
            .filter(|(_, since)| now - since >= CALL_AFTER_MS)
            .map(|(name, since)| CallStatus {
                active: true,
                app_name: name.clone(),
                started_at_ms: *since,
                muted,
            });
        if call == self.told {
            return None;
        }
        let ended = std::mem::replace(&mut self.told, call.clone());
        call.or(ended.map(|call| CallStatus {
            active: false,
            ..call
        }))
    }

    /// How long until there is something to look at without Windows saying so.
    fn next_look(&self, now: i64) -> Option<Duration> {
        let (_, since) = self.caller.as_ref()?;
        let left = u64::try_from(since + CALL_AFTER_MS - now).unwrap_or(0);
        Some(match left {
            0 => MUTE_CHECK,
            left => Duration::from_millis(left),
        })
    }
}

struct Watch {
    /// Reaches the watcher thread. `None` while both settings are off.
    changes: Option<Sender<Change>>,
    wanted: Wanted,
    /// Counts the times it was turned on or off, so a watcher that is still
    /// finishing can't overwrite the result of the next one.
    turn: u32,
    now: PrivacyUse,
}

static WATCH: Mutex<Watch> = Mutex::new(Watch {
    changes: None,
    wanted: Wanted {
        indicator: false,
        calls: false,
    },
    turn: 0,
    now: PrivacyUse {
        mic: Vec::new(),
        camera: Vec::new(),
    },
});

pub fn setup(app: AppHandle) {
    follow_settings(&app);
    for setting in [SETTING, CALLS_SETTING] {
        crate::utils::on_setting_change(&app, setting, follow_settings);
    }
    crate::utils::on_setting_change(&app, IGNORED_SETTING, |_| look_again());
    // Names come from this list. When Bloom starts during a call it's still empty.
    app.listen_any("installed-apps-updated", |_| look_again());
}

fn look_again() {
    let Ok(watch) = WATCH.lock() else { return };
    if let Some(changes) = &watch.changes {
        let _ = changes.send(Change::Microphone);
    }
}

#[tauri::command]
pub fn get_privacy_use() -> PrivacyUse {
    WATCH
        .lock()
        .map(|watch| watch.now.clone())
        .unwrap_or_default()
}

/// Starts or stops the watcher so it matches the settings.
fn follow_settings(app: &AppHandle) {
    let is_on = |key| crate::utils::get_setting_str(app, key).as_deref() == Some("true");
    let wanted = Wanted {
        indicator: is_on(SETTING),
        calls: is_on(CALLS_SETTING),
    };
    let Ok(mut watch) = WATCH.lock() else { return };
    if wanted == watch.wanted {
        return;
    }
    watch.wanted = wanted;
    watch.turn += 1;
    watch.now = PrivacyUse::default();
    if let Some(changes) = watch.changes.take() {
        let _ = changes.send(Change::Off);
    }
    if wanted == Wanted::default() {
        return;
    }
    let (changes, received) = channel();
    watch.changes = Some(changes.clone());
    let (app, turn) = (app.clone(), watch.turn);
    std::thread::spawn(move || watch_devices(&app, turn, wanted, changes, received));
}

fn watch_devices(
    app: &AppHandle,
    turn: u32,
    wanted: Wanted,
    changes: Sender<Change>,
    received: Receiver<Change>,
) {
    let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
    {
        let mut recordings = note(unsafe { Recordings::watch(changes.clone()) });
        let _monitor = wanted
            .indicator
            .then(|| note(unsafe { CameraMonitor::start(changes) }));
        let mut cameras = Vec::new();
        let mut calls = Calls::default();
        'on: loop {
            let mic = recordings
                .as_mut()
                .map(|recordings| unsafe { recordings.read() })
                .unwrap_or_default();
            if wanted.indicator {
                let ignored = ignored_programs(
                    crate::utils::get_setting_str(app, IGNORED_SETTING).as_deref(),
                );
                publish(
                    app,
                    turn,
                    PrivacyUse {
                        mic: program_names(&mic, &ignored),
                        camera: program_names(&cameras, &ignored),
                    },
                );
            }
            let caller = wanted.calls.then(|| caller_name(&mic)).flatten();
            let first = loop {
                let now = crate::utils::get_now_ms();
                let muted =
                    caller.is_some() && unsafe { crate::quick_actions::mic_muted() } == Some(true);
                if let Some(call) = calls.update(caller.clone(), muted, now) {
                    let _ = app.emit_to("main", "call-status-changed", call);
                }
                // Nobody recording: nothing to look at until Windows says.
                let next = match calls.next_look(now) {
                    Some(wait) => received.recv_timeout(wait),
                    None => received.recv().map_err(|_| RecvTimeoutError::Disconnected),
                };
                match next {
                    Ok(change) => break change,
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => break 'on,
                }
            };
            std::thread::sleep(GATHER);
            for change in std::iter::once(first).chain(received.try_iter()) {
                match change {
                    Change::Microphone => {}
                    Change::Camera(processes) => cameras = processes,
                    Change::Off => break 'on,
                }
            }
        }
        // Turned off in the middle of a call.
        if let Some(call) = calls.update(None, false, crate::utils::get_now_ms()) {
            let _ = app.emit_to("main", "call-status-changed", call);
        }
    }
    if com_initialized {
        unsafe { CoUninitialize() };
    }
}

/// Without one of the two sources the other still works, so a failure is only logged.
fn note<T>(source: windows::core::Result<T>) -> Option<T> {
    source
        .inspect_err(|error| crate::diagnostics::record("privacy_watch_failed", &error.to_string()))
        .ok()
}

fn publish(app: &AppHandle, turn: u32, now: PrivacyUse) {
    {
        let Ok(mut watch) = WATCH.lock() else { return };
        if watch.turn != turn || watch.now == now {
            return;
        }
        watch.now = now.clone();
    }
    let _ = app.emit_to("main", "privacy-change", now);
}

// Names

/// The paths of the programs behind some processes, all but Bloom, which records
/// what the speakers play and the user's voice notes.
fn program_paths(processes: &[u32]) -> impl Iterator<Item = String> + '_ {
    processes.iter().filter_map(|&process| {
        let (process, path) = owner(
            process,
            |process| unsafe { crate::commands::process_image_path(process) },
            |process| unsafe { parent_process(process) },
        )?;
        (process != std::process::id()).then_some(path)
    })
}

/// What `bloom-privacy-ignored` says. Nothing, when it can't be understood: a dot
/// too many is better than a microphone nobody hears about.
fn ignored_programs(setting: Option<&str>) -> Vec<String> {
    setting
        .and_then(|list| serde_json::from_str(list).ok())
        .unwrap_or_default()
}

fn is_ignored(path: &str, ignored: &[String]) -> bool {
    let program = path.rsplit('\\').next().unwrap_or(path);
    ignored
        .iter()
        .any(|name| name.trim().eq_ignore_ascii_case(program))
}

/// The names to show for some processes: each program once, in order.
fn program_names(processes: &[u32], ignored: &[String]) -> Vec<String> {
    let mut names: Vec<String> = program_paths(processes)
        .filter(|path| !is_ignored(path, ignored))
        .map(|path| crate::commands::app_display_name(&path, None))
        .collect();
    names.sort();
    names.dedup();
    names
}

/// The name of the program in a call, among the ones recording.
fn caller_name(processes: &[u32]) -> Option<String> {
    let path = caller(program_paths(processes))?;
    Some(crate::commands::app_display_name(&path, None))
}

fn caller(paths: impl Iterator<Item = String>) -> Option<String> {
    let rank = |path: &String| {
        let program = path.rsplit('\\').next()?;
        CALL_PROGRAMS
            .iter()
            .position(|known| program.eq_ignore_ascii_case(known))
    };
    paths
        .filter_map(|path| Some((rank(&path)?, path)))
        .min()
        .map(|(_, path)| path)
}

/// The process of the program a person would name, with its path. Apps made
/// with WebView2 (WhatsApp, Teams) record from helper processes of the browser,
/// so for those it's the app that started them. `None` if the process is gone.
fn owner(
    process: u32,
    path_of: impl Fn(u32) -> Option<String>,
    parent_of: impl Fn(u32) -> Option<u32>,
) -> Option<(u32, String)> {
    let mut found = (process, path_of(process)?);
    // Helper, browser, app. The limit is there because Windows reuses process
    // ids, and a chain of them could go in circles.
    for _ in 0..4 {
        if !found
            .1
            .to_ascii_lowercase()
            .ends_with("\\msedgewebview2.exe")
        {
            break;
        }
        let Some(parent) = parent_of(found.0) else {
            break;
        };
        let Some(path) = path_of(parent) else { break };
        found = (parent, path);
    }
    Some(found)
}

unsafe fn parent_process(process: u32) -> Option<u32> {
    use windows::Wdk::System::Threading::{NtQueryInformationProcess, ProcessBasicInformation};
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_BASIC_INFORMATION, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process).ok()?;
    let mut info = PROCESS_BASIC_INFORMATION::default();
    let read = NtQueryInformationProcess(
        handle,
        ProcessBasicInformation,
        (&raw mut info).cast(),
        std::mem::size_of_val(&info) as u32,
        std::ptr::null_mut(),
    );
    let _ = CloseHandle(handle);
    read.ok().ok()?;
    u32::try_from(info.InheritedFromUniqueProcessId).ok()
}

// Microphone

/// Whatever Windows reports about recordings means the same: look again.
#[implement(IMMNotificationClient, IAudioSessionNotification, IAudioSessionEvents)]
struct AudioEvents(Sender<Change>);

impl AudioEvents {
    fn look_again(&self) -> windows::core::Result<()> {
        let _ = self.0.send(Change::Microphone);
        Ok(())
    }
}

impl IMMNotificationClient_Impl for AudioEvents_Impl {
    fn OnDeviceStateChanged(&self, _: &PCWSTR, _: DEVICE_STATE) -> windows::core::Result<()> {
        self.look_again()
    }
    fn OnDeviceAdded(&self, _: &PCWSTR) -> windows::core::Result<()> {
        self.look_again()
    }
    fn OnDeviceRemoved(&self, _: &PCWSTR) -> windows::core::Result<()> {
        self.look_again()
    }
    fn OnDefaultDeviceChanged(
        &self,
        _: EDataFlow,
        _: ERole,
        _: &PCWSTR,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnPropertyValueChanged(&self, _: &PCWSTR, _: &PROPERTYKEY) -> windows::core::Result<()> {
        Ok(())
    }
}

impl IAudioSessionNotification_Impl for AudioEvents_Impl {
    fn OnSessionCreated(&self, _: Ref<IAudioSessionControl>) -> windows::core::Result<()> {
        self.look_again()
    }
}

impl IAudioSessionEvents_Impl for AudioEvents_Impl {
    fn OnStateChanged(&self, _: AudioSessionState) -> windows::core::Result<()> {
        self.look_again()
    }
    fn OnSessionDisconnected(&self, _: AudioSessionDisconnectReason) -> windows::core::Result<()> {
        self.look_again()
    }
    fn OnDisplayNameChanged(&self, _: &PCWSTR, _: *const GUID) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnIconPathChanged(&self, _: &PCWSTR, _: *const GUID) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnSimpleVolumeChanged(&self, _: f32, _: BOOL, _: *const GUID) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnChannelVolumeChanged(
        &self,
        _: u32,
        _: *const f32,
        _: u32,
        _: *const GUID,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn OnGroupingParamChanged(&self, _: *const GUID, _: *const GUID) -> windows::core::Result<()> {
        Ok(())
    }
}

/// The recording sessions of every input device, and the registrations that
/// report their changes for as long as this lives.
struct Recordings {
    enumerator: IMMDeviceEnumerator,
    device_events: IMMNotificationClient,
    new_sessions: IAudioSessionNotification,
    session_events: IAudioSessionEvents,
    managers: Vec<IAudioSessionManager2>,
    sessions: Vec<IAudioSessionControl>,
}

impl Recordings {
    unsafe fn watch(changes: Sender<Change>) -> windows::core::Result<Self> {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device_events: IMMNotificationClient = AudioEvents(changes).into();
        enumerator.RegisterEndpointNotificationCallback(&device_events)?;
        Ok(Self {
            new_sessions: device_events.cast()?,
            session_events: device_events.cast()?,
            enumerator,
            device_events,
            managers: Vec::new(),
            sessions: Vec::new(),
        })
    }

    /// The processes recording now. Each session is registered before its state
    /// is read, so a change in between is still reported.
    unsafe fn read(&mut self) -> Vec<u32> {
        self.release();
        let mut processes = Vec::new();
        let Ok(devices) = self
            .enumerator
            .EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)
        else {
            return processes;
        };
        for index in 0..devices.GetCount().unwrap_or(0) {
            let Ok(manager) = devices
                .Item(index)
                .and_then(|device| device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None))
            else {
                continue;
            };
            let _ = manager.RegisterSessionNotification(&self.new_sessions);
            // Windows only starts reporting new sessions once they are listed.
            if let Ok(sessions) = manager.GetSessionEnumerator() {
                for index in 0..sessions.GetCount().unwrap_or(0) {
                    let Ok(session) = sessions.GetSession(index) else {
                        continue;
                    };
                    let _ = session.RegisterAudioSessionNotification(&self.session_events);
                    if session.GetState() == Ok(AudioSessionStateActive) {
                        processes.extend(
                            session
                                .cast::<IAudioSessionControl2>()
                                .and_then(|session| session.GetProcessId()),
                        );
                    }
                    self.sessions.push(session);
                }
            }
            self.managers.push(manager);
        }
        processes
    }

    unsafe fn release(&mut self) {
        for session in self.sessions.drain(..) {
            let _ = session.UnregisterAudioSessionNotification(&self.session_events);
        }
        for manager in self.managers.drain(..) {
            let _ = manager.UnregisterSessionNotification(&self.new_sessions);
        }
    }
}

impl Drop for Recordings {
    fn drop(&mut self) {
        unsafe {
            self.release();
            let _ = self
                .enumerator
                .UnregisterEndpointNotificationCallback(&self.device_events);
        }
    }
}

// Camera

/// Media Foundation's sensor activity monitor (`mfidl.h`). Declared here because
/// the crate's own module is huge, and because Windows N comes without Media
/// Foundation: linking to it would keep Bloom from starting there.
#[allow(dead_code, non_snake_case)]
mod sensors {
    use windows::core::{interface, IUnknown, IUnknown_Vtbl, Ref, Result, BOOL, PWSTR};

    #[interface("d0cef145-b3f4-4340-a2e5-7a5080ca05cb")]
    pub unsafe trait IMFSensorActivityMonitor: IUnknown {
        pub fn Start(&self) -> Result<()>;
        pub fn Stop(&self) -> Result<()>;
    }

    #[interface("de5072ee-dbe3-46dc-8a87-b6f631194751")]
    pub unsafe trait IMFSensorActivitiesReportCallback: IUnknown {
        fn OnActivitiesReport(&self, report: Ref<IMFSensorActivitiesReport>) -> Result<()>;
    }

    #[interface("683f7a5e-4a19-43cd-b1a9-dbf4ab3f7777")]
    pub unsafe trait IMFSensorActivitiesReport: IUnknown {
        pub fn GetCount(&self, count: *mut u32) -> Result<()>;
        pub fn GetActivityReport(
            &self,
            index: u32,
            report: *mut Option<IMFSensorActivityReport>,
        ) -> Result<()>;
    }

    #[interface("3e8c4be1-a8c2-4528-90de-2851bde5fead")]
    pub unsafe trait IMFSensorActivityReport: IUnknown {
        fn GetFriendlyName(&self, name: PWSTR, size: u32, written: *mut u32) -> Result<()>;
        fn GetSymbolicLink(&self, link: PWSTR, size: u32, written: *mut u32) -> Result<()>;
        pub fn GetProcessCount(&self, count: *mut u32) -> Result<()>;
        pub fn GetProcessActivity(
            &self,
            index: u32,
            activity: *mut Option<IMFSensorProcessActivity>,
        ) -> Result<()>;
    }

    #[interface("39dc7f4a-b141-4719-813c-a7f46162a2b8")]
    pub unsafe trait IMFSensorProcessActivity: IUnknown {
        pub fn GetProcessId(&self, process: *mut u32) -> Result<()>;
        pub fn GetStreamingState(&self, streaming: *mut BOOL) -> Result<()>;
    }
}
use sensors::{
    IMFSensorActivitiesReport, IMFSensorActivitiesReportCallback,
    IMFSensorActivitiesReportCallback_Impl, IMFSensorActivityMonitor,
};

#[implement(IMFSensorActivitiesReportCallback)]
struct CameraEvents(Sender<Change>);

impl IMFSensorActivitiesReportCallback_Impl for CameraEvents_Impl {
    unsafe fn OnActivitiesReport(
        &self,
        report: Ref<IMFSensorActivitiesReport>,
    ) -> windows::core::Result<()> {
        let _ = self
            .0
            .send(Change::Camera(streaming_processes(report.ok()?)?));
        Ok(())
    }
}

unsafe fn streaming_processes(
    report: &IMFSensorActivitiesReport,
) -> windows::core::Result<Vec<u32>> {
    let mut processes = Vec::new();
    let mut cameras = 0;
    report.GetCount(&mut cameras)?;
    for index in 0..cameras {
        let mut camera = None;
        report.GetActivityReport(index, &mut camera)?;
        let Some(camera) = camera else { continue };
        let mut count = 0;
        camera.GetProcessCount(&mut count)?;
        for index in 0..count {
            let mut activity = None;
            camera.GetProcessActivity(index, &mut activity)?;
            let Some(activity) = activity else { continue };
            let (mut process, mut streaming) = (0, BOOL::default());
            activity.GetStreamingState(&mut streaming)?;
            activity.GetProcessId(&mut process)?;
            if streaming.as_bool() {
                processes.push(process);
            }
        }
    }
    Ok(processes)
}

/// A function of one of Windows' own libraries. The library stays loaded: its
/// threads may still be finishing when Bloom no longer needs it.
unsafe fn windows_function(
    library: PCWSTR,
    name: PCSTR,
) -> windows::core::Result<unsafe extern "system" fn() -> isize> {
    let library = LoadLibraryExW(library, None, LOAD_LIBRARY_SEARCH_SYSTEM32)?;
    GetProcAddress(library, name).ok_or_else(windows::core::Error::from_thread)
}

/// Media Foundation, ready for as long as this lives.
struct MediaFoundation {
    shutdown: unsafe extern "system" fn() -> HRESULT,
}

impl MediaFoundation {
    unsafe fn start() -> windows::core::Result<Self> {
        const MF_VERSION: u32 = 0x0002_0070;
        const MFSTARTUP_LITE: u32 = 1;
        let startup: unsafe extern "system" fn(u32, u32) -> HRESULT =
            std::mem::transmute(windows_function(w!("mfplat.dll"), s!("MFStartup"))?);
        let shutdown = std::mem::transmute::<
            unsafe extern "system" fn() -> isize,
            unsafe extern "system" fn() -> HRESULT,
        >(windows_function(w!("mfplat.dll"), s!("MFShutdown"))?);
        startup(MF_VERSION, MFSTARTUP_LITE).ok()?;
        Ok(Self { shutdown })
    }
}

impl Drop for MediaFoundation {
    fn drop(&mut self) {
        unsafe {
            let _ = (self.shutdown)();
        }
    }
}

struct CameraMonitor {
    // Released before Media Foundation, so it goes first.
    monitor: IMFSensorActivityMonitor,
    _media: MediaFoundation,
}

impl CameraMonitor {
    unsafe fn start(changes: Sender<Change>) -> windows::core::Result<Self> {
        let create: unsafe extern "system" fn(
            *mut core::ffi::c_void,
            *mut Option<IMFSensorActivityMonitor>,
        ) -> HRESULT = std::mem::transmute(windows_function(
            w!("mfsensorgroup.dll"),
            s!("MFCreateSensorActivityMonitor"),
        )?);
        let media = MediaFoundation::start()?;
        let callback: IMFSensorActivitiesReportCallback = CameraEvents(changes).into();
        let mut monitor = None;
        create(callback.as_raw(), &mut monitor).ok()?;
        let monitor = monitor.ok_or(windows::core::Error::from_hresult(E_POINTER))?;
        monitor.Start()?;
        Ok(Self {
            monitor,
            _media: media,
        })
    }
}

impl Drop for CameraMonitor {
    fn drop(&mut self) {
        unsafe {
            let _ = self.monitor.Stop();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WEBVIEW: &str =
        r"C:\Program Files (x86)\Microsoft\EdgeWebView\Application\143.0\msedgewebview2.exe";
    const WHATSAPP: &str =
        r"C:\Program Files\WindowsApps\5319275A.WhatsAppDesktop_2.2_x64__cv\WhatsApp.Root.exe";

    /// (process, parent, path)
    const PROCESSES: &[(u32, u32, &str)] = &[
        (10, 1, WHATSAPP),
        (11, 10, WEBVIEW),
        (12, 11, WEBVIEW),
        (
            20,
            1,
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        ),
        // Its app is gone.
        (31, 30, WEBVIEW),
        // Reused ids that point at each other.
        (41, 42, WEBVIEW),
        (42, 41, WEBVIEW),
    ];

    fn owner_of(process: u32) -> Option<(u32, String)> {
        let find = |process| PROCESSES.iter().find(|entry| entry.0 == process);
        owner(
            process,
            |process| find(process).map(|entry| entry.2.to_string()),
            |process| find(process).map(|entry| entry.1),
        )
    }

    #[test]
    fn a_process_says_who_started_it() {
        use std::os::windows::process::CommandExt;
        let mut child = std::process::Command::new("cmd.exe")
            .args(["/c", "pause"])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .creation_flags(0x0800_0000)
            .spawn()
            .unwrap();
        let parent = unsafe { super::parent_process(child.id()) };
        let _ = child.kill();
        let _ = child.wait();
        assert_eq!(parent, Some(std::process::id()));
    }

    #[test]
    fn webview_helpers_stand_for_the_app_that_shows_them() {
        assert_eq!(owner_of(12), Some((10, WHATSAPP.into())));
        assert_eq!(owner_of(11), Some((10, WHATSAPP.into())));
    }

    #[test]
    fn other_programs_stand_for_themselves() {
        assert_eq!(owner_of(20).map(|(process, _)| process), Some(20));
        assert_eq!(owner_of(10).map(|(process, _)| process), Some(10));
    }

    #[test]
    fn a_process_that_is_gone_is_left_out() {
        assert_eq!(owner_of(99), None);
        assert_eq!(program_names(&[], &[]), Vec::<String>::new());
    }

    #[test]
    fn a_webview_without_its_app_keeps_its_own_name() {
        assert_eq!(owner_of(31), Some((31, WEBVIEW.into())));
        assert_eq!(owner_of(41).map(|(_, path)| path), Some(WEBVIEW.into()));
    }

    #[test]
    fn bloom_itself_does_not_count() {
        assert_eq!(
            program_names(&[std::process::id(), std::process::id()], &[]),
            Vec::<String>::new()
        );
    }

    #[test]
    fn ignored_programs_go_by_file_name() {
        let ignored = ignored_programs(Some(r#"["Obs64.EXE ", "whatsapp.root.exe"]"#));
        assert!(is_ignored(
            r"C:\Program Files\obs-studio\obs64.exe",
            &ignored
        ));
        assert!(is_ignored(WHATSAPP, &ignored));
        assert!(!is_ignored(r"C:\obs64.exe\zoom.exe", &ignored));
        for nothing in [None, Some(""), Some("{}"), Some("[1]")] {
            assert!(ignored_programs(nothing).is_empty());
        }
    }

    #[test]
    fn a_call_needs_a_program_made_for_them() {
        let who = |paths: &[&str]| caller(paths.iter().map(|path| path.to_string()));
        let chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe";
        assert_eq!(who(&[chrome, WHATSAPP]), Some(WHATSAPP.into()));
        assert_eq!(who(&[chrome]), Some(chrome.into()));
        assert_eq!(who(&[r"C:\Tools\Audacity.exe", WEBVIEW]), None);
        assert_eq!(who(&[]), None);
    }

    #[test]
    fn a_call_starts_after_a_while_and_ends_once() {
        let mut calls = Calls::default();
        let zoom = || Some("Zoom".to_string());
        let status = |active, muted| {
            Some(CallStatus {
                active,
                app_name: "Zoom".into(),
                started_at_ms: 1000,
                muted,
            })
        };
        assert_eq!(calls.next_look(0), None);
        assert_eq!(calls.update(zoom(), false, 1000), None);
        assert_eq!(calls.next_look(6000), Some(Duration::from_secs(15)));
        // It counts from when it started, not from when it was noticed.
        assert_eq!(calls.update(zoom(), false, 21_000), status(true, false));
        assert_eq!(calls.next_look(21_000), Some(MUTE_CHECK));
        assert_eq!(calls.update(zoom(), false, 23_000), None);
        assert_eq!(calls.update(zoom(), true, 25_000), status(true, true));
        assert_eq!(calls.update(None, false, 30_000), status(false, true));
        assert_eq!(calls.update(None, false, 31_000), None);
        // A voice message is not a call.
        assert_eq!(calls.update(zoom(), false, 40_000), None);
        assert_eq!(calls.update(None, false, 50_000), None);
        assert_eq!(calls.next_look(50_000), None);
    }

    // The ones below use this computer's real devices:
    // `cargo test --locked -- --ignored privacy_watch --nocapture`.

    /// Opens the default microphone for a moment, without reading any sound.
    #[test]
    #[ignore]
    fn notices_a_recording_start_and_end() {
        use windows::Win32::Media::Audio::{eConsole, IAudioClient, AUDCLNT_SHAREMODE_SHARED};
        use windows::Win32::System::Com::CoTaskMemFree;

        let me = std::process::id();
        let wait_for = |received: &Receiver<Change>, recordings: &mut Recordings, on: bool| {
            let mut noticed = false;
            while received.recv_timeout(Duration::from_secs(3)).is_ok() {
                std::thread::sleep(GATHER);
                while received.try_recv().is_ok() {}
                if unsafe { recordings.read() }.contains(&me) == on {
                    noticed = true;
                    break;
                }
            }
            noticed
        };
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let (changes, received) = channel();
            let mut recordings = Recordings::watch(changes).unwrap();
            assert!(!recordings.read().contains(&me));
            let device = recordings
                .enumerator
                .GetDefaultAudioEndpoint(eCapture, eConsole)
                .unwrap();
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None).unwrap();
            let format = client.GetMixFormat().unwrap();
            client
                .Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 10_000_000, 0, format, None)
                .unwrap();
            CoTaskMemFree(Some(format as *const _));
            client.Start().unwrap();
            assert!(wait_for(&received, &mut recordings, true), "start missed");
            client.Stop().unwrap();
            drop(client);
            assert!(wait_for(&received, &mut recordings, false), "end missed");
        }
    }

    #[test]
    #[ignore]
    fn the_camera_monitor_starts() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let (changes, received) = channel();
            let started = std::time::Instant::now();
            let monitor = CameraMonitor::start(changes).unwrap();
            println!("ready in {:?}", started.elapsed());
            match received.recv_timeout(Duration::from_secs(3)) {
                Ok(Change::Camera(processes)) => println!("first report: {processes:?}"),
                _ => println!("no report while nothing changes"),
            }
            drop(monitor);
        }
    }
}
