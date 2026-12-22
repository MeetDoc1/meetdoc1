package com.meetdoc.meetdoc_mobile

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.max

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
            val remoteFramePng = call.argument<ByteArray>("remoteFramePng")
            val secondaryRemoteFramePng = call.argument<ByteArray>("secondaryRemoteFramePng")
            val localFramePng = call.argument<ByteArray>("localFramePng")
            val captureWindowFallback = call.argument<Boolean>("captureWindowFallback") ?: true

            var remoteBmp = remoteFramePng?.let {
              BitmapFactory.decodeByteArray(it, 0, it.size)
            }
            val secondaryRemoteBmp = secondaryRemoteFramePng?.let {
              BitmapFactory.decodeByteArray(it, 0, it.size)
            }
            val localBmp = localFramePng?.let {
              BitmapFactory.decodeByteArray(it, 0, it.size)
            }
            var capturedFromWindow = false
            if (remoteBmp == null && secondaryRemoteBmp == null && localBmp == null && captureWindowFallback) {
              remoteBmp = captureCurrentWindowBitmap()
              capturedFromWindow = remoteBmp != null
            }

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
              remoteBmp = remoteBmp,
              secondaryRemoteBmp = secondaryRemoteBmp,
              localBmp = localBmp,
              capturedFromWindow = capturedFromWindow,
            )
            remoteBmp?.recycle()
            secondaryRemoteBmp?.recycle()
            localBmp?.recycle()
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

    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "meetdoc/medication_reminders")
      .setMethodCallHandler { call, result ->
        when (call.method) {
          "syncReminders" -> {
            ensureNotificationPermission()
            @Suppress("UNCHECKED_CAST")
            val alarms = call.argument<List<Map<String, Any?>>>("alarms") ?: emptyList()
            MedicationReminderScheduler.scheduleAlarms(applicationContext, alarms)
            result.success(alarms.size)
          }
          "cancelAll" -> {
            MedicationReminderScheduler.cancelAll(applicationContext)
            result.success(true)
          }
          "triggerTestAlert" -> {
            ensureNotificationPermission()
            val title = call.argument<String>("title") ?: "MeetDoc Pill Reminder"
            val body = call.argument<String>("body") ?: "Time to take your prescribed medicine."
            MedicationReminderScheduler.showPillNotification(
              applicationContext,
              999001,
              title,
              body,
            )
            result.success(true)
          }
          else -> result.notImplemented()
        }
      }
  }

  private fun ensureNotificationPermission() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
        PackageManager.PERMISSION_GRANTED
      if (!granted) {
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4012)
      }
    }
  }

  private fun captureCurrentWindowBitmap(): Bitmap? {
    val decor = window?.decorView ?: return null
    val w = decor.width
    val h = decor.height
    if (w <= 0 || h <= 0) return null
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val latch = CountDownLatch(1)
      var ok = false
      try {
        PixelCopy.request(
          window,
          bmp,
          { copyResult ->
            ok = (copyResult == PixelCopy.SUCCESS)
            latch.countDown()
          },
          Handler(Looper.getMainLooper()),
        )
        latch.await(900, TimeUnit.MILLISECONDS)
      } catch (_: Exception) {
        ok = false
      }
      if (ok) return bmp
    }
    bmp.recycle()
    return null
  }

  private fun drawBitmapCover(canvas: Canvas, src: Bitmap, dest: RectF) {
    val dw = dest.width()
    val dh = dest.height()
    if (dw <= 0f || dh <= 0f || src.width <= 0 || src.height <= 0) return
    val scale = max(dw / src.width.toFloat(), dh / src.height.toFloat())
    val sw = (dw / scale).toInt().coerceAtLeast(1)
    val sh = (dh / scale).toInt().coerceAtLeast(1)
    val sx = ((src.width - sw) / 2).coerceAtLeast(0)
    val sy = ((src.height - sh) / 2).coerceAtLeast(0)
    val srcRect = Rect(sx, sy, (sx + sw).coerceAtMost(src.width), (sy + sh).coerceAtMost(src.height))
    canvas.drawBitmap(src, srcRect, dest, null)
  }

  private fun drawVideoNameTag(canvas: Canvas, label: String, x: Float, y: Float, active: Boolean) {
    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#F8FAFC")
      textSize = 15f
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val measuredW = textPaint.measureText(label)
    val pillW = (measuredW + 38f).coerceIn(130f, 360f)
    val pillH = 30f
    val pillRect = RectF(x, y, x + pillW, y + pillH)
    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(200, 2, 6, 23) }
    val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 1.5f
      color = Color.argb(70, 255, 255, 255)
    }
    canvas.drawRoundRect(pillRect, 15f, 15f, bgPaint)
    canvas.drawRoundRect(pillRect, 15f, 15f, borderPaint)

    val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = if (active) Color.parseColor("#4ADE80") else Color.parseColor("#94A3B8")
    }
    canvas.drawCircle(x + 15f, y + 15f, 4.5f, dotPaint)
    canvas.drawText(label, x + 26f, y + 20f, textPaint)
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
    remoteBmp: Bitmap? = null,
    secondaryRemoteBmp: Bitmap? = null,
    localBmp: Bitmap? = null,
    capturedFromWindow: Boolean = false,
  ): ByteArray {
    val width = 960
    val height = 540
    val stageBottom = height - 86f
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    val remoteLabel = when (capturedByRole) {
      "doctor" -> "$patientName (Patient)"
      else -> "$doctorName (Doctor)"
    }
    val localLabel = when (capturedByRole) {
      "doctor" -> "You · $doctorName"
      "patient" -> "You · $patientName"
      else -> "Admin Audit"
    }

    if (capturedByRole == "admin" && !capturedFromWindow && (remoteBmp != null || secondaryRemoteBmp != null)) {
      canvas.drawColor(Color.parseColor("#090F1D"))
      val halfW = width / 2f - 4f
      if (remoteBmp != null) {
        drawBitmapCover(canvas, remoteBmp, RectF(0f, 0f, halfW, stageBottom))
      }
      drawVideoNameTag(canvas, "$doctorName · Doctor", 16f, stageBottom - 46f, doctorPresent)
      if (secondaryRemoteBmp != null) {
        drawBitmapCover(canvas, secondaryRemoteBmp, RectF(width / 2f + 4f, 0f, width.toFloat(), stageBottom))
      }
      drawVideoNameTag(canvas, "$patientName · Patient", width / 2f + 20f, stageBottom - 46f, patientPresent)
    } else if (remoteBmp != null && !capturedFromWindow) {
      canvas.drawColor(Color.parseColor("#090F1D"))
      drawBitmapCover(canvas, remoteBmp, RectF(0f, 0f, width.toFloat(), stageBottom))
      drawVideoNameTag(canvas, remoteLabel, 20f, stageBottom - 46f, true)
      if (localBmp != null) {
        val pipFrame = RectF(width - 252f, 18f, width - 20f, 158f)
        val pipBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = Color.argb(120, 255, 255, 255)
          style = Paint.Style.STROKE
          strokeWidth = 2.5f
        }
        canvas.save()
        val pipPath = android.graphics.Path().apply { addRoundRect(pipFrame, 12f, 12f, android.graphics.Path.Direction.CW) }
        canvas.clipPath(pipPath)
        drawBitmapCover(canvas, localBmp, pipFrame)
        canvas.restore()
        canvas.drawRoundRect(pipFrame, 12f, 12f, pipBorder)
        drawVideoNameTag(canvas, localLabel, width - 246f, 122f, true)
      }
    } else if (localBmp != null && !capturedFromWindow) {
      canvas.drawColor(Color.parseColor("#090F1D"))
      drawBitmapCover(canvas, localBmp, RectF(0f, 0f, width.toFloat(), stageBottom))
      drawVideoNameTag(canvas, localLabel, 20f, stageBottom - 46f, true)
      drawVideoNameTag(
        canvas,
        "$remoteLabel · ${if (doctorPresent && patientPresent) "Cam Off" else "Waiting"}",
        20f,
        20f,
        if (capturedByRole == "doctor") patientPresent else doctorPresent,
      )
    } else if (remoteBmp != null && capturedFromWindow) {
      canvas.drawColor(Color.parseColor("#090F1D"))
      drawBitmapCover(canvas, remoteBmp, RectF(0f, 0f, width.toFloat(), stageBottom))
      drawVideoNameTag(canvas, "$doctorName · Doctor", 20f, stageBottom - 46f, doctorPresent)
      drawVideoNameTag(canvas, "$patientName · Patient", width - 320f, stageBottom - 46f, patientPresent)
    } else {
      val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG)
      bgPaint.shader = LinearGradient(
        0f, 0f, width.toFloat(), height.toFloat(),
        Color.parseColor("#0B1426"), Color.parseColor("#172554"), Shader.TileMode.CLAMP,
      )
      canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)

      val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(185, 15, 23, 42) }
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
      canvas.drawText("MEETDOC MOBILE VIDEO CALL ATTENDANCE SNAPSHOT", 74f, 84f, headerPaint)

      val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 28f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      }
      val titlePrefix = if (appointmentRef.isNotEmpty()) "$appointmentRef · " else ""
      canvas.drawText("${titlePrefix}Room: $meetingRoomId", 74f, 128f, titlePaint)

      drawPresenceCard(canvas, 74f, 166f, 464f, 308f, doctorPresent, doctorName, "Attending Physician")
      drawPresenceCard(canvas, 496f, 166f, 886f, 308f, patientPresent, patientName, "Registered Patient")

      val notePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#CBD5E1")
        textSize = 16f
      }
      canvas.drawText(
        "Captured on mobile (${capturedByRole.uppercase()}) · 7-day compliance retention",
        74f, 360f, notePaint,
      )
    }

    val titlePrefix = if (appointmentRef.isNotEmpty()) "$appointmentRef · " else ""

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
