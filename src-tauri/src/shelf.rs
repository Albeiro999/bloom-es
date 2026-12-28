//! OS drop target for the notch (files and selected text).
//!
//! Tauri/wry registers its own drop targets on the WebView2 child windows that
//! exist when the webview is built. The notch window is created hidden and
//! WebView2 creates/recreates its render child later, so those targets can be
//! stale — and OLE does not fall back to ancestors, so a drag over the notch
//! finds nothing. This module revokes any existing target and registers ours on
//! the toplevel and every current descendant, after the webview has painted.

use std::cell::Cell;
use std::collections::BTreeSet;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use windows::core::{implement, Ref, BOOL};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, POINTL};
use windows::Win32::Graphics::Gdi::ScreenToClient;
use windows::Win32::System::Com::{
    CoInitializeEx, IDataObject, COINIT_APARTMENTTHREADED, DVASPECT_CONTENT, FORMATETC,
    TYMED_HGLOBAL,
};
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{
    IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop, CF_HDROP,
    CF_UNICODETEXT, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE,
};
use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::EnumChildWindows;

/// Upper bound on accepted text drops (~128k UTF-16 units). Anything larger is
/// treated as unsupported rather than truncated.
const MAX_TEXT_UNITS: usize = 1 << 17;

/// The files the shelf may open: the ones dropped on the Island, Bloom's own
/// captures, and the ones kept from the last session. A page can't add others.
static FILES: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());
/// Until when the pages may name the files they kept. Only they know them, and
/// they do so as soon as they load.
static KEPT_UNTIL: Mutex<Option<Instant>> = Mutex::new(None);
const KEPT_WINDOW: Duration = Duration::from_secs(30);

pub fn note(paths: &[String]) {
    if let Ok(mut files) = FILES.lock() {
        files.extend(paths.iter().cloned());
    }
}

pub fn holds(path: &str) -> bool {
    FILES.lock().is_ok_and(|files| files.contains(path))
}

/// The Island's page has just loaded.
pub fn page_loaded() {
    if let Ok(mut until) = KEPT_UNTIL.lock() {
        *until = Some(Instant::now() + KEPT_WINDOW);
    }
}

/// What a page says it kept from the last session, taken only while it starts.
pub fn note_kept(label: &str, paths: &[String]) {
    let starting = KEPT_UNTIL
        .lock()
        .is_ok_and(|until| until.is_some_and(|until| Instant::now() < until));
    if starting && crate::monitors::role_of_label(label) == Some(crate::monitors::WindowRole::Notch)
    {
        note(paths);
    }
}

/// Keeps every registered target alive for as long as OLE holds it. The COM
/// pointers are only ever used by OLE, which marshals calls itself.
struct TargetStore(#[allow(dead_code)] Vec<IDropTarget>);
unsafe impl Send for TargetStore {}

static SHELF_DROP_TARGETS: Mutex<Option<TargetStore>> = Mutex::new(None);

/// What a drag carries that we accept.
enum DragPayload {
    Files(Vec<String>),
    Text(String),
}

#[implement(IDropTarget)]
struct ShelfDropTarget {
    app: AppHandle,
    label: String,
    hwnd: HWND,
    enter_valid: Cell<bool>,
    cursor_effect: Cell<DROPEFFECT>,
}

impl ShelfDropTarget {
    /// Files first (CF_HDROP), then selected text (CF_UNICODETEXT). `None` when
    /// the drag carries neither.
    unsafe fn extract(data: &IDataObject) -> Option<DragPayload> {
        if let Some(paths) = unsafe { Self::extract_files(data) } {
            return Some(DragPayload::Files(paths));
        }
        unsafe { Self::extract_text(data) }.map(DragPayload::Text)
    }

    /// Reads CF_HDROP from the drag data. `None` when the drag carries no files.
    unsafe fn extract_files(data: &IDataObject) -> Option<Vec<String>> {
        let format = FORMATETC {
            cfFormat: CF_HDROP.0,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        };
        let mut medium = data.GetData(&format).ok()?;
        let hdrop = HDROP(medium.u.hGlobal.0 as _);
        let count = DragQueryFileW(hdrop, 0xFFFFFFFF, None);
        let mut paths = Vec::with_capacity(count as usize);
        for i in 0..count {
            let len = DragQueryFileW(hdrop, i, None) as usize;
            let mut buf = vec![0u16; len + 1];
            DragQueryFileW(hdrop, i, Some(&mut buf));
            paths.push(String::from_utf16_lossy(&buf[..len]));
        }
        // The medium may belong to the drag's source (pUnkForRelease), so it is
        // released as OLE asks and never with DragFinish.
        ReleaseStgMedium(&mut medium);
        (!paths.is_empty()).then_some(paths)
    }

    /// Reads CF_UNICODETEXT (selected text dragged from another app). `None`
    /// when absent, empty, or unreasonably large.
    unsafe fn extract_text(data: &IDataObject) -> Option<String> {
        let format = FORMATETC {
            cfFormat: CF_UNICODETEXT.0,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        };
        let mut medium = data.GetData(&format).ok()?;
        let ptr = GlobalLock(medium.u.hGlobal) as *const u16;
        if ptr.is_null() {
            ReleaseStgMedium(&mut medium);
            return None;
        }

        // Bound the scan by the allocation: a malformed data object could
        // offer a buffer without a terminator.
        let alloc_units = (GlobalSize(medium.u.hGlobal) / 2) as usize;
        let max_units = alloc_units.min(MAX_TEXT_UNITS);
        let mut len = 0usize;
        while len < max_units && *ptr.add(len) != 0 {
            len += 1;
        }
        let text = if len >= MAX_TEXT_UNITS || len >= max_units {
            None
        } else {
            Some(String::from_utf16_lossy(std::slice::from_raw_parts(
                ptr, len,
            )))
        };
        let _ = GlobalUnlock(medium.u.hGlobal);
        ReleaseStgMedium(&mut medium);

        match text {
            Some(t) if !t.trim().is_empty() => Some(t),
            _ => None,
        }
    }

    unsafe fn client_point(&self, pt: &POINTL) -> POINT {
        let mut point = POINT { x: pt.x, y: pt.y };
        let _ = ScreenToClient(self.hwnd, &mut point);
        point
    }
}

#[allow(non_snake_case)]
impl IDropTarget_Impl for ShelfDropTarget_Impl {
    fn DragEnter(
        &self,
        pdata: Ref<'_, IDataObject>,
        _keys: MODIFIERKEYS_FLAGS,
        pt: &POINTL,
        effect: *mut DROPEFFECT,
    ) -> windows::core::Result<()> {
        let payload = pdata
            .as_ref()
            .and_then(|data| unsafe { ShelfDropTarget::extract(data) });
        let Some(payload) = payload else {
            self.enter_valid.set(false);
            self.cursor_effect.set(DROPEFFECT_NONE);
            unsafe { *effect = DROPEFFECT_NONE };
            return Ok(());
        };

        self.enter_valid.set(true);
        self.cursor_effect.set(DROPEFFECT_COPY);
        unsafe { *effect = DROPEFFECT_COPY };

        let point = unsafe { self.client_point(pt) };
        match payload {
            DragPayload::Files(paths) => {
                let _ = self.app.emit_to(
                    self.label.as_str(),
                    "shelf-drag-enter",
                    serde_json::json!({ "paths": paths, "position": { "x": point.x, "y": point.y } }),
                );
            }
            DragPayload::Text(text) => {
                let _ = self.app.emit_to(
                    self.label.as_str(),
                    "shelf-drag-enter",
                    serde_json::json!({ "text": text, "position": { "x": point.x, "y": point.y } }),
                );
            }
        }
        Ok(())
    }

    fn DragOver(
        &self,
        _keys: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        effect: *mut DROPEFFECT,
    ) -> windows::core::Result<()> {
        unsafe { *effect = self.cursor_effect.get() };
        Ok(())
    }

    fn DragLeave(&self) -> windows::core::Result<()> {
        if self.enter_valid.replace(false) {
            let _ = self
                .app
                .emit_to(self.label.as_str(), "shelf-drag-leave", ());
        }
        Ok(())
    }

    fn Drop(
        &self,
        pdata: Ref<'_, IDataObject>,
        _keys: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        _effect: *mut DROPEFFECT,
    ) -> windows::core::Result<()> {
        if self.enter_valid.replace(false) {
            let payload = pdata
                .as_ref()
                .and_then(|data| unsafe { ShelfDropTarget::extract(data) });
            match payload {
                Some(DragPayload::Files(paths)) => {
                    note(&paths);
                    let _ = self.app.emit_to(
                        self.label.as_str(),
                        "shelf-drag-drop",
                        serde_json::json!({ "paths": paths }),
                    );
                }
                Some(DragPayload::Text(text)) => {
                    let _ = self.app.emit_to(
                        self.label.as_str(),
                        "shelf-drag-drop",
                        serde_json::json!({ "text": text }),
                    );
                }
                None => {}
            }
        }
        Ok(())
    }
}

/// (Re)registers the shelf drop target on every notch window and all its
/// current descendants. Safe to call repeatedly; existing registrations are
/// replaced.
pub fn setup(app: &AppHandle) {
    struct Ctx {
        app: AppHandle,
        label: String,
        targets: Vec<IDropTarget>,
    }

    unsafe extern "system" fn child_proc(child: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam.0 as *mut Ctx);
        unsafe { inject(child, &ctx.label, &ctx.app, &mut ctx.targets) };
        BOOL(1)
    }

    let mut all_targets = Vec::new();
    for label in
        crate::monitors::labels_for_role_with_windows(app, crate::monitors::WindowRole::Notch)
    {
        let Some(win) = app.get_webview_window(&label) else {
            continue;
        };
        let Ok(hwnd) = win.hwnd() else {
            continue;
        };
        let mut ctx = Ctx {
            app: app.clone(),
            label,
            targets: Vec::new(),
        };
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            inject(hwnd, &ctx.label, &ctx.app, &mut ctx.targets);
            let _ = EnumChildWindows(
                Some(hwnd),
                Some(child_proc),
                LPARAM(&mut ctx as *mut Ctx as isize),
            );
        }
        all_targets.extend(ctx.targets);
    }
    if let Ok(mut guard) = SHELF_DROP_TARGETS.lock() {
        *guard = Some(TargetStore(all_targets));
    }
}

unsafe fn inject(hwnd: HWND, label: &str, app: &AppHandle, out: &mut Vec<IDropTarget>) {
    let target: IDropTarget = ShelfDropTarget {
        app: app.clone(),
        label: label.to_string(),
        hwnd,
        enter_valid: Cell::new(false),
        cursor_effect: Cell::new(DROPEFFECT_NONE),
    }
    .into();
    let _ = unsafe { RevokeDragDrop(hwnd) };
    if unsafe { RegisterDragDrop(hwnd, &target) }.is_ok() {
        out.push(target);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::core::HSTRING;
    use windows::Win32::UI::Shell::{BHID_DataObject, IShellItem, SHCreateItemFromParsingName};

    #[test]
    fn only_what_is_on_the_shelf_opens() {
        let kept = |name: &str| vec![name.to_string()];
        // Before a page loads, and from a window that has no shelf.
        note_kept("main", &kept("C:\\early.txt"));
        assert!(!holds("C:\\early.txt"));
        page_loaded();
        note_kept("settings", &kept("C:\\other.txt"));
        assert!(!holds("C:\\other.txt"));
        note_kept("main", &kept("C:\\kept.txt"));
        assert!(holds("C:\\kept.txt"));
        *KEPT_UNTIL.lock().unwrap() = Some(Instant::now());
        note_kept("main", &kept("C:\\late.txt"));
        assert!(!holds("C:\\late.txt"));
        note(&kept("C:\\dropped.txt"));
        assert!(holds("C:\\dropped.txt"));
        let error = tauri::async_runtime::block_on(crate::commands::shelf_open(
            "C:\\Windows\\System32\\calc.exe".into(),
        ));
        assert!(error.unwrap_err().starts_with("ERR_ACCESS_DENIED:"));
    }

    #[test]
    fn the_same_drag_can_be_read_again_and_again() {
        let file = std::env::temp_dir().join(format!("bloom-drag-{}.txt", std::process::id()));
        std::fs::write(&file, "x").unwrap();
        let path = file.to_string_lossy().into_owned();
        let reads = tauri::async_runtime::block_on(crate::com::SHELL.run(move || unsafe {
            let item: IShellItem =
                SHCreateItemFromParsingName(&HSTRING::from(path.as_str()), None).unwrap();
            let data: IDataObject = item.BindToHandler(None, &BHID_DataObject).unwrap();
            (0..50)
                .map(|_| ShelfDropTarget::extract_files(&data).unwrap())
                .collect::<Vec<_>>()
        }))
        .unwrap();
        let _ = std::fs::remove_file(&file);
        let name = file.file_name().unwrap().to_string_lossy();
        assert!(reads
            .iter()
            .all(|paths| paths.len() == 1 && paths[0].ends_with(&*name)));
    }
}
