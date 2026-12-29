//! Screenshots that reach the clipboard: saved for the notch to show, drag out
//! or read the text of.
//!
//! The clipboard history's listener reports every change here, even while the
//! history itself is off. A picture that comes alone, with no text, web content
//! or files beside it, is taken as a screenshot. Off by default
//! (`bloom-captures-enabled`); while it's off nothing is read.

use crate::clipboard_history::{clipboard_format, is_private, open_clipboard};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::codecs::{bmp::BmpDecoder, png::PngDecoder};
use image::imageops::FilterType;
use image::{DynamicImage, GrayImage, ImageDecoder, ImageFormat, ImageReader, ImageResult};
use serde::{Deserialize, Serialize};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use windows::core::w;
use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::DataWriter;
use windows::Win32::Foundation::{HGLOBAL, HWND, SYSTEMTIME};
use windows::Win32::System::DataExchange::{
    CloseClipboard, GetClipboardData, GetClipboardOwner, IsClipboardFormatAvailable,
};
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{CF_DIB, CF_HDROP, CF_UNICODETEXT};
use windows::Win32::System::SystemInformation::GetLocalTime;
use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

/// Largest preview, in pixels. Smaller captures keep their size.
const THUMBNAIL: (u32, u32) = (480, 300);
/// Largest picture handled, in pixels: six 4K screens fit.
const MAX_PIXELS: u64 = 50_000_000;
/// Some tools copy each capture twice. The same picture again this soon is
/// still the same capture.
const REPEAT: Duration = Duration::from_secs(3);
/// How many captures are kept, besides the ones on the shelf, and for how long.
const KEEP: usize = 20;
const KEEP_FOR: Duration = Duration::from_secs(7 * 24 * 60 * 60);
/// A capture saved again this long after it was made was edited.
const EDITED: Duration = Duration::from_secs(5);
/// Largest file whose text is read.
const MAX_FILE: u64 = 50 * 1024 * 1024;
/// Pictures up to this size, a 1440p screen, are doubled before reading their
/// text. Text on a screen is smaller than Windows expects: with letters from 11
/// to 20 pixels it makes a third of the mistakes this way. Larger pictures come
/// from screens that already show larger text.
const MAX_DOUBLED: u32 = 2560 * 1440;

/// Sent as `capture-added`, and as `clipboard-image-changed` by the clipboard history.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Capture {
    pub path: String,
    pub width: u32,
    pub height: u32,
    /// Small PNG preview as a data URL.
    pub thumbnail: String,
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    crate::utils::local_data_dir(app)
        .map(|data| data.join("captures"))
        .map_err(|e| e.to_string())
}

/// Clears out old captures, all but the ones the user kept: on the `shelf`, or
/// drawn on and saved again.
#[tauri::command(async)]
pub fn clean_captures(app: AppHandle, shelf: Vec<PathBuf>) {
    let Ok(folder) = folder(&app) else { return };
    // There is no folder until the first capture.
    let Ok(entries) = std::fs::read_dir(&folder) else {
        return;
    };
    let files = entries
        .flatten()
        .filter(|entry| !shelf.contains(&entry.path()))
        .filter_map(|entry| {
            let file = entry.metadata().ok().filter(|file| file.is_file())?;
            let modified = file.modified().ok()?;
            let edited = modified
                .duration_since(file.created().ok()?)
                .is_ok_and(|later| later > EDITED);
            let name = entry.file_name().into_string().ok()?;
            (!edited).then(|| (name, modified.elapsed().unwrap_or_default()))
        })
        .collect();
    for name in expired(files) {
        let _ = std::fs::remove_file(folder.join(name));
    }
}

/// Of some files and their ages, the captures to delete.
fn expired(mut files: Vec<(String, Duration)>) -> Vec<String> {
    files.retain(|(name, _)| is_capture_name(name));
    files.sort_by_key(|(_, age)| *age);
    files
        .into_iter()
        .enumerate()
        .filter(|(newer, (_, age))| *newer >= KEEP || *age > KEEP_FOR)
        .map(|(_, (name, _))| name)
        .collect()
}

/// A capture's name without extension, in the app's language: "Screenshot
/// 2026-12-25 04.30.12".
fn capture_name(taken: &SYSTEMTIME) -> String {
    format!(
        "{} {:04}-{:02}-{:02} {:02}.{:02}.{:02}",
        crate::i18n::native_text("/notch/commandCenter/screenshot"),
        taken.wYear,
        taken.wMonth,
        taken.wDay,
        taken.wHour,
        taken.wMinute,
        taken.wSecond
    )
}

/// Whether `save` could have named a file, whatever the language was then.
fn is_capture_name(name: &str) -> bool {
    const TIME: &[u8] = b" 0000-00-00 00.00.00";
    let Some(stem) = name.strip_suffix(".png") else {
        return false;
    };
    let stem = match stem
        .strip_suffix(')')
        .and_then(|stem| stem.rsplit_once(" ("))
    {
        Some((stem, copy)) if copy.bytes().all(|c| c.is_ascii_digit()) => stem,
        _ => stem,
    };
    stem.len() > TIME.len()
        && stem.as_bytes()[stem.len() - TIME.len()..]
            .iter()
            .zip(TIME)
            .all(|(c, shape)| match shape {
                b'0' => c.is_ascii_digit(),
                _ => c == shape,
            })
}

// From the clipboard to a file

/// Called by the clipboard listener, on its own thread, after every change.
pub(crate) unsafe fn clipboard_changed(app: &AppHandle, listener: HWND) {
    let on = crate::utils::get_setting_str(app, "bloom-captures-enabled");
    if on.as_deref() != Some("true") {
        return;
    }
    let Some(picture) = copied_picture(listener, &not_a_screenshot()) else {
        return;
    };
    let app = app.clone();
    std::thread::spawn(move || match save(&app, &picture) {
        Ok(Some(capture)) => {
            crate::shelf::note(std::slice::from_ref(&capture.path));
            let _ = app.emit_to("main", "capture-added", capture);
        }
        Ok(None) => {}
        Err(error) => crate::diagnostics::record("capture_save_failed", &error),
    });
}

/// What never comes with a screenshot. Browsers add the web address of a copied
/// image as HTML.
fn not_a_screenshot() -> [u32; 4] {
    [
        CF_UNICODETEXT.0 as u32,
        CF_HDROP.0 as u32,
        clipboard_format(w!("HTML Format")),
        clipboard_format(w!("Rich Text Format")),
    ]
}

/// The clipboard's picture, when Bloom didn't put it there and none of `company`
/// comes with it. `None` when the copy is marked private.
pub(crate) unsafe fn copied_picture(listener: HWND, company: &[u32]) -> Option<Vec<u8>> {
    has_picture_without(company)
        .then(|| read_picture(Some(listener)))
        .flatten()
}

/// The clipboard doesn't have to be open.
unsafe fn has_picture_without(company: &[u32]) -> bool {
    let has = |format: u32| IsClipboardFormatAvailable(format).is_ok();
    let picture = has(CF_DIB.0 as u32) || has(clipboard_format(w!("PNG")));
    if !picture || company.iter().copied().any(has) {
        return false;
    }
    let mut owner = 0;
    if let Ok(window) = GetClipboardOwner() {
        GetWindowThreadProcessId(window, Some(&mut owner));
    }
    owner != std::process::id()
}

/// The clipboard's picture: a PNG file when there is one, otherwise a `CF_DIB`
/// block, which Windows makes from any other kind of bitmap. (Not `CF_DIBV5`:
/// the ones Windows 11 makes have three pixels too many at the start.) `None`
/// when the copy is marked private.
unsafe fn read_picture(listener: Option<HWND>) -> Option<Vec<u8>> {
    if !open_clipboard(listener) {
        return None;
    }
    let picture = if is_private() {
        None
    } else {
        read_format(clipboard_format(w!("PNG"))).or_else(|| read_format(CF_DIB.0 as u32))
    };
    // Always release the clipboard: apps wait on it.
    let _ = CloseClipboard();
    picture
}

/// A copy of one clipboard format. The clipboard must be open.
unsafe fn read_format(format: u32) -> Option<Vec<u8>> {
    IsClipboardFormatAvailable(format).ok()?;
    let memory = HGLOBAL(GetClipboardData(format).ok()?.0);
    let size = GlobalSize(memory);
    // Four bytes per pixel, plus the header.
    if size == 0 || size as u64 > MAX_PIXELS * 4 + 1024 {
        return None;
    }
    let start = GlobalLock(memory) as *const u8;
    if start.is_null() {
        return None;
    }
    let bytes = std::slice::from_raw_parts(start, size).to_vec();
    let _ = GlobalUnlock(memory);
    Some(bytes)
}

/// Where a PNG file ends: the clipboard's memory can be longer. `None` when it
/// is cut short.
fn png_end(picture: &[u8]) -> Option<usize> {
    let mut at = 8usize;
    loop {
        // Each block has its length, its name, its bytes and a checksum.
        let block = picture.get(at..at.checked_add(8)?)?;
        let length = u32::from_be_bytes(block[..4].try_into().ok()?) as usize;
        at = at.checked_add(length)?.checked_add(12)?;
        if &block[4..] == b"IEND" {
            return (at <= picture.len()).then_some(at);
        }
    }
}

/// The picture, and whether it had to be made solid.
fn decode(picture: &[u8]) -> Result<(DynamicImage, bool), String> {
    let bytes = Cursor::new(picture);
    if picture.starts_with(b"\x89PNG") {
        finish(PngDecoder::new(bytes))
    } else {
        finish(BmpDecoder::new_without_file_header(bytes))
    }
}

fn finish(decoder: ImageResult<impl ImageDecoder>) -> Result<(DynamicImage, bool), String> {
    let decoder = decoder.map_err(|e| e.to_string())?;
    let (width, height) = decoder.dimensions();
    let size = u64::from(width) * u64::from(height);
    if !(1..=MAX_PIXELS).contains(&size) {
        return Err(format!("the picture is {width}x{height}"));
    }
    let mut image = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    // A program that doesn't use transparency leaves it at zero everywhere:
    // that's a solid picture, not an invisible one.
    let mut repaired = false;
    if let DynamicImage::ImageRgba8(pixels) = &mut image {
        if pixels.pixels().all(|pixel| pixel[3] == 0) {
            pixels.pixels_mut().for_each(|pixel| pixel[3] = 255);
            repaired = true;
        }
    }
    Ok((image, repaired))
}

fn png(image: &DynamicImage) -> Result<Vec<u8>, String> {
    let mut bytes = Cursor::new(Vec::new());
    image
        .write_to(&mut bytes, ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    Ok(bytes.into_inner())
}

/// The preview as a data URL. The same picture always gives the same one.
fn thumbnail(image: &DynamicImage) -> Result<String, String> {
    let (width, height) = THUMBNAIL;
    let small = if image.width() <= width && image.height() <= height {
        image.to_rgba8()
    } else {
        image.resize(width, height, FilterType::Triangle).to_rgba8()
    };
    let bytes = png(&small.into())?;
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
}

/// Whether this picture is the last one again, just copied. If not, it becomes
/// the last one.
fn is_repeat(last: &mut Option<(Instant, u64)>, now: Instant, thumbnail: &str) -> bool {
    let mut hasher = DefaultHasher::new();
    thumbnail.hash(&mut hasher);
    let picture = hasher.finish();
    let repeat =
        last.is_some_and(|(at, previous)| now.duration_since(at) < REPEAT && previous == picture);
    if !repeat {
        *last = Some((now, picture));
    }
    repeat
}

/// Saves a picture as a new file. `None` when it's a repeat.
fn save(app: &AppHandle, picture: &[u8]) -> Result<Option<Capture>, String> {
    // Held to the end, so captures are saved one at a time: they are large in
    // memory and may be named after the same second.
    static LAST: Mutex<Option<(Instant, u64)>> = Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(PoisonError::into_inner);
    let name = capture_name(&unsafe { GetLocalTime() });
    save_in(&folder(app)?, &name, picture, &mut last)
}

/// Saves a picture for the clipboard history. `None` when it's a repeat. Call it
/// with one picture at a time.
pub(crate) fn save_copied(folder: &Path, picture: &[u8]) -> Result<Option<Capture>, String> {
    static LAST: Mutex<Option<(Instant, u64)>> = Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(PoisonError::into_inner);
    let name = capture_name(&unsafe { GetLocalTime() });
    save_in(folder, &name, picture, &mut last)
}

fn save_in(
    folder: &Path,
    name: &str,
    picture: &[u8],
    last: &mut Option<(Instant, u64)>,
) -> Result<Option<Capture>, String> {
    let (image, repaired) = decode(picture)?;
    let thumbnail = thumbnail(&image)?;
    if is_repeat(last, Instant::now(), &thumbnail) {
        return Ok(None);
    }
    std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let mut path = folder.join(format!("{name}.png"));
    let mut copy = 2;
    while path.exists() {
        path = folder.join(format!("{name} ({copy}).png"));
        copy += 1;
    }
    // A good PNG is saved as it came.
    let ready = (picture.starts_with(b"\x89PNG") && !repaired).then(|| png_end(picture));
    match ready.flatten() {
        Some(end) => std::fs::write(&path, &picture[..end]),
        None => std::fs::write(&path, png(&image)?),
    }
    .map_err(|e| e.to_string())?;
    Ok(Some(Capture {
        path: path.to_string_lossy().into_owned(),
        width: image.width(),
        height: image.height(),
        thumbnail,
    }))
}

/// Saves a capture that was drawn on, and returns its path. `data_url` is a PNG.
#[tauri::command(async)]
pub fn save_annotated_capture(app: AppHandle, data_url: String) -> Result<String, String> {
    let picture = data_url
        .strip_prefix("data:image/png;base64,")
        .and_then(|data| STANDARD.decode(data).ok())
        .filter(|picture| picture.starts_with(b"\x89PNG"))
        .ok_or("Not a PNG picture")?;
    // With a name of its own, so `clean_captures` never takes it: it is the user's work.
    let name = format!("{} (edit)", capture_name(&unsafe { GetLocalTime() }));
    let saved = save_in(&folder(&app)?, &name, &picture, &mut None)?;
    let path = saved.ok_or("The picture was not saved")?.path;
    crate::shelf::note(std::slice::from_ref(&path));
    Ok(path)
}

/// Whether Bloom saved this file as a capture.
pub(crate) fn is_in_folder(app: &AppHandle, path: &Path) -> bool {
    folder(app).is_ok_and(|folder| path.parent() == Some(folder.as_path()))
}

// Text in an image

/// The text in an image, read by Windows without internet: one line per line,
/// empty when there is none. Fails with "no-ocr-language" when Windows can't
/// read any of the user's languages.
#[tauri::command]
pub async fn ocr_image(path: String) -> Result<String, String> {
    crate::quick_actions::with_com(move || read_text(Path::new(&path))).await
}

fn read_text(path: &Path) -> Result<String, String> {
    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|_| "no-ocr-language".to_string())?;
    let image = open_image(path)?.into_luma8();
    recognize(&engine, image).map_err(|e| e.to_string())
}

pub(crate) fn open_image(path: &Path) -> Result<DynamicImage, String> {
    let extension = path.extension().unwrap_or_default().to_ascii_lowercase();
    let is_image = ["png", "jpg", "jpeg", "bmp", "webp"]
        .iter()
        .any(|known| extension == *known);
    let fits = std::fs::metadata(path).is_ok_and(|file| file.is_file() && file.len() < MAX_FILE);
    if !is_image || !fits {
        return Err("Not an image whose text can be read".into());
    }
    let file = ImageReader::open(path).and_then(|file| file.with_guessed_format());
    finish(file.map_err(|e| e.to_string())?.into_decoder()).map(|(image, _)| image)
}

fn recognize(engine: &OcrEngine, image: GrayImage) -> windows::core::Result<String> {
    let image = fit(image, OcrEngine::MaxImageDimension()?);
    let writer = DataWriter::new()?;
    writer.WriteBytes(image.as_raw())?;
    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
        &writer.DetachBuffer()?,
        BitmapPixelFormat::Gray8,
        image.width() as i32,
        image.height() as i32,
    )?;
    let lines = engine.RecognizeAsync(&bitmap)?.join()?.Lines()?;
    let mut text = Vec::new();
    for index in 0..lines.Size()? {
        text.push(lines.GetAt(index)?.Text()?.to_string());
    }
    Ok(text.join("\n"))
}

/// The size Windows reads best, within the largest side it accepts.
fn fit(image: GrayImage, max: u32) -> GrayImage {
    let (width, height) = image.dimensions();
    let wanted = if width * height <= MAX_DOUBLED {
        2.0
    } else {
        1.0
    };
    let scale = f64::min(wanted, f64::from(max) / f64::from(width.max(height)));
    if scale == 1.0 {
        return image;
    }
    let scaled = |side: u32| ((f64::from(side) * scale) as u32).max(1);
    image::imageops::resize(&image, scaled(width), scaled(height), FilterType::Lanczos3)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    /// A `CF_DIB` block: the plain header, the color masks if any, the rows.
    fn dib(width: i32, height: i32, bits: u16, masks: &[u32], pixels: &[u8]) -> Vec<u8> {
        let compression = if masks.is_empty() { 0u32 } else { 3 };
        let mut block = Vec::new();
        block.extend(40u32.to_le_bytes());
        block.extend(width.to_le_bytes());
        block.extend(height.to_le_bytes());
        block.extend(1u16.to_le_bytes());
        block.extend(bits.to_le_bytes());
        block.extend(compression.to_le_bytes());
        block.extend([0u8; 20]);
        masks
            .iter()
            .for_each(|mask| block.extend(mask.to_le_bytes()));
        block.extend(pixels);
        block
    }

    const RED: Rgba<u8> = Rgba([255, 0, 0, 255]);
    const GREEN: Rgba<u8> = Rgba([0, 255, 0, 255]);
    const BLUE: Rgba<u8> = Rgba([0, 0, 255, 255]);
    const WHITE: Rgba<u8> = Rgba([255, 255, 255, 255]);
    const MASKS: &[u32] = &[0x00ff0000, 0x0000ff00, 0x000000ff];

    /// Red and green above, blue and white below.
    fn assert_colors(block: &[u8]) {
        let image = decode(block).unwrap().0.to_rgba8();
        assert_eq!(image.dimensions(), (2, 2));
        let pixels: Vec<_> = image.pixels().copied().collect();
        assert_eq!(pixels, [RED, GREEN, BLUE, WHITE]);
    }

    #[test]
    fn reads_24_bits_from_the_bottom_up() {
        // Each row is padded to a multiple of four bytes.
        let rows = [
            255, 0, 0, 255, 255, 255, 0, 0, //
            0, 0, 255, 0, 255, 0, 0, 0,
        ];
        assert_colors(&dib(2, 2, 24, &[], &rows));
    }

    #[test]
    fn reads_32_bits_and_ignores_the_unused_byte() {
        // The fourth byte is empty, as programs without transparency leave it.
        let rows = [
            255, 0, 0, 0, 255, 255, 255, 0, //
            0, 0, 255, 0, 0, 255, 0, 0,
        ];
        assert_colors(&dib(2, 2, 32, &[], &rows));
        // Print Screen's own layout: with the color masks after the header.
        assert_colors(&dib(2, 2, 32, MASKS, &rows));
    }

    #[test]
    fn a_negative_height_means_top_down() {
        let rows = [
            0, 0, 255, 0, 0, 255, 0, 0, //
            255, 0, 0, 0, 255, 255, 255, 0,
        ];
        assert_colors(&dib(2, -2, 32, &[], &rows));
    }

    #[test]
    fn an_empty_alpha_channel_means_solid() {
        let clear = image::RgbaImage::from_pixel(2, 1, Rgba([9, 8, 7, 0]));
        let (solid, repaired) = decode(&png(&clear.into()).unwrap()).unwrap();
        assert!(repaired);
        let solid = solid.to_rgba8();
        assert!(solid.pixels().all(|pixel| *pixel == Rgba([9, 8, 7, 255])));
        // With one visible pixel, transparency is real.
        let mut mixed = image::RgbaImage::from_pixel(2, 1, Rgba([9, 8, 7, 0]));
        mixed.put_pixel(0, 0, RED);
        let (read, repaired) = decode(&png(&mixed.clone().into()).unwrap()).unwrap();
        assert!(!repaired);
        assert_eq!(read.to_rgba8(), mixed);
    }

    #[test]
    fn a_png_ends_where_its_last_block_does() {
        let picture = image::RgbaImage::from_pixel(3, 2, RED);
        let file = png(&picture.into()).unwrap();
        assert_eq!(png_end(&file), Some(file.len()));
        // The clipboard rounds its memory up.
        let padded = [&file[..], &[0; 9]].concat();
        assert_eq!(png_end(&padded), Some(file.len()));
        assert_eq!(png_end(&file[..file.len() - 1]), None);
        assert_eq!(png_end(b"\x89PNG"), None);
    }

    #[test]
    fn refuses_broken_or_absurd_pictures() {
        assert!(decode(&[]).is_err());
        assert!(decode(b"\x89PNG").is_err());
        assert!(decode(&dib(2, 2, 32, &[], &[0; 8])).is_err());
        assert!(decode(&dib(0, 0, 32, &[], &[])).is_err());
        assert!(decode(&dib(-5, 2, 32, &[], &[0; 40])).is_err());
        assert!(decode(&dib(60_000, 60_000, 32, &[], &[])).is_err());
        assert!(decode(&dib(i32::MAX, i32::MIN, 32, &[], &[])).is_err());
    }

    #[test]
    fn previews_shrink_but_never_grow() {
        let size = |width, height| {
            let image = DynamicImage::new_rgb8(width, height);
            let url = thumbnail(&image).unwrap();
            let bytes = STANDARD
                .decode(url.strip_prefix("data:image/png;base64,").unwrap())
                .unwrap();
            let preview = image::load_from_memory(&bytes).unwrap();
            (preview.width(), preview.height())
        };
        assert_eq!(size(1920, 1080), (480, 270));
        assert_eq!(size(600, 1200), (150, 300));
        assert_eq!(size(120, 40), (120, 40));
    }

    #[test]
    fn the_same_picture_twice_in_a_row_is_one_capture() {
        let start = Instant::now();
        let after = |millis| start + Duration::from_millis(millis);
        let mut last = None;
        assert!(!is_repeat(&mut last, start, "a"));
        assert!(is_repeat(&mut last, after(400), "a"));
        // Another picture, then the first one again: both are new.
        assert!(!is_repeat(&mut last, after(500), "b"));
        assert!(!is_repeat(&mut last, after(600), "a"));
        // Taken again later on purpose.
        assert!(!is_repeat(&mut last, after(600) + REPEAT, "a"));
    }

    #[test]
    fn recognizes_its_own_file_names() {
        let taken = SYSTEMTIME {
            wYear: 2026,
            wMonth: 12,
            wDay: 5,
            wHour: 4,
            wMinute: 30,
            wSecond: 9,
            ..Default::default()
        };
        let name = capture_name(&taken);
        assert!(name.ends_with(" 2026-12-05 04.30.09"), "{name}");
        assert!(is_capture_name(&format!("{name}.png")));
        assert!(is_capture_name(&format!("{name} (2).png")));
        assert!(is_capture_name("Снимок экрана 2026-12-05 04.30.09.png"));
        for other in [
            "",
            ".png",
            "vacaciones.png",
            "2026-12-05 04.30.09.png",
            "Captura 2026-12-05 04.30.09.jpg",
            "Captura 2026-12-05 04.30.png",
            "Captura 2026-12-05 04.30.09 (copia).png",
            "Captura 2026-12-05 04.30.09.png.txt",
        ] {
            assert!(!is_capture_name(other), "{other}");
        }
    }

    #[test]
    fn deletes_only_old_or_extra_captures() {
        let day = Duration::from_secs(24 * 60 * 60);
        let name = |n: u32| format!("Captura 2026-12-05 04.30.{n:02}.png");
        // Newest last, to check that the order given doesn't matter.
        let mut files: Vec<_> = (0..23).rev().map(|n| (name(n), day / 24 * n)).collect();
        assert_eq!(expired(files.clone()), [name(20), name(21), name(22)]);
        files.truncate(3);
        assert!(expired(files.clone()).is_empty());
        files.push((name(50), day * 8));
        files.push(("notas.png".into(), day * 90));
        assert_eq!(expired(files), [name(50)]);
    }

    #[test]
    fn sizes_pictures_for_reading() {
        let size = |width, height, max| fit(GrayImage::new(width, height), max).dimensions();
        assert_eq!(size(300, 40, 10_000), (600, 80));
        assert_eq!(size(3840, 100, 10_000), (7680, 200));
        assert_eq!(size(2561, 1440, 10_000), (2561, 1440));
        // Never past the largest side Windows accepts.
        assert_eq!(size(2000, 100, 2600), (2600, 130));
        assert_eq!(size(5200, 1000, 2600), (2600, 500));
        assert_eq!(size(20_000, 1, 10_000), (10_000, 1));
    }

    #[test]
    fn only_opens_image_files() {
        let folder = std::env::temp_dir().join(format!("bloom-ocr-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let image = png(&DynamicImage::new_rgb8(3, 2)).unwrap();
        for (name, opens) in [("a.png", true), ("b.PNG", true), ("c.txt", false)] {
            std::fs::write(folder.join(name), &image).unwrap();
            assert_eq!(open_image(&folder.join(name)).is_ok(), opens, "{name}");
        }
        std::fs::write(folder.join("d.png"), b"not a picture").unwrap();
        assert!(open_image(&folder.join("d.png")).is_err());
        assert!(open_image(&folder.join("gone.png")).is_err());
        assert!(open_image(&folder).is_err());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    // The ones below use this computer's own Windows:
    // `cargo test --locked -- --ignored captures --nocapture`.

    /// Text drawn the way a program's window does.
    fn draw(lines: &[&str], height: i32, dark: bool) -> DynamicImage {
        use windows::Win32::Foundation::COLORREF;
        use windows::Win32::Graphics::Gdi::*;
        let (width, tall) = (760, height * 2 * lines.len() as i32);
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: 40,
                biWidth: width,
                biHeight: -tall,
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let (ink, paper) = if dark {
            (0xe8e8e8, 0x202020)
        } else {
            (0x202020, 0xffffff)
        };
        unsafe {
            let dc = CreateCompatibleDC(None);
            let mut bits = std::ptr::null_mut();
            let bitmap =
                CreateDIBSection(Some(dc), &info, DIB_RGB_COLORS, &mut bits, None, 0).unwrap();
            let font = CreateFontW(
                -height,
                0,
                0,
                0,
                400,
                0,
                0,
                0,
                DEFAULT_CHARSET,
                OUT_DEFAULT_PRECIS,
                CLIP_DEFAULT_PRECIS,
                CLEARTYPE_QUALITY,
                0,
                w!("Segoe UI"),
            );
            SelectObject(dc, bitmap.into());
            SelectObject(dc, font.into());
            SetTextColor(dc, COLORREF(ink));
            SetBkColor(dc, COLORREF(paper));
            let size = (width * tall * 4) as usize;
            std::slice::from_raw_parts_mut(bits as *mut u32, size / 4).fill(paper);
            for (index, line) in lines.iter().enumerate() {
                let text: Vec<u16> = line.encode_utf16().collect();
                let top = height / 3 + height * 2 * index as i32;
                let _ = TextOutW(dc, 12, top, &text);
            }
            let _ = GdiFlush();
            let pixels = std::slice::from_raw_parts(bits as *const u8, size).to_vec();
            let _ = DeleteDC(dc);
            let _ = DeleteObject(bitmap.into());
            let _ = DeleteObject(font.into());
            decode(&dib(width, -tall, 32, &[], &pixels)).unwrap().0
        }
    }

    #[test]
    #[ignore]
    fn reads_the_text_of_a_capture() {
        let lines = [
            "Reunión el martes a las 18:30 en la oficina",
            "Total: 1.250,75 Bs. Código WX-4821",
        ];
        unsafe {
            use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        println!("largest side: {:?}", OcrEngine::MaxImageDimension());
        let path = std::env::temp_dir().join(format!("bloom-ocr-{}.png", std::process::id()));
        for (height, dark) in [
            (12, false),
            (12, true),
            (16, false),
            (16, true),
            (28, false),
        ] {
            std::fs::write(&path, png(&draw(&lines, height, dark)).unwrap()).unwrap();
            println!("{height}px dark={dark}: {:?}", read_text(&path).unwrap());
        }
        std::fs::write(&path, png(&draw(&lines, 16, true)).unwrap()).unwrap();
        assert_eq!(read_text(&path).unwrap(), lines.join("\n"));
        // Nothing written, and a picture smaller than a letter.
        for (width, height) in [(400, 200), (9, 5)] {
            let empty = DynamicImage::ImageRgb8(image::RgbImage::from_pixel(
                width,
                height,
                image::Rgb([240, 240, 240]),
            ));
            std::fs::write(&path, png(&empty).unwrap()).unwrap();
            assert_eq!(read_text(&path), Ok(String::new()), "{width}x{height}");
        }
        std::fs::remove_file(&path).unwrap();
    }

    /// Reads what Print Screen leaves on the clipboard. Runs in a window station
    /// of its own, which has its own clipboard: the user's isn't touched.
    #[test]
    #[ignore]
    fn reads_a_print_screen() {
        use core::ffi::c_void;
        use windows::core::{BOOL, PCWSTR};
        use windows::Win32::Foundation::HANDLE;
        use windows::Win32::Graphics::Gdi::{CreateBitmap, BITMAPV5HEADER, BI_BITFIELDS, BI_RGB};
        use windows::Win32::System::DataExchange::{EmptyClipboard, SetClipboardData};
        use windows::Win32::System::Memory::{GlobalAlloc, GMEM_MOVEABLE};
        use windows::Win32::System::Ole::{CF_BITMAP, CF_DIBV5};
        windows::core::link!("user32.dll" "system" fn CreateWindowStationW(name: PCWSTR, flags: u32, access: u32, security: *const c_void) -> HANDLE);
        windows::core::link!("user32.dll" "system" fn SetProcessWindowStation(station: HANDLE) -> BOOL);
        windows::core::link!("user32.dll" "system" fn CreateDesktopW(name: PCWSTR, device: PCWSTR, mode: *const c_void, flags: u32, access: u32, security: *const c_void) -> HANDLE);
        windows::core::link!("user32.dll" "system" fn SetThreadDesktop(desktop: HANDLE) -> BOOL);

        unsafe fn copy(format: u32, bytes: &[u8]) {
            let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).unwrap();
            let start = GlobalLock(memory) as *mut u8;
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), start, bytes.len());
            let _ = GlobalUnlock(memory);
            SetClipboardData(format, Some(HANDLE(memory.0))).unwrap();
        }
        /// Copies a screenshot the way Print Screen does, plus something else.
        unsafe fn capture(extra: Option<(u32, &[u8])>) {
            let pixels: [u32; 4] = [0xff0000, 0x00ff00, 0x0000ff, 0xffffff];
            let bitmap = CreateBitmap(2, 2, 1, 32, Some(pixels.as_ptr() as *const _));
            assert!(open_clipboard(None));
            EmptyClipboard().unwrap();
            SetClipboardData(CF_BITMAP.0 as u32, Some(HANDLE(bitmap.0))).unwrap();
            if let Some((format, bytes)) = extra {
                copy(format, bytes);
            }
            CloseClipboard().unwrap();
        }

        unsafe {
            const ALL: u32 = 0x1000_0000;
            let none = std::ptr::null();
            let station = CreateWindowStationW(PCWSTR::null(), 0, ALL, none);
            SetProcessWindowStation(station).unwrap();
            let desktop = CreateDesktopW(w!("test"), PCWSTR::null(), none, 0, ALL, none);
            SetThreadDesktop(desktop).unwrap();

            capture(None);
            assert!(has_picture_without(&not_a_screenshot()));
            assert_colors(&read_picture(None).unwrap());

            // Some programs only copy the newer kind of bitmap.
            for compression in [BI_RGB, BI_BITFIELDS] {
                let header = BITMAPV5HEADER {
                    bV5Size: 124,
                    bV5Width: 2,
                    bV5Height: 2,
                    bV5Planes: 1,
                    bV5BitCount: 32,
                    bV5Compression: compression,
                    bV5RedMask: MASKS[0],
                    bV5GreenMask: MASKS[1],
                    bV5BlueMask: MASKS[2],
                    bV5AlphaMask: 0xff000000,
                    // sRGB. Windows converts nothing without a color space.
                    bV5CSType: 0x7352_4742,
                    ..Default::default()
                };
                let header = std::slice::from_raw_parts(&header as *const _ as *const u8, 124);
                let rows = [
                    255, 0, 0, 255, 255, 255, 255, 255, //
                    0, 0, 255, 255, 0, 255, 0, 255,
                ];
                assert!(open_clipboard(None));
                EmptyClipboard().unwrap();
                copy(CF_DIBV5.0 as u32, &[header, &rows].concat());
                CloseClipboard().unwrap();
                assert!(has_picture_without(&not_a_screenshot()));
                assert_colors(&read_picture(None).unwrap());
            }

            // A PNG is preferred to the bitmap.
            let green = png(&image::RgbaImage::from_pixel(3, 1, GREEN).into()).unwrap();
            capture(Some((clipboard_format(w!("PNG")), &green)));
            assert!(has_picture_without(&not_a_screenshot()));
            assert_eq!(decode(&read_picture(None).unwrap()).unwrap().0.width(), 3);

            // Not screenshots: a copied cell range, an image from a web page.
            capture(Some((CF_UNICODETEXT.0 as u32, &[b'a', 0, 0, 0])));
            assert!(!has_picture_without(&not_a_screenshot()));
            capture(Some((clipboard_format(w!("HTML Format")), b"<img>\0")));
            assert!(!has_picture_without(&not_a_screenshot()));

            // Marked private by the program that copied it.
            let private = clipboard_format(w!("CanIncludeInClipboardHistory"));
            capture(Some((private, &[0; 4])));
            assert!(has_picture_without(&not_a_screenshot()));
            assert!(read_picture(None).is_none());
        }
    }
}
