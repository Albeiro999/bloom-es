//! COM on Bloom's threads. The blocking pool reuses its threads, so a job that
//! leaves COM initialized decides the apartment of whatever runs there next:
//! pool jobs hold a `ComGuard`, and Shell calls that need a single-threaded
//! apartment run on a `StaWorker`.
use std::sync::mpsc::{channel, Sender};
use std::sync::OnceLock;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Com::{
    CoIncrementMTAUsage, CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED,
    COINIT_DISABLE_OLE1DDE, COINIT_MULTITHREADED,
};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, GetMessageW, PeekMessageW, PostThreadMessageW, TranslateMessage, MSG,
    PM_NOREMOVE, WM_NULL,
};

/// Initializes COM on the current thread for the guard's lifetime. Every
/// successful `CoInitializeEx` (S_FALSE included, when the thread already had
/// COM) must be balanced by `CoUninitialize` on the same thread; a failed one
/// (such as RPC_E_CHANGED_MODE) must not be. Declare it before any COM object:
/// locals drop in reverse order, and the objects must go first.
#[must_use]
pub struct ComGuard {
    initialized: bool,
    /// COM belongs to the thread, so the guard can't leave it.
    _thread: std::marker::PhantomData<*const ()>,
}

impl ComGuard {
    pub fn mta() -> Self {
        Self {
            initialized: unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok(),
            _thread: std::marker::PhantomData,
        }
    }
}

impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.initialized {
            unsafe { CoUninitialize() };
        }
    }
}

/// Keeps COM's multithreaded apartment for as long as Bloom runs, whatever its
/// threads do: what Windows tells through WinRT arrives there.
pub fn keep_mta() {
    static KEPT: std::sync::Once = std::sync::Once::new();
    KEPT.call_once(|| {
        let _ = unsafe { CoIncrementMTAUsage() };
    });
}

type Job = Box<dyn FnOnce() + Send>;

/// A thread with a single-threaded apartment and a message pump, started on
/// first use and kept for the app's lifetime. Jobs run one at a time.
pub struct StaWorker(OnceLock<(Sender<Job>, u32)>);

/// What the user asked the Shell for: drops on the dock, "Show in folder".
pub static SHELL: StaWorker = StaWorker(OnceLock::new());
/// Icons of local files. Apart from `SHELL`, so a slow one never holds up
/// something the user clicked.
pub static ICONS: StaWorker = StaWorker(OnceLock::new());

impl StaWorker {
    pub async fn run<T: Send + 'static>(
        &self,
        job: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, String> {
        let (done, result) = tokio::sync::oneshot::channel();
        let (jobs, thread) = self.0.get_or_init(start_sta);
        let job: Job = Box::new(move || {
            let _ = done.send(job());
        });
        jobs.send(job).map_err(|error| error.to_string())?;
        let _ = unsafe { PostThreadMessageW(*thread, WM_NULL, WPARAM(0), LPARAM(0)) };
        // A job that panicked drops its sender without an answer.
        result.await.map_err(|error| error.to_string())
    }
}

fn start_sta() -> (Sender<Job>, u32) {
    let (jobs, queue) = channel::<Job>();
    let (ready, started) = channel();
    std::thread::spawn(move || unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let mut message = MSG::default();
        // Creates the message queue: until then nothing can be posted to it.
        let _ = PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE);
        let _ = ready.send(GetCurrentThreadId());
        loop {
            // The message only wakes the thread. A job that pumps messages itself
            // may swallow it, so the queue is emptied before waiting again.
            while let Ok(job) = queue.try_recv() {
                let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
            }
            if GetMessageW(&mut message, None, 0, 0).0 > 0 {
                let _ = TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
    });
    let thread = started.recv().expect("the STA thread starts");
    (jobs, thread)
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::Foundation::{RPC_E_CHANGED_MODE, S_OK};
    use windows::Win32::UI::WindowsAndMessaging::PM_REMOVE;

    #[test]
    fn com_guard_balances_every_initialization() {
        std::thread::spawn(|| unsafe {
            for _ in 0..3 {
                assert!(ComGuard::mta().initialized);
            }
            // A thread with no COM left initializes afresh (S_OK); a leftover
            // initialization would make this S_FALSE.
            assert_eq!(CoInitializeEx(None, COINIT_MULTITHREADED), S_OK);
            CoUninitialize();
        })
        .join()
        .unwrap();
    }

    #[test]
    fn com_guard_leaves_a_failed_initialization_alone() {
        std::thread::spawn(|| unsafe {
            assert_eq!(CoInitializeEx(None, COINIT_APARTMENTTHREADED), S_OK);
            let guard = ComGuard::mta();
            assert!(!guard.initialized);
            drop(guard);
            // The thread's own apartment survived the guard.
            assert_eq!(
                CoInitializeEx(None, COINIT_MULTITHREADED),
                RPC_E_CHANGED_MODE
            );
            CoUninitialize();
        })
        .join()
        .unwrap();
    }

    #[test]
    fn sta_jobs_share_one_apartment_and_survive_a_panic() {
        static WORKER: StaWorker = StaWorker(OnceLock::new());
        let run = || {
            tauri::async_runtime::block_on(WORKER.run(|| unsafe {
                // Swallows the wake-up of any job queued meanwhile.
                let mut message = MSG::default();
                let _ = PeekMessageW(&mut message, None, 0, 0, PM_REMOVE);
                (
                    GetCurrentThreadId(),
                    CoInitializeEx(None, COINIT_MULTITHREADED),
                )
            }))
            .unwrap()
        };
        let (thread, apartment) = run();
        assert_eq!(apartment, RPC_E_CHANGED_MODE);
        let failed: Result<(), String> =
            tauri::async_runtime::block_on(WORKER.run(|| panic!("a job that fails")));
        assert!(failed.is_err());
        assert_eq!(run().0, thread);
    }
}
