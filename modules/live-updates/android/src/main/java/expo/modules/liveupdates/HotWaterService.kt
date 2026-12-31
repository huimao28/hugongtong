package expo.modules.liveupdates

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log

/**
 * 洗澡期间的前台服务：把进程稳住，并且**自己在原生里每 15 秒按 startedAt 重算「已用 X 分钟 / 已用 X分」**。
 *
 * 为什么不在 JS 里算：App 退到后台后 JS 定时器会被系统（尤其国产 ROM）冻住，
 * 之前「已用 1 分」会一直卡着，要重新打开 App 才更新。
 * 常驻通知就是「正在用水」那张卡（id 4102），和 JS 推的是同一条。
 */
class HotWaterService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var ticker: Runnable? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val id = intent?.getIntExtra("id", 0) ?: 0
    if (id == 0) {
      stopSelf()
      return START_NOT_STICKY
    }
    val startedAt = intent?.getLongExtra("startedAt", 0L) ?: 0L
    val title = intent?.getStringExtra("title") ?: "正在用水"
    val baseText = intent?.getStringExtra("text") ?: ""
    val color = intent?.getIntExtra("color", 0) ?: 0
    val icon = intent?.getStringExtra("icon") ?: "shower"
    val timeoutAt = intent?.getLongExtra("timeoutAt", 0L) ?: 0L

    try {
      val payload = HashMap<String, Any?>()
      payload["id"] = id
      payload["title"] = title
      payload["text"] = baseText
      payload["shortText"] = intent?.getStringExtra("shortText") ?: ""
      payload["progress"] = 0.0
      payload["indeterminate"] = true
      payload["color"] = color
      payload["icon"] = icon
      payload["timeoutAt"] = timeoutAt
      payload["channel"] = "live"

      val notification = LiveUpdatesManager.buildNotification(this, payload)
      if (notification == null) {
        stopSelf()
        return START_NOT_STICKY
      }
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
      } else {
        startForeground(id, notification)
      }
    } catch (e: Throwable) {
      Log.w(TAG, "start hot water foreground failed: ${e.message}")
      stopSelf()
      return START_NOT_STICKY
    }

    // 「已用 3 分钟 · 余额 ¥12.50」里「 · 」后面的部分（余额）原样保留
    val suffix = if (baseText.contains(" · ")) baseText.substringAfter(" · ") else ""
    if (startedAt > 0L) {
      startTicker(id, title, startedAt, suffix, color, icon, timeoutAt)
    } else {
      stopTicker()
    }
    return START_STICKY
  }

  override fun onDestroy() {
    stopTicker()
    super.onDestroy()
  }

  private fun startTicker(
    id: Int,
    title: String,
    startedAt: Long,
    suffix: String,
    color: Int,
    icon: String,
    timeoutAt: Long,
  ) {
    stopTicker()
    val runnable = object : Runnable {
      private var lastText = ""

      override fun run() {
        try {
          val elapsed = System.currentTimeMillis() - startedAt
          if (elapsed < 0L) {
            handler.postDelayed(this, TICK_MS)
            return
          }
          val text = "已用 " + formatElapsedLong(elapsed) + if (suffix.isNotEmpty()) " · $suffix" else ""
          val shortText = "已用 " + formatElapsedShort(elapsed)
          if (text != lastText) {
            lastText = text
            val payload = HashMap<String, Any?>()
            payload["id"] = id
            payload["title"] = title
            payload["text"] = text
            payload["shortText"] = shortText
            payload["progress"] = 0.0
            payload["indeterminate"] = true
            payload["color"] = color
            payload["icon"] = icon
            payload["timeoutAt"] = timeoutAt
            payload["channel"] = "live"
            val notification = LiveUpdatesManager.buildNotification(this@HotWaterService, payload)
            if (notification != null) {
              val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
              nm.notify(id, notification)
            }
          }
        } catch (e: Throwable) {
          Log.w(TAG, "hot water tick failed: ${e.message}")
        }
        handler.postDelayed(this, TICK_MS)
      }
    }
    ticker = runnable
    handler.postDelayed(runnable, TICK_MS)
  }

  private fun stopTicker() {
    ticker?.let { handler.removeCallbacks(it) }
    ticker = null
  }

  companion object {
    private const val TAG = "HgtLiveUpdates"
    private const val TICK_MS = 15_000L

    /** 与 JS 的 formatRemain 一致：不满 1 分钟不算（30 秒 = 0 分钟，1 分 3 秒 = 1 分钟） */
    private fun formatElapsedLong(ms: Long): String {
      val totalMinutes = if (ms > 0L) ms / 60000L else 0L
      if (totalMinutes >= 60L) {
        val hours = totalMinutes / 60L
        val minutes = totalMinutes % 60L
        return if (minutes > 0L) "$hours 小时 $minutes 分" else "$hours 小时"
      }
      return "$totalMinutes 分钟"
    }

    /** 与 JS 的 formatShort 一致（状态栏胶囊右侧那行字） */
    private fun formatElapsedShort(ms: Long): String {
      val totalMinutes = if (ms > 0L) ms / 60000L else 0L
      if (totalMinutes >= 60L) {
        val hours = totalMinutes / 60L
        val minutes = totalMinutes % 60L
        return if (minutes > 0L) "${hours}时${minutes}分" else "${hours}时"
      }
      return "${totalMinutes}分"
    }
  }
}