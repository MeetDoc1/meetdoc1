package com.meetdoc.meetdoc_mobile

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.provider.Settings
import android.view.PixelCopy
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.ByteArrayOutputStream
import kotlin.math.max

class MainActivity : FlutterActivity() {
  private var pendingPermissionResult: MethodChannel.Result? = null
  private val callPermissionRequestCode = 9201

  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "meetdoc/permissions")
      .setMethodCallHandler { call, result ->
        when (call.method) {
          "requestCallPermissions" -> handleRequestCallPermissions(result)
          "openAppSettings" -> {
            try {
              val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", packageName, null)
              }
              startActivity(intent)
              result.success(true)
            } catch (_: Exception) {
              result.success(false)
            }
          }
          else -> result.notImplemented()
        }
      }

    MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "meetdoc/call_snapshot")
      .setMethodCallHandler { call, result ->
        if (call.method == "setDoctorScreenProtection") {
          val enabled = call.argument<Boolean>("enabled") ?: false
          runOnUiThread {
            try {
              if (enabled) {
                window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
              } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
              }
              result.success(true)
            } catch (e: Exception) {
              result.error("SECURE_FLAG_FAILED", e.message, null)
            }
          }
          return@setMethodCallHandler
        }
        if (call.method == "renderJpgSnapshot") {
          try {
            val elapsedLabel = call.argument<String>("elapsedLabel") ?: "00:00"
            val timestampLabel = call.argument<String>("timestampLabel") ?: ""
            val capturedByRole = call.argument<String>("capturedByRole") ?: "patient"
            val doctorLabel = call.argument<String>("doctorLabel") ?: ""
            val remoteFramePng = call.argument<ByteArray>("remoteFramePng")
            val secondaryRemoteFramePng = call.argument<ByteArray>("secondaryRemoteFramePng")
            val localFramePng = call.argument<ByteArray>("localFramePng")
            val captureWindowFallback = call.argument<Boolean>("captureWindowFallback") ?: true
            val preferWindowCapture = call.argument<Boolean>("preferWindowCapture") ?: false

            val renderOnWorker = { winBmp: Bitmap?, fromWindow: Boolean ->
              Thread {
                var remoteBmp: Bitmap? = null
                var secondaryRemoteBmp: Bitmap? = null
                var localBmp: Bitmap? = null
                try {
                  if (!fromWindow) {
                    remoteBmp = remoteFramePng?.let {
                      BitmapFactory.decodeByteArray(it, 0, it.size)
                    }?.takeIf { isValidVideoBitmap(it) }
                    secondaryRemoteBmp = secondaryRemoteFramePng?.let {
                      BitmapFactory.decodeByteArray(it, 0, it.size)
                    }?.takeIf { isValidVideoBitmap(it) }
                    localBmp = localFramePng?.let {
                      BitmapFactory.decodeByteArray(it, 0, it.size)
                    }?.takeIf { isValidVideoBitmap(it) }
                  }

                  val safeWinBmp = if (fromWindow && winBmp != null && isValidVideoBitmap(winBmp)) {
                    winBmp
                  } else {
                    null
                  }

                  val jpgBytes = renderSnapshotJpg(
                    elapsedLabel = elapsedLabel,
                    timestampLabel = timestampLabel,
                    capturedByRole = capturedByRole,
                    doctorLabel = doctorLabel,
                    remoteBmp = if (fromWindow) safeWinBmp else remoteBmp,
                    secondaryRemoteBmp = if (fromWindow) null else secondaryRemoteBmp,
                    localBmp = if (fromWindow) null else localBmp,
                    capturedFromWindow = fromWindow && safeWinBmp != null,
                  )
                  mainHandlerPost { result.success(jpgBytes) }
                } catch (e: Exception) {
                  mainHandlerPost { result.error("SNAPSHOT_FAILED", e.message, null) }
                } finally {
                  winBmp?.recycle()
                  remoteBmp?.recycle()
                  secondaryRemoteBmp?.recycle()
                  localBmp?.recycle()
                }
              }.start()
            }

            val hasAnyTrackBytes =
              (remoteFramePng != null && remoteFramePng.isNotEmpty()) ||
                (secondaryRemoteFramePng != null && secondaryRemoteFramePng.isNotEmpty()) ||
                (localFramePng != null && localFramePng.isNotEmpty())

            if (preferWindowCapture || (captureWindowFallback && !hasAnyTrackBytes)) {
              captureCurrentWindowBitmapAsync { winBmp ->
                if (winBmp != null) {
                  renderOnWorker(winBmp, true)
                } else {
                  renderOnWorker(null, false)
                }
              }
            } else {
              renderOnWorker(null, false)
            }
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

  private fun handleRequestCallPermissions(result: MethodChannel.Result) {
    val camGranted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.CAMERA,
    ) == PackageManager.PERMISSION_GRANTED
    val micGranted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.RECORD_AUDIO,
    ) == PackageManager.PERMISSION_GRANTED

    val toRequest = mutableListOf<String>()
    if (!camGranted) toRequest.add(Manifest.permission.CAMERA)
    if (!micGranted) toRequest.add(Manifest.permission.RECORD_AUDIO)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val btGranted = ContextCompat.checkSelfPermission(
        this,
        Manifest.permission.BLUETOOTH_CONNECT,
      ) == PackageManager.PERMISSION_GRANTED
      if (!btGranted) toRequest.add(Manifest.permission.BLUETOOTH_CONNECT)
    }

    if (toRequest.isEmpty() || (camGranted && micGranted)) {
      result.success(
        mapOf(
          "camera" to camGranted,
          "microphone" to micGranted,
          "permanentlyDenied" to false,
        ),
      )
      return
    }

    pendingPermissionResult?.let { prev ->
      prev.success(
        mapOf(
          "camera" to camGranted,
          "microphone" to micGranted,
          "permanentlyDenied" to false,
        ),
      )
    }
    pendingPermissionResult = result
    ActivityCompat.requestPermissions(this, toRequest.toTypedArray(), callPermissionRequestCode)
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<out String>,
    grantResults: IntArray,
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode != callPermissionRequestCode) return
    val callback = pendingPermissionResult ?: return
    pendingPermissionResult = null

    val camGranted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.CAMERA,
    ) == PackageManager.PERMISSION_GRANTED
    val micGranted = ContextCompat.checkSelfPermission(
      this,
      Manifest.permission.RECORD_AUDIO,
    ) == PackageManager.PERMISSION_GRANTED
    val camPermDenied = !camGranted &&
      !ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.CAMERA)
    val micPermDenied = !micGranted &&
      !ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.RECORD_AUDIO)

    callback.success(
      mapOf(
        "camera" to camGranted,
        "microphone" to micGranted,
        "permanentlyDenied" to (camPermDenied || micPermDenied),
      ),
    )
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

  private fun mainHandlerPost(block: () -> Unit) {
    Handler(Looper.getMainLooper()).post(block)
  }

  /**
   * Non-blocking PixelCopy capture running its callback on a background HandlerThread
   * so we never deadlock Android's Main Thread (which MethodChannel runs on).
   */
  private fun captureCurrentWindowBitmapAsync(onComplete: (Bitmap?) -> Unit) {
    val activeWindow = window
    val decor = activeWindow?.decorView
    if (activeWindow == null || decor == null || decor.width <= 0 || decor.height <= 0) {
      onComplete(null)
      return
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      onComplete(null)
      return
    }

    // Scale down to keep GPU copy tiny & fast on high-DPI phones (avoids 10MB+ stalls).
    val rawW = decor.width
    val rawH = decor.height
    val maxSide = max(rawW, rawH).toFloat()
    val scale = if (maxSide > 960f) 960f / maxSide else 1f
    val targetW = (rawW * scale).toInt().coerceAtLeast(1)
    val targetH = (rawH * scale).toInt().coerceAtLeast(1)
    val bmp = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
    val workerThread = HandlerThread("MeetDocPixelCopy").apply { start() }
    val workerHandler = Handler(workerThread.looper)
    val mainHandler = Handler(Looper.getMainLooper())
    val finished = java.util.concurrent.atomic.AtomicBoolean(false)

    val timeoutRunnable = Runnable {
      if (finished.compareAndSet(false, true)) {
        // Do NOT recycle `bmp` here while PixelCopy may still write to it;
        // let PixelCopy's own callback recycle it safely once completed.
        onComplete(null)
      }
    }
    mainHandler.postDelayed(timeoutRunnable, 2800L)

    try {
      PixelCopy.request(
        activeWindow,
        bmp,
        { copyResult ->
          mainHandler.removeCallbacks(timeoutRunnable)
          if (!finished.compareAndSet(false, true)) {
            bmp.recycle()
            workerThread.quitSafely()
            return@request
          }
          workerThread.quitSafely()
          mainHandler.post {
            if (copyResult == PixelCopy.SUCCESS) {
              onComplete(bmp)
            } else {
              bmp.recycle()
              onComplete(null)
            }
          }
        },
        workerHandler,
      )
    } catch (_: Exception) {
      mainHandler.removeCallbacks(timeoutRunnable)
      if (finished.compareAndSet(false, true)) {
        workerThread.quitSafely()
        bmp.recycle()
        onComplete(null)
      }
    }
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

  /**
   * Samples a grid of pixels to reject solid-black / blank / corrupted frames
   * (e.g., uninitialized WebRTC SurfaceView overlays).
   */
  private fun isValidVideoBitmap(bmp: Bitmap): Boolean {
    val w = bmp.width
    val h = bmp.height
    if (w < 16 || h < 16 || bmp.isRecycled) return false
    var sumLuma = 0.0
    var sumSq = 0.0
    var samples = 0
    val stepX = max(1, w / 16)
    val stepY = max(1, h / 12)
    var y = stepY / 2
    while (y < h) {
      var x = stepX / 2
      while (x < w) {
        val px = bmp.getPixel(x, y)
        val luma = 0.299 * Color.red(px) + 0.587 * Color.green(px) + 0.114 * Color.blue(px)
        sumLuma += luma
        sumSq += luma * luma
        samples++
        x += stepX
      }
      y += stepY
    }
    if (samples == 0) return false
    val mean = sumLuma / samples
    val variance = (sumSq / samples) - (mean * mean)
    // Reject pitch-black frames and flat solid-color placeholders while
    // allowing dimly lit rooms / evening calls.
    return mean > 3.0 && variance > 6.0
  }

  private fun drawTimeBadge(
    canvas: Canvas,
    elapsedLabel: String,
    timestampLabel: String,
    doctorLabel: String,
    height: Int,
  ) {
    val cleanDoctor = doctorLabel.trim()
    val label = if (cleanDoctor.isNotEmpty()) {
      "$elapsedLabel · $timestampLabel · $cleanDoctor"
    } else {
      "$elapsedLabel · $timestampLabel"
    }
    val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#F8FAFC")
      textSize = 14f
      typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
    }
    val maxPillW = (canvas.width - 36f).coerceAtLeast(220f)
    val measuredW = textPaint.measureText(label)
    val pillW = (measuredW + 40f).coerceIn(190f, maxPillW)
    val pillH = 30f
    val x = 18f
    val y = height - 48f
    val pillRect = RectF(x, y, x + pillW, y + pillH)
    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(185, 2, 6, 23) }
    val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 1.5f
      color = Color.argb(75, 255, 255, 255)
    }
    canvas.drawRoundRect(pillRect, 8f, 8f, bgPaint)
    canvas.drawRoundRect(pillRect, 8f, 8f, borderPaint)

    val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#EF4444")
    }
    canvas.drawCircle(x + 14f, y + 15f, 4.5f, dotPaint)
    canvas.drawText(label, x + 26f, y + 20f, textPaint)
  }

  private fun drawPipBitmap(canvas: Canvas, src: Bitmap, width: Int) {
    val pipW = 240f
    val pipH = 148f
    val pipRect = RectF(width - pipW - 18f, 18f, width - 18f, 18f + pipH)
    val pipBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(145, 255, 255, 255)
      style = Paint.Style.STROKE
      strokeWidth = 2.5f
    }
    canvas.save()
    val pipPath = android.graphics.Path().apply {
      addRoundRect(pipRect, 12f, 12f, android.graphics.Path.Direction.CW)
    }
    canvas.clipPath(pipPath)
    drawBitmapCover(canvas, src, pipRect)
    canvas.restore()
    canvas.drawRoundRect(pipRect, 12f, 12f, pipBorder)
  }

  /**
   * Renders a clean JPEG screenshot of the live video call faces, prioritizing
   * the DOCTOR as the enlarged full-bleed stream whenever available:
   * - Doctor captures: Doctor (local) main + Patient (remote) corner PiP
   * - Patient captures: Doctor (remote) main + Patient (local) corner PiP
   * - Admin captures: Doctor (remote) main + Patient (secondary remote) corner PiP
   * Returns null if no valid non-black video/window bitmap was captured.
   */
  private fun renderSnapshotJpg(
    elapsedLabel: String,
    timestampLabel: String,
    capturedByRole: String = "patient",
    doctorLabel: String = "",
    remoteBmp: Bitmap? = null,
    secondaryRemoteBmp: Bitmap? = null,
    localBmp: Bitmap? = null,
    capturedFromWindow: Boolean = false,
  ): ByteArray? {
    val mainBmp: Bitmap?
    val pipBmp: Bitmap?

    if (capturedFromWindow && remoteBmp != null) {
      mainBmp = remoteBmp
      pipBmp = null
    } else if (capturedByRole == "doctor") {
      // Prioritize Doctor's own camera feed as the main proof image.
      if (localBmp != null) {
        mainBmp = localBmp
        pipBmp = remoteBmp ?: secondaryRemoteBmp
      } else if (remoteBmp != null) {
        mainBmp = remoteBmp
        pipBmp = secondaryRemoteBmp
      } else {
        mainBmp = secondaryRemoteBmp
        pipBmp = null
      }
    } else if (remoteBmp != null) {
      // For patient and admin captures, remoteBmp is the Doctor stream.
      mainBmp = remoteBmp
      pipBmp = secondaryRemoteBmp ?: localBmp
    } else if (secondaryRemoteBmp != null) {
      mainBmp = secondaryRemoteBmp
      pipBmp = localBmp
    } else if (localBmp != null) {
      mainBmp = localBmp
      pipBmp = null
    } else {
      return null
    }

    if (mainBmp == null) {
      return null
    }

    val width = 960
    val height = 540
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)

    canvas.drawColor(Color.parseColor("#090F1D"))
    drawBitmapCover(canvas, mainBmp, RectF(0f, 0f, width.toFloat(), height.toFloat()))
    if (pipBmp != null) {
      drawPipBitmap(canvas, pipBmp, width)
    }
    drawTimeBadge(canvas, elapsedLabel, timestampLabel, doctorLabel, height)

    val out = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
    bitmap.recycle()
    return out.toByteArray()
  }
}
