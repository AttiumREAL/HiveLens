//! Cuts labelled characters out of the reference screenshots into data/glyphs.json.
use scanner::{crop, glyphs::{shapes, Glyph}, layout};
use std::collections::BTreeMap;
fn main() {
    let dir = "tests/fixtures/scanner";
    let labels: BTreeMap<String, (String, String)> = serde_json::from_str(&std::fs::read_to_string(format!("{dir}/labels.json")).unwrap()).unwrap();
    let mut jobs: Vec<(String, usize, String)> = labels.into_iter().map(|(f, (_, q))| (format!("rows/{f}"), 0, q)).collect();
    for (i, q) in ["x536", "", "x257", "x10", "5/15", "x41", "8/100"].iter().enumerate() { if !q.is_empty() { jobs.push(("inventory.png".into(), i, q.to_string())); } }
    let mut out = vec![];
    for (f, i, q) in jobs {
        let img = image::open(format!("{dir}/{f}")).unwrap().to_rgb8();
        let Some(l) = layout::find(&img, None) else { println!("no rows: {f}"); continue };
        let Some(r) = l.rows.get(i) else { println!("no row {i}: {f}"); continue };
        let cell = crop(&img, layout::Rect { x: l.cell_x, y: r.top, w: l.strip_x - l.cell_x, h: (80.0 * l.scale) as i32 });
        let s: Vec<_> = shapes(&cell, l.scale).into_iter().filter(|x| x.y + x.h > 230).collect();
        println!("{f} {q}: scale {:.2} rows {:?} shapes {:?}", l.scale, l.rows.iter().map(|r| (r.top, r.bottom, r.cut_top, r.cut_bottom)).collect::<Vec<_>>(), s.iter().map(|x| (x.x, x.y, x.w, x.h)).collect::<Vec<_>>());
        // Text is anchored right, so labels are assigned from the right.
        if s.len() < q.len() { println!("   SKIPPED, {} shapes", s.len()); continue; }
        for (c, x) in q.chars().rev().zip(s.iter().rev()) { out.push(Glyph { c, aspect: x.aspect, px: x.px.clone(), from: format!("{f}#{i}") }); }
    }
    std::fs::write("scanner/data/glyphs.json", serde_json::to_string(&out).unwrap()).unwrap();
    println!("{} characters", out.len());
}
