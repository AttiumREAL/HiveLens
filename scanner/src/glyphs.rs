//! Reads the white, black-outlined quantity in the corner of an icon.
//! Each white shape is compared with labelled shapes cut from real screenshots (data/glyphs.json).
use image::{imageops, GrayImage, Luma, RgbImage};
use serde::{Deserialize, Serialize};

pub const GW: u32 = 10;
pub const GH: u32 = 14;

#[derive(Clone, Serialize, Deserialize)]
pub struct Glyph { pub c: char, pub aspect: f32, pub px: Vec<u8>, #[serde(default)] pub from: String }

#[derive(Clone, Debug, PartialEq, Serialize)]
pub enum Quantity { None, Value { owned: u64, cap: Option<u64>, confidence: f32 }, Unclear }

#[derive(Clone)]
pub struct Shape { pub x: i32, pub y: i32, pub w: i32, pub h: i32, pub aspect: f32, pub px: Vec<u8> }

/// Scale the crop so that a row is always this many times its base size. Shapes then have comparable sizes.
const Z: f32 = 4.0;

/// The icon cell enlarged to a fixed size, as one brightness value per pixel.
fn enlarge(cell: &RgbImage, s: f32) -> GrayImage {
    let (w, h) = ((cell.width() as f32 / s * Z) as u32, (cell.height() as f32 / s * Z) as u32);
    let big = imageops::resize(cell, w.max(1), h.max(1), imageops::FilterType::CatmullRom);
    let mut lum = GrayImage::new(big.width(), big.height());
    for (x, y, p) in big.enumerate_pixels() { lum.put_pixel(x, y, Luma([p.0[0].min(p.0[1]).min(p.0[2])])); }
    lum
}
/// Brings back the thin dark outline that resizing washes out.
fn sharpen(g: &GrayImage, amount: f32) -> GrayImage {
    let soft = imageops::blur(g, 0.8 * Z);
    let mut out = g.clone();
    for (o, b) in out.pixels_mut().zip(soft.pixels()) { let v = o.0[0] as f32; o.0[0] = (v + (v - b.0[0] as f32) * amount).clamp(0.0, 255.0) as u8; }
    out
}

/// `cell` is the icon cell. Returns the white shapes that could be characters, left to right.
pub fn shapes(cell: &RgbImage, s: f32) -> Vec<Shape> { shapes_at(&enlarge(cell, s), 226) }

fn shapes_at(lum: &GrayImage, level: u8) -> Vec<Shape> {
    let (w, h) = (lum.width() as i32, lum.height() as i32);
    let mut seen = vec![false; (w * h) as usize];
    let mut out = vec![];
    let from_y = (h as f32 * 0.40) as i32;
    for y0 in from_y..h { for x0 in 0..w {
        if seen[(y0 * w + x0) as usize] || lum.get_pixel(x0 as u32, y0 as u32).0[0] < level { continue; }
        let mut stack = vec![(x0, y0)];
        let mut pts = vec![];
        seen[(y0 * w + x0) as usize] = true;
        while let Some((x, y)) = stack.pop() {
            pts.push((x, y));
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let (x, y) = (x + dx, y + dy);
                if x < 0 || y < 0 || x >= w || y >= h || seen[(y * w + x) as usize] || lum.get_pixel(x as u32, y as u32).0[0] < level { continue; }
                seen[(y * w + x) as usize] = true;
                stack.push((x, y));
            }
        }
        let (l, r) = (pts.iter().map(|p| p.0).min().unwrap(), pts.iter().map(|p| p.0).max().unwrap());
        let (t, b) = (pts.iter().map(|p| p.1).min().unwrap(), pts.iter().map(|p| p.1).max().unwrap());
        let (sw, sh) = (r - l + 1, b - t + 1);
        if pts.len() < 160 || sh < (3.0 * Z) as i32 || sh > (30.0 * Z) as i32 || sw > (17.0 * Z) as i32 { continue; }
        // Characters have a dark outline. Highlights inside a picture mostly do not.
        let dark = ring(&pts, lum, w, h);
        if dark < 0.30 { continue; }
        // Soft edges are kept from the original so small text still compares well.
        let mut g = GrayImage::new(sw as u32, sh as u32);
        for &(x, y) in &pts { g.put_pixel((x - l) as u32, (y - t) as u32, Luma([255])); }
        let g = imageops::resize(&g, GW, GH, imageops::FilterType::Triangle);
        out.push(Shape { x: l, y: t, w: sw, h: sh, aspect: sw as f32 / sh as f32, px: g.into_raw() });
    } }
    out.sort_by_key(|s| s.x);
    out
}

/// Share of the shape's surroundings, one base pixel out, that is dark.
fn ring(pts: &[(i32, i32)], lum: &GrayImage, w: i32, h: i32) -> f32 {
    let set: std::collections::HashSet<_> = pts.iter().copied().collect();
    let d = (0.95 * Z).round() as i32;
    let (mut dark, mut all) = (0, 0);
    for &(x, y) in pts {
        for (dx, dy) in [(d, 0), (-d, 0), (0, d), (0, -d)] {
            let q = (x + dx, y + dy);
            if q.0 < 0 || q.1 < 0 || q.0 >= w || q.1 >= h || set.contains(&q) { continue; }
            all += 1;
            if lum.get_pixel(q.0 as u32, q.1 as u32).0[0] < 165 { dark += 1; }
        }
    }
    if all == 0 { 0.0 } else { dark as f32 / all as f32 }
}

/// Distance 0 is identical, 1 is nothing in common.
fn distance(a: &Shape, g: &Glyph) -> f32 {
    let d: f32 = a.px.iter().zip(&g.px).map(|(x, y)| { let d = *x as f32 - *y as f32; d * d }).sum::<f32>() / (GW * GH) as f32 / 65025.0;
    d + 0.35 * (a.aspect - g.aspect).powi(2)
}

/// Best character, its distance, and how much further away the next different character is.
pub fn classify(s: &Shape, set: &[&Glyph]) -> Option<(char, f32, f32)> {
    let mut best: Vec<(char, f32)> = vec![];
    for g in set {
        let d = distance(s, g);
        match best.iter_mut().find(|b| b.0 == g.c) { Some(b) => b.1 = b.1.min(d), None => best.push((g.c, d)) }
    }
    best.sort_by(|a, b| a.1.total_cmp(&b.1));
    let first = *best.first()?;
    Some((first.0, first.1, best.get(1).map_or(1.0, |b| b.1) - first.1))
}

const FAR: f32 = 0.13;

/// Reads the quantity in several ways. Only an answer that they share is trusted.
pub fn read(cell: &RgbImage, s: f32, set: &[&Glyph]) -> Quantity {
    let plain = enlarge(cell, s);
    let (mild, strong) = (sharpen(&plain, 0.8), sharpen(&plain, 1.8));
    let tries = [read_at(&plain, &plain, 226, set), read_at(&plain, &plain, 236, set), read_at(&mild, &plain, 224, set), read_at(&strong, &plain, 214, set), read_at(&strong, &plain, 235, set)];
    let mut votes: Vec<((u64, Option<u64>), u32, f32)> = vec![];
    for t in &tries { if let Quantity::Value { owned, cap, confidence } = t { let k = (*owned, *cap); match votes.iter_mut().find(|v| v.0 == k) { Some(v) => { v.1 += 1; v.2 = v.2.max(*confidence); } None => votes.push((k, 1, *confidence)) } } }
    votes.sort_by(|a, b| b.1.cmp(&a.1).then(b.2.total_cmp(&a.2)));
    let Some(&((owned, cap), n, best)) = votes.first() else { return if tries.iter().all(|t| *t == Quantity::None) { Quantity::None } else { Quantity::Unclear } };
    let confidence = if votes.len() > 1 && votes[1].1 * 3 > n { best.min(0.45) } else if votes.len() > 1 || n == 1 { best.min(0.7) } else { best };
    Quantity::Value { owned, cap, confidence }
}

fn read_at(lum: &GrayImage, plain: &GrayImage, level: u8, set: &[&Glyph]) -> Quantity {
    let all = shapes_at(lum, level);
    // Text is anchored to the right, on one line. The rightmost tall shape sets that line.
    let unit = Z;
    let ok: Vec<(&Shape, char, f32, f32)> = all.iter().filter_map(|x| classify(x, set).filter(|c| c.1 <= FAR && x.h as f32 >= 6.0 * unit).map(|c| (x, c.0, c.1, c.2))).collect();
    // A slash hangs a little below the line.
    let near_line = |a: &Shape, b: &Shape| ((a.y + a.h) - (b.y + b.h)).abs() as f32 <= if a.aspect < 0.42 || b.aspect < 0.42 { 7.0 } else { 3.4 } * unit;
    let mut best: Option<Vec<(&Shape, char, f32, f32)>> = None;
    for end in 0..ok.len() {
        let line: Vec<_> = ok.iter().filter(|o| near_line(o.0, ok[end].0) && o.0.x <= ok[end].0.x).cloned().collect();
        if best.as_ref().map_or(true, |b| line.len() >= b.len()) { best = Some(line); }
    }
    let Some(line) = best else { return if all.iter().any(|x| x.h as f32 >= 9.0 * unit && (x.x + x.w) as f32 > 80.0 * unit) { Quantity::Unclear } else { Quantity::None } };
    // Neighbours in the text touch or nearly touch; a wide gap means a shape was missed or does not belong.
    let mut run = vec![*line.last().unwrap()];
    for o in line.iter().rev().skip(1) { let n = run.last().unwrap(); if (n.0.x - (o.0.x + o.0.w)) as f32 <= 6.5 * unit { run.push(*o); } else { break; } }
    run.reverse();
    if let Some(x) = run.iter().rposition(|c| c.1 == 'x') { run.drain(..x); }
    // A shape that looks like text but matches nothing must not be dropped from the number.
    let (left, right) = (run[0].0.x, run.last().unwrap().0.x + run.last().unwrap().0.w);
    // Before `5/15` there is no x to mark the start, so a shape just left of it counts too.
    let slack = if run[0].1 == 'x' { 0 } else { (13.0 * unit) as i32 };
    let odd = all.iter().any(|x| x.x >= left - slack && x.x + x.w <= right + (20.0 * unit) as i32 && near_line(x, run[0].0) && x.h as f32 >= 6.0 * unit && !run.iter().any(|r| std::ptr::eq(r.0, x)));
    let text: String = run.iter().map(|c| c.1).collect();
    let Some((owned, cap)) = parse(&text) else { return Quantity::Unclear };
    // Bright pixels right next to the number mean that a character was missed.
    let (top, bottom) = (run.iter().filter(|r| r.0.aspect > 0.42).map(|r| r.0.y).min().unwrap_or(run[0].0.y), run[0].0.y + run[0].0.h);
    let bright = |a: i32, b: i32| { let mut n = 0; for y in top + 4..bottom - 4 { for x in a.max(0)..b.min(plain.width() as i32) { if plain.get_pixel(x as u32, y as u32).0[0] >= 229 { n += 1; } } } n };
    let edge = plain.width() as i32 - (1.5 * unit) as i32;
    if odd || bright(right + 6, (right + (12.0 * unit) as i32).min(edge)) > 90 || (run[0].1 != 'x' && bright(left - (9.0 * unit) as i32, left - 6) > 110) { return Quantity::Unclear; }
    let confidence = run.iter().map(|c| (1.0 - c.2 / FAR * 0.6).min(0.4 + c.3 * 12.0)).fold(1.0, f32::min).clamp(0.0, 1.0);
    Quantity::Value { owned, cap, confidence }
}

/// `x536`, `X1,234`, `×10`, `5/15`. Anything else is not a quantity.
pub fn parse(text: &str) -> Option<(u64, Option<u64>)> {
    let t: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    let number = |t: &str| -> Option<u64> {
        if t.is_empty() || !t.chars().all(|c| c.is_ascii_digit() || c == ',') { return None; }
        let groups: Vec<&str> = t.split(',').collect();
        if groups.len() > 1 && (groups[0].is_empty() || groups[0].len() > 3 || groups[1..].iter().any(|g| g.len() != 3)) { return None; }
        t.replace(',', "").parse().ok()
    };
    if let Some(rest) = t.strip_prefix(['x', 'X', '×']) { return number(rest).map(|n| (n, None)); }
    let (a, b) = t.split_once('/')?;
    let (a, b) = (number(a)?, number(b)?);
    (b > 0).then_some((a, Some(b)))
}
