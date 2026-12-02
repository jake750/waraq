package com.jake750.waraq

import android.content.Intent
import android.net.Uri

/**
 * Files handed to us by another app ("Open with", "Share") that the page hasn't taken yet. Kept
 * outside the plugin: an intent can arrive before the plugin exists (Android restoring a killed
 * activity calls onNewIntent right after onCreate), and it must not be lost.
 */
object IncomingFiles {
  private const val QUEUED = "com.jake750.waraq.QUEUED"
  private var uris: List<String> = emptyList()
  private var view = false

  /** Queues an intent's files. The newest request replaces one that was never taken. */
  @Synchronized
  fun offer(intent: Intent?) {
    if (intent == null || intent.getBooleanExtra(QUEUED, false)) return
    val found = urisOf(intent).map { it.toString() }
    if (found.isEmpty()) return
    intent.putExtra(QUEUED, true) // a recreated activity gets the same intent again
    uris = found
    view = intent.action == Intent.ACTION_VIEW
  }

  @Synchronized
  fun isEmpty() = uris.isEmpty()

  @Synchronized
  fun take(): Pair<List<String>, Boolean> {
    val out = Pair(uris, view)
    uris = emptyList()
    return out
  }

  private fun urisOf(intent: Intent): List<Uri> {
    @Suppress("DEPRECATION")
    val main: List<Uri> = when (intent.action) {
      Intent.ACTION_VIEW -> listOfNotNull(intent.data)
      Intent.ACTION_SEND -> listOfNotNull(intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri)
      Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: emptyList()
      else -> return emptyList()
    }
    if (main.isNotEmpty()) return main
    // Some apps put the file only in the clip data.
    val clip = intent.clipData ?: return emptyList()
    return (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
  }
}
