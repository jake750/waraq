package com.jake750.waraq

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PdfPrinter
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import android.view.WindowManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.JSArray
import app.tauri.plugin.Plugin
import java.io.File
import java.io.FileInputStream

/** Android-only services for Waraq: saving outputs to Downloads, sharing, file names, HTML → PDF printing. */
@TauriPlugin(permissions = [Permission(strings = ["android.permission.POST_NOTIFICATIONS"], alias = "notify")])
class WaraqPlugin(private val activity: Activity) : Plugin(activity) {

  private var page: WebView? = null

  override fun load(webView: WebView) {
    super.load(webView)
    page = webView
    // The WebView never zooms the whole app (some tablets ignore the page's viewport setting and
    // stayed zoomed, blurred and stuck): the reader and editor zoom pages themselves.
    webView.settings.setSupportZoom(false)
    webView.settings.builtInZoomControls = false
    webView.settings.displayZoomControls = false
  }

  /** MainActivity has queued the intent's files (IncomingFiles) before this runs. */
  override fun onNewIntent(intent: Intent) = tellPage()

  override fun onResume(activity: AppCompatActivity) = tellPage()

  /** Tells the page to take the waiting files; before it has loaded, its own first take finds them. */
  private fun tellPage() {
    if (IncomingFiles.isEmpty()) return
    page?.post { page?.evaluateJavascript("window.dispatchEvent(new Event('waraq-incoming'))", null) }
  }

  /** Takes (and clears) the files waiting to be opened. */
  @Command
  fun incoming(invoke: Invoke) {
    val (uris, view, shortcut) = IncomingFiles.take()
    val list = JSArray()
    uris.forEach { list.put(it) }
    val result = JSObject()
    result.put("uris", list)
    result.put("view", view)
    if (shortcut != null) result.put("shortcut", shortcut)
    IncomingFiles.takeNote()?.let { result.put("note", it) }
    invoke.resolve(result)
  }

  /**
   * Keeps a file reopenable from Recent after a restart. A persistable grant is kept when the
   * provider offers one; otherwise (the file picker's GET_CONTENT, "Open with", "Share") the grant
   * dies with the app, so a private copy is kept instead (the newest RECENT_COPIES only).
   */
  @Command
  fun persist(invoke: Invoke) {
    val raw = invoke.getArgs().getString("uri") ?: return invoke.reject("missing uri")
    val uri = Uri.parse(raw)
    try {
      activity.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      return invoke.resolve()
    } catch (e: Exception) {
      // Not persistable: fall through to the private copy.
    }
    Thread {
      try {
        val dir = File(activity.filesDir, "recent").apply { mkdirs() }
        val dest = File(dir, copyName(raw))
        val tmp = File(dir, dest.name + ".part")
        activity.contentResolver.openInputStream(uri)!!.use { input ->
          tmp.outputStream().use { out ->
            val buf = ByteArray(64 * 1024)
            var total = 0L
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              total += n
              if (total > MAX_COPY_BYTES) throw IllegalStateException("too big")
              out.write(buf, 0, n)
            }
          }
        }
        if (!tmp.renameTo(dest)) { dest.delete(); tmp.renameTo(dest) }
        dir.listFiles()?.filter { it.name.endsWith(".part") && it != tmp }?.forEach { it.delete() }
        dir.listFiles()?.filter { !it.name.endsWith(".part") }?.sortedByDescending { it.lastModified() }
          ?.drop(RECENT_COPIES)?.forEach { it.delete() }
      } catch (e: Exception) {
        File(File(activity.filesDir, "recent"), copyName(raw) + ".part").delete()
      }
    }.start()
    invoke.resolve()
  }

  /** The private copy of a Recent file whose access has expired, if one was kept. */
  @Command
  fun recentCopy(invoke: Invoke) {
    val raw = invoke.getArgs().getString("uri") ?: return invoke.reject("missing uri")
    val f = File(File(activity.filesDir, "recent"), copyName(raw))
    val result = JSObject()
    if (f.isFile) {
      f.setLastModified(System.currentTimeMillis())
      result.put("path", f.absolutePath)
    }
    invoke.resolve(result)
  }

  /**
   * Deletes the private copies of files that left Recent (the page sends the Recent URIs at start):
   * a document the user removed from the list does not stay on the device.
   */
  @Command
  fun pruneCopies(invoke: Invoke) {
    val keep = invoke.getArgs().getJSONArray("keep")
    val names = (0 until keep.length()).map { copyName(keep.getString(it)) }.toSet()
    Thread {
      File(activity.filesDir, "recent").listFiles()
        ?.filter { !it.name.endsWith(".part") && it.name !in names }
        ?.forEach { it.delete() }
    }.start()
    invoke.resolve()
  }

  private fun copyName(uri: String): String =
    java.security.MessageDigest.getInstance("SHA-256").digest(uri.toByteArray())
      .joinToString("") { "%02x".format(it) }.take(32)

  private companion object {
    /** Same limit as the Windows print path (print.rs). */
    const val PRINT_TIMEOUT_MS = 90_000L
    const val RECENT_COPIES = 20 // as many as Recent lists (RECENT_MAX)
    const val MAX_COPY_BYTES = 200L * 1024 * 1024
  }

  /** Copies a finished file (app cache) into Downloads/Waraq as a new entry. Never overwrites. */
  @Command
  fun saveToDownloads(invoke: Invoke) {
    val args = invoke.getArgs()
    val path = args.getString("path") ?: return invoke.reject("missing path")
    val name = args.getString("name") ?: File(path).name
    val mime = args.getString("mime") ?: "application/octet-stream"
    try {
      val src = File(path)
      val resolver = activity.contentResolver
      val result = JSObject()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, name) // MediaStore adds " (1)" itself if taken
          put(MediaStore.Downloads.MIME_TYPE, mime)
          put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Waraq")
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: return invoke.reject("write-failed")
        try {
          resolver.openOutputStream(uri)!!.use { out -> FileInputStream(src).use { it.copyTo(out) } }
          values.clear()
          values.put(MediaStore.Downloads.IS_PENDING, 0)
          resolver.update(uri, values, null, null)
        } catch (e: Exception) {
          resolver.delete(uri, null, null) // no half-written outputs
          throw e
        }
        result.put("uri", uri.toString())
        result.put("label", "Download/Waraq/" + (queryName(uri) ?: name))
      } else {
        // Android 9 and older: the app's own external files folder (no storage permission needed).
        val dir = File(activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Waraq").apply { mkdirs() }
        var target = File(dir, name)
        var n = 2
        val dot = name.lastIndexOf('.')
        while (target.exists()) {
          target = File(dir, if (dot > 0) "${name.substring(0, dot)} ($n)${name.substring(dot)}" else "$name ($n)")
          n++
        }
        src.copyTo(target)
        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", target)
        result.put("uri", uri.toString())
        result.put("label", target.absolutePath)
      }
      src.delete()
      invoke.resolve(result)
    } catch (e: Exception) {
      invoke.reject("write-failed", e)
    }
  }

  /** Opens the system share sheet for a saved output. */
  @Command
  fun share(invoke: Invoke) {
    val args = invoke.getArgs()
    val uri = Uri.parse(args.getString("uri") ?: return invoke.reject("missing uri"))
    val mime = args.getString("mime") ?: "application/octet-stream"
    val send = Intent(Intent.ACTION_SEND).apply {
      type = mime
      putExtra(Intent.EXTRA_STREAM, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    // A device with nothing to share to (or a locked-down profile) throws instead of showing an empty sheet.
    try {
      activity.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("no-app", e)
    }
  }

  /** Opens the system share sheet for words (a note's text). */
  @Command
  fun shareText(invoke: Invoke) {
    val args = invoke.getArgs()
    val send = Intent(Intent.ACTION_SEND).apply {
      type = "text/plain"
      putExtra(Intent.EXTRA_TEXT, args.getString("text") ?: "")
      args.getString("title")?.let { putExtra(Intent.EXTRA_SUBJECT, it) }
    }
    try {
      activity.startActivity(Intent.createChooser(send, null))
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("no-app", e)
    }
  }

  /** The notes' reminders, all of them: each gets an alarm that rings with the app closed. */
  @Command
  fun reminders(invoke: Invoke) {
    Reminders.replace(activity.applicationContext, invoke.getArgs().getJSONArray("due"))
    invoke.resolve()
  }

  /** Asks to show notifications (Android 13+ has a permission for it). */
  @Command
  fun askNotify(invoke: Invoke) {
    if (Build.VERSION.SDK_INT < 33 || getPermissionState("notify") == PermissionState.GRANTED) return notifyAnswered(invoke)
    requestPermissionForAlias("notify", invoke, "notifyAnswered")
  }

  @PermissionCallback
  fun notifyAnswered(invoke: Invoke) {
    invoke.resolve(JSObject().put("ok", androidx.core.app.NotificationManagerCompat.from(activity).areNotificationsEnabled()))
  }

  /** Opens the system installer on a downloaded update (the same signing key is required to install over this app). */
  @Command
  fun installApk(invoke: Invoke) {
    val path = invoke.getArgs().getString("path") ?: return invoke.reject("missing path")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
      try {
        activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
      } catch (e: Exception) {
        /* no such settings screen on this device: the "permission" answer still explains what to do */
      }
      return invoke.reject("permission")
    }
    try {
      val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", File(path))
      activity.startActivity(
        Intent(Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      )
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("install", e)
    }
  }

  /** Opens a saved output in another app (a PDF reader, Word, …). */
  @Command
  fun view(invoke: Invoke) {
    val args = invoke.getArgs()
    val uri = Uri.parse(args.getString("uri") ?: return invoke.reject("missing uri"))
    val mime = args.getString("mime") ?: "application/octet-stream"
    try {
      activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("no-app", e)
    }
  }

  /** Keeps the screen on while the app reads aloud, scrolls by itself or converts. */
  @Command
  fun keepAwake(invoke: Invoke) {
    val on = invoke.getArgs().getBoolean("on", false)
    activity.runOnUiThread {
      if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      invoke.resolve()
    }
  }

  /**
   * Keeps the window out of screenshots, screen recordings and the recent-apps preview (which the
   * system saves to disk) while a password-protected file is open.
   */
  @Command
  fun secure(invoke: Invoke) {
    val on = invoke.getArgs().getBoolean("on", false)
    activity.runOnUiThread {
      if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      invoke.resolve()
    }
  }

  /** Hides (or brings back) the status and navigation bars for full-screen reading. */
  @Command
  fun immersive(invoke: Invoke) {
    val on = invoke.getArgs().getBoolean("on", false)
    activity.runOnUiThread {
      val c = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      if (on) {
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        c.hide(WindowInsetsCompat.Type.systemBars())
      } else {
        c.show(WindowInsetsCompat.Type.systemBars())
      }
      invoke.resolve()
    }
  }

  /** The real file name behind a content:// URI (pickers often hand out opaque ids). */
  @Command
  fun displayName(invoke: Invoke) {
    val uri = Uri.parse(invoke.getArgs().getString("uri") ?: return invoke.reject("missing uri"))
    val result = JSObject()
    result.put("name", queryName(uri))
    // Some providers (Drive, WhatsApp, Downloads) give names without an extension: the type tells the format.
    result.put("mime", try { activity.contentResolver.getType(uri) } catch (e: Exception) { null })
    invoke.resolve(result)
  }

  private fun queryName(uri: Uri): String? = try {
    activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
      if (c.moveToFirst()) c.getString(0) else null
    }
  } catch (e: Exception) {
    null
  }

  /** Prints an HTML file to a PDF file with the system WebView (correct Arabic shaping, real text). */
  /** Opens the system print screen for a PDF (a content:// URI), as it is. */
  @Command
  fun printPdf(invoke: Invoke) {
    val args = invoke.getArgs()
    val src = args.getString("uri") ?: return invoke.reject("bad-input")
    val name = args.getString("name") ?: "Waraq"
    // Content URIs only (checked in mobile.rs too): a raw path would read the app's own private files.
    if (!src.startsWith("content://")) return invoke.reject("bad-input")
    val uri = Uri.parse(src)
    activity.runOnUiThread {
      try {
        val pm = activity.getSystemService(android.content.Context.PRINT_SERVICE) as PrintManager
        pm.print(name, PdfFileAdapter(uri, name), null)
        invoke.resolve()
      } catch (e: Exception) {
        invoke.reject("engine-failed")
      }
    }
  }

  // ---- Read aloud: the system's TextToSpeech (Android's WebView has no speechSynthesis). ----

  private var tts: TextToSpeech? = null
  private var ttsReady = false
  /** Calls waiting for the engine to start. */
  private val ttsWaiting = mutableListOf<() -> Unit>()
  /** The piece being spoken, answered when it has been said or stopped. */
  private var speaking: Pair<String, Invoke>? = null

  private fun withTts(then: () -> Unit) {
    if (ttsReady) return then()
    ttsWaiting.add(then)
    if (tts != null) return
    tts = TextToSpeech(activity) { status ->
      ttsReady = status == TextToSpeech.SUCCESS
      tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(id: String?) {}
        override fun onDone(id: String?) = finishPiece(id, null)
        @Deprecated("Deprecated in Java")
        override fun onError(id: String?) = finishPiece(id, "engine-failed")
        override fun onError(id: String?, code: Int) = finishPiece(id, "engine-failed")
        override fun onStop(id: String?, interrupted: Boolean) = finishPiece(id, "cancelled")
      })
      val waiting = ttsWaiting.toList()
      ttsWaiting.clear()
      waiting.forEach { it() }
    }
  }

  private fun finishPiece(id: String?, error: String?) {
    val cur = speaking ?: return
    if (cur.first != id) return
    speaking = null
    if (error == null) cur.second.resolve() else cur.second.reject(error)
  }

  private fun locale(lang: String) = if (lang == "ar") Locale("ar") else Locale.ENGLISH

  @Command
  fun ttsHas(invoke: Invoke) {
    val lang = invoke.getArgs().getString("lang") ?: "ar"
    withTts {
      val ok = ttsReady && (tts?.isLanguageAvailable(locale(lang)) ?: -2) >= TextToSpeech.LANG_AVAILABLE
      invoke.resolve(JSObject().put("ok", ok))
    }
  }

  @Command
  fun ttsSpeak(invoke: Invoke) {
    val args = invoke.getArgs()
    val text = args.getString("text") ?: return invoke.reject("bad-input")
    val lang = args.getString("lang") ?: "ar"
    // Set before every piece, so a speed changed in the reader applies from the next paragraph on.
    val rate = args.optDouble("rate", 1.0).toFloat().coerceIn(0.5f, 2.0f)
    withTts {
      val engine = tts
      if (!ttsReady || engine == null) return@withTts invoke.reject("engine-failed")
      speaking?.second?.reject("cancelled")
      val id = "w" + System.nanoTime()
      speaking = id to invoke
      engine.language = locale(lang)
      engine.setSpeechRate(rate)
      if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) finishPiece(id, "engine-failed")
    }
  }

  @Command
  fun ttsStop(invoke: Invoke) {
    val cur = speaking
    speaking = null
    tts?.stop()
    cur?.second?.reject("cancelled")
    invoke.resolve()
  }

  /** Hands the print service the PDF's own bytes: the printer gets the file exactly as it is. */
  private inner class PdfFileAdapter(private val uri: Uri, private val name: String) : PrintDocumentAdapter() {
    override fun onLayout(old: PrintAttributes?, new: PrintAttributes?, cancel: CancellationSignal?, cb: LayoutResultCallback, extras: Bundle?) {
      if (cancel?.isCanceled == true) return cb.onLayoutCancelled()
      cb.onLayoutFinished(PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), true)
    }

    override fun onWrite(pages: Array<out PageRange>?, dest: ParcelFileDescriptor, cancel: CancellationSignal?, cb: WriteResultCallback) {
      Thread {
        try {
          activity.contentResolver.openInputStream(uri)!!.use { input ->
            java.io.FileOutputStream(dest.fileDescriptor).use { input.copyTo(it) }
          }
          if (cancel?.isCanceled == true) cb.onWriteCancelled() else cb.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
        } catch (e: Exception) {
          cb.onWriteFailed(e.message)
        }
      }.start()
    }
  }

  @Command
  fun htmlToPdf(invoke: Invoke) {
    val args = invoke.getArgs()
    val htmlPath = args.getString("htmlPath") ?: return invoke.reject("bad-input")
    val outPath = args.getString("outPath") ?: return invoke.reject("bad-input")
    val paper = when (args.getString("size")) {
      "Letter" -> PrintAttributes.MediaSize.NA_LETTER
      "Legal" -> PrintAttributes.MediaSize.NA_LEGAL
      "A5" -> PrintAttributes.MediaSize.ISO_A5
      "A3" -> PrintAttributes.MediaSize.ISO_A3
      "B4" -> PrintAttributes.MediaSize.ISO_B4
      "B5" -> PrintAttributes.MediaSize.ISO_B5
      "Tabloid" -> PrintAttributes.MediaSize("waraq_tabloid", "Tabloid", 11000, 17000)
      "Statement" -> PrintAttributes.MediaSize("waraq_statement", "Statement", 5500, 8500)
      "Executive" -> PrintAttributes.MediaSize("waraq_executive", "Executive", 7250, 10500)
      "Folio" -> PrintAttributes.MediaSize("waraq_folio", "Folio", 8500, 13000)
      else -> PrintAttributes.MediaSize.ISO_A4
    }
    val landscape = args.getBoolean("landscape", false)
    // The page is read off the calling thread; a missing or unreadable file is bad input, not a crash.
    Thread {
      val html = try {
        File(htmlPath).readText()
      } catch (e: Exception) {
        return@Thread invoke.reject("bad-input")
      }
      activity.runOnUiThread { printHtml(invoke, html, File(outPath), paper, landscape) }
    }.start()
  }

  /** Lays the page out in an offscreen WebView and prints it to `out`. Settles `invoke` exactly once. */
  private fun printHtml(invoke: Invoke, html: String, out: File, paper: PrintAttributes.MediaSize, landscape: Boolean) {
    val wv = WebView(activity)
    val settled = java.util.concurrent.atomic.AtomicBoolean(false)
    val cancel = android.os.CancellationSignal()
    val handler = android.os.Handler(android.os.Looper.getMainLooper())
    fun settle(ok: Boolean, err: String?) {
      if (!settled.compareAndSet(false, true)) return
      handler.removeCallbacksAndMessages(null)
      activity.runOnUiThread { wv.destroy() }
      if (ok) invoke.resolve() else invoke.reject(err ?: "engine-failed")
    }
    // A page that never finishes loading, or a print adapter that never calls back, ends here.
    handler.postDelayed({
      cancel.cancel()
      out.delete()
      settle(false, "timeout")
    }, PRINT_TIMEOUT_MS)
    // No network and no other content: the converted HTML is self-contained (see sanitize.ts).
    wv.settings.javaScriptEnabled = false
    wv.settings.allowFileAccess = false
    wv.settings.allowContentAccess = false
    wv.settings.blockNetworkLoads = true
    wv.webViewClient = object : WebViewClient() {
      private var started = false
      override fun onPageFinished(view: WebView, url: String?) {
        if (started) return
        started = true
        try {
          val media = if (landscape) paper.asLandscape() else paper
          val attrs = PrintAttributes.Builder()
            .setMediaSize(media)
            .setResolution(PrintAttributes.Resolution("pdf", "pdf", 300, 300))
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS) // margins come from the page's @page CSS
            .build()
          val adapter = view.createPrintDocumentAdapter("waraq")
          PdfPrinter(attrs).print(adapter, out, cancel) { ok, err -> settle(ok, err) }
        } catch (e: Exception) {
          out.delete()
          settle(false, "engine-failed")
        }
      }
    }
    wv.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
  }

}
