//! Previews for shelf files: a picture where one can be made, otherwise the
//! opening text of documents and text files. Files with neither get an icon
//! for their type in the frontend.

use std::io::{Read, Seek};
use std::path::Path;

use image::ImageDecoder;
use windows::core::HSTRING;

use crate::assets::{keep, keep_png, Kind};

/// What a shelf tile shows for a file or folder.
#[derive(Clone, serde::Serialize)]
pub struct ShelfPreview {
    /// The address of a PNG preview.
    pub thumb: Option<String>,
    /// The opening text of a document or text file, when there's no picture.
    pub text: Option<String>,
    /// The item is a folder (for its placeholder icon).
    pub folder: bool,
}

/// How much opening text a tile shows; it has room for about eight lines.
const TEXT_PREVIEW_CHARS: usize = 400;
/// Largest archive entry read for a preview (an embedded thumbnail or the
/// document body).
const MAX_ENTRY_BYTES: u64 = 8 * 1024 * 1024;

/// Most text Quick Look shows.
const MAX_TEXT_BYTES: usize = 512 * 1024;
const MAX_ZIP_ENTRIES: usize = 1000;
const ZIP_EXTS: &[&str] = &["zip", "jar", "apk", "cbz", "epub"];
const MEDIA_EXTS: &[&str] = &[
    "mp4", "webm", "mkv", "mov", "avi", "m4v", "mp3", "wav", "ogg", "flac", "m4a", "aac", "opus",
    "wma",
];

const IMAGE_EXTS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "tif", "tiff",
];
/// Office Open XML and OpenDocument files: zip archives that may carry a
/// thumbnail, and whose text can be read for the word processor and slide
/// formats.
const OFFICE_EXTS: &[&str] = &[
    "docx", "docm", "dotx", "xlsx", "xlsm", "pptx", "pptm", "odt", "ods", "odp",
];
const TEXT_EXTS: &[&str] = &[
    "txt", "md", "markdown", "log", "csv", "tsv", "json", "xml", "yml", "yaml", "toml", "ini",
    "cfg", "conf", "env", "js", "jsx", "ts", "tsx", "mjs", "cjs", "py", "rs", "c", "h", "cpp",
    "hpp", "cs", "java", "kt", "go", "rb", "php", "swift", "html", "htm", "css", "scss", "sh",
    "ps1", "bat", "cmd", "sql", "lua", "srt", "vtt",
];

pub fn preview(path: &str) -> ShelfPreview {
    let p = Path::new(path);
    let folder = p.is_dir();
    if folder {
        return ShelfPreview {
            thumb: shell_thumbnail(path).map(|png| keep_png(Kind::Shelf, path, png)),
            text: None,
            folder,
        };
    }
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    let ext = ext.as_str();

    let mut text = None;
    let thumb = if IMAGE_EXTS.contains(&ext) {
        image_thumbnail(p)
    } else if ext == "pdf" {
        pdf_thumbnail(path)
    } else if OFFICE_EXTS.contains(&ext) {
        let embedded = office_thumbnail(p);
        if embedded.is_none() {
            text = office_text(p, ext);
        }
        embedded
    } else {
        None
    };
    // Anything else Windows can thumbnail (videos, fonts, files with a
    // third-party previewer), then the opening lines of text files.
    let thumb = thumb.or_else(|| {
        if text.is_none() {
            shell_thumbnail(path)
        } else {
            None
        }
    });
    if thumb.is_none() && text.is_none() && TEXT_EXTS.contains(&ext) {
        text = plain_text(p);
    }
    ShelfPreview {
        thumb: thumb.map(|png| keep_png(Kind::Shelf, path, png)),
        text,
        folder,
    }
}

/// What the Quick Look window shows for one file.
#[derive(Default, serde::Serialize)]
pub struct QuickLookPayload {
    /// "image", "pdf", "text", "zip", "media" or "unsupported".
    pub kind: &'static str,
    pub name: String,
    pub size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_pages: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zip_entries: Option<Vec<ZipEntryInfo>>,
}

#[derive(serde::Serialize)]
pub struct ZipEntryInfo {
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

#[tauri::command]
pub async fn quick_look_file(path: String, page: Option<u32>) -> Result<QuickLookPayload, String> {
    tauri::async_runtime::spawn_blocking(move || quick_look(&path, page))
        .await
        .map_err(|e| e.to_string())?
}

/// Only `X:\...`: merely opening a network path can send the user's
/// credentials to whoever serves it, and device paths aren't files.
fn is_local_path(path: &Path) -> bool {
    use std::path::{Component, Prefix};
    path.is_absolute()
        && matches!(
            path.components().next(),
            Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_))
        )
}

fn quick_look(path: &str, page: Option<u32>) -> Result<QuickLookPayload, String> {
    let p = Path::new(path);
    if !is_local_path(p) {
        return Err(crate::errors::coded(crate::errors::ACCESS_DENIED, path));
    }
    let meta = std::fs::metadata(p).map_err(|e| crate::errors::from_io(&e, path))?;
    let base = QuickLookPayload {
        kind: "unsupported",
        name: p
            .file_name()
            .map_or_else(|| path.into(), |n| n.to_string_lossy().into_owned()),
        size_bytes: if meta.is_dir() { 0 } else { meta.len() },
        ..Default::default()
    };
    if meta.is_dir() {
        return Ok(base);
    }
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    let ext = ext.as_str();
    let show = |mime, bytes| keep(Kind::Preview, (path, page), mime, bytes);
    let show_png = |png| show("image/png", png);

    Ok(if IMAGE_EXTS.contains(&ext) {
        QuickLookPayload {
            kind: "image",
            data_url: quick_image(path, ext, meta.len()).map(|(mime, bytes)| show(mime, bytes)),
            ..base
        }
    } else if ext == "pdf" {
        let asked = page.unwrap_or(1).max(1);
        let (png, total) = render_pdf(path, asked - 1, 1200)
            .map_err(|e| crate::errors::from_hresult(e.code(), &e))?;
        QuickLookPayload {
            kind: "pdf",
            data_url: Some(show_png(png)),
            page: Some(asked.min(total)),
            total_pages: Some(total),
            ..base
        }
    } else if ZIP_EXTS.contains(&ext) {
        match open_archive(p) {
            Some(archive) => QuickLookPayload {
                kind: "zip",
                zip_entries: Some(zip_entries(&archive)),
                ..base
            },
            None => base,
        }
    } else if OFFICE_EXTS.contains(&ext) {
        if let Some(text) = office_text(p, ext) {
            QuickLookPayload {
                kind: "text",
                text: Some(text),
                ..base
            }
        } else if let Some(thumb) = office_thumbnail(p) {
            QuickLookPayload {
                kind: "image",
                data_url: Some(show_png(thumb)),
                ..base
            }
        } else {
            base
        }
    } else if MEDIA_EXTS.contains(&ext) {
        QuickLookPayload {
            kind: "media",
            data_url: shell_thumbnail(path).map(show_png),
            ..base
        }
    } else if let Some(text) = (TEXT_EXTS.contains(&ext) || looks_like_text(p))
        .then(|| full_text(p))
        .flatten()
    {
        QuickLookPayload {
            kind: "text",
            text: Some(text),
            ..base
        }
    } else {
        QuickLookPayload {
            data_url: shell_thumbnail(path).map(show_png),
            ..base
        }
    })
}

/// A picture as the webview gets it: the file itself when the browser can show
/// it and it is small (GIFs move, EXIF orientation is honored), otherwise a
/// smaller copy.
fn quick_image(path: &str, ext: &str, size: u64) -> Option<(&'static str, Vec<u8>)> {
    let mime = match ext {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        _ => None,
    };
    let picture = match mime {
        Some(mime) if size <= 8 * 1024 * 1024 => {
            std::fs::read(path).ok().map(|bytes| (mime, bytes))
        }
        _ if size <= 100 * 1024 * 1024 => downscaled(Path::new(path)),
        _ => None,
    };
    picture.or_else(|| Some(("image/png", shell_thumbnail(path)?)))
}

/// At most 1920x1920, turned the way up its EXIF says: JPEG, or PNG when it
/// has transparency.
fn downscaled(p: &Path) -> Option<(&'static str, Vec<u8>)> {
    let mut decoder = limited_decoder(image::ImageReader::open(p).ok()?, 16384)?;
    let orientation = decoder.orientation().ok();
    let mut picture = image::DynamicImage::from_decoder(decoder).ok()?;
    picture.apply_orientation(orientation.unwrap_or(image::metadata::Orientation::NoTransforms));
    if picture.width().max(picture.height()) > 1920 {
        picture = picture.thumbnail(1920, 1920);
    }
    let mut out = Vec::new();
    let mime = if picture.color().has_alpha() {
        picture
            .write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png)
            .ok()?;
        "image/png"
    } else {
        let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85);
        picture.to_rgb8().write_with_encoder(encoder).ok()?;
        "image/jpeg"
    };
    Some((mime, out))
}

/// Names and sizes from the archive's central directory; nothing is unpacked.
fn zip_entries<R: Read + Seek>(archive: &zip::ZipArchive<R>) -> Vec<ZipEntryInfo> {
    (0..archive.len().min(MAX_ZIP_ENTRIES))
        .filter_map(|i| {
            let entry = archive.by_index_data(i).ok()?;
            Some(ZipEntryInfo {
                name: entry.name().ok()?.into_owned(),
                size: entry.size(),
                is_dir: entry.is_dir(),
            })
        })
        .collect()
}

/// For unknown extensions: the start has no NUL and is UTF-8, apart from a
/// character cut off at the end.
fn looks_like_text(p: &Path) -> bool {
    read_head(p, 4096).is_some_and(|head| {
        !head.contains(&0)
            && std::str::from_utf8(&head)
                .err()
                .is_none_or(|e| e.error_len().is_none())
    })
}

fn read_head(p: &Path, limit: usize) -> Option<Vec<u8>> {
    let mut head = Vec::new();
    std::fs::File::open(p)
        .ok()?
        .take(limit as u64)
        .read_to_end(&mut head)
        .ok()?;
    Some(head)
}

/// Up to MAX_TEXT_BYTES of a text file, as written.
fn full_text(p: &Path) -> Option<String> {
    let mut bytes = read_head(p, MAX_TEXT_BYTES + 1)?;
    let cut = bytes.len() > MAX_TEXT_BYTES;
    bytes.truncate(MAX_TEXT_BYTES);
    decode_text(&bytes, cut)
}

/// UTF-16 with a byte order mark, otherwise UTF-8; None when it looks binary.
/// `cut` drops a character the size limit split in two.
fn decode_text(bytes: &[u8], cut: bool) -> Option<String> {
    let utf16 = match bytes {
        [0xff, 0xfe, rest @ ..] => Some((rest, u16::from_le_bytes as fn([u8; 2]) -> u16)),
        [0xfe, 0xff, rest @ ..] => Some((rest, u16::from_be_bytes as fn([u8; 2]) -> u16)),
        _ => None,
    };
    if let Some((rest, unit)) = utf16 {
        let mut units: Vec<u16> = rest.chunks_exact(2).map(|c| unit([c[0], c[1]])).collect();
        if cut && units.last().is_some_and(|u| (0xd800..0xdc00).contains(u)) {
            units.pop();
        }
        return Some(String::from_utf16_lossy(&units));
    }
    if bytes.contains(&0) {
        return None;
    }
    let mut bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
    if let Err(e) = std::str::from_utf8(bytes) {
        if cut && e.error_len().is_none() {
            bytes = &bytes[..e.valid_up_to()];
        }
    }
    Some(String::from_utf8_lossy(bytes).into_owned())
}

/// An image decoder with dimension and allocation caps: a small, highly
/// compressed file can still expand into a huge bitmap.
fn limited_decoder<'a, R: std::io::BufRead + Seek + 'a>(
    reader: image::ImageReader<R>,
    max_side: u32,
) -> Option<impl ImageDecoder + 'a> {
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(max_side);
    limits.max_image_height = Some(max_side);
    limits.max_alloc = Some(256 * 1024 * 1024);
    let mut reader = reader.with_guessed_format().ok()?;
    reader.limits(limits.clone());
    let mut decoder = reader.into_decoder().ok()?;
    // The full bitmap counts against the allocation cap.
    limits.reserve(decoder.total_bytes()).ok()?;
    decoder.set_limits(limits).ok()?;
    Some(decoder)
}

/// Decodes an image (from a file or memory) into a small PNG preview.
fn decode_thumbnail<R: std::io::BufRead + Seek>(reader: image::ImageReader<R>) -> Option<Vec<u8>> {
    let decoder = limited_decoder(reader, 8192)?;
    let thumb = image::DynamicImage::from_decoder(decoder)
        .ok()?
        .thumbnail(256, 256);
    let mut png = Vec::new();
    thumb
        .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
        .ok()?;
    Some(png)
}

fn image_thumbnail(p: &Path) -> Option<Vec<u8>> {
    let meta = std::fs::metadata(p).ok()?;
    if !meta.is_file() || meta.len() > 32 * 1024 * 1024 {
        return None;
    }
    decode_thumbnail(image::ImageReader::open(p).ok()?)
}

/// Page one of a PDF. Fails for password-protected files, which then show the
/// PDF icon.
fn pdf_thumbnail(path: &str) -> Option<Vec<u8>> {
    let (png, _) = render_pdf(path, 0, 256).ok()?;
    Some(png)
}

/// One page as a PNG, rendered by Windows' built-in PDF engine, and the page
/// count. An index past the end gives the last page; with no pages at all,
/// GetPage fails.
fn render_pdf(path: &str, page_index: u32, width: u32) -> windows::core::Result<(Vec<u8>, u32)> {
    use windows::Data::Pdf::{PdfDocument, PdfPageRenderOptions};
    use windows::Storage::StorageFile;
    use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};

    let _com = crate::com::ComGuard::mta();
    // A closure, so the WinRT objects are released before COM is.
    let render = || -> windows::core::Result<(Vec<u8>, u32)> {
        let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path))?.join()?;
        let document = PdfDocument::LoadFromFileAsync(&file)?.join()?;
        let total = document.PageCount()?;
        let page = document.GetPage(page_index.min(total.saturating_sub(1)))?;
        let options = PdfPageRenderOptions::new()?;
        // Height follows the page's aspect ratio. The default output is PNG.
        options.SetDestinationWidth(width)?;
        let stream = InMemoryRandomAccessStream::new()?;
        page.RenderWithOptionsToStreamAsync(&stream, &options)?
            .join()?;
        let size = stream.Size()? as u32;
        let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
        reader.LoadAsync(size)?.join()?;
        let mut bytes = vec![0u8; size as usize];
        reader.ReadBytes(&mut bytes)?;
        Ok((bytes, total))
    };
    render()
}

fn read_entry<R: Read + Seek>(archive: &mut zip::ZipArchive<R>, name: &str) -> Option<Vec<u8>> {
    let options = zip::ZipReadOptions::new().enforce_header_consistency(true);
    let entry = archive.by_name_with_options(name, options).ok()?;
    if entry.size() > MAX_ENTRY_BYTES {
        return None;
    }
    let mut bytes = Vec::with_capacity(entry.size() as usize);
    entry.take(MAX_ENTRY_BYTES).read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

fn open_archive(p: &Path) -> Option<zip::ZipArchive<std::fs::File>> {
    zip::ZipArchive::new(std::fs::File::open(p).ok()?).ok()
}

/// The thumbnail Office or LibreOffice saved inside the file, if any.
fn office_thumbnail(p: &Path) -> Option<Vec<u8>> {
    let mut archive = open_archive(p)?;
    [
        "docProps/thumbnail.jpeg",
        "docProps/thumbnail.jpg",
        "docProps/thumbnail.png",
        "Thumbnails/thumbnail.png",
    ]
    .iter()
    .find_map(|name| {
        let bytes = read_entry(&mut archive, name)?;
        decode_thumbnail(image::ImageReader::new(std::io::Cursor::new(bytes)))
    })
}

/// Opening text of a Word, PowerPoint or OpenDocument text/slide file.
fn office_text(p: &Path, ext: &str) -> Option<String> {
    let entry = match ext {
        "docx" | "docm" | "dotx" => "word/document.xml",
        "pptx" | "pptm" => "ppt/slides/slide1.xml",
        "odt" | "odp" => "content.xml",
        _ => return None,
    };
    let xml = read_entry(&mut open_archive(p)?, entry)?;
    snippet(&xml_text(&String::from_utf8_lossy(&xml)))
}

/// The text content of an XML document, with a line break at the end of each
/// paragraph (Word, PowerPoint and OpenDocument paragraph tags).
fn xml_text(xml: &str) -> String {
    const PARAGRAPH_ENDS: &[&str] = &["</w:p>", "</a:p>", "</text:p>", "</text:h>"];
    let mut out = String::new();
    let mut rest = xml;
    while let Some(start) = rest.find('<') {
        out.push_str(&unescape_xml(&rest[..start]));
        let Some(end) = rest[start..].find('>') else {
            break;
        };
        let tag = &rest[start..start + end + 1];
        if PARAGRAPH_ENDS.contains(&tag) {
            out.push('\n');
        }
        rest = &rest[start + end + 1..];
        if out.len() > TEXT_PREVIEW_CHARS * 4 {
            break;
        }
    }
    out
}

fn unescape_xml(text: &str) -> String {
    text.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

/// The first few kilobytes of a text file, unless it looks binary.
fn plain_text(p: &Path) -> Option<String> {
    let mut head = Vec::with_capacity(4096);
    std::fs::File::open(p)
        .ok()?
        .take(4096)
        .read_to_end(&mut head)
        .ok()?;
    if head.contains(&0) {
        return None;
    }
    let text = String::from_utf8_lossy(&head);
    snippet(text.trim_start_matches('\u{feff}'))
}

/// Trims text to what a tile can show: blank lines and runs of spaces
/// collapsed, at most TEXT_PREVIEW_CHARS characters.
fn snippet(text: &str) -> Option<String> {
    let lines: Vec<String> = text
        .replace("\r\n", "\n")
        .lines()
        .map(|line| line.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|line| !line.is_empty())
        .collect();
    let joined = lines.join("\n");
    let trimmed: String = joined.chars().take(TEXT_PREVIEW_CHARS).collect();
    (!trimmed.is_empty()).then_some(trimmed)
}

/// Explorer's thumbnail for a file or folder. Asks for thumbnails only, so a
/// file Windows can't preview returns nothing rather than its generic icon.
fn shell_thumbnail(path: &str) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF, SIIGBF_BIGGERSIZEOK,
        SIIGBF_THUMBNAILONLY,
    };

    let _com = crate::com::ComGuard::mta();
    unsafe {
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()?;
        let hbitmap = factory
            .GetImage(
                SIZE { cx: 256, cy: 256 },
                SIIGBF(SIIGBF_THUMBNAILONLY.0 | SIIGBF_BIGGERSIZEOK.0),
            )
            .ok()?;
        if hbitmap.0.is_null() {
            return None;
        }
        let result = crate::utils::hbitmap_to_png(hbitmap);
        let _ = windows::Win32::Graphics::Gdi::DeleteObject(hbitmap.into());
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Write};

    fn office_archive() -> Vec<u8> {
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        writer.start_file("word/document.xml", options).unwrap();
        writer.write_all(b"<document>Hello</document>").unwrap();
        writer.finish().unwrap().into_inner()
    }

    #[test]
    fn reads_deflated_office_entries() {
        let mut archive = zip::ZipArchive::new(Cursor::new(office_archive())).unwrap();
        assert_eq!(
            read_entry(&mut archive, "word/document.xml").as_deref(),
            Some(b"<document>Hello</document>".as_slice())
        );
        assert!(read_entry(&mut archive, "missing.xml").is_none());
    }

    #[test]
    fn rejects_office_entries_with_inconsistent_header_names() {
        let mut bytes = office_archive();
        // The local filename starts at byte 30; leave the directory name intact.
        assert_eq!(&bytes[..4], b"PK\x03\x04");
        bytes[30] = b'x';
        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
        assert!(read_entry(&mut archive, "word/document.xml").is_none());
    }

    #[test]
    fn extracts_paragraph_text() {
        let xml = r#"<w:document><w:body><w:p><w:r><w:t>Hello &amp; welcome</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Second  line</w:t></w:r></w:p></w:body></w:document>"#;
        assert_eq!(
            snippet(&xml_text(xml)).as_deref(),
            Some("Hello & welcome\nSecond line")
        );
    }

    #[test]
    fn trims_snippets() {
        assert_eq!(
            snippet("\n\n  a   b \r\n\r\n c\n").as_deref(),
            Some("a b\nc")
        );
        assert_eq!(snippet("   \n  "), None);
        assert_eq!(
            snippet(&"x".repeat(1000)).map(|s| s.chars().count()),
            Some(TEXT_PREVIEW_CHARS)
        );
    }

    /// A file in the temp folder, removed when dropped.
    struct TempFile(std::path::PathBuf);

    impl TempFile {
        fn new(name: &str, bytes: &[u8]) -> Self {
            let name = format!("bloom-quicklook-{}-{name}", std::process::id());
            let path = std::env::temp_dir().join(name);
            std::fs::write(&path, bytes).unwrap();
            TempFile(path)
        }

        fn look(&self) -> QuickLookPayload {
            quick_look(self.0.to_str().unwrap(), None).unwrap()
        }
    }

    impl Drop for TempFile {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }

    #[test]
    fn rejects_network_device_and_relative_paths() {
        for path in [
            r"\\server\share\a.txt",
            "//server/share/a.txt",
            r"\\?\C:\a.txt",
            r"\\.\PhysicalDrive0",
            "a.txt",
            "C:a.txt",
            r"\a.txt",
        ] {
            let error = quick_look(path, None).err().unwrap();
            assert!(error.starts_with(crate::errors::ACCESS_DENIED), "{path}");
        }
    }

    #[test]
    fn long_text_is_cut_between_characters() {
        let file = TempFile::new("long.txt", format!("x{}", "ñ".repeat(300_000)).as_bytes());
        let payload = file.look();
        let text = payload.text.unwrap();
        assert_eq!(payload.kind, "text");
        assert_eq!(text.len(), MAX_TEXT_BYTES - 1);
        assert!(!text.contains('\u{fffd}'));
    }

    #[test]
    fn reads_utf16_with_a_byte_order_mark() {
        let le: Vec<u8> = "\u{feff}a  ñ\n"
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect();
        let be: Vec<u8> = "\u{feff}a  ñ\n"
            .encode_utf16()
            .flat_map(u16::to_be_bytes)
            .collect();
        for (name, bytes) in [("le.txt", le), ("be.txt", be)] {
            let payload = TempFile::new(name, &bytes).look();
            assert_eq!(payload.text.as_deref(), Some("a  ñ\n"));
        }
    }

    #[test]
    fn binary_files_are_unsupported() {
        let file = TempFile::new("data.bloombin", b"ab\0cd");
        assert_eq!(file.look().kind, "unsupported");
    }

    #[test]
    fn lists_zip_entries() {
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default();
        writer.add_directory("docs", options).unwrap();
        writer.start_file("docs/a.txt", options).unwrap();
        writer.write_all(b"hello").unwrap();
        let file = TempFile::new("list.zip", &writer.finish().unwrap().into_inner());
        let entries: Vec<_> = file
            .look()
            .zip_entries
            .unwrap()
            .into_iter()
            .map(|e| (e.name, e.size, e.is_dir))
            .collect();
        assert_eq!(
            entries,
            [
                ("docs/".to_string(), 0, true),
                ("docs/a.txt".to_string(), 5, false)
            ]
        );
    }

    fn tiny_png() -> Vec<u8> {
        let mut png = Cursor::new(Vec::new());
        image::DynamicImage::new_rgba8(1, 1)
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        png.into_inner()
    }

    #[test]
    fn small_pictures_keep_their_bytes_and_type() {
        let png = tiny_png();
        let file = TempFile::new("tiny.png", &png);
        let payload = file.look();
        assert_eq!(payload.kind, "image");
        // The address changes with the bytes.
        let page: Option<u32> = None;
        let same = keep_png(Kind::Preview, (file.0.to_str().unwrap(), page), png);
        assert_eq!(payload.data_url, Some(same));
    }

    #[test]
    fn misnamed_or_broken_pictures_do_not_panic() {
        assert_eq!(TempFile::new("png.tif", &tiny_png()).look().kind, "image");
        assert_eq!(
            TempFile::new("bad.png", &tiny_png()[..20]).look().kind,
            "image"
        );
        assert_eq!(TempFile::new("bad.tif", b"nope").look().kind, "image");
    }
}
