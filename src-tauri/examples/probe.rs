//! Test helper: reports and moves windows by title. One JSON answer for each line on standard input.
use serde_json::{json, Value};
use std::io::BufRead;
use windows::{core::{BOOL, HSTRING}, Win32::{Foundation::*, Graphics::Gdi::*, UI::{HiDpi::*, WindowsAndMessaging::*}}};

fn find(t: &str) -> HWND {
    unsafe extern "system" fn each(h: HWND, l: LPARAM) -> BOOL { (*(l.0 as *mut Vec<isize>)).push(h.0 as isize); true.into() }
    let mut v: Vec<isize> = vec![];
    unsafe { let _ = EnumWindows(Some(each), LPARAM(&mut v as *mut _ as isize)); }
    v.into_iter().map(|h| HWND(h as *mut _)).find(|h| title(*h) == t).unwrap_or_default()
}
fn title(h: HWND) -> String { let mut b = [0u16; 200]; let n = unsafe { GetWindowTextW(h, &mut b) }; String::from_utf16_lossy(&b[..n as usize]) }
fn info(h: HWND) -> Value {
    if h.0.is_null() { return Value::Null; }
    unsafe {
        let (mut r, mut c, mut p) = (RECT::default(), RECT::default(), POINT::default());
        let _ = GetWindowRect(h, &mut r); let _ = GetClientRect(h, &mut c); let _ = ClientToScreen(h, &mut p);
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        json!({ "x": r.left, "y": r.top, "w": r.right - r.left, "h": r.bottom - r.top, "client": { "x": p.x, "y": p.y, "w": c.right, "h": c.bottom }, "visible": IsWindowVisible(h).as_bool(), "minimised": IsIconic(h).as_bool(), "topmost": ex & WS_EX_TOPMOST.0 != 0, "through": ex & WS_EX_TRANSPARENT.0 != 0, "noactivate": ex & WS_EX_NOACTIVATE.0 != 0, "front": GetForegroundWindow() == h, "scale": GetDpiForWindow(h) as f64 / 96.0 })
    }
}
fn main() {
    unsafe { let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); }
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let a: Value = serde_json::from_str(&line).unwrap_or_default();
        let h = find(a["title"].as_str().unwrap_or(""));
        let n = |k: &str| a[k].as_i64().unwrap_or(0) as i32;
        let out = unsafe {
            match a["do"].as_str().unwrap_or("") {
                "move" => { let _ = SetWindowPos(h, None, n("x"), n("y"), n("w"), n("h"), SWP_NOZORDER | SWP_NOACTIVATE); info(h) }
                "show" => { let _ = ShowWindow(h, SHOW_WINDOW_CMD(n("how"))); info(h) }
                "front" => { let _ = SetForegroundWindow(h); info(h) }
                "close" => { let _ = PostMessageW(Some(h), WM_CLOSE, WPARAM(0), LPARAM(0)); json!(true) }
                "user" => { let mut l = windows::Win32::UI::Input::KeyboardAndMouse::LASTINPUTINFO { cbSize: 8, dwTime: 0 }; let _ = windows::Win32::UI::Input::KeyboardAndMouse::GetLastInputInfo(&mut l); json!({ "idle": windows::Win32::System::SystemInformation::GetTickCount().wrapping_sub(l.dwTime) / 1000, "front": GetForegroundWindow().0 as i64 }) }
                "back" => { let _ = SetForegroundWindow(HWND(a["hwnd"].as_i64().unwrap_or(0) as *mut _)); json!(true) }
                "work" => { let mut m = MONITORINFO { cbSize: 40, ..Default::default() }; let _ = GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTOPRIMARY), &mut m); json!({ "x": m.rcWork.left, "y": m.rcWork.top, "w": m.rcWork.right - m.rcWork.left, "h": m.rcWork.bottom - m.rcWork.top }) }
                "retitle" => { let _ = SetWindowTextW(h, &HSTRING::from(a["to"].as_str().unwrap_or(""))); json!(true) }
                "shot" => {
                    // Only the area of the named test window.
                    let r = &info(h)["client"]; let g = |k: &str| r[k].as_i64().unwrap_or(0) as i32; let (w, hh) = (g("w"), g("h"));
                    let s = GetDC(None); let m = CreateCompatibleDC(Some(s)); let b = CreateCompatibleBitmap(s, w, hh); let o = SelectObject(m, b.into());
                    let _ = BitBlt(m, 0, 0, w, hh, Some(s), g("x"), g("y"), SRCCOPY);
                    let mut i = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: 40, biWidth: w, biHeight: -hh, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
                    let mut px = vec![0u8; (w * hh * 4) as usize]; GetDIBits(m, b, 0, hh as u32, Some(px.as_mut_ptr() as *mut _), &mut i, DIB_RGB_COLORS);
                    SelectObject(m, o); let _ = DeleteObject(b.into()); let _ = DeleteDC(m); ReleaseDC(None, s);
                    let img = image::RgbImage::from_fn(w as u32, hh as u32, |x, y| { let k = ((y * w as u32 + x) * 4) as usize; image::Rgb([px[k + 2], px[k + 1], px[k]]) });
                    json!(img.save(a["file"].as_str().unwrap_or("shot.png")).is_ok())
                }
                _ => info(h),
            }
        };
        println!("{out}");
    }
}
