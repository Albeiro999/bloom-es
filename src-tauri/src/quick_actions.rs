//! Small system switches for the notch and the Dock: microphone, keep awake, dark
//! mode, screenshot, lock, the sound output, power and programs that hang.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::OnceLock;
use tauri::AppHandle;
use windows::core::{interface, w, IUnknown, IUnknown_Vtbl, GUID, HRESULT, HSTRING, PCWSTR};
use windows::Win32::Devices::FunctionDiscovery::{
    PKEY_Device_EnumeratorName, PKEY_Device_FriendlyName,
};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, WPARAM};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eCapture, eCommunications, eConsole, eMultimedia, eRender, DigitalAudioDisplayDevice,
    EDataFlow, ERole, EndpointFormFactor, Handset, Headphones, Headset, IMMDevice,
    IMMDeviceEnumerator, LineLevel, MMDeviceEnumerator, PKEY_AudioEndpoint_FormFactor, Speakers,
    UnknownFormFactor, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToUInt32;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
    COINIT_MULTITHREADED, STGM_READ,
};
use windows::Win32::System::Power::{
    SetSuspendState, SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED,
    ES_SYSTEM_REQUIRED,
};
use windows::Win32::System::Registry::{
    RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_DWORD, RRF_RT_REG_DWORD,
};
use windows::Win32::System::Shutdown::LockWorkStation;
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::Shell::{IShellDispatch, IShellDispatch4, Shell};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GetClassNameW, GetForegroundWindow, GetShellWindow, GetWindowThreadProcessId,
    IsHungAppWindow, PostMessageW, SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_CLOSE,
    WM_SETTINGCHANGE,
};

#[derive(Clone, Serialize)]
pub struct QuickState {
    /// `None` without a microphone.
    pub mic_muted: Option<bool>,
    pub keep_awake: bool,
    pub dark_mode: bool,
    /// `None` when it can't be controlled.
    pub night_light: Option<bool>,
}

#[derive(Clone, Debug, Serialize)]
pub struct AudioOutput {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    pub kind: OutputKind,
}

/// What an output is, for its icon and for telling apart the ones nobody uses.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum OutputKind {
    Headphones,
    Speaker,
    /// A monitor or a TV.
    Hdmi,
    /// The call quality twin of Bluetooth headphones.
    Handsfree,
    Other,
}

/// `bus` is what enumerated the device; Bluetooth's calls have one of their own.
fn output_kind(form_factor: EndpointFormFactor, bus: &str) -> OutputKind {
    if form_factor == Handset || bus.eq_ignore_ascii_case("BTHHFENUM") {
        return OutputKind::Handsfree;
    }
    [
        (Headphones, OutputKind::Headphones),
        (Headset, OutputKind::Headphones),
        (Speakers, OutputKind::Speaker),
        (LineLevel, OutputKind::Speaker),
        (DigitalAudioDisplayDevice, OutputKind::Hdmi),
    ]
    .into_iter()
    .find(|(known, _)| *known == form_factor)
    .map_or(OutputKind::Other, |(_, kind)| kind)
}

#[derive(Clone, Debug, Serialize)]
pub struct AudioInput {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    /// From 0 to 1.
    pub volume: f32,
    pub muted: bool,
}

/// Runs `f` on a blocking thread with COM ready, and leaves the thread as it was.
pub(crate) async fn with_com<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let com_initialized = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).is_ok() };
        let result = f();
        if com_initialized {
            unsafe { CoUninitialize() };
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_quick_state() -> QuickState {
    QuickState {
        mic_muted: with_com(|| Ok(unsafe { mic_muted() })).await.ok().flatten(),
        keep_awake: KEEP_AWAKE.load(Ordering::Relaxed),
        dark_mode: windows_is_dark(),
        night_light: crate::night_light::read(),
    }
}

// Sound devices

unsafe fn device_enumerator() -> windows::core::Result<IMMDeviceEnumerator> {
    CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
}

unsafe fn device_id(device: &IMMDevice) -> windows::core::Result<String> {
    let id = device.GetId()?;
    let text = id.to_string();
    CoTaskMemFree(Some(id.0 as *const _));
    Ok(text?)
}

unsafe fn default_id(
    enumerator: &IMMDeviceEnumerator,
    flow: EDataFlow,
    role: ERole,
) -> Option<String> {
    device_id(&enumerator.GetDefaultAudioEndpoint(flow, role).ok()?).ok()
}

/// Volume of the default microphone, and of the one set for calls when that's
/// another. Empty without a microphone.
unsafe fn microphones() -> windows::core::Result<Vec<IAudioEndpointVolume>> {
    let enumerator = device_enumerator()?;
    let mut ids = Vec::new();
    let mut volumes = Vec::new();
    for role in [eConsole, eCommunications] {
        let Ok(device) = enumerator.GetDefaultAudioEndpoint(eCapture, role) else {
            continue;
        };
        let id = device_id(&device)?;
        if !ids.contains(&id) {
            volumes.push(device.Activate(CLSCTX_ALL, None)?);
            ids.push(id);
        }
    }
    Ok(volumes)
}

/// Muted means nobody can hear: with two microphones, both are.
pub(crate) unsafe fn mic_muted() -> Option<bool> {
    let microphones = microphones().ok()?;
    (!microphones.is_empty()).then(|| {
        microphones
            .iter()
            .all(|mic| mic.GetMute().is_ok_and(|muted| muted.as_bool()))
    })
}

#[tauri::command]
pub async fn set_mic_muted(muted: bool) -> Result<(), String> {
    with_com(move || unsafe {
        let microphones = microphones().map_err(|e| e.to_string())?;
        if microphones.is_empty() {
            return Err("There is no microphone".into());
        }
        for mic in microphones {
            mic.SetMute(muted, std::ptr::null())
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
}

unsafe fn kind_of(device: &IMMDevice) -> windows::core::Result<OutputKind> {
    let properties = device.OpenPropertyStore(STGM_READ)?;
    let form_factor = properties
        .GetValue(&PKEY_AudioEndpoint_FormFactor)
        .and_then(|value| PropVariantToUInt32(&value))
        .map_or(UnknownFormFactor, |value| EndpointFormFactor(value as i32));
    let bus = properties
        .GetValue(&PKEY_Device_EnumeratorName)
        .map(|value| value.to_string())
        .unwrap_or_default();
    Ok(output_kind(form_factor, &bus))
}

unsafe fn device_name(device: &IMMDevice) -> windows::core::Result<String> {
    let properties = device.OpenPropertyStore(STGM_READ)?;
    Ok(properties.GetValue(&PKEY_Device_FriendlyName)?.to_string())
}

/// The microphones and other inputs that can record now.
unsafe fn inputs() -> windows::core::Result<Vec<AudioInput>> {
    let enumerator = device_enumerator()?;
    let default = default_id(&enumerator, eCapture, eConsole);
    let devices = enumerator.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
    // As with the outputs, one unplugged halfway through is left out.
    let input = |index: u32| -> windows::core::Result<AudioInput> {
        let device = devices.Item(index)?;
        let id = device_id(&device)?;
        let volume: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        Ok(AudioInput {
            is_default: default.as_ref() == Some(&id),
            name: device_name(&device)?,
            id,
            volume: volume.GetMasterVolumeLevelScalar()?,
            muted: volume.GetMute()?.as_bool(),
        })
    };
    Ok((0..devices.GetCount()?)
        .filter_map(|index| input(index).ok())
        .collect())
}

#[tauri::command]
pub async fn list_audio_inputs() -> Result<Vec<AudioInput>, String> {
    with_com(|| unsafe { inputs() }.map_err(|e| e.to_string())).await
}

/// `volume` from 0 to 1, for the same microphones `set_mic_muted` mutes. A muted
/// one stays muted: only the user decides to be heard.
#[tauri::command]
pub async fn set_mic_volume(volume: f32) -> Result<(), String> {
    if !volume.is_finite() {
        return Err("The volume is not a number".into());
    }
    with_com(move || unsafe {
        let microphones = microphones().map_err(|e| e.to_string())?;
        if microphones.is_empty() {
            return Err("There is no microphone".into());
        }
        for mic in microphones {
            mic.SetMasterVolumeLevelScalar(volume.clamp(0.0, 1.0), std::ptr::null())
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    })
    .await
}

/// The outputs that can play now, named as in Windows' own list.
unsafe fn outputs() -> windows::core::Result<Vec<AudioOutput>> {
    let enumerator = device_enumerator()?;
    let default = default_id(&enumerator, eRender, eConsole);
    let devices = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
    // A device unplugged halfway through is left out, not an error.
    let output = |index: u32| -> windows::core::Result<AudioOutput> {
        let device = devices.Item(index)?;
        let id = device_id(&device)?;
        Ok(AudioOutput {
            is_default: default.as_ref() == Some(&id),
            name: device_name(&device)?,
            kind: kind_of(&device).unwrap_or(OutputKind::Other),
            id,
        })
    };
    Ok((0..devices.GetCount()?)
        .filter_map(|index| output(index).ok())
        .collect())
}

#[tauri::command]
pub async fn get_audio_outputs() -> Result<Vec<AudioOutput>, String> {
    with_com(|| unsafe { outputs() }.map_err(|e| e.to_string())).await
}

/// Windows has no public way to change the default device. This is the interface
/// its own Settings uses, the same since Windows 7. Only the last method is
/// called: the ones before it are there to give it its place in the table, so
/// their parameters are left out.
#[allow(dead_code, non_snake_case)]
mod policy_config {
    use super::*;

    pub const CLIENT: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

    #[interface("f8679f50-850a-41cf-9c72-430f290290c8")]
    pub unsafe trait IPolicyConfig: IUnknown {
        fn GetMixFormat(&self) -> HRESULT;
        fn GetDeviceFormat(&self) -> HRESULT;
        fn ResetDeviceFormat(&self) -> HRESULT;
        fn SetDeviceFormat(&self) -> HRESULT;
        fn GetProcessingPeriod(&self) -> HRESULT;
        fn SetProcessingPeriod(&self) -> HRESULT;
        fn GetShareMode(&self) -> HRESULT;
        fn SetShareMode(&self) -> HRESULT;
        fn GetPropertyValue(&self) -> HRESULT;
        fn SetPropertyValue(&self) -> HRESULT;
        pub fn SetDefaultEndpoint(&self, device_id: PCWSTR, role: ERole) -> HRESULT;
    }
}

/// `id` must be one Windows gave: the interface doesn't check it.
unsafe fn set_default_device(id: &str, role: ERole) -> Result<(), String> {
    let id = HSTRING::from(id);
    let config: policy_config::IPolicyConfig =
        CoCreateInstance(&policy_config::CLIENT, None, CLSCTX_ALL)
            .map_err(|e| format!("Windows can't change the sound device: {e}"))?;
    config
        .SetDefaultEndpoint(PCWSTR(id.as_ptr()), role)
        .ok()
        .map_err(|e| format!("Windows didn't change the sound device: {e}"))
}

#[tauri::command]
pub async fn set_audio_output(id: String) -> Result<(), String> {
    with_com(move || unsafe {
        let outputs = outputs().map_err(|e| e.to_string())?;
        if !outputs.iter().any(|output| output.id == id) {
            return Err("That sound output is no longer connected".into());
        }
        for role in [eConsole, eMultimedia, eCommunications] {
            set_default_device(&id, role)?;
        }
        Ok(())
    })
    .await
}

/// The microphone every program gets, calls included.
#[tauri::command]
pub async fn set_audio_input(id: String) -> Result<(), String> {
    with_com(move || unsafe {
        let inputs = inputs().map_err(|e| e.to_string())?;
        if !inputs.iter().any(|input| input.id == id) {
            return Err(crate::errors::coded(crate::errors::NOT_FOUND, "microphone"));
        }
        for role in [eConsole, eMultimedia, eCommunications] {
            set_default_device(&id, role)?;
        }
        Ok(())
    })
    .await
}

// Keep awake

/// What Windows accepted last. Bloom starts with it off.
static KEEP_AWAKE: AtomicBool = AtomicBool::new(false);

/// Windows ties the request to stay awake to the thread that makes it, so one
/// thread makes them all. It starts with the first request and sleeps between them.
fn awake_thread() -> &'static Sender<bool> {
    static THREAD: OnceLock<Sender<bool>> = OnceLock::new();
    THREAD.get_or_init(|| {
        let (sender, requests) = channel();
        std::thread::spawn(move || {
            for on in requests {
                let state = if on {
                    ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
                } else {
                    ES_CONTINUOUS
                };
                // Returns the previous state, or 0 if it was refused.
                if unsafe { SetThreadExecutionState(state) }.0 != 0 {
                    KEEP_AWAKE.store(on, Ordering::Relaxed);
                }
            }
        });
        sender
    })
}

#[tauri::command]
pub fn set_keep_awake(on: bool) -> Result<(), String> {
    awake_thread().send(on).map_err(|e| e.to_string())
}

// Dark mode

const PERSONALIZE: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");

fn windows_is_dark() -> bool {
    // Stays light, Windows' default, when the value isn't there.
    let mut light = 1u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    unsafe {
        let _ = RegGetValueW(
            HKEY_CURRENT_USER,
            PERSONALIZE,
            w!("AppsUseLightTheme"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut light as *mut u32 as *mut _),
            Some(&mut size),
        );
    }
    light == 0
}

#[tauri::command]
pub async fn set_windows_dark_mode(dark: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        let light = u32::from(!dark);
        for value in [w!("AppsUseLightTheme"), w!("SystemUsesLightTheme")] {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                PERSONALIZE,
                value,
                REG_DWORD.0,
                Some(&light as *const u32 as *const _),
                std::mem::size_of::<u32>() as u32,
            )
            .ok()
            .map_err(|e| e.to_string())?;
        }
        // Open windows repaint when they hear about it. Ones that don't answer
        // are skipped.
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(w!("ImmersiveColorSet").as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            None,
        );
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

// Screenshot and lock

/// Opens Windows' own screen snip, the one behind Win+Shift+S.
#[tauri::command]
pub async fn start_screenshot(app: AppHandle) -> Result<(), String> {
    crate::commands::open_app(app, "ms-screenclip:".into()).await
}

#[tauri::command]
pub async fn lock_windows() -> Result<(), String> {
    unsafe { LockWorkStation() }.map_err(|e| e.to_string())
}

/// Shows the desktop, or brings the windows back, like Win+D.
#[tauri::command]
pub async fn toggle_desktop() -> Result<(), String> {
    crate::com::SHELL
        .run(|| unsafe {
            CoCreateInstance::<_, IShellDispatch4>(&Shell, None, CLSCTX_ALL)
                .and_then(|shell| shell.ToggleDesktop())
                .map_err(|e| e.to_string())
        })
        .await?
}

// Somebody at the computer

fn is_lock_screen(path: &str) -> bool {
    let path = path.to_ascii_lowercase();
    path.ends_with("\\lockapp.exe") || path.ends_with("\\logonui.exe")
}

/// Whether somebody is at the computer: a key or the mouse moved in the last
/// minute, and it isn't locked.
#[tauri::command]
pub async fn user_is_here() -> bool {
    let mut last = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    unsafe {
        if !GetLastInputInfo(&mut last).as_bool()
            || GetTickCount().wrapping_sub(last.dwTime) > 60_000
        {
            return false;
        }
        // Locked, the window in front is the lock screen's, or there is none.
        let front = GetForegroundWindow();
        !front.is_invalid()
            && crate::commands::process_image_path(window_process(front))
                .is_none_or(|path| !is_lock_screen(&path))
    }
}

// Power

/// What shutdown.exe takes for each action. Nothing is forced: a program with
/// unsaved work can still stop it, as from the Start menu.
fn shutdown_args(action: &str) -> Option<&'static [&'static str]> {
    match action {
        "signOut" => Some(&["/l"]),
        "restart" => Some(&["/r", "/t", "0"]),
        "shutDown" => Some(&["/s", "/hybrid", "/t", "0"]),
        _ => None,
    }
}

#[tauri::command]
pub async fn power_action(action: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    with_com(move || {
        crate::diagnostics::record("power", &action);
        let done = if action == "sleep" {
            // Returns once the computer wakes up.
            unsafe { SetSuspendState(false, false, false) }
        } else {
            let args = shutdown_args(&action).ok_or("Unknown power action")?;
            let system = std::env::var_os("SystemRoot").ok_or("Windows' folder is unknown")?;
            let shutdown = std::path::Path::new(&system).join("System32\\shutdown.exe");
            std::process::Command::new(shutdown)
                .args(args)
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .is_ok_and(|status| status.success())
        };
        if done {
            return Ok(());
        }
        // Windows refuses, for one, while somebody else has a session open. The
        // search is gone by now: its own window is what tells the user.
        let shell: IShellDispatch =
            unsafe { CoCreateInstance(&Shell, None, CLSCTX_ALL) }.map_err(|e| e.to_string())?;
        unsafe { shell.ShutdownWindows() }.map_err(|e| e.to_string())
    })
    .await
}

// Programs that hang

unsafe fn window_process(window: HWND) -> u32 {
    let mut process = 0;
    GetWindowThreadProcessId(window, Some(&mut process));
    process
}

/// The window that belongs to the program itself. A Store app draws inside a frame
/// whose process all of them share, so the one that matters is the one within.
unsafe fn program_window(window: HWND) -> Option<HWND> {
    let mut class = [0u16; 64];
    let length = GetClassNameW(window, &mut class) as usize;
    if String::from_utf16_lossy(&class[..length]) == "ApplicationFrameWindow" {
        let within = w!("Windows.UI.Core.CoreWindow");
        FindWindowExW(Some(window), None, within, PCWSTR::null()).ok()
    } else {
        Some(window)
    }
}

/// The process of a window that, by Windows' word, stopped answering (about 5
/// seconds without taking its messages). The shell's own never counts: without it
/// there is no desktop.
unsafe fn hung_process(window: HWND) -> Option<u32> {
    let window = program_window(window)?;
    let process = window_process(window);
    (IsHungAppWindow(window).as_bool() && process != window_process(GetShellWindow()))
        .then_some(process)
}

/// The process to end to be rid of a window by force. `None` when that would take
/// more than its program along: the desktop, Bloom or every other Store app.
unsafe fn endable_process(window: HWND) -> Option<u32> {
    let process = window_process(program_window(window)?);
    (process != 0 && process != std::process::id() && process != window_process(GetShellWindow()))
        .then_some(process)
}

/// `window`: one of the process, to tell why Windows refuses.
unsafe fn end_process(process_id: u32, window: HWND) -> Result<(), String> {
    let failed = |error| crate::errors::on_window(error, window);
    let process = OpenProcess(PROCESS_TERMINATE, false, process_id).map_err(failed)?;
    let ended = TerminateProcess(process, 1).map_err(failed);
    let _ = CloseHandle(process);
    ended
}

/// Ends the programs of these windows without asking them; the user already
/// confirmed it. What they had not saved is lost. Windows whose process can't be
/// ended, or also has windows the user didn't name (a web app runs inside its
/// browser), are asked to close instead.
#[tauri::command]
pub async fn terminate_app_windows(hwnds: Vec<u64>) -> Result<(), String> {
    let shared: Vec<u32> = crate::services::listed_windows()
        .into_iter()
        .filter(|listed| !hwnds.contains(&(*listed as u64)))
        .filter_map(|listed| unsafe { endable_process(HWND(listed as *mut _)) })
        .collect();
    let mut processes = std::collections::BTreeMap::new();
    let mut result = Ok(());
    for hwnd in hwnds {
        let window = HWND(hwnd as *mut _);
        unsafe {
            if let Some(process) = endable_process(window).filter(|p| !shared.contains(p)) {
                processes.insert(process, hwnd);
            } else if window_process(window) != 0 {
                result = PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0))
                    .map_err(|e| crate::errors::on_window(e, window))
                    .and(result);
            }
        }
    }
    for (process, hwnd) in processes {
        result = unsafe { end_process(process, HWND(hwnd as *mut _)) }.and(result);
    }
    result
}

/// The first of these windows that stopped answering.
#[tauri::command]
pub async fn hung_window(hwnds: Vec<isize>) -> Option<isize> {
    hwnds
        .into_iter()
        .find(|hwnd| unsafe { hung_process(HWND(*hwnd as *mut _)) }.is_some())
}

/// Ends the program of a window that stopped answering. What it had not saved is lost.
#[tauri::command]
pub async fn end_hung_program(hwnd: isize) -> Result<(), String> {
    unsafe {
        let window = HWND(hwnd as *mut _);
        let hung = hung_process(window).ok_or("The program is answering again")?;
        end_process(hung, window)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn keeps_awake_only_while_asked() {
        for on in [true, false] {
            set_keep_awake(on).unwrap();
            for _ in 0..100 {
                if KEEP_AWAKE.load(Ordering::Relaxed) == on {
                    break;
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            assert_eq!(KEEP_AWAKE.load(Ordering::Relaxed), on);
        }
    }

    #[test]
    fn power_actions_never_force_programs_to_close() {
        for action in ["signOut", "restart", "shutDown"] {
            assert!(!shutdown_args(action).unwrap().contains(&"/f"));
        }
        assert_eq!(shutdown_args("format"), None);
    }

    #[test]
    fn tells_what_an_output_is() {
        assert_eq!(output_kind(Headphones, "BTHENUM"), OutputKind::Headphones);
        // The same headphones, for calls.
        assert_eq!(output_kind(Headset, "BTHHFENUM"), OutputKind::Handsfree);
        assert_eq!(output_kind(Headset, "USB"), OutputKind::Headphones);
        assert_eq!(output_kind(Speakers, "HDAUDIO"), OutputKind::Speaker);
        assert_eq!(
            output_kind(DigitalAudioDisplayDevice, "HDAUDIO"),
            OutputKind::Hdmi
        );
        assert_eq!(output_kind(UnknownFormFactor, "ROOT"), OutputKind::Other);
        let kind = serde_json::to_string(&OutputKind::Handsfree).unwrap();
        assert_eq!(kind, "\"handsfree\"");
    }

    #[test]
    fn knows_the_lock_screen() {
        let folder = "C:\\Windows\\SystemApps\\Microsoft.LockApp_cw5n1h2txyewy";
        assert!(is_lock_screen(&format!("{folder}\\LockApp.exe")));
        assert!(is_lock_screen("C:\\Windows\\System32\\LogonUI.exe"));
        assert!(!is_lock_screen("C:\\Windows\\explorer.exe"));
    }

    #[test]
    fn a_window_that_answers_or_is_gone_is_not_hung() {
        unsafe {
            assert_eq!(hung_process(GetShellWindow()), None);
            assert_eq!(hung_process(HWND(0x7fff_fff0 as *mut _)), None);
            // Nor can either be ended by force.
            assert_eq!(endable_process(GetShellWindow()), None);
            assert_eq!(endable_process(HWND(0x7fff_fff0 as *mut _)), None);
        }
    }

    // The ones below use this computer's real devices and change nothing:
    // `cargo test --locked -- --ignored quick_actions --nocapture`.

    #[test]
    #[ignore]
    fn sets_each_default_output_to_itself() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let enumerator = device_enumerator().unwrap();
            println!("{:#?}", outputs().unwrap());
            for role in [eConsole, eMultimedia, eCommunications] {
                let Some(id) = default_id(&enumerator, eRender, role) else {
                    continue;
                };
                set_default_device(&id, role).unwrap();
                assert_eq!(default_id(&enumerator, eRender, role), Some(id));
            }
        }
    }

    #[test]
    #[ignore]
    fn reads_the_current_state() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            println!("mic muted: {:?}", mic_muted());
        }
        println!("dark: {}", windows_is_dark());
    }
}
