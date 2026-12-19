package ru.neurodeck.plugin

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
import java.util.TimeZone
import org.json.JSONObject

class NeuroDeckReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        when (intent.action) {
            ACTION_SNOOZE_1H -> {
                nm?.cancel(REQ_CODE)
                scheduleSnooze(context, 60)
                return
            }
            ACTION_COMPLETE_FROM_NOTIF -> {
                val habitId = intent.getLongExtra(NeuroDeckWidgetProvider.EXTRA_HABIT_ID, 0L)
                if (habitId > 0L) {
                    NeuroDeckWidgetProvider.completeFromNotification(context, habitId)
                }
                nm?.cancel(REQ_CODE)
                return
            }
            NeuroDeckWidgetProvider.ACTION_COMPLETE_HABIT -> {
                val habitId = intent.getLongExtra(NeuroDeckWidgetProvider.EXTRA_HABIT_ID, 0L)
                if (habitId > 0L) {
                    NeuroDeckWidgetProvider.completeFromNotification(context, habitId)
                }
                return
            }
            NeuroDeckWidgetProvider.ACTION_MIDNIGHT_REFRESH -> {
                NeuroDeckWidgetProvider.refreshAll(context)
                return
            }
        }
        val isSnoozeFire = intent.action == ACTION_SNOOZE_FIRE
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(KEY_ENABLED, false)) return

        val en = NeuroDeckWidgetProvider.isEn(context)
        var title = prefs.getString(KEY_TITLE, "⚔ NeuroDeck") ?: "⚔ NeuroDeck"
        var body = prefs.getString(KEY_BODY, if (en) "Complete today's deeds" else "Отметь привычки дня") ?: (if (en) "Complete today's deeds" else "Отметь привычки дня")
        val hour = prefs.getInt(KEY_HOUR, 21)
        val min = prefs.getInt(KEY_MIN, 0)

        var hasRemaining = true
        // Sync live widget state: avoid stale yesterday counts OR stale "remaining" after 1-tap widget completions / honest skips
        try {
            val wRaw = synchronized(NeuroDeckWidgetProvider.STATE_LOCK) {
                val wPrefs = context.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
                wPrefs.getString(NeuroDeckWidgetProvider.KEY_STATE, null)
            }
            if (!wRaw.isNullOrBlank()) {
                val wObj = JSONObject(wRaw)
                val wDay = wObj.optString("day", "")
                val today = NeuroDeckWidgetProvider.logicalToday(context)
                if (wDay.isNotEmpty() && wDay != today) {
                    title = if (en) "⚔ NeuroDeck · New Kingdom Day" else "⚔ NeuroDeck · Новый день Королевства"
                    body = if (en) "Complete daily deeds to empower the Kingdom" else "Отметь привычки дня, чтобы усилить Королевство"
                    hasRemaining = true
                } else if (wDay == today) {
                    val total = wObj.optInt("total", 0)
                    val done = wObj.optInt("done", 0)
                    val kingdom = wObj.optString("kingdom", "")
                    if (total == 0) {
                        hasRemaining = false
                    } else if (total > 0) {
                        val left = if (wObj.has("pending")) {
                            wObj.optInt("pending", (total - done).coerceAtLeast(0)).coerceAtLeast(0)
                        } else {
                            (total - done).coerceAtLeast(0)
                        }
                        if (left == 0) {
                            hasRemaining = false
                            title = if (en) "⚔ NeuroDeck · All deeds done! ✓" else "⚔ NeuroDeck · Все дела закрыты! ✓"
                            body = if (en) (if (kingdom.isNotBlank()) "$kingdom · Strong day!" else "Great day — spend hero moves in the Kingdom")
                                else (if (kingdom.isNotBlank()) "$kingdom · Отличный день!" else "Отличный день — проверь ходы героев в Королевстве")
                        } else {
                            hasRemaining = true
                            title = if (en) "⚔ NeuroDeck · Deeds left: $left" else "⚔ NeuroDeck · Осталось дел: $left"
                            if (kingdom.isNotBlank()) body = if (en) "$kingdom · Complete today's deeds" else "$kingdom · Отметь привычки дня"
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }

        showNotification(context, title, body, hasRemaining)
        if (!isSnoozeFire) {
            scheduleNext(context, hour, min)
        }
    }

    companion object {
        const val PREFS_NAME = "neurodeck_reminders"
        const val KEY_ENABLED = "enabled"
        const val KEY_HOUR = "hour"
        const val KEY_MIN = "min"
        const val KEY_TITLE = "title"
        const val KEY_BODY = "body"
        private const val CHANNEL_ID = "neurodeck_daily_reminders"
        private const val REQ_CODE = 4401
        private const val REQ_SNOOZE = 4402
        private const val REQ_COMPLETE = 4403
        private const val REQ_SNOOZE_ALARM = 4404
        const val ACTION_SNOOZE_1H = "ru.neurodeck.action.SNOOZE_1H"
        const val ACTION_SNOOZE_FIRE = "ru.neurodeck.action.SNOOZE_FIRE"
        const val ACTION_COMPLETE_FROM_NOTIF = "ru.neurodeck.action.COMPLETE_FROM_NOTIF"

        fun saveAndSchedule(
            context: Context,
            enabled: Boolean,
            hour: Int,
            min: Int,
            title: String,
            body: String
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putBoolean(KEY_ENABLED, enabled)
                .putInt(KEY_HOUR, hour)
                .putInt(KEY_MIN, min)
                .putString(KEY_TITLE, title)
                .putString(KEY_BODY, body)
                .apply()

            if (enabled) scheduleNext(context, hour, min) else cancel(context)
        }

        fun restoreFromPrefs(context: Context) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            if (!prefs.getBoolean(KEY_ENABLED, false)) return
            scheduleNext(context, prefs.getInt(KEY_HOUR, 21), prefs.getInt(KEY_MIN, 0))
        }

        private fun alarmIntent(context: Context): PendingIntent {
            val intent = Intent(context, NeuroDeckReminderReceiver::class.java)
            return PendingIntent.getBroadcast(
                context,
                REQ_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun resolveTimeZone(context: Context): TimeZone {
            val mode = synchronized(NeuroDeckWidgetProvider.STATE_LOCK) {
                val wPrefs = context.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
                wPrefs.getString(NeuroDeckWidgetProvider.KEY_TZ_MODE, "msk") ?: "msk"
            }
            return if (mode == "local") TimeZone.getDefault() else TimeZone.getTimeZone("Europe/Moscow")
        }

        private fun truncateCodePoints(str: String, maxCodePoints: Int): String {
            if (maxCodePoints <= 0 || str.isEmpty()) return ""
            val total = str.codePointCount(0, str.length)
            if (total <= maxCodePoints) return str
            val endIdx = str.offsetByCodePoints(0, maxCodePoints)
            return str.substring(0, endIdx)
        }

        private fun scheduleNext(context: Context, hour: Int, min: Int) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val safeHour = hour.coerceIn(0, 23)
            val safeMin = min.coerceIn(0, 59)
            val cal = Calendar.getInstance(resolveTimeZone(context)).apply {
                set(Calendar.HOUR_OF_DAY, safeHour)
                set(Calendar.MINUTE, safeMin)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis() + 10_000L) {
                    add(Calendar.DAY_OF_YEAR, 1)
                }
            }
            val pi = alarmIntent(context)
            am.cancel(pi)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        }

        private fun snoozeAlarmIntent(context: Context): PendingIntent {
            val intent = Intent(context, NeuroDeckReminderReceiver::class.java).apply {
                action = ACTION_SNOOZE_FIRE
            }
            return PendingIntent.getBroadcast(
                context,
                REQ_SNOOZE_ALARM,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun scheduleSnooze(context: Context, mins: Int) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val triggerAt = System.currentTimeMillis() + mins * 60_000L
            val pi = snoozeAlarmIntent(context)
            am.cancel(pi)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        }

        private fun cancel(context: Context) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            am.cancel(alarmIntent(context))
            am.cancel(snoozeAlarmIntent(context))
        }

        private fun showNotification(context: Context, title: String, body: String, hasRemaining: Boolean) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "Напоминания NeuroDeck",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply {
                    description = "Ежедневные напоминания о привычках и Королевстве"
                }
                nm.createNotificationChannel(ch)
            }

            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            val contentPi = if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                PendingIntent.getActivity(
                    context,
                    REQ_CODE,
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            } else null

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_neurodeck)
                .setContentTitle(title)
                .setContentText(body)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
            if (contentPi != null) builder.setContentIntent(contentPi)

            // Quick-Action 1: Complete top unfinished habit directly from notification shade (only when habits remain)
            if (hasRemaining) {
                try {
                    val wRaw = synchronized(NeuroDeckWidgetProvider.STATE_LOCK) {
                        val wPrefs = context.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
                        wPrefs.getString(NeuroDeckWidgetProvider.KEY_STATE, null)
                    }
                    if (!wRaw.isNullOrBlank()) {
                        val st = JSONObject(wRaw)
                        val items = st.optJSONArray("items")
                        val stale = st.optString("day", "").let { it.isNotEmpty() && it != NeuroDeckWidgetProvider.logicalToday(context) }
                        if (items != null) {
                            for (i in 0 until items.length()) {
                                val item = items.optJSONObject(i) ?: continue
                                val isDone = !stale && item.optBoolean("done", false)
                                val id = item.optLong("id", 0L)
                                val rawNm = item.optString("name", "")
                                val cleanNm = if (stale) NeuroDeckWidgetProvider.stripTransientPrefix(rawNm) else rawNm
                                val nmItem = truncateCodePoints(cleanNm, 22)
                                if (!isDone && id > 0L && nmItem.isNotEmpty()) {
                                    val doneIntent = Intent(context, NeuroDeckReminderReceiver::class.java).apply {
                                        action = ACTION_COMPLETE_FROM_NOTIF
                                        putExtra(NeuroDeckWidgetProvider.EXTRA_HABIT_ID, id)
                                    }
                                    val donePi = PendingIntent.getBroadcast(
                                        context,
                                        REQ_COMPLETE,
                                        doneIntent,
                                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                                    )
                                    builder.addAction(0, "✓ $nmItem", donePi)
                                    break
                                }
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }

            // Quick-Action 2: Snooze +1 hour (only when habits remain today)
            if (hasRemaining) {
                val snoozeIntent = Intent(context, NeuroDeckReminderReceiver::class.java).apply {
                    action = ACTION_SNOOZE_1H
                }
                val snoozePi = PendingIntent.getBroadcast(
                    context,
                    REQ_SNOOZE,
                    snoozeIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                builder.addAction(0, if (NeuroDeckWidgetProvider.isEn(context)) "⏳ +1h" else "⏳ +1 ч", snoozePi)
            }

            try {
                nm.notify(REQ_CODE, builder.build())
            } catch (_: SecurityException) {
            }
        }
    }
}
