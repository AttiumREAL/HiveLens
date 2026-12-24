//! One JSON file in the user's app data folder. Written to a temporary file first, so a crash cannot damage it.
use serde_json::{Map, Value};
use std::{fs, path::PathBuf, sync::Mutex};
pub struct Store { file: PathBuf, data: Mutex<Map<String, Value>> }
fn load(p: &PathBuf) -> Option<Map<String, Value>> { match serde_json::from_slice(&fs::read(p).ok()?) { Ok(Value::Object(m)) => Some(m), _ => None } }
impl Store {
    pub fn open(dir: PathBuf) -> Store {
        let _ = fs::create_dir_all(&dir);
        let (file, backup) = (dir.join("data.json"), dir.join("data.backup.json"));
        let data = match load(&file) {
            Some(d) => { let _ = fs::copy(&file, &backup); d }
            None => { if file.exists() { let _ = fs::rename(&file, dir.join("data.unreadable.json")); } load(&backup).unwrap_or_default() }
        };
        Store { file, data: Mutex::new(data) }
    }
    pub fn all(&self) -> Map<String, Value> { self.data.lock().unwrap().clone() }
    pub fn get(&self, k: &str) -> Option<Value> { self.data.lock().unwrap().get(k).cloned() }
    pub fn set(&self, values: &Map<String, Value>) -> Result<(), String> {
        let mut d = self.data.lock().unwrap();
        for (k, v) in values { d.insert(k.clone(), v.clone()); }
        let tmp = self.file.with_extension("tmp");
        fs::write(&tmp, serde_json::to_vec(&*d).map_err(|e| e.to_string())?).and_then(|_| fs::rename(&tmp, &self.file)).map_err(|e| e.to_string())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("bss-store-{n}-{}", std::process::id())); let _ = fs::remove_dir_all(&d); d }
    fn one(k: &str, v: i64) -> Map<String, Value> { Map::from_iter([(k.to_string(), Value::from(v))]) }
    #[test]
    fn keeps_data_between_runs() { let d = dir("a"); Store::open(d.clone()).set(&one("a", 1)).unwrap(); let s = Store::open(d.clone()); s.set(&one("b", 2)).unwrap(); assert_eq!((s.get("a"), Store::open(d).get("b")), (Some(1.into()), Some(2.into()))); }
    #[test]
    fn falls_back_to_the_backup() { let d = dir("b"); Store::open(d.clone()).set(&one("a", 1)).unwrap(); Store::open(d.clone()); fs::write(d.join("data.json"), "{broken").unwrap(); assert_eq!(Store::open(d.clone()).get("a"), Some(1.into())); assert!(d.join("data.unreadable.json").exists()); }
}
