//! Keeps the overlay window beside the edge of the game window.
use crate::{config::Overlay, win::{self, Layer}, App};
use scanner::layout::Rect;
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering::SeqCst};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::{Foundation::{HWND, LPARAM, WPARAM}, UI::{Accessibility::*, WindowsAndMessaging::*}};

#[derive(Default)]
pub struct State { pub target: isize, pub exe: String, pub title: String, pub hwnd: isize, pub expanded: bool, pub hidden: bool, pub through: bool, pub typing: bool, pub scanning: bool, pub shown: bool, /** The remote or virtual computer in this window shows something else than the game. */ pub unseen: bool, pub main_was_hidden: bool, /** Detached by hand, so auto attach leaves it alone. */ pub ignore: isize, last: Option<(Rect, bool)> }

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Status { pub attached: bool, pub title: String, pub exe: String, pub expanded: bool, pub hidden: bool, pub visible: bool, pub click_through: bool, pub scanning: bool, pub fullscreen: bool }

/// Where the overlay goes inside the game's content area `c`. `k` turns page pixels into screen pixels.
pub fn position(c: Rect, o: &Overlay, expanded: bool, k: f64) -> Rect {
    let k = k * o.scale / 100.0;
    let side = matches!(o.edge.as_str(), "left" | "right" | "free");
    let (w, h) = if expanded { (o.width, o.height) } else if side { (o.tab_width, o.tab_length) } else { (o.tab_length, o.tab_width) };
    let (w, h) = (((w * k).round() as i32).min(c.w), ((h * k).round() as i32).min(c.h));
    let inset = (o.inset * k).round() as i32;
    // The tab's own place decides, and the open panel is pushed back inside when it would stick out.
    let along = |room: i32, size: i32| ((room as f64 * o.along) as i32).clamp(0, (room - size).max(0));
    let (x, y) = match o.edge.as_str() {
        "left" => (inset, along(c.h, h)), "top" => (along(c.w, w), inset), "bottom" => (along(c.w, w), c.h - h - inset),
        "free" => ((c.w as f64 * o.x) as i32, (c.h as f64 * o.y) as i32), _ => (c.w - w - inset, along(c.h, h)),
    };
    Rect { x: c.x + x.clamp(0, (c.w - w).max(0)), y: c.y + y.clamp(0, (c.h - h).max(0)), w, h }
}

pub fn status(app: &AppHandle) -> Status {
    let a = app.state::<App>();
    let s = a.overlay.lock().unwrap();
    Status { attached: s.target != 0, title: s.title.clone(), exe: s.exe.clone(), expanded: s.expanded, hidden: s.hidden, visible: s.shown, click_through: s.through, scanning: s.scanning, fullscreen: s.target != 0 && win::exclusive_fullscreen() }
}
pub fn announce(app: &AppHandle) { let s = status(app); crate::refresh_tray(app, &s); let _ = app.emit("status", s); }

/// Brings the overlay in line with the game window. Cheap enough to run on every move event.
pub fn sync(app: &AppHandle) {
    let a = app.state::<App>();
    let o = a.config.lock().unwrap().overlay.clone();
    let mut s = a.overlay.lock().unwrap();
    if s.target == 0 || s.hwnd == 0 { return; }
    if !win::usable(s.target) && !unsafe { IsWindow(Some(win::h(s.target))).as_bool() } { drop(s); detach(app, true); return; }
    let front = win::foreground();
    let ours = win::pid(front) == std::process::id();
    let show = !s.hidden && !s.scanning && !s.unseen && win::usable(s.target) && !win::minimised(s.target) && (!o.hide_unfocused || front == s.target || ours);
    let was = s.shown;
    if show {
        if let Some(c) = win::client(s.target).filter(|c| c.w > 60 && c.h > 60) {
            let r = position(c, &o, s.expanded, win::scale(s.target));
            // Over the game while it is played. Otherwise directly above the game, so every other window can cover it.
            let top = front == s.target || (o.always_on_top && !o.hide_unfocused);
            if s.last != Some((r, top)) || !was || !top { win::place(s.hwnd, r, if top { Layer::Top } else { Layer::Above(s.target) }); s.last = Some((r, top)); }
            s.shown = true;
        }
    } else if was { win::hide(s.hwnd); s.shown = false; s.last = None; }
    let changed = s.shown != was;
    drop(s);
    if changed { announce(app); }
}

pub fn attach(app: &AppHandle, target: isize) -> Result<(), String> {
    if !win::usable(target) || !win::allowed(target) { return Err("That window is no longer open".into()); }
    let a = app.state::<App>();
    let o = a.config.lock().unwrap().overlay.clone();
    let hwnd = crate::overlay_window(app)?;
    {
        let mut s = a.overlay.lock().unwrap();
        s.hwnd = hwnd; s.ignore = 0; s.target = target; s.title = win::title(target); s.exe = win::processes().get(&win::pid(target)).cloned().unwrap_or_default();
        s.hidden = false; s.unseen = false; s.last = None; s.expanded = if o.remember_expanded { o.expanded } else { false };
        s.main_was_hidden = false;
    }
    watch(target);
    if o.minimise_main { if let Some(m) = app.get_webview_window("main") { if m.is_visible().unwrap_or(false) { let _ = m.hide(); a.overlay.lock().unwrap().main_was_hidden = true; } } }
    if win::minimised(target) || o.hide_unfocused { win::focus(target); }
    sync(app);
    announce(app);
    Ok(())
}
/// `closed` means that the game went away by itself.
pub fn detach(app: &AppHandle, closed: bool) {
    let a = app.state::<App>();
    let back = {
        let mut s = a.overlay.lock().unwrap();
        if s.target == 0 { return; }
        win::hide(s.hwnd);
        s.ignore = if closed { 0 } else { s.target };
        s.target = 0; s.shown = false; s.last = None; s.typing = false;
        std::mem::take(&mut s.main_was_hidden)
    };
    a.scan.cancel();
    watch(0);
    if back || !closed { crate::show_main(app); }
    if closed { let _ = app.emit("target-closed", ()); }
    announce(app);
}
pub fn set_expanded(app: &AppHandle, on: bool) { app.state::<App>().overlay.lock().unwrap().expanded = on; sync(app); announce(app); }
pub fn set_hidden(app: &AppHandle, on: bool) { app.state::<App>().overlay.lock().unwrap().hidden = on; sync(app); announce(app); }
pub fn set_through(app: &AppHandle, on: bool) {
    let a = app.state::<App>();
    a.overlay.lock().unwrap().through = on;
    let main_too = a.config.lock().unwrap().window.click_through;
    if let Some(w) = app.get_webview_window("overlay") { let _ = w.set_ignore_cursor_events(on); }
    if let Some(w) = app.get_webview_window("main") { let _ = w.set_ignore_cursor_events(on && main_too); }
    announce(app);
}
/// The overlay normally refuses the keyboard, so the game keeps it. A text field asks for it while it is in use.
pub fn set_typing(app: &AppHandle, on: bool) {
    let target = { let a = app.state::<App>(); let mut s = a.overlay.lock().unwrap(); if s.typing == on { return; } s.typing = on; s.target };
    if let Some(w) = app.get_webview_window("overlay") { let _ = w.set_focusable(on); if on { let _ = w.set_focus(); } else if target != 0 && win::pid(win::foreground()) == std::process::id() { win::focus(target); } }
}

/// Follows the mouse while its button stays down. Working in screen pixels avoids every zoom and scaling problem.
pub fn drag(app: &AppHandle, resize: bool) {
    let app = app.clone();
    std::thread::spawn(move || {
        let a = app.state::<App>();
        let (target, expanded) = { let s = a.overlay.lock().unwrap(); (s.target, s.expanded) };
        let Some(c) = win::client(target) else { return };
        let from = win::cursor();
        let o0 = a.config.lock().unwrap().overlay.clone();
        let k = win::scale(target) * o0.scale / 100.0;
        let r = position(c, &o0, expanded, win::scale(target));
        while win::button_down() {
            let (x, y) = win::cursor();
            let (dx, dy) = (x - from.0, y - from.1);
            {
                let o = &mut a.config.lock().unwrap().overlay;
                if resize {
                    // The edge that touches the game's border stays where it is.
                    let sx = if o.edge == "right" { -1 } else { 1 };
                    let sy = if o.edge == "bottom" { -1 } else { 1 };
                    o.width = ((r.w + dx * sx) as f64 / k).clamp(200.0, 900.0); o.height = ((r.h + dy * sy) as f64 / k).clamp(140.0, 1400.0);
                } else {
                    // Close to a border, a free overlay lines up with it.
                    let near = |v: i32, size: i32, room: i32| if !o.snap { v } else if v.abs() < 14 { 0 } else if (room - size - v).abs() < 14 { room - size } else { v };
                    let (px, py) = (near(r.x + dx - c.x, r.w, c.w), near(r.y + dy - c.y, r.h, c.h));
                    let (fx, fy) = ((r.x + dx - c.x) as f64 / c.w.max(1) as f64, (r.y + dy - c.y) as f64 / c.h.max(1) as f64);
                    match o.edge.as_str() { "top" | "bottom" => o.along = fx.clamp(0.0, 0.98), "free" => { o.x = (px as f64 / c.w.max(1) as f64).clamp(0.0, 0.98); o.y = (py as f64 / c.h.max(1) as f64).clamp(0.0, 0.98); } _ => o.along = fy.clamp(0.0, 0.98) }
                }
            }
            sync(&app);
            std::thread::sleep(std::time::Duration::from_millis(8));
        }
        let o = a.config.lock().unwrap().overlay.clone();
        let _ = app.emit_to("overlay", "moved", serde_json::json!({ "along": o.along, "x": o.x, "y": o.y, "width": o.width.round(), "height": o.height.round() }));
    });
}

// ------------------------------------------------------------- window events
static THREAD: AtomicU32 = AtomicU32::new(0);
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
const REWATCH: u32 = WM_APP + 1;

fn watch(target: isize) { let t = THREAD.load(SeqCst); if t != 0 { unsafe { let _ = PostThreadMessageW(t, REWATCH, WPARAM(0), LPARAM(target)); } } }

/// Windows reports foreground, minimise and move changes here. The callbacks run in this process, never in the game.
unsafe extern "system" fn event(_: HWINEVENTHOOK, event: u32, w: HWND, object: i32, _: i32, _: u32, _: u32) {
    let Some(app) = APP.get() else { return };
    if object != OBJID_WINDOW.0 { return; }
    let w = w.0 as isize;
    let a = app.state::<App>();
    let target = a.overlay.lock().unwrap().target;
    if event == EVENT_SYSTEM_FOREGROUND {
        if target == 0 { auto_attach(app, w); }
        sync(app);
    } else if target != 0 && w == target { sync(app); }
}
pub fn auto_attach(app: &AppHandle, w: isize) {
    let o = app.state::<App>().config.lock().unwrap().overlay.clone();
    if !o.auto_attach || w == 0 || !win::client(w).is_some_and(|c| c.w > 300 && c.h > 200) { return; }
    if app.state::<App>().overlay.lock().unwrap().ignore == w { return; }
    let exe = win::processes().get(&win::pid(w)).cloned().unwrap_or_default();
    if win::is_roblox(&exe, &win::title(w)) || o.apps.iter().any(|x| x.eq_ignore_ascii_case(&exe)) { let app = app.clone(); std::thread::spawn(move || { let _ = attach(&app, w); }); }
}
pub fn start(app: AppHandle) {
    let _ = APP.set(app);
    std::thread::spawn(|| unsafe {
        let hook = |a: u32, b: u32, pid: u32| SetWinEventHook(a, b, None, Some(event), pid, 0, WINEVENT_OUTOFCONTEXT);
        let mut m = MSG::default();
        let _ = PeekMessageW(&mut m, None, 0, 0, PM_NOREMOVE); // creates the queue
        THREAD.store(windows::Win32::System::Threading::GetCurrentThreadId(), SeqCst);
        let _always = [hook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, 0)];
        let mut own: Vec<HWINEVENTHOOK> = vec![];
        let mut timer = 0;
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            if m.message == REWATCH && m.hwnd.0.is_null() {
                for k in own.drain(..) { let _ = UnhookWinEvent(k); }
                if timer != 0 { let _ = KillTimer(None, timer); timer = 0; }
                if m.lParam.0 != 0 {
                    // Only this one window's process is followed, so an idle desktop costs nothing.
                    let p = win::pid(m.lParam.0);
                    own = vec![hook(EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZEEND, p), hook(EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, p), hook(EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_LOCATIONCHANGE, p)];
                    // A slow second look, in case Windows ever drops an event. Only while attached.
                    timer = SetTimer(None, 0, 1000, None);
                }
                continue;
            }
            if m.message == WM_TIMER { if let Some(app) = APP.get() { sync(app); } continue; }
            let _ = TranslateMessage(&m);
            DispatchMessageW(&m);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    const C: Rect = Rect { x: 100, y: 50, w: 1600, h: 900 };
    fn o() -> Overlay { Overlay::default() }
    #[test]
    fn sits_inside_the_right_edge() { let r = position(C, &o(), false, 1.0); assert_eq!((r.x + r.w, r.w, r.h), (1700, 34, 118)); assert_eq!(r.y, 50 + 153); }
    #[test]
    fn every_edge_and_zoom_stays_inside() {
        for edge in ["left", "right", "top", "bottom", "free"] { for along in [0.0, 0.5, 1.0] { for k in [1.0, 1.25, 1.5, 2.0] { for e in [true, false] { for inset in [0.0, 30.0] {
            let r = position(C, &Overlay { edge: edge.into(), along, inset, x: along, y: along, ..o() }, e, k);
            assert!(r.x >= C.x && r.y >= C.y && r.x + r.w <= C.x + C.w && r.y + r.h <= C.y + C.h, "{edge} {along} {k} {r:?}");
        } } } } }
    }
    #[test]
    fn shrinks_to_a_tiny_window() { let r = position(Rect { x: 0, y: 0, w: 200, h: 150 }, &o(), true, 2.0); assert_eq!((r.w, r.h), (200, 150)); }
    #[test]
    fn follows_monitors_left_of_the_main_one() { let r = position(Rect { x: -1920, y: 0, w: 1920, h: 1080 }, &o(), false, 1.0); assert_eq!(r.x + r.w, 0); }
}
