//! Live system usage for the notch's System panel.
//!
//! Everything here samples on demand: the frontend polls only while the panel
//! is open. CPU and GPU come from PDH counters; memory, disk and network come
//! from the Win32 calls the status widgets already use. No hardware-monitor
//! driver or new dependency is involved.

use serde::Serialize;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Clone, Serialize, Default, Debug)]
pub struct SystemSnapshot {
    pub cpu_percent: u32,
    pub cpu_cores: u32,
    pub memory_used_bytes: u64,
    pub memory_total_bytes: u64,
    pub disk_free_bytes: u64,
    pub disk_total_bytes: u64,
    pub net_down_bps: u64,
    pub net_up_bps: u64,
    /// The busiest GPU engine, the way Task Manager reports overall GPU use.
    /// `None` when Windows exposes no GPU performance counters on this machine.
    pub gpu_percent: Option<u32>,
}

/// How Windows writes things in the user's region, for a Bloom that hasn't been
/// told otherwise.
#[derive(Clone, Serialize, Debug, PartialEq)]
pub struct SystemLocaleDefaults {
    locale_tag: String,
    use_24h: bool,
    /// 0 is Sunday, 1 Monday and 6 Saturday, as in JavaScript.
    first_day_of_week: u8,
    temp_unit: &'static str,
    wind_unit: &'static str,
}

/// Whether a time format ("H:mm", "h:mm tt") counts to 24. What is between
/// quotes is text: "HH'h'mm".
fn is_24h(format: &str) -> bool {
    format.split('\'').step_by(2).any(|part| part.contains('H'))
}

/// Windows counts the days from Monday.
fn day_from_sunday(windows_day: u32) -> u8 {
    ((windows_day + 1) % 7) as u8
}

/// The unit of the wind by region, as the Unicode CLDR has it.
fn wind_unit(region: &str, us_measures: bool) -> &'static str {
    match region {
        "GB" | "US" => "mph",
        "FI" | "KR" | "NO" | "PL" | "RU" | "SE" => "ms",
        _ if us_measures => "mph",
        _ => "kmh",
    }
}

#[tauri::command]
pub fn get_system_locale_defaults() -> SystemLocaleDefaults {
    use windows::core::PCWSTR;
    use windows::Win32::Globalization::{
        GetLocaleInfoEx, LOCALE_IFIRSTDAYOFWEEK, LOCALE_IMEASURE, LOCALE_SISO3166CTRYNAME,
        LOCALE_SNAME, LOCALE_STIMEFORMAT,
    };
    // No name is the user's own region, with what they changed in it.
    let info = |kind: u32| {
        let mut buffer = [0u16; 128];
        let written = unsafe { GetLocaleInfoEx(PCWSTR::null(), kind, Some(&mut buffer)) };
        let end = usize::try_from(written - 1).unwrap_or(0);
        String::from_utf16_lossy(&buffer[..end])
    };
    let us_measures = info(LOCALE_IMEASURE) == "1";
    SystemLocaleDefaults {
        locale_tag: info(LOCALE_SNAME),
        use_24h: is_24h(&info(LOCALE_STIMEFORMAT)),
        first_day_of_week: day_from_sunday(info(LOCALE_IFIRSTDAYOFWEEK).parse().unwrap_or(0)),
        temp_unit: if us_measures { "f" } else { "c" },
        wind_unit: wind_unit(&info(LOCALE_SISO3166CTRYNAME), us_measures),
    }
}

// PDH handles are raw pointers, so keep them as `usize` in the static. Only the
// System panel queries them, and they close once nobody does.
#[derive(Default)]
struct PdhCounters {
    query: usize,
    cpu_total: usize,
    gpu: usize,
    used: Option<Instant>,
}

impl Drop for PdhCounters {
    fn drop(&mut self) {
        use windows::Win32::System::Performance::{PdhCloseQuery, PDH_HQUERY};
        if self.query != 0 {
            unsafe { PdhCloseQuery(PDH_HQUERY(self.query as *mut _)) };
        }
    }
}

const PDH_UNUSED: Duration = Duration::from_secs(60);

/// Closes the counters. The next look at the System panel opens them again.
pub fn close_counters() {
    if let Ok(mut counters) = PDH.lock() {
        *counters = None;
    }
}

/// Closes the counters when nobody has asked for them in a while.
fn close_when_unused() {
    let mut wait = PDH_UNUSED;
    loop {
        std::thread::sleep(wait);
        let Ok(mut counters) = PDH.lock() else { return };
        let Some(used) = counters.as_ref().and_then(|counters| counters.used) else {
            return;
        };
        wait = PDH_UNUSED.saturating_sub(used.elapsed());
        if wait.is_zero() {
            *counters = None;
            return;
        }
    }
}

static PDH: Mutex<Option<PdhCounters>> = Mutex::new(None);

fn windows_directory() -> &'static str {
    static DIRECTORY: OnceLock<String> = OnceLock::new();
    DIRECTORY.get_or_init(|| unsafe {
        use windows::Win32::System::SystemInformation::GetWindowsDirectoryW;
        let mut buffer = [0u16; 260];
        let length = GetWindowsDirectoryW(Some(&mut buffer));
        if length == 0 || length as usize >= buffer.len() {
            "C:\\Windows".to_string()
        } else {
            String::from_utf16_lossy(&buffer[..length as usize])
        }
    })
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

unsafe fn add_counter(query: usize, path: &str) -> usize {
    use windows::core::PCWSTR;
    use windows::Win32::System::Performance::{PdhAddEnglishCounterW, PDH_HCOUNTER, PDH_HQUERY};

    let path = wide(path);
    let mut counter = PDH_HCOUNTER::default();
    if PdhAddEnglishCounterW(
        PDH_HQUERY(query as *mut _),
        PCWSTR(path.as_ptr()),
        0,
        &mut counter,
    ) == 0
    {
        counter.0 as usize
    } else {
        0
    }
}

unsafe fn open_pdh() -> PdhCounters {
    use windows::core::PCWSTR;
    use windows::Win32::System::Performance::{PdhOpenQueryW, PDH_HQUERY};

    let mut query = PDH_HQUERY::default();
    if PdhOpenQueryW(PCWSTR::null(), 0, &mut query) != 0 {
        return PdhCounters::default();
    }
    let query = query.0 as usize;

    let mut cpu_total = add_counter(query, r"\Processor Information(_Total)\% Processor Utility");
    if cpu_total == 0 {
        // Older builds only expose the classic processor object.
        cpu_total = add_counter(query, r"\Processor(_Total)\% Processor Time");
    }

    PdhCounters {
        query,
        cpu_total,
        gpu: add_counter(query, r"\GPU Engine(*)\Utilization Percentage"),
        used: None,
    }
}

unsafe fn read_scalar(handle: usize) -> Option<f64> {
    use windows::Win32::System::Performance::{
        PdhGetFormattedCounterValue, PDH_FMT_COUNTERVALUE, PDH_FMT_DOUBLE, PDH_HCOUNTER,
    };

    if handle == 0 {
        return None;
    }
    let mut value = PDH_FMT_COUNTERVALUE::default();
    if PdhGetFormattedCounterValue(
        PDH_HCOUNTER(handle as *mut _),
        PDH_FMT_DOUBLE,
        None,
        &mut value,
    ) != 0
    {
        return None;
    }
    if value.CStatus != 0 && value.CStatus != 1 {
        return None;
    }
    let value = unsafe { value.Anonymous.doubleValue };
    value.is_finite().then_some(value.max(0.0))
}

unsafe fn read_array(handle: usize) -> Vec<(String, f64)> {
    use windows::Win32::System::Performance::{
        PdhGetFormattedCounterArrayW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_HCOUNTER,
        PDH_MORE_DATA,
    };

    if handle == 0 {
        return Vec::new();
    }

    let mut size = 0u32;
    let mut count = 0u32;
    let status = PdhGetFormattedCounterArrayW(
        PDH_HCOUNTER(handle as *mut _),
        PDH_FMT_DOUBLE,
        &mut size,
        &mut count,
        None,
    );
    if status != PDH_MORE_DATA || size == 0 {
        return Vec::new();
    }

    let item_size = std::mem::size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>();
    let capacity = (size as usize).div_ceil(item_size);
    let mut buffer = vec![PDH_FMT_COUNTERVALUE_ITEM_W::default(); capacity];
    let status = PdhGetFormattedCounterArrayW(
        PDH_HCOUNTER(handle as *mut _),
        PDH_FMT_DOUBLE,
        &mut size,
        &mut count,
        Some(buffer.as_mut_ptr()),
    );
    if status != 0 || count as usize > capacity {
        return Vec::new();
    }

    let items = unsafe { std::slice::from_raw_parts(buffer.as_ptr(), count as usize) };
    items
        .iter()
        .filter_map(|item| {
            let name = unsafe { item.szName.to_string() }.ok()?;
            if item.FmtValue.CStatus != 0 && item.FmtValue.CStatus != 1 {
                return None;
            }
            let value = unsafe { item.FmtValue.Anonymous.doubleValue };
            value.is_finite().then_some((name, value.max(0.0)))
        })
        .collect()
}

fn fallback_cpu_percent() -> u32 {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::GetSystemTimes;

    static LAST: Mutex<Option<(u64, u64, u64)>> = Mutex::new(None);

    let mut idle = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    unsafe {
        if GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).is_err() {
            return 0;
        }
    }
    let ticks = |time: FILETIME| ((time.dwHighDateTime as u64) << 32) | time.dwLowDateTime as u64;
    let current = (ticks(idle), ticks(kernel), ticks(user));
    let mut last = match LAST.lock() {
        Ok(last) => last,
        Err(_) => return 0,
    };
    let Some((idle, kernel, user)) = *last else {
        *last = Some(current);
        return 0;
    };
    *last = Some(current);

    let idle = current.0.saturating_sub(idle);
    let total = current
        .1
        .saturating_sub(kernel)
        .saturating_add(current.2.saturating_sub(user));
    if total == 0 {
        return 0;
    }
    (((total.saturating_sub(idle)) * 100) / total).min(100) as u32
}

fn round_percent(value: f64) -> u32 {
    value.round().clamp(0.0, 100.0) as u32
}

/// The engine with the most work, adding up the programs that use it, as Task
/// Manager does. Each name is "pid_1234_" and then its engine.
fn busiest_engine(samples: &[(String, f64)]) -> f64 {
    let mut engines = std::collections::HashMap::<&str, f64>::new();
    for (name, value) in samples {
        if let Some(engine) = name.splitn(3, '_').nth(2) {
            *engines.entry(engine).or_default() += value;
        }
    }
    engines.into_values().fold(0.0, f64::max)
}

fn sample_metrics() -> SystemSnapshot {
    use windows::Win32::System::Performance::{PdhCollectQueryData, PDH_HQUERY};
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

    let mut snapshot = SystemSnapshot::default();

    let (cpu_total, gpu) = {
        let mut guard = match PDH.lock() {
            Ok(guard) => guard,
            Err(_) => return snapshot,
        };
        if guard.is_none() {
            *guard = Some(unsafe { open_pdh() });
            std::thread::spawn(close_when_unused);
        }
        let counters = guard.as_mut().expect("PDH counters were just initialized");
        counters.used = Some(Instant::now());
        if counters.query == 0
            || unsafe { PdhCollectQueryData(PDH_HQUERY(counters.query as *mut _)) } != 0
        {
            (None, None)
        } else {
            let cpu_total = unsafe { read_scalar(counters.cpu_total) };
            let gpu = if counters.gpu == 0 {
                None
            } else {
                let engines = unsafe { read_array(counters.gpu) };
                Some(round_percent(busiest_engine(&engines)))
            };
            (cpu_total, gpu)
        }
    };

    snapshot.cpu_percent = cpu_total
        .map(round_percent)
        .unwrap_or_else(fallback_cpu_percent);
    snapshot.cpu_cores = std::thread::available_parallelism()
        .map(|count| count.get() as u32)
        .unwrap_or(1);
    snapshot.gpu_percent = gpu;

    let mut memory = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    if unsafe { GlobalMemoryStatusEx(&mut memory) }.is_ok() {
        snapshot.memory_total_bytes = memory.ullTotalPhys;
        let available = memory.ullAvailPhys.min(memory.ullTotalPhys);
        snapshot.memory_used_bytes = memory.ullTotalPhys.saturating_sub(available);
    }

    let windows = windows_directory();
    let root = format!("{}\\", windows.chars().take(2).collect::<String>());
    let root = wide(&root);
    let mut free = 0u64;
    let mut total = 0u64;
    unsafe {
        use windows::core::PCWSTR;
        use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
        if GetDiskFreeSpaceExW(
            PCWSTR(root.as_ptr()),
            Some(&mut free),
            Some(&mut total),
            None,
        )
        .is_ok()
        {
            snapshot.disk_free_bytes = free;
            snapshot.disk_total_bytes = total;
        }
    }

    if let Ok((up, down)) = crate::commands::get_network_speed() {
        snapshot.net_up_bps = up;
        snapshot.net_down_bps = down;
    }
    snapshot
}

#[tauri::command]
pub async fn get_system_snapshot() -> Result<SystemSnapshot, String> {
    tauri::async_runtime::spawn_blocking(sample_metrics)
        .await
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_region_says_how_it_writes_the_time() {
        assert!(is_24h("HH:mm:ss"));
        assert!(is_24h("H:mm"));
        assert!(is_24h("HH'h'mm"));
        assert!(!is_24h("h:mm:ss tt"));
        assert!(!is_24h("hh 'H' mm tt"));
        assert_eq!([0, 5, 6].map(day_from_sunday), [1, 6, 0]);
        assert_eq!(wind_unit("BO", false), "kmh");
        assert_eq!(wind_unit("GB", false), "mph");
        assert_eq!(wind_unit("NO", false), "ms");
        assert_eq!(wind_unit("LR", true), "mph");
        let here = get_system_locale_defaults();
        assert!(!here.locale_tag.is_empty() && here.first_day_of_week < 7);
    }

    #[test]
    fn gpu_adds_up_the_programs_of_each_engine() {
        let engine = |pid, name, value| {
            (
                format!("pid_{pid}_luid_0x0_0xE5D0_phys_0_eng_{name}"),
                value,
            )
        };
        let samples = [
            engine(1, "0_engtype_3D", 9.5),
            engine(2, "0_engtype_3D", 6.0),
            engine(1, "5_engtype_VideoDecode", 12.0),
            ("_Total".to_string(), 27.5),
        ];
        assert_eq!(busiest_engine(&samples), 15.5);
        assert_eq!(busiest_engine(&[]), 0.0);
    }

    #[test]
    fn closed_counters_open_again() {
        let _ = sample_metrics();
        close_counters();
        assert!(sample_metrics().memory_total_bytes > 0);
    }

    #[test]
    fn samples_system_usage() {
        let _ = sample_metrics();
        std::thread::sleep(Duration::from_millis(250));
        let snapshot = sample_metrics();

        assert!(snapshot.memory_total_bytes > 0);
        assert!(snapshot.memory_used_bytes <= snapshot.memory_total_bytes);
        assert!(snapshot.disk_total_bytes > 0);
        assert!(snapshot.cpu_cores > 0);
        assert!(snapshot.cpu_percent <= 100);
        if let Some(gpu) = snapshot.gpu_percent {
            assert!(gpu <= 100);
        }
    }
}
