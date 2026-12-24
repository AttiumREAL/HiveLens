//! Live tracking, only while the user has it switched on and the game is in front:
//! reads the pickup messages (bottom right) and the honey counter (top), and nothing else on the screen.
//! It never sends input, and every picture is dropped as soon as it was read.
use crate::{win, App};
use scanner::{layout::Rect, live::{self, Pickup, Steady, Tracker}, names};
use serde_json::json;
use std::{sync::atomic::Ordering::SeqCst, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter, Manager};

/// Where messages appear, in screen pixels.
fn corner(c: Rect) -> Rect { let (w, h) = ((c.w * 3 / 10).max(420).min(c.w), (c.h * 35 / 100).max(260).min(c.h)); Rect { x: c.x + c.w - w, y: c.y + c.h - h, w, h } }
fn top(c: Rect) -> Rect { let w = c.w * 7 / 10; Rect { x: c.x + (c.w - w) / 2, y: c.y, w, h: (c.h * 9 / 100).max(80).min(c.h) } }
fn meets(a: Rect, b: Rect) -> bool { a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h }
/// True when only the game or this program's own overlay is there, so no other window is ever read.
fn clear(target: isize, own: &[isize], r: Rect) -> bool { (0..4).all(|i| (0..4).all(|j| { let w = win::root_at(r.x + r.w * (2 * i + 1) / 8, r.y + r.h * (2 * j + 1) / 8); w == target || own.contains(&w) })) }

fn game_exe(a: &App) -> String { a.overlay.lock().unwrap().exe.clone() }

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let known = names::list();
        let (mut tracker, mut steady) = (Tracker::default(), Steady::default());
        let (mut state, mut looked, mut game) = ("off", Instant::now(), (0isize, false));
        let mut seen = Instant::now();
        let mut honey_at: Option<Instant> = None;
        let mut place: Option<Rect> = None; // of the honey counter, inside the game
        let mut last: Option<(Vec<Rect>, image::RgbImage, Vec<Pickup>)> = None;
        let mut missed = 0;
        let mut hidden: Vec<isize> = vec![];
        loop {
            let a = app.state::<App>();
            if a.quitting.load(SeqCst) { return; }
            let on = a.config.lock().unwrap().live.on;
            std::thread::sleep(Duration::from_millis(if on { 350 } else { 700 }));
            let (attached, overlay, scanning) = { let s = a.overlay.lock().unwrap(); (s.target, if s.shown { s.hwnd } else { 0 }, s.scanning) };
            let front = win::foreground();
            // Looking up a program's name is slow, so it is only done when another window comes to the front.
            if on && front != game.0 { let apps = a.config.lock().unwrap().overlay.apps.clone(); let exe = win::processes().get(&win::pid(front)).cloned().unwrap_or_default(); game = (front, win::allowed(front) && (front == attached || win::is_roblox(&exe, &win::title(front)) || apps.iter().any(|x| x.eq_ignore_ascii_case(&exe)))); }
            if !on { let was = std::mem::take(&mut a.overlay.lock().unwrap().unseen); missed = 0; if was { crate::overlay::sync(&app); } }
            let ready = on && !scanning && front != 0 && (front == attached || (attached == 0 && game.1)) && !win::minimised(front);
            let now = if !on { "off" } else if ready { "watching" } else { "waiting" };
            // The page may have been opened since, so the state is repeated now and then.
            if now != state || looked.elapsed().as_secs() >= 5 { state = now; looked = Instant::now(); let _ = app.emit("live", json!({ "state": state })); }
            let client = if ready { win::client(front).filter(|c| c.w > 400 && c.h > 300) } else { None };
            // An overlay in front of the messages is left out of pictures. Otherwise it stays visible in recordings.
            let own: Vec<isize> = [overlay, crate::buddy::shown(&app).unwrap_or(0), crate::buddy::bubble(&app).unwrap_or(0)].into_iter().filter(|w| *w != 0).collect();
            for w in &own {
                let cover = client.is_some_and(|c| win::bounds(*w).is_some_and(|o| meets(o, corner(c)) || meets(o, top(c))));
                if cover != hidden.contains(w) { win::hide_from_capture(*w, cover); if cover { hidden.push(*w) } else { hidden.retain(|h| h != w) } }
            }
            let Some(c) = client else {
                // A scan sets exact amounts, which already hold what was picked up before it.
                if !on || scanning || seen.elapsed().as_secs() > 8 { tracker.reset(); }
                steady.reset();
                last = None;
                continue;
            };
            seen = Instant::now();
            let r = corner(c);
            if clear(front, &own, r) { if let Ok(img) = win::capture(r) {
                let bars = live::bars(&img);
                // Unchanged messages do not need to be read again.
                let same = last.as_ref().filter(|(b, old, _)| *b == bars && bars.iter().all(|b| alike(old, &img, *b))).map(|l| l.2.clone());
                if let Some(list) = same.or_else(|| live::pickups(&img, &bars, &known).ok()) {
                    // Honey messages are left to the counter, which is exact.
                    let gains: Vec<Pickup> = tracker.next(&list).into_iter().filter(|p| p.id != "honey").collect();
                    if !gains.is_empty() { let _ = app.emit("live", json!({ "state": state, "gains": gains })); }
                    last = Some((bars, img, list));
                }
            } }
            if honey_at.is_some_and(|t| t.elapsed().as_millis() < 2500) { continue; }
            honey_at = Some(Instant::now());
            let whole = top(c);
            let r = place.map_or(whole, |p| { let x = (c.x + p.x - 30).max(c.x); let y = (c.y + p.y - 12).max(c.y); Rect { x, y, w: (p.w + 110).min(c.x + c.w - x), h: (p.h + 24).min(c.y + c.h - y) } });
            if !clear(front, &own, r) { continue; }
            match win::capture(r).and_then(|i| live::honey(&i)) {
                Ok(Some((n, at))) => { missed = 0; place = Some(Rect { x: r.x + at.x - c.x, y: r.y + at.y - c.y, ..at }); if let Some(n) = steady.accept(n) { let _ = app.emit("live", json!({ "state": state, "honey": n })); } }
                Ok(None) => { place = None; missed += 1; }
                Err(_) => place = None,
            }
            // Inside a remote or virtual computer Windows cannot tell which program is in front, but the honey counter can.
            let remote = front == attached && !win::is_roblox(&game_exe(&a), &win::title(front));
            let unseen = remote && missed >= if a.overlay.lock().unwrap().unseen { 1 } else { 2 };
            let changed = { let mut s = a.overlay.lock().unwrap(); std::mem::replace(&mut s.unseen, unseen) != unseen };
            if changed { crate::overlay::sync(&app); }
        }
    });
}
/// Compares one bar in two pictures. Fading changes it slowly, which is fine: then it is read again.
fn alike(a: &image::RgbImage, b: &image::RgbImage, r: Rect) -> bool {
    if a.dimensions() != b.dimensions() { return false; }
    let mut far = 0u32;
    for y in r.y..r.y + r.h { for x in r.x..r.x + r.w { let (p, q) = (a.get_pixel(x as u32, y as u32).0, b.get_pixel(x as u32, y as u32).0); if p[0].abs_diff(q[0]) > 60 { far += 1; } } }
    far < 6
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_only_a_corner_and_a_strip() {
        for c in [Rect { x: 0, y: 0, w: 1920, h: 1017 }, Rect { x: -800, y: 30, w: 800, h: 600 }] { for r in [corner(c), top(c)] {
            assert!(r.x >= c.x && r.y >= c.y && r.x + r.w <= c.x + c.w && r.y + r.h <= c.y + c.h);
            assert!(r.w * r.h * 4 < c.w * c.h, "{r:?}");
        } }
    }
}
