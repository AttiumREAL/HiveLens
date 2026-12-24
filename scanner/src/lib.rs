//! Reads Bee Swarm Simulator inventory pictures: finds rows, names items, reads quantities.
//! Works on pictures only. Capturing the screen and moving the mouse live in the app, not here.
pub mod egg; pub mod glyphs; pub mod icons; pub mod layout; pub mod live; pub mod merge; pub mod names; pub mod ocr; pub mod session;
use glyphs::{Glyph, Quantity};
use image::{imageops, GrayImage, Luma, RgbImage};
use layout::{Layout, Rect};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Level { High, Review, Failed }

/// One inventory row as read from one picture.
#[derive(Clone, Debug, Serialize)]
pub struct Reading {
    /// Planner item. None for inventory entries the planner does not track, or an unreadable name.
    pub id: Option<String>,
    pub name: String,
    pub text: String,
    pub quantity: Option<u64>,
    pub cap: Option<u64>,
    /// The row shows no quantity at all, as tools like the Sprinkler Builder do.
    pub no_quantity: bool,
    pub partial: bool,
    pub confidence: f32,
    pub level: Level,
    pub why: String,
    pub rect: Rect,
}
#[derive(Clone, Debug, Serialize)]
pub struct Frame { pub layout: Option<Layout>, pub readings: Vec<Reading> }

/// Positions drawn by the user, relative to one row. Only needed when automatic detection fails.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct Manual { pub panel: Rect, pub icon: Rect, pub name: Rect, pub quantity: Rect }

pub struct Engine { pub known: Vec<names::Known>, pub icons: Vec<icons::Icon>, pub glyphs: Vec<Glyph>, pub threshold: f32 }
impl Default for Engine {
    fn default() -> Self {
        Engine {
            known: names::list(),
            icons: icons::load(include_bytes!("../data/icons.bin")),
            glyphs: [include_str!("../data/glyphs.json"), include_str!("../data/font.json")].iter().flat_map(|t| serde_json::from_str::<Vec<Glyph>>(t).expect("bundled characters")).collect(),
            threshold: 0.75,
        }
    }
}

pub fn crop(img: &RgbImage, r: Rect) -> RgbImage { let r = r.clip(img.width(), img.height()); imageops::crop_imm(img, r.x as u32, r.y as u32, r.w.max(1) as u32, r.h.max(1) as u32).to_image() }

struct Slot { cell: Rect, title: Rect, whole: Rect, partial: bool, title_seen: bool, s: f32 }

impl Engine {
    pub fn read(&self, img: &RgbImage, within: Option<Rect>, manual: Option<Manual>) -> Result<Frame, String> {
        let layout = layout::find(img, within);
        let slots: Vec<Slot> = match (&layout, manual) {
            (Some(l), _) => l.rows.iter().map(|r| {
                let s = l.scale;
                let (hh, cw) = ((layout::ROW_H * s).round() as i32, l.strip_x - l.cell_x);
                Slot {
                    cell: Rect { x: l.cell_x, y: r.top, w: cw, h: hh }, title: Rect { x: l.strip_x, y: r.top, w: l.strip_right - l.strip_x, h: (layout::TITLE_H * s) as i32 },
                    whole: Rect { x: l.cell_x, y: r.top, w: l.strip_right - l.cell_x, h: hh }.clip(img.width(), img.height()),
                    partial: r.cut_top || r.cut_bottom, title_seen: !r.cut_top && (r.bottom - r.top) as f32 >= 27.0 * s, s,
                }
            }).collect(),
            (None, Some(m)) => self.manual_slots(img, m)?,
            (None, None) => vec![],
        };
        let texts = self.titles(img, &slots)?;
        let readings = slots.iter().zip(texts).map(|(s, t)| self.row(img, s, t)).collect();
        Ok(Frame { layout, readings })
    }

    /// Reads all titles in one go: they are stacked into a single picture with space between.
    fn titles(&self, img: &RgbImage, slots: &[Slot]) -> Result<Vec<String>, String> {
        const H: u32 = 64; const GAP: u32 = 46; const W: u32 = 520;
        if slots.is_empty() { return Ok(vec![]); }
        let mut sheet = GrayImage::from_pixel(W + 60, (H + GAP) * slots.len() as u32 + GAP, Luma([245]));
        for (i, s) in slots.iter().enumerate() {
            if !s.title_seen { continue; }
            let c = imageops::grayscale(&crop(img, s.title));
            let c = imageops::resize(&c, (c.width() * H / c.height()).min(W), H, imageops::FilterType::CatmullRom);
            // Stretch contrast so every background becomes the same.
            let hi = c.pixels().map(|p| p.0[0]).max().unwrap_or(255).max(1) as f32;
            let lo = c.pixels().map(|p| p.0[0]).min().unwrap_or(0) as f32;
            if hi - lo < 60.0 { continue; }
            for (x, y, p) in c.enumerate_pixels() { sheet.put_pixel(30 + x, GAP + i as u32 * (H + GAP) + y, Luma([(((p.0[0] as f32 - lo) / (hi - lo)) * 245.0) as u8])); }
        }
        let mut out = vec![String::new(); slots.len()];
        for l in ocr::read(&sheet)? {
            let i = ((l.y + l.h / 2.0 - GAP as f32 / 2.0) / (H + GAP) as f32).max(0.0) as usize;
            if let Some(t) = out.get_mut(i) { if !t.is_empty() { t.push(' '); } t.push_str(&l.text); }
        }
        Ok(out)
    }

    /// Without a detected layout, known names found inside the calibrated panel show where the rows are.
    fn manual_slots(&self, img: &RgbImage, m: Manual) -> Result<Vec<Slot>, String> {
        let k = 2;
        let p = crop(img, m.panel);
        let big = imageops::resize(&imageops::grayscale(&p), p.width() * k, p.height() * k, imageops::FilterType::CatmullRom);
        let panel = m.panel.clip(img.width(), img.height());
        let s = m.icon.w as f32 / layout::CELL_W;
        Ok(ocr::read(&big)?.iter().filter(|l| names::best(&l.text, &self.known).is_some_and(|n| n.score >= 0.85)).map(|l| {
            let dy = panel.y + ((l.y + l.h / 2.0) / k as f32) as i32 - (m.name.y + m.name.h / 2);
            let at = |r: Rect| Rect { y: r.y + dy, ..r };
            let icon = at(m.icon);
            let q = at(m.quantity);
            let end = (icon.y + icon.h).max(q.y + q.h);
            Slot { cell: icon, title: at(m.name), whole: Rect { x: icon.x, y: icon.y, w: m.name.x + m.name.w - icon.x, h: icon.h }.clip(img.width(), img.height()), partial: end > panel.y + panel.h || icon.y < panel.y, title_seen: true, s }
        }).collect())
    }

    fn row(&self, img: &RgbImage, slot: &Slot, text: String) -> Reading {
        let mut r = Reading { id: None, name: text.trim().to_string(), text: text.trim().to_string(), quantity: None, cap: None, no_quantity: false, partial: slot.partial, confidence: 0.0, level: Level::Failed, why: String::new(), rect: slot.whole };
        let found = names::best(&text, &self.known);
        let cell = crop(img, slot.cell);
        // With an exact name only that item's own picture is compared, which is much faster.
        let only = found.as_ref().filter(|m| m.score >= 1.0).map(|m| m.known.id.clone());
        let ranks = match &only { _ if slot.partial => vec![], Some(id) => icons::rank(&cell, self.icons.iter().filter(|i| Some(&i.id) == id.as_ref())), None => icons::rank(&cell, self.icons.iter()) };
        let mut name_score = 0.0;
        let mut icon_ok = None;
        if let Some(m) = &found {
            r.name = m.known.names[0].clone();
            r.id = m.known.id.clone();
            name_score = m.score;
            if let Some(id) = &r.id { icon_ok = ranks.iter().position(|x| x.0 == *id).map(|p| (only.is_none() && p < 5) || ranks[p].1 < 20.0); }
        } else if let [a, b, ..] = &ranks[..] {
            // No readable name: a picture that clearly beats all others is a suggestion for the user to check.
            if a.1 < 12.0 && b.1 - a.1 > 4.0 { if let Some(k) = self.known.iter().find(|k| k.id.as_deref() == Some(&a.0)) { r.id = Some(a.0.clone()); r.name = k.names[0].clone(); name_score = 0.5; } }
        }
        if slot.partial { r.why = "Only part of this row is visible".into(); r.confidence = name_score * 0.5; return r; }
        let set: Vec<&Glyph> = self.glyphs.iter().collect();
        let q = match glyphs::read(&cell, slot.s, &set) {
            Quantity::Value { owned, cap, confidence } => { r.quantity = Some(owned); r.cap = cap; confidence }
            Quantity::None => { r.no_quantity = true; 1.0 }
            Quantity::Unclear => 0.0,
        };
        let named = if name_score >= 1.0 { 1.0 } else { name_score * if icon_ok == Some(true) { 1.0 } else { 0.8 } };
        r.confidence = named.min(q) * if icon_ok == Some(false) && name_score < 1.0 { 0.8 } else { 1.0 };
        let over = matches!((r.quantity, r.cap), (Some(n), Some(c)) if n > c * 4);
        r.why = if name_score == 0.0 { "The name could not be matched to an item" } else if q == 0.0 { "The quantity could not be read" } else if over { "The amount is far above the limit shown" } else if named < self.threshold { "The name is not a sure match" } else if q < self.threshold { "The quantity is not a sure match" } else { "" }.into();
        r.level = if name_score == 0.0 || q == 0.0 { Level::Failed } else if r.confidence >= self.threshold && !over { Level::High } else { Level::Review };
        r
    }
}
