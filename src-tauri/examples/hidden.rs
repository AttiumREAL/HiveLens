//! Test helper: runs a command on a separate Windows desktop that is never shown.
//! Its windows cannot appear on, or take the focus from, the desktop somebody is using. Exits with the command's exit code.
use windows::{core::{w, PWSTR}, Win32::{Foundation::*, System::{StationsAndDesktops::*, Threading::*}}};

fn main() {
    let line = std::env::args().skip(1).map(|a| format!("\"{a}\"")).collect::<Vec<_>>().join(" ");
    let mut line: Vec<u16> = line.encode_utf16().chain([0]).collect();
    let mut name: Vec<u16> = "bss-planner-tests\0".encode_utf16().collect();
    let code = unsafe {
        let desk = CreateDesktopW(w!("bss-planner-tests"), None, None, DESKTOP_CONTROL_FLAGS(0), GENERIC_ALL.0, None).expect("a desktop");
        let s = STARTUPINFOW { cb: std::mem::size_of::<STARTUPINFOW>() as u32, lpDesktop: PWSTR(name.as_mut_ptr()), ..Default::default() };
        let mut p = PROCESS_INFORMATION::default();
        CreateProcessW(None, Some(PWSTR(line.as_mut_ptr())), None, None, false, CREATE_NO_WINDOW, None, None, &s, &mut p).expect("the command to start");
        WaitForSingleObject(p.hProcess, INFINITE);
        let mut code = 1;
        let _ = GetExitCodeProcess(p.hProcess, &mut code);
        let _ = CloseDesktop(desk);
        code
    };
    std::process::exit(code as i32);
}
