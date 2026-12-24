//! A stand-in for the game, only for tests: a window with an egg button and an inventory that scrolls.
//! It is drawn from real row pictures. Pass "self" to let it scroll by itself, as a player would,
//! or "live" to show pickup messages and a honey counter. Like the game, it ignores the wheel and clicks until the mouse has moved.
use image::{imageops, Rgb, RgbImage};
use std::sync::Mutex;
use windows::{core::w, Win32::{Foundation::*, Graphics::Gdi::*, System::LibraryLoader::GetModuleHandleW, UI::WindowsAndMessaging::*}};

struct Game { rows: Vec<RgbImage>, egg: RgbImage, scroll: i32, open: bool, ticks: u32, auto: bool, live: Option<[RgbImage; 3]>, moves: u32, mouse: (i16, i16) }
static GAME: Mutex<Option<Game>> = Mutex::new(None);
const TOP: i32 = 80;

fn draw(g: &Game, w: i32, h: i32) -> RgbImage {
    let t = g.ticks;
    let mut img = RgbImage::from_fn(w as u32, h as u32, |x, y| Rgb([190 + ((x + t) % 23) as u8, 160 + ((y + t) % 17) as u8, 40]));
    imageops::overlay(&mut img, &g.egg, 0, 0);
    if let Some([honey, one, two]) = &g.live {
        imageops::overlay(&mut img, honey, (w as i64 - honey.width() as i64) / 2, 6);
        if let Some(m) = match t { 30..70 => Some(one), 70..110 => Some(two), _ => None } { imageops::overlay(&mut img, m, w as i64 - m.width() as i64, h as i64 - m.height() as i64); }
    }
    let view = h - TOP - 40;
    if g.open {
        for y in TOP..TOP + view { for x in 0..320 { img.put_pixel(x, y as u32, if x < 306 { Rgb([186, 176, 165]) } else if x < 308 { Rgb([150, 148, 152]) } else { Rgb([165, 170, 168]) }); } }
        for (i, r) in g.rows.iter().enumerate() { let y = TOP + i as i32 * 90 - g.scroll; for ry in 0..80 { let yy = y + ry; if yy >= TOP && yy < TOP + view { for x in 0..306 { img.put_pixel(x, yy as u32, *r.get_pixel(x, ry as u32)); } } } }
        let whole = g.rows.len() as i32 * 90 - 10;
        let (len, at) = (view * view / whole, g.scroll * view / whole);
        for y in TOP + at..=(TOP + at + len).min(TOP + view - 1) { for x in 308..320 { img.put_pixel(x, y as u32, Rgb([225, 219, 210])); } }
    }
    img
}
fn size(h: HWND) -> (i32, i32) { let mut r = RECT::default(); unsafe { let _ = GetClientRect(h, &mut r); } (r.right, r.bottom) }
fn scroll(h: HWND, d: i32) { let (_, hh) = size(h); let mut l = GAME.lock().unwrap(); let g = l.as_mut().unwrap(); let max = (g.rows.len() as i32 * 90 - 10 - (hh - TOP - 40)).max(0); g.scroll = (g.scroll + d).clamp(0, max); }

unsafe extern "system" fn window(h: HWND, m: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match m {
        WM_PAINT => {
            let mut ps = PAINTSTRUCT::default();
            let dc = BeginPaint(h, &mut ps);
            let (w, hh) = size(h);
            if w > 0 && hh > 200 {
                let img = draw(GAME.lock().unwrap().as_ref().unwrap(), w, hh);
                let px: Vec<u8> = img.pixels().flat_map(|p| [p.0[2], p.0[1], p.0[0], 0]).collect();
                let i = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: 40, biWidth: w, biHeight: -hh, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
                SetDIBitsToDevice(dc, 0, 0, w as u32, hh as u32, 0, 0, 0, hh as u32, px.as_ptr() as *const _, &i, DIB_RGB_COLORS);
            }
            let _ = EndPaint(h, &ps);
            LRESULT(0)
        }
        WM_ERASEBKGND => LRESULT(1),
        WM_MOUSEMOVE => { let at = (lp.0 as i16, (lp.0 >> 16) as i16); let mut l = GAME.lock().unwrap(); let g = l.as_mut().unwrap(); if g.mouse != at { g.mouse = at; g.moves += 1; } LRESULT(0) }
        WM_MOUSEWHEEL => { if GAME.lock().unwrap().as_ref().unwrap().moves < 2 { return LRESULT(0); } scroll(h, if (wp.0 >> 16) as i16 > 0 { -60 } else { 60 }); let _ = InvalidateRect(Some(h), None, false); LRESULT(0) }
        WM_LBUTTONDOWN => { let (x, y) = (lp.0 as i16, (lp.0 >> 16) as i16); if x < 56 && y < 60 && GAME.lock().unwrap().as_ref().unwrap().moves >= 2 { let mut l = GAME.lock().unwrap(); let g = l.as_mut().unwrap(); g.open = !g.open; g.moves = 0; } let _ = InvalidateRect(Some(h), None, false); LRESULT(0) }
        WM_TIMER => { let go = { let mut l = GAME.lock().unwrap(); let g = l.as_mut().unwrap(); g.ticks += 1; g.auto && g.open && g.ticks > 25 && g.ticks % 4 == 0 }; if go { scroll(h, 120); } let _ = InvalidateRect(Some(h), None, false); LRESULT(0) }
        WM_DESTROY => { PostQuitMessage(0); LRESULT(0) }
        _ => DefWindowProcW(h, m, wp, lp),
    }
}
fn main() -> windows::core::Result<()> {
    let dir = format!("{}/../tests/fixtures/scanner", env!("CARGO_MANIFEST_DIR"));
    let open = |f: &str| image::open(format!("{dir}/{f}")).unwrap().to_rgb8();
    let inv = open("inventory.png");
    let mut rows: Vec<RgbImage> = (0..7).map(|i| imageops::crop_imm(&inv, 0, 128 + 90 * i, 306, 80).to_image()).collect();
    let labels: std::collections::BTreeMap<String, serde_json::Value> = serde_json::from_str(&std::fs::read_to_string(format!("{dir}/labels.json")).unwrap()).unwrap();
    for f in labels.keys() {
        let img = open(&format!("rows/{f}"));
        let Some(l) = scanner::layout::find(&img, None) else { continue };
        let r = l.rows[0];
        if r.cut_top || r.cut_bottom || l.cell_x < 0 { continue; }
        rows.push(imageops::resize(&scanner::crop(&img, scanner::layout::Rect { x: l.cell_x, y: r.top, w: l.strip_right - l.cell_x, h: r.bottom - r.top }), 306, 80, imageops::FilterType::Triangle));
    }
    let auto = std::env::args().any(|a| a == "self");
    let live = |f: &str| image::open(format!("{dir}/../live/{f}")).unwrap().to_rgb8();
    let live = std::env::args().any(|a| a == "live").then(|| [live("honey.png"), live("drawn-1.png"), live("drawn-2.png")]);
    *GAME.lock().unwrap() = Some(Game { egg: imageops::crop_imm(&inv, 0, 0, 56, 60).to_image(), rows, scroll: 0, open: auto, ticks: 0, auto, live, moves: 0, mouse: (-1, -1) });
    unsafe {
        let _ = windows::Win32::UI::HiDpi::SetProcessDpiAwarenessContext(windows::Win32::UI::HiDpi::DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let i = GetModuleHandleW(None)?;
        let c = WNDCLASSW { lpfnWndProc: Some(window), hInstance: i.into(), lpszClassName: w!("FakeGame"), hCursor: LoadCursorW(None, IDC_ARROW)?, ..Default::default() };
        RegisterClassW(&c);
        let h = CreateWindowExW(WINDOW_EX_STYLE(0), w!("FakeGame"), w!("HiveLens test game"), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 200, 120, 1016, 760, None, None, Some(i.into()), None)?;
        SetTimer(Some(h), 1, 100, None);
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() { let _ = TranslateMessage(&m); DispatchMessageW(&m); }
    }
    Ok(())
}
