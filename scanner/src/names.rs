//! Matches text read from a row's title with known inventory names.
use serde::Deserialize;
#[derive(Deserialize, Clone)]
pub struct Known { pub id: Option<String>, pub names: Vec<String> }

pub fn list() -> Vec<Known> { serde_json::from_str(include_str!("../data/items.json")).expect("bundled names") }
pub fn squash(s: &str) -> String { s.chars().filter(|c| c.is_alphanumeric()).flat_map(|c| c.to_lowercase()).collect() }
/// Letters that text recognition confuses are made equal, so they cost less than real differences.
fn soft(s: &str) -> String { s.replace(['0', 'q'], "o").replace(['1', 'i', '|', 'j'], "l").replace('5', "s").replace("rn", "m").replace("vv", "w") }

pub fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut last = row[0];
        row[0] = i + 1;
        for j in 0..b.len() { let keep = row[j + 1]; row[j + 1] = if x == b[j] { last } else { 1 + last.min(row[j]).min(keep) }; last = keep; }
    }
    row[b.len()]
}
pub struct Match<'a> { pub known: &'a Known, pub score: f32 }

/// The closest name with a score from 0 to 1. None when nothing is close, or two names are equally close.
pub fn best<'a>(text: &str, list: &'a [Known]) -> Option<Match<'a>> {
    let t = squash(text);
    if t.len() < 3 { return None; }
    let mut top: Option<(f32, &Known)> = None;
    let mut second = 0.0f32;
    for k in list {
        let score = k.names.iter().map(|n| {
            let n = squash(n);
            if n == t { return 1.0; }
            let len = n.chars().count().max(t.chars().count()) as f32;
            1.0 - 0.02 - (distance(&soft(&n), &soft(&t)) as f32 / len) * 1.15
        }).fold(0.0, f32::max);
        match top { Some((s, _)) if score <= s => second = second.max(score), _ => { if let Some((s, _)) = top { second = second.max(s); } top = Some((score, k)); } }
    }
    let (score, known) = top?;
    (score >= 0.70 && score - second >= 0.04).then_some(Match { known, score })
}
