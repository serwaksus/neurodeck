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
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(KEY_ENABLED, false)) return

        var title = prefs.getString(KEY_TITLE, "⚔ NeuroDeck") ?: "⚔ NeuroDeck"
        var body = prefs.getString(KEY_BODY, "Отметь привычки дня") ?: "Отметь привычки дня"
        val hour = prefs.getInt(KEY_HOUR, 21)
        val min = prefs.getInt(KEY_MIN, 0)

        // If widget state is from a previous day, don't repeat yesterday's stale task count
        try {
            val wPrefs = context.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
            val wRaw = wPrefs.getString(NeuroDeckWidgetProvider.KEY_STATE, null)
            if (!wRaw.isNullOrBlank()) {
                val wDay = JSONObject(wRaw).optString("day", "")
                if (wDay.isNotEmpty() && wDay != NeuroDeckWidgetProvider.mskToday()) {
                    title = "⚔ NeuroDeck · Новый день Королевства"
                    body = "Отметь привычки дня, чтобы усилить Королевство"
                }
            }
        } catch (_: Exception) {
        }

        showNotification(context, title, body)
        scheduleNext(context, hour, min)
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

        private fun scheduleNext(context: Context, hour: Int, min: Int) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val cal = Calendar.getInstance(TimeZone.getTimeZone("Europe/Moscow")).apply {
                set(Calendar.HOUR_OF_DAY, hour)
                set(Calendar.MINUTE, min)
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

        private fun cancel(context: Context) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            am.cancel(alarmIntent(context))
        }

        private fun showNotification(context: Context, title: String, body: String) {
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

            try {
                nm.notify(REQ_CODE, builder.build())
            } catch (_: SecurityException) {
            }
        }
    }
}
