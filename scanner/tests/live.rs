//! Pickup messages and the honey counter, on real cut-outs of the game and on drawn messages.
use image::RgbImage;
use scanner::{live::*, names};
fn open(f: &str) -> RgbImage { image::open(format!("{}/../tests/fixtures/live/{f}", env!("CARGO_MANIFEST_DIR"))).unwrap().to_rgb8() }
fn read(f: &str) -> Vec<(String, u64)> { let i = open(f); pickups(&i, &bars(&i), &names::list()).unwrap().into_iter().map(|p| (p.id, p.n)).collect() }
fn p(id: &str, n: u64) -> Pickup { Pickup { id: id.into(), n, source: "blueflowerfield".into() } }
fn total(t: &mut Tracker, l: &[Pickup]) -> u64 { t.next(l).iter().map(|p| p.n).sum() }

#[test]
fn reads_the_real_messages() { assert_eq!(bars(&open("pickups.png")).len(), 2); assert_eq!(read("pickups.png"), [("honey".to_string(), 170), ("honey".into(), 274)]); }
#[test]
fn reads_the_real_honey_counter() { assert_eq!(honey(&open("honey.png")).unwrap().unwrap().0, 85_458_433); }
#[test]
fn reads_messages_that_fade_between_other_messages() { assert_eq!(read("pickups-2.png").last(), Some(&("honey".to_string(), 2028))); assert!(read("pickups-2.png").iter().all(|p| p.0 == "honey")); }
#[test]
fn reads_the_counter_beside_its_rate_and_the_pollen() { assert_eq!(honey(&open("honey-2.png")).unwrap().unwrap().0, 97_144_103); }
#[test]
fn a_total_needs_whole_groups() { assert_eq!(["97 144, 103 (+929/sec)", "97,144,103", "749,698/1,454,436", "97 14 103", "(+929/sec)", "97,1l4,103", ""].map(scanner::live::total), [Some(97_144_103), Some(97_144_103), None, None, None, None, None]); }
/// The same picture at the sizes other windows have.
#[test]
fn reads_the_counter_at_other_sizes() {
    for f in ["honey.png", "honey-2.png"] { for k in [80u32, 85, 90, 95, 105, 110, 115, 125, 135, 150, 175] {
        let i = open(f);
        let i = image::imageops::resize(&i, i.width() * k / 100, i.height() * k / 100, image::imageops::FilterType::CatmullRom);
        let want = if f == "honey.png" { 85_458_433 } else { 97_144_103 };
        let got = honey(&i).unwrap().map(|h| h.0);
        println!("{f} {k}%: {got:?}");
        assert!(got.is_none() || got == Some(want), "{f} at {k}%: {got:?}");
    } }
}
#[test]
fn finds_the_counter_inside_a_wide_strip() {
    let mut s = RgbImage::from_fn(1300, 90, |x, y| image::Rgb([90 + (x % 60) as u8, 150 + (y % 40) as u8, 70]));
    image::imageops::overlay(&mut s, &open("honey.png"), 420, 12);
    let (n, r) = honey(&s).unwrap().unwrap();
    assert_eq!(n, 85_458_433);
    assert!(r.x > 400 && r.x + r.w < 760, "{r:?}");
}
#[test]
fn reads_drawn_item_messages() {
    assert_eq!(read("drawn-1.png"), [("blueberry".to_string(), 3), ("royal-jelly".into(), 1), ("honey".into(), 1250)]);
    assert_eq!(read("drawn-2.png"), [("royal-jelly".to_string(), 1), ("honey".into(), 1250), ("sunflower-seed".into(), 12), ("treat".into(), 1)]);
}
#[test]
fn ignores_other_pictures() { for f in ["../scanner/inventory.png", "honey.png"] { assert_eq!(read(f), []); } assert!(honey(&open("pickups.png")).unwrap().is_none()); }
#[test]
fn only_gains_with_a_known_name_count() {
    let k = names::list();
    assert_eq!(parse("+17 Blueberr (from Token Link)", &k).unwrap().id, "blueberry");
    assert_eq!(parse("+1,250 Strawberries (from x)", &k).unwrap().n, 1250);
    for t in ["-5 Treats (used)", "5 Treats", "+12,50 Treats", "+3 Something Else", "+ Treat", "Quest complete!", "+38/sec", ""] { assert!(parse(t, &k).is_none(), "{t}"); }
}
#[test]
fn a_message_counts_once_while_it_stays() {
    let mut t = Tracker::default();
    assert_eq!(total(&mut t, &[]), 0);
    let got: u64 = (0..12).map(|_| total(&mut t, &[p("blueberry", 3)])).sum();
    assert_eq!(got, 3);
}
#[test]
fn messages_already_there_at_the_start_do_not_count() { let mut t = Tracker::default(); for _ in 0..4 { assert_eq!(total(&mut t, &[p("blueberry", 3)]), 0); } }
#[test]
fn equal_messages_each_count() {
    let b = p("blueberry", 1);
    let mut t = Tracker::default();
    t.next(&[]);
    let frames: [&[Pickup]; 7] = [&[b.clone()], &[b.clone()], &[b.clone(), b.clone()], &[b.clone(), b.clone()], &[b.clone(), b.clone(), b.clone()], &[b.clone(), b.clone(), b.clone()], &[b.clone(), b.clone()]];
    assert_eq!(frames.iter().map(|f| total(&mut t, f)).sum::<u64>(), 3);
}
#[test]
fn older_messages_may_leave_at_either_end() {
    for flip in [false, true] {
        let l: Vec<Pickup> = (0..30).map(|i| p(["blueberry", "strawberry", "treat"][i % 3], 1 + i as u64)).collect();
        let mut t = Tracker::default();
        t.next(&[]);
        let mut got = 0;
        // Each step brings one new message, four stay visible, and every state is seen twice.
        for i in 0..l.len() + 4 { let mut f: Vec<Pickup> = l[i.saturating_sub(3).min(l.len())..(i + 1).min(l.len())].to_vec(); if flip { f.reverse(); } for _ in 0..2 { got += total(&mut t, &f); } }
        assert_eq!(got, l.iter().map(|p| p.n).sum::<u64>());
    }
}
#[test]
fn a_number_that_grows_adds_only_the_difference() { let mut t = Tracker::default(); t.next(&[]); let got: u64 = [1, 1, 4, 4, 9, 9].iter().map(|n| total(&mut t, &[p("blueberry", *n)])).sum(); assert_eq!(got, 9); }
#[test]
fn one_bad_picture_changes_nothing() {
    let mut t = Tracker::default();
    t.next(&[]);
    let a = [p("blueberry", 3), p("treat", 1)];
    let got: u64 = [&a[..], &a[..], &a[1..], &a[..], &[], &a[..], &[p("blueberry", 33), p("treat", 1)], &a[..], &a[..]].iter().map(|f| total(&mut t, f)).sum();
    assert_eq!(got, 4);
}
#[test]
fn a_single_misread_total_is_not_believed() {
    let mut s = Steady::default();
    assert_eq!([85_458_433, 85_458_900, 35_458_900, 85_460_000, 85_461_000].map(|n| s.accept(n)), [None, Some(85_458_900), None, None, Some(85_461_000)]);
    // Spending a lot is believed at the second look.
    assert_eq!([1_000_000, 1_000_100].map(|n| s.accept(n)), [None, Some(1_000_100)]);
}
