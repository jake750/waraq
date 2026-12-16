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
    let size = if opts.size == crate::print::PaperSize::Letter { "Letter" } else { "A4" };
    let _: Value = call(
        app,
        "htmlToPdf",
        serde_json::json!({ "htmlPath": html_path, "outPath": out_path, "size": size, "landscape": opts.landscape }),
    )
    .await?;
    Ok(())
}

/// Opens the system print screen for a PDF (a content:// URI or a path in the app's files).
#[tauri::command]
pub async fn android_print(app: tauri::AppHandle, uri: String, name: String) -> Result<(), String> {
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

/// Moves a finished file from the app cache into Downloads/Waraq.
#[tauri::command]
pub async fn android_save_to_downloads(app: tauri::AppHandle, path: String, name: String, mime: String) -> Result<Saved, String> {
    call(&app, "saveToDownloads", serde_json::json!({ "path": path, "name": name, "mime": mime })).await
}

/// Hands a downloaded APK to the system installer. Fails with "permission" (after opening the
/// "install unknown apps" setting) until the user allows Waraq to install updates.
#[tauri::command]
pub async fn android_install_apk(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let _: Value = call(&app, "installApk", serde_json::json!({ "path": path })).await?;
    Ok(())
}

#[tauri::command]
pub async fn android_share(app: tauri::AppHandle, uri: String, mime: String) -> Result<(), String> {
    let _: Value = call(&app, "share", serde_json::json!({ "uri": uri, "mime": mime })).await?;
    Ok(())
}

#[tauri::command]
pub async fn android_view(app: tauri::AppHandle, uri: String, mime: String) -> Result<(), String> {
    let _: Value = call(&app, "view", serde_json::json!({ "uri": uri, "mime": mime })).await?;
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
}

/// Files another app asked us to open or shared with us, not yet handled.
#[tauri::command]
pub async fn android_incoming(app: tauri::AppHandle) -> Result<Incoming, String> {
    call(&app, "incoming", serde_json::json!({})).await
}

#[tauri::command]
pub async fn android_persist(app: tauri::AppHandle, uri: String) -> Result<(), String> {
    let _: Value = call(&app, "persist", serde_json::json!({ "uri": uri })).await?;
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
