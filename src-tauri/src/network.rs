//! How this PC is connected, and whether the internet answers. Windows says when
//! it changes: nothing is asked in between.
use crate::monitors::{emit_to_role, WindowRole};
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::AppHandle;
use windows::Networking::Connectivity::{
    ConnectionProfile, NetworkConnectivityLevel, NetworkInformation,
    NetworkStatusChangedEventHandler,
};

/// A change comes as several notices in a row.
const SETTLE: Duration = Duration::from_millis(500);
/// Going from one network to another leaves the PC without internet a moment.
const OFFLINE_FOR: Duration = Duration::from_secs(4);

const IF_TYPE_WIFI: u32 = 71;
const IF_TYPE_CELLULAR: [u32; 2] = [243, 244];

#[derive(Clone, Serialize, PartialEq, Debug)]
pub struct NetworkStatus {
    kind: &'static str,
    internet: bool,
    name: String,
}

static LAST: Mutex<Option<NetworkStatus>> = Mutex::new(None);
/// Goes up with each notice: only the last one of a burst is acted on.
static NOTICES: AtomicU32 = AtomicU32::new(0);

/// Whatever isn't wireless goes by cable, a VPN's own adapter included.
fn kind_of(interface_type: u32) -> &'static str {
    match interface_type {
        IF_TYPE_WIFI => "wifi",
        kind if IF_TYPE_CELLULAR.contains(&kind) => "cellular",
        _ => "ethernet",
    }
}

fn level(profile: &ConnectionProfile) -> NetworkConnectivityLevel {
    profile
        .GetNetworkConnectivityLevel()
        .unwrap_or(NetworkConnectivityLevel::None)
}

/// The connection that reaches the internet or, without one, whichever is up.
fn current_profile() -> Option<ConnectionProfile> {
    if let Ok(profile) = NetworkInformation::GetInternetConnectionProfile() {
        return Some(profile);
    }
    let profiles = NetworkInformation::GetConnectionProfiles().ok()?;
    profiles
        .into_iter()
        .find(|profile| level(profile) != NetworkConnectivityLevel::None)
}

fn read() -> NetworkStatus {
    let Some(profile) = current_profile() else {
        return NetworkStatus {
            kind: "none",
            internet: false,
            name: String::new(),
        };
    };
    let interface_type = profile
        .NetworkAdapter()
        .and_then(|adapter| adapter.IanaInterfaceType())
        .unwrap_or(0);
    NetworkStatus {
        kind: kind_of(interface_type),
        // A network that first asks to sign in (a hotel's) has none yet.
        internet: level(&profile) == NetworkConnectivityLevel::InternetAccess,
        name: profile
            .ProfileName()
            .map(|name| name.to_string())
            .unwrap_or_default(),
    }
}

async fn read_apart() -> Option<NetworkStatus> {
    tauri::async_runtime::spawn_blocking(read).await.ok()
}

#[tauri::command]
pub async fn get_network_status() -> NetworkStatus {
    read_apart().await.unwrap_or(NetworkStatus {
        kind: "none",
        internet: false,
        name: String::new(),
    })
}

async fn tell_change(app: AppHandle, notice: u32) {
    let superseded = || NOTICES.load(Ordering::Relaxed) != notice;
    tokio::time::sleep(SETTLE).await;
    if superseded() {
        return;
    }
    let Some(mut status) = read_apart().await else {
        return;
    };
    if !status.internet {
        tokio::time::sleep(OFFLINE_FOR).await;
        if superseded() {
            return;
        }
        let Some(later) = read_apart().await else {
            return;
        };
        status = later;
    }
    let changed = LAST
        .lock()
        .is_ok_and(|mut last| last.replace(status.clone()).as_ref() != Some(&status));
    if changed {
        emit_to_role(&app, WindowRole::Notch, "network-status-changed", status);
    }
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        crate::com::keep_mta();
        let changed = NetworkStatusChangedEventHandler::new(move |_| {
            let notice = NOTICES.fetch_add(1, Ordering::Relaxed) + 1;
            tauri::async_runtime::spawn(tell_change(app.clone(), notice));
            Ok(())
        });
        if let Err(error) = NetworkInformation::NetworkStatusChanged(&changed) {
            crate::diagnostics::record("network_status", &error.to_string());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adapters_are_told_apart() {
        assert_eq!(kind_of(71), "wifi");
        assert_eq!(kind_of(6), "ethernet");
        assert_eq!(kind_of(243), "cellular");
        assert_eq!(kind_of(244), "cellular");
        // A VPN's.
        assert_eq!(kind_of(131), "ethernet");
    }

    #[test]
    fn the_status_is_read_from_windows() {
        let status = std::thread::spawn(|| {
            let _com = crate::com::ComGuard::mta();
            read()
        })
        .join()
        .unwrap();
        assert!(["ethernet", "wifi", "cellular", "none"].contains(&status.kind));
        assert!(status.kind != "none" || !status.internet);
    }

    #[test]
    fn it_reaches_the_page_as_agreed() {
        let status = NetworkStatus {
            kind: "wifi",
            internet: true,
            name: "Casa".into(),
        };
        assert_eq!(
            serde_json::to_value(status).unwrap(),
            serde_json::json!({ "kind": "wifi", "internet": true, "name": "Casa" })
        );
    }
}
