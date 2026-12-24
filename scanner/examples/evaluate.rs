//! Reads every labelled screenshot. Characters cut from a picture are left out while that picture is read,
//! so the engine is never tested on its own training shapes. Icons and names come from the wiki database.
use scanner::{Engine, Level};
use std::collections::BTreeMap;
fn main() {
    let dir = "tests/fixtures/scanner";
    let labels: BTreeMap<String, (String, String)> = serde_json::from_str(&std::fs::read_to_string(format!("{dir}/labels.json")).unwrap()).unwrap();
    let mut jobs: Vec<(String, Vec<(String, String)>)> = labels.into_iter().map(|(f, l)| (format!("rows/{f}"), vec![l])).collect();
    jobs.push(("inventory.png".into(), [("Ticket", "x536"), ("Sprinkler Builder", ""), ("Gumdrops", "x257"), ("Stinger", "x10"), ("Micro-Converter", "5/15"), ("Honeysuckle", "x41"), ("Whirligig", "8/100"), ("Field Dice", "partial")].map(|(a, b)| (a.into(), b.into())).to_vec()));
    let base = Engine::default();
    let (mut rows, mut names, mut qty, mut icons, mut icon_n, mut wrong_high, mut high, mut found) = (0, 0, 0, 0, 0, 0, 0, 0);
    let widths: Vec<f32> = std::env::args().skip(1).filter_map(|a| a.parse().ok()).collect();
    for k in if widths.is_empty() { vec![1.0] } else { widths } {
        for (f, want) in &jobs {
            let mut e = Engine::default();
            e.glyphs = base.glyphs.iter().filter(|g| !g.from.starts_with(&format!("{f}#"))).cloned().collect();
            let img = image::open(format!("{dir}/{f}")).unwrap().to_rgb8();
            let img = if k == 1.0 { img } else { image::imageops::resize(&img, (img.width() as f32 * k) as u32, (img.height() as f32 * k) as u32, image::imageops::FilterType::Triangle) };
            let t = std::time::Instant::now();
            let fr = e.read(&img, None, None).unwrap();
            let ms = t.elapsed().as_millis();
            rows += want.len();
            for (i, (name, q)) in want.iter().enumerate() {
                let Some(r) = fr.readings.get(i) else { println!("MISSING {k} {f}: {name}"); continue };
                found += 1;
                let got = match (r.quantity, r.cap) { _ if r.partial => "partial".into(), (Some(n), Some(c)) => format!("{n}/{c}"), (Some(n), None) => format!("x{n}"), _ if r.no_quantity => String::new(), _ => "?".into() };
                let (a, b) = (r.name == *name, got == *q);
                names += a as i32; qty += b as i32;
                if r.level == Level::High { high += 1; if !(a && b) { wrong_high += 1; } }
                let ic = if let Some(l) = fr.layout.as_ref().filter(|_| !r.partial && r.id.is_some()) {
                    let cell = scanner::crop(&img, scanner::layout::Rect { x: l.cell_x, y: r.rect.y, w: l.strip_x - l.cell_x, h: (80.0 * l.scale) as i32 });
                    let rank = scanner::icons::rank(&cell, e.icons.iter());
                    let p = rank.iter().position(|x| Some(&x.0) == r.id.as_ref()).unwrap_or(999);
                    icon_n += 1; if p == 0 { icons += 1; }
                    format!("icon #{} {:.1}", p + 1, rank.get(p).map_or(0.0, |x| x.1))
                } else { String::new() };
                if !(a && b) || std::env::var("ALL").is_ok() { println!("{} {k} {f}: want {name} {q:?} got {:?} (read {:?}) {got:?} conf {:.2} {:?} {ic} {}ms {}", if a && b { "ok " } else { "BAD" }, r.name, r.text, r.confidence, r.level, ms, r.why); }
            }
            if fr.readings.len() > want.len() { println!("EXTRA {k} {f}: {}", fr.readings.len() - want.len()); }
        }
    }
    println!("rows {rows}, found {found}, names right {names}, quantities right {qty}, icon alone right {icons}/{icon_n}, high confidence {high}, of those wrong {wrong_high}");
}
