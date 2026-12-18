mod files;
mod launch;
mod library;
mod mobile;
#[cfg(desktop)]
mod office;
mod print;
mod update;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // WebKitGTK's DMA-BUF renderer shows an empty window on NVIDIA's own driver.
    #[cfg(target_os = "linux")]
    if std::path::Path::new("/proc/driver/nvidia/version").exists() && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // SAFETY: the first thing the program does, before any other thread exists.
        unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
    }

    let builder = tauri::Builder::default();

    // Desktop: a second launch (double-clicking another PDF) hands its file to the open window.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        use tauri::{Emitter, Manager};
        let cwd = std::path::PathBuf::from(cwd);
        if let Some(path) = launch::pdf_from_args(argv.into_iter().map(Into::into), Some(&cwd)) {
            launch::push_pending(path);
            let _ = app.emit("open-file", ());
        }
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }));

    // Desktop: signed self-updates from GitHub releases (see update.rs for Android).
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    // Android: content:// URIs are read through the fs plugin; desktop reads paths itself (read_file).
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_fs::init());

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(mobile::init())
        .setup(|app| {
            use tauri::Manager;
            // The PDF this process was launched with waits for the UI (take_pending_files).
            #[cfg(desktop)]
            if let Some(path) = launch::pdf_from_args(std::env::args_os(), std::env::current_dir().ok().as_deref()) {
                launch::push_pending(path);
            }
            // Scratch files left by earlier runs (a crash, a closed window mid-conversion).
            if let Ok(cache) = app.path().app_cache_dir() {
                std::thread::spawn(move || files::clean_cache_dir(&cache, std::process::id()));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            files::read_file,
            library::library_list,
            library::library_read,
            library::library_write,
            library::library_remove,
            files::list_pdfs,
            files::save_output,
            files::open_output,
            files::reveal_output,
            files::temp_dir,
            files::remove_temp_dir,
            launch::take_pending_files,
            launch::selftest_dir,
            #[cfg(any(windows, target_os = "linux", target_os = "android"))]
            print::html_to_pdf,
            #[cfg(desktop)]
            office::office_status,
            #[cfg(desktop)]
            office::office_install,
            #[cfg(desktop)]
            office::office_convert,
            #[cfg(desktop)]
            office::office_warm,
            #[cfg(desktop)]
            office::office_cancel,
            mobile::android_save_to_downloads,
            mobile::android_share,
            mobile::android_share_text,
            mobile::android_reminders,
            mobile::android_ask_notify,
            mobile::android_view,
            mobile::android_display_name,
            mobile::android_incoming,
            mobile::android_persist,
            mobile::android_recent_copy,
            mobile::android_prune_copies,
            mobile::android_immersive,
            mobile::android_keep_awake,
            mobile::android_secure,
            mobile::android_print,
            mobile::android_tts_has,
            mobile::android_tts_speak,
            mobile::android_tts_stop,
            #[cfg(target_os = "macos")]
            print::print_window,
            mobile::android_install_apk,
            #[cfg(target_os = "android")]
            update::latest_release,
            #[cfg(target_os = "android")]
            update::android_download_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Waraq")
        .run(|_app, _event| {
            // macOS hands double-clicked and "Open With" files over as an event, not as arguments.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                use tauri::Emitter;
                for u in urls {
                    if let Ok(p) = u.to_file_path() {
                        let p = p.to_string_lossy().into_owned();
                        if p.to_lowercase().ends_with(".pdf") {
                            launch::push_pending(p);
                        }
                    }
                }
                let _ = _app.emit("open-file", ());
            }
        });
}
