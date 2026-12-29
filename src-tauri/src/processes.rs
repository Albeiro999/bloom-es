//! What is using the PC, and how to end it. Only looks when asked.

use serde::Serialize;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use windows::core::BOOL;
use windows::Wdk::System::SystemInformation::{NtQuerySystemInformation, SYSTEM_INFORMATION_CLASS};
use windows::Win32::Foundation::{
    CloseHandle, ERROR_INVALID_PARAMETER, FILETIME, HANDLE, STATUS_INFO_LENGTH_MISMATCH,
    STILL_ACTIVE,
};
use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::{
    GetExitCodeProcess, GetProcessTimes, IsProcessCritical, OpenProcess, TerminateProcess,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
};
use windows::Win32::System::WindowsProgramming::SYSTEM_PROCESS_INFORMATION;

use crate::errors::{coded, from_hresult, ACCESS_DENIED, NOT_FOUND};

const DEFAULT_LIMIT: usize = 10;
const MAX_LIMIT: usize = 50;
/// Time between the two looks that tell how much processor each one uses.
const SAMPLE: Duration = Duration::from_millis(300);

/// Windows stops, or the session or the desktop closes, without these.
const CRITICAL: [&str; 16] = [
    "csrss.exe",
    "lsass.exe",
    "smss.exe",
    "wininit.exe",
    "services.exe",
    "explorer.exe",
    "dwm.exe",
    "winlogon.exe",
    "svchost.exe",
    "fontdrvhost.exe",
    "sihost.exe",
    "lsaiso.exe",
    "system",
    "registry",
    "memory compression",
    "secure system",
];

fn is_critical(process: &Process) -> bool {
    // 0 is the idle time and 4 the system itself.
    process.pid <= 4 || CRITICAL.contains(&process.image.to_lowercase().as_str())
}

#[derive(Clone, Debug, Default)]
struct Process {
    pid: u32,
    parent: u32,
    /// File name of its program.
    image: String,
    /// When it started; with the pid, what tells it from any other.
    created: u64,
    /// Processor time so far. Both in units of 100 ns.
    used: u64,
    /// Memory nobody else shares, as Task Manager shows it.
    memory: u64,
}

/// Every process, those Bloom can't open included.
fn processes() -> Result<Vec<Process>, String> {
    const SYSTEM_PROCESSES: SYSTEM_INFORMATION_CLASS = SYSTEM_INFORMATION_CLASS(5);
    // Of 8 bytes, which is how the entries are aligned.
    let mut buffer = vec![0u64; 64 * 1024];
    loop {
        let size = std::mem::size_of_val(buffer.as_slice()) as u32;
        let mut needed = 0;
        let status = unsafe {
            NtQuerySystemInformation(
                SYSTEM_PROCESSES,
                buffer.as_mut_ptr().cast(),
                size,
                &mut needed,
            )
        };
        if status == STATUS_INFO_LENGTH_MISMATCH && buffer.len() < 8 * 1024 * 1024 {
            // Some more: others may start meanwhile.
            buffer = vec![0; (needed.max(size) as usize / 8) * 5 / 4];
            continue;
        }
        status.ok().map_err(|e| e.to_string())?;
        return Ok(unsafe { read_processes(&buffer) });
    }
}

/// `buffer` as `NtQuerySystemInformation` filled it.
unsafe fn read_processes(buffer: &[u64]) -> Vec<Process> {
    let mut found = Vec::new();
    let mut entry = buffer.as_ptr().cast::<u8>();
    loop {
        let info = &*entry.cast::<SYSTEM_PROCESS_INFORMATION>();
        // What the documentation keeps quiet about, the same since Windows
        // Vista: private memory, faults and threads, cycles, start, and the time
        // used by the program and by Windows for it.
        let number = |index: usize| {
            let bytes = &info.Reserved1[index * 8..][..8];
            u64::from_ne_bytes(bytes.try_into().unwrap_or_default())
        };
        let name = &info.ImageName;
        found.push(Process {
            pid: info.UniqueProcessId.0 as usize as u32,
            parent: info.Reserved2 as usize as u32,
            image: if name.Buffer.is_null() {
                String::new()
            } else {
                let length = usize::from(name.Length) / 2;
                String::from_utf16_lossy(std::slice::from_raw_parts(name.Buffer.0, length))
            },
            created: number(3),
            used: number(4) + number(5),
            memory: number(0),
        });
        if info.NextEntryOffset == 0 {
            return found;
        }
        entry = entry.add(info.NextEntryOffset as usize);
    }
}

#[derive(Debug, Serialize)]
pub struct TopProcess {
    pid: u32,
    /// What its program calls itself, or its file name.
    name: String,
    /// Path of its program; empty when Windows doesn't tell.
    exe: String,
    /// Of the whole processor, from 0 to 100.
    cpu_percent: f32,
    memory_mb: f32,
    /// Bloom doesn't end it.
    critical: bool,
}

/// The ones that use the most, with their share of the processor. Processor and
/// memory count the same, each as a part of what the PC has: a program that hangs
/// may use only one of them.
fn heaviest(
    before: &[Process],
    now: Vec<Process>,
    processor_time: f64,
    total_memory: u64,
    limit: usize,
) -> Vec<(Process, f64)> {
    let before: HashMap<_, _> = before
        .iter()
        .map(|process| ((process.pid, process.created), process.used))
        .collect();
    let share = |process: &Process| {
        let used = before
            .get(&(process.pid, process.created))
            .map_or(0, |used| process.used.saturating_sub(*used));
        (used as f64 / processor_time.max(1.0)).min(1.0)
    };
    let mut all: Vec<(Process, f64)> = now
        .into_iter()
        // The idle time is not a program.
        .filter(|process| process.pid != 0)
        .map(|process| {
            let share = share(&process);
            (process, share)
        })
        .collect();
    let weight = |(process, share): &(Process, f64)| {
        share + process.memory as f64 / total_memory.max(1) as f64
    };
    all.sort_by(|a, b| weight(b).total_cmp(&weight(a)));
    all.truncate(limit);
    all
}

fn total_memory() -> u64 {
    let mut memory = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    let _ = unsafe { GlobalMemoryStatusEx(&mut memory) };
    memory.ullTotalPhys
}

fn top(limit: usize) -> Result<Vec<TopProcess>, String> {
    let before = processes()?;
    let started = Instant::now();
    std::thread::sleep(SAMPLE);
    let now = processes()?;
    let cores = std::thread::available_parallelism().map_or(1, |cores| cores.get());
    let processor_time = started.elapsed().as_secs_f64() * 1e7 * cores as f64;
    let shown = |(process, share): (Process, f64)| {
        let exe = unsafe { crate::commands::process_image_path(process.pid) }.unwrap_or_default();
        TopProcess {
            pid: process.pid,
            name: if exe.is_empty() {
                process.image.clone()
            } else {
                unsafe { crate::commands::friendly_process_name(&exe) }
            },
            exe,
            cpu_percent: (share * 100.0) as f32,
            memory_mb: (process.memory as f64 / (1024.0 * 1024.0)) as f32,
            critical: is_critical(&process),
        }
    };
    Ok(
        heaviest(&before, now, processor_time, total_memory(), limit)
            .into_iter()
            .map(shown)
            .collect(),
    )
}

#[tauri::command]
pub async fn get_top_processes(limit: Option<usize>) -> Result<Vec<TopProcess>, String> {
    let limit = limit.unwrap_or(DEFAULT_LIMIT).min(MAX_LIMIT);
    tauri::async_runtime::spawn_blocking(move || top(limit))
        .await
        .map_err(|e| e.to_string())?
}

/// The process `pid` and the ones it started, itself first. Critical ones and
/// Bloom are left alone, with whatever they started.
fn tree(all: &[Process], pid: u32, own: u32) -> Vec<&Process> {
    let mut found: Vec<&Process> = all.iter().filter(|process| process.pid == pid).collect();
    let mut index = 0;
    while let Some(&parent) = found.get(index) {
        index += 1;
        let is_child = |process: &&Process| {
            // A pid is used again: an older process is the child of another one.
            process.parent == parent.pid
                && process.created >= parent.created
                && process.pid != own
                && !is_critical(process)
        };
        for child in all.iter().filter(is_child) {
            if !found.iter().any(|process| process.pid == child.pid) {
                found.push(child);
            }
        }
    }
    found
}

unsafe fn end_open(handle: HANDLE, process: &Process) -> Result<(), String> {
    let mut times = [FILETIME::default(); 4];
    let [created, exited, kernel, user] = &mut times;
    GetProcessTimes(handle, created, exited, kernel, user).map_err(|e| e.to_string())?;
    let created = u64::from(created.dwHighDateTime) << 32 | u64::from(created.dwLowDateTime);
    if created != process.created {
        // The one that was asked for ended, and another took its number.
        return Ok(());
    }
    let mut critical = BOOL(0);
    if IsProcessCritical(handle, &mut critical).is_ok() && critical.as_bool() {
        return Err(coded(ACCESS_DENIED, &process.image));
    }
    let Err(error) = TerminateProcess(handle, 1) else {
        return Ok(());
    };
    // One that is already ending can't be ended.
    let mut code = 0;
    if GetExitCodeProcess(handle, &mut code).is_ok() && code != STILL_ACTIVE.0 as u32 {
        return Ok(());
    }
    Err(from_hresult(error.code(), &process.image))
}

fn end(process: &Process) -> Result<(), String> {
    let access = PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION;
    unsafe {
        match OpenProcess(access, false, process.pid) {
            Ok(handle) => {
                let ended = end_open(handle, process);
                let _ = CloseHandle(handle);
                ended
            }
            // It is gone.
            Err(error) if error.code() == ERROR_INVALID_PARAMETER.to_hresult() => Ok(()),
            Err(error) => Err(from_hresult(error.code(), &process.image)),
        }
    }
}

pub(crate) fn end_tree(pid: u32) -> Result<(), String> {
    let all = processes()?;
    let own = std::process::id();
    let tree = tree(&all, pid, own);
    let root = *tree.first().ok_or_else(|| coded(NOT_FOUND, pid))?;
    if pid == own || is_critical(root) {
        return Err(coded(ACCESS_DENIED, &root.image));
    }
    // The first one first, or it would start the others again. With that one
    // still running, the rest are not touched.
    end(root)?;
    let failed = tree[1..].iter().map(|process| end(process));
    failed.fold(Ok(()), Result::and)
}

#[tauri::command]
pub async fn kill_process_tree(pid: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || end_tree(pid))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn process(pid: u32, parent: u32, image: &str, created: u64) -> Process {
        Process {
            pid,
            parent,
            image: image.into(),
            created,
            ..Default::default()
        }
    }

    #[test]
    fn a_tree_has_only_what_the_process_started() {
        let all = [
            process(10, 1, "app.exe", 100),
            process(11, 10, "helper.exe", 110),
            process(12, 11, "helper.exe", 120),
            // Older than its parent: that number belonged to another one then.
            process(13, 10, "old.exe", 50),
            process(14, 10, "bloom.exe", 130),
            process(15, 14, "msedgewebview2.exe", 140),
            process(16, 10, "Explorer.EXE", 150),
            process(17, 16, "other.exe", 160),
            process(18, 1, "unrelated.exe", 170),
        ];
        let pids = |pid| -> Vec<u32> { tree(&all, pid, 14).iter().map(|p| p.pid).collect() };
        assert_eq!(pids(10), [10, 11, 12]);
        assert_eq!(pids(12), [12]);
        assert!(pids(99).is_empty());
        // Two that name each other as parent don't go round forever.
        let ring = [process(20, 21, "a.exe", 1), process(21, 20, "b.exe", 1)];
        assert_eq!(tree(&ring, 20, 0).len(), 2);
    }

    #[test]
    fn windows_own_processes_are_not_ended() {
        for image in [
            "csrss.exe",
            "LSASS.EXE",
            "dwm.exe",
            "explorer.exe",
            "smss.exe",
        ] {
            assert!(is_critical(&process(900, 1, image, 1)), "{image}");
        }
        assert!(is_critical(&process(4, 0, "System", 0)));
        assert!(!is_critical(&process(900, 1, "notepad.exe", 1)));
        let own = end_tree(std::process::id()).unwrap_err();
        assert!(own.starts_with(ACCESS_DENIED));
        assert!(end_tree(4).unwrap_err().starts_with(ACCESS_DENIED));
        assert!(end_tree(u32::MAX - 3).unwrap_err().starts_with(NOT_FOUND));
    }

    #[test]
    fn the_heaviest_come_first_by_processor_or_memory() {
        let using = |pid, used, memory| Process {
            pid,
            created: 1,
            used,
            memory,
            ..Default::default()
        };
        let before = [using(1, 0, 0), using(2, 1000, 0), using(3, 0, 0)];
        let mut reused = using(4, 900, 0);
        reused.created = 2;
        let now = vec![
            using(0, 5000, 0),
            using(1, 10, 0),
            using(2, 1500, 0),
            using(3, 0, 800),
            reused,
        ];
        let top = heaviest(&before, now, 1000.0, 1000, 3);
        let seen: Vec<_> = top.iter().map(|(p, share)| (p.pid, *share)).collect();
        assert_eq!(seen, [(3, 0.0), (2, 0.5), (1, 0.01)]);
    }

    #[test]
    fn reads_the_processes_of_this_pc() {
        let all = processes().unwrap();
        let own = all.iter().find(|p| p.pid == std::process::id()).unwrap();
        let program = std::env::current_exe().unwrap();
        assert_eq!(own.image, program.file_name().unwrap().to_string_lossy());
        assert!(own.memory > 100 * 1024 && own.created > 0);
        assert!(all.iter().any(|p| p.pid == own.parent || p.pid == 4));
        assert!(all
            .iter()
            .any(|p| p.image.eq_ignore_ascii_case("csrss.exe")));
    }

    #[test]
    fn ends_a_program_with_what_it_started() {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut shell = std::process::Command::new("cmd.exe")
            .args(["/c", "ping -n 60 127.0.0.1 >nul & rem"])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let child = (0..100).find_map(|_| {
            std::thread::sleep(Duration::from_millis(50));
            let is_child = |p: &Process| p.parent == shell.id() && p.image == "PING.EXE";
            processes().unwrap().into_iter().find(is_child)
        });
        let child = child.expect("ping starts");
        end_tree(shell.id()).unwrap();
        assert_eq!(shell.wait().unwrap().code(), Some(1));
        std::thread::sleep(Duration::from_millis(200));
        let is_running = |p: &Process| p.pid == child.pid && p.created == child.created;
        assert!(!processes().unwrap().iter().any(is_running));
    }
}
