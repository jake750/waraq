//! Files handed to the app by the OS ("Open with", double-click on a .pdf, a second launch).

use std::path::Path;
use std::sync::Mutex;

/// The first argument (after the program itself) that names a .pdf file.
pub fn pick_pdf_arg(args: &[&str]) -> Option<String> {
    args.iter()
        .skip(1)
        .find(|a| !a.starts_with('-') && a.to_lowercase().ends_with(".pdf"))
        .map(|a| a.to_string())
}

/// `path` made absolute against `cwd` (the folder the launch came from), so a relative path from a
/// terminal or a second launch opens the right file.
pub fn absolute_in(path: &str, cwd: Option<&Path>) -> String {
    let p = Path::new(path);
    if p.is_absolute() {
        return path.to_string();
    }
    match cwd {
        Some(c) => c.join(p).to_string_lossy().into_owned(),
        None => std::path::absolute(p).map(|a| a.to_string_lossy().into_owned()).unwrap_or_else(|_| path.to_string()),
    }
}

/// The PDF named on a command line, made absolute. Arguments that aren't valid Unicode (a Windows
/// name with a lone surrogate) are skipped instead of crashing the app.
pub fn pdf_from_args(args: impl IntoIterator<Item = std::ffi::OsString>, cwd: Option<&Path>) -> Option<String> {
    let args: Vec<String> = args.into_iter().filter_map(|a| a.into_string().ok()).collect();
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    pick_pdf_arg(&refs).map(|p| absolute_in(&p, cwd))
}

/// Files handed to the app (launch arguments, a second launch, macOS "Open"), kept until the UI
/// takes them: an event sent before the UI listens would otherwise be lost.
static PENDING: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub fn push_pending(path: String) {
    let mut q = PENDING.lock().unwrap_or_else(|e| e.into_inner());
    if !q.contains(&path) {
        q.push(path);
    }
}

/// The files waiting to be opened, oldest first; the queue is emptied. The UI calls it at start and
/// whenever an "open-file" event says something arrived.
#[tauri::command]
pub fn take_pending_files() -> Vec<String> {
    std::mem::take(&mut *PENDING.lock().unwrap_or_else(|e| e.into_inner()))
}

/// Debug builds only: the folder the converter self-test runs on (env WARAQ_SELFTEST, see src/devSelftest.ts).
#[tauri::command]
pub fn selftest_dir() -> Option<String> {
    if cfg!(debug_assertions) { std::env::var("WARAQ_SELFTEST").ok() } else { None }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_pdf_with_arabic_name_any_case() {
        assert_eq!(
            pick_pdf_arg(&["waraq.exe", "--flag", r"C:\كتب\ملف.PDF"]),
            Some(r"C:\كتب\ملف.PDF".to_string())
        );
    }

    #[test]
    fn none_without_pdf() {
        assert_eq!(pick_pdf_arg(&["waraq.exe"]), None);
        assert_eq!(pick_pdf_arg(&["waraq.exe", "notes.txt"]), None);
    }

    #[test]
    fn relative_paths_resolve_against_the_launch_folder() {
        let cwd = Path::new(if cfg!(windows) { r"C:\docs" } else { "/docs" });
        let got = pdf_from_args(["waraq".into(), "كتب/ملف.pdf".into()], Some(cwd)).unwrap();
        assert_eq!(Path::new(&got), cwd.join("كتب/ملف.pdf"));
        let abs = if cfg!(windows) { r"D:\a.pdf" } else { "/a.pdf" };
        assert_eq!(absolute_in(abs, Some(cwd)), abs);
    }

    #[cfg(windows)]
    #[test]
    fn invalid_unicode_arguments_are_skipped() {
        use std::os::windows::ffi::OsStringExt;
        let bad = std::ffi::OsString::from_wide(&[0xD800, b'.' as u16, b'p' as u16, b'd' as u16, b'f' as u16]);
        assert_eq!(pdf_from_args(["waraq".into(), bad, r"C:\x\ok.pdf".into()], None).as_deref(), Some(r"C:\x\ok.pdf"));
    }

    #[test]
    fn pending_files_are_taken_once() {
        push_pending("a.pdf".into());
        push_pending("a.pdf".into());
        push_pending("b.pdf".into());
        assert_eq!(take_pending_files(), vec!["a.pdf".to_string(), "b.pdf".to_string()]);
        assert!(take_pending_files().is_empty());
    }

    #[test]
    fn program_itself_is_skipped() {
        assert_eq!(pick_pdf_arg(&[r"C:\apps\odd.pdf"]), None);
    }
}
