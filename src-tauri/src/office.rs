//! LibreOffice: find it, install it per-user on Windows (pinned official MSI, SHA-256 checked,
//! administrative extract, no admin rights), and run one headless conversion at a time.
//! macOS uses an installed LibreOffice.app (no download: the app is unsigned and can't install one).

use serde::Serialize;
#[cfg(windows)]
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};

pub const LO_VERSION: &str = "26.2.7";
#[cfg(windows)]
pub const LO_URL: &str = "https://download.documentfoundation.org/libreoffice/stable/26.2.7/win/x86_64/LibreOffice_26.2.7_Win_x86-64.msi";
#[cfg(windows)]
pub const LO_SHA256: &str = "480fecf759fc6393bd614fbf43753eb95a8198fc1a065d41b727e3b664cd1e59";
pub const LO_SIZE: u64 = 373_121_024;
const TIMEOUT: Duration = Duration::from_secs(180);
#[cfg(windows)]
const NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const CREATE_SUSPENDED: u32 = 0x0000_0004;
/// How much of LibreOffice's error output is kept for a failed conversion's report.
const STDERR_TAIL: usize = 2048;

static BUSY: Mutex<()> = Mutex::new(()); // one LibreOffice at a time
#[cfg(windows)]
static INSTALLING: AtomicBool = AtomicBool::new(false); // one download at a time
/// `office_status` scans folders: its answer is kept until an install changes it.
static STATUS: Mutex<Option<OfficeStatus>> = Mutex::new(None);

/// Cancelling bumps a counter; an operation is cancelled when the counter moved since it started.
/// So a cancel reaches the operations already asked for (running, or waiting for `BUSY`) and never
/// a later one, and stopping a conversion doesn't stop a LibreOffice download (separate counters).
pub struct CancelEpoch(AtomicU64);
impl CancelEpoch {
    pub const fn new() -> Self {
        CancelEpoch(AtomicU64::new(0))
    }
    pub fn token(&self) -> u64 {
        self.0.load(Ordering::SeqCst)
    }
    pub fn cancel(&self) {
        self.0.fetch_add(1, Ordering::SeqCst);
    }
    pub fn cancelled(&self, token: u64) -> bool {
        self.0.load(Ordering::SeqCst) != token
    }
}
#[cfg(windows)]
static CANCEL_INSTALL: CancelEpoch = CancelEpoch::new();
static CANCEL_CONVERT: CancelEpoch = CancelEpoch::new();

/// Releases the install guard however `install` ends.
#[cfg(windows)]
struct Installing;
#[cfg(windows)]
impl Drop for Installing {
    fn drop(&mut self) {
        INSTALLING.store(false, Ordering::SeqCst);
    }
}

/// Deletes a file or folder when dropped, unless `keep()` was called: partial downloads and
/// half-extracted copies never stay behind, whichever way a step fails.
struct Cleanup(Option<PathBuf>);
impl Cleanup {
    fn keep(mut self) {
        self.0 = None;
    }
}
impl Drop for Cleanup {
    fn drop(&mut self) {
        if let Some(p) = self.0.take() {
            let _ = if p.is_dir() { std::fs::remove_dir_all(&p) } else { std::fs::remove_file(&p) };
        }
    }
}

/// LibreOffice export filter for a target format, from an input with extension `ext`: spreadsheets
/// and presentations go only to PDF, through their own export filters.
pub fn filter_for(target: &str, ext: &str) -> Option<&'static str> {
    let ext = ext.to_ascii_lowercase();
    let sheet = matches!(ext.as_str(), "xlsx" | "xls" | "ods");
    let slides = matches!(ext.as_str(), "pptx" | "ppt" | "odp");
    match target {
        "pdf" if sheet => Some("pdf:calc_pdf_Export"),
        "pdf" if slides => Some("pdf:impress_pdf_Export"),
        _ if sheet || slides => None,
        "pdf" => Some("pdf:writer_pdf_Export"),
        "docx" => Some("docx:MS Word 2007 XML"),
        "odt" => Some("odt:writer8"),
        "txt" => Some("txt:Text (encoded):UTF8"),
        _ => None,
    }
}

#[cfg(all(test, windows))]
pub fn sha256_hex(mut r: impl Read) -> std::io::Result<String> {
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = r.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// The LibreOffice launcher under `root`: `program\soffice.com` (console launcher that waits) or
/// `soffice.exe` on Windows, `Contents/MacOS/soffice` in a macOS app bundle, `program/soffice`
/// elsewhere. Searched up to `depth` levels below `root`.
fn soffice_under(root: &Path, depth: u32) -> Option<PathBuf> {
    let candidates = [
        root.join("program").join("soffice.com"),
        root.join("program").join("soffice.exe"),
        root.join("Contents").join("MacOS").join("soffice"),
        root.join("program").join("soffice"),
    ];
    if let Some(p) = candidates.into_iter().find(|p| p.is_file()) {
        return Some(p);
    }
    if depth == 0 {
        return None;
    }
    std::fs::read_dir(root).ok()?.flatten().filter(|e| e.path().is_dir()).find_map(|e| soffice_under(&e.path(), depth - 1))
}

/// Where a found LibreOffice comes from: our own per-user copy, a system install, or LIBREOFFICE_PATH.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Own,
    System,
    Env,
}

/// Our own per-user copy first, then an installed LibreOffice, then LIBREOFFICE_PATH.
pub fn find_soffice(own: &Path, installed_roots: &[PathBuf], env: Option<PathBuf>) -> Option<(PathBuf, Source)> {
    soffice_under(own, 3)
        .map(|p| (p, Source::Own))
        .or_else(|| installed_roots.iter().find_map(|r| soffice_under(r, 0)).map(|p| (p, Source::System)))
        .or_else(|| env.filter(|p| p.is_file()).map(|p| (p, Source::Env)))
}

fn own_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("libreoffice"))
}

/// Folders where a system-wide LibreOffice lives on this OS.
fn installed_roots() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        let pf = |v: &str| std::env::var_os(v).map(|p| PathBuf::from(p).join("LibreOffice"));
        [pf("ProgramFiles"), pf("ProgramFiles(x86)"), pf("ProgramW6432")].into_iter().flatten().collect()
    }
    #[cfg(target_os = "macos")]
    {
        let mut v = vec![PathBuf::from("/Applications/LibreOffice.app")];
        if let Some(h) = std::env::var_os("HOME") {
            v.push(PathBuf::from(h).join("Applications").join("LibreOffice.app"));
        }
        v
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        // Debian/Ubuntu/Arch, Fedora/openSUSE, and libreoffice.org's own packages (/opt/libreoffice26.2).
        let mut v: Vec<PathBuf> = ["/usr/lib/libreoffice", "/usr/lib64/libreoffice"].map(PathBuf::from).into();
        let mut own: Vec<PathBuf> = std::fs::read_dir("/opt")
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with("libreoffice"))
            .map(|e| e.path())
            .collect();
        own.sort();
        v.extend(own.into_iter().rev());
        v
    }
}

fn locate(app: &tauri::AppHandle) -> Option<(PathBuf, Source)> {
    find_soffice(&own_dir(app).ok()?, &installed_roots(), std::env::var_os("LIBREOFFICE_PATH").map(PathBuf::from))
}

/// The version a LibreOffice reports about itself: `program/version.ini` (Windows),
/// `program/versionrc` (Linux) or `Contents/Resources/versionrc` (macOS), key `MsiProductVersion` or `ProductVersion` … cut to
/// three parts ("26.2.7.2" → "26.2.7"). `None` when there is no such file or key.
pub fn read_version(soffice: &Path) -> Option<String> {
    let program = soffice.parent()?;
    let files = [program.join("version.ini"), program.join("versionrc"), program.parent()?.join("Resources").join("versionrc")];
    let text = files.iter().find_map(|f| std::fs::read_to_string(f).ok())?;
    version_from_ini(&text)
}

pub fn version_from_ini(text: &str) -> Option<String> {
    for key in ["MsiProductVersion", "ProductVersion", "ProductMajorVersion"] {
        for line in text.lines() {
            let Some((k, v)) = line.split_once('=') else { continue };
            if k.trim() != key {
                continue;
            }
            let parts: Vec<&str> = v.trim().split('.').filter(|p| !p.is_empty()).take(3).collect();
            if !parts.is_empty() && parts.iter().all(|p| p.chars().all(|c| c.is_ascii_digit())) {
                return Some(parts.join("."));
            }
        }
    }
    None
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficeStatus {
    installed: bool,
    /// The found copy's own version ("" when unknown or not installed).
    version: String,
    source: Option<Source>,
    download_bytes: u64,
    /// The app can download LibreOffice itself (Windows); elsewhere the user installs it.
    can_install: bool,
}

fn status_now(app: &tauri::AppHandle) -> OfficeStatus {
    let found = locate(app);
    let version = found
        .as_ref()
        .and_then(|(p, src)| read_version(p).or_else(|| (*src == Source::Own).then(|| LO_VERSION.to_string())))
        .unwrap_or_default();
    OfficeStatus {
        installed: found.is_some(),
        version,
        source: found.map(|(_, s)| s),
        download_bytes: LO_SIZE,
        can_install: cfg!(windows),
    }
}

/// Whether LibreOffice is available, which version, and whether the app can install it.
/// Scans folders, so it runs off the main thread and the answer is cached until an install.
#[tauri::command]
pub async fn office_status(app: tauri::AppHandle) -> OfficeStatus {
    if let Some(s) = STATUS.lock().unwrap_or_else(|e| e.into_inner()).clone() {
        return s;
    }
    let s = tauri::async_runtime::spawn_blocking(move || status_now(&app)).await.unwrap_or(OfficeStatus {
        installed: false,
        version: String::new(),
        source: None,
        download_bytes: LO_SIZE,
        can_install: cfg!(windows),
    });
    *STATUS.lock().unwrap_or_else(|e| e.into_inner()) = Some(s.clone());
    s
}

/// Downloads, verifies and extracts LibreOffice into the app's data folder. Progress: bytes downloaded.
#[tauri::command]
pub async fn office_install(app: tauri::AppHandle, on_progress: tauri::ipc::Channel<u64>) -> Result<(), String> {
    #[cfg(windows)]
    {
        let dir = own_dir(&app)?;
        if INSTALLING.swap(true, Ordering::SeqCst) {
            return Err("busy".into()); // a second download would write the same .msi
        }
        let guard = Installing;
        let token = CANCEL_INSTALL.token();
        let r = tauri::async_runtime::spawn_blocking(move || {
            let _guard = guard;
            install(&dir, &on_progress, token)
        })
        .await
        .map_err(|e| e.to_string())?;
        *STATUS.lock().unwrap_or_else(|e| e.into_inner()) = None;
        r
    }
    #[cfg(not(windows))]
    {
        let _ = (app, on_progress);
        Err("unsupported".into())
    }
}

/// Download → verify → extract into `libreoffice.new` → swap it in. The working copy is only
/// replaced once the new one is complete, so a cancel or a dropped connection leaves it usable.
#[cfg(windows)]
fn install(dir: &Path, progress: &tauri::ipc::Channel<u64>, token: u64) -> Result<(), String> {
    use std::io::Write;
    let parent = dir.parent().ok_or("bad path")?;
    std::fs::create_dir_all(parent).map_err(|_| "write-failed")?;
    let msi = parent.join("libreoffice-download.msi");
    let staging = parent.join("libreoffice.new");
    let _ = std::fs::remove_file(&msi);
    let _ = std::fs::remove_dir_all(&staging);
    let msi_guard = Cleanup(Some(msi.clone()));

    // Download while hashing.
    // Timeouts: a stalled connection fails instead of leaving "Downloading…" up forever.
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(60))
        .build();
    let res = agent.get(LO_URL).call().map_err(|_| "download-failed".to_string())?;
    // A proxy or server that sends something else (or never stops) can't fill the disk.
    if let Some(len) = res.header("Content-Length").and_then(|v| v.trim().parse::<u64>().ok()) {
        if len != LO_SIZE {
            return Err("download-failed".into());
        }
    }
    let mut reader = res.into_reader();
    let mut file = std::fs::File::create(&msi).map_err(|_| "write-failed")?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    let mut total = 0u64;
    let mut last = Instant::now();
    loop {
        if CANCEL_INSTALL.cancelled(token) {
            return Err("cancelled".into());
        }
        let n = reader.read(&mut buf).map_err(|_| "download-failed".to_string())?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > LO_SIZE {
            return Err("download-failed".into());
        }
        hasher.update(&buf[..n]);
        file.write_all(&buf[..n]).map_err(|_| "write-failed")?;
        if last.elapsed() > Duration::from_millis(250) {
            let _ = progress.send(total);
            last = Instant::now();
        }
    }
    drop(file);
    let _ = progress.send(total);
    let hex: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if hex != LO_SHA256 {
        return Err("hash-mismatch".into());
    }
    let staging_guard = Cleanup(Some(staging.clone()));
    extract(&msi, &staging)?;
    drop(msi_guard);
    // Swap: no conversion may run on the old copy while it is replaced.
    let _busy = BUSY.lock().unwrap_or_else(|e| e.into_inner());
    let old = parent.join("libreoffice.old");
    let _ = std::fs::remove_dir_all(&old);
    if dir.exists() {
        std::fs::rename(dir, &old).map_err(|_| "extract-failed")?;
    }
    if std::fs::rename(&staging, dir).is_err() {
        let _ = std::fs::rename(&old, dir); // put the working copy back
        return Err("extract-failed".into());
    }
    staging_guard.keep();
    let _ = std::fs::remove_dir_all(&old);
    Ok(())
}

/// `%SystemRoot%\System32\<exe>`: system tools are started by full path, never found through the
/// search path (which begins with the app's own, per-user writable folder).
#[cfg(windows)]
fn system32(exe: &str) -> PathBuf {
    let root = std::env::var_os("SystemRoot").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    root.join("System32").join(exe)
}

/// msiexec exit codes that mean something to the user.
#[cfg(windows)]
pub fn msi_error(code: Option<i32>) -> &'static str {
    match code {
        Some(1618) => "installer-busy", // another installation is in progress
        Some(1602) => "cancelled",
        _ => "extract-failed",
    }
}

/// Administrative install = plain extraction of the MSI's files into `dir` (per-user, no registry, no admin).
#[cfg(windows)]
pub fn extract(msi: &Path, dir: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    std::fs::create_dir_all(dir).map_err(|_| "write-failed")?;
    let status = Command::new(system32("msiexec.exe"))
        .raw_arg(format!("/a \"{}\" /qn TARGETDIR=\"{}\"", msi.display(), dir.display()))
        .creation_flags(NO_WINDOW)
        .status()
        .map_err(|_| "extract-failed")?;
    if !status.success() {
        return Err(msi_error(status.code()).into());
    }
    if soffice_under(dir, 3).is_none() {
        return Err("extract-failed".into());
    }
    Ok(())
}

/// The temp copy LibreOffice works on: ASCII name, same extension (LibreOffice and some shells dislike Arabic paths).
pub fn work_name(input: &Path) -> String {
    let ext = input.extension().and_then(|e| e.to_str()).unwrap_or("bin").to_ascii_lowercase();
    format!("input.{ext}")
}

/// Why the input couldn't be copied: gone, or held open by another program (Word locks files it has open).
pub fn copy_error(e: &std::io::Error) -> &'static str {
    match e.kind() {
        std::io::ErrorKind::NotFound => "file-missing",
        std::io::ErrorKind::PermissionDenied => "file-locked",
        // ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION
        _ if matches!(e.raw_os_error(), Some(32) | Some(33)) => "file-locked",
        _ => "read-failed",
    }
}

/// A password-protected Office document. LibreOffice would stop at a password prompt that nobody
/// sees in headless mode, until the timeout. Detected from the file itself:
/// - an encrypted OOXML file (docx, xlsx, pptx) is an OLE container with an `EncryptedPackage` stream
///   (ECMA-376 agile/standard encryption; a .doc merely renamed .docx has none);
/// - a Word 97-2003 file whose FIB has `fEncrypted` set.
const OLE_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

pub fn office_encrypted(bytes: &[u8]) -> bool {
    if bytes.len() < 512 || bytes[..8] != OLE_MAGIC {
        return false;
    }
    let Some(cfb) = Cfb::parse(bytes) else { return false };
    if cfb.find("EncryptedPackage").is_some() {
        return true;
    }
    if let Some(start) = cfb.find("WordDocument") {
        if let Some(fib) = cfb.sector(start) {
            if fib.len() >= 12 {
                let flags = u16::from_le_bytes([fib[10], fib[11]]);
                return flags & 0x0100 != 0;
            }
        }
    }
    false
}

/// Just enough of the Compound File Binary format to find a stream's first sector.
struct Cfb<'a> {
    b: &'a [u8],
    ssize: usize,
    fat: Vec<u32>,
    dir_start: u32,
}

impl<'a> Cfb<'a> {
    fn u32_at(b: &[u8], o: usize) -> Option<u32> {
        Some(u32::from_le_bytes(b.get(o..o + 4)?.try_into().ok()?))
    }
    fn parse(b: &'a [u8]) -> Option<Self> {
        let shift = u16::from_le_bytes(b.get(0x1E..0x20)?.try_into().ok()?);
        if !(9..=12).contains(&shift) {
            return None;
        }
        let ssize = 1usize << shift;
        let dir_start = Self::u32_at(b, 0x30)?;
        let mut fat = Vec::new();
        // The first 109 FAT sectors are listed in the header; that covers files up to ~7 MB (512-byte
        // sectors) or ~450 MB (4096-byte sectors), plenty to reach the directory and the FIB.
        for i in 0..109 {
            let sid = Self::u32_at(b, 0x4C + i * 4)?;
            if sid >= 0xFFFF_FFFA {
                break;
            }
            let off = (sid as usize + 1) * ssize;
            let Some(sec) = b.get(off..off + ssize) else { break };
            fat.extend(sec.chunks_exact(4).map(|c| u32::from_le_bytes(c.try_into().unwrap())));
        }
        Some(Cfb { b, ssize, fat, dir_start })
    }
    fn sector(&self, sid: u32) -> Option<&'a [u8]> {
        let off = (sid as usize).checked_add(1)?.checked_mul(self.ssize)?;
        self.b.get(off..off + self.ssize)
    }
    /// The start sector of the stream named `name`, looking through the directory chain.
    fn find(&self, name: &str) -> Option<u32> {
        let want: Vec<u16> = name.encode_utf16().collect();
        let mut sid = self.dir_start;
        for _ in 0..4096 {
            let sec = self.sector(sid)?;
            for e in sec.chunks_exact(128) {
                let len = (u16::from_le_bytes([e[0x40], e[0x41]]) as usize / 2).saturating_sub(1).min(31);
                let n: Vec<u16> = e[..len * 2].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
                if n == want && e[0x42] == 2 {
                    return Self::u32_at(e, 0x74);
                }
            }
            sid = *self.fat.get(sid as usize)?;
            if sid >= 0xFFFF_FFFA {
                return None;
            }
        }
        None
    }
}

/// Settings for our private profile, read by LibreOffice at start, that keep a converted document
/// from doing anything but being converted: (path, property, value).
/// - Macros never run, whatever the document asks.
/// - Active content (OLE objects, DDE) stays off and links to other files or web addresses are never
///   updated on load: a spreadsheet or text could otherwise pull in local files or reach the network
///   (Calc counts "never" as 1, Writer as 0).
/// - Links from documents outside trusted locations are blocked.
/// - The Python runtime and OLE automation stay off (nothing a document asks for can start them).
/// - Spreadsheets are never recalculated on load (1 = never): the saved results are converted, and
///   functions such as WEBSERVICE or links to other files are not run again.
pub const SAFE_SETTINGS: [(&str, &str, &str); 10] = [
    ("/org.openoffice.Office.Common/Security/Scripting", "MacroSecurityLevel", "3"),
    ("/org.openoffice.Office.Common/Security/Scripting", "DisableMacrosExecution", "true"),
    ("/org.openoffice.Office.Common/Security/Scripting", "DisableActiveContent", "true"),
    ("/org.openoffice.Office.Common/Security/Scripting", "BlockUntrustedRefererLinks", "true"),
    ("/org.openoffice.Office.Common/Security/Scripting", "DisablePythonRuntime", "true"),
    ("/org.openoffice.Office.Common/Security/Scripting", "DisableOLEAutomation", "true"),
    ("/org.openoffice.Office.Calc/Formula/Load", "OOXMLRecalcMode", "1"),
    ("/org.openoffice.Office.Calc/Formula/Load", "ODFRecalcMode", "1"),
    ("/org.openoffice.Office.Calc/Content/Update", "Link", "1"),
    ("/org.openoffice.Office.Writer/Content/Update", "Link", "0"),
];

/// Adds every `SAFE_SETTINGS` entry the profile lacks (a profile from an older version of the app
/// gets the newer ones), without touching its other settings.
pub fn ensure_macros_off(profile: &Path) -> std::io::Result<()> {
    let user = profile.join("user");
    let xcu = user.join("registrymodifications.xcu");
    let text = std::fs::read_to_string(&xcu).unwrap_or_default();
    let items: String = SAFE_SETTINGS
        .iter()
        .map(|(path, name, value)| format!(r#"<item oor:path="{path}"><prop oor:name="{name}" oor:op="fuse"><value>{value}</value></prop></item>"#))
        .filter(|item| !text.contains(item.as_str()))
        .map(|item| item + "\n")
        .collect();
    if items.is_empty() {
        return Ok(());
    }
    std::fs::create_dir_all(&user)?;
    let out = match text.rfind("</oor:items>") {
        Some(i) => format!("{}{items}{}", &text[..i], &text[i..]),
        None => format!(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<oor:items xmlns:oor=\"http://openoffice.org/2001/registry\" xmlns:xs=\"http://www.w3.org/2001/XMLSchema\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">\n{items}</oor:items>\n"
        ),
    };
    std::fs::write(&xcu, out)
}

/// Converts `input` to `target` (pdf/docx/txt) with LibreOffice and saves it as a new file `out_name` in `out_dir`.
#[tauri::command]
pub async fn office_convert(app: tauri::AppHandle, input: String, target: String, out_dir: String, out_name: String) -> Result<String, String> {
    use tauri::Manager;
    let out_dir = crate::files::out_dir(&out_dir)?; // never a relative (working-directory) folder
    if crate::files::is_runnable_name(&out_name) {
        return Err("not-allowed".into());
    }
    let (soffice, _) = locate(&app).ok_or("office-missing")?;
    let ext = Path::new(&input).extension().and_then(|e| e.to_str()).unwrap_or("").to_string();
    let filter = filter_for(&target, &ext).ok_or("unsupported")?;
    let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    let profile = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("libreoffice-profile");
    let own = own_dir(&app)?;
    let token = CANCEL_CONVERT.token(); // taken before waiting for BUSY, so a cancel while waiting counts
    // A warm-up still starting LibreOffice gives way: the conversion's own start finishes the job.
    WARM_STOP.store(true, Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = BUSY.lock().unwrap_or_else(|e| e.into_inner());
        if CANCEL_CONVERT.cancelled(token) {
            return Err("cancelled".to_string());
        }
        first_run_cleanup(&own, &profile);
        let _ = ensure_macros_off(&profile);
        let work = cache.join("office").join(format!("{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&work);
        let _work_guard = Cleanup(Some(work.clone()));
        let out = work.join("out");
        std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        // A document file, not a folder, device or pipe (copying one could hang or never end).
        if !std::fs::metadata(&input).is_ok_and(|m| m.is_file()) {
            return Err("bad-input".to_string());
        }
        let src = work.join(work_name(Path::new(&input)));
        std::fs::copy(&input, &src).map_err(|e| copy_error(&e).to_string())?;
        if file_encrypted(&src) {
            return Err("protected".into());
        }
        let args: [&std::ffi::OsStr; 5] = ["--convert-to".as_ref(), filter.as_ref(), "--outdir".as_ref(), out.as_os_str(), src.as_os_str()];
        run_soffice(&soffice, &profile, &args, &|| CANCEL_CONVERT.cancelled(token), TIMEOUT)?;
        let produced = std::fs::read_dir(&out)
            .map_err(|e| e.to_string())?
            .flatten()
            .map(|e| e.path())
            .find(|p| {
                p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case(&target))
                    && std::fs::metadata(p).is_ok_and(|m| m.len() > 0)
            })
            .ok_or("engine-failed: no output")?;
        let mut from = std::fs::File::open(&produced).map_err(|_| "engine-failed")?;
        crate::files::write_new_with(&out_dir, &out_name, |f| std::io::copy(&mut from, f).map(|_| ()))
            .map(|p| p.to_string_lossy().into_owned())
            .map_err(|_| "write-failed".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Once per app run, before the first conversion: a LibreOffice left running by an older version of
/// the app (before the job object) keeps our profile locked. Ours is the only program that runs our
/// own copy, so any soffice started from it is ours to stop; then the stale lock file goes.
fn first_run_cleanup(own: &Path, profile: &Path) {
    static DONE: std::sync::Once = std::sync::Once::new();
    DONE.call_once(|| {
        #[cfg(windows)]
        win::kill_strays_under(own);
        #[cfg(not(windows))]
        let _ = own;
        let _ = std::fs::remove_file(profile.join(".lock"));
        let _ = std::fs::remove_file(profile.join("user").join(".lock"));
    });
}

/// Keeps the last `STDERR_TAIL` bytes LibreOffice writes to stderr, for the error report.
fn tail_reader(r: impl Read + Send + 'static) -> std::thread::JoinHandle<String> {
    std::thread::spawn(move || {
        let mut r = r;
        let mut tail: Vec<u8> = Vec::new();
        let mut buf = [0u8; 4096];
        while let Ok(n) = r.read(&mut buf) {
            if n == 0 {
                break;
            }
            tail.extend_from_slice(&buf[..n]);
            if tail.len() > STDERR_TAIL {
                tail.drain(..tail.len() - STDERR_TAIL);
            }
        }
        String::from_utf8_lossy(&tail).trim().to_string()
    })
}

/// Whether a file is a password-protected Office document. Only an OLE container can be one: any
/// other file (docx, odt, rtf… are zip or text) is ruled out from its first 8 bytes instead of
/// being read whole again.
pub fn file_encrypted(path: &Path) -> bool {
    let mut head = [0u8; 8];
    let ole = std::fs::File::open(path).and_then(|mut f| f.read_exact(&mut head)).is_ok() && head == OLE_MAGIC;
    ole && std::fs::read(path).is_ok_and(|b| office_encrypted(&b))
}

/// How often a running LibreOffice is checked for having finished (or to be stopped). Short, so a
/// conversion's result is picked up as soon as it is written; a check is one cheap system call.
const POLL: Duration = Duration::from_millis(25);

/// A warm-up asked to stop: a conversion is waiting for LibreOffice.
static WARM_STOP: AtomicBool = AtomicBool::new(false);
/// Warmed once per app run.
static WARMED: AtomicBool = AtomicBool::new(false);

/// Starts LibreOffice once and lets it close straight away (`--terminate_after_init`), while the user
/// is still choosing what to convert: the first conversion then finds the profile made and the
/// program's files already read from disk (a cold first start is several seconds). Once per run;
/// it gives way as soon as a conversion asks for LibreOffice, and a cancel stops it too.
#[tauri::command]
pub async fn office_warm(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    if WARMED.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let (soffice, _) = locate(&app).ok_or("office-missing")?;
    let profile = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("libreoffice-profile");
    let own = own_dir(&app)?;
    let token = CANCEL_CONVERT.token();
    WARM_STOP.store(false, Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(_guard) = BUSY.try_lock() else { return Ok(()) }; // already busy converting: nothing to warm
        first_run_cleanup(&own, &profile);
        let _ = ensure_macros_off(&profile);
        let stop = || WARM_STOP.load(Ordering::SeqCst) || CANCEL_CONVERT.cancelled(token);
        run_soffice(&soffice, &profile, &["--terminate_after_init".as_ref()], &stop, Duration::from_secs(60)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// What the AppImage's start script sets for the app's own bundled GTK and WebKit.
#[cfg(target_os = "linux")]
const APPIMAGE_ENV: [&str; 12] = [
    "LD_LIBRARY_PATH",
    "LD_PRELOAD",
    "GTK_PATH",
    "GTK_DATA_PREFIX",
    "GTK_EXE_PREFIX",
    "GTK_IM_MODULE_FILE",
    "GDK_PIXBUF_MODULE_FILE",
    "GIO_EXTRA_MODULES",
    "GIO_MODULE_DIR",
    "GSETTINGS_SCHEMA_DIR",
    "PYTHONHOME",
    "PYTHONPATH",
];

fn run_soffice(soffice: &Path, profile: &Path, args: &[&std::ffi::OsStr], stop: &dyn Fn() -> bool, timeout: Duration) -> Result<(), String> {
    let profile_url = tauri::Url::from_directory_path(profile).map_err(|_| "bad profile path")?;
    let mut cmd = Command::new(soffice);
    cmd.args(["--headless", "--norestore", "--nologo", "--nodefault", "--nolockcheck", "--nofirststartwizard"])
        .arg(format!("-env:UserInstallation={profile_url}"))
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Started suspended so it joins the job object before it can start soffice.bin.
        cmd.creation_flags(NO_WINDOW | CREATE_SUSPENDED);
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::process::CommandExt;
        // Its own process group: the launcher is a script, and a cancel must reach soffice.bin too.
        cmd.process_group(0);
        // An AppImage points these at its own libraries, which LibreOffice must not load.
        if std::env::var_os("APPIMAGE").is_some() {
            for v in APPIMAGE_ENV {
                cmd.env_remove(v);
            }
        }
    }
    let mut child = cmd.spawn().map_err(|e| format!("engine-failed: {e}"))?;
    #[cfg(windows)]
    win::adopt_and_resume(&child);
    let stderr = child.stderr.take().map(tail_reader);
    let start = Instant::now();
    let failed = |stderr: Option<std::thread::JoinHandle<String>>| {
        let tail = stderr.and_then(|h| h.join().ok()).unwrap_or_default();
        if tail.is_empty() { "engine-failed".to_string() } else { format!("engine-failed: {tail}") }
    };
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return if status.success() { Ok(()) } else { Err(failed(stderr)) };
        }
        let cancelled = stop();
        if cancelled || start.elapsed() > timeout {
            // Kill our launcher's whole process tree (it starts soffice.bin), never other LibreOffice windows.
            #[cfg(windows)]
            win::kill_tree(child.id());
            #[cfg(target_os = "linux")]
            let _ = Command::new("kill").args(["-KILL", "--", &format!("-{}", child.id())]).status();
            let _ = child.kill();
            let _ = child.wait();
            return Err(if cancelled { "cancelled".into() } else { "timeout".into() });
        }
        std::thread::sleep(POLL);
    }
}

#[cfg(windows)]
mod win {
    use super::{NO_WINDOW, system32};
    use std::os::windows::io::AsRawHandle;
    use std::os::windows::process::CommandExt;
    use std::path::Path;
    use std::process::Command;
    use std::sync::OnceLock;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS, TH32CS_SNAPTHREAD, THREADENTRY32,
        Thread32First, Thread32Next,
    };
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JobObjectExtendedLimitInformation, SetInformationJobObject,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, OpenThread, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE, QueryFullProcessImageNameW,
        ResumeThread, THREAD_SUSPEND_RESUME, TerminateProcess,
    };
    use windows::core::{PCWSTR, PWSTR};

    /// One job for the app's lifetime, never closed by us: when the app exits (or crashes) Windows
    /// closes the handle and kills every LibreOffice process in the job, so none keeps the profile locked.
    fn job() -> Option<isize> {
        static JOB: OnceLock<Option<isize>> = OnceLock::new();
        *JOB.get_or_init(|| unsafe {
            let job = CreateJobObjectW(None, PCWSTR::null()).ok()?;
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32;
            SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, size).ok()?;
            Some(job.0 as isize)
        })
    }

    /// Puts the suspended child into the job, then lets it run. If the job can't be used the child
    /// still runs (the timeout and taskkill remain as before).
    pub fn adopt_and_resume(child: &std::process::Child) {
        let process = HANDLE(child.as_raw_handle());
        if let Some(job) = job() {
            let _ = unsafe { AssignProcessToJobObject(HANDLE(job as *mut _), process) };
        }
        resume_threads(child.id());
    }

    fn resume_threads(pid: u32) {
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0) else { return };
            let mut te = THREADENTRY32 { dwSize: std::mem::size_of::<THREADENTRY32>() as u32, ..Default::default() };
            let mut ok = Thread32First(snap, &mut te).is_ok();
            while ok {
                if te.th32OwnerProcessID == pid {
                    if let Ok(t) = OpenThread(THREAD_SUSPEND_RESUME, false, te.th32ThreadID) {
                        ResumeThread(t);
                        let _ = CloseHandle(t);
                    }
                }
                ok = Thread32Next(snap, &mut te).is_ok();
            }
            let _ = CloseHandle(snap);
        }
    }

    /// Stops soffice processes whose program file lies under `own` (our private copy).
    pub fn kill_strays_under(own: &Path) {
        let own = own.to_string_lossy().to_lowercase();
        if own.is_empty() {
            return;
        }
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return };
            let mut pe = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            let mut ok = Process32FirstW(snap, &mut pe).is_ok();
            while ok {
                let len = pe.szExeFile.iter().position(|&c| c == 0).unwrap_or(pe.szExeFile.len());
                let name = String::from_utf16_lossy(&pe.szExeFile[..len]).to_lowercase();
                if name.starts_with("soffice") {
                    if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE, false, pe.th32ProcessID) {
                        let mut buf = [0u16; 1024];
                        let mut n = buf.len() as u32;
                        if QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n).is_ok() {
                            let path = String::from_utf16_lossy(&buf[..n as usize]).to_lowercase();
                            if path.starts_with(&own) {
                                let _ = TerminateProcess(h, 1);
                            }
                        }
                        let _ = CloseHandle(h);
                    }
                }
                ok = Process32NextW(snap, &mut pe).is_ok();
            }
            let _ = CloseHandle(snap);
        }
    }

    /// soffice.com starts soffice.bin; killing only the launcher would leave it running.
    pub fn kill_tree(pid: u32) {
        let _ = Command::new(system32("taskkill.exe"))
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .creation_flags(NO_WINDOW)
            .status();
    }
}

/// Cancels the LibreOffice download (`what` = "install") or the conversions asked for so far
/// (anything else, the default).
#[tauri::command]
pub fn office_cancel(what: Option<String>) {
    if what.as_deref() == Some("install") {
        #[cfg(windows)]
        CANCEL_INSTALL.cancel();
    } else {
        CANCEL_CONVERT.cancel();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters() {
        assert_eq!(filter_for("pdf", "docx"), Some("pdf:writer_pdf_Export"));
        assert_eq!(filter_for("docx", "odt"), Some("docx:MS Word 2007 XML"));
        assert_eq!(filter_for("odt", "docx"), Some("odt:writer8"));
        assert_eq!(filter_for("txt", "doc"), Some("txt:Text (encoded):UTF8"));
        assert_eq!(filter_for("exe", "docx"), None);
        assert_eq!(filter_for("pdf", "XLSX"), Some("pdf:calc_pdf_Export"));
        assert_eq!(filter_for("pdf", "pptx"), Some("pdf:impress_pdf_Export"));
        assert_eq!(filter_for("docx", "ods"), None);
    }

    #[cfg(windows)]
    #[test]
    fn hash_matches_known_value() {
        assert_eq!(sha256_hex(&b"abc"[..]).unwrap(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_ne!(sha256_hex(&b"abd"[..]).unwrap(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn finds_own_copy_before_installed() {
        let t = tempfile::tempdir().unwrap();
        let own = t.path().join("own");
        let prog = own.join("LibreOffice").join("program");
        std::fs::create_dir_all(&prog).unwrap();
        std::fs::write(prog.join("soffice.com"), b"").unwrap();
        let installed = t.path().join("pf").join("LibreOffice");
        std::fs::create_dir_all(installed.join("program")).unwrap();
        std::fs::write(installed.join("program").join("soffice.exe"), b"").unwrap();
        assert_eq!(find_soffice(&own, &[installed.clone()], None), Some((prog.join("soffice.com"), Source::Own)));
        assert_eq!(
            find_soffice(&t.path().join("none"), &[installed.clone()], None),
            Some((installed.join("program").join("soffice.exe"), Source::System))
        );
        assert_eq!(find_soffice(&t.path().join("none"), &[], None), None);
    }

    #[test]
    fn finds_a_mac_app_bundle() {
        let t = tempfile::tempdir().unwrap();
        let app = t.path().join("LibreOffice.app");
        let bin = app.join("Contents").join("MacOS");
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::write(bin.join("soffice"), b"").unwrap();
        assert_eq!(find_soffice(&t.path().join("none"), &[app], None), Some((bin.join("soffice"), Source::System)));
    }

    #[test]
    fn version_comes_from_the_copy_itself() {
        assert_eq!(version_from_ini("[Version]\nbuildid=abc\nMsiProductVersion=24.8.4.2\n").as_deref(), Some("24.8.4"));
        assert_eq!(version_from_ini("ProductVersion = 7.6\n").as_deref(), Some("7.6"));
        assert_eq!(version_from_ini("buildid=abc\n"), None);
        let t = tempfile::tempdir().unwrap();
        let prog = t.path().join("program");
        std::fs::create_dir_all(&prog).unwrap();
        std::fs::write(prog.join("version.ini"), "[Version]\r\nMsiProductVersion=25.2.1.1\r\n").unwrap();
        assert_eq!(read_version(&prog.join("soffice.com")).as_deref(), Some("25.2.1"));
    }

    #[test]
    fn cancel_reaches_earlier_operations_only() {
        let c = CancelEpoch::new();
        let running = c.token();
        assert!(!c.cancelled(running));
        c.cancel();
        assert!(c.cancelled(running)); // asked for before the cancel: stops
        let later = c.token();
        assert!(!c.cancelled(later)); // asked for after it: runs
        let other = CancelEpoch::new();
        let download = other.token();
        c.cancel();
        assert!(!other.cancelled(download)); // stopping conversions leaves a download alone
    }

    #[test]
    fn work_copy_has_an_ascii_name() {
        assert_eq!(work_name(Path::new(r"C:\كتب\تقرير سنوي.DOCX")), "input.docx");
        assert_eq!(work_name(Path::new("noext")), "input.bin");
    }

    #[test]
    fn copy_errors_say_why() {
        assert_eq!(copy_error(&std::io::Error::from(std::io::ErrorKind::NotFound)), "file-missing");
        assert_eq!(copy_error(&std::io::Error::from(std::io::ErrorKind::PermissionDenied)), "file-locked");
        assert_eq!(copy_error(&std::io::Error::from_raw_os_error(32)), "file-locked");
        assert_eq!(copy_error(&std::io::Error::other("disk")), "read-failed");
    }

    #[cfg(windows)]
    #[test]
    fn msi_codes() {
        assert_eq!(msi_error(Some(1618)), "installer-busy");
        assert_eq!(msi_error(Some(1603)), "extract-failed");
        assert_eq!(msi_error(None), "extract-failed");
    }

    #[test]
    fn cleanup_removes_unless_kept() {
        let t = tempfile::tempdir().unwrap();
        let a = t.path().join("partial.msi");
        let b = t.path().join("kept");
        std::fs::write(&a, b"x").unwrap();
        std::fs::create_dir(&b).unwrap();
        drop(Cleanup(Some(a.clone())));
        Cleanup(Some(b.clone())).keep();
        assert!(!a.exists() && b.exists());
    }

    #[test]
    fn macros_are_turned_off_in_the_profile() {
        let t = tempfile::tempdir().unwrap();
        ensure_macros_off(t.path()).unwrap();
        let xcu = t.path().join("user").join("registrymodifications.xcu");
        let s = std::fs::read_to_string(&xcu).unwrap();
        assert!(s.contains("DisableMacrosExecution") && s.contains("<value>3</value>") && s.trim_end().ends_with("</oor:items>"));
        // An existing profile keeps its own settings and gets ours once.
        std::fs::write(&xcu, "<?xml version=\"1.0\"?>\n<oor:items xmlns:oor=\"x\">\n<item oor:path=\"/a\"/>\n</oor:items>\n").unwrap();
        ensure_macros_off(t.path()).unwrap();
        ensure_macros_off(t.path()).unwrap();
        let s = std::fs::read_to_string(&xcu).unwrap();
        assert!(s.contains("<item oor:path=\"/a\"/>"));
        assert_eq!(s.matches("DisableMacrosExecution").count(), 1);
        for (_, name, _) in SAFE_SETTINGS {
            assert!(s.contains(&format!("oor:name=\"{name}\"")), "{name}");
        }
    }

    #[test]
    fn older_profiles_get_the_newer_settings() {
        // What versions up to 0.4.34 wrote: the two macro settings only.
        let t = tempfile::tempdir().unwrap();
        let user = t.path().join("user");
        std::fs::create_dir_all(&user).unwrap();
        let old = concat!(
            "<?xml version=\"1.0\"?>\n<oor:items xmlns:oor=\"x\">\n",
            r#"<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>"#,
            "\n",
            r#"<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>"#,
            "\n</oor:items>\n"
        );
        std::fs::write(user.join("registrymodifications.xcu"), old).unwrap();
        ensure_macros_off(t.path()).unwrap();
        let s = std::fs::read_to_string(user.join("registrymodifications.xcu")).unwrap();
        assert_eq!(s.matches("DisableMacrosExecution").count(), 1);
        assert!(s.contains(r#"oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>1</value>"#));
        assert!(s.contains(r#"<prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value>"#));
        assert!(s.trim_end().ends_with("</oor:items>"));
    }

    /// A minimal compound file: header, one FAT sector, one directory sector, one data sector.
    fn tiny_cfb(stream: &str, data: &[u8]) -> Vec<u8> {
        let mut b = vec![0u8; 512 * 4];
        b[..8].copy_from_slice(&[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
        b[0x1E..0x20].copy_from_slice(&9u16.to_le_bytes());
        b[0x2C..0x30].copy_from_slice(&1u32.to_le_bytes());
        b[0x30..0x34].copy_from_slice(&1u32.to_le_bytes()); // directory at sector 1
        b[0x4C..0x50].copy_from_slice(&0u32.to_le_bytes()); // FAT at sector 0
        for i in 1..109 {
            b[0x4C + i * 4..0x50 + i * 4].copy_from_slice(&0xFFFF_FFFFu32.to_le_bytes());
        }
        let fat = 512;
        for (i, v) in [0xFFFF_FFFDu32, 0xFFFF_FFFE, 0xFFFF_FFFE].iter().enumerate() {
            b[fat + i * 4..fat + i * 4 + 4].copy_from_slice(&v.to_le_bytes());
        }
        let dir = 1024 + 128; // entry 1 (entry 0 = root, left empty)
        let name: Vec<u8> = stream.encode_utf16().chain([0]).flat_map(|c| c.to_le_bytes()).collect();
        b[dir..dir + name.len()].copy_from_slice(&name);
        b[dir + 0x40..dir + 0x42].copy_from_slice(&(name.len() as u16).to_le_bytes());
        b[dir + 0x42] = 2;
        b[dir + 0x74..dir + 0x78].copy_from_slice(&2u32.to_le_bytes()); // data at sector 2
        b[1536..1536 + data.len()].copy_from_slice(data);
        b
    }

    #[test]
    fn protected_office_files_are_recognised() {
        let mut fib = [0u8; 32];
        assert!(!office_encrypted(&tiny_cfb("WordDocument", &fib)));
        fib[11] = 0x01; // fEncrypted
        assert!(office_encrypted(&tiny_cfb("WordDocument", &fib)));
        assert!(office_encrypted(&tiny_cfb("EncryptedPackage", &[])));
        assert!(!office_encrypted(&tiny_cfb("Anything", &[])));
        assert!(!office_encrypted(b"PK\x03\x04 a plain zip ...".repeat(40).as_slice()));
        assert!(!office_encrypted(&[]));
    }

    #[test]
    fn protected_files_are_recognised_on_disk_and_others_from_their_first_bytes() {
        let dir = std::env::temp_dir().join(format!("waraq-enc-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let put = |name: &str, b: &[u8]| {
            let p = dir.join(name);
            std::fs::write(&p, b).unwrap();
            p
        };
        assert!(file_encrypted(&put("locked.docx", &tiny_cfb("EncryptedPackage", &[]))));
        assert!(!file_encrypted(&put("plain.doc", &tiny_cfb("WordDocument", &[0u8; 32]))));
        assert!(!file_encrypted(&put("a.docx", &b"PK\x03\x04 zip".repeat(100))));
        assert!(!file_encrypted(&put("short.txt", b"hi")));
        assert!(!file_encrypted(&dir.join("missing.doc")));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
