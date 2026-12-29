//! What the shelf can do with its files without internet: compress them,
//! convert an image and read their fingerprint or their contents.
//!
//! The original is never written to. What comes out is a new file beside it, or
//! in the temporary folder when that one can't be written, and it is ready for
//! the shelf to open and drag.

use base64::{engine::general_purpose::STANDARD, Engine};
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::codecs::webp::WebPEncoder;
use image::imageops::FilterType;
use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageReader};
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Write};
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use windows::Win32::Foundation::FILETIME;
use windows::Win32::Security::Cryptography::{
    BCryptCreateHash, BCryptDestroyHash, BCryptFinishHash, BCryptHashData, BCRYPT_HASH_HANDLE,
    BCRYPT_SHA256_ALG_HANDLE,
};
use windows::Win32::Storage::FileSystem::FileTimeToLocalFileTime;
use windows::Win32::System::WindowsProgramming::FileTimeToDosDateTime;
use zip::write::{SimpleFileOptions, ZipWriter};

use crate::errors::{coded, from_io, ACCESS_DENIED, NOT_FOUND};

const MAX_BASE64: u64 = 2 * 1024 * 1024;
const MAX_PIXELS: u64 = 100_000_000;
const JPEG_QUALITY: u8 = 90;
/// From here on a file needs the larger ZIP format.
const LARGE_FILE: u64 = u32::MAX as u64;

/// Runs `f` with files of the shelf only: a page can't name others.
async fn with_shelf_files<T: Send + 'static>(
    paths: Vec<String>,
    f: impl FnOnce(Vec<PathBuf>) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    if paths.is_empty() || !paths.iter().all(|path| crate::shelf::holds(path)) {
        return Err(coded(ACCESS_DENIED, "not on the shelf"));
    }
    tauri::async_runtime::spawn_blocking(move || f(paths.into_iter().map(PathBuf::from).collect()))
        .await
        .map_err(|e| e.to_string())?
}

/// The new file, which the shelf may open from now on.
fn on_shelf(path: PathBuf) -> String {
    let path = path.to_string_lossy().into_owned();
    crate::shelf::note(std::slice::from_ref(&path));
    path
}

/// Creates `name.extension` in `folder`, or `name (2).extension` and so on: a
/// file that is already there is never opened.
fn create_in(folder: &Path, name: &str, extension: &str) -> std::io::Result<(PathBuf, File)> {
    let mut number = 1;
    loop {
        let path = folder.join(match number {
            1 => format!("{name}.{extension}"),
            _ => format!("{name} ({number}).{extension}"),
        });
        match File::create_new(&path) {
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && number < 1000 => number += 1,
            created => return created.map(|file| (path, file)),
        }
    }
}

/// Creates a file beside `original` and fills it with `write`. Half a file is
/// not left behind.
fn write_beside(
    original: &Path,
    name: &str,
    extension: &str,
    write: impl FnOnce(&Path, File) -> Result<(), String>,
) -> Result<PathBuf, String> {
    let beside = original.parent().unwrap_or(original);
    let (path, file) = create_in(beside, name, extension)
        .or_else(|_| create_in(&std::env::temp_dir(), name, extension))
        .map_err(|e| from_io(&e, "new file"))?;
    if let Err(error) = write(&path, file) {
        let _ = std::fs::remove_file(&path);
        return Err(error);
    }
    Ok(path)
}

fn dos_time(written: u64) -> Option<zip::DateTime> {
    let written = FILETIME {
        dwLowDateTime: written as u32,
        dwHighDateTime: (written >> 32) as u32,
    };
    let mut local = FILETIME::default();
    let (mut date, mut time) = (0, 0);
    unsafe {
        FileTimeToLocalFileTime(&written, &mut local).ok()?;
        FileTimeToDosDateTime(&local, &mut date, &mut time).ok()?;
    }
    zip::DateTime::try_from_msdos(date, time).ok()
}

/// Adds a file, or a folder with all it has, as `name`. `output` is the ZIP
/// itself, which may be inside that folder.
fn add(
    zip: &mut ZipWriter<BufWriter<File>>,
    path: &Path,
    name: &str,
    output: &Path,
) -> Result<(), String> {
    let failed = |e: std::io::Error| from_io(&e, name);
    let meta = std::fs::metadata(path).map_err(failed)?;
    let options = SimpleFileOptions::default()
        .large_file(meta.len() >= LARGE_FILE)
        .last_modified_time(dos_time(meta.last_write_time()).unwrap_or_default());
    if !meta.is_dir() {
        let mut file = File::open(path).map_err(failed)?;
        zip.start_file(name, options).map_err(|e| e.to_string())?;
        std::io::copy(&mut file, zip).map_err(failed)?;
        return Ok(());
    }
    zip.add_directory(name, options)
        .map_err(|e| e.to_string())?;
    for item in std::fs::read_dir(path).map_err(failed)? {
        let item = item.map_err(failed)?;
        // A link to another folder may lead back here.
        let is_link = item.file_type().map_err(failed)?.is_symlink();
        if is_link || item.path() == output {
            continue;
        }
        let name = format!("{name}/{}", item.file_name().to_string_lossy());
        add(zip, &item.path(), &name, output)?;
    }
    Ok(())
}

/// The name of each path inside the ZIP. Two files from different folders may be
/// called the same.
fn names_in_zip(paths: &[PathBuf]) -> Result<Vec<String>, String> {
    let mut names: Vec<String> = Vec::new();
    for path in paths {
        let part =
            |part: Option<&std::ffi::OsStr>| part.map(|part| part.to_string_lossy().into_owned());
        let whole = part(path.file_name()).ok_or("A whole drive can't be compressed")?;
        let is_taken = |name: &String| names.iter().any(|n| n.eq_ignore_ascii_case(name));
        let numbered = |number| {
            let stem = part(path.file_stem()).unwrap_or_default();
            match part(path.extension()) {
                Some(extension) => format!("{stem} ({number}).{extension}"),
                None => format!("{stem} ({number})"),
            }
        };
        let name = std::iter::once(whole)
            .chain((2..).map(numbered))
            .find(|name| !is_taken(name));
        names.extend(name);
    }
    Ok(names)
}

fn zip_files(mut paths: Vec<PathBuf>) -> Result<PathBuf, String> {
    let mut seen = std::collections::HashSet::new();
    paths.retain(|path| seen.insert(path.clone()));
    let names = names_in_zip(&paths)?;
    let first = &paths[0];
    let whole = first.is_dir().then(|| first.file_name()).flatten();
    // As Windows does: called like the only file, or like the first one.
    let name = whole.or(first.file_stem()).unwrap_or_default();
    write_beside(first, &name.to_string_lossy(), "zip", |output, file| {
        let mut zip = ZipWriter::new(BufWriter::new(file));
        for (path, name) in paths.iter().zip(&names) {
            add(&mut zip, path, name, output)?;
        }
        let mut file = zip.finish().map_err(|e| e.to_string())?;
        file.flush().map_err(|e| from_io(&e, "zip"))
    })
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Format {
    Png,
    Jpeg,
    Webp,
}

impl Format {
    fn named(name: &str) -> Option<Self> {
        match name.to_ascii_lowercase().as_str() {
            "png" => Some(Self::Png),
            "jpg" | "jpeg" => Some(Self::Jpeg),
            "webp" => Some(Self::Webp),
            _ => None,
        }
    }

    fn extension(self) -> &'static str {
        match self {
            Self::Png => "png",
            Self::Jpeg => "jpg",
            Self::Webp => "webp",
        }
    }
}

/// JPEG has no transparency: what is see-through turns white, not black.
fn on_white(image: &DynamicImage) -> DynamicImage {
    if !image.color().has_alpha() {
        return image.to_rgb8().into();
    }
    let mut flat = image::RgbImage::new(image.width(), image.height());
    for (pixel, from) in flat.pixels_mut().zip(image.to_rgba8().pixels()) {
        let [r, g, b, alpha] = from.0.map(u32::from);
        let over = |color: u32| ((color * alpha + 255 * (255 - alpha) + 127) / 255) as u8;
        *pixel = image::Rgb([over(r), over(g), over(b)]);
    }
    flat.into()
}

fn encode(
    image: &DynamicImage,
    mut encoder: impl ImageEncoder,
    icc: Option<Vec<u8>>,
    exif: Option<Vec<u8>>,
) -> Result<(), String> {
    // A format without room for them just goes without.
    if let Some(icc) = icc {
        let _ = encoder.set_icc_profile(icc);
    }
    if let Some(exif) = exif {
        let _ = encoder.set_exif_metadata(exif);
    }
    image.write_with_encoder(encoder).map_err(|e| e.to_string())
}

fn convert(
    path: &Path,
    format: Format,
    max_dim: Option<u32>,
    strip_exif: bool,
) -> Result<PathBuf, String> {
    let reader = ImageReader::open(path)
        .and_then(ImageReader::with_guessed_format)
        .map_err(|e| from_io(&e, "image"))?;
    let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    let (width, height) = decoder.dimensions();
    if !(1..=MAX_PIXELS).contains(&(u64::from(width) * u64::from(height))) {
        return Err(format!("The picture is {width}x{height}"));
    }
    // The colors would change without their profile, and it says nothing about
    // who took the picture or where.
    let icc = decoder.icc_profile().ok().flatten();
    let mut exif = decoder.exif_metadata().ok().flatten();
    // A camera writes which way is up instead of turning the picture. It is
    // turned here, and the note taken out so that nobody turns it again.
    let orientation = exif
        .as_mut()
        .and_then(|exif| Orientation::remove_from_exif_chunk(exif));
    if strip_exif {
        exif = None;
    }
    let mut image = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    image.apply_orientation(orientation.unwrap_or(Orientation::NoTransforms));
    if let Some(side) = max_dim.filter(|side| *side > 0) {
        if image.width().max(image.height()) > side {
            image = image.resize(side, side, FilterType::Lanczos3);
        }
    }
    let name = path.file_stem().unwrap_or_default().to_string_lossy();
    write_beside(path, &name, format.extension(), |_, file| {
        let mut file = BufWriter::new(file);
        match format {
            Format::Png => encode(&image, PngEncoder::new(&mut file), icc, exif),
            Format::Jpeg => {
                let encoder = JpegEncoder::new_with_quality(&mut file, JPEG_QUALITY);
                encode(&on_white(&image), encoder, icc, exif)
            }
            Format::Webp => {
                // shortcut: only lossless WebP, large for photos; needs libwebp to do better
                let image = if image.color().has_alpha() {
                    image.to_rgba8().into()
                } else {
                    image.to_rgb8().into()
                };
                encode(&image, WebPEncoder::new_lossless(&mut file), icc, exif)
            }
        }?;
        file.flush().map_err(|e| from_io(&e, "image"))
    })
}

struct Sha256(BCRYPT_HASH_HANDLE);

impl Sha256 {
    fn new() -> Result<Self, String> {
        let mut hash = BCRYPT_HASH_HANDLE::default();
        unsafe { BCryptCreateHash(BCRYPT_SHA256_ALG_HANDLE, &mut hash, None, None, 0) }
            .ok()
            .map_err(|e| e.to_string())?;
        Ok(Self(hash))
    }

    fn add(&mut self, bytes: &[u8]) -> Result<(), String> {
        unsafe { BCryptHashData(self.0, bytes, 0) }
            .ok()
            .map_err(|e| e.to_string())
    }

    fn finish(self) -> Result<String, String> {
        let mut digest = [0u8; 32];
        unsafe { BCryptFinishHash(self.0, &mut digest, 0) }
            .ok()
            .map_err(|e| e.to_string())?;
        Ok(digest.iter().map(|byte| format!("{byte:02x}")).collect())
    }
}

impl Drop for Sha256 {
    fn drop(&mut self) {
        let _ = unsafe { BCryptDestroyHash(self.0) };
    }
}

fn open_file(path: &Path) -> Result<File, String> {
    if path.is_dir() {
        return Err(coded(NOT_FOUND, "a folder, not a file"));
    }
    File::open(path).map_err(|e| from_io(&e, "file"))
}

fn hash_file(path: &Path) -> Result<String, String> {
    let mut file = open_file(path)?;
    let mut hash = Sha256::new()?;
    let mut buffer = vec![0u8; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(|e| from_io(&e, "file"))?;
        if read == 0 {
            return hash.finish();
        }
        hash.add(&buffer[..read])?;
    }
}

fn base64_file(path: &Path) -> Result<String, String> {
    let mut bytes = Vec::new();
    // One more than allowed tells a larger file without reading it whole.
    BufReader::new(open_file(path)?)
        .take(MAX_BASE64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| from_io(&e, "file"))?;
    if bytes.len() as u64 > MAX_BASE64 {
        return Err("The file is larger than 2 MB".into());
    }
    Ok(STANDARD.encode(bytes))
}

/// Compresses files and folders. Returns the path of the ZIP.
#[tauri::command]
pub async fn shelf_zip_files(paths: Vec<String>) -> Result<String, String> {
    with_shelf_files(paths, |paths| zip_files(paths).map(on_shelf)).await
}

/// A copy of an image as `png`, `jpg` or `webp`, no larger than `max_dim` on its
/// longest side and, with `strip_exif`, without what the camera wrote in it (the
/// place, among others). Returns its path.
#[tauri::command]
pub async fn shelf_convert_image(
    path: String,
    format: String,
    max_dim: Option<u32>,
    strip_exif: bool,
) -> Result<String, String> {
    let format = Format::named(&format).ok_or("The format is png, jpg or webp")?;
    with_shelf_files(vec![path], move |paths| {
        convert(&paths[0], format, max_dim, strip_exif).map(on_shelf)
    })
    .await
}

/// SHA-256, in hexadecimal.
#[tauri::command]
pub async fn shelf_file_hash(path: String) -> Result<String, String> {
    with_shelf_files(vec![path], |paths| hash_file(&paths[0])).await
}

/// The contents of a file of up to 2 MB, without a `data:` prefix.
#[tauri::command]
pub async fn shelf_file_base64(path: String) -> Result<String, String> {
    with_shelf_files(vec![path], |paths| base64_file(&paths[0])).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage, Rgba, RgbaImage};

    /// A folder for one test, gone when it ends.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let folder = format!("bloom-shelf-{name}-{}", std::process::id());
            let path = std::env::temp_dir().join(folder);
            let _ = std::fs::remove_dir_all(&path);
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn file(&self, name: &str, bytes: &[u8]) -> PathBuf {
            let path = self.0.join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, bytes).unwrap();
            path
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// EXIF with a single note: turn the picture 90 degrees to the right.
    const TURNED: [u8; 26] = [
        b'M', b'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0,
    ];

    fn read(path: &Path) -> (DynamicImage, Option<Vec<u8>>) {
        let reader = ImageReader::open(path).unwrap();
        let mut decoder = reader
            .with_guessed_format()
            .unwrap()
            .into_decoder()
            .unwrap();
        let exif = decoder.exif_metadata().unwrap();
        (DynamicImage::from_decoder(decoder).unwrap(), exif)
    }

    #[test]
    fn a_zip_has_everything_and_replaces_nothing() {
        let folder = Folder::new("zip");
        let one = folder.file("a/notes.txt", b"one");
        let two = folder.file("b/notes.txt", b"two");
        folder.file("docs/inner/deep.txt", b"deep");
        let taken = folder.file("a/notes.zip", b"mine");
        let docs = folder.0.join("docs");
        let zip = zip_files(vec![one.clone(), two, docs.clone(), one]).unwrap();
        assert_eq!(zip, folder.0.join("a/notes (2).zip"));
        assert_eq!(std::fs::read(taken).unwrap(), b"mine");
        let mut archive = zip::ZipArchive::new(File::open(zip).unwrap()).unwrap();
        let mut text = |name: &str| {
            let mut text = String::new();
            let mut file = archive.by_name(name).unwrap();
            file.read_to_string(&mut text).unwrap();
            assert!(file.last_modified().unwrap().year() >= 2026);
            text
        };
        assert_eq!(text("notes.txt"), "one");
        assert_eq!(text("notes (2).txt"), "two");
        assert_eq!(text("docs/inner/deep.txt"), "deep");
        // One that is made inside a folder it takes in doesn't take itself.
        let inside = zip_files(vec![docs.join("inner"), docs]).unwrap();
        let archive = zip::ZipArchive::new(File::open(inside).unwrap()).unwrap();
        assert!(archive
            .file_names()
            .all(|name| !name.unwrap().ends_with(".zip")));
    }

    #[test]
    fn a_failed_action_leaves_no_file() {
        let folder = Folder::new("failed");
        let text = folder.file("text.png", b"not a picture");
        assert!(convert(&text, Format::Jpeg, None, true).is_err());
        assert!(zip_files(vec![text, folder.0.join("gone.txt")]).is_err());
        assert_eq!(std::fs::read_dir(&folder.0).unwrap().count(), 1);
    }

    #[test]
    fn converting_makes_a_new_smaller_copy() {
        let folder = Folder::new("convert");
        let path = folder.0.join("photo.png");
        let mut picture = RgbaImage::from_pixel(40, 20, Rgba([0, 0, 0, 0]));
        picture.put_pixel(39, 19, Rgba([255, 0, 0, 255]));
        picture.save(&path).unwrap();
        let before = std::fs::read(&path).unwrap();

        let same = convert(&path, Format::Png, None, true).unwrap();
        assert_eq!(same, folder.0.join("photo (2).png"));
        let small = convert(&path, Format::Webp, Some(10), true).unwrap();
        assert_eq!(small, folder.0.join("photo.webp"));
        let (small, _) = read(&small);
        assert_eq!((small.width(), small.height()), (10, 5));
        let jpeg = convert(&path, Format::Jpeg, Some(4000), true).unwrap();
        let (jpeg, _) = read(&jpeg);
        assert_eq!((jpeg.width(), jpeg.height()), (40, 20));
        // See-through is white, and not black.
        assert!(jpeg.to_rgb8().get_pixel(0, 0).0.iter().all(|c| *c > 250));
        assert_eq!(std::fs::read(&path).unwrap(), before);
    }

    #[test]
    fn a_turned_photo_stays_upright_with_or_without_its_data() {
        let folder = Folder::new("exif");
        let path = folder.0.join("photo.jpg");
        let picture = DynamicImage::from(RgbImage::from_pixel(30, 10, Rgb([9, 9, 9])));
        let encoder = JpegEncoder::new(File::create(&path).unwrap());
        encode(&picture, encoder, None, Some(TURNED.to_vec())).unwrap();
        for format in [Format::Jpeg, Format::Png, Format::Webp] {
            for strip in [true, false] {
                let copy = convert(&path, format, None, strip).unwrap();
                let (image, exif) = read(&copy);
                assert_eq!((image.width(), image.height()), (10, 30), "{format:?}");
                assert_eq!(exif.is_none(), strip, "{format:?}");
                let turn = exif.and_then(|exif| Orientation::from_exif_chunk(&exif));
                assert!(matches!(turn, None | Some(Orientation::NoTransforms)));
            }
        }
    }

    #[test]
    fn hashes_and_encodes_the_contents() {
        let folder = Folder::new("hash");
        let path = folder.file("abc.txt", b"abc");
        assert_eq!(
            hash_file(&path).unwrap(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(base64_file(&path).unwrap(), "YWJj");
        let limit = MAX_BASE64 as usize;
        assert!(base64_file(&folder.file("fits.bin", &vec![0; limit])).is_ok());
        assert!(base64_file(&folder.file("large.bin", &vec![0; limit + 1])).is_err());
        assert!(hash_file(&folder.0).is_err());
    }

    #[test]
    fn only_what_is_on_the_shelf_can_be_read() {
        let folder = Folder::new("guard");
        let path = folder
            .file("secret.txt", b"secret")
            .to_string_lossy()
            .into_owned();
        let read = || tauri::async_runtime::block_on(shelf_file_base64(path.clone()));
        assert!(read().unwrap_err().starts_with(ACCESS_DENIED));
        crate::shelf::note(std::slice::from_ref(&path));
        assert_eq!(read().unwrap(), "c2VjcmV0");
    }
}
