//! Windows' own share sheet with files of the shelf: to mail them, to another
//! program or to a PC nearby. What it offers depends on the programs installed.

use crate::errors::{coded, from_hresult, ACCESS_DENIED};
use std::cell::RefCell;
use std::path::Path;
use tauri::{AppHandle, Window};
use windows::core::{factory, Interface, Ref, HSTRING};
use windows::ApplicationModel::DataTransfer::{
    DataPackageOperation, DataRequestedEventArgs, DataTransferManager,
};
use windows::Foundation::TypedEventHandler;
use windows::Storage::{IStorageItem, StorageFile, StorageFolder};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Shell::IDataTransferManagerInterop;
use windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow;
use windows_collections::IIterable;

/// The files as WinRT names them. `Send`, to go from the thread that finds them to
/// the one that shows the sheet: Windows makes these objects for any thread.
struct Items(Vec<Option<IStorageItem>>);
unsafe impl Send for Items {}

impl Items {
    fn list(&self) -> IIterable<IStorageItem> {
        self.0.clone().into()
    }
}

fn storage_items(paths: &[String]) -> Result<Items, String> {
    let item = |path: &String| -> windows::core::Result<IStorageItem> {
        let name = HSTRING::from(path.as_str());
        if Path::new(path).is_dir() {
            StorageFolder::GetFolderFromPathAsync(&name)?.join()?.cast()
        } else {
            StorageFile::GetFileFromPathAsync(&name)?.join()?.cast()
        }
    };
    let items = paths.iter().map(|path| {
        item(path)
            .map(Some)
            .map_err(|e| from_hresult(e.code(), "share"))
    });
    items.collect::<Result<_, _>>().map(Items)
}

/// What the sheet says it is sharing: the only file, or the first and how many more.
fn title(paths: &[String]) -> String {
    let name = |path: &String| {
        Path::new(path)
            .file_name()
            .map_or_else(|| path.clone(), |name| name.to_string_lossy().into_owned())
    };
    match paths {
        [] => String::new(),
        [one] => name(one),
        [first, rest @ ..] => format!("{} + {}", name(first), rest.len()),
    }
}

thread_local! {
    /// Who answered the last time, on the thread of the window. Windows keeps a
    /// single manager for each window.
    static ANSWER: RefCell<Option<(DataTransferManager, i64)>> = const { RefCell::new(None) };
}

/// On the thread of the window, which is where Windows asks for the files.
unsafe fn show(hwnd: HWND, title: &str, items: Items) -> windows::core::Result<()> {
    let sheets = factory::<DataTransferManager, IDataTransferManagerInterop>()?;
    let manager: DataTransferManager = sheets.GetForWindow(hwnd)?;
    let title = HSTRING::from(title);
    let answer = TypedEventHandler::new(
        move |_: Ref<DataTransferManager>, args: Ref<DataRequestedEventArgs>| {
            let data = args.ok()?.Request()?.Data()?;
            data.Properties()?.SetTitle(&title)?;
            data.SetRequestedOperation(DataPackageOperation::Copy)?;
            data.SetStorageItemsReadOnly(&items.list())
        },
    );
    if let Some((manager, token)) = ANSWER.take() {
        let _ = manager.RemoveDataRequested(token);
    }
    let token = manager.DataRequested(&answer)?;
    ANSWER.set(Some((manager, token)));
    // Windows shows it only for the window in front, and the Island never is.
    let _ = SetForegroundWindow(hwnd);
    sheets.ShowShareUIForWindow(hwnd)
}

/// Opens Windows' share sheet with some files of the shelf.
#[tauri::command]
pub async fn share_shelf_files(
    app: AppHandle,
    window: Window,
    paths: Vec<String>,
) -> Result<(), String> {
    if paths.is_empty() || !paths.iter().all(|path| crate::shelf::holds(path)) {
        return Err(coded(ACCESS_DENIED, "not on the shelf"));
    }
    let title = title(&paths);
    let items = crate::quick_actions::with_com(move || storage_items(&paths)).await?;
    let (done, shown) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let result = window
            .hwnd()
            .map_err(|e| e.to_string())
            .and_then(|hwnd| unsafe { show(hwnd, &title, items) }.map_err(|e| e.to_string()));
        let _ = done.send(result);
    })
    .map_err(|e| e.to_string())?;
    shown.await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_and_folders_can_be_shared() {
        let folder = std::env::temp_dir().join(format!("bloom-share-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        // The temporary folder may come with a short name (`RUNNER~1`).
        let folder = std::fs::canonicalize(&folder).unwrap();
        let folder = std::path::PathBuf::from(folder.to_string_lossy().replace(r"\\?\", ""));
        let file = folder.join("nota ñ.txt");
        std::fs::write(&file, "x").unwrap();
        let paths = [&file, &folder].map(|path| path.to_string_lossy().into_owned());
        let found = std::thread::spawn({
            let paths = paths.clone();
            move || {
                let _com = crate::com::ComGuard::mta();
                let names = storage_items(&paths).map(|items| {
                    let items = items.0.into_iter().flatten();
                    items
                        .map(|item| item.Path().unwrap().to_string())
                        .collect::<Vec<_>>()
                });
                let gone = storage_items(&["C:\\no\\such\\file.txt".into()]).err();
                (names, gone)
            }
        });
        let (names, gone) = found.join().unwrap();
        std::fs::remove_dir_all(&folder).unwrap();
        assert_eq!(names.unwrap(), paths);
        assert!(gone.unwrap().starts_with("ERR_NOT_FOUND"));
    }

    #[test]
    fn the_title_says_what_is_shared() {
        assert_eq!(title(&["C:\\a\\foto.png".into()]), "foto.png");
        let three = ["C:\\a.txt", "C:\\b.txt", "C:\\c.txt"].map(String::from);
        assert_eq!(title(&three), "a.txt + 2");
    }
}
