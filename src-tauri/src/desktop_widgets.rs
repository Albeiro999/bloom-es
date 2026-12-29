//! The widgets that rest on the desktop (C-88): one window for all of them, over the
//! wallpaper and its icons and under every program. It exists only while there is one.
//!
//! It takes the whole main display and the page cuts it to what it draws
//! (`set_window_region`), so between the widgets the desktop works as always. The page
//! places them, in CSS pixels from its corner; here it only matters whether there are.

use crate::monitors::apply_hide_from_capture;
use serde::Deserialize;
use serde_json::Value;
use std::sync::atomic::Ordering;
use std::sync::{Mutex, PoisonError};
use tauri::{AppHandle, Manager, WebviewWindow, WebviewWindowBuilder};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::{CreateRectRgn, SetWindowRgn};
use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetSystemMetrics, SetWindowPos, HWND_BOTTOM, SM_CXSCREEN, SM_CYSCREEN, SWP_NOACTIVATE,
    SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, WINDOWPOS, WM_CLOSE, WM_DISPLAYCHANGE,
    WM_DPICHANGED, WM_NCDESTROY, WM_WINDOWPOSCHANGING, WS_EX_APPWINDOW, WS_EX_LAYERED,
    WS_EX_TOOLWINDOW,
};

pub(crate) const LABEL: &str = "widgets";
const SETTING: &str = "bloom-desktop-widgets";
const MAX_WIDGETS: usize = 24;
const SUBCLASS_ID: usize = 0xB101;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Weather,
    Calendar,
    Notes,
    System,
    Card,
}

/// Where one goes, in CSS pixels from the corner of the main display.
#[derive(Debug, Deserialize)]
pub struct DesktopWidgetPlacement {
    id: String,
    kind: Kind,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    card_id: Option<String>,
}

impl DesktopWidgetPlacement {
    fn can_show(&self) -> bool {
        let place = |at: i32| (-100_000..100_000).contains(&at);
        let side = |side: i32| (1..=10_000).contains(&side);
        (1..=128).contains(&self.id.len())
            && (self.kind != Kind::Card || self.card_id.is_some())
            && place(self.x)
            && place(self.y)
            && side(self.width)
            && side(self.height)
    }
}

/// Whether the setting has any that can be shown. One that is broken doesn't take the
/// others away.
fn has_widgets(setting: &str) -> bool {
    let list: Vec<Value> = serde_json::from_str(setting).unwrap_or_default();
    list.into_iter().any(|item| {
        serde_json::from_value::<DesktopWidgetPlacement>(item).is_ok_and(|widget| widget.can_show())
    })
}

/// The main display, which always begins at zero, without its last row: a window that
/// covers all of it counts as a full-screen program for Windows.
fn area() -> (i32, i32, i32, i32) {
    let side = |metric| unsafe { GetSystemMetrics(metric) };
    (0, 0, side(SM_CXSCREEN), side(SM_CYSCREEN) - 1)
}

/// Keeps the window in its place whatever is asked of it: a click brings a window to
/// the front, and a change of display moves it and changes its size.
///
/// shortcut: "Show desktop" (Win+D) raises the desktop over it, until a window opens.
/// Living inside the desktop's own window would fix it, if that is ever missed.
unsafe extern "system" fn keep_on_desktop(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    match message {
        WM_WINDOWPOSCHANGING => {
            let place = &mut *(lparam.0 as *mut WINDOWPOS);
            (place.x, place.y, place.cx, place.cy) = area();
            place.hwndInsertAfter = HWND_BOTTOM;
            place.flags &= !(SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER);
        }
        WM_DISPLAYCHANGE | WM_DPICHANGED => {
            let result = DefSubclassProc(hwnd, message, wparam, lparam);
            let _ = SetWindowPos(hwnd, Some(HWND_BOTTOM), 0, 0, 0, 0, SWP_NOACTIVATE);
            return result;
        }
        // Alt+F4 with a note in use: they are taken away one by one.
        WM_CLOSE => return LRESULT(0),
        WM_NCDESTROY => {
            let _ = RemoveWindowSubclass(hwnd, Some(keep_on_desktop), SUBCLASS_ID);
        }
        _ => {}
    }
    DefSubclassProc(hwnd, message, wparam, lparam)
}

/// Puts the new window on the desktop. On the thread that owns it.
fn settle(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    crate::utils::update_window_ex_style(hwnd, |style| {
        (style | WS_EX_LAYERED.0 | WS_EX_TOOLWINDOW.0) & !WS_EX_APPWINDOW.0
    });
    unsafe {
        // Nothing to draw or to click until the page says where they are.
        SetWindowRgn(hwnd, Some(CreateRectRgn(0, 0, 0, 0)), false);
        let _ = SetWindowSubclass(hwnd, Some(keep_on_desktop), SUBCLASS_ID, 0);
        let flags = SWP_NOACTIVATE | SWP_SHOWWINDOW;
        let _ = SetWindowPos(hwnd, Some(HWND_BOTTOM), 0, 0, 0, 0, flags);
    }
}

/// One opens or closes at a time.
static CHANGING: Mutex<()> = Mutex::new(());

fn open(app: &AppHandle) -> Result<(), String> {
    let _one = CHANGING.lock().unwrap_or_else(PoisonError::into_inner);
    let closing = crate::state::SHUTTING_DOWN.load(Ordering::Relaxed);
    if closing || app.get_webview_window(LABEL).is_some() {
        return Ok(());
    }
    let windows = &app.config().app.windows;
    let template = windows
        .iter()
        .find(|window| window.label == LABEL)
        .ok_or("Missing widgets window template")?;
    let window = WebviewWindowBuilder::from_config(app, template)
        .and_then(|builder| builder.build())
        .map_err(|e| e.to_string())?;
    apply_hide_from_capture(app, &window);
    crate::utils::watch_layered_surface(&window);
    let handle = window.clone();
    window
        .run_on_main_thread(move || settle(&handle))
        .map_err(|e| e.to_string())
}

fn close(app: &AppHandle) -> Result<(), String> {
    let _one = CHANGING.lock().unwrap_or_else(PoisonError::into_inner);
    crate::settings_window::destroy(app, LABEL)
}

fn show(app: &AppHandle, any: bool) -> Result<(), String> {
    if any {
        open(app)
    } else {
        close(app)
    }
}

/// As the setting says.
fn follow(app: &AppHandle) -> Result<(), String> {
    let setting = crate::utils::get_setting_str(app, SETTING).unwrap_or_default();
    show(app, has_widgets(&setting))
}

pub fn start(app: &AppHandle) {
    // Off the thread that saved the setting: a window is made by the main one.
    let apart = |app: &AppHandle| {
        let app = app.clone();
        std::thread::spawn(move || {
            if let Err(error) = follow(&app) {
                crate::diagnostics::record("desktop_widgets", &error);
            }
        });
    };
    apart(app);
    crate::utils::on_setting_change(app, SETTING, apart);
}

/// Shows them, if there are any in the setting.
#[tauri::command(async)]
pub fn open_desktop_widgets(app: AppHandle) -> Result<(), String> {
    follow(&app)
}

#[tauri::command(async)]
pub fn close_desktop_widgets(app: AppHandle) -> Result<(), String> {
    close(&app)
}

/// Opens or closes the window for these. The page reads where they go from the setting.
#[tauri::command(async)]
pub fn sync_desktop_widgets(
    app: AppHandle,
    widgets: Vec<DesktopWidgetPlacement>,
) -> Result<(), String> {
    if widgets.len() > MAX_WIDGETS {
        return Err(format!("no more than {MAX_WIDGETS} widgets"));
    }
    show(&app, widgets.iter().any(DesktopWidgetPlacement::can_show))
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::core::w;
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, GetWindowRect, IsWindow, SendMessageW, HWND_TOPMOST,
        WINDOW_EX_STYLE, WS_POPUP,
    };

    #[test]
    fn there_is_a_window_only_with_something_to_show() {
        let notes = r#"{"id":"notes","kind":"notes","x":10,"y":-5,"width":300,"height":200}"#;
        assert!(has_widgets(&format!("[{notes}]")));
        assert!(has_widgets(&format!(r#"[7, {{"kind":"clock"}}, {notes}]"#)));
        let card = notes.replace(r#""kind":"notes""#, r#""kind":"card""#);
        assert!(!has_widgets(&format!("[{card}]")));
        let card = card.replace('}', r#","card_id":"home"}"#);
        assert!(has_widgets(&format!("[{card}]")));
        for nothing in ["", "[]", "{}", "null", "[", &notes.replace("300", "0")] {
            assert!(!has_widgets(nothing), "{nothing}");
        }
        assert!(!has_widgets(&format!("[{}]", notes.replace("300", "0"))));
    }

    #[test]
    fn the_window_stays_where_it_is_and_does_not_close() {
        unsafe {
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                w!("STATIC"),
                None,
                WS_POPUP,
                50,
                50,
                100,
                100,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            assert!(SetWindowSubclass(hwnd, Some(keep_on_desktop), SUBCLASS_ID, 0).as_bool());
            SetWindowPos(hwnd, Some(HWND_TOPMOST), 70, 70, 10, 10, SWP_NOACTIVATE).unwrap();
            let mut rect = RECT::default();
            GetWindowRect(hwnd, &mut rect).unwrap();
            assert_eq!((rect.left, rect.top, rect.right, rect.bottom), area());
            SendMessageW(hwnd, WM_CLOSE, None, None);
            assert!(IsWindow(Some(hwnd)).as_bool());
            DestroyWindow(hwnd).unwrap();
            assert!(!IsWindow(Some(hwnd)).as_bool());
        }
    }
}
