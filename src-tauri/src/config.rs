//! The part of the desktop settings the native side needs. The pages own the full set (src/desktop/config.ts).
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Clone, Debug, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Config { pub general: General, pub window: Window, pub overlay: Overlay, pub live: Live, pub buddy: Buddy, pub shortcuts: BTreeMap<String, String> }
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct Live { pub on: bool }
/// The bee that opens the menu. `placed` is false until the user has moved it.
#[derive(Clone, Debug, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Buddy { pub on: bool, pub open_at_start: bool, /** The user has clicked it before, so it needs no words. */ pub met: bool, pub placed: bool, pub left: f64, pub top: f64 }
impl Default for Buddy { fn default() -> Self { Buddy { on: true, open_at_start: false, met: false, placed: false, left: 0.0, top: 0.0 } } }
#[derive(Clone, Debug, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct General { pub autostart: bool, pub start_hidden: bool, pub close_to_tray: bool, pub minimise_to_tray: bool }
#[derive(Clone, Debug, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Window { pub always_on_top: bool, pub lock: bool, pub borderless: bool, /** The click-through switch also covers the planner window. */ pub click_through: bool, pub scale: f64, /** Rises when a default changes. */ pub v: u32 }
#[derive(Clone, Debug, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Overlay {
    pub edge: String, /** Place along the edge, 0 to 1. */ pub along: f64, /** Distance from the edge. */ pub inset: f64, pub x: f64, pub y: f64,
    pub width: f64, pub height: f64, pub tab_length: f64, pub tab_width: f64, pub scale: f64,
    pub always_on_top: bool, pub auto_attach: bool, pub hide_unfocused: bool, pub minimise_main: bool, pub remember_expanded: bool, pub snap: bool, pub expanded: bool, pub apps: Vec<String>,
}
impl Default for Config {
    fn default() -> Self {
        let keys = [("overlay", "Ctrl+Alt+P"), ("expand", "Ctrl+Alt+B"), ("scan", "Ctrl+Alt+I"), ("top", "Ctrl+Alt+O"), ("click", "Ctrl+Alt+T"), ("missing", "Ctrl+Alt+M"), ("hide", "Ctrl+Alt+H"), ("restore", "Ctrl+Alt+R")];
        Config { general: General::default(), window: Window::default(), overlay: Overlay::default(), live: Live::default(), buddy: Buddy::default(), shortcuts: keys.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect() }
    }
}
impl Default for General { fn default() -> Self { General { autostart: false, start_hidden: false, close_to_tray: true, minimise_to_tray: false } } }
impl Default for Window { fn default() -> Self { Window { always_on_top: false, lock: false, borderless: true, click_through: false, scale: 100.0, v: 0 } } }
impl Default for Overlay {
    fn default() -> Self {
        Overlay { edge: "right".into(), along: 0.17, inset: 0.0, x: 0.6, y: 0.2, width: 300.0, height: 460.0, tab_length: 118.0, tab_width: 34.0, scale: 100.0, always_on_top: true, auto_attach: false, hide_unfocused: true, minimise_main: false, remember_expanded: false, snap: true, expanded: false, apps: vec![] }
    }
}
