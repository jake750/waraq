package com.jake750.waraq

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Reminders of notes: one alarm each, kept in the app's own preferences so they can be set again
 * after a restart of the phone or an update. The page sends the whole list whenever it changes.
 */
object Reminders {
  const val NOTE = "com.jake750.waraq.note"
  private const val RING = "com.jake750.waraq.RING"
  private const val CHANNEL = "reminders"
  private const val MAX = 200

  private fun prefs(c: Context) = c.getSharedPreferences("reminders", Context.MODE_PRIVATE)
  private fun load(c: Context): JSONArray = try {
    JSONArray(prefs(c).getString("due", "[]"))
  } catch (e: Exception) {
    JSONArray()
  }

  private fun each(list: JSONArray, f: (JSONObject) -> Unit) {
    for (i in 0 until minOf(list.length(), MAX)) list.optJSONObject(i)?.let(f)
  }

  /** Replaces every alarm with this list. */
  fun replace(c: Context, due: JSONArray) {
    each(load(c)) { alarms(c).cancel(ring(c, it.optString("id"))) }
    // What is already past in a new list was never waiting to ring.
    prefs(c).edit().putString("due", due.toString()).putLong("rung", System.currentTimeMillis()).apply()
    setAll(c)
  }

  /** Sets the alarms of the kept list; one missed while the phone was off rings now. */
  fun setAll(c: Context) {
    val now = System.currentTimeMillis()
    val rung = prefs(c).getLong("rung", now)
    each(load(c)) {
      val at = it.optLong("at")
      val next = if (at > now) at else after(at, it.optString("repeat"), now)
      if (next != null) set(c, it.optString("id"), next)
      val missed = if (at > rung) at else after(at, it.optString("repeat"), rung)
      if (missed != null && missed <= now) show(c, it)
    }
    prefs(c).edit().putLong("rung", now).apply()
  }

  fun rang(c: Context, id: String) {
    val now = System.currentTimeMillis()
    each(load(c)) {
      if (it.optString("id") != id) return@each
      show(c, it)
      after(it.optLong("at"), it.optString("repeat"), now)?.let { next -> set(c, id, next) }
    }
    prefs(c).edit().putLong("rung", now).apply()
  }

  /** The turn after `now` of a repeating reminder (the same rule as nextTime in notes/time.ts). */
  fun after(at: Long, repeat: String, now: Long): Long? {
    val field = when (repeat) {
      "day" -> Calendar.DAY_OF_MONTH
      "week" -> Calendar.WEEK_OF_YEAR
      "month" -> Calendar.MONTH
      else -> return null
    }
    var i = 0
    var t = at
    while (t <= now) {
      i++
      // From the first time each turn, so the 31st comes back after a short month.
      t = Calendar.getInstance().apply { timeInMillis = at; add(field, i) }.timeInMillis
    }
    return t
  }

  private fun alarms(c: Context) = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  private fun ring(c: Context, id: String): PendingIntent =
    PendingIntent.getBroadcast(c, 0, Intent(c, ReminderReceiver::class.java).setAction(RING).setData(Uri.parse("note:" + Uri.encode(id))).putExtra(NOTE, id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  private fun set(c: Context, id: String, at: Long) {
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms(c).canScheduleExactAlarms()
    try {
      if (exact) alarms(c).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring(c, id))
      else alarms(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring(c, id))
    } catch (e: SecurityException) {
      alarms(c).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring(c, id))
    }
  }

  private fun show(c: Context, due: JSONObject) {
    if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return
    val id = due.optString("id")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(
        NotificationChannel(CHANNEL, c.getString(R.string.reminders), NotificationManager.IMPORTANCE_HIGH)
      )
    }
    val open = PendingIntent.getActivity(
      c, 0,
      Intent(c, MainActivity::class.java).setAction(NOTE).setData(Uri.parse("note:" + Uri.encode(id))).putExtra(NOTE, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val n = NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(R.drawable.ic_reminder)
      .setContentTitle(due.optString("title").ifBlank { c.getString(R.string.reminder) })
      .setContentText(c.getString(R.string.reminder_open))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE) // a lock screen that hides content hides the title
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    try {
      NotificationManagerCompat.from(c).notify(id, 1, n)
    } catch (e: SecurityException) {
      /* the permission was taken back */
    }
  }
}

class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(c: Context, intent: Intent) {
    val id = intent.getStringExtra(Reminders.NOTE)
    if (id != null) Reminders.rang(c, id) else Reminders.setAll(c) // the phone started, or the app was updated
  }
}
