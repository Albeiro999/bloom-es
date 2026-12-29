//! What other programs notify, for the Island to show for a moment.
//!
//! Off until the page asks for it (`set_app_notifications_enabled`), and only with
//! the permission Windows gives for it. These are private messages: they go to the
//! Island and nowhere else, neither to a file nor to the log.

use serde::Serialize;
use std::collections::HashSet;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use windows::Foundation::TypedEventHandler;
use windows::Win32::UI::Shell::{
    SHQueryUserNotificationState, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::UI::Notifications::Management::{
    UserNotificationListener, UserNotificationListenerAccessStatus,
};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds, UserNotification};

/// Windows only tells programs from its store when something arrives. The others
/// have to look.
const LOOK_EVERY: Duration = Duration::from_secs(2);
/// Longest texts sent, in characters: the Island shows the first line or two.
const MAX_TITLE: usize = 200;
const MAX_BODY: usize = 1000;
/// Most shown at once. After that many, one more says nothing.
const MAX_AT_ONCE: usize = 5;

#[derive(Clone, Serialize)]
struct AppNotification {
    id: u32,
    app_name: String,
    aumid: String,
    title: String,
    body: String,
}

enum Wake {
    /// Something arrived or left.
    Changed,
    Off,
}

/// Reaches the thread that looks. `None` while this is off.
static WATCHER: Mutex<Option<Sender<Wake>>> = Mutex::new(None);

/// Whether Windows lets Bloom read them, asking the user when it wasn't decided.
async fn is_allowed(app: &AppHandle) -> Result<bool, String> {
    let (answer, answered) = tokio::sync::oneshot::channel();
    // Windows asks with a window of its own, and only from the main thread.
    app.run_on_main_thread(move || {
        let ask = || {
            let listener = UserNotificationListener::Current()?;
            let status = listener.GetAccessStatus()?;
            if status != UserNotificationListenerAccessStatus::Unspecified {
                return Ok((Some(status), None));
            }
            listener
                .RequestAccessAsync()
                .map(|asking| (None, Some(asking)))
        };
        match ask() {
            Ok((_, Some(asking))) => {
                // Failing to follow it drops the sender, which counts as a no.
                let _ = asking.when(move |status| {
                    let _ = answer.send(status);
                });
            }
            Ok((status, None)) => {
                let _ = answer.send(Ok(status.unwrap_or_default()));
            }
            Err(error) => {
                let _ = answer.send(Err(error));
            }
        }
    })
    .map_err(|e| e.to_string())?;
    let status = answered.await.map_err(|e| e.to_string())?;
    Ok(status.map_err(|e| e.to_string())? == UserNotificationListenerAccessStatus::Allowed)
}

/// Turns this on or off, and says whether it's on: `false` when Windows doesn't let
/// Bloom read the notifications.
#[tauri::command]
pub async fn set_app_notifications_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    if !enabled {
        let mut watcher = WATCHER.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(watcher) = watcher.take() {
            let _ = watcher.send(Wake::Off);
        }
        return Ok(false);
    }
    if !is_allowed(&app).await? {
        return Ok(false);
    }
    let mut watcher = WATCHER.lock().unwrap_or_else(PoisonError::into_inner);
    if watcher.is_none() {
        let (wake, woken) = channel();
        *watcher = Some(wake.clone());
        std::thread::Builder::new()
            .name("bloom-notifications".into())
            .spawn(move || watch(&app, wake, &woken))
            .map_err(|e| e.to_string())?;
    }
    Ok(true)
}

fn watch(app: &AppHandle, wake: Sender<Wake>, woken: &Receiver<Wake>) {
    let _com = crate::com::ComGuard::mta();
    let Ok(listener) = UserNotificationListener::Current() else {
        return;
    };
    let told = listener.NotificationChanged(&TypedEventHandler::new(move |_, _| {
        let _ = wake.send(Wake::Changed);
        Ok(())
    }));
    // The ones already there when it starts are old news.
    let mut seen: Option<HashSet<u32>> = None;
    loop {
        // Nobody would see them now, and later they would come all together.
        if crate::services::away() {
            seen = None;
        } else if let Ok(now) = read(&listener) {
            let ids: Vec<u32> = now.iter().map(|(id, _)| *id).collect();
            let fresh = arrived(seen.as_ref(), &ids);
            if !is_presenting() {
                let fresh = now.iter().filter(|(id, _)| fresh.contains(id));
                for notification in fresh.filter_map(|(id, one)| describe(*id, one).ok()) {
                    let _ = app.emit_to("main", "app-notification", notification);
                }
            }
            seen = Some(ids.into_iter().collect());
        }
        let next = if told.is_ok() {
            woken.recv().map_err(|_| RecvTimeoutError::Disconnected)
        } else {
            woken.recv_timeout(LOOK_EVERY)
        };
        match next {
            Ok(Wake::Changed) | Err(RecvTimeoutError::Timeout) => {}
            Ok(Wake::Off) | Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    if let Ok(token) = told {
        let _ = listener.RemoveNotificationChanged(token);
    }
}

/// Of the ones there are, the ones that weren't: none the first time, and only the
/// last few of many.
fn arrived(seen: Option<&HashSet<u32>>, now: &[u32]) -> Vec<u32> {
    let Some(seen) = seen else {
        return Vec::new();
    };
    // Windows numbers them as they come.
    let mut fresh: Vec<u32> = now
        .iter()
        .copied()
        .filter(|id| !seen.contains(id))
        .collect();
    fresh.sort_unstable();
    fresh.split_off(fresh.len().saturating_sub(MAX_AT_ONCE))
}

/// A game on the whole screen, or a presentation: Windows doesn't show them either.
fn is_presenting() -> bool {
    unsafe { SHQueryUserNotificationState() }
        .is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_PRESENTATION_MODE)
}

fn read(
    listener: &UserNotificationListener,
) -> windows::core::Result<Vec<(u32, UserNotification)>> {
    let found = listener
        .GetNotificationsAsync(NotificationKinds::Toast)?
        .join()?;
    (0..found.Size()?)
        .map(|index| {
            let one = found.GetAt(index)?;
            Ok((one.Id()?, one))
        })
        .collect()
}

fn describe(id: u32, one: &UserNotification) -> windows::core::Result<AppNotification> {
    let texts = one
        .Notification()?
        .Visual()?
        .GetBinding(&KnownNotificationBindings::ToastGeneric()?)?
        .GetTextElements()?;
    let mut lines = Vec::new();
    for index in 0..texts.Size()? {
        lines.push(texts.GetAt(index)?.Text()?.to_string());
    }
    let (title, body) = title_and_body(lines);
    // Some programs notify without saying who they are.
    let info = one.AppInfo().ok();
    let name = info
        .as_ref()
        .and_then(|info| info.DisplayInfo().and_then(|info| info.DisplayName()).ok());
    let aumid = info.as_ref().and_then(|info| info.AppUserModelId().ok());
    Ok(AppNotification {
        id,
        app_name: name.unwrap_or_default().to_string(),
        aumid: aumid.unwrap_or_default().to_string(),
        title,
        body,
    })
}

/// The first line is who it is or what it's about; the rest, what it says.
fn title_and_body(lines: Vec<String>) -> (String, String) {
    let mut lines = lines
        .into_iter()
        .map(|line| line.trim().to_string())
        .filter(|line| !line.is_empty());
    let cut = |text: String, most: usize| text.chars().take(most).collect::<String>();
    let title = lines.next().unwrap_or_default();
    let body = lines.collect::<Vec<_>>().join("\n");
    (cut(title, MAX_TITLE), cut(body, MAX_BODY))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_new_ones_are_shown() {
        // What was there at the start is not news.
        assert!(arrived(None, &[1, 2, 3]).is_empty());
        let seen = HashSet::from([1, 2, 3]);
        assert_eq!(arrived(Some(&seen), &[5, 3, 4]), [4, 5]);
        assert!(arrived(Some(&seen), &[1]).is_empty());
        let many: Vec<u32> = (1..=20).collect();
        assert_eq!(arrived(Some(&seen), &many), [16, 17, 18, 19, 20]);
    }

    #[test]
    fn the_first_line_is_the_title() {
        let lines = |lines: &[&str]| lines.iter().map(|line| line.to_string()).collect();
        assert_eq!(
            title_and_body(lines(&[" Ana ", "", "Hola", "¿Vienes?"])),
            ("Ana".into(), "Hola\n¿Vienes?".into())
        );
        assert_eq!(title_and_body(Vec::new()), (String::new(), String::new()));
        let (title, body) = title_and_body(vec!["ñ".repeat(500), "😀".repeat(5000)]);
        assert_eq!(title.chars().count(), MAX_TITLE);
        assert_eq!(body.chars().count(), MAX_BODY);
    }

    /// Says how this PC answers, never what the notifications say.
    #[test]
    #[ignore = "reads this PC's notifications; run explicitly"]
    fn this_pc_lets_them_be_read() {
        let _com = crate::com::ComGuard::mta();
        let listener = UserNotificationListener::Current().unwrap();
        println!("access: {:?}", listener.GetAccessStatus());
        let told = listener.NotificationChanged(&TypedEventHandler::new(|_, _| Ok(())));
        println!("tells by itself: {:?}", told.map(|_| ()));
        let started = std::time::Instant::now();
        let found = read(&listener).map(|found| {
            let described = found.iter().filter(|(id, one)| describe(*id, one).is_ok());
            (found.len(), described.count())
        });
        println!(
            "there are, with a text: {found:?} in {:?}",
            started.elapsed()
        );
    }
}
