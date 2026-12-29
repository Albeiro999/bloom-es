//! Brightness, contrast and input of external monitors over DDC/CI.
//!
//! Windows hands out a handle per monitor. They are kept between changes and
//! dropped when the displays change or the PC wakes up (`invalidate`): a handle
//! is destroyed when the last one using it lets go, always before new ones are
//! asked for by whoever finds the list empty.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use windows::core::BOOL;
use windows::Win32::Foundation::{LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};

use crate::errors::{coded, from_hresult, NOT_FOUND};

#[repr(C)]
#[derive(Clone, Copy)]
struct PhysicalMonitor {
    handle: usize,
    description: [u16; 128],
}

#[link(name = "dxva2")]
extern "system" {
    fn GetNumberOfPhysicalMonitorsFromHMONITOR(monitor: HMONITOR, count: *mut u32) -> BOOL;
    fn GetPhysicalMonitorsFromHMONITOR(
        monitor: HMONITOR,
        count: u32,
        monitors: *mut PhysicalMonitor,
    ) -> BOOL;
    fn DestroyPhysicalMonitor(monitor: usize) -> BOOL;
    fn GetMonitorBrightness(
        monitor: usize,
        minimum: *mut u32,
        current: *mut u32,
        maximum: *mut u32,
    ) -> BOOL;
    fn SetMonitorBrightness(monitor: usize, brightness: u32) -> BOOL;
    fn GetVCPFeatureAndVCPFeatureReply(
        monitor: usize,
        code: u8,
        kind: *mut u32,
        current: *mut u32,
        maximum: *mut u32,
    ) -> BOOL;
    fn SetVCPFeature(monitor: usize, code: u8, value: u32) -> BOOL;
}

const VCP_BRIGHTNESS: u8 = 0x10;
const VCP_CONTRAST: u8 = 0x12;
const VCP_INPUT: u8 = 0x60;

/// A monitor drops a DDC/CI command that arrives too soon after the previous one.
const COMMAND_GAP: Duration = Duration::from_millis(50);
const ATTEMPTS: u32 = 3;

/// What to do after reading back the brightness that was just written.
#[derive(Debug, PartialEq)]
enum Step {
    Done,
    Rewrite,
    ReadAgain,
}

fn next_step(read_back: Option<u32>, target: u32) -> Step {
    match read_back {
        Some(current) if current == target => Step::Done,
        Some(_) => Step::Rewrite,
        None => Step::ReadAgain,
    }
}

/// A value in the monitor's own units, which rarely are 0 to 100.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Level {
    min: u32,
    current: u32,
    max: u32,
}

fn to_raw(percent: u32, min: u32, max: u32) -> u32 {
    min + (percent.min(100) * max.saturating_sub(min) + 50) / 100
}

fn to_percent(level: Level) -> u32 {
    let span = level.max.saturating_sub(level.min).max(1);
    ((level.current.saturating_sub(level.min) * 100 + span / 2) / span).min(100)
}

/// The last value asked for. Dragging a slider asks for many while the monitor
/// takes one: whoever gets to it writes the newest, and the rest find none.
struct Wanted(AtomicI64);

impl Wanted {
    const NONE: i64 = -1;

    fn new() -> Self {
        Self(AtomicI64::new(Self::NONE))
    }

    fn ask(&self, percent: u32) {
        self.0.store(percent.min(100).into(), Ordering::SeqCst);
    }

    fn take(&self) -> Option<u32> {
        u32::try_from(self.0.swap(Self::NONE, Ordering::SeqCst)).ok()
    }

    fn is_waiting(&self) -> bool {
        self.0.load(Ordering::SeqCst) != Self::NONE
    }
}

/// What the monitor has said about itself. Whoever holds it has the monitor to
/// itself: two commands at once would step on each other.
#[derive(Default)]
struct Bus {
    range: Option<(u32, u32)>,
    /// It never answered, so it isn't asked again and doesn't slow down changes.
    silent: bool,
    /// Its highest contrast, once asked; `Some(None)` when it can't be changed.
    contrast_max: Option<Option<u32>>,
    has_input: Option<bool>,
}

struct Panel {
    /// The display's id, as in `monitors::MonitorInfo`; a second monitor that
    /// repeats the same picture has `#1` after it.
    id: String,
    name: String,
    handle: usize,
    bus: Mutex<Bus>,
    brightness: Wanted,
    contrast: Wanted,
}

impl Drop for Panel {
    fn drop(&mut self) {
        let _ = unsafe { DestroyPhysicalMonitor(self.handle) };
    }
}

fn retry<T>(mut ask: impl FnMut() -> Option<T>) -> Option<T> {
    for _ in 0..ATTEMPTS {
        let answer = ask();
        std::thread::sleep(COMMAND_GAP);
        if answer.is_some() {
            return answer;
        }
    }
    None
}

impl Panel {
    fn bus(&self) -> MutexGuard<'_, Bus> {
        self.bus.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn read_vcp(&self, code: u8) -> Option<Level> {
        let (mut current, mut max) = (0, 0);
        let kind = std::ptr::null_mut();
        unsafe { GetVCPFeatureAndVCPFeatureReply(self.handle, code, kind, &mut current, &mut max) }
            .as_bool()
            .then_some(Level {
                min: 0,
                current,
                max,
            })
    }

    fn read_brightness(&self) -> Option<Level> {
        let (mut min, mut current, mut max) = (0, 0, 0);
        let answered =
            unsafe { GetMonitorBrightness(self.handle, &mut min, &mut current, &mut max) };
        (answered.as_bool() && max > min)
            .then_some(Level { min, current, max })
            .or_else(|| self.read_vcp(VCP_BRIGHTNESS))
            .filter(|level| level.max > level.min)
    }

    fn level(&self, bus: &mut Bus) -> Option<Level> {
        if bus.silent {
            return None;
        }
        let level = retry(|| self.read_brightness());
        match level {
            Some(level) => bus.range = Some((level.min, level.max)),
            None if bus.range.is_none() => bus.silent = true,
            // It used to answer: its handle may be an old one.
            None => invalidate(),
        }
        level
    }

    /// Writes the brightness and reads it back, because a DDC/CI write reports
    /// success even when the monitor dropped it. False if it never answers.
    fn write_brightness(&self, percent: u32) -> bool {
        self.brightness.ask(percent);
        let mut bus = self.bus();
        let Some(percent) = self.brightness.take() else {
            return !bus.silent;
        };
        if bus.range.is_none() {
            self.level(&mut bus);
        }
        let (min, max) = bus.range.unwrap_or((0, 100));
        let target = to_raw(percent, min, max);
        let write = || {
            let _ = unsafe { SetMonitorBrightness(self.handle, target) };
            std::thread::sleep(COMMAND_GAP);
        };
        write();
        if bus.silent {
            return false;
        }
        for _ in 0..ATTEMPTS {
            if self.brightness.is_waiting() {
                break;
            }
            let read_back = self.read_brightness().map(|level| level.current);
            std::thread::sleep(COMMAND_GAP);
            match next_step(read_back, target) {
                Step::Done => break,
                Step::Rewrite => write(),
                Step::ReadAgain => {}
            }
        }
        true
    }

    fn contrast_max(&self, bus: &mut Bus) -> Option<u32> {
        if bus.silent {
            return None;
        }
        *bus.contrast_max.get_or_insert_with(|| {
            retry(|| self.read_vcp(VCP_CONTRAST))
                .map(|level| level.max)
                .filter(|max| *max > 0)
        })
    }

    fn write_vcp(&self, code: u8, value: u32) -> Result<(), String> {
        let written = unsafe { SetVCPFeature(self.handle, code, value) }.ok();
        std::thread::sleep(COMMAND_GAP);
        written.map_err(|e| from_hresult(e.code(), format!("monitor: {e}")))
    }

    fn write_contrast(&self, percent: u32) -> Result<(), String> {
        self.contrast.ask(percent);
        let mut bus = self.bus();
        let Some(percent) = self.contrast.take() else {
            return Ok(());
        };
        let max = self
            .contrast_max(&mut bus)
            .ok_or_else(|| coded(NOT_FOUND, "the monitor's contrast"))?;
        self.write_vcp(VCP_CONTRAST, to_raw(percent, 0, max))
    }

    fn describe(&self) -> MonitorCapabilities {
        let mut bus = self.bus();
        let level = self.level(&mut bus);
        let supports_contrast = level.is_some() && self.contrast_max(&mut bus).is_some();
        let input = (level.is_some() && bus.has_input != Some(false))
            .then(|| retry(|| self.read_vcp(VCP_INPUT)))
            .flatten();
        if level.is_some() && bus.has_input.is_none() {
            bus.has_input = Some(input.is_some());
        }
        MonitorCapabilities {
            id: self.id.clone(),
            name: self.name.clone(),
            brightness: level.map_or(0, to_percent),
            min: level.map_or(0, |level| level.min),
            max: level.map_or(100, |level| level.max),
            supports_ddc: level.is_some(),
            supports_contrast,
            supports_input: bus.has_input == Some(true),
            // Some monitors fill the high byte with something else.
            input_source: input.map(|level| level.current & 0xFF),
        }
    }
}

static PANELS: Mutex<Vec<Arc<Panel>>> = Mutex::new(Vec::new());
static STALE: AtomicBool = AtomicBool::new(false);

/// The displays changed or the PC woke up: the handles are asked for again the
/// next time one is needed. Only leaves a note, so it can be called from a
/// window procedure.
pub fn invalidate() {
    STALE.store(true, Ordering::SeqCst);
}

pub(crate) fn display_monitors() -> Vec<HMONITOR> {
    unsafe extern "system" fn collect(
        hmonitor: HMONITOR,
        _: HDC,
        _: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        (*(lparam.0 as *mut Vec<HMONITOR>)).push(hmonitor);
        true.into()
    }

    let mut monitors: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(collect),
            LPARAM(&mut monitors as *mut Vec<HMONITOR> as isize),
        );
    }
    monitors
}

unsafe fn panels_of(hmonitor: HMONITOR) -> Vec<Arc<Panel>> {
    let mut count = 0u32;
    if !GetNumberOfPhysicalMonitorsFromHMONITOR(hmonitor, &mut count).as_bool() || count == 0 {
        return Vec::new();
    }
    let mut monitors = vec![std::mem::zeroed::<PhysicalMonitor>(); count as usize];
    if !GetPhysicalMonitorsFromHMONITOR(hmonitor, count, monitors.as_mut_ptr()).as_bool() {
        return Vec::new();
    }
    let display = crate::monitors::monitor_device_from_handle(hmonitor).unwrap_or_default();
    // A handle of 0 is valid: Windows numbers them from zero.
    let panel = |(index, monitor): (usize, &PhysicalMonitor)| {
        let description = &monitor.description;
        let length = description.iter().position(|&unit| unit == 0);
        Arc::new(Panel {
            id: match index {
                0 => display.clone(),
                _ => format!("{display}#{index}"),
            },
            name: String::from_utf16_lossy(&description[..length.unwrap_or(description.len())]),
            handle: monitor.handle,
            bus: Mutex::default(),
            brightness: Wanted::new(),
            contrast: Wanted::new(),
        })
    };
    monitors.iter().enumerate().map(panel).collect()
}

fn panels() -> Vec<Arc<Panel>> {
    let mut panels = PANELS.lock().unwrap_or_else(PoisonError::into_inner);
    if STALE.swap(false, Ordering::SeqCst) {
        panels.clear();
    }
    if panels.is_empty() {
        *panels = display_monitors()
            .into_iter()
            .flat_map(|hmonitor| unsafe { panels_of(hmonitor) })
            .collect();
    }
    panels.clone()
}

/// Runs `f` on every monitor at the same time: each one takes its time to answer.
fn on_every_panel<T: Send>(f: impl Fn(&Panel) -> T + Sync) -> Vec<T> {
    let panels = panels();
    std::thread::scope(|scope| {
        let f = &f;
        let jobs: Vec<_> = panels
            .iter()
            .map(|panel| scope.spawn(move || f(panel)))
            .collect();
        jobs.into_iter().filter_map(|job| job.join().ok()).collect()
    })
}

/// Brightness, in percent, of the first external monitor that answers.
pub fn first_brightness() -> Option<u32> {
    panels()
        .iter()
        .find_map(|panel| panel.level(&mut panel.bus()))
        .map(to_percent)
}

pub fn set_every_brightness(percent: u32) {
    on_every_panel(|panel| panel.write_brightness(percent));
}

#[derive(Serialize)]
pub struct MonitorCapabilities {
    /// The display's id, as `get_monitors` gives it.
    id: String,
    name: String,
    /// In percent; 0 without DDC/CI.
    brightness: u32,
    /// The monitor's own units.
    min: u32,
    max: u32,
    supports_ddc: bool,
    supports_contrast: bool,
    supports_input: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    input_source: Option<u32>,
}

#[derive(Serialize)]
pub struct BrightnessCapabilities {
    /// A laptop's own panel, which Windows controls.
    has_internal: bool,
    monitors: Vec<MonitorCapabilities>,
}

#[tauri::command]
pub async fn get_brightness_capabilities() -> Result<BrightnessCapabilities, String> {
    tauri::async_runtime::spawn_blocking(|| BrightnessCapabilities {
        has_internal: crate::services::internal_brightness().is_some(),
        monitors: on_every_panel(Panel::describe),
    })
    .await
    .map_err(|e| e.to_string())
}

async fn on_panel(
    id: String,
    f: impl FnOnce(&Panel) -> Result<(), String> + Send + 'static,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let panels = panels();
        let panel = panels.iter().find(|panel| panel.id == id);
        f(panel.ok_or_else(|| coded(NOT_FOUND, &id))?)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_monitor_brightness(monitor_id: String, percent: u32) -> Result<(), String> {
    on_panel(monitor_id, move |panel| {
        if panel.write_brightness(percent) {
            Ok(())
        } else {
            Err(coded(NOT_FOUND, "the monitor has no DDC/CI"))
        }
    })
    .await
}

#[tauri::command]
pub async fn set_monitor_contrast(monitor_id: String, percent: u32) -> Result<(), String> {
    on_panel(monitor_id, move |panel| panel.write_contrast(percent)).await
}

/// `vcp_input`: the number the monitor gives that input (0x11 is HDMI 1, 0x0F
/// DisplayPort 1).
#[tauri::command]
pub async fn set_monitor_input(monitor_id: String, vcp_input: u32) -> Result<(), String> {
    if !(1..=0xFF).contains(&vcp_input) {
        return Err("There is no such input".into());
    }
    on_panel(monitor_id, move |panel| {
        let _bus = panel.bus();
        panel.write_vcp(VCP_INPUT, vcp_input)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_dropped_ddc_write_is_sent_again() {
        assert_eq!(next_step(Some(40), 40), Step::Done);
        assert_eq!(next_step(Some(100), 40), Step::Rewrite);
        assert_eq!(next_step(None, 40), Step::ReadAgain);
    }

    #[test]
    fn percent_follows_the_monitors_own_range() {
        assert_eq!(to_raw(50, 0, 100), 50);
        // A monitor that goes to 255 at half is not at 50.
        assert_eq!(to_raw(50, 0, 255), 128);
        assert_eq!(to_raw(100, 0, 80), 80);
        assert_eq!((to_raw(0, 20, 120), to_raw(100, 20, 120)), (20, 120));
        assert_eq!(to_raw(500, 0, 50), 50);
        let percent = |min, current, max| to_percent(Level { min, current, max });
        assert_eq!(percent(0, 255, 255), 100);
        assert_eq!(percent(20, 70, 120), 50);
        // Out of its own range, or without one.
        assert_eq!(percent(20, 5, 120), 0);
        assert_eq!(percent(0, 0, 0), 0);
        for max in [100, 120, 255, 1000] {
            for value in 0..=100 {
                assert_eq!(percent(0, to_raw(value, 0, max), max), value);
            }
        }
    }

    #[test]
    #[ignore = "asks the real monitors, without changing them"]
    fn real_monitors_say_what_they_can_do() {
        let first = tauri::async_runtime::block_on(get_brightness_capabilities()).unwrap();
        println!("{}", serde_json::to_string_pretty(&first).unwrap());
        assert!(!first.monitors.is_empty());
        // The same with the handles asked for again.
        invalidate();
        let again = tauri::async_runtime::block_on(get_brightness_capabilities()).unwrap();
        let seen = |all: &BrightnessCapabilities| -> Vec<_> {
            let monitors = all.monitors.iter();
            monitors
                .map(|m| (m.id.clone(), m.supports_ddc, m.brightness))
                .collect()
        };
        assert_eq!(seen(&first), seen(&again));
    }

    #[test]
    #[ignore = "changes the brightness of the real monitors"]
    fn real_monitors_take_every_brightness_write() {
        let original = first_brightness().expect("no DDC/CI monitor");
        for value in [30, 70, 45, 90, 20, 60, 35, 80] {
            set_every_brightness(value);
            assert_eq!(first_brightness(), Some(value));
        }
        // The same after the handles are asked for again.
        invalidate();
        set_every_brightness(original);
        assert_eq!(first_brightness(), Some(original));
    }

    #[test]
    fn only_the_newest_value_is_written() {
        let wanted = Wanted::new();
        assert_eq!(wanted.take(), None);
        wanted.ask(10);
        wanted.ask(70);
        assert!(wanted.is_waiting());
        assert_eq!(wanted.take(), Some(70));
        assert!(!wanted.is_waiting());
        assert_eq!(wanted.take(), None);
    }
}
