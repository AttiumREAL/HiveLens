//! Compares an icon cell with the item pictures from the wiki, at several sizes and positions.
use image::{imageops, RgbImage};
pub struct Icon { pub id: String, w: usize, h: usize, px: Vec<u8> }

pub fn load(mut b: &[u8]) -> Vec<Icon> {
    let mut out = vec![];
    while !b.is_empty() {
        let n = b[0] as usize;
        let id = String::from_utf8_lossy(&b[1..1 + n]).into_owned();
        let (w, h) = (b[1 + n] as usize, b[2 + n] as usize);
        let end = 3 + n + w * h * 4;
        out.push(Icon { id, w, h, px: b[3 + n..end].to_vec() });
        b = &b[end..];
    }
    out
}

const W: usize = 24;
const H: usize = 20;

/// Every icon with its mean colour difference from the cell (0 to 255), closest first.
pub fn rank<'a>(cell: &RgbImage, icons: impl Iterator<Item = &'a Icon>) -> Vec<(String, f32)> {
    let small = imageops::resize(cell, W as u32, H as u32, imageops::FilterType::Triangle);
    let bg = [212.0f32, 220.0, 218.0];
    // The quantity covers the lower right corner, so that part does not count.
    let keep: Vec<bool> = (0..W * H).map(|i| !((i / W) >= 11 && (i % W) >= 8)).collect();
    let mut out: Vec<(String, f32)> = icons.map(|ic| {
        let mut best = f32::MAX;
        for size in [14usize, 16, 18, 20] {
            let k = size as f32 / ic.w.max(ic.h) as f32;
            let (iw, ih) = (((ic.w as f32 * k) as usize).max(1), ((ic.h as f32 * k) as usize).max(1));
            let mut t = vec![[0f32; 4]; iw * ih];
            for y in 0..ih { for x in 0..iw {
                // Average the source pixels under each target pixel.
                let (x0, x1) = (x * ic.w / iw, ((x + 1) * ic.w).div_ceil(iw).min(ic.w));
                let (y0, y1) = (y * ic.h / ih, ((y + 1) * ic.h).div_ceil(ih).min(ic.h));
                let (mut c, mut n) = ([0f32; 4], 0f32);
                for yy in y0..y1 { for xx in x0..x1 { let p = &ic.px[(yy * ic.w + xx) * 4..][..4]; let a = p[3] as f32 / 255.0; for i in 0..3 { c[i] += p[i] as f32 * a; } c[3] += a; n += 1.0; } }
                t[y * iw + x] = if c[3] > 0.0 { [c[0] / c[3], c[1] / c[3], c[2] / c[3], c[3] / n] } else { [0.0; 4] };
            } }
            let (cx, cy) = ((W as i32 - iw as i32) / 2, (H as i32 - ih as i32) / 2);
            for oy in cy - 2..=cy + 2 { for ox in cx - 3..=cx + 3 {
                let (mut sum, mut n) = (0f32, 0f32);
                for y in 0..H { for x in 0..W {
                    if !keep[y * W + x] { continue; }
                    let (ix, iy) = (x as i32 - ox, y as i32 - oy);
                    let p = if ix >= 0 && iy >= 0 && (ix as usize) < iw && (iy as usize) < ih { t[iy as usize * iw + ix as usize] } else { [0.0; 4] };
                    let q = small.get_pixel(x as u32, y as u32).0;
                    for i in 0..3 { sum += (bg[i] + (p[i] - bg[i]) * p[3] - q[i] as f32).abs(); }
                    n += 3.0;
                } }
                best = best.min(sum / n);
            } }
        }
        (ic.id.clone(), best)
    }).collect();
    out.sort_by(|a, b| a.1.total_cmp(&b.1));
    out
}
