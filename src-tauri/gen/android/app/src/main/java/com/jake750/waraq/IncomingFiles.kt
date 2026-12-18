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
  /** Launcher shortcuts (res/xml/shortcuts.xml) use actions named after what they do. */
  private const val SHORTCUT = "com.jake750.waraq.shortcut."
  private var uris: List<String> = emptyList()
  private var view = false
  private var shortcut: String? = null
  /** The note whose reminder was tapped. */
  private var note: String? = null

  /** Queues an intent's files. The newest request replaces one that was never taken. */
  @Synchronized
  fun offer(intent: Intent?) {
    if (intent == null || intent.getBooleanExtra(QUEUED, false)) return
    val action = intent.action ?: ""
    if (action.startsWith(SHORTCUT)) {
      intent.putExtra(QUEUED, true)
      shortcut = action.removePrefix(SHORTCUT)
      return
    }
    if (action == Reminders.NOTE) {
      intent.putExtra(QUEUED, true)
      note = intent.getStringExtra(Reminders.NOTE)
      return
    }
    val found = urisOf(intent).map { it.toString() }
    if (found.isEmpty()) return
    intent.putExtra(QUEUED, true) // a recreated activity gets the same intent again
    uris = found
    view = intent.action == Intent.ACTION_VIEW
  }

  @Synchronized
  fun isEmpty() = uris.isEmpty() && shortcut == null && note == null

  /** The files, whether to show them ("Open with"), and a launcher shortcut that was tapped. */
  @Synchronized
  fun take(): Triple<List<String>, Boolean, String?> {
    val out = Triple(uris, view, shortcut)
    uris = emptyList()
    shortcut = null
    return out
  }

  @Synchronized
  fun takeNote(): String? = note.also { note = null }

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
