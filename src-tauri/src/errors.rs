//! What went wrong, as a short code the interface translates (`src/errorMessages.ts`):
//! `ERR_NOT_FOUND:<detail>`. The detail is for the log, not for the user.
use std::fmt::Display;
use windows::Win32::Foundation::{CloseHandle, E_ACCESSDENIED, HANDLE, HWND};
use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
use windows::Win32::System::Threading::{
    OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

pub const IN_USE: &str = "ERR_IN_USE";
pub const NOT_FOUND: &str = "ERR_NOT_FOUND";
pub const ACCESS_DENIED: &str = "ERR_ACCESS_DENIED";
pub const BUSY: &str = "ERR_BUSY";
/// Something else has that name already.
pub const EXISTS: &str = "ERR_EXISTS";
/// The window belongs to a program with more rights than Bloom.
pub const UIPI_ELEVATED: &str = "ERR_UIPI_ELEVATED";

pub fn coded(code: &str, detail: impl Display) -> String {
    format!("{code}:{detail}")
}

/// The code of a Win32 error, for the ones the user can do something about.
fn code_of(win32: u32) -> Option<&'static str> {
    Some(match win32 {
        // File, path, drive, network path or name, module, device.
        2 | 3 | 15 | 53 | 67 | 126 | 1167 => NOT_FOUND,
        // Access denied, write protected, blocked by policy, needs elevation.
        5 | 19 | 740 | 1260 => ACCESS_DENIED,
        // Sharing and lock violations, user mapped file.
        32 | 33 | 1224 => IN_USE,
        // Drive or resource busy.
        142 | 170 => BUSY,
        _ => return None,
    })
}

/// `detail` with the error's code in front, when it has one.
fn with_code(win32: u32, detail: impl Display) -> String {
    match code_of(win32) {
        Some(code) => coded(code, detail),
        None => detail.to_string(),
    }
}

pub fn from_hresult(code: windows::core::HRESULT, detail: impl Display) -> String {
    let code = code.0 as u32;
    // FACILITY_WIN32: the low half is a Win32 error.
    let win32 = if code >> 16 == 0x8007 {
        code & 0xFFFF
    } else {
        0
    };
    with_code(win32, detail)
}

/// Whether a window's program runs as administrator while Bloom doesn't: Windows
/// then drops what Bloom asks of the window, often without a word.
pub fn is_elevated_window(window: HWND) -> bool {
    let mut process = 0;
    unsafe { GetWindowThreadProcessId(window, Some(&mut process)) };
    process != 0 && !is_elevated(std::process::id()) && is_elevated(process)
}

fn is_elevated(process: u32) -> bool {
    unsafe {
        // One with more rights may not even open. One that is gone fails otherwise.
        let process = match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process) {
            Ok(process) => process,
            Err(error) => return error.code() == E_ACCESSDENIED,
        };
        let mut token = HANDLE::default();
        let opened = OpenProcessToken(process, TOKEN_QUERY, &mut token);
        let _ = CloseHandle(process);
        if let Err(error) = opened {
            // The token of a program with more rights is out of reach.
            return error.code() == E_ACCESSDENIED;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut size = 0;
        let read = GetTokenInformation(
            token,
            TokenElevation,
            Some((&raw mut elevation).cast()),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut size,
        );
        let _ = CloseHandle(token);
        read.is_ok() && elevation.TokenIsElevated != 0
    }
}

/// Why something asked of a window was refused, when Windows only says "no".
pub fn refused(window: HWND, detail: impl Display) -> String {
    let elevated = is_elevated_window(window);
    coded(
        if elevated {
            UIPI_ELEVATED
        } else {
            ACCESS_DENIED
        },
        detail,
    )
}

/// A failed call on a window.
pub fn on_window(error: windows::core::Error, window: HWND) -> String {
    let detail = format!("window: {error}");
    if error.code() == E_ACCESSDENIED {
        refused(window, detail)
    } else {
        from_hresult(error.code(), detail)
    }
}

pub fn from_io(error: &std::io::Error, detail: impl Display) -> String {
    let win32 = error.raw_os_error().unwrap_or(0) as u32;
    with_code(win32, format!("{detail}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::core::HRESULT;

    #[test]
    fn errors_the_user_can_act_on_have_a_code() {
        let hr = |win32: u32| HRESULT::from_win32(win32);
        assert_eq!(from_hresult(hr(2), "a.exe"), "ERR_NOT_FOUND:a.exe");
        assert_eq!(from_hresult(hr(5), "a.exe"), "ERR_ACCESS_DENIED:a.exe");
        assert_eq!(from_hresult(hr(32), "E:"), "ERR_IN_USE:E:");
        assert_eq!(from_hresult(hr(170), "E:"), "ERR_BUSY:E:");
    }

    #[test]
    fn a_refusal_says_whether_the_window_has_more_rights() {
        use windows::Win32::UI::WindowsAndMessaging::GetShellWindow;
        // Explorer's never has more than Bloom, and one that is gone has none.
        for window in [unsafe { GetShellWindow() }, HWND(0x7fff_fff0 as *mut _)] {
            assert!(!is_elevated_window(window));
            let denied = windows::core::Error::from(E_ACCESSDENIED);
            assert!(on_window(denied, window).starts_with("ERR_ACCESS_DENIED:window: "));
        }
        let gone = windows::core::Error::from(HRESULT::from_win32(1400));
        assert!(on_window(gone, HWND::default()).starts_with("window: "));
    }

    #[test]
    fn other_errors_keep_their_text() {
        // E_FAIL's low half happens to be a Win32 number, but it is not one.
        assert_eq!(from_hresult(HRESULT(0x80004005u32 as i32), "x"), "x");
        let odd = std::io::Error::other("odd");
        assert_eq!(from_io(&odd, "save"), "save: odd");
        let missing = std::fs::read("Z:\\no\\such\\file").unwrap_err();
        assert!(from_io(&missing, "read").starts_with("ERR_NOT_FOUND:read: "));
    }
}
