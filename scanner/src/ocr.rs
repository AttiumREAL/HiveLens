//! Text recognition that is part of Windows. It runs offline and needs no extra install.
use image::GrayImage;
#[derive(Clone, Debug)]
pub struct Line { pub text: String, pub x: f32, pub y: f32, pub w: f32, pub h: f32 }

#[cfg(windows)]
pub fn read(img: &GrayImage) -> Result<Vec<Line>, String> {
    use windows::{core::HSTRING, Globalization::Language, Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap}, Media::Ocr::OcrEngine, Storage::Streams::DataWriter};
    let run = || -> windows::core::Result<Vec<Line>> {
        let engine = ["en-US", "en-GB", "en"].iter().find_map(|l| OcrEngine::TryCreateFromLanguage(&Language::CreateLanguage(&HSTRING::from(*l)).ok()?).ok())
            .map_or_else(OcrEngine::TryCreateFromUserProfileLanguages, Ok)?;
        let w = DataWriter::new()?;
        w.WriteBytes(img.as_raw())?;
        let bmp = SoftwareBitmap::CreateCopyFromBuffer(&w.DetachBuffer()?, BitmapPixelFormat::Gray8, img.width() as i32, img.height() as i32)?;
        let mut out = vec![];
        for l in engine.RecognizeAsync(&bmp)?.get()?.Lines()? {
            let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, 0f32, 0f32);
            for word in l.Words()? { let r = word.BoundingRect()?; x0 = x0.min(r.X); y0 = y0.min(r.Y); x1 = x1.max(r.X + r.Width); y1 = y1.max(r.Y + r.Height); }
            out.push(Line { text: l.Text()?.to_string_lossy(), x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        }
        Ok(out)
    };
    run().map_err(|e| format!("Windows text recognition is not available: {}", e.message()))
}
#[cfg(not(windows))]
pub fn read(_: &GrayImage) -> Result<Vec<Line>, String> { Err("Text recognition needs Windows".into()) }
