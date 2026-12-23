package com.meetdoc.meetdoc_mobile

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import java.util.Calendar

class MedicineReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val requestCode = intent.getIntExtra("requestCode", 9100)
    val title = intent.getStringExtra("title") ?: "Medicine Reminder"
    val body = intent.getStringExtra("body") ?: "Time to take your prescribed medicine."
    val hour = intent.getIntExtra("hour", -1)
    val minute = intent.getIntExtra("minute", -1)

    showNotification(context, requestCode, title, body)

    if (hour in 0..23 && minute in 0..59) {
      scheduleDailyAlarm(
        context = context,
        requestCode = requestCode,
        hour = hour,
        minute = minute,
        title = title,
        body = body,
        forceNextDay = true,
      )
    }
  }

  companion object {
    const val CHANNEL_ID = "meetdoc_medicine_reminders"

    fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Medicine Dose Reminders",
          NotificationManager.IMPORTANCE_HIGH,
        ).apply {
          description = "Scheduled alerts for prescribed morning, noon, and night medicines"
        }
        manager.createNotificationChannel(channel)
      }
    }

    fun showNotification(context: Context, id: Int, title: String, body: String) {
      ensureChannel(context)
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val contentIntent = if (launchIntent != null) {
        PendingIntent.getActivity(
          context,
          id,
          launchIntent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
      } else {
        null
      }

      val notification = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setAutoCancel(true)
        .apply {
          if (contentIntent != null) setContentIntent(contentIntent)
        }
        .build()

      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(id, notification)
    }

    fun scheduleDailyAlarm(
      context: Context,
      requestCode: Int,
      hour: Int,
      minute: Int,
      title: String,
      body: String,
      forceNextDay: Boolean = false,
    ) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val intent = Intent(context, MedicineReminderReceiver::class.java).apply {
        putExtra("requestCode", requestCode)
        putExtra("hour", hour)
        putExtra("minute", minute)
        putExtra("title", title)
        putExtra("body", body)
      }
      val pending = PendingIntent.getBroadcast(
        context,
        requestCode,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

      val target = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, hour)
        set(Calendar.MINUTE, minute)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
        if (forceNextDay || timeInMillis <= System.currentTimeMillis()) {
          add(Calendar.DAY_OF_YEAR, 1)
        }
      }

      alarmManager.setAndAllowWhileIdle(
        AlarmManager.RTC_WAKEUP,
        target.timeInMillis,
        pending,
      )
    }

    fun cancelAllAlarms(context: Context) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      for (code in 9100..9102) {
        val intent = Intent(context, MedicineReminderReceiver::class.java)
        val pending = PendingIntent.getBroadcast(
          context,
          code,
          intent,
          PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        )
        if (pending != null) {
          alarmManager.cancel(pending)
          pending.cancel()
        }
      }
    }
  }
}
