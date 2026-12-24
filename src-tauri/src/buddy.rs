//! The bee: a small window that is always there. A click opens the menu out of it, another click folds the menu back.
//! While the menu is open it hangs on the bee's side, and both move as one.
//! The page (src/planner/stage.ts) draws the opening and closing.
use crate::{hwnd, win, App};
use scanner::layout::Rect;
use serde_json::json;
use std::sync::{atomic::{AtomicBool, AtomicU64, Ordering::SeqCst}, Mutex};
use tauri::{menu::{ContextMenu as _, Menu}, AppHandle, Emitter, Manager, Wry};

pub struct BeeMenu(pub Menu<Wry>);
const SIZE: f64 = 104.0;
/// Room for a few words beside the bee, until it was clicked for the first time.
const WORDS: f64 = 250.0;
/// Counts openings and closings, so a late timer never hides a menu that was opened again.
static TURN: AtomicU64 = AtomicU64::new(0);
/// How far the bee reaches into the menu.
const OVER: f64 = 30.0;
/// Where the bee sits on the open menu: on its right side or its left one, and how far down.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Dock { right: bool, down: i32 }
static DOCK: Mutex<Option<Dock>> = Mutex::new(None);
static MOVING: AtomicBool = AtomicBool::new(false);

/// Hangs a menu of this size on the bee. The bee only moves when there is no room for both.
fn hang(bee: Rect, size: (i32, i32), area: Rect, over: i32, above: i32) -> (Rect, Rect, Dock) {
    let out = bee.w - over;
    let (w, h) = (size.0.min(area.w - out), size.1.min(area.h));
    let (to_right, to_left) = (area.x + area.w - (bee.x + out), bee.x + over - area.x);
    let right = to_right < w && to_left > to_right;
    let x = if right { bee.x + over - w } else { bee.x + out };
    let x = if right { x.max(area.x).min(area.x + area.w - w - out) } else { x.max(area.x + out).min(area.x + area.w - w) };
    let y = (bee.y - above).min(area.y + area.h - h).max(area.y);
    let d = Dock { right, down: (bee.y - y).clamp(0, (h - bee.h).max(0)) };
    let menu = Rect { x, y, w, h };
    (menu, sits(menu, bee, d, over), d)
}
fn sits(menu: Rect, bee: Rect, d: Dock, over: i32) -> Rect { Rect { x: if d.right { menu.x + menu.w - over } else { menu.x - bee.w + over }, y: menu.y + d.down, ..bee } }
fn areas(app: &AppHandle) -> Vec<Rect> { app.available_monitors().unwrap_or_default().iter().map(|m| { let r = m.work_area(); Rect { x: r.position.x, y: r.position.y, w: r.size.width as i32, h: r.size.height as i32 } }).collect() }
/// The menu window's handle. It is kept, because asking the main thread for it can wait for ever while a lock is held.
fn main_window(app: &AppHandle) -> Option<isize> {
    static MAIN: std::sync::OnceLock<isize> = std::sync::OnceLock::new();
    if let Some(h) = MAIN.get() { return Some(*h); }
    let h = hwnd(&app.get_webview_window("main")?).ok()?;
    Some(*MAIN.get_or_init(|| h))
}
/// Puts the hidden menu beside the bee, ready to be opened.
pub fn dock(app: &AppHandle) {
    *DOCK.lock().unwrap() = None;
    if let Some((bee, at)) = shown(app).and_then(|h| Some((h, win::bounds(h)?))) { dock_to(app, bee, at); }
}
fn dock_to(app: &AppHandle, bee: isize, b: Rect) {
    let Some(w) = app.get_webview_window("main") else { return };
    let _ = w.unminimize(); let _ = w.unmaximize();
    let Ok(m) = hwnd(&w) else { return };
    let Some(size) = win::bounds(m) else { return };
    let mid = (b.x + b.w / 2, b.y + b.h / 2);
    let Some(area) = areas(app).into_iter().find(|a| mid.0 >= a.x && mid.0 < a.x + a.w && mid.1 >= a.y && mid.1 < a.y + a.h) else { return };
    let k = win::scale(bee);
    // The first time the bee still has its words beside it. The menu takes their place.
    let b = Rect { w: b.h, ..b };
    let (menu, bee_at, d) = hang(b, (size.w, size.h), area, (OVER * k) as i32, (36.0 * k) as i32);
    MOVING.store(true, SeqCst);
    win::move_all(&[(m, menu), (bee, bee_at)]);
    MOVING.store(false, SeqCst);
    *DOCK.lock().unwrap() = Some(d);
    hold_at(app, bee_at, true);
}
/// Keeps the bee on the menu's side when the menu was resized or moved in another way.
pub fn follow(app: &AppHandle) {
    if MOVING.load(SeqCst) || !menu_open(app) { return; }
    let at = *DOCK.lock().unwrap();
    let (Some(d), Some(bee), Some(m)) = (at, shown(app), main_window(app)) else { return };
    let (Some(b), Some(menu)) = (win::bounds(bee), win::bounds(m)) else { return };
    let down = d.down.min((menu.h - b.h).max(0));
    let mut at = sits(menu, b, Dock { down, ..d }, (OVER * win::scale(bee)) as i32);
    // A menu as large as the screen takes the bee inside.
    if let Some(a) = areas(app).into_iter().find(|a| menu.x + menu.w / 2 >= a.x && menu.x + menu.w / 2 < a.x + a.w && menu.y + menu.h / 2 >= a.y && menu.y + menu.h / 2 < a.y + a.h) { at.x = at.x.max(a.x).min(a.x + a.w - at.w); }
    if at != b { win::place(bee, at, win::Layer::Top); hold_at(app, at, true); }
}

/// The bee's window, when it is on the screen.
pub fn shown(app: &AppHandle) -> Option<isize> { app.get_webview_window("buddy").and_then(|w| hwnd(&w).ok()).filter(|h| win::usable(*h)) }
/// Never call this from the main thread: creating a window waits for it.
pub fn sync(app: &AppHandle) {
    let a = app.state::<App>();
    let b = a.config.lock().unwrap().buddy.clone();
    let scanning = a.overlay.lock().unwrap().scanning;
    // During a scan nothing may lie over the game's inventory.
    if !b.on || scanning || a.quitting.load(SeqCst) { hush(app); if let Some(h) = shown(app) { win::hide(h); } if !b.on { *DOCK.lock().unwrap() = None; } return; }
    let areas = areas(app);
    let main = app.primary_monitor().ok().flatten().map(|m| { let r = m.work_area(); Rect { x: r.position.x, y: r.position.y, w: r.size.width as i32, h: r.size.height as i32 } });
    let open = menu_open(app);
    let one = a.making.lock().unwrap();
    let w = match app.get_webview_window("buddy") { Some(w) => w, None => match crate::builder(app, "buddy", "buddy.html").title("HiveLens bee").inner_size(SIZE, SIZE).decorations(false).shadow(false).resizable(false).skip_taskbar(true).focusable(false).focused(false).always_on_top(true).build() { Ok(w) => w, Err(_) => return } };
    let Ok(h) = hwnd(&w) else { return };
    drop(one);
    let k = win::scale(h);
    let place = spot(&b, &areas, main.or(areas.first().copied()).unwrap_or(Rect { x: 0, y: 0, w: 1280, h: 720 }), k);
    // On an open menu it stays where it is. Only the room for its words goes away.
    let seen = win::usable(h);
    let docked = DOCK.lock().unwrap().is_some();
    let place = if open && docked { let Some(b) = win::bounds(h) else { return }; Rect { w: place.w, h: place.h, ..b } } else { place };
    if win::usable(h) && win::bounds(h) == Some(place) { return; }
    win::place(h, place, win::Layer::Top);
    // The bee was switched on while the menu is open: the menu comes to it.
    // Windows shows the bee a little later, so its place is passed on instead of asked for.
    if open && !docked && !seen { dock_to(app, h, place); announce(app, true); }
}
/// Where the user left it. If that monitor is gone, or it was never moved: the left side of the main monitor.
fn spot(b: &crate::config::Buddy, areas: &[Rect], main: Rect, k: f64) -> Rect {
    let (w, h) = (((if b.met { SIZE } else { WORDS }) * k).round() as i32, (SIZE * k).round() as i32);
    let (x, y) = (b.left as i32, b.top as i32);
    let mid = (x + h / 2, y + h / 2);
    if b.placed && areas.iter().any(|a| mid.0 >= a.x && mid.0 < a.x + a.w && mid.1 >= a.y && mid.1 < a.y + a.h) { return Rect { x, y, w, h }; }
    Rect { x: main.x + (20.0 * k) as i32, y: main.y + main.h * 2 / 5, w, h }
}

pub fn menu_open(app: &AppHandle) -> bool { main_window(app).is_some_and(|w| win::usable(w) && !win::minimised(w)) }
/// Tells the pages where the menu grows from, in the menu page's own units.
pub fn announce(app: &AppHandle, open: bool) {
    TURN.fetch_add(1, SeqCst);
    let Some(m) = app.get_webview_window("main").and_then(|w| hwnd(&w).ok()) else { return };
    let zoom = app.state::<App>().config.lock().unwrap().window.scale.clamp(50.0, 200.0) / 100.0;
    let at = shown(app).and_then(win::bounds).zip(win::client(m)).map(|(b, c)| { let k = win::scale(m) * zoom; (((b.x + b.h / 2 - c.x) as f64 / k), ((b.y + b.h / 2 - c.y) as f64 / k)) });
    let side = DOCK.lock().unwrap().map(|d| if d.right { "right" } else { "left" });
    let _ = app.emit("menu", json!({ "open": open, "x": at.map(|p| p.0), "y": at.map(|p| p.1), "side": side }));
}
/// Hides the folded menu. The bee goes back to its own place if it had to make room.
fn put_away(app: &AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.hide(); } *DOCK.lock().unwrap() = None; sync(app); }
pub fn fold(app: &AppHandle) {
    announce(app, false);
    let (app, turn) = (app.clone(), TURN.load(SeqCst));
    // The page hides the window when it has folded. This is for a page that does not answer.
    std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(1500)); if TURN.load(SeqCst) == turn { put_away(&app); } });
}

// ------------------------------------------------------------- the speech bubble
const BUBBLE: (f64, f64) = (264.0, 128.0);
/// How far the bubble's window reaches over the bee's, whose top is empty.
const NEAR: f64 = 8.0;
static SAID: Mutex<Option<(String, bool)>> = Mutex::new(None);
/// The bubble's window, when it is on the screen.
pub fn bubble(app: &AppHandle) -> Option<isize> { app.get_webview_window("bubble").and_then(|w| hwnd(&w).ok()).filter(|h| win::usable(*h)) }
/// Above the bee, or below it when there is no room. Also tells where the bee's middle is inside the bubble's window.
fn over(bee: Rect, area: Rect, k: f64) -> (Rect, bool, i32) {
    let (w, h, near) = ((BUBBLE.0 * k) as i32, (BUBBLE.1 * k) as i32, (NEAR * k) as i32);
    let mid = bee.x + bee.h / 2;
    // One line of text needs about half of the window.
    let below = bee.y + near - h / 2 < area.y;
    let x = (mid - w / 2).min(area.x + area.w - w).max(area.x);
    (Rect { x, y: if below { bee.y + bee.h - near } else { bee.y + near - h }, w, h }, below, mid - x)
}
fn hold(app: &AppHandle, moved: bool) { if let Some(b) = shown(app).and_then(win::bounds) { hold_at(app, b, moved); } }
fn hold_at(app: &AppHandle, bee: Rect, moved: bool) {
    let said = SAID.lock().unwrap().clone(); // The lock is free again before anything waits for the main thread.
    if let (Some((text, still)), Some(h)) = (said, app.get_webview_window("bubble").and_then(|w| hwnd(&w).ok())) {
        let mid = (bee.x + bee.h / 2, bee.y + bee.h / 2);
        let l = areas(app);
        let Some(area) = l.iter().find(|a| mid.0 >= a.x && mid.0 < a.x + a.w && mid.1 >= a.y && mid.1 < a.y + a.h).or(l.first()).copied() else { return };
        let k = win::scale(h);
        let (at, below, tail) = over(bee, area, k);
        win::place(h, at, win::Layer::Top);
        let _ = app.emit_to("bubble", "say", json!({ "text": text, "tail": tail as f64 / k, "below": below, "still": still, "moved": moved }));
    }
}
fn hush(app: &AppHandle) { if SAID.lock().unwrap().take().is_some() { if let Some(h) = bubble(app) { win::hide(h); } } }
#[tauri::command(async)] pub fn buddy_say(app: AppHandle, text: String, still: bool) {
    let a = app.state::<App>();
    if shown(&app).is_none() || a.overlay.lock().unwrap().scanning { return; }
    {
        let _one = a.making.lock().unwrap();
        if app.get_webview_window("bubble").is_none() {
            let Ok(w) = crate::builder(&app, "bubble", "bubble.html").title("HiveLens bubble").inner_size(BUBBLE.0, BUBBLE.1).decorations(false).shadow(false).resizable(false).skip_taskbar(true).focusable(false).focused(false).always_on_top(true).build() else { return };
            // Words must never catch a click that was meant for the game.
            let _ = w.set_ignore_cursor_events(true);
        }
    }
    *SAID.lock().unwrap() = Some((text.chars().take(160).collect(), still));
    hold(&app, false);
}
#[tauri::command(async)] pub fn buddy_quiet(app: AppHandle) {
    if SAID.lock().unwrap().is_none() { return; }
    let _ = app.emit_to("bubble", "say", ());
    std::thread::sleep(std::time::Duration::from_millis(180));
    hush(&app);
}
/// For the bubble's page, which is not ready yet when the first words are said.
#[tauri::command(async)] pub fn buddy_said(app: AppHandle) { hold(&app, false); }

#[tauri::command(async)] pub fn menu_state(app: AppHandle) -> bool { menu_open(&app) }
#[tauri::command(async)] pub fn toggle_menu(app: AppHandle) {
    let main = main_window(&app).unwrap_or(0);
    // A menu that is hidden behind other windows comes to the front first.
    let seen = [main, 0].contains(&win::foreground()) || win::bounds(main).is_some_and(|r| win::uncovered(main, r));
    if menu_open(&app) && seen { fold(&app); } else { crate::show_main(&app); }
}
#[tauri::command(async)] pub fn hide_menu(app: AppHandle) { TURN.fetch_add(1, SeqCst); put_away(&app); }
#[tauri::command(async)] pub fn buddy_menu(app: AppHandle) { if let Some(w) = app.get_webview_window("buddy") { let _ = app.state::<BeeMenu>().0.popup(w.as_ref().window()); } }
/// Follows the mouse while the button is held. An open menu comes along.
#[tauri::command(async)] pub fn buddy_drag(app: AppHandle) {
    let Some(h) = shown(&app) else { return };
    let menu = main_window(&app).filter(|_| menu_open(&app) && DOCK.lock().unwrap().is_some());
    if menu.is_some() && app.state::<App>().config.lock().unwrap().window.lock { return; }
    let parts: Vec<(isize, Rect)> = [Some(h), menu, bubble(&app)].into_iter().flatten().filter_map(|w| Some((w, win::bounds(w)?))).collect();
    let (from, mut last) = (win::cursor(), (0, 0));
    MOVING.store(true, SeqCst);
    while win::button_down() {
        let (x, y) = win::cursor();
        let by = (x - from.0, y - from.1);
        if by != last { last = by; win::move_all(&parts.iter().map(|(w, r)| (*w, Rect { x: r.x + by.0, y: r.y + by.1, ..*r })).collect::<Vec<_>>()); }
        std::thread::sleep(std::time::Duration::from_millis(7));
    }
    MOVING.store(false, SeqCst);
    if last != (0, 0) { hold(&app, true); }
    if let (true, Some(b)) = (last != (0, 0), win::bounds(h)) { let _ = app.emit_to("buddy", "bee-moved", json!({ "left": b.x, "top": b.y })); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Buddy;
    #[test]
    fn the_bee_never_gets_lost() {
        let one = Rect { x: 0, y: 0, w: 1920, h: 1040 };
        let two = Rect { x: -1600, y: 0, w: 1600, h: 900 };
        let b = |placed, left, top| Buddy { met: true, placed, left, top, ..Default::default() };
        let near = Rect { x: 20, y: 416, w: 104, h: 104 };
        assert_eq!(spot(&b(false, 0.0, 0.0), &[one], one, 1.0), near);
        assert_eq!(spot(&b(true, -900.0, 300.0), &[one, two], one, 1.0), Rect { x: -900, y: 300, w: 104, h: 104 });
        // The second monitor was unplugged.
        assert_eq!(spot(&b(true, -900.0, 300.0), &[one], one, 1.0), near);
        assert_eq!(spot(&Buddy::default(), &[one], one, 1.5).w, 375);
    }
    #[test]
    fn the_menu_hangs_on_the_bee() {
        let area = Rect { x: 0, y: 0, w: 1920, h: 1040 };
        let at = |x, y| hang(Rect { x, y, w: 104, h: 104 }, (1240, 820), area, 30, 36);
        // Room on the right: the bee stays, and is on the menu's left side.
        let (m, b, d) = at(20, 416);
        assert_eq!((m.x, b, d.right), (94, Rect { x: 20, y: 416, w: 104, h: 104 }, false));
        // The bee is at the right side of the screen.
        let (m, b, d) = at(1700, 300);
        assert_eq!((m.x + m.w, b.x, d.right), (1730, 1700, true));
        for x in (-30..1900).step_by(70) { for y in (-20..1020).step_by(80) { for size in [(1240, 820), (3000, 2000), (360, 320)] {
            let (m, b, d) = hang(Rect { x, y, w: 104, h: 104 }, size, area, 30, 36);
            assert!(m.x >= 0 && m.y >= 0 && m.x + m.w <= 1920 && m.y + m.h <= 1040, "{x} {y} {m:?}");
            assert!(b.x >= 0 && b.x + b.w <= 1920 && b.y >= m.y && b.y + b.h <= m.y + m.h, "{x} {y} {b:?} {m:?}");
            assert_eq!(if d.right { m.x + m.w - b.x } else { b.x + b.w - m.x }, 30);
        } } }
    }
    #[test]
    fn the_bubble_stays_on_the_screen_and_points_at_the_bee() {
        let area = Rect { x: -1600, y: 0, w: 1600, h: 1040 };
        for k in [1.0, 1.5] { for x in (-1600..-110).step_by(70) { for y in (0..930).step_by(60) {
            let bee = Rect { x, y, w: 104, h: 104 };
            let (r, below, tail) = over(bee, area, k);
            assert!(r.x >= area.x && r.x + r.w <= area.x + area.w && r.x + tail == bee.x + 52, "{r:?}");
            assert!(if below { r.y > bee.y } else { r.y + r.h <= bee.y + 12 && r.y + r.h / 2 >= area.y }, "{bee:?} {r:?}");
        } } }
    }
}
