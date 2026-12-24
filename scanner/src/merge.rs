//! Combines readings from overlapping pictures. The same item seen twice is one item, never a sum.
use crate::{Level, Reading};
use serde::Serialize;
use std::collections::HashMap;

#[derive(Clone, Debug, Serialize)]
pub struct Merged { #[serde(flatten)] pub reading: Reading, pub seen: u32, pub conflict: bool, /** Picture the best reading came from. */ pub frame: usize }

#[derive(Default)]
pub struct Merger { all: HashMap<String, Vec<(Reading, usize)>>, order: Vec<String>, frames: usize }

pub fn key(r: &Reading) -> Option<String> { r.id.clone().or_else(|| { let n = crate::names::squash(&r.name); (n.len() >= 3).then(|| format!("?{n}")) }) }

impl Merger {
    /// Returns how many items were new and how many had been seen before.
    pub fn add(&mut self, readings: &[Reading]) -> (usize, usize) {
        let (mut new, mut old) = (0, 0);
        for r in readings {
            let Some(k) = key(r) else { continue };
            if let Some(l) = self.all.get_mut(&k) { old += 1; l.push((r.clone(), self.frames)); } else { new += 1; self.order.push(k.clone()); self.all.insert(k, vec![(r.clone(), self.frames)]); }
        }
        self.frames += 1;
        (new, old)
    }
    pub fn result(&self) -> Vec<Merged> {
        self.order.iter().map(|k| {
            let l = &self.all[k];
            let whole: Vec<_> = l.iter().filter(|r| !r.0.partial).collect();
            let seen = whole.len() as u32;
            // Votes for each quantity, weighted by confidence.
            let mut votes: Vec<(Option<u64>, f32)> = vec![];
            for (r, _) in &whole { if r.quantity.is_none() && !r.no_quantity { continue; } match votes.iter_mut().find(|v| v.0 == r.quantity) { Some(v) => v.1 += r.confidence, None => votes.push((r.quantity, r.confidence)) } }
            votes.sort_by(|a, b| b.1.total_cmp(&a.1));
            let win = votes.first().map(|v| v.0);
            let best = whole.iter().filter(|r| win.is_none() || (win == Some(r.0.quantity) && (r.0.quantity.is_some() || r.0.no_quantity))).max_by(|a, b| a.0.confidence.total_cmp(&b.0.confidence)).copied().unwrap_or(&l[0]);
            let mut reading = best.0.clone();
            let conflict = votes.len() > 1;
            if conflict && votes[0].1 < votes[1].1 * 2.0 { if reading.level == Level::High { reading.level = Level::Review; } reading.confidence = reading.confidence.min(0.6); reading.why = "Two pictures show different amounts".into(); }
            Merged { reading, seen, conflict, frame: best.1 }
        }).collect()
    }
    pub fn len(&self) -> usize { self.order.len() }
    pub fn is_empty(&self) -> bool { self.order.is_empty() }
}
