//! The pictures of the pages (icons, window thumbnails, covers, captures and
//! previews) as addresses instead of base64: `http://bloom-asset.localhost/<kind>/<id>`.
//! WebView2 asks for the bytes when it draws them, and they never go through
//! JavaScript. Icons are kept on disk between sessions; the rest, in memory.
//!
//! An address changes with its picture, so the browser can keep it for good. The
//! part after the dash is only for that: what is asked for is what comes before.

use std::collections::{HashMap, HashSet};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::UNIX_EPOCH;

use tauri::http::{header, Request, Response, StatusCode};
use tauri::AppHandle;

pub(crate) const SCHEME: &str = "bloom-asset";
/// How WebView2 writes the scheme.
const ORIGIN: &str = "http://bloom-asset.localhost";
/// The icons were kept here, all in one file that was written whole each time.
const OLD_ICON_FILES: [&str; 2] = ["icons_cache.json", "icons_cache_v2.json"];
/// More than the programs of a full PC, in both sizes.
const MAX_ICONS: usize = 800;
const PNG: &str = "image/png";

/// What each picture in memory is of.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(crate) enum Kind {
    /// A window's own icon, or a drive's: it isn't kept for the next session.
    Live,
    Window,
    Cover,
    Shelf,
    /// Quick Look: one at a time, and up to 8 MB.
    Preview,
    Capture,
}

impl Kind {
    const ALL: [Self; 6] = [
        Self::Live,
        Self::Window,
        Self::Cover,
        Self::Shelf,
        Self::Preview,
        Self::Capture,
    ];

    fn name(self) -> &'static str {
        match self {
            Self::Live => "live",
            Self::Window => "window",
            Self::Cover => "cover",
            Self::Shelf => "shelf",
            Self::Preview => "preview",
            Self::Capture => "capture",
        }
    }

    /// How many are kept, and how many bytes in all.
    fn limits(self) -> (usize, usize) {
        const MB: usize = 1024 * 1024;
        match self {
            Self::Live => (512, 16 * MB),
            Self::Window => (64, 8 * MB),
            Self::Cover => (16, 24 * MB),
            Self::Shelf => (512, 48 * MB),
            Self::Preview => (4, 24 * MB),
            Self::Capture => (64, 16 * MB),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Picture {
    mime: String,
    bytes: Arc<Vec<u8>>,
}

/// The pictures in memory. When a kind has too many, the one that has gone unused
/// the longest leaves.
#[derive(Default)]
struct Memory {
    pictures: HashMap<(Kind, String), (Picture, u64)>,
    uses: u64,
}

impl Memory {
    fn get(&mut self, kind: Kind, id: &str) -> Option<Picture> {
        let (picture, used) = self.pictures.get_mut(&(kind, id.to_string()))?;
        self.uses += 1;
        *used = self.uses;
        Some(picture.clone())
    }

    fn insert(&mut self, kind: Kind, id: String, picture: Picture) {
        self.uses += 1;
        self.pictures.insert((kind, id), (picture, self.uses));
        let (most, most_bytes) = kind.limits();
        loop {
            let own = || self.pictures.iter().filter(|((k, _), _)| *k == kind);
            let count = own().count();
            let bytes: usize = own().map(|(_, (picture, _))| picture.bytes.len()).sum();
            // The last one stays, whatever its size: it is about to be shown.
            if count <= 1 || (count <= most && bytes <= most_bytes) {
                return;
            }
            let oldest = own().min_by_key(|(_, (_, used))| *used);
            let Some(oldest) = oldest.map(|(key, _)| key.clone()) else {
                return;
            };
            self.pictures.remove(&oldest);
        }
    }
}

static MEMORY: LazyLock<Mutex<Memory>> = LazyLock::new(Mutex::default);
/// Files the pages may ask for, by id: nothing else on the disk has an address.
static FILES: LazyLock<Mutex<HashMap<String, PathBuf>>> = LazyLock::new(Mutex::default);
static ICONS: OnceLock<Mutex<Icons>> = OnceLock::new();

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn digest(value: impl Hash) -> String {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn address(kind: &str, id: &str, version: &str) -> String {
    format!("{ORIGIN}/{kind}/{id}-{version}")
}

/// Keeps a picture in memory and returns its address. `key` says what it is of: a
/// new picture of the same thing takes the place of the last one.
pub(crate) fn keep(kind: Kind, key: impl Hash, mime: &str, bytes: Vec<u8>) -> String {
    let (id, version) = (digest(key), digest(&bytes));
    let picture = Picture {
        // It comes from the player for a cover.
        mime: if mime.starts_with("image/") && mime.is_ascii() {
            mime.to_string()
        } else {
            "image/jpeg".into()
        },
        bytes: Arc::new(bytes),
    };
    let address = address(kind.name(), &id, &version);
    locked(&MEMORY).insert(kind, id, picture);
    address
}

pub(crate) fn keep_png(kind: Kind, key: impl Hash, bytes: Vec<u8>) -> String {
    keep(kind, key, PNG, bytes)
}

/// The address of a capture's preview. It is made again from the file when it's no
/// longer in memory, so a history of yesterday has its pictures.
pub(crate) fn capture(path: &str) -> String {
    let id = digest(path);
    locked(&FILES).insert(id.clone(), path.into());
    address(Kind::Capture.name(), &id, "0")
}

/// The same, when the preview was just made.
pub(crate) fn keep_capture(path: &str, preview: Vec<u8>) -> String {
    keep_png(Kind::Capture, path, preview);
    capture(path)
}

fn version_of(path: &Path) -> Option<String> {
    let modified = std::fs::metadata(path).ok()?.modified().ok()?;
    let since = modified.duration_since(UNIX_EPOCH).ok()?;
    Some(format!("{:x}", since.as_millis()))
}

/// The address of an icon the user chose, a PNG of Bloom's own folder.
pub(crate) fn custom_icon(path: &Path) -> Option<String> {
    let id = digest(path);
    let version = version_of(path)?;
    locked(&FILES).insert(id.clone(), path.to_path_buf());
    Some(address("custom", &id, &version))
}

/// The icons on disk, one PNG each, named after the program they are of.
struct Icons {
    folder: PathBuf,
    /// Version of each and when it was last used.
    known: HashMap<String, (String, u64)>,
    uses: u64,
}

impl Icons {
    fn open(folder: PathBuf) -> Self {
        let mut found: Vec<(String, String)> = std::fs::read_dir(&folder)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| {
                let path = entry.path();
                let id = path.file_stem()?.to_str()?.to_string();
                let is_icon = path.extension().is_some_and(|ext| ext == "png") && is_id(&id);
                is_icon.then_some((version_of(&path)?, id))
            })
            .collect();
        // Oldest first: hexadecimal of the same length sorts as numbers do.
        found.sort();
        let uses = found.len() as u64;
        let known = found.into_iter().zip(0..);
        let known = known.map(|((version, id), used)| (id, (version, used)));
        Self {
            known: known.collect(),
            folder,
            uses,
        }
    }

    fn path(&self, id: &str) -> PathBuf {
        self.folder.join(format!("{id}.png"))
    }

    fn get(&mut self, key: &str) -> Option<String> {
        let id = digest(key);
        let (version, used) = self.known.get_mut(&id)?;
        self.uses += 1;
        *used = self.uses;
        Some(address("icon", &id, version))
    }

    fn insert(&mut self, key: &str, png: &[u8]) -> Option<String> {
        let id = digest(key);
        let path = self.path(&id);
        // Written aside, so nobody reads half of it.
        let new = path.with_extension("new");
        std::fs::create_dir_all(&self.folder).ok()?;
        std::fs::write(&new, png).ok()?;
        std::fs::rename(&new, &path).ok()?;
        let version = version_of(&path)?;
        self.uses += 1;
        let address = address("icon", &id, &version);
        self.known.insert(id, (version, self.uses));
        while self.known.len() > MAX_ICONS {
            let unused = self.known.iter().min_by_key(|(_, (_, used))| *used);
            let Some(unused) = unused.map(|(id, _)| id.clone()) else {
                break;
            };
            self.remove(&unused);
        }
        Some(address)
    }

    fn remove(&mut self, id: &str) {
        self.known.remove(id);
        let _ = std::fs::remove_file(self.path(id));
    }

    fn clear(&mut self) {
        let ids: HashSet<String> = self.known.keys().cloned().collect();
        ids.iter().for_each(|id| self.remove(id));
    }
}

fn icons(app: &AppHandle) -> &'static Mutex<Icons> {
    ICONS.get_or_init(|| {
        if let Ok(folder) = crate::utils::config_dir(app) {
            for old in OLD_ICON_FILES {
                let _ = std::fs::remove_file(folder.join(old));
            }
        }
        let folder = crate::utils::local_data_dir(app).map(|dir| dir.join("icon_cache"));
        Mutex::new(Icons::open(folder.unwrap_or_default()))
    })
}

/// The address of a program's icon, if it is already known.
pub(crate) fn icon(app: &AppHandle, key: &str) -> Option<String> {
    locked(icons(app)).get(key)
}

/// Keeps a program's icon for the next sessions too.
pub(crate) fn keep_icon(app: &AppHandle, key: &str, png: Vec<u8>) -> String {
    let kept = locked(icons(app)).insert(key, &png);
    // Without a disk to write to, it lasts until Bloom closes.
    kept.unwrap_or_else(|| keep_png(Kind::Live, key, png))
}

pub(crate) fn forget_icon(app: &AppHandle, key: &str) {
    locked(icons(app)).remove(&digest(key));
}

pub(crate) fn clear_icons(app: &AppHandle) {
    locked(icons(app)).clear();
}

fn is_id(id: &str) -> bool {
    id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit())
}

/// `/icon/0123456789abcdef-18f` → `("icon", "0123456789abcdef")`.
fn asked_for(path: &str) -> Option<(&str, &str)> {
    let (kind, rest) = path.strip_prefix('/')?.split_once('/')?;
    let id = rest.split_once('-').map_or(rest, |(id, _)| id);
    is_id(id).then_some((kind, id))
}

fn file(id: &str) -> Option<PathBuf> {
    locked(&FILES).get(id).cloned()
}

fn find(app: &AppHandle, path: &str) -> Option<Picture> {
    let (kind, id) = asked_for(path)?;
    let png = |bytes: Vec<u8>| Picture {
        mime: PNG.into(),
        bytes: Arc::new(bytes),
    };
    match kind {
        "icon" => {
            let path = locked(icons(app)).path(id);
            let bytes = std::fs::read(path).ok()?;
            if !bytes.starts_with(b"\x89PNG") {
                // A power cut can leave one empty: the next time, it is made again.
                locked(icons(app)).remove(id);
                return None;
            }
            Some(png(bytes))
        }
        "custom" => std::fs::read(file(id)?).ok().map(png),
        _ => {
            let kind = Kind::ALL.into_iter().find(|known| known.name() == kind)?;
            let kept = locked(&MEMORY).get(kind, id);
            if kept.is_some() || kind != Kind::Capture {
                return kept;
            }
            let picture = png(crate::captures::preview_of(&file(id)?).ok()?);
            locked(&MEMORY).insert(kind, id.into(), picture.clone());
            Some(picture)
        }
    }
}

fn response(picture: Option<Picture>) -> Response<Vec<u8>> {
    // The pages read the colors of some icons, which takes this permission.
    let response = Response::builder().header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*");
    let built = match picture {
        Some(Picture { mime, bytes }) => response
            .header(header::CONTENT_TYPE, mime)
            .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
            .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
            .body(Arc::unwrap_or_clone(bytes)),
        None => response
            .status(StatusCode::NOT_FOUND)
            .header(header::CACHE_CONTROL, "no-store")
            .body(Vec::new()),
    };
    built.unwrap_or_default()
}

/// Answers what a page asks for, away from the main thread.
pub(crate) fn serve(
    app: &AppHandle,
    request: Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        responder.respond(response(find(&app, request.uri().path())));
    });
}

/// A picture as a `data:` URL, for the one thing that can't take an address: what
/// goes under the pointer when a file is dragged out of Bloom.
#[tauri::command(async)]
pub fn asset_data_url(app: AppHandle, url: String) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let picture = find(&app, url.strip_prefix(ORIGIN)?)?;
    let data = STANDARD.encode(picture.bytes.as_slice());
    Some(format!("data:{};base64,{data}", picture.mime))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picture(size: usize) -> Picture {
        Picture {
            mime: PNG.into(),
            bytes: Arc::new(vec![0; size]),
        }
    }

    #[test]
    fn an_address_names_a_picture_and_nothing_else() {
        let url = address("icon", &digest("notepad"), "18f");
        let path = url.strip_prefix(ORIGIN).unwrap();
        assert_eq!(asked_for(path), Some(("icon", digest("notepad").as_str())));
        // One saved without its version is still found.
        let bare = format!("/cover/{}", digest(1));
        assert_eq!(asked_for(&bare), Some(("cover", digest(1).as_str())));
        for wrong in [
            "",
            "/",
            "/icon",
            "/icon/",
            "/icon/..%5C..%5Csettings",
            "/icon/../0123456789abcdef",
            "/icon/0123456789abcdeg",
            "/icon/0123456789abcdef.png",
        ] {
            assert_eq!(asked_for(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn a_new_picture_of_the_same_thing_has_another_address() {
        let first = keep_png(Kind::Window, "a window", vec![1]);
        assert_eq!(first, keep_png(Kind::Window, "a window", vec![1]));
        let second = keep_png(Kind::Window, "a window", vec![2]);
        assert_ne!(first, second);
        let id = |url: &str| asked_for(&url[ORIGIN.len()..]).unwrap().1.to_string();
        assert_eq!(id(&first), id(&second));
        let kept = locked(&MEMORY).get(Kind::Window, &id(&first)).unwrap();
        assert_eq!(*kept.bytes, [2]);
        // Whatever a player says its cover is, it is a picture.
        let cover = keep(Kind::Cover, "x", "text/html", vec![3]);
        let kept = locked(&MEMORY).get(Kind::Cover, &id(&cover)).unwrap();
        assert_eq!(kept.mime, "image/jpeg");
    }

    #[test]
    fn memory_lets_go_of_what_is_unused_by_count_and_by_size() {
        let mut memory = Memory::default();
        for name in ["a", "b", "c", "d"] {
            memory.insert(Kind::Preview, name.into(), picture(10));
        }
        memory.insert(Kind::Cover, "other".into(), picture(10));
        assert!(memory.get(Kind::Preview, "a").is_some());
        memory.insert(Kind::Preview, "e".into(), picture(10));
        assert!(memory.get(Kind::Preview, "b").is_none());
        assert!(memory.get(Kind::Preview, "a").is_some());
        // Too large for the kind: it stays alone, and the other kinds don't notice.
        memory.insert(Kind::Preview, "f".into(), picture(25 * 1024 * 1024));
        assert!(memory.get(Kind::Preview, "f").is_some());
        assert!(memory.get(Kind::Preview, "a").is_none());
        assert!(memory.get(Kind::Cover, "other").is_some());
    }

    #[test]
    fn icons_stay_on_disk_between_sessions() {
        let folder = std::env::temp_dir().join(format!("bloom-icons-{}", std::process::id()));
        let mut icons = Icons::open(folder.clone());
        assert_eq!(icons.get("notepad"), None);
        let url = icons.insert("notepad", b"\x89PNG").unwrap();
        icons.insert("paint", b"\x89PNG").unwrap();
        assert_eq!(icons.get("notepad"), Some(url.clone()));
        std::fs::write(folder.join("notes.txt"), "not an icon").unwrap();

        let mut again = Icons::open(folder.clone());
        assert_eq!(again.known.len(), 2);
        assert_eq!(again.get("notepad"), Some(url));
        again.remove(&digest("notepad"));
        assert_eq!(again.get("notepad"), None);
        again.clear();
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_picture_is_kept_by_the_browser_and_a_missing_one_is_not() {
        let found = response(Some(picture(3)));
        assert_eq!(found.status(), StatusCode::OK);
        assert_eq!(found.headers()[header::CONTENT_TYPE], PNG);
        assert_eq!(
            found.headers()[header::CACHE_CONTROL],
            "public, max-age=31536000, immutable"
        );
        assert_eq!(found.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN], "*");
        assert_eq!(found.body().len(), 3);
        let missing = response(None);
        assert_eq!(missing.status(), StatusCode::NOT_FOUND);
        assert_eq!(missing.headers()[header::CACHE_CONTROL], "no-store");
    }
}
