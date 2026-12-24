//! Ordinary window management calls. Process names come from the system's process list,
//! so no handle to the game's process is ever opened.
use image::RgbImage;
use scanner::layout::Rect;
use serde::Serialize;
use windows::Win32::{Foundation::*, Graphics::{Dwm::*, Gdi::*}, System::Diagnostics::ToolHelp::*, UI::{HiDpi::GetDpiForWindow, Input::KeyboardAndMouse::*, Shell::*, WindowsAndMessaging::*}};
use windows::core::BOOL;

pub fn h(w: isize) -> HWND { HWND(w as *mut _) }

#[derive(Clone, Debug, Serialize)]
pub struct Win { pub hwnd: String, pub title: String, pub exe: String, pub width: i32, pub height: i32, pub roblox: bool }

pub fn pid(w: isize) -> u32 { let mut p = 0; unsafe { GetWindowThreadProcessId(h(w), Some(&mut p)) }; p }
pub fn processes() -> std::collections::HashMap<u32, String> {
    let mut out = std::collections::HashMap::new();
    unsafe {
        let Ok(s) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(s, &mut e).is_ok();
        while ok { let n = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len()); out.insert(e.th32ProcessID, String::from_utf16_lossy(&e.szExeFile[..n])); ok = Process32NextW(s, &mut e).is_ok(); }
        let _ = CloseHandle(s);
    }
    out
}
pub fn title(w: isize) -> String { let mut b = [0u16; 256]; let n = unsafe { GetWindowTextW(h(w), &mut b) }; String::from_utf16_lossy(&b[..n.max(0) as usize]) }
/// Tests name a stand-in program. Then nothing else counts, so a test can never touch a game that is being played.
fn stand_in() -> Option<String> { std::env::var("BSS_PLANNER_TEST_EXE").ok().filter(|x| !x.is_empty()) }
/// The game's own window. Its helper processes have no visible window, so they never match.
pub fn is_roblox(exe: &str, title: &str) -> bool {
    if let Some(t) = stand_in() { return t.eq_ignore_ascii_case(exe); }
    exe.eq_ignore_ascii_case("RobloxPlayerBeta.exe") || (exe.eq_ignore_ascii_case("Windows10Universal.exe") && title == "Roblox")
}
/// False for everything but the stand-in while a test runs.
pub fn allowed(w: isize) -> bool { stand_in().map_or(true, |t| processes().get(&pid(w)).is_some_and(|e| e.eq_ignore_ascii_case(&t))) }
pub fn usable(w: isize) -> bool { unsafe { IsWindow(Some(h(w))).as_bool() && IsWindowVisible(h(w)).as_bool() } }
pub fn minimised(w: isize) -> bool { unsafe { IsIconic(h(w)).as_bool() } }

pub fn list(apps: &[String]) -> Vec<Win> {
    unsafe extern "system" fn each(w: HWND, l: LPARAM) -> BOOL { (*(l.0 as *mut Vec<isize>)).push(w.0 as isize); true.into() }
    let mut all: Vec<isize> = vec![];
    unsafe { let _ = EnumWindows(Some(each), LPARAM(&mut all as *mut _ as isize)); }
    let names = processes();
    let me = std::process::id();
    let mut out: Vec<Win> = all.into_iter().filter(|&w| usable(w) && pid(w) != me).filter_map(|w| {
        let t = title(w);
        if t.is_empty() { return None; }
        unsafe {
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(h(w), DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
            if cloaked != 0 || GetWindowLongPtrW(h(w), GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0 { return None; }
        }
        let exe = names.get(&pid(w)).cloned().unwrap_or_default();
        if stand_in().is_some_and(|t| !t.eq_ignore_ascii_case(&exe)) { return None; }
        let c = client(w).unwrap_or_default();
        if !minimised(w) && (c.w < 200 || c.h < 150) { return None; }
        if exe.eq_ignore_ascii_case("explorer.exe") && t == "Program Manager" { return None; }
        let roblox = is_roblox(&exe, &t) || apps.iter().any(|a| a.eq_ignore_ascii_case(&exe));
        Some(Win { hwnd: w.to_string(), title: t, roblox, exe, width: c.w, height: c.h })
    }).collect();
    out.sort_by_key(|w| !w.roblox);
    out
}

/// The window's content area in screen pixels, without title bar and borders.
pub fn client(w: isize) -> Option<Rect> {
    unsafe {
        let mut r = RECT::default();
        GetClientRect(h(w), &mut r).ok()?;
        let mut p = POINT::default();
        ClientToScreen(h(w), &mut p).ok().ok()?;
        Some(Rect { x: p.x, y: p.y, w: r.right - r.left, h: r.bottom - r.top })
    }
}
pub fn scale(w: isize) -> f64 { (unsafe { GetDpiForWindow(h(w)) }).max(48) as f64 / 96.0 }
pub fn foreground() -> isize { unsafe { GetForegroundWindow().0 as isize } }
pub fn focus(w: isize) { unsafe { if minimised(w) { let _ = ShowWindow(h(w), SW_RESTORE); } let _ = SetForegroundWindow(h(w)); } }

#[derive(Clone, Copy, PartialEq)]
pub enum Layer { Top, Above(isize) }
/// Moves and shows a window without giving it the keyboard.
pub fn place(w: isize, r: Rect, layer: Layer) {
    unsafe {
        let after = match layer {
            Layer::Top => HWND_TOPMOST,
            Layer::Above(t) => {
                if GetWindowLongPtrW(h(w), GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 != 0 { let _ = SetWindowPos(h(w), Some(HWND_NOTOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); }
                match GetWindow(h(t), GW_HWNDPREV) { Ok(p) if p == h(w) => GetWindow(p, GW_HWNDPREV).unwrap_or(HWND_TOP), Ok(p) => p, Err(_) => HWND_TOP }
            }
        };
        let _ = SetWindowPos(h(w), Some(after), r.x, r.y, r.w, r.h, SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_ASYNCWINDOWPOS);
    }
}
/// Moves windows together in one step, so parts that belong to each other never drift apart. Shows nothing.
pub fn move_all(l: &[(isize, Rect)]) {
    unsafe {
        let Ok(mut d) = BeginDeferWindowPos(l.len() as i32) else { return };
        for (w, r) in l { match DeferWindowPos(d, h(*w), None, r.x, r.y, r.w, r.h, SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOOWNERZORDER) { Ok(n) => d = n, Err(_) => return } }
        let _ = EndDeferWindowPos(d);
    }
}
/// A window whose page draws its own shape gets no frame, corners or fading from Windows. They would show while the page is still empty.
pub fn bare(w: isize, on: bool) {
    let set = |a: DWMWINDOWATTRIBUTE, v: u32| unsafe { let _ = DwmSetWindowAttribute(h(w), a, &v as *const u32 as *const _, 4); };
    set(DWMWA_BORDER_COLOR, if on { DWMWA_COLOR_NONE } else { DWMWA_COLOR_DEFAULT });
    set(DWMWA_WINDOW_CORNER_PREFERENCE, if on { DWMWCP_DONOTROUND.0 as u32 } else { DWMWCP_DEFAULT.0 as u32 });
    set(DWMWA_TRANSITIONS_FORCEDISABLED, on as u32);
}
pub fn hide(w: isize) { unsafe { let _ = ShowWindowAsync(h(w), SW_HIDE); } }
/// Leaves a window out of screen pictures while a scan runs.
pub fn hide_from_capture(w: isize, on: bool) { unsafe { let _ = SetWindowDisplayAffinity(h(w), if on { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE }); } }
/// Exclusive full screen draws past every other window, so an overlay cannot be seen.
pub fn exclusive_fullscreen() -> bool { unsafe { SHQueryUserNotificationState().is_ok_and(|s| s == QUNS_RUNNING_D3D_FULL_SCREEN) } }

/// Copies one part of the screen. Nothing outside this rectangle is read.
pub fn capture(r: Rect) -> Result<RgbImage, String> {
    if r.w < 1 || r.h < 1 { return Err("The game window has no visible area".into()); }
    unsafe {
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, r.w, r.h);
        let old = SelectObject(mem, bmp.into());
        let copied = BitBlt(mem, 0, 0, r.w, r.h, Some(screen), r.x, r.y, SRCCOPY);
        let mut info = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: r.w, biHeight: -r.h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() }, ..Default::default() };
        let mut px = vec![0u8; (r.w * r.h * 4) as usize];
        let lines = GetDIBits(mem, bmp, 0, r.h as u32, Some(px.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS);
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        if copied.is_err() || lines != r.h { return Err("Windows did not allow the screen to be read".into()); }
        Ok(RgbImage::from_fn(r.w as u32, r.h as u32, |x, y| { let i = ((y * r.w as u32 + x) * 4) as usize; image::Rgb([px[i + 2], px[i + 1], px[i]]) }))
    }
}
/// True when nothing covers the window at these points.
pub fn uncovered(w: isize, r: Rect) -> bool {
    (0..3).all(|i| (0..4).all(|j| unsafe {
        let p = POINT { x: r.x + r.w * (2 * i + 1) / 6, y: r.y + r.h * (2 * j + 1) / 8 };
        GetAncestor(WindowFromPoint(p), GA_ROOT) == h(w)
    }))
}

pub fn cursor() -> (i32, i32) { let mut p = POINT::default(); unsafe { let _ = GetCursorPos(&mut p); } (p.x, p.y) }
/// Only asked while the overlay is being dragged.
pub fn button_down() -> bool { unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000 != 0 } }
pub fn root_at(x: i32, y: i32) -> isize { unsafe { GetAncestor(WindowFromPoint(POINT { x, y }), GA_ROOT).0 as isize } }
/// Takes "Move" out of the window's own menu, which also stops dragging it by the title bar.
pub fn lock_move(w: isize, on: bool) { unsafe { if on { let _ = DeleteMenu(GetSystemMenu(h(w), false), SC_MOVE, MF_BYCOMMAND); } else { let _ = GetSystemMenu(h(w), true); } } }
pub fn set_cursor(x: i32, y: i32) { unsafe { let _ = SetCursorPos(x, y); } }
fn mouse(dx: i32, dy: i32, data: i32, flags: MOUSE_EVENT_FLAGS) -> bool {
    let i = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: 0 } } };
    unsafe { SendInput(&[i], std::mem::size_of::<INPUT>() as i32) == 1 }
}
pub fn move_to(x: i32, y: i32) -> bool {
    unsafe {
        let (l, t, w, hh) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN));
        let n = |v: i32, o: i32, s: i32| (((v - o) as f64 + 0.5) * 65536.0 / s as f64) as i32;
        mouse(n(x, l, w), n(y, t, hh), 0, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)
    }
}
/// Where a window is on the screen.
pub fn bounds(w: isize) -> Option<Rect> { let mut r = RECT::default(); unsafe { GetWindowRect(h(w), &mut r).ok()?; } Some(Rect { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top }) }
/// Three pixels right and back. The game only notices what is under the mouse when the mouse moves.
pub fn wiggle(x: i32, y: i32) { for dx in [3, 0] { move_to(x + dx, y); std::thread::sleep(std::time::Duration::from_millis(35)); } }
pub fn click() -> bool { let a = mouse(0, 0, 0, MOUSEEVENTF_LEFTDOWN); std::thread::sleep(std::time::Duration::from_millis(45)); mouse(0, 0, 0, MOUSEEVENTF_LEFTUP) && a }
pub fn wheel(down: bool) -> bool { mouse(0, 0, if down { -120 } else { 120 }, MOUSEEVENTF_WHEEL) }
