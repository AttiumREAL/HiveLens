//! Looks for a newer version on GitHub. Nothing is downloaded or installed until the user agrees.
//! Every download is signed, and the program refuses a file that was not signed with the maker's key.
use crate::{text, App, Res};
use serde_json::{json, Value};
use std::{sync::{atomic::Ordering::SeqCst, Mutex}, time::Duration};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt as _};

#[derive(Default)]
pub struct Found(pub Mutex<Option<Update>>);

/// The newer version, or nothing when this one is the newest.
#[tauri::command] pub async fn update_check(app: AppHandle) -> Res<Option<Value>> {
    let u = app.updater_builder().timeout(Duration::from_secs(20)).build().map_err(text)?.check().await.map_err(text)?;
    let v = u.as_ref().map(|u| json!({ "version": u.version, "current": u.current_version, "notes": u.body.clone().unwrap_or_default() }));
    *app.state::<Found>().0.lock().unwrap() = u;
    Ok(v)
}
/// Downloads the version that was found, checks its signature and starts its installer, which starts the program again.
#[tauri::command] pub async fn update_install(app: AppHandle) -> Res<()> {
    let a = app.state::<App>();
    // The portable version has no installer. Its page offers the new zip instead.
    if a.portable && std::env::var_os("BSS_PLANNER_TEST_EXE").is_none() { return Err("The portable version is updated by hand".into()); }
    if a.scan.running.load(SeqCst) { return Err("Wait until the scan is over".into()); }
    let u = app.state::<Found>().0.lock().unwrap().clone().ok_or("Look for a new version first")?;
    let (mut got, app2) = (0u64, app.clone());
    let bytes = u.download(move |n, all| { got += n as u64; let _ = app2.emit_to("main", "update-progress", all.map(|t| got as f64 / t.max(1) as f64)); }, || ()).await.map_err(text)?;
    u.install(bytes).map_err(text)
}
/// Lets the bee show that a new version is out.
#[tauri::command] pub fn update_note(app: AppHandle, version: Option<String>) { let _ = app.emit_to("buddy", "update-note", version); }
