package com.meetdoc.meetdoc_mobile

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object MedicationReminderScheduler {
  private const val PREFS_NAME = "meetdoc_pill_alarms"
  private const val KEY_ALARMS_JSON = "scheduled_alarms_json"
  const val CHANNEL_ID = "meetdoc_pill_reminders"
  private const val CHANNEL_NAME = "Medication Pill Reminders"
  private const val EXTRA_ALARM_ID = "alarm_id"
  private const val EXTRA_TITLE = "title"
  private const val EXTRA_BODY = "body"

  fun ensureChannel(context: Context) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return

    val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val audioAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    val channel = NotificationChannel(
      CHANNEL_ID,
      CHANNEL_NAME,
      NotificationManager.IMPORTANCE_HIGH,
    ).apply {
      description = "Scheduled pill dose alerts and sound notifications from MeetDoc prescriptions."
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 350, 180, 350)
      setSound(soundUri, audioAttrs)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  fun showPillNotification(
    context: Context,
    alarmId: Int,
    title: String,
    body: String,
  ) {
    ensureChannel(context)
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    val openIntent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val contentIntent = PendingIntent.getActivity(
      context,
      alarmId,
      openIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val notification = Notification.Builder(context, CHANNEL_ID)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setContentIntent(contentIntent)
      .setAutoCancel(true)
      .setCategory(Notification.CATEGORY_REMINDER)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setSound(soundUri)
      .build()

    manager.notify(alarmId, notification)
  }

  fun scheduleAlarms(context: Context, alarms: List<Map<String, Any?>>) {
    ensureChannel(context)
    cancelAll(context)

    val nowMs = System.currentTimeMillis()
    val saved = JSONArray()
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    for (item in alarms) {
      val id = (item["id"] as? Number)?.toInt() ?: continue
      val triggerAtMillis = (item["triggerAtMillis"] as? Number)?.toLong() ?: continue
      val title = (item["title"] as? String)?.takeIf { it.isNotBlank() } ?: "Pill Reminder"
      val body = (item["body"] as? String)?.takeIf { it.isNotBlank() } ?: "Time to take your prescribed pill."

      if (triggerAtMillis <= nowMs) continue

      scheduleSingleAlarm(alarmManager, context, id, triggerAtMillis, title, body)

      val obj = JSONObject()
      obj.put("id", id)
      obj.put("triggerAtMillis", triggerAtMillis)
      obj.put("title", title)
      obj.put("body", body)
      saved.put(obj)
    }

    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_ALARMS_JSON, saved.toString())
      .apply()
  }

  fun rescheduleStoredAlarms(context: Context) {
    ensureChannel(context)
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_ALARMS_JSON, null) ?: return
    val nowMs = System.currentTimeMillis()
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    try {
      val arr = JSONArray(raw)
      for (i in 0 until arr.length()) {
        val obj = arr.getJSONObject(i)
        val id = obj.optInt("id", -1)
        val triggerAtMillis = obj.optLong("triggerAtMillis", 0L)
        val title = obj.optString("title", "Pill Reminder")
        val body = obj.optString("body", "Time to take your prescribed pill.")
        if (id > 0 && triggerAtMillis > nowMs) {
          scheduleSingleAlarm(alarmManager, context, id, triggerAtMillis, title, body)
        }
      }
    } catch (_: Exception) {
      // Ignore malformed cache
    }
  }

  fun cancelAll(context: Context) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_ALARMS_JSON, null)
    if (!raw.isNullOrBlank()) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      try {
        val arr = JSONArray(raw)
        for (i in 0 until arr.length()) {
          val id = arr.getJSONObject(i).optInt("id", -1)
          if (id > 0) {
            val intent = Intent(context, MedicationReminderReceiver::class.java)
            val pi = PendingIntent.getBroadcast(
              context,
              id,
              intent,
              PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
            )
            if (pi != null) {
              alarmManager.cancel(pi)
              pi.cancel()
            }
          }
        }
      } catch (_: Exception) {
        // Ignore cleanup errors
      }
    }
    prefs.edit().remove(KEY_ALARMS_JSON).apply()
  }

  private fun scheduleSingleAlarm(
    alarmManager: AlarmManager,
    context: Context,
    id: Int,
    triggerAtMillis: Long,
    title: String,
    body: String,
  ) {
    val intent = Intent(context, MedicationReminderReceiver::class.java).apply {
      putExtra(EXTRA_ALARM_ID, id)
      putExtra(EXTRA_TITLE, title)
      putExtra(EXTRA_BODY, body)
    }
    val pendingIntent = PendingIntent.getBroadcast(
      context,
      id,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      alarmManager.canScheduleExactAlarms()
    } else {
      true
    }

    if (canExact) {
      try {
        alarmManager.setExactAndAllowWhileIdle(
          AlarmManager.RTC_WAKEUP,
          triggerAtMillis,
          pendingIntent,
        )
        return
      } catch (_: SecurityException) {
        // Fall through to inexact alarm
      }
    }
    alarmManager.setAndAllowWhileIdle(
      AlarmManager.RTC_WAKEUP,
      triggerAtMillis,
      pendingIntent,
    )
  }
}

class MedicationReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val alarmId = intent.getIntExtra("alarm_id", (System.currentTimeMillis() % 100000).toInt())
    val title = intent.getStringExtra("title") ?: "Pill Reminder"
    val body = intent.getStringExtra("body") ?: "Time to take your prescribed medication."
    MedicationReminderScheduler.showPillNotification(context, alarmId, title, body)
  }
}

class MedicationBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
      MedicationReminderScheduler.rescheduleStoredAlarms(context)
    }
  }
}
