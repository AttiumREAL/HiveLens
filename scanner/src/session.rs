//! The steps of a live scan. The app supplies the screen and the input through `Host`,
//! so every step can be tested against a simulated inventory.
use crate::{crop, egg, layout::{self, Layout, Rect}, merge::{key, Merged, Merger}, Engine, Frame, Manual, Reading};
use image::RgbImage;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, time::Duration};

#[derive(Clone, Debug, PartialEq)]
pub enum Stop { Cancelled, Lost(String), Failed(String) }
impl Stop { pub fn text(&self) -> String { match self { Stop::Cancelled => "Scan cancelled".into(), Stop::Lost(t) | Stop::Failed(t) => t.clone() } } }

pub trait Host {
    /// The game's visible area only.
    fn capture(&mut self) -> Result<RgbImage, Stop>;
    /// Err when the scan has to stop: cancelled, focus lost, or another window in front of this area.
    fn check(&mut self, area: Option<Rect>) -> Result<(), Stop>;
    fn click(&mut self, x: i32, y: i32) -> Result<(), Stop>;
    /// Positive scrolls down.
    fn wheel(&mut self, x: i32, y: i32, notches: i32) -> Result<(), Stop>;
    fn sleep(&mut self, d: Duration);
    fn elapsed(&self) -> Duration;
    /// The user pressed Finish in an assisted scan.
    fn finished(&self) -> bool { false }
    fn progress(&mut self, p: Progress);
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Progress { pub step: String, pub captures: u32, pub recognised: usize, pub uncertain: usize, pub current: Option<String>, pub current_name: String, /** Known only while the scrollbar can be read. */ pub fraction: Option<f32>, pub paused: bool }

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Options { pub max_seconds: u32, pub max_captures: u32, pub max_retries: u32, pub notches: i32, pub delay_ms: u32, pub threshold: f32, pub egg: Option<[i32; 2]>, pub panel: Option<Rect>, pub manual: Option<Manual> }
impl Default for Options { fn default() -> Self { Options { max_seconds: 90, max_captures: 150, max_retries: 3, notches: 2, delay_ms: 180, threshold: 0.75, egg: None, panel: None, manual: None } } }

pub struct Outcome { pub items: Vec<Merged>, pub crops: HashMap<String, RgbImage>, pub captures: u32, pub complete: bool, pub note: String }

struct Run<'a, H: Host> { e: &'a Engine, h: &'a mut H, o: Options, m: Merger, crops: HashMap<String, (f32, RgbImage)>, captures: u32, last: Option<(RgbImage, Frame)>, top: bool, gap: bool }
type Sig = Vec<(String, i32)>;
fn sig(f: &Frame) -> Sig { f.readings.iter().map(|r| (key(r).unwrap_or_default(), r.rect.y)).collect() }
fn tops(l: &Option<Layout>) -> Vec<i32> { l.as_ref().map(|l| l.rows.iter().map(|r| r.top).collect()).unwrap_or_default() }
fn names(r: &[Reading]) -> Vec<String> { r.iter().filter_map(key).collect() }

impl<H: Host> Run<'_, H> {
    fn limits(&mut self) -> Result<(), Stop> {
        if self.h.elapsed().as_secs() >= self.o.max_seconds as u64 { return Err(Stop::Failed("The scan reached its time limit".into())); }
        if self.captures >= self.o.max_captures { return Err(Stop::Failed("The scan reached its picture limit".into())); }
        Ok(())
    }
    /// Waits until two pictures in a row show the rows in the same place, then reads one.
    fn settled(&mut self) -> Result<Frame, Stop> {
        let mut before: Option<Vec<i32>> = None;
        for _ in 0..12 {
            self.h.check(self.area())?;
            let img = self.h.capture()?;
            let now = tops(&layout::find(&img, self.o.panel));
            if before.as_ref() == Some(&now) || (now.is_empty() && self.o.manual.is_some()) { return self.read(img); }
            before = Some(now);
            self.h.sleep(Duration::from_millis(60));
        }
        let img = self.h.capture()?;
        self.read(img)
    }
    fn area(&self) -> Option<Rect> { self.last.as_ref().and_then(|l| l.1.layout.as_ref().map(|l| l.panel)).or(self.o.panel) }
    fn read(&mut self, img: RgbImage) -> Result<Frame, Stop> {
        self.captures += 1;
        let f = self.e.read(&img, self.o.panel, self.o.manual).map_err(Stop::Failed)?;
        self.last = Some((img, f.clone()));
        Ok(f)
    }
    fn add(&mut self, f: &Frame) {
        self.m.add(&f.readings);
        let img = &self.last.as_ref().unwrap().0;
        for r in f.readings.iter().filter(|r| !r.partial) { if let Some(k) = key(r) { if self.crops.get(&k).map_or(true, |c| c.0 < r.confidence) { self.crops.insert(k, (r.confidence, crop(img, r.rect))); } } }
    }
    fn tell(&mut self, step: &str, f: Option<&Frame>, paused: bool) {
        let all = self.m.result();
        let tracked = |m: &&Merged| m.reading.id.is_some();
        let last = f.and_then(|f| f.readings.iter().rev().find(|r| r.id.is_some()));
        let fraction = f.and_then(|f| f.layout.as_ref()).and_then(|l| l.thumb).map(|t| { let room = (t.track_bottom - t.track_top) - (t.bottom - t.top); if room <= 3 { 1.0 } else { ((t.top - t.track_top) as f32 / room as f32).clamp(0.0, 1.0) } });
        let p = Progress { step: step.into(), captures: self.captures, recognised: all.iter().filter(tracked).count(), uncertain: all.iter().filter(tracked).filter(|m| m.reading.level != crate::Level::High).count(), current: last.and_then(|r| r.id.clone()), current_name: last.map(|r| r.name.clone()).unwrap_or_default(), fraction, paused };
        self.h.progress(p);
    }
    fn outcome(self, complete: bool, note: String) -> Outcome { Outcome { items: self.m.result(), crops: self.crops.into_iter().map(|(k, v)| (k, v.1)).collect(), captures: self.captures, complete, note } }
}
fn run<'a, H: Host>(e: &'a Engine, h: &'a mut H, o: Options) -> Run<'a, H> { Run { e, h, o, m: Merger::default(), crops: HashMap::new(), captures: 0, last: None, top: false, gap: false } }

/// Reads only what is on screen now.
pub fn single<H: Host>(e: &Engine, h: &mut H, o: Options) -> Result<Outcome, Stop> {
    let mut r = run(e, h, o);
    let f = r.settled()?;
    if f.readings.is_empty() { return Err(Stop::Failed("No inventory rows are visible. Open your inventory and try again.".into())); }
    r.add(&f);
    r.tell("Done", Some(&f), false);
    Ok(r.outcome(false, "Only the visible part was read".into()))
}

/// The user scrolls. This only watches, and sends no input at all.
pub fn assisted<H: Host>(e: &Engine, h: &mut H, o: Options) -> Result<Outcome, Stop> {
    let mut r = run(e, h, o);
    r.tell("Open your inventory, then scroll from top to bottom", None, false);
    let mut before: Vec<i32> = vec![];
    let mut done: Vec<i32> = vec![];
    let mut last_names: Vec<String> = vec![];
    let mut bottom = false;
    loop {
        if r.h.finished() { break; }
        r.limits()?;
        match r.h.check(None) { Err(Stop::Lost(t)) => { r.tell(&t, None, true); before.clear(); r.h.sleep(Duration::from_millis(400)); continue; } x => x? }
        let img = r.h.capture()?;
        let l = layout::find(&img, r.o.panel);
        let now = tops(&l);
        let calibrated = r.o.manual.is_some() && l.is_none();
        // Read once the rows rest in a new place. Scrolling by whole rows keeps places, so the scrollbar is compared too.
        let place: Vec<i32> = now.iter().copied().chain(l.as_ref().and_then(|l| l.thumb).map(|t| t.top)).collect();
        if (!now.is_empty() && place == before && place != done) || calibrated {
            let f = r.read(img)?;
            let seen = names(&f.readings);
            if !seen.is_empty() && seen != last_names {
                if !last_names.is_empty() && !seen.iter().any(|n| last_names.contains(n)) && !seen.iter().all(|n| r.m.result().iter().any(|m| key(&m.reading).as_ref() == Some(n))) { r.gap = true; }
                r.add(&f);
                last_names = seen;
            }
            // A row cut off below means there is more, whatever the scrollbar suggests.
            if let Some(l) = &l { if let Some(t) = l.thumb { r.top |= t.at_top(); bottom |= t.at_bottom() && !l.rows.last().is_some_and(|r| r.cut_bottom); } }
            let gap = r.gap;
            r.tell(if gap { "Some rows went by too fast. Scroll back up slowly." } else { "Keep scrolling" }, Some(&f), false);
            done = place.clone();
            // Going over everything again from the top clears a gap.
            if gap && l.as_ref().and_then(|l| l.thumb).is_some_and(|t| t.at_top()) { r.gap = false; bottom = false; }
            if r.top && bottom && !r.gap { return Ok(r.outcome(true, String::new())); }
        }
        before = place;
        let d = r.o.delay_ms.max(60) as u64;
        r.h.sleep(Duration::from_millis(d));
    }
    if r.m.is_empty() { return Err(Stop::Failed("No inventory rows were seen".into())); }
    let complete = r.top && bottom && !r.gap;
    let note = if complete { "" } else if r.gap { "Some rows may have been skipped" } else if !r.top { "The top of the inventory was not seen" } else { "The bottom of the inventory was not seen" };
    Ok(r.outcome(complete, note.into()))
}

/// Opens the inventory if needed, scrolls through it, and puts it back as it was.
pub fn automatic<H: Host>(e: &Engine, h: &mut H, o: Options) -> Result<Outcome, Stop> {
    let mut r = run(e, h, o);
    r.tell("Looking for the inventory", None, false);
    r.h.check(None)?;
    let mut opened = None;
    let mut f = r.settled()?;
    if f.layout.is_none() && f.readings.is_empty() {
        let img = &r.last.as_ref().unwrap().0;
        // Never click unless the button itself is recognised, also when its place was calibrated.
        let found = egg::find(img);
        let spot = match (found, r.o.egg) {
            (Some((b, _)), Some([x, y])) if (b.x + b.w / 2 - x).abs() > b.w * 2 || (b.y + b.h / 2 - y).abs() > b.h * 2 => None,
            (Some((b, _)), _) => Some((b.x + b.w / 2, b.y + b.h / 2)),
            _ => None,
        }.ok_or_else(|| Stop::Failed("The inventory button was not found. Open the inventory yourself, or use an assisted scan.".into()))?;
        r.tell("Opening the inventory", None, false);
        r.h.check(None)?;
        r.h.click(spot.0, spot.1)?;
        for _ in 0..15 {
            r.h.sleep(Duration::from_millis(200));
            f = r.settled()?;
            if f.layout.is_some() || !f.readings.is_empty() { break; }
        }
        if f.layout.is_none() && f.readings.is_empty() { return Err(Stop::Failed("The inventory did not open".into())); }
        opened = Some(spot);
    }
    let result = scroll_through(&mut r, f);
    // Close it again only when this scan opened it and nothing went wrong.
    if let (Some((x, y)), Ok(_)) = (opened, &result) { if r.h.check(None).is_ok() { let _ = r.h.click(x, y); } }
    let (complete, note) = match result {
        Ok(x) => x,
        // Limits still leave useful readings. A lost window or a cancel does not.
        Err(Stop::Failed(t)) if !r.m.is_empty() => (false, t),
        Err(s) => return Err(s),
    };
    Ok(r.outcome(complete, note))
}

fn scroll_through<H: Host>(r: &mut Run<'_, H>, mut f: Frame) -> Result<(bool, String), Stop> {
    // With a calibration the panel's place is known even when the rows' colours are not recognised.
    let drawn = r.o.panel.filter(|_| r.o.manual.is_some());
    let middle = move |f: &Frame| -> Result<(i32, i32), Stop> { f.layout.as_ref().map(|l| ((l.strip_x + l.strip_right) / 2, l.panel.y + l.panel.h / 2)).or(drawn.filter(|_| !f.readings.is_empty()).map(|p| (p.x + p.w / 2, p.y + p.h / 2))).ok_or_else(|| Stop::Failed("The inventory is no longer visible".into())) };
    let pause = Duration::from_millis(r.o.delay_ms as u64);
    r.tell("Going to the top", Some(&f), false);
    let mut same = 0;
    while same < 2 {
        if f.layout.as_ref().and_then(|l| l.thumb).is_some_and(|t| t.at_top()) { break; }
        r.limits()?;
        let (x, y) = middle(&f)?;
        r.h.check(r.area())?;
        r.h.wheel(x, y, -10)?;
        r.h.sleep(pause);
        let next = r.settled()?;
        if sig(&next) == sig(&f) { same += 1; } else { same = 0; }
        f = next;
    }
    r.top = true;
    let mut step = r.o.notches.clamp(1, 10);
    let mut retries = 0;
    let mut still = 0;
    loop {
        r.limits()?;
        r.add(&f);
        r.tell("Reading your inventory", Some(&f), false);
        let thumb = f.layout.as_ref().and_then(|l| l.thumb);
        // Two signs are needed for the end: nothing moves any more, and the scrollbar agrees or cannot be read.
        if still >= 1 && thumb.is_some_and(|t| t.at_bottom()) { return Ok((!r.gap, if r.gap { "Some rows may have been skipped".into() } else { String::new() })); }
        if still >= 3 { return Ok(if thumb.is_none() && !r.gap { (true, String::new()) } else { (false, "The bottom of the inventory could not be confirmed".into()) }); }
        let (x, y) = middle(&f)?;
        r.h.check(r.area())?;
        r.h.wheel(x, y, step)?;
        r.h.sleep(pause);
        let mut next = r.settled()?;
        if sig(&next) == sig(&f) { still += 1; continue; }
        still = 0;
        // Neighbouring pictures must share an item. If not, go back and take smaller steps.
        let shares = |a: &Frame, b: &Frame| { let n = names(&a.readings); names(&b.readings).iter().any(|x| n.contains(x)) };
        while !shares(&f, &next) {
            retries += 1;
            if retries > r.o.max_retries { r.gap = true; break; }
            r.limits()?;
            r.h.check(r.area())?;
            r.h.wheel(x, y, -step)?;
            r.h.sleep(pause);
            step = (step / 2).max(1);
            next = r.settled()?;
        }
        f = next;
    }
}
