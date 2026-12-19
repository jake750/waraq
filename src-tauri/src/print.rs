//! HTML → PDF with the platform browser engine, so Arabic is shaped exactly as the browser shows it
//! and the PDF keeps real, selectable text. Windows: WebView2 `PrintToPdf` in a hidden window.
//! Linux: WebKitGTK's print operation, printing to a file.
//! Android: the Kotlin plugin (`WaraqPlugin.htmlToPdf`), reached through `mobile.rs`.
//! macOS has no print path yet: the UI reports those conversions as unsupported (see native.ts).

use serde::Deserialize;

#[derive(Deserialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PrintOpts {
    pub size: PaperSize,
    pub landscape: bool,
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
pub enum PaperSize {
    A4,
    Letter,
    A5,
    Legal,
    A3,
    B4,
    B5,
    Tabloid,
    Statement,
    Executive,
    Folio,
}

/// Paper size in inches (portrait).
pub fn paper_inches(size: PaperSize) -> (f64, f64) {
    match size {
        PaperSize::A4 => (8.27, 11.69),
        PaperSize::Letter => (8.5, 11.0),
        PaperSize::A5 => (5.83, 8.27),
        PaperSize::Legal => (8.5, 14.0),
        PaperSize::A3 => (11.69, 16.54),
        PaperSize::B4 => (9.84, 13.9),
        PaperSize::B5 => (6.93, 9.84),
        PaperSize::Tabloid => (11.0, 17.0),
        PaperSize::Statement => (5.5, 8.5),
        PaperSize::Executive => (7.25, 10.5),
        PaperSize::Folio => (8.5, 13.0),
    }
}

/// The print paths must be the app's own scratch files: `html` an existing file and `out` a new
/// `.pdf`, both inside `work` (the cache's `work` folder made by `temp_dir`). PrintToPdf would write
/// over any existing file, and the rule is that nothing the user owns is ever overwritten.
pub fn check_print_paths(work: &std::path::Path, html: &str, out: &str) -> Result<(std::path::PathBuf, std::path::PathBuf), String> {
    use std::path::Path;
    let base = work.canonicalize().map_err(|_| "bad-input")?;
    let html = Path::new(html).canonicalize().map_err(|_| "bad-input")?;
    let out = Path::new(out);
    let out_dir = out.parent().and_then(|d| d.canonicalize().ok()).ok_or("bad-input")?;
    let out_name = out.file_name().ok_or("bad-input")?;
    if !html.starts_with(&base) || !out_dir.starts_with(&base) || !html.is_file() {
        return Err("not-allowed".into());
    }
    let out = out_dir.join(out_name);
    if out.exists() || out.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()) != Some("pdf".into()) {
        return Err("not-allowed".into());
    }
    Ok((html, out))
}

/// Takes the margin out of the page's own `@page` rule (fromHtml.ts writes it in mm) and returns the
/// page without it. WebKitGTK versions differ on whether they follow `@page` margins, so on Linux
/// the print operation sets them instead, the same everywhere.
#[cfg(any(target_os = "linux", test))]
pub fn take_page_margin(html: &str) -> Option<(String, [f64; 4])> {
    let rule = html.find("@page {")?;
    let end = rule + html[rule..].find('}')?;
    let at = rule + html[rule..end].find("margin: ")? + "margin: ".len();
    let len = html[at..end].find(';')?;
    let mm: Vec<f64> = html[at..at + len]
        .split(' ')
        .map(|m| m.strip_suffix("mm")?.parse().ok().filter(|m| (0.0..=100.0).contains(m)))
        .collect::<Option<_>>()?;
    // One margin for all sides, or top, right, bottom, left.
    let sides = match mm[..] {
        [a] => [a; 4],
        [t, r, b, l] => [t, r, b, l],
        _ => return None,
    };
    Some((format!("{}0mm{}", &html[..at], &html[at + len..]), sides))
}

/// Where the hidden print window may navigate: the local page and the blank start page. A `data:`
/// page would be a new document without the page's CSP (images inside the page are not navigations,
/// so they still load).
#[cfg(any(windows, target_os = "linux", test))]
pub fn print_nav_allowed(scheme: &str) -> bool {
    matches!(scheme, "file" | "about")
}

/// The print dialog for what the window shows (the reader's pages laid out for print). The
/// webview on macOS has no working `window.print()`; Windows and Android use the page's own.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn print_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

#[cfg(windows)]
#[tauri::command]
pub async fn html_to_pdf(app: tauri::AppHandle, html_path: String, out_path: String, opts: PrintOpts) -> Result<(), String> {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::mpsc;
    use std::time::Duration;
    use tauri::webview::PageLoadEvent;
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

    let work = app.path().app_cache_dir().map_err(|_| "write-failed")?.join("work");
    let (html, out) = check_print_paths(&work, &html_path, &out_path)?;
    // Printed under a temporary name and renamed only on success: a failed or timed-out print (which
    // may still be writing after the window is gone) never leaves a half-written PDF under `out`.
    let part = out.with_extension("pdf.part");
    let _ = std::fs::remove_file(&part);

    static N: AtomicU32 = AtomicU32::new(0);
    let label = format!("print-{}", N.fetch_add(1, Ordering::Relaxed));
    let url = tauri::Url::from_file_path(&html).map_err(|_| "bad-input".to_string())?;
    let blank = tauri::Url::parse("about:blank").map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel::<Result<(), String>>();
    let started = Arc::new(AtomicBool::new(false));
    let part_for_load = part.clone();

    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(blank))
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        // The page is local and self-contained: it may not navigate anywhere else.
        .on_navigation(|u| print_nav_allowed(u.scheme()))
        .on_page_load(move |win, payload| {
            // Finished can come again (about:blank first, a reload): print the page once.
            if payload.event() != PageLoadEvent::Finished || payload.url().scheme() != "file" || started.swap(true, Ordering::SeqCst) {
                return;
            }
            let (win, tx, part) = (win.clone(), tx.clone(), part_for_load.clone());
            // Off the main thread: it waits for the page's fonts and images, then prints.
            std::thread::spawn(move || {
                wait_until_ready(&win);
                let tx_err = tx.clone();
                let res = win.with_webview(move |wv| {
                    if let Err(e) = start_print(wv, &part, opts, tx.clone()) {
                        let _ = tx.send(Err(e));
                    }
                });
                if let Err(e) = res {
                    let _ = tx_err.send(Err(e.to_string()));
                }
            });
        })
        .build()
        .map_err(|e| e.to_string())?;

    // Requests other than local files are refused before the page loads (defence in depth: the
    // page's CSP already blocks them).
    let page = url.to_string();
    let _ = window.with_webview(move |wv| unsafe {
        if let Ok(core) = wv.controller().CoreWebView2() {
            block_network(&core, &wv.environment());
            lock_down(&core);
            let _ = core.Navigate(&windows_core::HSTRING::from(page.as_str()));
        }
    });

    // The page load and the print callback run on the main thread; wait for them off it.
    let result = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(90)))
        .await
        .map_err(|e| e.to_string())?;
    let _ = window.destroy();
    let result = match result {
        Ok(r) => r,
        Err(_) => Err("timeout".into()),
    };
    match result {
        Ok(()) => std::fs::rename(&part, &out).map_err(|_| {
            let _ = std::fs::remove_file(&part);
            "write-failed".to_string()
        }),
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            Err(e)
        }
    }
}

/// The page is a document, never a program: its own scripts don't run (our ExecuteScript checks in
/// `wait_until_ready` still do), and it gets no message channel, host objects, dev tools or menus.
#[cfg(windows)]
fn lock_down(core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) {
    // SAFETY: COM calls on a live CoreWebView2, made on the thread that owns it (inside with_webview).
    unsafe {
        if let Ok(s) = core.Settings() {
            let _ = s.SetIsScriptEnabled(false.into());
            let _ = s.SetIsWebMessageEnabled(false.into());
            let _ = s.SetAreHostObjectsAllowed(false.into());
            let _ = s.SetAreDevToolsEnabled(false.into());
            let _ = s.SetAreDefaultContextMenusEnabled(false.into());
        }
    }
}

/// Answers every request that isn't a local file (or inline data) with a 403.
#[cfg(windows)]
unsafe fn block_network(
    core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2,
    env: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::{CoTaskMemPWSTR, WebResourceRequestedEventHandler};
    use windows_core::{PWSTR, w};
    unsafe {
        let _ = core.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
        let env = env.clone();
        let handler = WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut uri = PWSTR::null();
            args.Request()?.Uri(&mut uri)?;
            let uri = CoTaskMemPWSTR::from(uri).to_string();
            let local = ["file:", "data:", "about:"].iter().any(|s| uri.get(..s.len()).is_some_and(|p| p.eq_ignore_ascii_case(s)));
            if !local {
                let resp = env.CreateWebResourceResponse(None::<&windows::Win32::System::Com::IStream>, 403, w!("Blocked"), w!(""))?;
                args.SetResponse(&resp)?;
            }
            Ok(())
        }));
        let mut token = 0i64;
        let _ = core.add_WebResourceRequested(&handler, &mut token);
    }
}

/// Waits (at most about 3 s) until the page's fonts are loaded and its images decoded, so the PDF
/// never comes out with a fallback font for Arabic. If the page can't be asked, it prints anyway.
#[cfg(windows)]
fn wait_until_ready(win: &tauri::WebviewWindow) {
    use std::time::Duration;
    const SCRIPT: &str = r#"(document.fonts.status === "loaded" && Array.from(document.images).every((i) => i.complete)) ? "ready" : "wait""#;
    for _ in 0..30 {
        let (tx, rx) = std::sync::mpsc::channel::<String>();
        let asked = win.with_webview(move |wv| unsafe {
            use webview2_com::ExecuteScriptCompletedHandler;
            let Ok(core) = wv.controller().CoreWebView2() else { return };
            let handler = ExecuteScriptCompletedHandler::create(Box::new(move |_, result| {
                let _ = tx.send(result);
                Ok(())
            }));
            let _ = core.ExecuteScript(&windows_core::HSTRING::from(SCRIPT), &handler);
        });
        if asked.is_err() {
            return;
        }
        match rx.recv_timeout(Duration::from_secs(1)) {
            Ok(r) if r == "\"ready\"" => return,
            Ok(_) => std::thread::sleep(Duration::from_millis(100)),
            Err(_) => return,
        }
    }
}

#[cfg(windows)]
fn start_print(
    wv: tauri::webview::PlatformWebview,
    out: &std::path::Path,
    opts: PrintOpts,
    tx: std::sync::mpsc::Sender<Result<(), String>>,
) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::PrintToPdfCompletedHandler;
    use windows_core::{HSTRING, Interface};

    let err = |e: windows_core::Error| e.message().to_string();
    unsafe {
        let core = wv.controller().CoreWebView2().map_err(err)?;
        let core7: ICoreWebView2_7 = core.cast().map_err(err)?;
        let env6: ICoreWebView2Environment6 = wv.environment().cast().map_err(err)?;
        let settings = env6.CreatePrintSettings().map_err(err)?;
        let (w, h) = paper_inches(opts.size);
        settings.SetPageWidth(w).map_err(err)?;
        settings.SetPageHeight(h).map_err(err)?;
        settings
            .SetOrientation(if opts.landscape { COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE } else { COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT })
            .map_err(err)?;
        // Margins come from the page's own @page CSS.
        for set in [
            ICoreWebView2PrintSettings::SetMarginTop,
            ICoreWebView2PrintSettings::SetMarginBottom,
            ICoreWebView2PrintSettings::SetMarginLeft,
            ICoreWebView2PrintSettings::SetMarginRight,
        ] {
            set(&settings, 0.0).map_err(err)?;
        }
        settings.SetShouldPrintBackgrounds(true.into()).map_err(err)?;
        settings.SetShouldPrintHeaderAndFooter(false.into()).map_err(err)?;
        let handler = PrintToPdfCompletedHandler::create(Box::new(move |hr, ok| {
            let _ = tx.send(match (hr, ok) {
                (Ok(()), true) => Ok(()),
                (Err(e), _) => Err(format!("engine-failed: {}", e.message())),
                _ => Err("engine-failed".into()),
            });
            Ok(())
        }));
        core7.PrintToPdf(&HSTRING::from(out.as_os_str()), &settings, &handler).map_err(err)?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
#[tauri::command]
pub async fn html_to_pdf(app: tauri::AppHandle, html_path: String, out_path: String, opts: PrintOpts) -> Result<(), String> {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::mpsc;
    use std::time::Duration;
    use tauri::webview::PageLoadEvent;
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    use webkit2gtk::{SettingsExt, WebViewExt};

    let work = app.path().app_cache_dir().map_err(|_| "write-failed")?.join("work");
    let (html, out) = check_print_paths(&work, &html_path, &out_path)?;
    // Our own scratch page: its margin moves to the print operation.
    let margin = match std::fs::read_to_string(&html).ok().as_deref().and_then(take_page_margin) {
        Some((page, mm)) => std::fs::write(&html, page).map(|()| mm).map_err(|_| "write-failed")?,
        None => [0.0; 4],
    };
    // Same rule as on Windows: a temporary name first, renamed only on success.
    let part = out.with_extension("pdf.part");
    let _ = std::fs::remove_file(&part);

    static N: AtomicU32 = AtomicU32::new(0);
    let label = format!("print-{}", N.fetch_add(1, Ordering::Relaxed));
    let page = tauri::Url::from_file_path(&html).map_err(|_| "bad-input".to_string())?.to_string();
    let blank = tauri::Url::parse("about:blank").map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel::<Result<(), String>>();
    let started = Arc::new(AtomicBool::new(false));
    let part_for_load = part.clone();

    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(blank))
        .visible(false)
        .focused(false)
        .skip_taskbar(true)
        .on_navigation(|u| print_nav_allowed(u.scheme()))
        .on_page_load(move |win, payload| {
            if payload.event() != PageLoadEvent::Finished || payload.url().scheme() != "file" || started.swap(true, Ordering::SeqCst) {
                return;
            }
            let (win, tx, part) = (win.clone(), tx.clone(), part_for_load.clone());
            std::thread::spawn(move || {
                // Images are in once the load finishes; embedded fonts are decoded just after it.
                std::thread::sleep(Duration::from_millis(250));
                let tx_err = tx.clone();
                let res = win.with_webview(move |wv| start_print(&wv.inner(), &part, opts, margin, tx));
                if let Err(e) = res {
                    let _ = tx_err.send(Err(e.to_string()));
                }
            });
        })
        .build()
        .map_err(|e| e.to_string())?;

    let _ = window.with_webview(move |wv| {
        let view = wv.inner();
        // The page is a document, never a program (its CSP already blocks scripts and the network).
        if let Some(s) = WebViewExt::settings(&view) {
            s.set_enable_javascript(false);
        }
        view.load_uri(&page);
    });

    let result = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(90)))
        .await
        .map_err(|e| e.to_string())?;
    let _ = window.destroy();
    let result = result.unwrap_or_else(|_| Err("timeout".into()));
    match result {
        Ok(()) => std::fs::rename(&part, &out).map_err(|_| {
            let _ = std::fs::remove_file(&part);
            "write-failed".to_string()
        }),
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            Err(e)
        }
    }
}

/// Prints the page with GTK's "Print to File" printer, without a dialog.
#[cfg(target_os = "linux")]
fn start_print(view: &webkit2gtk::WebView, out: &std::path::Path, opts: PrintOpts, [top, right, bottom, left]: [f64; 4], tx: std::sync::mpsc::Sender<Result<(), String>>) {
    use gtk::Unit;
    use webkit2gtk::{PrintOperation, PrintOperationExt};

    let Ok(uri) = tauri::Url::from_file_path(out) else {
        let _ = tx.send(Err("bad-input".into()));
        return;
    };
    let paper = gtk::PaperSize::new(Some(match opts.size {
        PaperSize::A4 => "iso_a4",
        PaperSize::Letter => "na_letter",
        PaperSize::A5 => "iso_a5",
        PaperSize::Legal => "na_legal",
        PaperSize::A3 => "iso_a3",
        PaperSize::B4 => "iso_b4",
        PaperSize::B5 => "iso_b5",
        PaperSize::Tabloid => "na_ledger",
        PaperSize::Statement => "na_invoice",
        PaperSize::Executive => "na_executive",
        PaperSize::Folio => "na_foolscap",
    }));
    let orientation = if opts.landscape { gtk::PageOrientation::Landscape } else { gtk::PageOrientation::Portrait };

    let settings = gtk::PrintSettings::new();
    // The file printer is found by its name, which GTK translates to the system's language.
    settings.set_printer(&gtk::glib::dgettext(Some("gtk30"), "Print to File"));
    settings.set("output-uri", Some(uri.as_str()));
    settings.set("output-file-format", Some("pdf"));
    settings.set_paper_size(&paper);
    settings.set_orientation(orientation);

    let setup = gtk::PageSetup::new();
    setup.set_paper_size(&paper);
    setup.set_orientation(orientation);
    setup.set_top_margin(top, Unit::Mm);
    setup.set_bottom_margin(bottom, Unit::Mm);
    setup.set_left_margin(left, Unit::Mm);
    setup.set_right_margin(right, Unit::Mm);

    let op = PrintOperation::new(view);
    op.set_print_settings(&settings);
    op.set_page_setup(&setup);
    let failed = tx.clone();
    op.connect_failed(move |_, e| {
        let _ = failed.send(Err(format!("engine-failed: {e}")));
    });
    // "finished" also follows "failed"; the first message wins. The closure keeps the operation
    // alive until it is done.
    let keep = std::cell::RefCell::new(Some(op.clone()));
    op.connect_finished(move |_| {
        let _ = tx.send(Ok(()));
        keep.borrow_mut().take();
    });
    op.print();
}

#[cfg(target_os = "android")]
#[tauri::command]
pub async fn html_to_pdf(app: tauri::AppHandle, html_path: String, out_path: String, opts: PrintOpts) -> Result<(), String> {
    use tauri::Manager;
    let work = app.path().app_cache_dir().map_err(|_| "write-failed")?.join("work");
    let (html, out) = check_print_paths(&work, &html_path, &out_path)?;
    crate::mobile::html_to_pdf(&app, html.to_string_lossy().into_owned(), out.to_string_lossy().into_owned(), opts).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paper_sizes() {
        assert_eq!(paper_inches(PaperSize::A4), (8.27, 11.69));
        assert_eq!(paper_inches(PaperSize::Letter), (8.5, 11.0));
        // Every size the page setup offers (PAPER_MM in fromHtml.ts) is known here.
        for name in ["A4", "A3", "A5", "B4", "B5", "Letter", "Legal", "Tabloid", "Statement", "Executive", "Folio"] {
            let (w, h) = paper_inches(serde_json::from_value(serde_json::json!(name)).unwrap());
            assert!(w > 5.0 && h > w);
        }
    }

    #[test]
    fn print_paths_stay_in_the_scratch_folder() {
        let t = tempfile::tempdir().unwrap();
        let work = t.path().join("work");
        let job = work.join("1-0-ab");
        std::fs::create_dir_all(&job).unwrap();
        let html = job.join("page.html");
        std::fs::write(&html, "<p>x</p>").unwrap();
        let out = job.join("page.pdf");
        let (h, o) = check_print_paths(&work, html.to_str().unwrap(), out.to_str().unwrap()).unwrap();
        assert!(h.ends_with("page.html") && o.ends_with("page.pdf"));
        // An existing file is never printed over, and nothing outside `work` is touched.
        std::fs::write(&out, b"%PDF").unwrap();
        assert!(check_print_paths(&work, html.to_str().unwrap(), out.to_str().unwrap()).is_err());
        let outside = t.path().join("elsewhere.pdf");
        assert!(check_print_paths(&work, html.to_str().unwrap(), outside.to_str().unwrap()).is_err());
        let not_pdf = job.join("page.exe");
        assert!(check_print_paths(&work, html.to_str().unwrap(), not_pdf.to_str().unwrap()).is_err());
        assert!(check_print_paths(&work, job.join("missing.html").to_str().unwrap(), job.join("n.pdf").to_str().unwrap()).is_err());
    }

    #[test]
    fn the_page_margin_moves_to_the_print_operation() {
        let html = "<style>\n@page { size: A4 portrait; margin: 18mm; }\nbody { margin: 0; }</style>";
        let (page, mm) = take_page_margin(html).unwrap();
        assert_eq!(mm, [18.0; 4]);
        let (sides, mm) = take_page_margin("@page { size: A5 portrait; margin: 10mm 15.5mm 20mm 25mm; }").unwrap();
        assert_eq!(mm, [10.0, 15.5, 20.0, 25.0]);
        assert!(sides.contains("margin: 0mm; }"));
        assert!(take_page_margin("@page { size: A4; margin: 10mm 20mm; }").is_none());
        assert!(page.contains("@page { size: A4 portrait; margin: 0mm; }") && page.contains("body { margin: 0; }"));
        assert!(take_page_margin("<p>margin: 5mm</p>").is_none());
        assert!(take_page_margin("@page { size: A4; } p { margin: 3mm }").is_none());
    }

    #[test]
    fn print_window_stays_on_the_local_page() {
        assert!(print_nav_allowed("file") && print_nav_allowed("about"));
        assert!(!print_nav_allowed("data") && !print_nav_allowed("https") && !print_nav_allowed("javascript"));
    }

    #[test]
    fn opts_from_ui_json() {
        let o: PrintOpts = serde_json::from_str(r#"{"size":"Letter","landscape":true}"#).unwrap();
        assert_eq!(o.size, PaperSize::Letter);
        assert!(o.landscape);
    }
}
