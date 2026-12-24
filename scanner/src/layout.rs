//! Finds inventory rows by their shape: a grey-green icon cell next to a light text strip.
//! All sizes are multiples of `s`, where 1.0 is the size the game uses on a 1080p screen.
use image::RgbImage;
use serde::{Deserialize, Serialize};

pub const CELL_W: f32 = 96.0;
pub const STRIP_W: f32 = 210.0;
pub const ROW_H: f32 = 80.0;
pub const PITCH: f32 = 90.0;
pub const TITLE_H: f32 = 31.0;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Rect { pub x: i32, pub y: i32, pub w: i32, pub h: i32 }
impl Rect {
    pub fn clip(self, w: u32, h: u32) -> Rect {
        let (x, y) = (self.x.clamp(0, w as i32), self.y.clamp(0, h as i32));
        Rect { x, y, w: (self.x + self.w).clamp(x, w as i32) - x, h: (self.y + self.h).clamp(y, h as i32) - y }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Row { pub top: i32, pub bottom: i32, pub cut_top: bool, pub cut_bottom: bool }

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub struct Thumb { pub track_top: i32, pub track_bottom: i32, pub top: i32, pub bottom: i32 }
impl Thumb {
    /// The thumb's rounded ends stop a few pixels short of the track.
    fn slack(&self) -> i32 { 3.max((self.track_bottom - self.track_top) / 60) }
    /// Close enough to the end of the track that nothing more can be below.
    pub fn at_bottom(&self) -> bool { self.track_bottom - self.bottom <= self.slack() }
    pub fn at_top(&self) -> bool { self.top - self.track_top <= self.slack() }
}

#[derive(Clone, Debug, Serialize)]
pub struct Layout { pub scale: f32, pub cell_x: i32, pub strip_x: i32, pub strip_right: i32, pub rows: Vec<Row>, pub thumb: Option<Thumb>, pub panel: Rect }

pub fn px(img: &RgbImage, x: i32, y: i32) -> [i32; 3] { let p = img.get_pixel(x as u32, y as u32).0; [p[0] as i32, p[1] as i32, p[2] as i32] }
fn lo(p: [i32; 3]) -> i32 { p[0].min(p[1]).min(p[2]) }
fn spread(p: [i32; 3]) -> i32 { p[0].max(p[1]).max(p[2]) - lo(p) }
fn light(p: [i32; 3]) -> bool { lo(p) >= 226 && spread(p) <= 16 }
/// The icon cell is always this colour, with a little of the game showing through.
pub fn is_cell(p: [i32; 3]) -> bool { (p[0] - 212).abs() <= 14 && (p[1] - 220).abs() <= 12 && (p[2] - 218).abs() <= 14 }

/// `within` limits the search to a calibrated panel.
pub fn find(img: &RgbImage, within: Option<Rect>) -> Option<Layout> {
    let (w, h) = (img.width() as i32, img.height() as i32);
    let area = within.unwrap_or(Rect { x: 0, y: 0, w, h }).clip(img.width(), img.height());
    // 1. Unbroken light lines that start right after a piece of icon cell.
    let mut groups: Vec<(i32, i32, i32)> = vec![]; // start, end, votes
    for y in area.y..area.y + area.h {
        let mut x = area.x;
        while x < area.x + area.w {
            if !light(px(img, x, y)) { x += 1; continue; }
            let start = x;
            while x < area.x + area.w && light(px(img, x, y)) { x += 1; }
            let len = x - start;
            if len < 70 || start < 20 { continue; }
            let gap = (len as f32 * 0.02).ceil() as i32 + 1;
            if start - gap < 0 || !is_cell(px(img, start - gap, y)) { continue; }
            match groups.iter_mut().find(|g| (g.0 - start).abs() <= 1 && (g.1 - x).abs() <= 2) { Some(g) => g.2 += 1, None => groups.push((start, x, 1)) }
        }
    }
    let &(strip_x, strip_right, votes) = groups.iter().max_by_key(|g| g.2 * (g.1 - g.0))?;
    if votes < 4 { return None; }
    let s = (strip_right - strip_x) as f32 / STRIP_W;
    let cell_x = strip_x - (CELL_W * s).round() as i32;
    // 2. Rows are the vertical stretches where both the strip's edge and the cell's edge are visible.
    let e = (2.0 * s).round().max(1.0) as i32;
    let on = |y: i32| {
        let strip = light(px(img, strip_x + e, y)) as i32 + light(px(img, strip_right - 1 - e, y)) as i32;
        let cell = is_cell(px(img, strip_x - 1 - e, y)) as i32 + is_cell(px(img, (cell_x + e).max(0), y)) as i32;
        cell == 2 || strip + cell >= 3
    };
    let mut parts: Vec<(i32, i32)> = vec![];
    let mut y = area.y;
    while y < area.y + area.h {
        if !on(y) { y += 1; continue; }
        let start = y;
        let mut end = y;
        // Text or an icon that touches an edge may hide a few lines.
        while y < area.y + area.h && (on(y) || y - end < (8.0 * s) as i32) { if on(y) { end = y; } y += 1; }
        parts.push((start, end + 1));
    }
    let row_h = ROW_H * s;
    let mut rows: Vec<Row> = vec![];
    for (a, b) in parts {
        let len = (b - a) as f32;
        if len < 8.0 * s || len > row_h * 1.06 { continue; }
        rows.push(Row { top: a, bottom: b, cut_top: false, cut_bottom: false });
    }
    // 3. A short row is cut by the panel's top or bottom edge. Whole rows, or the title line, tell which.
    let whole: Vec<i32> = rows.iter().filter(|r| (r.bottom - r.top) as f32 >= row_h * 0.955).map(|r| r.top).collect();
    for r in rows.iter_mut() {
        if (r.bottom - r.top) as f32 >= row_h * 0.955 { continue; }
        let from_top = match whole.first() {
            Some(&t) => { let k = (r.top - t) as f32 / (PITCH * s); (k - k.round()).abs() * PITCH * s <= 3.0 * s }
            None => title_line(img, strip_x + e, r.top, r.bottom).map_or(true, |t| (t - r.top) as f32 >= 26.0 * s),
        };
        if from_top { r.cut_bottom = true; } else { r.cut_top = true; r.top = r.bottom - row_h.round() as i32; }
    }
    if rows.is_empty() { return None; }
    let thumb = find_thumb(img, strip_right, s, area, rows.iter().map(|r| r.bottom).max()?);
    let (top, bottom) = (rows.iter().map(|r| r.top).min()?.max(0), rows.iter().map(|r| r.bottom).max()?);
    let (top, bottom) = thumb.map_or((top, bottom), |t| (t.track_top.min(top), t.track_bottom.max(bottom)));
    let right = strip_right + if thumb.is_some() { (16.0 * s) as i32 } else { 0 };
    Some(Layout { scale: s, cell_x, strip_x, strip_right, rows, thumb, panel: Rect { x: cell_x.max(0), y: top, w: right - cell_x.max(0), h: bottom - top } })
}

/// The title part is a little lighter than the description below it.
fn title_line(img: &RgbImage, x: i32, top: i32, bottom: i32) -> Option<i32> {
    let v = |y: i32| lo(px(img, x, y));
    (top + 3..bottom - 3).find(|&y| (v(y - 2) - v(y + 2)) >= 5 && (v(y - 3) - v(y + 2)) >= 5)
}

/// The scrollbar sits just right of the rows: a light thumb on a darker, see-through track.
fn find_thumb(img: &RgbImage, strip_right: i32, s: f32, area: Rect, last_row: i32) -> Option<Thumb> {
    let x = strip_right + (8.0 * s).round() as i32;
    let x2 = strip_right + (11.0 * s).round() as i32;
    if x2 >= img.width() as i32 { return None; }
    let is_thumb = |y: i32| [x, x2].iter().all(|&x| { let p = px(img, x, y); lo(p) >= 200 && spread(p) <= 26 });
    let mut best = (0, 0);
    let mut y = area.y;
    while y < area.y + area.h {
        if !is_thumb(y) { y += 1; continue; }
        let a = y;
        while y < area.y + area.h && is_thumb(y) { y += 1; }
        if y - a > best.1 - best.0 { best = (a, y); }
    }
    if ((best.1 - best.0) as f32) < 14.0 * s { return None; }
    // A neutral grey line separates rows and track for the panel's whole height.
    let edge = strip_right + (0.7 * s).round() as i32;
    let frame = |y: i32| { let p = px(img, edge, y); (125..=175).contains(&lo(p)) && spread(p) <= 14 };
    let (mut top, mut bottom) = best;
    let mut miss = 0;
    for y in (area.y..best.0).rev() { if frame(y) { top = y; miss = 0; } else { miss += 1; if miss as f32 > 6.0 * s { break; } } }
    miss = 0;
    for y in best.1..area.y + area.h { if frame(y) { bottom = y + 1; miss = 0; } else { miss += 1; if miss as f32 > 20.0 * s { break; } } }
    // Where the game behind is too similar to tell, the rows still show how far down the panel goes at least.
    let bottom = bottom.max(last_row);
    Some(Thumb { track_top: top, track_bottom: bottom, top: best.0, bottom: best.1 })
}
