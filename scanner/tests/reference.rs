use image::{imageops, Rgb, RgbImage};
use scanner::{egg, glyphs::parse, layout::Rect, merge::Merger, names, session::*, Engine, Level, Reading};
use std::{sync::OnceLock, time::Duration};

fn engine() -> &'static Engine { static E: OnceLock<Engine> = OnceLock::new(); E.get_or_init(Engine::default) }
fn open(f: &str) -> RgbImage { image::open(format!("{}/../tests/fixtures/scanner/{f}", env!("CARGO_MANIFEST_DIR"))).unwrap().to_rgb8() }

#[test]
fn reads_the_users_inventory_screenshot() {
    let f = engine().read(&open("inventory.png"), None, None).unwrap();
    let got: Vec<_> = f.readings.iter().map(|r| (r.name.as_str(), r.quantity, r.cap, r.no_quantity, r.partial)).collect();
    assert_eq!(got, [("Ticket", Some(536), None, false, false), ("Sprinkler Builder", None, None, true, false), ("Gumdrops", Some(257), None, false, false), ("Stinger", Some(10), None, false, false), ("Micro-Converter", Some(5), Some(15), false, false), ("Honeysuckle", Some(41), None, false, false), ("Whirligig", Some(8), Some(100), false, false), ("Field Dice", None, None, false, true)]);
    assert!(f.readings[..7].iter().filter(|r| r.level == Level::High).count() >= 6 && f.readings[..7].iter().all(|r| r.level != Level::Failed), "{:?}", f.readings.iter().map(|r| (&r.name, r.confidence, &r.why)).collect::<Vec<_>>());
    assert_eq!(f.readings[1].id, None, "Sprinkler Builder is not a planner item");
    let t = f.layout.unwrap().thumb.unwrap();
    assert!(t.at_top() && !t.at_bottom(), "{t:?}");
    assert!(t.track_bottom > 780 && t.bottom < 260, "{t:?}");
}
#[test]
fn quantities() {
    for (t, want) in [("x536", Some((536, None))), ("X257", Some((257, None))), ("×10", Some((10, None))), ("x 41", Some((41, None))), ("5/15", Some((5, Some(15)))), ("8/100", Some((8, Some(100)))), ("x1,234,567", Some((1234567, None))), ("1,200/5,000", Some((1200, Some(5000)))), ("109/100", Some((109, Some(100)))),
        ("536", None), ("x", None), ("x12,34", None), ("x,123", None), ("5/", None), ("/15", None), ("5/0", None), ("OFF", None), ("30s", None), ("25%", None), ("", None)] { assert_eq!(parse(t), want, "{t}"); }
}
#[test]
fn names_are_not_confused() {
    let e = engine();
    let id = |t: &str| names::best(t, &e.known).map(|m| m.known.names[0].clone());
    assert_eq!(id("Gumdr0ps").as_deref(), Some("Gumdrops"));
    assert_eq!(id("Heat-Treated Planter").as_deref(), Some("Heat-Treated Planter"));
    assert_eq!(id("Baby Bee Egg").as_deref(), Some("Baby Bee Egg"), "not the Tabby Bee Egg");
    assert_eq!(id("Grants your bees x1.5 attack"), None);
    assert_eq!(id("Oi1").as_deref(), Some("Oil"));
    assert_eq!(id(""), None);
}
#[test]
fn finds_the_egg_open_closed_and_resized() {
    let (r, s) = egg::find(&open("inventory.png")).expect("open egg");
    assert!((r.x + r.w / 2 - 28).abs() < 8 && (r.y + r.h / 2 - 28).abs() < 8, "{r:?} {s}");
    for k in [1.0f32, 0.8, 1.5] {
        let e = open("egg-closed.png");
        let e = imageops::resize(&e, (53.0 * k) as u32, (51.0 * k) as u32, imageops::FilterType::Triangle);
        let mut g = RgbImage::from_pixel(1280, 720, Rgb([216, 179, 42]));
        imageops::overlay(&mut g, &e, 40, 60);
        let (r, s) = egg::find(&g).expect("closed egg");
        assert!((r.x + r.w / 2 - 40 - (27.0 * k) as i32).abs() < 8 && (r.y + r.h / 2 - 60 - (26.0 * k) as i32).abs() < 8, "{k} {r:?} {s}");
    }
    assert!(egg::find(&RgbImage::from_pixel(1280, 720, Rgb([80, 140, 60]))).is_none());
    assert!(egg::find(&open("tab-position.png")).is_none(), "game picture without the button");
}
#[test]
fn game_picture_without_inventory_has_no_rows() { assert!(engine().read(&open("tab-position.png"), None, None).unwrap().readings.is_empty()); }

fn reading(id: &str, q: Option<u64>, c: f32) -> Reading { Reading { id: Some(id.into()), name: id.into(), text: id.into(), quantity: q, cap: None, no_quantity: false, partial: false, confidence: c, level: if c >= 0.75 { Level::High } else { Level::Review }, why: String::new(), rect: Rect::default() } }
#[test]
fn merging_never_adds_up() {
    let mut m = Merger::default();
    m.add(&[reading("oil", Some(5), 0.9), reading("glue", Some(7), 0.9)]);
    assert_eq!(m.add(&[reading("glue", Some(7), 0.95), reading("wax", Some(1), 0.9)]), (1, 1));
    let r = m.result();
    assert_eq!(r.iter().map(|x| (x.reading.name.as_str(), x.reading.quantity, x.seen)).collect::<Vec<_>>(), [("oil", Some(5), 1), ("glue", Some(7), 2), ("wax", Some(1), 1)]);
}
#[test]
fn conflicting_amounts_go_to_review_unless_outvoted() {
    let mut m = Merger::default();
    m.add(&[reading("oil", Some(5), 0.9)]); m.add(&[reading("oil", Some(6), 0.9)]);
    assert_eq!(m.result()[0].reading.level, Level::Review);
    m.add(&[reading("oil", Some(6), 0.9)]); m.add(&[reading("oil", Some(6), 0.9)]);
    let r = &m.result()[0];
    assert_eq!((r.reading.quantity, r.reading.level, r.conflict), (Some(6), Level::High, true));
}
#[test]
fn a_cut_row_never_overrides_a_whole_one() {
    let mut m = Merger::default();
    m.add(&[Reading { partial: true, level: Level::Failed, ..reading("oil", None, 0.5) }]); m.add(&[reading("oil", Some(6), 0.9)]);
    assert_eq!((m.result()[0].reading.quantity, m.result()[0].reading.level), (Some(6), Level::High));
}

/// A game window with a working inventory, built from real row pictures.
struct Sim { rows: Vec<(String, RgbImage)>, scroll: i32, open: bool, notch: i32, time: Duration, clicks: Vec<(i32, i32)>, wheels: u32, stop_after: Option<(u32, Stop)>, user: bool, stuck: bool, checks: u32, last: Progress, no_bar: bool }
const TOP: i32 = 80; const VIEW: i32 = 560;
impl Sim {
    fn new() -> Sim {
        let mut rows = vec![];
        let inv = open("inventory.png");
        for i in 0..7 { rows.push((["Ticket", "Sprinkler Builder", "Gumdrops", "Stinger", "Micro-Converter", "Honeysuckle", "Whirligig"][i].to_string(), imageops::crop_imm(&inv, 0, 128 + 90 * i as u32, 306, 80).to_image())); }
        let labels: std::collections::BTreeMap<String, (String, String)> = serde_json::from_str(&std::fs::read_to_string(format!("{}/../tests/fixtures/scanner/labels.json", env!("CARGO_MANIFEST_DIR"))).unwrap()).unwrap();
        for (f, (name, _)) in labels {
            let img = open(&format!("rows/{f}"));
            let Some(l) = scanner::layout::find(&img, None) else { continue };
            let r = l.rows[0];
            if r.cut_top || r.cut_bottom || l.cell_x < 0 { continue; }
            let c = scanner::crop(&img, Rect { x: l.cell_x, y: r.top, w: l.strip_right - l.cell_x, h: r.bottom - r.top });
            rows.push((name, imageops::resize(&c, 306, 80, imageops::FilterType::Triangle)));
        }
        Sim { rows, scroll: 0, open: false, notch: 60, time: Duration::ZERO, clicks: vec![], wheels: 0, stop_after: None, user: false, stuck: false, checks: 0, last: Progress::default(), no_bar: false }
    }
    fn max(&self) -> i32 { (self.rows.len() as i32 * 90 - 10 - VIEW).max(0) }
}
impl Host for Sim {
    fn capture(&mut self) -> Result<RgbImage, Stop> {
        // The game behind the panel keeps changing.
        let t = self.time.as_millis() as u32;
        let mut g = RgbImage::from_fn(1000, 700, |x, y| Rgb([190u8.wrapping_add(((x + t / 7) % 23) as u8), 160 + ((y + t / 5) % 17) as u8, 40]));
        imageops::overlay(&mut g, &imageops::crop_imm(&open("inventory.png"), 0, 0, 56, 60).to_image(), 0, 0);
        if self.user { self.scroll = (self.scroll + 25).min(self.max()); }
        if self.open {
            for y in TOP..TOP + VIEW { for x in 0..320 { let p = g.get_pixel_mut(x, y as u32); *p = if x < 306 { Rgb([186, 176, 165]) } else if x < 308 { Rgb([150, 148, 152]) } else { Rgb([165, 170, 168]) }; } }
            for (i, (_, r)) in self.rows.iter().enumerate() {
                let y = TOP + i as i32 * 90 - self.scroll;
                for ry in 0..80 { let yy = y + ry; if yy >= TOP && yy < TOP + VIEW { for x in 0..306 { g.put_pixel(x, yy as u32, *r.get_pixel(x, ry as u32)); } } }
            }
            if !self.no_bar {
                let whole = self.rows.len() as i32 * 90 - 10;
                let (len, at) = (VIEW * VIEW / whole, self.scroll * VIEW / whole);
                for y in TOP + at..=(TOP + at + len).min(TOP + VIEW - 1) { for x in 308..320 { g.put_pixel(x, y as u32, Rgb([225, 219, 210])); } }
            }
        }
        Ok(g)
    }
    fn check(&mut self, _: Option<Rect>) -> Result<(), Stop> { self.checks += 1; match &self.stop_after { Some((n, s)) if self.checks > *n => Err(s.clone()), _ => Ok(()) } }
    fn click(&mut self, x: i32, y: i32) -> Result<(), Stop> { self.clicks.push((x, y)); if x < 56 && y < 60 { self.open = !self.open; } Ok(()) }
    fn wheel(&mut self, x: i32, y: i32, n: i32) -> Result<(), Stop> { assert!(self.open && x < 306 && (TOP..TOP + VIEW).contains(&y), "scrolled outside the inventory"); self.wheels += 1; if !self.stuck { self.scroll = (self.scroll + n * self.notch).clamp(0, self.max()); } Ok(()) }
    fn sleep(&mut self, d: Duration) { self.time += d; }
    fn elapsed(&self) -> Duration { self.time }
    fn progress(&mut self, p: Progress) { self.last = p; }
}
fn seen(o: &Outcome) -> Vec<String> { o.items.iter().map(|m| m.reading.name.clone()).collect() }

#[test]
fn automatic_scan_opens_reads_everything_and_closes() {
    let mut s = Sim::new();
    s.scroll = 700;
    let o = automatic(engine(), &mut s, Options::default()).map_err(|e| e.text()).unwrap();
    assert!(o.complete, "{}", o.note);
    let got = seen(&o);
    for (n, _) in &s.rows { assert!(got.contains(n), "missing {n}"); }
    assert_eq!(got.len(), s.rows.len(), "{got:?}");
    assert_eq!((s.clicks.len(), s.open), (2, false), "put back as it was");
    let q = |n: &str| o.items.iter().find(|m| m.reading.name == n).unwrap().reading.quantity;
    assert_eq!((q("Ticket"), q("Micro-Converter"), q("Gingerbread Bear"), q("Turpentine")), (Some(536), Some(5), Some(143), Some(8)));
    assert_eq!(s.last.fraction, Some(1.0));
}
#[test]
fn an_open_inventory_stays_open() { let mut s = Sim::new(); s.open = true; assert!(automatic(engine(), &mut s, Options::default()).map_err(|e| e.text()).unwrap().complete); assert!(s.clicks.is_empty() && s.open); }
#[test]
fn takes_smaller_steps_when_rows_are_skipped() { let mut s = Sim::new(); s.open = true; s.notch = 400; let o = automatic(engine(), &mut s, Options::default()).map_err(|e| e.text()).unwrap(); assert!(o.complete, "{}", o.note); assert_eq!(seen(&o).len(), s.rows.len()); }
#[test]
fn cannot_claim_the_end_when_scrolling_does_nothing() { let mut s = Sim::new(); s.open = true; s.stuck = true; let o = automatic(engine(), &mut s, Options::default()).map_err(|e| e.text()).unwrap(); assert!(!o.complete); assert!(s.wheels < 10); }
#[test]
fn limits_end_a_scan_as_incomplete() { let mut s = Sim::new(); s.open = true; let o = automatic(engine(), &mut s, Options { max_captures: 4, ..Default::default() }).map_err(|e| e.text()).unwrap(); assert!(!o.complete && !o.items.is_empty()); }
#[test]
fn cancel_and_lost_focus_stop_at_once() {
    for stop in [Stop::Cancelled, Stop::Lost("covered".into())] { let mut s = Sim::new(); s.open = true; s.stop_after = Some((6, stop.clone())); assert_eq!(automatic(engine(), &mut s, Options::default()).err(), Some(stop)); let n = s.wheels; assert!(n < 7); }
}
#[test]
fn never_clicks_without_seeing_the_button() {
    struct Blank(u32); impl Host for Blank { fn capture(&mut self) -> Result<RgbImage, Stop> { Ok(RgbImage::from_pixel(1000, 700, Rgb([90, 120, 60]))) } fn check(&mut self, _: Option<Rect>) -> Result<(), Stop> { Ok(()) } fn click(&mut self, _: i32, _: i32) -> Result<(), Stop> { self.0 += 1; Ok(()) } fn wheel(&mut self, _: i32, _: i32, _: i32) -> Result<(), Stop> { self.0 += 1; Ok(()) } fn sleep(&mut self, _: Duration) {} fn elapsed(&self) -> Duration { Duration::ZERO } fn progress(&mut self, _: Progress) {} }
    let mut b = Blank(0);
    for egg in [None, Some([20, 20])] { assert!(automatic(engine(), &mut b, Options { egg, ..Default::default() }).is_err()); }
    assert_eq!(b.0, 0);
}
#[test]
fn assisted_scan_only_watches() {
    let mut s = Sim::new(); s.open = true;
    // The user scrolls a little, stops, and scrolls on.
    struct User(Sim, u32); impl Host for User { fn capture(&mut self) -> Result<RgbImage, Stop> { self.1 += 1; if self.1 % 4 == 0 { self.0.scroll = (self.0.scroll + 130).min(self.0.max()); } self.0.capture() } fn check(&mut self, a: Option<Rect>) -> Result<(), Stop> { self.0.check(a) } fn click(&mut self, _: i32, _: i32) -> Result<(), Stop> { panic!("clicked") } fn wheel(&mut self, _: i32, _: i32, _: i32) -> Result<(), Stop> { panic!("scrolled") } fn sleep(&mut self, d: Duration) { self.0.sleep(d) } fn elapsed(&self) -> Duration { self.0.elapsed() } fn progress(&mut self, p: Progress) { self.0.progress(p) } }
    let mut u = User(s, 0);
    let o = assisted(engine(), &mut u, Options::default()).map_err(|e| e.text()).unwrap();
    assert!(o.complete, "{}", o.note); assert_eq!(seen(&o).len(), u.0.rows.len());
}
#[test]
fn single_reads_the_visible_part_only() { let mut s = Sim::new(); s.open = true; let o = single(engine(), &mut s, Options::default()).map_err(|e| e.text()).unwrap(); assert!(!o.complete); assert!(o.items.len() < 9 && s.wheels == 0 && s.clicks.is_empty()); }
