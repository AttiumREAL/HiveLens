mod buddy; mod config; mod overlay; mod scan; mod store; mod update; mod watch; mod win;
use base64::Engine as _;
use config::Config;
use serde_json::{json, Map, Value};
use std::{collections::BTreeMap, path::PathBuf, sync::{atomic::{AtomicBool, Ordering::SeqCst}, Mutex}};
use tauri::{menu::{Menu, MenuItem, PredefinedMenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}, AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::DialogExt as _;
use tauri_plugin_global_shortcut::{GlobalShortcutExt as _, ShortcutState};
use tauri_plugin_notification::NotificationExt as _;
use tauri_plugin_opener::OpenerExt as _;

pub struct App { store: store::Store, config: Mutex<Config>, overlay: Mutex<overlay::State>, scan: scan::Scan, shortcuts: Mutex<BTreeMap<String, String>>, tray: Mutex<Vec<MenuItem<Wry>>>, making: Mutex<()>, quitting: AtomicBool, dir: PathBuf, portable: bool }
pub type Res<T> = Result<T, String>;
pub fn text<E: std::fmt::Display>(e: E) -> String { e.to_string() }

/// Beside the program for the portable version, otherwise in the user's app data.
fn data_dir(app: &AppHandle) -> (PathBuf, bool) {
    if let Ok(d) = std::env::var("BSS_PLANNER_DATA") { return (d.into(), true); }
    if let Some(d) = std::env::current_exe().ok().and_then(|e| e.parent().map(|p| p.to_path_buf())) { if d.join("portable.txt").exists() { return (d.join("data"), true); } }
    (app.path().app_data_dir().unwrap_or_else(|_| "data".into()), false)
}

// ------------------------------------------------------------- windows
pub fn builder<'a>(app: &'a AppHandle, label: &str, page: &str) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    let a = app.state::<App>();
    let b = WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into())).transparent(true).visible(false).disable_drag_drop_handler()
        // The pages are all bundled, so nothing may ever lead a window to another site.
        .on_navigation(|u| u.scheme() == "tauri" || u.host_str() == Some("tauri.localhost"));
    if a.portable { b.data_directory(a.dir.join("webview")) } else { b }
}
pub fn hwnd(w: &WebviewWindow) -> Res<isize> { w.hwnd().map(|h| h.0 as isize).map_err(text) }
/// Never call this from the main thread: creating a window waits for it.
pub fn overlay_window(app: &AppHandle) -> Res<isize> {
    let a = app.state::<App>();
    let _one = a.making.lock().unwrap();
    if let Some(w) = app.get_webview_window("overlay") { return hwnd(&w); }
    let w = builder(app, "overlay", "overlay.html").title("HiveLens overlay").inner_size(34.0, 118.0).decorations(false).shadow(false).resizable(false).skip_taskbar(true).focusable(false).focused(false).always_on_top(true).build().map_err(text)?;
    let scale = a.config.lock().unwrap().overlay.scale;
    let _ = w.set_zoom(scale / 100.0);
    hwnd(&w)
}
pub fn progress_window(app: &AppHandle, target: isize) -> Option<isize> {
    let a = app.state::<App>();
    let _one = a.making.lock().unwrap();
    let w = match app.get_webview_window("progress") { Some(w) => w, None => builder(app, "progress", "progress.html").title("HiveLens scan").inner_size(300.0, 176.0).decorations(false).shadow(false).resizable(false).skip_taskbar(true).focusable(false).focused(false).always_on_top(true).build().ok()? };
    let h = hwnd(&w).ok()?;
    let c = win::client(target)?;
    let k = win::scale(target);
    let (pw, ph) = ((300.0 * k) as i32, (176.0 * k) as i32);
    win::hide_from_capture(h, true);
    win::place(h, scanner::layout::Rect { x: c.x + c.w - pw - (16.0 * k) as i32, y: c.y + (16.0 * k) as i32, w: pw, h: ph }, win::Layer::Top);
    Some(h)
}
pub fn show_main(app: &AppHandle) { if let Some(w) = app.get_webview_window("main") { if !buddy::menu_open(app) { buddy::dock(app); buddy::announce(app, true); } let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); } }
fn quit(app: &AppHandle) {
    let a = app.state::<App>();
    a.quitting.store(true, SeqCst);
    a.scan.cancel();
    let _ = app.global_shortcut().unregister_all();
    app.exit(0);
}

// ------------------------------------------------------------- settings
fn read_config(v: Option<Value>) -> Config {
    let mut c: Config = v.and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
    // Settings from before the slim title bar became the default.
    if c.window.v < 2 { c.window.borderless = true; }
    c
}
fn apply(app: &AppHandle) {
    let a = app.state::<App>();
    let c = a.config.lock().unwrap().clone();
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_always_on_top(c.window.always_on_top);
        let _ = w.set_decorations(!c.window.borderless);
        let _ = w.set_shadow(!c.window.borderless);
        // With the bee on the screen, the bee stands for the program, not a taskbar button.
        let _ = w.set_skip_taskbar(c.buddy.on);
        if let Ok(h) = hwnd(&w) { win::bare(h, c.window.borderless); }
        let _ = w.set_resizable(!c.window.lock);
        let _ = w.set_zoom(c.window.scale.clamp(50.0, 200.0) / 100.0);
        if let Ok(h) = hwnd(&w) { win::lock_move(h, c.window.lock); }
    }
    if let Some(w) = app.get_webview_window("overlay") { let _ = w.set_zoom(c.overlay.scale.clamp(50.0, 250.0) / 100.0); }
    // The portable version leaves nothing in the registry.
    if !a.portable {
        let auto = app.autolaunch();
        if auto.is_enabled().unwrap_or(false) != c.general.autostart { let _ = if c.general.autostart { auto.enable() } else { auto.disable() }; }
    }
    register(app, &c.shortcuts);
    buddy::sync(app);
    overlay::sync(app);
    overlay::auto_attach(app, win::foreground());
}
fn register(app: &AppHandle, keys: &BTreeMap<String, String>) {
    let g = app.global_shortcut();
    let _ = g.unregister_all();
    let mut errors = BTreeMap::new();
    let mut used: BTreeMap<u32, String> = BTreeMap::new();
    for (action, k) in keys {
        if k.is_empty() { continue; }
        let Ok(s) = k.parse::<tauri_plugin_global_shortcut::Shortcut>() else { errors.insert(action.clone(), "This is not a valid shortcut".to_string()); continue };
        if used.insert(s.id(), action.clone()).is_some() { errors.insert(action.clone(), "Another action already uses this shortcut".into()); continue; }
        let name = action.clone();
        if g.on_shortcut(s, move |app, _, e| if e.state == ShortcutState::Pressed { act(app, &name) }).is_err() { errors.insert(action.clone(), "Another program already uses this shortcut".into()); }
    }
    if app.state::<App>().scan.running.load(SeqCst) { set_escape(app, true); }
    *app.state::<App>().shortcuts.lock().unwrap() = errors.clone();
    let _ = app.emit("shortcuts", errors);
}
/// Escape belongs to every other program, so it is only taken while a scan runs.
pub fn set_escape(app: &AppHandle, on: bool) {
    let g = app.global_shortcut();
    let _ = if on { g.on_shortcut("Escape", |app, _, e| if e.state == ShortcutState::Pressed { app.state::<App>().scan.cancel() }) } else { g.unregister("Escape") };
}

// ------------------------------------------------------------- actions shared by shortcuts, tray and pages
fn pop_out(app: &AppHandle) {
    let apps = app.state::<App>().config.lock().unwrap().overlay.apps.clone();
    let l: Vec<_> = win::list(&apps).into_iter().filter(|w| w.roblox).collect();
    let problem = match l.as_slice() { [one] => overlay::attach(app, one.hwnd.parse().unwrap_or(0)).err(), [] => Some("none".into()), _ => Some("several".into()) };
    if let Some(p) = problem { show_main(app); let _ = app.emit_to("main", "choose-window", p); }
}
pub fn act(app: &AppHandle, name: &str) {
    let (app, name) = (app.clone(), name.to_string());
    std::thread::spawn(move || {
        let app = &app;
        let s = overlay::status(app);
        match name.as_str() {
            "open" => show_main(app),
            "overlay" | "attach" => if s.attached { overlay::detach(app, false) } else { pop_out(app) },
            "expand" => if s.attached { overlay::set_expanded(app, !s.expanded) } else { pop_out(app) },
            "hide" => if s.attached { overlay::set_hidden(app, !s.hidden) } else { pop_out(app) },
            "click" => overlay::set_through(app, !s.click_through),
            "restore" => { overlay::set_through(app, false); if s.attached { overlay::set_hidden(app, false); overlay::set_expanded(app, true); } show_main(app); let _ = app.emit("restore", ()); }
            // The pages keep these settings, so they carry out the change.
            "scan" | "top" | "missing" => { let _ = app.emit_to("main", "action", name); }
            "settings" => { show_main(app); let _ = app.emit_to("main", "goto", "#/settings"); }
            "talk" => { let _ = app.emit_to("buddy", "bee-talk", ()); }
            "exit" => quit(app),
            _ => {}
        }
    });
}
pub fn refresh_tray(app: &AppHandle, s: &overlay::Status) {
    let items = app.state::<App>().tray.lock().unwrap().clone();
    for i in items {
        let t = match i.id().0.as_str() { "hide" => if s.attached && !s.hidden { "Hide overlay" } else { "Show overlay" }, "attach" => if s.attached { "Detach from Roblox" } else { "Attach to Roblox" }, "expand" => if s.expanded { "Collapse checklist" } else { "Expand checklist" }, "click" => if s.click_through { "Turn click-through off" } else { "Turn click-through on" }, _ => continue };
        let _ = i.set_text(t);
    }
}

// ------------------------------------------------------------- commands
#[tauri::command] fn store_all(a: tauri::State<App>) -> Map<String, Value> { a.store.all() }
#[tauri::command(async)] fn store_set(app: AppHandle, w: WebviewWindow, values: Map<String, Value>) -> Res<()> {
    let a = app.state::<App>();
    a.store.set(&values)?;
    for l in ["main", "overlay", "progress", "buddy"] { if l != w.label() { let _ = app.emit_to(l, "store", &values); } }
    if let Some(c) = values.get("desktop") { *a.config.lock().unwrap() = read_config(Some(c.clone())); apply(&app); }
    Ok(())
}
#[tauri::command(async)] fn windows(app: AppHandle) -> Vec<win::Win> { let apps = app.state::<App>().config.lock().unwrap().overlay.apps.clone(); win::list(&apps) }
#[tauri::command(async)] fn attach(app: AppHandle, hwnd: String) -> Res<()> { overlay::attach(&app, hwnd.parse().map_err(text)?) }
#[tauri::command(async)] fn status(app: AppHandle) -> overlay::Status { overlay::status(&app) }
#[tauri::command(async)] fn action(app: AppHandle, name: String) { act(&app, &name) }
#[tauri::command(async)] fn set_overlay(app: AppHandle, expanded: Option<bool>, hidden: Option<bool>, typing: Option<bool>, click_through: Option<bool>) {
    if let Some(v) = expanded { overlay::set_expanded(&app, v); }
    if let Some(v) = hidden { overlay::set_hidden(&app, v); }
    if let Some(v) = typing { overlay::set_typing(&app, v); }
    if let Some(v) = click_through { overlay::set_through(&app, v); }
}
#[tauri::command(async)] fn drag_overlay(app: AppHandle, resize: bool) { overlay::drag(&app, resize) }
#[tauri::command(async)] fn show_planner(app: AppHandle, hash: String) { show_main(&app); if !hash.is_empty() { let _ = app.emit_to("main", "goto", hash); } }
#[tauri::command(async)] fn window_action(app: AppHandle, name: String) {
    let Some(w) = app.get_webview_window("main") else { return };
    let _ = match name.as_str() { "minimise" => w.minimize(), "maximise" => if w.is_maximized().unwrap_or(false) { w.unmaximize() } else { w.maximize() }, "close" => w.close(), "drag" => if app.state::<App>().config.lock().unwrap().window.lock { Ok(()) } else if buddy::shown(&app).is_some() { buddy::buddy_drag(app.clone()); Ok(()) } else { w.start_dragging() }, _ => Ok(()) };
}
#[tauri::command] fn shortcut_errors(a: tauri::State<App>) -> BTreeMap<String, String> { a.shortcuts.lock().unwrap().clone() }
/// Frees the shortcuts while the user presses keys for a new one.
#[tauri::command(async)] fn pause_shortcuts(app: AppHandle, on: bool) { if on { let _ = app.global_shortcut().unregister_all(); } else { let k = app.state::<App>().config.lock().unwrap().shortcuts.clone(); register(&app, &k); } }
#[tauri::command(async)] fn save_file(app: AppHandle, name: String, data: String) -> Res<bool> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(text)?;
    let ext = name.rsplit('.').next().unwrap_or("txt").to_string();
    let mut d = app.dialog().file().set_file_name(&name).add_filter(ext.to_uppercase(), &[&ext]);
    if let Some(w) = app.get_webview_window("main") { d = d.set_parent(&w); }
    match d.blocking_save_file() { Some(p) => { std::fs::write(p.into_path().map_err(text)?, bytes).map_err(text)?; Ok(true) } None => Ok(false) }
}
#[tauri::command(async)] fn open_url(app: AppHandle, url: String) -> Res<()> { if url.starts_with("https://") { app.opener().open_url(url, None::<&str>).map_err(text) } else { Err("Only web links can be opened".into()) } }
#[tauri::command(async)] fn open_data_folder(app: AppHandle) -> Res<()> { let d = app.state::<App>().dir.clone(); app.opener().open_path(d.to_string_lossy(), None::<&str>).map_err(text) }
#[tauri::command(async)] fn notify(app: AppHandle, title: String, body: String) -> Res<()> { app.notification().builder().title(title).body(body).show().map_err(text) }
#[tauri::command(async)] fn scan_start(app: AppHandle, mode: String, options: scanner::session::Options) -> Res<()> { scan::start(&app, mode, options) }
#[tauri::command] fn scan_stop(a: tauri::State<App>, finish: bool) { if finish { a.scan.finish() } else { a.scan.cancel() } }
#[tauri::command(async)] fn scan_pictures(app: AppHandle, images: Vec<String>, options: scanner::session::Options) -> Res<Value> { scan::pictures(&app, images, options) }
#[tauri::command(async)] fn snapshot(app: AppHandle, options: scanner::session::Options) -> Res<scan::Shot> { scan::snapshot(&app, options) }
#[tauri::command] fn about(a: tauri::State<App>) -> Value { json!({ "version": env!("CARGO_PKG_VERSION"), "portable": a.portable, "folder": a.dir, "since": std::fs::metadata(&a.dir).ok().and_then(|m| m.created().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64) }) }

pub fn run() {
    let b = tauri::Builder::default();
    // A test runs beside the copy somebody is using, with its own data folder.
    let b = if std::env::var_os("BSS_PLANNER_TEST_EXE").is_some() { b } else { b.plugin(tauri_plugin_single_instance::init(|app, _, _| show_main(app))) };
    b.plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--startup"])))
        .plugin(tauri_plugin_notification::init()).plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()).plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![store_all, store_set, windows, attach, status, action, set_overlay, drag_overlay, show_planner, window_action, shortcut_errors, pause_shortcuts, save_file, open_url, open_data_folder, notify, scan_start, scan_stop, scan_pictures, snapshot, about, buddy::menu_state, buddy::toggle_menu, buddy::hide_menu, buddy::buddy_drag, buddy::buddy_menu, buddy::buddy_say, buddy::buddy_quiet, buddy::buddy_said, update::update_check, update::update_install, update::update_note])
        .setup(|app| {
            let app = app.handle().clone();
            let (dir, portable) = data_dir(&app);
            let store = store::Store::open(dir.clone());
            let config = read_config(store.get("desktop"));
            let hidden = config.general.start_hidden && std::env::args().any(|a| a == "--startup");
            app.manage(App { store, config: Mutex::new(config), overlay: Default::default(), scan: Default::default(), shortcuts: Default::default(), tray: Default::default(), making: Default::default(), quitting: AtomicBool::new(false), dir: dir.clone(), portable });
            // Remembers place and size of the planner window only. The overlay follows the game.
            app.plugin(tauri_plugin_window_state::Builder::default().with_denylist(&["overlay", "progress", "buddy", "bubble"]).with_state_flags(tauri_plugin_window_state::StateFlags::POSITION | tauri_plugin_window_state::StateFlags::SIZE | tauri_plugin_window_state::StateFlags::MAXIMIZED).with_filename(if portable { dir.join("window.json").to_string_lossy().into_owned() } else { "window.json".into() }).build())?;
            let bare = app.state::<App>().config.lock().unwrap().window.borderless;
            let main = builder(&app, "main", "planner.html").title("HiveLens").decorations(!bare).shadow(!bare).inner_size(1240.0, 820.0).min_inner_size(360.0, 320.0).build()?;
            let item = |id: &str, t: &str| MenuItem::with_id(&app, id, t, true, None::<&str>);
            let items = vec![item("open", "Open HiveLens")?, item("attach", "Attach to Roblox")?, item("hide", "Show overlay")?, item("expand", "Expand checklist")?, item("scan", "Scan inventory")?, item("top", "Toggle always on top")?, item("click", "Turn click-through on")?, item("restore", "Restore windows and clicks")?, item("talk", "Say something")?, item("settings", "Settings")?, item("exit", "Exit")?];
            let menu = Menu::new(&app)?;
            for (i, m) in items.iter().enumerate() { if [1, 4, 8, 10].contains(&i) { menu.append(&PredefinedMenuItem::separator(&app)?)?; } menu.append(m)?; }
            app.manage(update::Found::default());
            app.manage(buddy::BeeMenu(menu.clone()));
            *app.state::<App>().tray.lock().unwrap() = items;
            TrayIconBuilder::with_id("tray").icon(app.default_window_icon().cloned().ok_or("The icon is missing")?).tooltip("HiveLens").menu(&menu).show_menu_on_left_click(false)
                .on_menu_event(|app, e| act(app, e.id().0.as_str()))
                .on_tray_icon_event(|t, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { show_main(t.app_handle()) })
                .build(&app)?;
            overlay::start(app.clone());
            watch::start(app.clone());
            // With the bee on the screen, the menu waits until it is clicked.
            let b = app.state::<App>().config.lock().unwrap().buddy.clone();
            if !hidden && (!b.on || b.open_at_start) { let _ = main.show(); }
            let app2 = app.clone();
            std::thread::spawn(move || apply(&app2));
            Ok(())
        })
        .on_window_event(|w, e| {
            if w.label() != "main" { return; }
            let app = w.app_handle();
            let g = app.state::<App>().config.lock().unwrap().general.clone();
            match e {
                WindowEvent::CloseRequested { api, .. } => { api.prevent_close(); if g.close_to_tray || app.state::<App>().config.lock().unwrap().buddy.on { buddy::fold(app); } else { quit(app); } }
                WindowEvent::Moved(_) | WindowEvent::Resized(_) if !w.is_minimized().unwrap_or(false) => buddy::follow(app),
                WindowEvent::Resized(_) if g.minimise_to_tray && w.is_minimized().unwrap_or(false) => { let _ = w.hide(); }
                _ => {}
            }
        })
        .build(tauri::generate_context!()).expect("HiveLens could not start")
        .run(|app, e| if let tauri::RunEvent::ExitRequested { api, .. } = e { if !app.state::<App>().quitting.load(SeqCst) { api.prevent_exit(); } });
}
