//! Bridge to the Android Kotlin plugin (WaraqPlugin.kt). On desktop the commands report "unsupported".

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[cfg(target_os = "android")]
pub struct Native<R: Runtime>(pub tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("waraq-native")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin("com.jake750.waraq", "WaraqPlugin")?;
                _app.manage(Native(handle));
            }
            Ok(())
        })
        .build()
}

#[derive(Serialize, Deserialize, Debug)]
pub struct Saved {
    pub uri: String,
    pub label: String,
}

#[cfg(target_os = "android")]
async fn call<T: serde::de::DeserializeOwned + Send + 'static>(app: &tauri::AppHandle, method: &'static str, args: Value) -> Result<T, String> {
    use tauri::Manager;
    let handle = app.state::<Native<tauri::Wry>>().0.clone();
    tauri::async_runtime::spawn_blocking(move || handle.run_mobile_plugin::<T>(method, args))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
async fn call<T>(_app: &tauri::AppHandle, _method: &'static str, _args: Value) -> Result<T, String> {
    Err("unsupported".into())
}

#[cfg(target_os = "android")]
pub async fn html_to_pdf(app: &tauri::AppHandle, html_path: String, out_path: String, opts: crate::print::PrintOpts) -> Result<(), String> {
    use crate::print::PaperSize;
    let size = match opts.size {
        PaperSize::A4 => "A4",
        PaperSize::Letter => "Letter",
        PaperSize::A5 => "A5",
        PaperSize::Legal => "Legal",
        PaperSize::A3 => "A3",
        PaperSize::B4 => "B4",
        PaperSize::B5 => "B5",
        PaperSize::Tabloid => "Tabloid",
        PaperSize::Statement => "Statement",
        PaperSize::Executive => "Executive",
        PaperSize::Folio => "Folio",
    };
    let _: Value = call(
        app,
        "htmlToPdf",
        serde_json::json!({ "htmlPath": html_path, "outPath": out_path, "size": size, "landscape": opts.landscape }),
    )
    .await?;
    Ok(())
}

/// Opens the system print screen for a PDF behind a content:// URI (what the reader opens on Android).
#[tauri::command]
pub async fn android_print(app: tauri::AppHandle, uri: String, name: String) -> Result<(), String> {
    if !outgoing_uri_ok(&uri) {
        return Err("bad-input".into());
    }
    let _: Value = call(&app, "printPdf", serde_json::json!({ "uri": uri, "name": name })).await?;
    Ok(())
}

#[derive(Deserialize)]
struct Flag {
    ok: bool,
}

/// Whether the system's text-to-speech can speak `lang` ("ar" or "en").
#[tauri::command]
pub async fn android_tts_has(app: tauri::AppHandle, lang: String) -> Result<bool, String> {
    let r: Flag = call(&app, "ttsHas", serde_json::json!({ "lang": lang })).await?;
    Ok(r.ok)
}

/// Speaks `text`; returns once it has been said, fails with "cancelled" when stopped.
#[tauri::command]
pub async fn android_tts_speak(app: tauri::AppHandle, text: String, lang: String, rate: Option<f32>) -> Result<(), String> {
    let rate = rate.unwrap_or(1.0).clamp(0.5, 2.0);
    let _: Value = call(&app, "ttsSpeak", serde_json::json!({ "text": text, "lang": lang, "rate": rate })).await?;
    Ok(())
}

/// Stops speaking.
#[tauri::command]
pub async fn android_tts_stop(app: tauri::AppHandle) -> Result<(), String> {
    let _: Value = call(&app, "ttsStop", serde_json::json!({})).await?;
    Ok(())
}

/// Moves a finished file from the app cache into Downloads/Waraq. The plugin deletes the source
/// afterwards, so only the app's own temporary outputs (`<cache>/outputs`, see files.rs) are taken;
/// the name is made a plain file name (Android 9 and older join it to a folder path) and the MIME
/// type must look like one.
#[tauri::command]
pub async fn android_save_to_downloads(app: tauri::AppHandle, path: String, name: String, mime: String) -> Result<Saved, String> {
    use tauri::Manager;
    let outputs = app.path().app_cache_dir().map_err(|_| "write-failed")?.join("outputs");
    let path = crate::files::inside(&outputs, &path).ok_or("not-allowed")?;
    let name = crate::files::sanitize_file_name(&name);
    let args = serde_json::json!({ "path": path.to_string_lossy(), "name": name, "mime": safe_mime(&mime) });
    call(&app, "saveToDownloads", args).await
}

/// `mime` when it is a plain `type/subtype` (no parameters, nothing a MediaStore column or an
/// intent type could misread); otherwise the neutral "application/octet-stream".
pub fn safe_mime(mime: &str) -> &str {
    let token = |s: &str| !s.is_empty() && s.len() <= 100 && s.bytes().all(|c| c.is_ascii_alphanumeric() || b"!#$&-^_.+".contains(&c));
    match mime.split_once('/') {
        Some((t, s)) if token(t) && token(s) => mime,
        _ => "application/octet-stream",
    }
}

/// Launcher shortcuts (res/xml/shortcuts.xml). Any app can send our activity an intent with a
/// made-up shortcut action; only these reach the UI.
pub const SHORTCUTS: [&str; 3] = ["open", "last", "convert"];

/// A URI the app hands to another app (share, open with, print): content:// only. A `file://` URI
/// would expose a path (and crash on Android 7+); anything else is not a file.
pub fn outgoing_uri_ok(uri: &str) -> bool {
    uri.get(..10).is_some_and(|s| s.eq_ignore_ascii_case("content://")) && uri.len() > 10
}

/// Outputs are documents: "share" and "open with" never hand another app a package to install
/// (updates go through `android_install_apk`, which checks where the file came from).
pub fn is_package_mime(mime: &str) -> bool {
    mime.trim().eq_ignore_ascii_case("application/vnd.android.package-archive")
}

/// Screens showing a password-protected file are kept out of screenshots, screen recordings and the
/// recent-apps preview (which Android stores on disk).
#[tauri::command]
pub async fn android_secure(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    let _: Value = call(&app, "secure", serde_json::json!({ "on": on })).await?;
    Ok(())
}

/// A file another app hands us must come through a content provider that is not our own. A
/// `file://` URI would be read with this app's permissions (its private files included), and a URI
/// of our own FileProvider would make us re-share our own cache.
pub fn incoming_uri_ok(uri: &str) -> bool {
    let Some(rest) = uri.get(..10).filter(|s| s.eq_ignore_ascii_case("content://")).map(|_| &uri[10..]) else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("").to_ascii_lowercase();
    // userinfo@host:port forms are not real provider authorities.
    !authority.is_empty() && !authority.contains(['@', ':']) && authority != "com.jake750.waraq.fileprovider"
}

/// Hands a downloaded APK to the system installer. Fails with "permission" (after opening the
/// "install unknown apps" setting) until the user allows Waraq to install updates.
#[tauri::command]
/// Only an APK the app downloaded itself (`<cache>/updates`, see update.rs) is accepted.
pub async fn android_install_apk(app: tauri::AppHandle, path: String) -> Result<(), String> {
    use tauri::Manager;
    let updates = app.path().app_cache_dir().map_err(|_| "install")?.join("updates");
    let apk = crate::files::inside(&updates, &path)
        .filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("apk")))
        .ok_or("install")?;
    let _: Value = call(&app, "installApk", serde_json::json!({ "path": apk.to_string_lossy() })).await?;
    Ok(())
}

#[tauri::command]
pub async fn android_share(app: tauri::AppHandle, uri: String, mime: String) -> Result<(), String> {
    if !outgoing_uri_ok(&uri) || is_package_mime(&mime) {
        return Err("not-allowed".into());
    }
    let _: Value = call(&app, "share", serde_json::json!({ "uri": uri, "mime": safe_mime(&mime) })).await?;
    Ok(())
}

#[tauri::command]
pub async fn android_view(app: tauri::AppHandle, uri: String, mime: String) -> Result<(), String> {
    if !outgoing_uri_ok(&uri) || is_package_mime(&mime) {
        return Err("not-allowed".into());
    }
    let _: Value = call(&app, "view", serde_json::json!({ "uri": uri, "mime": safe_mime(&mime) })).await?;
    Ok(())
}

/// `view`: "Open with" (show it) rather than "Share".
#[derive(Deserialize, Serialize)]
pub struct Incoming {
    uris: Vec<String>,
    view: bool,
    /// A launcher shortcut that was tapped: "open", "last" or "convert".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    shortcut: Option<String>,
    /// The note whose reminder was tapped.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    note: Option<String>,
}

/// Ids of notes are letters, digits and dashes (made by the page); any app can send our activity an intent.
pub fn note_id_ok(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

#[derive(Deserialize, Serialize)]
pub struct Due {
    id: String,
    title: String,
    at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    repeat: Option<String>,
}

/// Sets the alarms of the notes' reminders (Reminders.kt); the list replaces the one before.
#[tauri::command]
pub async fn android_reminders(app: tauri::AppHandle, due: Vec<Due>) -> Result<(), String> {
    let _: Value = call(&app, "reminders", serde_json::json!({ "due": due })).await?;
    Ok(())
}

/// Asks to show notifications where a permission is needed. False: refused.
#[tauri::command]
pub async fn android_ask_notify(app: tauri::AppHandle) -> Result<bool, String> {
    let r: Flag = call(&app, "askNotify", serde_json::json!({})).await?;
    Ok(r.ok)
}

/// The system share sheet with plain words.
#[tauri::command]
pub async fn android_share_text(app: tauri::AppHandle, text: String, title: String) -> Result<(), String> {
    // An intent holds about a megabyte in all; a longer text is shared as a file.
    if text.len() > 300_000 {
        return Err("too-long".into());
    }
    let _: Value = call(&app, "shareText", serde_json::json!({ "text": text, "title": title })).await?;
    Ok(())
}

/// Files another app asked us to open or shared with us, not yet handled.
/// URIs that fail `incoming_uri_ok` are dropped here.
#[tauri::command]
pub async fn android_incoming(app: tauri::AppHandle) -> Result<Incoming, String> {
    let mut got: Incoming = call(&app, "incoming", serde_json::json!({})).await?;
    got.uris.retain(|u| incoming_uri_ok(u));
    got.shortcut = got.shortcut.filter(|s| SHORTCUTS.contains(&s.as_str()));
    got.note = got.note.filter(|n| note_id_ok(n));
    Ok(got)
}

#[tauri::command]
/// Keeps access to a file another app gave us (or a private copy of it). Our own files and `file://`
/// URIs never get a private copy (see `incoming_uri_ok`).
pub async fn android_persist(app: tauri::AppHandle, uri: String) -> Result<(), String> {
    if !incoming_uri_ok(&uri) {
        return Ok(()); // nothing to keep: Recent reopens it the way it opened now
    }
    let _: Value = call(&app, "persist", serde_json::json!({ "uri": uri })).await?;
    Ok(())
}

/// Deletes the private copies of files that are no longer in Recent (`keep`: the Recent URIs).
#[tauri::command]
pub async fn android_prune_copies(app: tauri::AppHandle, keep: Vec<String>) -> Result<(), String> {
    let _: Value = call(&app, "pruneCopies", serde_json::json!({ "keep": keep })).await?;
    Ok(())
}

#[derive(Deserialize)]
struct CopyResp {
    path: Option<String>,
}

/// The app's private copy of a Recent file whose access grant has expired, if one was kept.
#[tauri::command]
pub async fn android_recent_copy(app: tauri::AppHandle, uri: String) -> Result<Option<String>, String> {
    let r: CopyResp = call(&app, "recentCopy", serde_json::json!({ "uri": uri })).await?;
    Ok(r.path)
}

#[derive(Deserialize, Serialize)]
pub struct NameResp {
    name: Option<String>,
    mime: Option<String>,
}

/// The file's display name and MIME type (either may be missing).
#[tauri::command]
pub async fn android_display_name(app: tauri::AppHandle, uri: String) -> Result<NameResp, String> {
    call(&app, "displayName", serde_json::json!({ "uri": uri })).await
}

/// Keeps the screen on (reading aloud, auto-scroll, a long conversion): WebViews lack the Wake Lock API.
#[tauri::command]
pub async fn android_keep_awake(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    let _: Value = call(&app, "keepAwake", serde_json::json!({ "on": on })).await?;
    Ok(())
}

/// Full-screen reading: hides the system bars (on desktop the window itself goes full screen).
#[tauri::command]
pub async fn android_immersive(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    let _: Value = call(&app, "immersive", serde_json::json!({ "on": on })).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_other_apps_content_uris_come_in() {
        assert!(incoming_uri_ok("content://com.android.providers.downloads.documents/document/12"));
        assert!(incoming_uri_ok("CONTENT://media/external/file/5"));
        assert!(!incoming_uri_ok("file:///data/data/com.jake750.waraq/files/recent/x"));
        assert!(!incoming_uri_ok("file:///sdcard/a.pdf"));
        assert!(!incoming_uri_ok("content://com.jake750.waraq.fileprovider/my_cache_images/x.pdf"));
        assert!(!incoming_uri_ok("content://COM.JAKE750.WARAQ.FILEPROVIDER/x"));
        assert!(!incoming_uri_ok("content://evil@com.jake750.waraq.fileprovider/x"));
        assert!(!incoming_uri_ok("content:///x"));
        assert!(!incoming_uri_ok("http://example.com/a.pdf"));
        assert!(!incoming_uri_ok("content:/"));
        assert!(!incoming_uri_ok("مممممم"));
    }

    #[test]
    fn only_content_uris_leave_the_app() {
        assert!(outgoing_uri_ok("content://media/external/downloads/12"));
        assert!(outgoing_uri_ok("content://com.jake750.waraq.fileprovider/my_images/x.pdf"));
        assert!(!outgoing_uri_ok("file:///data/data/com.jake750.waraq/files/recent/x"));
        assert!(!outgoing_uri_ok("/data/data/com.jake750.waraq/files/x"));
        assert!(!outgoing_uri_ok("content://"));
        assert!(!outgoing_uri_ok("https://x"));
    }

    #[test]
    fn packages_are_never_shared_or_opened() {
        assert!(is_package_mime("application/vnd.android.package-archive"));
        assert!(is_package_mime(" Application/VND.android.package-archive"));
        assert!(!is_package_mime("application/pdf"));
    }

    #[test]
    fn note_ids_are_plain() {
        assert!(note_id_ok("3f0c9a52-1b7e-4c2d-9a51-0d2b8c6e7f10"));
        assert!(!note_id_ok(""));
        assert!(!note_id_ok("../x"));
        assert!(!note_id_ok(&"a".repeat(65)));
    }

    #[test]
    fn only_known_shortcuts_count() {
        assert!(SHORTCUTS.contains(&"last"));
        assert!(!SHORTCUTS.contains(&"../x"));
    }

    #[test]
    fn mime_types_must_look_like_one() {
        assert_eq!(safe_mime("application/pdf"), "application/pdf");
        assert_eq!(safe_mime("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        assert_eq!(safe_mime("text/plain; charset=x"), "application/octet-stream");
        assert_eq!(safe_mime("application/pdf\n"), "application/octet-stream");
        assert_eq!(safe_mime("pdf"), "application/octet-stream");
        assert_eq!(safe_mime("/"), "application/octet-stream");
    }
}
