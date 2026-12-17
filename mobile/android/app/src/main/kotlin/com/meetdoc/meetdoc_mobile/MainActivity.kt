package com.meetdoc.meetdoc_mobile

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream

class MainActivity : FlutterActivity() {
  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "meetdoc/call_snapshot")
      .setMethodCallHandler { call, result ->
        if (call.method == "renderJpgSnapshot") {
          try {
            val meetingRoomId = call.argument<String>("meetingRoomId") ?: "meetdoc"
            val appointmentRef = call.argument<String>("appointmentRef") ?: ""
            val doctorName = call.argument<String>("doctorName") ?: "Doctor"
            val patientName = call.argument<String>("patientName") ?: "Patient"
            val doctorPresent = call.argument<Boolean>("doctorPresent") ?: false
            val patientPresent = call.argument<Boolean>("patientPresent") ?: false
            val capturedByRole = call.argument<String>("capturedByRole") ?: "patient"
            val elapsedLabel = call.argument<String>("elapsedLabel") ?: "00:00"
            val timestampLabel = call.argument<String>("timestampLabel") ?: ""

            val jpgBytes = renderSnapshotJpg(
              meetingRoomId = meetingRoomId,
              appointmentRef = appointmentRef,
              doctorName = doctorName,
              patientName = patientName,
              doctorPresent = doctorPresent,
              patientPresent = patientPresent,
              capturedByRole = capturedByRole,
              elapsedLabel = elapsedLabel,
              timestampLabel = timestampLabel,
            )
            result.success(jpgBytes)
          } catch (e: Exception) {
            result.error("SNAPSHOT_FAILED", e.message, null)
          }
        } else {
          result.notImplemented()
        }
      }

    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "meetdoc/medicine_reminders")
      .setMethodCallHandler { call, result ->
        when (call.method) {
          "requestPermission" -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
              ) == PackageManager.PERMISSION_GRANTED
              if (!granted) {
                ActivityCompat.requestPermissions(
                  this,
                  arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                  9105,
                )
              }
              result.success(granted)
            } else {
              result.success(true)
            }
          }
          "syncDailyReminders" -> {
            MedicineReminderReceiver.cancelAllAlarms(this)
            val schedules = call.argument<List<Map<String, Any?>>>("schedules") ?: emptyList()
            for (item in schedules) {
              val code = (item["requestCode"] as? Number)?.toInt() ?: continue
              val hour = (item["hour"] as? Number)?.toInt() ?: continue
              val minute = (item["minute"] as? Number)?.toInt() ?: continue
              val title = item["title"] as? String ?: "Medicine Reminder"
              val body = item["body"] as? String ?: "Time to take your prescribed medicine."
              MedicineReminderReceiver.scheduleDailyAlarm(
                context = this,
                requestCode = code,
                hour = hour,
                minute = minute,
                title = title,
                body = body,
              )
            }
            result.success(null)
          }
          "showImmediateReminder" -> {
            val id = (call.argument<Number>("id"))?.toInt() ?: 9110
            val title = call.argument<String>("title") ?: "Medicine Reminder"
            val body = call.argument<String>("body") ?: "Time to take your prescribed medicine."
            MedicineReminderReceiver.showNotification(this, id, title, body)
            result.success(null)
          }
          "cancelAllReminders" -> {
            MedicineReminderReceiver.cancelAllAlarms(this)
            result.success(null)
          }
          else -> result.notImplemented()
        }
      }
  }

  private fun renderSnapshotJpg(
    meetingRoomId: String,
    appointmentRef: String,
    doctorName: String,
    patientName: String,
    doctorPresent: Boolean,
    patientPresent: Boolean,
    capturedByRole: String,
    elapsedLabel: String,
    timestampLabel: String,
  ): ByteArray {
    val width = 960
    val height = 540
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    bgPaint.shader = LinearGradient(
      0f,
      0f,
      width.toFloat(),
      height.toFloat(),
      Color.parseColor("#0B1426"),
      Color.parseColor("#172554"),
      Shader.TileMode.CLAMP,
    )
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)

    val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(185, 15, 23, 42)
    }
    val cardBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 2f
      color = Color.argb(65, 148, 163, 184)
    }
    val outerRect = RectF(44f, 40f, width - 44f, 420f)
    canvas.drawRoundRect(outerRect, 20f, 20f, cardPaint)
    canvas.drawRoundRect(outerRect, 20f, 20f, cardBorder)

    val headerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#38BDF8")
      textSize = 18f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    canvas.drawText("MEETDOC MOBILE JITSI CALL ATTENDANCE SNAPSHOT", 74f, 84f, headerPaint)

    val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = 28f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val titlePrefix = if (appointmentRef.isNotEmpty()) "$appointmentRef · " else ""
    canvas.drawText("${titlePrefix}Room: $meetingRoomId", 74f, 128f, titlePaint)

    drawPresenceCard(
      canvas = canvas,
      left = 74f,
      top = 166f,
      right = 464f,
      bottom = 308f,
      present = doctorPresent,
      name = doctorName,
      subtitle = "Attending Physician",
    )

    drawPresenceCard(
      canvas = canvas,
      left = 496f,
      top = 166f,
      right = 886f,
      bottom = 308f,
      present = patientPresent,
      name = patientName,
      subtitle = "Registered Patient",
    )

    val notePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#CBD5E1")
      textSize = 16f
    }
    canvas.drawText(
      "Captured on mobile (${capturedByRole.uppercase()}) · 7-day compliance retention",
      74f,
      360f,
      notePaint,
    )

    val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(225, 2, 6, 23)
    }
    canvas.drawRect(0f, height - 86f, width.toFloat(), height.toFloat(), barPaint)

    val recPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#DC2626")
    }
    canvas.drawRoundRect(RectF(24f, height - 64f, 174f, height - 24f), 10f, 10f, recPaint)

    val recTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = 17f
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
    }
    canvas.drawText("● REC $elapsedLabel", 38f, height - 38f, recTextPaint)

    val barTitlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = 16f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    canvas.drawText("${titlePrefix}Room: $meetingRoomId", 192f, height - 49f, barTitlePaint)

    val presentSummary = when {
      doctorPresent && patientPresent -> "Doctor ($doctorName) & Patient ($patientName)"
      doctorPresent -> "Doctor only ($doctorName)"
      patientPresent -> "Patient only ($patientName)"
      else -> "Call Session Active"
    }
    val barSubPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#93C5FD")
      textSize = 14f
    }
    canvas.drawText("Present: $presentSummary · $timestampLabel", 192f, height - 25f, barSubPaint)

    val out = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
    bitmap.recycle()
    return out.toByteArray()
  }

  private fun drawPresenceCard(
    canvas: Canvas,
    left: Float,
    top: Float,
    right: Float,
    bottom: Float,
    present: Boolean,
    name: String,
    subtitle: String,
  ) {
    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (present) Color.argb(42, 22, 163, 74) else Color.argb(42, 100, 116, 139)
    }
    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 2f
      color = if (present) Color.argb(150, 74, 222, 128) else Color.argb(80, 148, 163, 184)
    }
    val rect = RectF(left, top, right, bottom)
    canvas.drawRoundRect(rect, 14f, 14f, fill)
    canvas.drawRoundRect(rect, 14f, 14f, stroke)

    val badgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (present) Color.parseColor("#86EFAC") else Color.parseColor("#CBD5E1")
      textSize = 14f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    canvas.drawText(
      if (present) "● PRESENT IN CALL" else "○ NOT IN CALL YET",
      left + 22f,
      top + 36f,
      badgePaint,
    )

    val namePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = 22f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    canvas.drawText(name, left + 22f, top + 76f, namePaint)

    val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#94A3B8")
      textSize = 14f
    }
    canvas.drawText(subtitle, left + 22f, top + 108f, subPaint)
  }
}
