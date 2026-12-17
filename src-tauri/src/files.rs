//! Reading documents by path (desktop). Android content URIs are read by plugin-fs from the UI.

use std::path::{Path, PathBuf};

/// Every file error the UI can get back. `code()` is the exact text sent over IPC; the UI matches it
/// against `CODES` in src/convert/native.ts, so OS messages (in the OS's language) never reach the user.
#[derive(Debug, PartialEq)]
pub enum FileError {
    Missing,
    Unreadable,
    TooLarge,
    WriteFailed,
    NotAllowed,
}

/// Bigger files are refused: the whole file goes to the webview, which runs out of memory around here.
/// Android's webview gives up far sooner than a desktop one.
#[cfg(not(target_os = "android"))]
pub const MAX_READ_BYTES: u64 = 1 << 30;
#[cfg(target_os = "android")]
pub const MAX_READ_BYTES: u64 = 300 << 20;

impl FileError {
    pub fn code(&self) -> &'static str {
        match self {
            FileError::Missing => "file-missing",
            FileError::Unreadable => "read-failed",
            FileError::TooLarge => "too-large",
            FileError::WriteFailed => "write-failed",
            FileError::NotAllowed => "not-allowed",
        }
    }
}

impl From<FileError> for String {
    fn from(e: FileError) -> String {
        e.code().to_string()
    }
}

/// An output folder from the UI must be absolute: "C:" or "docs" would be read against the process's
/// current folder and the file would land somewhere the user never chose.
pub fn out_dir(dir: &str) -> Result<PathBuf, FileError> {
    let p = PathBuf::from(dir.trim());
    if p.as_os_str().is_empty() || !p.is_absolute() {
        return Err(FileError::WriteFailed);
    }
    Ok(p)
}

pub fn read_bytes(path: &Path) -> Result<Vec<u8>, FileError> {
    read_bytes_max(path, MAX_READ_BYTES)
}

pub fn read_bytes_max(path: &Path, max: u64) -> Result<Vec<u8>, FileError> {
    let kind = |e: std::io::Error| match e.kind() {
        std::io::ErrorKind::NotFound => FileError::Missing,
        _ => FileError::Unreadable,
    };
    use std::io::Read;
    let file = std::fs::File::open(path).map_err(kind)?;
    let meta = file.metadata().map_err(kind)?;
    // Regular files only: a device (/dev/zero, \\.\NUL), a pipe or a folder is not a document, and a
    // device can report size 0 and then never end.
    if !meta.is_file() {
        return Err(FileError::Unreadable);
    }
    if meta.len() > max {
        return Err(FileError::TooLarge);
    }
    // The size can change between the check and the read: read at most one byte past the limit.
    let mut out = Vec::with_capacity(meta.len() as usize);
    file.take(max + 1).read_to_end(&mut out).map_err(kind)?;
    if out.len() as u64 > max {
        return Err(FileError::TooLarge);
    }
    Ok(out)
}

/// Returns the file's raw bytes (not a JSON array) to the UI.
#[tauri::command]
pub async fn read_file(path: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || read_bytes(Path::new(&path)))
        .await
        .map_err(|_| FileError::Unreadable.code().to_string())?
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.code().to_string())
}

/// Writes `bytes` to a NEW file in `dir`: `name`, else `name (2)`, `name (3)` … Never overwrites,
/// even if another program creates the same name meanwhile (create_new is atomic).
/// Only the file-name part of `name` is used, so a name can't point outside `dir`.
pub fn write_new(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
    use std::io::Write;
    write_new_with(dir, name, |f| f.write_all(bytes))
}

/// `write_new`, filling the new file with `fill` (e.g. copying from another file without loading it).
pub fn write_new_with(dir: &Path, name: &str, mut fill: impl FnMut(&mut std::fs::File) -> std::io::Result<()>) -> std::io::Result<PathBuf> {
    let file_name = sanitize_file_name(name);
    let (stem, ext) = match file_name.rfind('.') {
        Some(i) if i > 0 => (&file_name[..i], &file_name[i..]),
        _ => (file_name.as_str(), ""),
    };
    for n in 1..10_000 {
        let candidate = if n == 1 { dir.join(&file_name) } else { dir.join(format!("{stem} ({n}){ext}")) };
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&candidate) {
            Ok(mut f) => {
                if let Err(e) = fill(&mut f).and_then(|_| f.sync_all()) {
                    drop(f);
                    let _ = std::fs::remove_file(&candidate); // no half-written outputs
                    return Err(e);
                }
                return Ok(candidate);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(std::io::Error::other("too many files with this name"))
}

/// Longest file name written, in UTF-8 bytes: ext4/Android allow 255 bytes and NTFS 255 UTF-16 units,
/// and " (9999)" must still fit after it.
const MAX_NAME_BYTES: usize = 240;

/// A name that is safe as one file name on Windows, macOS and Android: only its last path part, no
/// characters Windows refuses (`<>:"|?*`, control characters; ':' would even make an NTFS stream),
/// no trailing dots or spaces, no reserved device names (CON, NUL, COM1 …), and short enough.
pub fn sanitize_file_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or("");
    let mut s: String = last
        .chars()
        .map(|c| if c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') { '_' } else { c })
        .collect();
    while s.ends_with(['.', ' ']) {
        s.pop();
    }
    let s = s.trim_start().to_string();
    if s.is_empty() || s == "." || s == ".." {
        return "output".into();
    }
    // An extension counts only if it looks like one; otherwise the whole name is the stem.
    let (stem, ext) = match s.rfind('.') {
        Some(i) if i > 0 && s.len() - i <= 16 => (&s[..i], &s[i..]),
        _ => (s.as_str(), ""),
    };
    let base = stem.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    let reserved = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4 && (base.starts_with("COM") || base.starts_with("LPT")) && base.as_bytes()[3].is_ascii_digit());
    let mut stem = if reserved { format!("_{stem}") } else { stem.to_string() };
    while stem.len() + ext.len() > MAX_NAME_BYTES {
        stem.pop(); // pops whole characters, so the name stays valid UTF-8
    }
    let stem = stem.trim_end();
    if stem.is_empty() { format!("output{ext}") } else { format!("{stem}{ext}") }
}

/// Decodes %XX escapes (UTF-8). Header values must be ASCII, so the UI percent-encodes names.
pub fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    // Works on bytes: slicing the &str after a '%' could cut a multi-byte character and panic.
    let hex = |c: u8| (c as char).to_digit(16).map(|d| d as u8);
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let (Some(h), Some(l)) = (hex(b[i + 1]), hex(b[i + 2])) {
                out.push(h * 16 + l);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `path` resolved (symlinks and `..` followed) when it is an existing file somewhere below `base`;
/// `None` otherwise. Commands that delete or hand a file to another app check their path with it.
pub fn inside(base: &Path, path: &str) -> Option<PathBuf> {
    let base = base.canonicalize().ok()?;
    let p = Path::new(path).canonicalize().ok()?;
    (p.starts_with(&base) && p != base && p.is_file()).then_some(p)
}

/// Extensions that run code or point somewhere when opened (Windows, macOS, Linux). Outputs are
/// documents and pictures, so a name ending in one of these is refused: a folder like Startup must
/// never receive a program from the app, whatever the UI asks.
const RUNNABLE_EXTS: [&str; 44] = [
    "exe", "com", "scr", "pif", "cpl", "dll", "sys", "msi", "msp", "msc", "bat", "cmd", "ps1", "psm1", "psd1", "vbs", "vbe", "js", "jse",
    "wsf", "wsh", "ws", "hta", "sct", "lnk", "url", "scf", "reg", "inf", "jar", "chm", "appref-ms", "application", "gadget",
    "library-ms", "settingcontent-ms", "xll", "app", "command", "sh", "desktop", "pkg", "dmg", "apk",
];

/// Whether `name` (as `sanitize_file_name` will leave it) ends in a runnable extension.
pub fn is_runnable_name(name: &str) -> bool {
    let name = sanitize_file_name(name);
    name.rsplit_once('.').is_some_and(|(_, ext)| RUNNABLE_EXTS.contains(&ext.to_ascii_lowercase().as_str()))
}

const OUTPUT_EXTS:[&str; 8] = ["pdf", "docx", "txt", "md", "html", "png", "jpg", "jpeg"];

/// Outputs the app may hand to the OS to open: documents and images only, never programs.
pub fn is_output_ext(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| OUTPUT_EXTS.contains(&e.to_ascii_lowercase().as_str()))
}

fn header(req: &tauri::ipc::Request<'_>, name: &str) -> Option<String> {
    req.headers().get(name).and_then(|v| v.to_str().ok()).map(percent_decode)
}

/// Where an output goes when the UI gives no folder. Android: the app cache, from where
/// `android_save_to_downloads` moves it to Downloads/Waraq. Desktop: the Downloads folder, never the
/// cache, which is swept at the next start.
fn default_out_dir(app: &tauri::AppHandle) -> Result<PathBuf, FileError> {
    use tauri::Manager;
    #[cfg(target_os = "android")]
    let d = app.path().app_cache_dir().map(|c| c.join("outputs"));
    #[cfg(not(target_os = "android"))]
    let d = app.path().download_dir();
    let d = d.map_err(|_| FileError::WriteFailed)?;
    std::fs::create_dir_all(&d).map_err(|_| FileError::WriteFailed)?;
    Ok(d)
}

/// Saves an output (raw request body) as a new file. Headers: x-dir (absolute folder; empty = see
/// `default_out_dir`), x-name. Returns the final path.
#[tauri::command]
pub async fn save_output(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let name = header(&request, "x-name").ok_or(FileError::WriteFailed)?;
    if is_runnable_name(&name) {
        return Err(FileError::NotAllowed.into());
    }
    let dir = match header(&request, "x-dir").filter(|d| !d.trim().is_empty()) {
        Some(d) => out_dir(&d)?,
        None => default_out_dir(&app)?,
    };
    let written = match request.body() {
        // Written straight from the request: copying it first would double a body of hundreds of MB.
        // One blocking write on an async worker is the smaller cost.
        tauri::ipc::InvokeBody::Raw(b) => write_new(&dir, &name, b),
        // Android's message-based IPC fallback delivers the bytes as JSON (about 4× the size).
        tauri::ipc::InvokeBody::Json(v) => {
            let bytes = body_bytes(v).ok_or(FileError::WriteFailed)?;
            eprintln!("save_output: JSON body fallback, {} bytes", bytes.len());
            write_new(&dir, &name, &bytes)
        }
    };
    written.map(|p| p.to_string_lossy().into_owned()).map_err(|e| {
        eprintln!("save_output: {e}");
        FileError::WriteFailed.into()
    })
}

/// Bytes sent as JSON: an array of numbers, or an object with numeric keys (a serialized Uint8Array).
/// Every index 0..n must appear exactly once: a gap would otherwise become silent zero bytes.
fn body_bytes(v: &serde_json::Value) -> Option<Vec<u8>> {
    match v {
        serde_json::Value::Array(a) => a.iter().map(|x| x.as_u64().and_then(|n| u8::try_from(n).ok())).collect(),
        serde_json::Value::Object(o) => {
            let mut out = vec![0u8; o.len()];
            for (k, x) in o {
                let i: usize = k.parse().ok()?;
                // Keys are unique, so canonical keys below n cover every index; "01" next to "1" would not.
                if k != &i.to_string() {
                    return None;
                }
                *out.get_mut(i)? = u8::try_from(x.as_u64()?).ok()?;
            }
            Some(out)
        }
        _ => None,
    }
}

/// A fresh, empty scratch folder in the app cache (for print input/output and LibreOffice work).
#[tauri::command]
pub fn temp_dir(app: tauri::AppHandle) -> Result<String, String> {
    use std::sync::atomic::{AtomicU32, Ordering};
    use tauri::Manager;
    static N: AtomicU32 = AtomicU32::new(0);
    let base = app.path().app_cache_dir().map_err(|_| FileError::WriteFailed)?.join("work");
    std::fs::create_dir_all(&base).map_err(|_| FileError::WriteFailed)?;
    // "pid-n-random": the pid prefix is what the start-up sweep keeps; the random part means a
    // reused pid never lands on (and never deletes) another run's folder. create_dir fails if it exists.
    for _ in 0..16 {
        let dir = base.join(format!("{}-{}-{:08x}", std::process::id(), N.fetch_add(1, Ordering::Relaxed), random_u32()));
        match std::fs::create_dir(&dir) {
            Ok(()) => return Ok(dir.to_string_lossy().into_owned()),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => break,
        }
    }
    Err(FileError::WriteFailed.into())
}

/// A random number from the std hasher's per-process random keys (no extra crate needed).
fn random_u32() -> u32 {
    use std::hash::{BuildHasher, Hasher};
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    h.finish() as u32
}

/// Deletes a scratch folder made by `temp_dir` once its files have been read. Only folders inside
/// the app cache's `work` folder; anything else is refused.
#[tauri::command]
pub fn remove_temp_dir(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri::Manager;
    let base = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("work");
    let (Ok(base), Ok(dir)) = (base.canonicalize(), Path::new(&path).canonicalize()) else {
        return Ok(()); // already gone
    };
    if dir.parent() != Some(base.as_path()) {
        return Err("not a scratch folder".into());
    }
    std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())
}

/// Temporary outputs younger than this survive the start-up sweep: if moving one to Downloads failed
/// (Android), it is the only copy.
const OUTPUT_KEEP: std::time::Duration = std::time::Duration::from_secs(24 * 60 * 60);

/// Leftovers in the app cache from earlier runs: scratch folders of other processes (`work`,
/// `office`) and temporary outputs older than a day (`outputs`, Android). Called at start.
pub fn clean_cache_dir(cache: &Path, pid: u32) {
    let mine = format!("{pid}-");
    for e in std::fs::read_dir(cache.join("work")).into_iter().flatten().flatten() {
        if !e.file_name().to_string_lossy().starts_with(&mine) {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }
    for e in std::fs::read_dir(cache.join("office")).into_iter().flatten().flatten() {
        if e.file_name().to_string_lossy() != pid.to_string() {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }
    let now = std::time::SystemTime::now();
    for e in std::fs::read_dir(cache.join("outputs")).into_iter().flatten().flatten() {
        let old = e
            .metadata()
            .and_then(|m| m.modified())
            .map(|t| now.duration_since(t).unwrap_or_default() > OUTPUT_KEEP)
            .unwrap_or(true);
        if old {
            let p = e.path();
            let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
        }
    }
}

/// Opens an output file with its default app (documents/images only).
#[tauri::command]
pub fn open_output(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let p = PathBuf::from(&path);
    if !is_output_ext(&p) || !p.is_file() {
        return Err(FileError::NotAllowed.into());
    }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

/// Shows an output file selected in Explorer.
#[tauri::command]
/// Only an absolute path to something that exists: a relative one would be read against the app's
/// current folder.
pub fn reveal_output(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let p = PathBuf::from(&path);
    if !p.is_absolute() || !p.exists() {
        return Err(FileError::NotAllowed.into());
    }
    app.opener().reveal_item_in_dir(p).map_err(|e| e.to_string())
}

/// Folders this deep below the chosen one are still searched; deeper ones are not.
const FOLDER_DEPTH: usize = 3;
/// At most this many PDFs are listed from one folder (searching reads every one).
pub const FOLDER_MAX_FILES: usize = 500;

/// The PDFs in `dir` and its subfolders (hidden ones skipped), sorted, at most `max`.
pub fn pdfs_in(dir: &Path, max: usize) -> Vec<PathBuf> {
    fn walk(dir: &Path, depth: usize, max: usize, out: &mut Vec<PathBuf>) {
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        let mut entries: Vec<_> = entries.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            if out.len() >= max {
                return;
            }
            let name = e.file_name();
            if name.to_string_lossy().starts_with('.') {
                continue;
            }
            let Ok(kind) = e.file_type() else { continue };
            let path = e.path();
            if kind.is_dir() {
                if depth < FOLDER_DEPTH {
                    walk(&path, depth + 1, max, out);
                }
            } else if kind.is_file() && path.extension().is_some_and(|x| x.eq_ignore_ascii_case("pdf")) {
                out.push(path);
            }
        }
    }
    let mut out = Vec::new();
    walk(dir, 0, max, &mut out);
    out
}

/// The PDFs in a folder the user picked, to search inside them.
#[tauri::command]
pub async fn list_pdfs(dir: String) -> Result<Vec<String>, String> {
    if !Path::new(&dir).is_absolute() {
        return Err(FileError::NotAllowed.into()); // never the app's current folder
    }
    tauri::async_runtime::spawn_blocking(move || pdfs_in(Path::new(&dir), FOLDER_MAX_FILES).into_iter().map(|p| p.to_string_lossy().into_owned()).collect())
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folder_lists_pdfs_below_it_but_not_hidden_or_too_deep() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        for f in ["b.pdf", "a.PDF", "notes.txt", ".hidden/x.pdf", "sub/ملف.pdf", "1/2/3/deep.pdf", "1/2/3/4/too-deep.pdf"] {
            let p = d.join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, b"%PDF").unwrap();
        }
        let names: Vec<String> = pdfs_in(d, 100).iter().map(|p| p.strip_prefix(d).unwrap().to_string_lossy().replace('\\', "/")).collect();
        assert_eq!(names, ["1/2/3/deep.pdf", "a.PDF", "b.pdf", "sub/ملف.pdf"]);
        assert_eq!(pdfs_in(d, 2).len(), 2);
        assert!(pdfs_in(&d.join("missing"), 10).is_empty());
    }

    #[test]
    fn reads_arabic_path_with_spaces() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("ملف تجريبي.pdf");
        std::fs::write(&p, b"%PDF-1.7").unwrap();
        assert_eq!(read_bytes(&p).unwrap(), b"%PDF-1.7");
    }

    #[test]
    fn too_large_files_are_refused_before_reading() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("big.pdf");
        std::fs::write(&p, vec![0u8; 2048]).unwrap();
        assert_eq!(read_bytes_max(&p, 1024), Err(FileError::TooLarge));
        assert_eq!(FileError::TooLarge.code(), "too-large");
        assert_eq!(read_bytes_max(&p, 4096).unwrap().len(), 2048);
    }

    #[test]
    fn cache_sweep_keeps_only_this_run() {
        let dir = tempfile::tempdir().unwrap();
        let c = dir.path();
        for d in ["work/42-0-ab", "work/42-1-cd", "work/7-0-ef", "office/42", "office/7", "outputs"] {
            std::fs::create_dir_all(c.join(d)).unwrap();
        }
        std::fs::write(c.join("outputs/new.pdf"), b"x").unwrap();
        let old = std::fs::File::create(c.join("outputs/old.pdf")).unwrap();
        old.set_modified(std::time::SystemTime::now() - OUTPUT_KEEP - std::time::Duration::from_secs(60)).unwrap();
        drop(old);
        clean_cache_dir(c, 42);
        assert!(c.join("work/42-0-ab").exists() && c.join("work/42-1-cd").exists() && c.join("office/42").exists());
        assert!(!c.join("work/7-0-ef").exists() && !c.join("office/7").exists());
        // A recent output may be the only copy (moving it to Downloads failed): it stays.
        assert!(c.join("outputs/new.pdf").exists() && !c.join("outputs/old.pdf").exists());
        clean_cache_dir(&c.join("nothing-here"), 42); // no folders: nothing to do, no panic
    }

    #[test]
    fn missing_file_is_missing() {
        assert_eq!(read_bytes(Path::new("C:/no/such/file.pdf")), Err(FileError::Missing));
    }

    #[test]
    fn new_files_never_overwrite() {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path().join("مجلد تجريبي");
        std::fs::create_dir(&d).unwrap();
        let a = write_new(&d, "تقرير (converted).pdf", b"one").unwrap();
        let b = write_new(&d, "تقرير (converted).pdf", b"two").unwrap();
        let c = write_new(&d, "تقرير (converted).pdf", b"three").unwrap();
        assert_eq!(a.file_name().unwrap(), "تقرير (converted).pdf");
        assert_eq!(b.file_name().unwrap(), "تقرير (converted) (2).pdf");
        assert_eq!(c.file_name().unwrap(), "تقرير (converted) (3).pdf");
        assert_eq!(std::fs::read(&a).unwrap(), b"one");
    }

    #[test]
    fn names_cannot_escape_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let p = write_new(dir.path(), "../evil.pdf", b"x").unwrap();
        assert_eq!(p.parent().unwrap(), dir.path());
        assert_eq!(p.file_name().unwrap(), "evil.pdf");
    }

    #[test]
    fn output_folders_must_be_absolute() {
        assert_eq!(out_dir(""), Err(FileError::WriteFailed));
        assert_eq!(out_dir("  "), Err(FileError::WriteFailed));
        assert_eq!(out_dir("docs"), Err(FileError::WriteFailed));
        #[cfg(windows)]
        {
            assert_eq!(out_dir("C:"), Err(FileError::WriteFailed)); // drive-relative
            assert_eq!(out_dir("C:\\").unwrap(), PathBuf::from("C:\\"));
            assert!(out_dir("D:\\مجلد").is_ok());
        }
        #[cfg(not(windows))]
        assert_eq!(out_dir("/").unwrap(), PathBuf::from("/"));
    }

    #[test]
    fn file_names_are_made_safe() {
        assert_eq!(sanitize_file_name("a:b?.pdf"), "a_b_.pdf");
        assert_eq!(sanitize_file_name("<x>|\"y\"*.docx"), "_x___y__.docx");
        assert_eq!(sanitize_file_name("report. . "), "report");
        assert_eq!(sanitize_file_name("CON.pdf"), "_CON.pdf");
        assert_eq!(sanitize_file_name("com1.tar.gz"), "_com1.tar.gz");
        assert_eq!(sanitize_file_name("console.pdf"), "console.pdf");
        assert_eq!(sanitize_file_name("dir\\..\\x.pdf"), "x.pdf");
        assert_eq!(sanitize_file_name("a\tb.pdf"), "a_b.pdf");
        assert_eq!(sanitize_file_name(".."), "output");
        assert_eq!(sanitize_file_name(""), "output");
        assert_eq!(sanitize_file_name(".pdf"), ".pdf");
    }

    #[test]
    fn long_arabic_names_are_cut_to_fit() {
        let long = format!("{}.pdf", "تقرير".repeat(60)); // 600 bytes of Arabic
        let s = sanitize_file_name(&long);
        assert!(s.len() <= MAX_NAME_BYTES && s.ends_with(".pdf"));
        let dir = tempfile::tempdir().unwrap();
        let a = write_new(dir.path(), &long, b"1").unwrap();
        let b = write_new(dir.path(), &long, b"2").unwrap();
        assert!(b.file_name().unwrap().to_str().unwrap().ends_with(" (2).pdf"));
        assert_ne!(a, b);
    }

    #[test]
    fn json_bodies_must_cover_every_index() {
        let ok = serde_json::json!({"0": 1, "1": 2, "2": 3});
        assert_eq!(body_bytes(&ok), Some(vec![1, 2, 3]));
        assert_eq!(body_bytes(&serde_json::json!([4, 5])), Some(vec![4, 5]));
        // "01" and "1" are the same index: index 2 would silently stay 0.
        assert_eq!(body_bytes(&serde_json::json!({"0": 1, "1": 2, "01": 3})), None);
        assert_eq!(body_bytes(&serde_json::json!({"0": 1, "5": 2})), None);
        assert_eq!(body_bytes(&serde_json::json!([300])), None);
    }

    #[test]
    fn percent_decoding_handles_arabic() {
        assert_eq!(percent_decode("%D9%85%D9%84%D9%81%20a.pdf"), "ملف a.pdf");
        assert_eq!(percent_decode("plain"), "plain");
    }

    #[test]
    fn percent_decoding_never_cuts_a_character() {
        // A '%' followed by a multi-byte character used to slice inside it and panic.
        assert_eq!(percent_decode("%مم.pdf"), "%مم.pdf");
        assert_eq!(percent_decode("a%4"), "a%4");
        assert_eq!(percent_decode("%41%zz"), "A%zz");
    }

    #[test]
    fn inside_accepts_only_files_below_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path().join("outputs");
        std::fs::create_dir(&base).unwrap();
        let ok = base.join("a.pdf");
        std::fs::write(&ok, b"x").unwrap();
        std::fs::write(dir.path().join("secret.txt"), b"x").unwrap();
        assert_eq!(inside(&base, ok.to_str().unwrap()), Some(ok.canonicalize().unwrap()));
        assert_eq!(inside(&base, base.join("../secret.txt").to_str().unwrap()), None);
        assert_eq!(inside(&base, dir.path().join("secret.txt").to_str().unwrap()), None);
        assert_eq!(inside(&base, base.to_str().unwrap()), None); // the folder itself is not a file in it
        assert_eq!(inside(&base, base.join("missing.pdf").to_str().unwrap()), None);
    }

    #[test]
    fn programs_are_never_written() {
        for bad in ["x.exe", "a.BAT", "run.ps1", "s.lnk", "x.pdf.js", "x.hta", "a.url", "CON.cmd", "x.exe. . ", "dir/../x.Exe"] {
            assert!(is_runnable_name(bad), "{bad}");
        }
        for ok in ["تقرير.pdf", "a.docx", "b.html", "c.png", "notes.txt", "noext", "x.exe.pdf", "book.epub"] {
            assert!(!is_runnable_name(ok), "{ok}");
        }
    }

    #[test]
    fn only_document_outputs_can_be_opened() {
        assert!(is_output_ext(Path::new("C:/x/a (converted).PDF")));
        assert!(is_output_ext(Path::new("a.docx")));
        assert!(!is_output_ext(Path::new("a.exe")));
        assert!(!is_output_ext(Path::new("a.pdf.bat")));
        assert!(!is_output_ext(Path::new("noext")));
    }

    #[cfg(unix)]
    #[test]
    fn devices_are_not_documents() {
        assert_eq!(read_bytes(Path::new("/dev/zero")), Err(FileError::Unreadable));
    }

    #[cfg(windows)]
    #[test]
    fn devices_are_not_documents() {
        assert_eq!(read_bytes(Path::new(r"\\.\NUL")), Err(FileError::Unreadable));
    }

    #[test]
    fn directory_is_unreadable() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(read_bytes(dir.path()), Err(FileError::Unreadable));
    }
}
