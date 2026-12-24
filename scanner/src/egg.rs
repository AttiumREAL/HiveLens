//! Finds the egg button that opens the inventory, by comparing shapes with the wiki's picture of it.
use crate::layout::Rect;
use image::{imageops, GrayImage, Luma, RgbImage};
use std::sync::OnceLock;

/// The picture's outline: 255 inside the egg.
fn template() -> &'static GrayImage {
    static T: OnceLock<GrayImage> = OnceLock::new();
    T.get_or_init(|| {
        let i = image::load_from_memory(include_bytes!("../data/egg.png")).expect("bundled egg").to_rgba8();
        let (mut x0, mut y0, mut x1, mut y1) = (i.width(), i.height(), 0, 0);
        for (x, y, p) in i.enumerate_pixels() { if p.0[3] > 128 { x0 = x0.min(x); y0 = y0.min(y); x1 = x1.max(x); y1 = y1.max(y); } }
        // A margin of background is part of the shape.
        let (w, h) = (x1 - x0 + 1, y1 - y0 + 1);
        let m = w / 6;
        let mut g = GrayImage::new(w + 2 * m, h + 2 * m);
        for y in 0..h { for x in 0..w { if i.get_pixel(x0 + x, y0 + y).0[3] > 128 { g.put_pixel(x + m, y + m, Luma([255])); } } }
        g
    })
}

/// Looks in the upper left part of the picture. Returns the button and a score up to 1.
pub fn find(img: &RgbImage) -> Option<(Rect, f32)> {
    let (w, h) = ((img.width() * 2 / 5).max(img.width().min(400)), (img.height() / 3).max(img.height().min(300)));
    // The egg is white or cream, so the darkest channel separates it from the game behind it.
    let step = if img.height() > 1500 { 2 } else { 1 };
    let mut g = GrayImage::new(w / step, h / step);
    for (x, y, p) in g.enumerate_pixels_mut() { let c = img.get_pixel(x * step, y * step).0; *p = Luma([c[0].min(c[1]).min(c[2])]); }
    let (w, h) = (g.width() as usize, g.height() as usize);
    let (mut sum, mut sq) = (vec![0f64; (w + 1) * (h + 1)], vec![0f64; (w + 1) * (h + 1)]);
    for y in 0..h { let (mut a, mut b) = (0f64, 0f64); for x in 0..w { let v = g.as_raw()[y * w + x] as f64; a += v; b += v * v; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + a; sq[(y + 1) * (w + 1) + x + 1] = sq[y * (w + 1) + x + 1] + b; } }
    let area = |t: &[f64], x: usize, y: usize, a: usize, b: usize| t[(y + b) * (w + 1) + x + a] - t[y * (w + 1) + x + a] - t[(y + b) * (w + 1) + x] + t[y * (w + 1) + x];
    let mut best: Option<(Rect, f32)> = None;
    let t = template();
    let mut size = 22.0f32;
    while size < 130.0 {
        let (tw, th) = ((size * t.width() as f32 / t.height() as f32) as usize, size as usize);
        size *= 1.09;
        if tw >= w || th >= h { break; }
        let tt = imageops::resize(t, tw as u32, th as u32, imageops::FilterType::Triangle);
        let n = (tw * th) as f64;
        let mean = tt.as_raw().iter().map(|&v| v as f64).sum::<f64>() / n;
        let tv: Vec<f64> = tt.as_raw().iter().map(|&v| v as f64 - mean).collect();
        let tn = tv.iter().map(|v| v * v).sum::<f64>().sqrt();
        let hop = (th / 24).max(1);
        for y in (0..h - th).step_by(hop) { for x in (0..w - tw).step_by(hop) {
            let s = area(&sum, x, y, tw, th);
            let var = area(&sq, x, y, tw, th) - s * s / n;
            if var < n * 500.0 { continue; }
            // Quick reject: the middle must be brighter than the corner.
            if g.as_raw()[(y + th / 2) * w + x + tw / 2] < 150 || g.as_raw()[(y + th / 2) * w + x + tw / 2] < g.as_raw()[(y + 1) * w + x + 1].saturating_add(25) { continue; }
            let mut c = 0f64;
            for ty in 0..th { let row = &g.as_raw()[(y + ty) * w + x..][..tw]; for tx in 0..tw { c += tv[ty * tw + tx] * row[tx] as f64; } }
            let score = (c / (tn * var.sqrt())) as f32;
            if best.map_or(true, |b| score > b.1) { let k = step as i32; best = Some((Rect { x: x as i32 * k, y: y as i32 * k, w: tw as i32 * k, h: th as i32 * k }, score)); }
        } }
    }
    best.filter(|b| b.1 >= 0.72)
}
