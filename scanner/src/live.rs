//! Reads the pickup messages at the bottom right of the game, and the honey counter at the top.
//! Works on pictures only, like the rest of this crate.
use crate::{crop, layout::Rect, names::{self, Known}, ocr};
use image::{imageops, GrayImage, Luma, RgbImage};
use serde::Serialize;

/// One message such as "+3 Blueberries (from Blue Flower Field)".
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Pickup { pub id: String, pub n: u64, pub source: String }

fn blue(p: &[u8; 3]) -> bool { let [r, g, b] = p.map(|v| v as i32); b > 105 && b - r > 60 && b - g > 25 && g < 135 }

/// The blue message bars, from top to bottom.
pub fn bars(img: &RgbImage) -> Vec<Rect> {
    let (w, h) = (img.width() as i32, img.height() as i32);
    // Per line: the longest stretch of blue. White letters interrupt it, so gaps up to a letter's width are allowed.
    let line = |y: i32| -> Option<(i32, i32)> {
        let (mut best, mut start, mut last, mut n) = ((0, 0, 0), -1, -1, 0);
        for x in 0..w {
            if !blue(&img.get_pixel(x as u32, y as u32).0) { continue; }
            if start < 0 || x - last > 14 { start = x; n = 0; }
            last = x; n += 1;
            if last - start > best.1 - best.0 { best = (start, last, n); }
        }
        let len = best.1 - best.0;
        (len >= 110 && best.2 * 100 >= len * 38).then_some((best.0, best.1))
    };
    let mut out: Vec<Rect> = vec![];
    let mut open: Option<(i32, i32, i32, i32)> = None; // x0, x1, top, last line
    for y in 0..=h {
        let l = if y < h { line(y) } else { None };
        match (l, open) {
            (Some((a, b)), Some((x0, x1, t, _))) if (a - x0).abs() <= 6 && (b - x1).abs() <= 6 => open = Some((x0.min(a), x1.max(b), t, y)),
            (None, Some((_, _, _, last))) if y < h && y - last <= 1 => {}
            (l, o) => {
                if let Some((x0, x1, t, last)) = o { if (12..=70).contains(&(last - t + 1)) { out.push(Rect { x: x0, y: t, w: x1 - x0 + 1, h: last - t + 1 }); } }
                open = l.map(|(a, b)| (a, b, y, y));
            }
        }
    }
    out
}

pub fn parse(text: &str, known: &[Known]) -> Option<Pickup> {
    let t = text.trim();
    // Only gains count. Without the plus sign it is some other message.
    let t = t.strip_prefix('+')?.trim_start();
    let end = t.find(|c: char| !c.is_ascii_digit() && c != ',').unwrap_or(t.len());
    let (num, rest) = t.split_at(end);
    let n = number(num)?;
    if n == 0 || !rest.starts_with(' ') { return None; }
    let (name, source) = match rest.find(['(', '[', '{']) { Some(i) => (&rest[..i], &rest[i..]), None => (rest, "") };
    let m = names::best(name, known).filter(|m| m.score >= 0.80)?;
    Some(Pickup { id: m.known.id.clone()?, n, source: names::squash(source).trim_start_matches("from").to_string() })
}
/// "85,458,433". A number whose commas are not where they belong was misread.
pub fn number(s: &str) -> Option<u64> {
    let g: Vec<&str> = s.split([',', '.']).collect();
    let digits = |x: &str| !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit());
    if !g.iter().all(|x| digits(x)) || g[0].len() > 3 || !g[1..].iter().all(|x| x.len() == 3) { return None; }
    g.concat().parse().ok()
}

fn enlarge(g: &GrayImage, h: u32) -> GrayImage {
    let k = imageops::resize(g, (g.width() * h / g.height()).max(1), h, imageops::FilterType::CatmullRom);
    let (lo, hi) = k.pixels().fold((255u8, 0u8), |(a, b), p| (a.min(p.0[0]), b.max(p.0[0])));
    let d = (hi.saturating_sub(lo)).max(1) as f32;
    GrayImage::from_fn(k.width(), h, |x, y| Luma([((k.get_pixel(x, y).0[0].saturating_sub(lo)) as f32 / d * 245.0) as u8]))
}
/// Reads all bars in one go: they are stacked into a single picture with space between.
pub fn pickups(img: &RgbImage, bars: &[Rect], known: &[Known]) -> Result<Vec<Pickup>, String> {
    const H: u32 = 60; const GAP: u32 = 44;
    if bars.is_empty() { return Ok(vec![]); }
    let l: Vec<GrayImage> = bars.iter().map(|b| enlarge(&imageops::grayscale(&crop(img, *b)), H)).collect();
    let mut sheet = GrayImage::from_pixel(l.iter().map(|g| g.width()).max().unwrap_or(1) + 80, (H + GAP) * l.len() as u32 + GAP, Luma([40]));
    for (i, g) in l.iter().enumerate() { imageops::overlay(&mut sheet, g, 40, (GAP + i as u32 * (H + GAP)) as i64); }
    let mut text = vec![vec![]; l.len()];
    for t in ocr::read(&sheet)? { if let Some(v) = text.get_mut(((t.y + t.h / 2.0 - GAP as f32 / 2.0) / (H + GAP) as f32).max(0.0) as usize) { v.push(t); } }
    Ok(text.into_iter().filter_map(|mut v| { v.sort_by(|a, b| a.x.total_cmp(&b.x)); parse(&v.iter().map(|t| t.text.as_str()).collect::<Vec<_>>().join(" "), known) }).collect())
}

/// The honey total and where it stands. The number has to stand right beside the word "Honey".
pub fn honey(img: &RgbImage) -> Result<Option<(u64, Rect)>, String> {
    // Every way of preparing the picture fails now and then, but rarely with the same wrong number. So they vote.
    let mut votes: Vec<(u64, Rect, u32)> = vec![];
    let mut alone_done = false;
    // The two ways of turning the picture grey fail on different backgrounds.
    for red in [false, true] {
        for k in [3u32, 2] {
            let g = GrayImage::from_fn(img.width(), img.height(), |x, y| { let p = img.get_pixel(x, y).0; Luma([if red { 255 - p[0] } else { ((p[0] as u32 * 3 + p[1] as u32 * 6 + p[2] as u32) / 10) as u8 }]) });
            let l = ocr::read(&imageops::resize(&g, g.width() * k, g.height() * k, imageops::FilterType::CatmullRom))?;
            let q = |v: f32| (v / k as f32) as i32;
            if let Some((n, r)) = beside(&l) { vote(&mut votes, n, Rect { x: q(r.0), y: q(r.1), w: q(r.2), h: q(r.3) }); }
            if let Some(word) = l.iter().find(|t| !alone_done && t.text.to_lowercase().trim().starts_with("hone")) {
                alone_done = true;
                alone(img, Rect { x: q(word.x), y: q(word.y), w: q(word.w.min(word.h * 4.2)), h: q(word.h) }, &mut votes)?;
            }
            if let Some(v) = winner(&votes, 3) { return Ok(Some(v)); }
        }
    }
    Ok(winner(&votes, 2))
}
fn vote(l: &mut Vec<(u64, Rect, u32)>, n: u64, r: Rect) { match l.iter_mut().find(|v| v.0 == n) { Some(v) => v.2 += 1, None => l.push((n, r, 1)) } }
/// The number with the most votes, when it has enough of them and more than twice as many as any other.
fn winner(l: &[(u64, Rect, u32)], least: u32) -> Option<(u64, Rect)> { let b = l.iter().max_by_key(|v| v.2)?; (b.2 >= least && l.iter().all(|v| v.0 == b.0 || v.2 * 2 < b.2)).then_some((b.0, b.1)) }
/// Reads the number right of the word "Honey" by itself. In a busy picture Windows often finds the word but skips the number.
fn alone(img: &RgbImage, word: Rect, votes: &mut Vec<(u64, Rect, u32)>) -> Result<(), String> {
    let (x, y) = (word.x + word.w + 2, (word.y - word.h / 2).max(0));
    let (w, h) = ((word.h * 16).min(img.width() as i32 - x), (word.h * 2).min(img.height() as i32 - y));
    if w < word.h * 3 || h < 8 { return Ok(()); }
    let part = crop(img, Rect { x, y, w, h });
    for low in [150i32, 110] {
        // The digits are bright yellow or white with a dark edge. Everything else becomes paper.
        let mut g = GrayImage::from_fn(part.width(), part.height(), |x, y| { let p = part.get_pixel(x, y).0; let v = (p[0].min(p[1]) as i32 - low).max(0) * 255 / (225 - low); Luma([255 - v.min(255) as u8]) });
        clear_border(&mut g);
        for k in [3u32, 2, 4] {
            let big = imageops::resize(&g, g.width() * k, g.height() * k, imageops::FilterType::CatmullRom);
            let mut sheet = GrayImage::from_pixel(big.width() + 80, big.height() + 80, Luma([255]));
            imageops::overlay(&mut sheet, &big, 40, 40);
            let mut l = ocr::read(&sheet)?;
            l.sort_by(|a, b| a.x.total_cmp(&b.x));
            let text = l.iter().map(|t| t.text.as_str()).collect::<Vec<_>>().join(" ");
            if let Some(n) = total(&text) { vote(votes, n, Rect { x: word.x, y, w: word.w + w * 6 / 10, h }); }
        }
    }
    Ok(())
}
/// Erases what touches the border of the picture. The counter's white frame would otherwise be read as a "1".
fn clear_border(g: &mut GrayImage) {
    let (w, h) = g.dimensions();
    let mut todo: Vec<(u32, u32)> = (0..w).flat_map(|x| [(x, 0), (x, h - 1)]).chain((0..h).flat_map(|y| [(0, y), (w - 1, y)])).collect();
    while let Some((x, y)) = todo.pop() {
        if g.get_pixel(x, y).0[0] > 215 { continue; }
        g.put_pixel(x, y, Luma([255]));
        if x > 0 { todo.push((x - 1, y)); } if y > 0 { todo.push((x, y - 1)); } if x + 1 < w { todo.push((x + 1, y)); } if y + 1 < h { todo.push((x, y + 1)); }
    }
}
/// The number at the start of "97 144, 103 (+929/sec)". Groups of three have to fit, and a rate or the end must follow.
pub fn total(text: &str) -> Option<u64> {
    let t = text.trim_start_matches(|c: char| !c.is_ascii_digit() && c != '(' && c != '+');
    let end = t.find(|c: char| !c.is_ascii_digit() && !", .".contains(c)).unwrap_or(t.len());
    if t[end..].starts_with(|c: char| !"({[+".contains(c)) { return None; }
    let groups: Vec<&str> = t[..end].split([',', '.', ' ']).filter(|g| !g.is_empty()).collect();
    if groups.is_empty() { None } else { number(&groups.join(",")) }
}
fn beside(lines: &[ocr::Line]) -> Option<(u64, (f32, f32, f32, f32))> {
    let mut all: Vec<&ocr::Line> = lines.iter().collect();
    all.sort_by(|a, b| a.x.total_cmp(&b.x));
    for (i, l) in all.iter().enumerate() {
        let Some(at) = l.text.to_lowercase().find("hone") else { continue };
        let row: Vec<&&ocr::Line> = all[i + 1..].iter().filter(|o| (o.y + o.h / 2.0 - l.y - l.h / 2.0).abs() < l.h.max(o.h) * 0.6 && o.x > l.x && o.x - (l.x + l.w) < l.h * 5.0).collect();
        let rest = l.text.get(at + 4..).unwrap_or("");
        let text = std::iter::once(rest).chain(row.first().map(|o| o.text.as_str())).collect::<Vec<_>>().join(" ");
        let text = text.trim_start_matches(|c: char| !c.is_ascii_digit());
        let end = text.find(|c: char| !c.is_ascii_digit() && c != ',' && c != '.').unwrap_or(text.len());
        // Something glued to the number, such as "12/50" or "8ß3", means this is not the total.
        if text[end..].starts_with(|c: char| c != ' ' && c != '(') { continue; }
        let Some(n) = number(&text[..end]) else { continue };
        let last = row.first().map_or((*l).clone(), |o| (**o).clone());
        return Some((n, (l.x, l.y.min(last.y), last.x + last.w - l.x, (l.y + l.h).max(last.y + last.h) - l.y.min(last.y))));
    }
    None
}

/// Accepts a total once two readings in a row are close to each other, so one misread digit never counts.
#[derive(Default)]
pub struct Steady { before: Option<u64> }
impl Steady {
    pub fn accept(&mut self, n: u64) -> Option<u64> { let b = self.before.replace(n)?; (b.abs_diff(n) <= (b / 50).max(5_000)).then_some(n) }
    pub fn reset(&mut self) { self.before = None; }
}

struct Track { p: Pickup, seen: u32, missed: u32, counted: u64 }
/// Follows messages from picture to picture, so each one counts once however long it stays on screen.
/// When in doubt it counts too little: a later inventory scan can only add.
#[derive(Default)]
pub struct Tracker { list: Vec<Track>, started: bool }
fn same_place(a: &Pickup, b: &Pickup) -> bool { a.id == b.id && { let len = a.source.len().max(b.source.len()); names::distance(&a.source, &b.source) * 4 <= len } }
fn same(a: &Pickup, b: &Pickup) -> bool { a.n == b.n && same_place(a, b) }
impl Tracker {
    /// Messages on screen at the next picture are taken as already known, for example after an inventory scan.
    pub fn reset(&mut self) { self.list.clear(); self.started = false; }
    /// Returns what was picked up since the last picture. A message counts when it was read the same way twice.
    pub fn next(&mut self, now: &[Pickup]) -> Vec<Pickup> {
        if !self.started { self.started = true; self.list = now.iter().map(|p| Track { p: p.clone(), seen: 2, missed: 0, counted: p.n }).collect(); return vec![]; }
        // The longest run of messages that kept their order.
        let old = std::mem::take(&mut self.list);
        let (n, m) = (old.len(), now.len());
        let mut t = vec![vec![0u32; m + 1]; n + 1];
        for i in (0..n).rev() { for j in (0..m).rev() { t[i][j] = if same(&old[i].p, &now[j]) { t[i + 1][j + 1] + 1 } else { t[i + 1][j].max(t[i][j + 1]) }; } }
        let (mut i, mut j) = (0, 0);
        let mut old: Vec<Option<Track>> = old.into_iter().map(Some).collect();
        let mut gone: Vec<Track> = vec![];
        let mut fresh: Vec<Pickup> = vec![];
        let mut list: Vec<Track> = vec![];
        let settle = |gone: &mut Vec<Track>, fresh: &mut Vec<Pickup>, list: &mut Vec<Track>| {
            for p in fresh.drain(..) {
                // The game may raise the number on a message that is still there. Then only the difference is new.
                // A message read only once may have been misread, so what it stood for carries over as well.
                match gone.iter().position(|g| same_place(&g.p, &p) && (p.n > g.p.n || g.seen < 2)) { Some(k) => { let g = gone.remove(k); list.push(Track { p, seen: 1, missed: 0, counted: g.counted }); } None => list.push(Track { p, seen: 1, missed: 0, counted: 0 }) }
            }
            // One unreadable picture does not end a message.
            for mut g in gone.drain(..) { g.missed += 1; if g.missed < 2 { list.push(g); } }
        };
        while i < n || j < m {
            if i < n && j < m && same(&old[i].as_ref().unwrap().p, &now[j]) && t[i][j] == t[i + 1][j + 1] + 1 {
                settle(&mut gone, &mut fresh, &mut list);
                let mut k = old[i].take().unwrap(); k.seen += 1; k.missed = 0; list.push(k); i += 1; j += 1;
            } else if j >= m || (i < n && t[i + 1][j] >= t[i][j + 1]) { gone.push(old[i].take().unwrap()); i += 1; } else { fresh.push(now[j].clone()); j += 1; }
        }
        settle(&mut gone, &mut fresh, &mut list);
        self.list = list;
        self.list.iter_mut().filter(|k| k.missed == 0 && k.seen >= 2 && k.p.n > k.counted).map(|k| { let d = k.p.n - k.counted; k.counted = k.p.n; Pickup { n: d, ..k.p.clone() } }).collect()
    }
}
