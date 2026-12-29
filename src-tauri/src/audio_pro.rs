//! Sound per program: who is playing right now, mute one, and send one to
//! another output.

use serde::Serialize;
use std::collections::BTreeMap;
use std::ffi::c_void;
use windows::core::{interface, IUnknown, IUnknown_Vtbl, Interface, GUID, HRESULT, HSTRING};
use windows::Win32::Foundation::S_OK;
use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
use windows::Win32::Media::Audio::{
    eConsole, eMultimedia, eRender, EDataFlow, ERole, ISimpleAudioVolume,
};
use windows::Win32::System::WinRT::RoGetActivationFactory;

use crate::errors::{coded, from_hresult, NOT_FOUND};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AudioMeter {
    pub pid: u32,
    /// Path of its program; empty when Windows doesn't tell.
    pub exe: String,
    /// The loudest sample of the moment, from 0 to 1.
    pub peak: f32,
    pub muted: bool,
}

/// A program may have several sessions: it is as loud as the loudest, and muted
/// only when all of them are.
fn merge(meters: &mut BTreeMap<u32, (f32, bool)>, pid: u32, peak: f32, muted: bool) {
    meters
        .entry(pid)
        .and_modify(|meter| *meter = (meter.0.max(peak), meter.1 && muted))
        .or_insert((peak, muted));
}

#[tauri::command]
pub async fn get_audio_meters() -> Result<Vec<AudioMeter>, String> {
    tauri::async_runtime::spawn_blocking(|| unsafe {
        let mut meters = BTreeMap::new();
        crate::commands::for_each_audio_session(|control| {
            // Only S_OK marks the system-sounds session.
            if control.IsSystemSoundsSession() == S_OK {
                return;
            }
            let pid = control.GetProcessId().unwrap_or(0);
            if pid == 0 || pid == std::process::id() {
                return;
            }
            let meter = control.cast::<IAudioMeterInformation>();
            let volume = control.cast::<ISimpleAudioVolume>();
            if let (Ok(meter), Ok(volume)) = (meter, volume) {
                let peak = meter.GetPeakValue().unwrap_or(0.0);
                let muted = volume.GetMute().is_ok_and(|muted| muted.as_bool());
                merge(&mut meters, pid, peak, muted);
            }
        })?;
        Ok(meters
            .into_iter()
            .map(|(pid, (peak, muted))| AudioMeter {
                pid,
                exe: crate::commands::process_image_path(pid).unwrap_or_default(),
                peak,
                muted,
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_app_muted(pid: u32, muted: bool) -> Result<(), String> {
    crate::commands::set_app_mute(pid, muted).await
}

/// Windows has no public way to send one program to another output. This is what
/// its own Settings uses, and its identity changes with some versions: with an
/// unknown one nothing is called. Only the last two methods are; the ones before
/// are there to give them their place in the table, without their parameters.
#[allow(dead_code, non_snake_case)]
mod policy_config {
    use super::*;

    pub const CLASS: &str = "Windows.Media.Internal.AudioPolicyConfig";
    /// Windows 10 21H2 and later, Windows 11; and the ones before.
    pub const VERSIONS: [GUID; 2] = [
        GUID::from_u128(0xab3d4648_e242_459f_b02f_541c70306324),
        GUID::from_u128(0x2a59116d_6c4f_45e0_a74f_707e3fef9258),
    ];

    #[interface("ab3d4648-e242-459f-b02f-541c70306324")]
    pub unsafe trait IAudioPolicyConfigFactory: IUnknown {
        fn GetIids(&self) -> HRESULT;
        fn GetRuntimeClassName(&self) -> HRESULT;
        fn GetTrustLevel(&self) -> HRESULT;
        fn add_CtxVolumeChange(&self) -> HRESULT;
        fn remove_CtxVolumeChanged(&self) -> HRESULT;
        fn add_RingerVibrateStateChanged(&self) -> HRESULT;
        fn remove_RingerVibrateStateChange(&self) -> HRESULT;
        fn SetVolumeGroupGainForId(&self) -> HRESULT;
        fn GetVolumeGroupGainForId(&self) -> HRESULT;
        fn GetActiveVolumeGroupForEndpointId(&self) -> HRESULT;
        fn GetVolumeGroupsForEndpoint(&self) -> HRESULT;
        fn GetCurrentVolumeContext(&self) -> HRESULT;
        fn SetVolumeGroupMuteForId(&self) -> HRESULT;
        fn GetVolumeGroupMuteForId(&self) -> HRESULT;
        fn SetRingerVibrateState(&self) -> HRESULT;
        fn GetRingerVibrateState(&self) -> HRESULT;
        fn SetPreferredChatApplication(&self) -> HRESULT;
        fn ResetPreferredChatApplication(&self) -> HRESULT;
        fn GetPreferredChatApplication(&self) -> HRESULT;
        fn GetCurrentChatApplications(&self) -> HRESULT;
        fn add_ChatContextChanged(&self) -> HRESULT;
        fn remove_ChatContextChanged(&self) -> HRESULT;
        /// `device` is an HSTRING; a null one goes back to the default output.
        pub fn SetPersistedDefaultAudioEndpoint(
            &self,
            process: u32,
            flow: EDataFlow,
            role: ERole,
            device: *mut c_void,
        ) -> HRESULT;
        pub fn GetPersistedDefaultAudioEndpoint(
            &self,
            process: u32,
            flow: EDataFlow,
            role: ERole,
            device: *mut *mut c_void,
        ) -> HRESULT;
    }
}

/// `None` when this version of Windows has another interface.
unsafe fn policy() -> Option<policy_config::IAudioPolicyConfigFactory> {
    let factory: IUnknown = RoGetActivationFactory(&HSTRING::from(policy_config::CLASS)).ok()?;
    policy_config::VERSIONS.iter().find_map(|version| {
        let mut found = std::ptr::null_mut();
        (factory.query(version, &mut found).is_ok() && !found.is_null())
            .then(|| policy_config::IAudioPolicyConfigFactory::from_raw(found))
    })
}

/// The name the interface gives an output, from the one everybody else uses.
fn routed_id(device_id: &str) -> HSTRING {
    if device_id.is_empty() {
        return HSTRING::new();
    }
    format!(r"\\?\SWD#MMDEVAPI#{device_id}#{{e6327cad-dcec-4949-ae8a-991e976a79d2}}").into()
}

unsafe fn output_of(
    policy: &policy_config::IAudioPolicyConfigFactory,
    pid: u32,
) -> windows::core::Result<HSTRING> {
    let mut device = HSTRING::new();
    policy
        .GetPersistedDefaultAudioEndpoint(pid, eRender, eMultimedia, (&raw mut device).cast())
        .ok()?;
    Ok(device)
}

/// Sends the sound of a program to `device_id`, or back to the default output
/// when it is empty. `false` when this Windows doesn't let Bloom do it: its own
/// page of Settings is the way then.
#[tauri::command]
pub async fn set_app_audio_output(pid: u32, device_id: String) -> Result<bool, String> {
    let outputs = crate::quick_actions::get_audio_outputs().await?;
    if pid == 0 || !(device_id.is_empty() || outputs.iter().any(|output| output.id == device_id)) {
        return Err(coded(NOT_FOUND, "program or output"));
    }
    crate::quick_actions::with_com(move || unsafe {
        let Some(policy) = policy() else {
            return Ok(false);
        };
        let device = routed_id(&device_id);
        for role in [eMultimedia, eConsole] {
            // An HSTRING is a pointer, which the call only borrows.
            let raw: *mut c_void = std::mem::transmute_copy(&device);
            policy
                .SetPersistedDefaultAudioEndpoint(pid, eRender, role, raw)
                .ok()
                .map_err(|e| from_hresult(e.code(), format!("sound output: {e}")))?;
        }
        // Taken for done only when Windows says the same back.
        Ok(output_of(&policy, pid).is_ok_and(|now| {
            now.to_string_lossy()
                .eq_ignore_ascii_case(&device.to_string_lossy())
        }))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_with_several_sessions_is_one_meter() {
        let mut meters = BTreeMap::new();
        merge(&mut meters, 7, 0.2, true);
        merge(&mut meters, 7, 0.6, false);
        merge(&mut meters, 7, 0.1, true);
        merge(&mut meters, 9, 0.0, true);
        assert_eq!(meters[&7], (0.6, false));
        assert_eq!(meters[&9], (0.0, true));
    }

    #[test]
    fn outputs_are_named_as_the_policy_wants() {
        assert_eq!(
            routed_id("{0.0.0.00000000}.{abc}").to_string_lossy(),
            r"\\?\SWD#MMDEVAPI#{0.0.0.00000000}.{abc}#{e6327cad-dcec-4949-ae8a-991e976a79d2}"
        );
        assert!(routed_id("").is_empty());
    }

    /// Needs a PC with sound. This process opens a silent session of its own, is
    /// sent to an output and comes back; no other program is touched.
    #[test]
    #[ignore = "sends this process to a real output and back"]
    fn this_process_is_sent_to_an_output_and_back() {
        use windows::Win32::Media::Audio::{
            IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator, AUDCLNT_SHAREMODE_SHARED,
        };
        use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
        let _com = crate::com::ComGuard::mta();
        let pid = std::process::id();
        let outputs =
            tauri::async_runtime::block_on(crate::quick_actions::get_audio_outputs()).unwrap();
        let send =
            |id: &str| tauri::async_runtime::block_on(set_app_audio_output(pid, id.to_string()));
        unsafe {
            let devices: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).unwrap();
            let device = devices.GetDefaultAudioEndpoint(eRender, eConsole).unwrap();
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None).unwrap();
            let format = client.GetMixFormat().unwrap();
            client
                .Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 10_000_000, 0, format, None)
                .unwrap();
            let policy = policy().expect("a known version");
            println!("before: {:?}", output_of(&policy, pid));
            for output in &outputs {
                let sent = send(&output.id);
                println!("{}: {sent:?} {:?}", output.name, output_of(&policy, pid));
            }
            let back = send("");
            println!("back: {back:?} {:?}", output_of(&policy, pid));
            assert_eq!(send(&outputs[0].id), Ok(true));
            assert_eq!(send(""), Ok(true));
        }
    }
}
