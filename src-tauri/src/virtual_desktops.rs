//! Windows' virtual desktops without private interfaces: the list is read from
//! the registry, and switching presses Win+Ctrl+arrow as the user would.

use std::sync::atomic::Ordering;
use std::sync::{Mutex, Once};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::AppHandle;
use windows::core::{w, GUID, HSTRING};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
use windows::Win32::System::Registry::{
    RegCloseKey, RegGetValueW, RegNotifyChangeKeyValue, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
    KEY_NOTIFY, REG_NOTIFY_CHANGE_LAST_SET, REG_NOTIFY_CHANGE_NAME, REG_ROUTINE_FLAGS,
    RRF_RT_REG_BINARY, RRF_RT_REG_SZ,
};
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_CONTROL, VK_LEFT, VK_LWIN, VK_RIGHT,
};
use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};
use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

use crate::errors::{coded, NOT_FOUND, UIPI_ELEVATED};
use crate::monitors::{emit_to_role, WindowRole};

const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops";
const MAX_DESKTOPS: usize = 64;
const STEP_WAIT: Duration = Duration::from_millis(500);
const STEP_POLL: Duration = Duration::from_millis(15);

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct VirtualDesktopInfo {
    /// The GUID in braces; empty when Windows has not listed its only desktop.
    pub(crate) id: String,
    pub(crate) index: usize,
    /// Empty without a name of its own: the interface writes "Desktop N" in the
    /// user's language.
    pub(crate) name: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct VirtualDesktopsState {
    pub(crate) desktops: Vec<VirtualDesktopInfo>,
    pub(crate) active_index: usize,
}

/// One switch at a time: their key presses would mix.
static SWITCHING: Mutex<()> = Mutex::new(());

fn value(key: &str, name: &str, kind: REG_ROUTINE_FLAGS) -> Option<Vec<u8>> {
    let mut buffer = vec![0u8; 4096];
    let mut size = buffer.len() as u32;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            &HSTRING::from(key),
            &HSTRING::from(name),
            kind,
            None,
            Some(buffer.as_mut_ptr().cast()),
            Some(&mut size),
        )
    }
    .ok()
    .ok()?;
    buffer.truncate(size as usize);
    Some(buffer)
}

fn guid(bytes: &[u8; 16]) -> GUID {
    let [a, b, c, d, e, f, g, h, rest @ ..] = *bytes;
    GUID {
        data1: u32::from_le_bytes([a, b, c, d]),
        data2: u16::from_le_bytes([e, f]),
        data3: u16::from_le_bytes([g, h]),
        data4: rest,
    }
}

fn braced(id: GUID) -> String {
    let [a, b, c, d, e, f, g, h] = id.data4;
    format!(
        "{{{:08X}-{:04X}-{:04X}-{a:02X}{b:02X}-{c:02X}{d:02X}{e:02X}{f:02X}{g:02X}{h:02X}}}",
        id.data1, id.data2, id.data3
    )
}

/// The ids of `VirtualDesktopIDs`, 16 bytes each. A cut-off tail is ignored.
fn parse_ids(bytes: &[u8]) -> Vec<String> {
    bytes
        .chunks_exact(16)
        .take(MAX_DESKTOPS)
        .filter_map(|chunk| Some(braced(guid(chunk.try_into().ok()?))))
        .collect()
}

fn position(ids: &[String], current: &[u8]) -> Option<usize> {
    let current = braced(guid(current.try_into().ok()?));
    ids.iter().position(|id| *id == current)
}

fn current_from_registry() -> Option<Vec<u8>> {
    value(KEY, "CurrentVirtualDesktop", RRF_RT_REG_BINARY).or_else(|| {
        // Windows 10 keeps it by session.
        let mut session = 0;
        unsafe { ProcessIdToSessionId(std::process::id(), &mut session) }.ok()?;
        let key = format!(
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\SessionInfo\{session}\VirtualDesktops"
        );
        value(&key, "CurrentVirtualDesktop", RRF_RT_REG_BINARY)
    })
}

/// The desktop of the window in front, as the documented interface tells it.
fn foreground_desktop(ids: &[String]) -> Option<usize> {
    let _com = crate::com::ComGuard::mta();
    let id = unsafe {
        let manager: IVirtualDesktopManager =
            CoCreateInstance(&VirtualDesktopManager, None, CLSCTX_ALL).ok()?;
        manager.GetWindowDesktopId(GetForegroundWindow()).ok()?
    };
    let id = braced(id);
    ids.iter().position(|known| *known == id)
}

fn name_of(id: &str) -> String {
    let bytes = value(&format!(r"{KEY}\Desktops\{id}"), "Name", RRF_RT_REG_SZ).unwrap_or_default();
    let text: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
        .take_while(|&unit| unit != 0)
        .collect();
    String::from_utf16_lossy(&text)
}

fn read_state() -> VirtualDesktopsState {
    let mut ids =
        parse_ids(&value(KEY, "VirtualDesktopIDs", RRF_RT_REG_BINARY).unwrap_or_default());
    let active_index = current_from_registry()
        .and_then(|current| position(&ids, &current))
        .or_else(|| foreground_desktop(&ids))
        .unwrap_or(0);
    if ids.is_empty() {
        ids.push(String::new());
    }
    let desktops = ids
        .into_iter()
        .enumerate()
        .map(|(index, id)| VirtualDesktopInfo {
            name: if id.is_empty() {
                String::new()
            } else {
                name_of(&id)
            },
            id,
            index,
        })
        .collect();
    VirtualDesktopsState {
        desktops,
        active_index,
    }
}

/// Tells the notch and the dock each change, until Bloom closes.
fn watch(app: AppHandle, mut sent: VirtualDesktopsState) {
    let mut key = HKEY::default();
    let opened = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            w!(r"Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops"),
            None,
            KEY_NOTIFY,
            &mut key,
        )
    };
    if opened.is_err() {
        return;
    }
    while !crate::state::SHUTTING_DOWN.load(Ordering::SeqCst) {
        // Against what was last sent, so a change made while reading is not lost.
        let state = read_state();
        if state != sent {
            for role in [WindowRole::Notch, WindowRole::Dock] {
                emit_to_role(&app, role, "virtual-desktops-changed", state.clone());
            }
            sent = state;
        }
        let filter = REG_NOTIFY_CHANGE_NAME | REG_NOTIFY_CHANGE_LAST_SET;
        if unsafe { RegNotifyChangeKeyValue(key, true, filter, None, false) }.is_err() {
            break;
        }
    }
    let _ = unsafe { RegCloseKey(key) };
}

/// The arrow and how many times to press it.
fn steps(active: usize, target: usize) -> (VIRTUAL_KEY, usize) {
    let arrow = if target > active { VK_RIGHT } else { VK_LEFT };
    (arrow, active.abs_diff(target))
}

fn key_input(key: VIRTUAL_KEY, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: key,
                dwFlags: flags,
                ..Default::default()
            },
        },
    }
}

fn press(arrow: VIRTUAL_KEY) {
    let down = KEYBD_EVENT_FLAGS(0);
    let inputs = [
        key_input(VK_LWIN, down),
        key_input(VK_CONTROL, down),
        key_input(arrow, KEYEVENTF_EXTENDEDKEY),
        key_input(arrow, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP),
        key_input(VK_CONTROL, KEYEVENTF_KEYUP),
        key_input(VK_LWIN, KEYEVENTF_KEYUP),
    ];
    unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
}

fn switch(index: usize) -> Result<(), String> {
    let _one = SWITCHING.lock().unwrap_or_else(|e| e.into_inner());
    let state = read_state();
    if index >= state.desktops.len() {
        return Err(coded(NOT_FOUND, format!("desktop {index}")));
    }
    let (arrow, count) = steps(state.active_index, index);
    for _ in 0..count {
        let before = read_state().active_index;
        press(arrow);
        let deadline = Instant::now() + STEP_WAIT;
        while read_state().active_index == before {
            if Instant::now() >= deadline {
                // Windows drops the keys while an administrator's window is in front.
                let elevated = crate::errors::is_elevated_window(unsafe { GetForegroundWindow() });
                let detail = "the desktop did not change";
                return Err(if elevated {
                    coded(UIPI_ELEVATED, detail)
                } else {
                    detail.to_string()
                });
            }
            std::thread::sleep(STEP_POLL);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn get_virtual_desktops(app: AppHandle) -> Result<VirtualDesktopsState, String> {
    // Started by the first call: who never asks pays nothing.
    static WATCHING: Once = Once::new();
    tauri::async_runtime::spawn_blocking(move || {
        let state = read_state();
        WATCHING.call_once(|| {
            let first = state.clone();
            std::thread::spawn(move || watch(app, first));
        });
        state
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn switch_virtual_desktop(index: usize) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || switch(index))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bytes(first: u8) -> [u8; 16] {
        let mut bytes = [0xAB; 16];
        bytes[0] = first;
        bytes
    }

    #[test]
    fn ids_are_read_in_order() {
        let mut list = [bytes(1), bytes(2)].concat();
        list.extend([0; 7]);
        let ids = parse_ids(&list);
        assert_eq!(
            ids,
            [
                "{ABABAB01-ABAB-ABAB-ABAB-ABABABABABAB}",
                "{ABABAB02-ABAB-ABAB-ABAB-ABABABABABAB}"
            ]
        );
        assert_eq!(position(&ids, &bytes(2)), Some(1));
        assert_eq!(position(&ids, &bytes(3)), None);
        assert_eq!(position(&ids, &[1; 8]), None);
        assert!(parse_ids(&[1; 15]).is_empty());
        assert_eq!(parse_ids(&[1; 16 * 70]).len(), MAX_DESKTOPS);
    }

    #[test]
    fn steps_go_towards_the_target() {
        assert_eq!(steps(0, 3), (VK_RIGHT, 3));
        assert_eq!(steps(3, 1), (VK_LEFT, 2));
        assert_eq!(steps(2, 2).1, 0);
    }
}
