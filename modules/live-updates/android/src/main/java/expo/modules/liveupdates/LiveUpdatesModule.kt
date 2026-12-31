package expo.modules.liveupdates

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/**
 * 实时动态：Android 16（API 36）Live Updates（Notification.ProgressStyle）的常驻进度通知。
 *
 * - Android 16+：状态栏胶囊（setShortCriticalText）+ 支持提升为「进行中」（setRequestPromotedOngoing）。
 *   不再设 ProgressStyle —— 所以通知卡片 / 流体云展开后底下没有那条进度条。
 * - Android 16 以下：自动降级为普通常驻通知（setColor 染色，没有进度条）。
 * - 通知内容完全由 JS 侧算好后传入（id / 标题 / 文案 / 进度 / 颜色 / 过期时间），
 *   这里只负责发通知、更新通知、取消通知，不做业务判断。
 */
class LiveUpdatesModule : Module() {
  private val context: Context
    get() = appContext.reactContext
      ?: throw IllegalStateException("React context is not available")

  override fun definition() = ModuleDefinition {
    Name("LiveUpdates")

    Function("isSupported") { LiveUpdatesManager.isSupported() }

    Function("getStatus") { LiveUpdatesManager.status(context) }

    AsyncFunction("post") { payload: Map<String, Any?> ->
      LiveUpdatesManager.post(context, payload)
    }

    AsyncFunction("cancel") { id: Int ->
      LiveUpdatesManager.cancel(context, id)
    }

    AsyncFunction("cancelAll") {
      LiveUpdatesManager.cancelAll(context)
    }

    AsyncFunction("openPromotionSettings") {
      LiveUpdatesManager.openPromotionSettings(context)
    }

    AsyncFunction("scheduleAlarms") { json: String ->
      LiveUpdatesManager.scheduleAlarms(context, json)
    }

    Function("canScheduleExactAlarms") { LiveUpdatesManager.canScheduleExact(context) }

    AsyncFunction("openExactAlarmSettings") {
      LiveUpdatesManager.openExactAlarmSettings(context)
    }

    AsyncFunction("startHotWaterService") { json: String ->
      LiveUpdatesManager.startHotWaterService(context, json)
    }

    AsyncFunction("stopHotWaterService") {
      LiveUpdatesManager.stopHotWaterService(context)
    }

    AsyncFunction("scheduleTestAlarm") { seconds: Int ->
      LiveUpdatesManager.scheduleTestAlarm(context, seconds)
    }
  }
}

internal object LiveUpdatesManager {
  private const val TAG = "HgtLiveUpdates"
  private const val CHANNEL_ID = "hgt_live_updates_v1"
  private const val DONE_CHANNEL_ID = "hgt_live_done_v1"
  private const val TEST_ID = 4199
  private const val TEST_CODE = 9999
  private const val DEFAULT_ACCENT = 0xFF4F6EF7.toInt()

  /** 真实任务的固定通知 id：上课 / 热水 / 洗衣 */
  val LIVE_IDS = intArrayOf(4101, 4102, 4103)

  /** 「试一下」预览的固定通知 id */
  val PREVIEW_IDS = intArrayOf(4201, 4202, 4203)

  fun isSupported(): Boolean = Build.VERSION.SDK_INT >= 36

  /**
   * 打开系统里本应用的「实时动态 / 流体云」权限页，让用户点一下开关（第三方应用没有权限直接改这个开关）。
   * 依次尝试：API 37 的 APP_NOTIFICATION_PROMOTION_SETTINGS -> 应用通知设置 -> 应用详情页。
   */
  fun openPromotionSettings(context: Context): Boolean {
    val pkg = context.packageName
    val candidates = mutableListOf<Intent>()
    if (Build.VERSION.SDK_INT >= 37) {
      candidates += Intent(Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS)
        .putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
    }
    candidates += Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
      .putExtra(Settings.EXTRA_APP_PACKAGE, pkg)
    candidates += Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null))
    for (intent in candidates) {
      try {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        return true
      } catch (e: Throwable) {
        Log.w(TAG, "open settings failed: ${e.message}")
      }
    }
    return false
  }

  // ------------------------------------------------------------ 后台闹钟

  private const val ALARM_PREFS = "hgt.live.alarms.v1"
  private const val ALARM_CODES_KEY = "codes"
  private const val ALARM_CODE_BASE = 9100

  /** 精确闹钟权限（Android 12+ 的「闹钟和提醒」）；没有就用不精确的 setAndAllowWhileIdle 兜底 */
  fun canScheduleExact(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 31) return true
    return try {
      val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      am.canScheduleExactAlarms()
    } catch (e: Throwable) {
      false
    }
  }

  fun openExactAlarmSettings(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 31) return false
    return try {
      val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
        .setData(Uri.parse("package:" + context.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (e: Throwable) {
      Log.w(TAG, "open exact alarm settings failed: ${e.message}")
      false
    }
  }

  /**
   * App 被关掉后靠 AlarmManager 定点唤醒 LiveAlarmReceiver 直接发通知（不经过 JS）。
   * 每次调用先撤掉上一次排的所有闹钟，再按新的清单重排。
   */
  fun scheduleAlarms(context: Context, json: String): Int {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val prefs = context.getSharedPreferences(ALARM_PREFS, Context.MODE_PRIVATE)

    val old = prefs.getStringSet(ALARM_CODES_KEY, emptySet()) ?: emptySet()
    for (code in old) {
      try {
        val pi = PendingIntent.getBroadcast(
          context,
          code.toInt(),
          Intent(context, LiveAlarmReceiver::class.java),
          PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        )
        if (pi != null) {
          am.cancel(pi)
          pi.cancel()
        }
      } catch (_: Throwable) {
      }
    }

    val events = try {
      JSONArray(json)
    } catch (e: Throwable) {
      Log.w(TAG, "bad alarm json: ${e.message}")
      JSONArray()
    }

    val exact = canScheduleExact(context)
    val now = System.currentTimeMillis()
    val codes = mutableSetOf<String>()
    var scheduled = 0
    var index = 0

    for (i in 0 until events.length()) {
      val event = events.optJSONObject(i) ?: continue
      val at = event.optLong("at", 0L)
      if (at <= now + 1000L) continue
      val code = ALARM_CODE_BASE + index
      index += 1

      val intent = Intent(context, LiveAlarmReceiver::class.java).apply {
        putExtra("action", event.optString("action", "post"))
        putExtra("id", event.optInt("id", 0))
        putExtra("title", event.optString("title", ""))
        putExtra("text", event.optString("text", ""))
        putExtra("shortText", event.optString("shortText", ""))
        putExtra("color", event.optInt("color", 0))
        putExtra("icon", event.optString("icon", ""))
        putExtra("timeoutAt", event.optLong("timeoutAt", 0L))
      }
      val pi = PendingIntent.getBroadcast(
        context,
        code,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      try {
        if (exact) {
          am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        } else {
          am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        }
        codes.add(code.toString())
        scheduled += 1
      } catch (e: Throwable) {
        Log.w(TAG, "schedule alarm failed: ${e.message}")
      }
    }

    prefs.edit().putStringSet(ALARM_CODES_KEY, codes).apply()
    return scheduled
  }

  private fun manager(context: Context): NotificationManager =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** 通知卡片里用的大图标（桌面上的 App 图标）；小图标按场景另选 */
  private fun appIcon(context: Context): Icon? = try {
    val drawable = context.packageManager.getApplicationIcon(context.packageName)
    val size = 192
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, size, size)
    drawable.draw(canvas)
    Icon.createWithBitmap(bitmap)
  } catch (e: Throwable) {
    Log.w(TAG, "app icon failed: ${e.message}")
    null
  }

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = manager(context)
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "实时动态",
      NotificationManager.IMPORTANCE_DEFAULT,
    ).apply {
      description = "上课、热水供应与洗衣的常驻进度"
      setShowBadge(false)
      enableVibration(false)
      setSound(null, null)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    nm.createNotificationChannel(channel)
  }

  /** 完成提醒 / 测试提醒用的响铃渠道 */
  private fun ensureDoneChannel(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = manager(context)
    if (nm.getNotificationChannel(DONE_CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      DONE_CHANNEL_ID,
      "完成提醒",
      NotificationManager.IMPORTANCE_HIGH,
    ).apply {
      description = "洗衣结束、测试提醒"
      enableVibration(true)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    nm.createNotificationChannel(channel)
  }

  fun status(context: Context): Map<String, Any?> {
    val nm = manager(context)
    return mapOf(
      "supported" to isSupported(),
      "sdkInt" to Build.VERSION.SDK_INT,
      "notificationsEnabled" to nm.areNotificationsEnabled(),
      "canPromote" to if (Build.VERSION.SDK_INT >= 36) Api36.canPostPromoted(nm) else false,
    )
  }

  fun post(context: Context, payload: Map<String, Any?>): Boolean {
    val id = (payload["id"] as? Number)?.toInt() ?: return false
    val notification = buildNotification(context, payload) ?: return false
    return try {
      manager(context).notify(id, notification)
      true
    } catch (e: Throwable) {
      Log.w(TAG, "post failed: ${e.message}")
      false
    }
  }

  /**
   * 拼一条通知。
   * channel = "live"：实时动态（状态栏胶囊 / 可提升为进行中；不放 ProgressStyle，所以卡片底下没有进度条）；
   * channel = "done"：完成提醒（普通通知，响铃）。
   */
  fun buildNotification(context: Context, payload: Map<String, Any?>): Notification? {
    val title = payload["title"] as? String ?: ""
    val text = payload["text"] as? String ?: ""
    val shortText = payload["shortText"] as? String ?: ""
    val colorValue = (payload["color"] as? Number)?.toInt()
    val accent = colorValue?.let {
      Color.rgb((it shr 16) and 0xFF, (it shr 8) and 0xFF, it and 0xFF)
    } ?: DEFAULT_ACCENT
    val timeoutAt = (payload["timeoutAt"] as? Number)?.toLong() ?: 0L
    val channel = payload["channel"] as? String ?: "live"

    val nm = manager(context)
    if (!nm.areNotificationsEnabled()) return null

    val appIcon = appIcon(context)
    val kindIcon = when (payload["icon"] as? String) {
      "class" -> R.drawable.ic_live_class
      "shower" -> R.drawable.ic_live_water
      "laundry" -> R.drawable.ic_live_laundry
      else -> 0
    }
    val smallIcon =
      if (kindIcon != 0) Icon.createWithResource(context, kindIcon)
      else appIcon ?: Icon.createWithResource(context, R.drawable.ic_live_notify)

    if (channel == "done") {
      ensureDoneChannel(context)
      val done: Notification.Builder =
        if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, DONE_CHANNEL_ID)
        else Notification.Builder(context)
      done
        .setSmallIcon(smallIcon)
        .setContentTitle(title)
        .setContentText(text)
        .setAutoCancel(true)
        .setVisibility(Notification.VISIBILITY_PUBLIC)
      if (appIcon != null) done.setLargeIcon(appIcon)
      appPendingIntent(context)?.let { done.setContentIntent(it) }
      return done.build()
    }

    ensureChannel(context)
    val builder: Notification.Builder =
      if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL_ID)
      else Notification.Builder(context)

    builder
      .setSmallIcon(smallIcon)
      .setContentTitle(title)
      .setContentText(text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setAutoCancel(false)
      .setVisibility(Notification.VISIBILITY_PUBLIC)

    if (appIcon != null) builder.setLargeIcon(appIcon)
    appPendingIntent(context)?.let { builder.setContentIntent(it) }

    if (Build.VERSION.SDK_INT >= 36) {
      // 不设 ProgressStyle：状态栏胶囊 / 流体云照常出，通知卡片底下那条进度条就没有了
      if (shortText.isNotEmpty()) Api36.setShortCriticalText(builder, shortText)
      Api36.requestPromoted(builder)
    } else {
      builder.setColor(accent)
    }

    if (Build.VERSION.SDK_INT >= 26 && timeoutAt > 0L) {
      val delay = timeoutAt - System.currentTimeMillis()
      if (delay > 0L) builder.setTimeoutAfter(delay)
    }

    return builder.build()
  }

  fun cancel(context: Context, id: Int) {
    try {
      manager(context).cancel(id)
    } catch (e: Throwable) {
      Log.w(TAG, "cancel failed: ${e.message}")
    }
  }

  fun cancelAll(context: Context) {
    val nm = manager(context)
    for (id in LIVE_IDS) {
      try {
        nm.cancel(id)
      } catch (_: Throwable) {
      }
    }
    for (id in PREVIEW_IDS) {
      try {
        nm.cancel(id)
      } catch (_: Throwable) {
      }
    }
  }

  /**
   * 测试：seconds 秒后由 AlarmManager 弹一条通知（用来验证划掉后台还能不能弹）。
   * 返回 2 = 精确闹钟已排上（准时）；1 = 没给「闹钟和提醒」权限，只能排不精确的（会被系统拖到 1~2 分钟后）；0 = 排失败。
   */
  fun scheduleTestAlarm(context: Context, seconds: Int): Int {
    return try {
      val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val at = System.currentTimeMillis() + seconds.coerceIn(1, 3600) * 1000L
      val intent = Intent(context, LiveAlarmReceiver::class.java).apply {
        putExtra("action", "post")
        putExtra("id", TEST_ID)
        putExtra("title", "提醒测试")
        putExtra("text", "${seconds} 秒到了，后台提醒正常")
        putExtra("shortText", "测试成功")
        putExtra("channel", "live")
        putExtra("icon", "class")
        putExtra("color", DEFAULT_ACCENT)
        // 走实时动态那条线（状态栏胶囊 / 流体云），2 分钟后自己消失
        putExtra("timeoutAt", at + 2 * 60 * 1000L)
      }
      val pi = PendingIntent.getBroadcast(
        context,
        TEST_CODE,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      if (canScheduleExact(context)) {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        2
      } else {
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        1
      }
    } catch (e: Throwable) {
      Log.w(TAG, "test alarm failed: ${e.message}")
      0
    }
  }

  /** 洗浴期间的前台服务：常驻通知就是「正在用水」那张卡 */
  fun startHotWaterService(context: Context, json: String): Boolean {
    return try {
      val o = JSONObject(json)
      val intent = Intent(context, HotWaterService::class.java).apply {
        putExtra("id", o.optInt("id", LIVE_IDS[1]))
        putExtra("title", o.optString("title", "正在用水"))
        putExtra("text", o.optString("text", ""))
        putExtra("shortText", o.optString("shortText", ""))
        putExtra("color", o.optInt("color", DEFAULT_ACCENT))
        putExtra("icon", o.optString("icon", "shower"))
        putExtra("timeoutAt", o.optLong("timeoutAt", 0L))
        putExtra("startedAt", o.optLong("startedAt", 0L))
      }
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      true
    } catch (e: Throwable) {
      Log.w(TAG, "start hot water service failed: ${e.message}")
      false
    }
  }

  fun stopHotWaterService(context: Context) {
    try {
      context.stopService(Intent(context, HotWaterService::class.java))
    } catch (e: Throwable) {
      Log.w(TAG, "stop hot water service failed: ${e.message}")
    }
  }

  private fun appPendingIntent(context: Context): PendingIntent? {
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(
      context,
      0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}

/**
 * API 36 才存在的 Live Updates API 单独放一处：旧系统上不会加载这个类，
 * 避免类校验把低版本系统上的普通通知也一起带崩。
 */
private object Api36 {
  fun setShortCriticalText(builder: Notification.Builder, text: String) {
    builder.setShortCriticalText(text)
  }

  fun requestPromoted(builder: Notification.Builder) {
    builder.setRequestPromotedOngoing(true)
  }

  fun canPostPromoted(nm: NotificationManager): Boolean = nm.canPostPromotedNotifications()
}