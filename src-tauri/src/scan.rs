//! Runs a scan the user asked for against the real screen. Nothing here runs at any other time.
use crate::{overlay, win, App};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::RgbImage;
use scanner::{egg, layout::Rect, merge::Merger, session::{self, Host, Options, Outcome, Progress, Stop}, Engine};
use serde::Serialize;
use serde_json::{json, Value};
use std::{sync::{atomic::{AtomicBool, Ordering::SeqCst}, Mutex}, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct Scan { pub engine: Mutex<Option<Engine>>, pub running: AtomicBool, cancelled: AtomicBool, finished: AtomicBool }
impl Scan {
    pub fn cancel(&self) { self.cancelled.store(true, SeqCst); }
    pub fn finish(&self) { self.finished.store(true, SeqCst); }
    /// The recognition data is only unpacked when it is first needed.
    pub fn with<T>(&self, threshold: f32, f: impl FnOnce(&Engine) -> T) -> T {
        let mut g = self.engine.lock().unwrap_or_else(|e| e.into_inner());
        let e = g.get_or_insert_with(Engine::default);
        e.threshold = threshold;
        f(e)
    }
}

pub fn png(img: &RgbImage) -> String {
    let mut out = std::io::Cursor::new(vec![]);
    let _ = img.write_to(&mut out, image::ImageFormat::Png);
    format!("data:image/png;base64,{}", STANDARD.encode(out.into_inner()))
}
fn describe(o: Outcome, mode: &str, ms: u64) -> Value {
    let items: Vec<Value> = o.items.iter().map(|m| {
        let mut v = serde_json::to_value(m).unwrap_or_default();
        if let Some(c) = scanner::merge::key(&m.reading).and_then(|k| o.crops.get(&k)) { v["crop"] = json!(png(c)); }
        v
    }).collect();
    json!({ "mode": mode, "ms": ms, "captures": o.captures, "complete": o.complete, "note": o.note, "items": items })
}

struct Live { app: AppHandle, target: isize, start: Instant, mode: String, input: bool, cursor: Option<(i32, i32)>, width: Option<i32> }
impl Live {
    fn client(&self) -> Result<Rect, Stop> { win::client(self.target).filter(|c| c.w > 0 && c.h > 0).ok_or_else(|| Stop::Lost("The game window is gone".into())) }
    /// Input is only sent right after checking that it can reach nothing but the game.
    fn aim(&mut self, x: i32, y: i32) -> Result<(), Stop> {
        if !self.input { return Err(Stop::Failed("This kind of scan never moves the mouse".into())); }
        let c = self.client()?;
        let (sx, sy) = (c.x + x, c.y + y);
        if x < 0 || y < 0 || x >= c.w || y >= c.h { return Err(Stop::Failed("The target is outside the game".into())); }
        // Checked before every movement, so the mouse is never pulled back from the user.
        self.check(None)?;
        if self.cursor.map_or(true, |(x, y)| (x - sx).abs() > 3 || (y - sy).abs() > 3) { win::move_to(sx, sy); std::thread::sleep(Duration::from_millis(60)); }
        // From the right edge the wiggle would leave the game, so it goes the other way round there.
        win::wiggle(if x + 3 < c.w { sx } else { sx - 3 }, sy);
        self.cursor = Some(win::cursor());
        self.check(None)?;
        let (cx, cy) = win::cursor();
        if (cx - sx).abs() > 3 || (cy - sy).abs() > 3 { return Err(Stop::Lost("The mouse could not be moved there".into())); }
        if win::root_at(cx, cy) != self.target { return Err(Stop::Lost("Another window is in front of the game".into())); }
        Ok(())
    }
}
impl Host for Live {
    fn capture(&mut self) -> Result<RgbImage, Stop> {
        let c = self.client()?;
        // The inventory is on the left, so the rest of the game is never copied.
        let w = self.width.unwrap_or((c.w / 2).max(700)).min(c.w);
        win::capture(Rect { w, ..c }).map_err(Stop::Failed)
    }
    fn check(&mut self, area: Option<Rect>) -> Result<(), Stop> {
        let a = self.app.state::<App>();
        if a.scan.cancelled.load(SeqCst) { return Err(Stop::Cancelled); }
        if !win::usable(self.target) { return Err(if self.input { Stop::Lost("The game window was closed".into()) } else { Stop::Failed("The game window was closed".into()) }); }
        if win::minimised(self.target) || win::foreground() != self.target { return Err(Stop::Lost("The game is no longer in front".into())); }
        if let Some((x, y)) = self.cursor { let (cx, cy) = win::cursor(); if (cx - x).abs() > 8 || (cy - y).abs() > 8 { return Err(Stop::Lost("Stopped because you moved the mouse".into())); } }
        if let Some(r) = area { let c = self.client()?; if !win::uncovered(self.target, Rect { x: c.x + r.x, y: c.y + r.y, ..r }) { return Err(Stop::Lost("Another window covers the inventory".into())); } }
        Ok(())
    }
    fn click(&mut self, x: i32, y: i32) -> Result<(), Stop> { self.aim(x, y)?; if win::click() { Ok(()) } else { Err(Stop::Failed("Windows did not accept the click".into())) } }
    fn wheel(&mut self, x: i32, y: i32, n: i32) -> Result<(), Stop> {
        self.aim(x, y)?;
        for _ in 0..n.abs() { self.check(None)?; if !win::wheel(n > 0) { return Err(Stop::Failed("Windows did not accept the scrolling".into())); } std::thread::sleep(Duration::from_millis(18)); }
        Ok(())
    }
    fn sleep(&mut self, d: Duration) { std::thread::sleep(d); }
    fn elapsed(&self) -> Duration { self.start.elapsed() }
    fn finished(&self) -> bool { self.app.state::<App>().scan.finished.load(SeqCst) }
    fn progress(&mut self, p: Progress) { let mut v = serde_json::to_value(p).unwrap_or_default(); v["mode"] = json!(self.mode); let _ = self.app.emit("scan-progress", v); }
}

pub fn start(app: &AppHandle, mode: String, o: Options) -> Result<(), String> {
    let a = app.state::<App>();
    let target = a.overlay.lock().unwrap().target;
    let target = if target != 0 { target } else {
        let apps = a.config.lock().unwrap().overlay.apps.clone();
        let l: Vec<_> = win::list(&apps).into_iter().filter(|w| w.roblox).collect();
        match l.len() { 1 => l[0].hwnd.parse().unwrap_or(0), 0 => return Err("Roblox wasn’t detected. Launch Roblox and try again.".into()), _ => return Err("Several Roblox windows are open. Choose the one you want with Show on Roblox first.".into()) }
    };
    if a.scan.running.swap(true, SeqCst) { return Err("A scan is already running".into()); }
    a.scan.cancelled.store(false, SeqCst);
    a.scan.finished.store(false, SeqCst);
    a.overlay.lock().unwrap().scanning = true;
    let app = app.clone();
    std::thread::spawn(move || {
        crate::set_escape(&app, true);
        overlay::sync(&app);
        crate::buddy::sync(&app);
        overlay::announce(&app);
        let progress = crate::progress_window(&app, target);
        let start = Instant::now();
        let before = win::cursor();
        let input = mode == "auto";
        let mut live = Live { app: app.clone(), target, start, mode: mode.clone(), input, cursor: None, width: o.panel.map(|p| p.x + p.w + 40) };
        let result = (|| {
            // SetForegroundWindow is allowed here because the user just clicked or pressed the shortcut.
            win::focus(target);
            for n in (1..=if input { 3 } else { 1 }).rev() {
                live.progress(Progress { step: if input { format!("Starting in {n}. Keep the mouse still.") } else { "Starting".into() }, ..Default::default() });
                for _ in 0..10 { if app.state::<App>().scan.cancelled.load(SeqCst) { return Err(Stop::Cancelled); } std::thread::sleep(Duration::from_millis(if input { 100 } else { 40 })); }
            }
            live.start = Instant::now();
            app.state::<App>().scan.with(o.threshold, |e| match mode.as_str() { "auto" => session::automatic(e, &mut live, o), "assisted" => session::assisted(e, &mut live, o), _ => session::single(e, &mut live, o) })
        })();
        if live.cursor.is_some_and(|c| c == win::cursor()) { win::set_cursor(before.0, before.1); }
        if let Some(w) = progress { win::hide(w); }
        let a = app.state::<App>();
        crate::set_escape(&app, false);
        a.overlay.lock().unwrap().scanning = false;
        a.scan.running.store(false, SeqCst);
        overlay::sync(&app);
        crate::buddy::sync(&app);
        overlay::announce(&app);
        match result {
            Ok(r) => { let v = describe(r, &mode, start.elapsed().as_millis() as u64); let _ = app.emit("scan-done", v); }
            Err(s) => { let _ = app.emit("scan-failed", json!({ "text": s.text(), "cancelled": s == Stop::Cancelled, "mode": mode })); }
        }
    });
    Ok(())
}

/// Reads pictures the user chose. The same recognition as a live scan.
pub fn pictures(app: &AppHandle, images: Vec<String>, o: Options) -> Result<Value, String> {
    let start = Instant::now();
    let mut m = Merger::default();
    let mut crops = std::collections::HashMap::new();
    let mut empty = 0;
    let n = images.len();
    for (i, t) in images.iter().enumerate() {
        let data = STANDARD.decode(t.split_once(',').map_or(t.as_str(), |x| x.1)).map_err(|_| "A picture could not be read")?;
        let img = image::load_from_memory(&data).map_err(|_| "A file is not a picture this app can read. Use PNG, JPG, WebP or BMP.")?.to_rgb8();
        if img.width() < 60 || img.height() < 40 || img.width() > 10000 || img.height() > 10000 { return Err("A picture is too small or too large".into()); }
        let f = app.state::<App>().scan.with(o.threshold, |e| e.read(&img, o.panel, o.manual))?;
        if f.readings.is_empty() { empty += 1; }
        m.add(&f.readings);
        for r in f.readings.iter().filter(|r| !r.partial) { if let Some(k) = scanner::merge::key(r) { crops.insert(k, scanner::crop(&img, r.rect)); } }
        let _ = app.emit("scan-progress", Progress { step: format!("Picture {} of {n}", i + 1), captures: i as u32 + 1, recognised: m.len(), fraction: Some((i + 1) as f32 / n as f32), ..Default::default() });
    }
    if m.is_empty() { return Err("No inventory rows were found in the picture. It should show the inventory list with item names.".into()); }
    let note = if empty > 0 { format!("{empty} of {n} pictures showed no inventory rows") } else { "Only what the pictures show was read".into() };
    Ok(describe(Outcome { items: m.result(), crops, captures: n as u32, complete: false, note }, "pictures", start.elapsed().as_millis() as u64))
}

#[derive(Serialize)]
pub struct Shot { image: String, width: i32, height: i32, frame: scanner::Frame, egg: Option<Rect> }
/// One picture of the game with everything that was recognised, for calibration and the preview.
pub fn snapshot(app: &AppHandle, o: Options) -> Result<Shot, String> {
    let a = app.state::<App>();
    let target = a.overlay.lock().unwrap().target;
    let target = if target != 0 { target } else { let apps = a.config.lock().unwrap().overlay.apps.clone(); win::list(&apps).into_iter().find(|w| w.roblox).and_then(|w| w.hwnd.parse().ok()).ok_or("Roblox wasn’t detected. Launch Roblox and try again.")? };
    a.overlay.lock().unwrap().scanning = true;
    overlay::sync(app);
    crate::buddy::sync(app);
    let main = app.get_webview_window("main").filter(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false));
    win::focus(target);
    std::thread::sleep(Duration::from_millis(450));
    let c = win::client(target);
    let ok = win::foreground() == target && c.is_some();
    let img = if ok { win::capture(c.unwrap()) } else { Err("The game window could not be brought to the front".into()) };
    a.overlay.lock().unwrap().scanning = false;
    overlay::sync(app);
    crate::buddy::sync(app);
    if let Some(w) = main { let _ = w.set_focus(); }
    let img = img?;
    let frame = a.scan.with(o.threshold, |e| e.read(&img, o.panel, o.manual))?;
    Ok(Shot { width: img.width() as i32, height: img.height() as i32, egg: egg::find(&img).map(|e| e.0), frame, image: png(&img) })
}
