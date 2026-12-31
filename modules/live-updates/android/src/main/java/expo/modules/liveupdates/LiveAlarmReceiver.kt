package expo.modules.liveupdates

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * AlarmManager 到点唤醒：不经过 JS，直接发 / 取消通知。
 * App 被从后台划掉后，上课前 30 分钟的提醒、洗衣「洗完了」都是靠它弹出来的。
 */
class LiveAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    try {
      val action = intent.getStringExtra("action") ?: "post"
      val id = intent.getIntExtra("id", 0)
      if (action == "cancel") {
        if (id != 0) LiveUpdatesManager.cancel(context, id)
        return
      }
      if (id == 0) return
      val payload = HashMap<String, Any?>()
      payload["id"] = id
      payload["title"] = intent.getStringExtra("title") ?: ""
      payload["text"] = intent.getStringExtra("text") ?: ""
      payload["shortText"] = intent.getStringExtra("shortText") ?: ""
      payload["progress"] = 0.0
      payload["indeterminate"] = false
      payload["color"] = intent.getIntExtra("color", 0)
      payload["icon"] = intent.getStringExtra("icon") ?: ""
      payload["timeoutAt"] = intent.getLongExtra("timeoutAt", 0L)
      payload["channel"] = intent.getStringExtra("channel") ?: "live"
      LiveUpdatesManager.post(context, payload)
    } catch (e: Throwable) {
      Log.w("HgtLiveUpdates", "alarm receive failed: ${e.message}")
    }
  }
}