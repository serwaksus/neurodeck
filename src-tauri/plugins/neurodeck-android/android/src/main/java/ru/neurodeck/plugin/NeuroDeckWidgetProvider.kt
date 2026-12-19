package ru.neurodeck.plugin

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class NeuroDeckWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (widgetId in appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, widgetId)
        }
        scheduleMidnightRefresh(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        cancelMidnightRefresh(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        // Exported receiver accepts only system APPWIDGET_* broadcasts;
        // custom widget/midnight actions are routed to non-exported NeuroDeckReminderReceiver.
        super.onReceive(context, intent)
    }

    companion object {
        const val PREFS_NAME = "neurodeck_widget"
        const val KEY_STATE = "state_json"
        const val KEY_PENDING = "pending_actions"
        const val KEY_TZ_MODE = "tz_mode"
        const val KEY_TZ_OFFSET_MIN = "tz_offset_min"
        const val KEY_ROLLOVER_HOUR = "rollover_hour"
        const val KEY_LANG = "lang"
        const val ACTION_COMPLETE_HABIT = "ru.neurodeck.action.COMPLETE_HABIT"
        const val ACTION_MIDNIGHT_REFRESH = "ru.neurodeck.action.MIDNIGHT_REFRESH"
        const val EXTRA_HABIT_ID = "habit_id"
        private const val REQ_MIDNIGHT = 4601
        internal val STATE_LOCK = Any()

        private val ROW_IDS = intArrayOf(R.id.nd_row_1, R.id.nd_row_2, R.id.nd_row_3)
        private val LABEL_IDS = intArrayOf(R.id.nd_label_1, R.id.nd_label_2, R.id.nd_label_3)
        private val BTN_IDS = intArrayOf(R.id.nd_btn_1, R.id.nd_btn_2, R.id.nd_btn_3)

        fun saveTzConfig(
            context: Context,
            tzMode: String?,
            tzOffsetMin: Int?,
            rolloverHour: Int?
        ) {
            if (tzMode == null && tzOffsetMin == null && rolloverHour == null) return
            synchronized(STATE_LOCK) {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val ed = prefs.edit()
                if (tzMode != null) {
                    ed.putString(KEY_TZ_MODE, if (tzMode == "local") "local" else "msk")
                }
                if (tzOffsetMin != null) {
                    ed.putInt(KEY_TZ_OFFSET_MIN, tzOffsetMin.coerceIn(-720, 840))
                }
                if (rolloverHour != null) {
                    ed.putInt(KEY_ROLLOVER_HOUR, rolloverHour.coerceIn(0, 5))
                }
                ed.apply()
            }
        }

        fun saveLang(context: Context, lang: String?) {
            if (lang == null) return
            val norm = if (lang.trim().equals("en", ignoreCase = true)) "en" else "ru"
            synchronized(STATE_LOCK) {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putString(KEY_LANG, norm).apply()
            }
        }

        fun isEn(context: Context): Boolean {
            return synchronized(STATE_LOCK) {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getString(KEY_LANG, "ru") == "en"
            }
        }

        fun resolveTimeZone(context: Context): TimeZone {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val mode = prefs.getString(KEY_TZ_MODE, "msk") ?: "msk"
            return if (mode == "local") TimeZone.getDefault() else TimeZone.getTimeZone("Europe/Moscow")
        }

        fun getRolloverHour(context: Context): Int {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return prefs.getInt(KEY_ROLLOVER_HOUR, 0).coerceIn(0, 5)
        }

        fun mskToday(): String {
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("Europe/Moscow")
            return fmt.format(Date())
        }

        fun logicalToday(context: Context): String {
            val mode: String
            val rolloverHour: Int
            synchronized(STATE_LOCK) {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                mode = prefs.getString(KEY_TZ_MODE, "msk") ?: "msk"
                rolloverHour = prefs.getInt(KEY_ROLLOVER_HOUR, 0).coerceIn(0, 5)
            }
            val nowMs = System.currentTimeMillis()
            val tz = if (mode == "local") TimeZone.getDefault() else TimeZone.getTimeZone("Europe/Moscow")
            val tzOffsetMs = if (mode == "local") tz.getOffset(nowMs).toLong() else 3L * 3600_000L
            val shiftedMs = nowMs + tzOffsetMs - rolloverHour.toLong() * 3600_000L
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("UTC")
            return fmt.format(Date(shiftedMs))
        }

        fun refreshAll(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, NeuroDeckWidgetProvider::class.java))
            if (ids.isEmpty()) {
                cancelMidnightRefresh(context)
                return
            }
            for (id in ids) {
                updateSingleWidget(context, mgr, id)
            }
            scheduleMidnightRefresh(context)
        }

        fun completeFromNotification(context: Context, habitId: Long) {
            if (habitId <= 0L) return
            markHabitDoneLocally(context, habitId)
            refreshAll(context)
        }

        fun scheduleMidnightRefresh(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, NeuroDeckWidgetProvider::class.java))
            if (ids.isEmpty()) {
                cancelMidnightRefresh(context)
                return
            }
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val tz = resolveTimeZone(context)
            val rolloverHour = getRolloverHour(context)
            val cal = Calendar.getInstance(tz).apply {
                set(Calendar.HOUR_OF_DAY, rolloverHour)
                set(Calendar.MINUTE, 1)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (timeInMillis <= System.currentTimeMillis() + 10_000L) {
                    add(Calendar.DAY_OF_YEAR, 1)
                }
            }
            val intent = Intent(context, NeuroDeckReminderReceiver::class.java).apply {
                action = ACTION_MIDNIGHT_REFRESH
            }
            val pi = PendingIntent.getBroadcast(
                context,
                REQ_MIDNIGHT,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.cancel(pi)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        }

        fun cancelMidnightRefresh(context: Context) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val intent = Intent(context, NeuroDeckReminderReceiver::class.java).apply {
                action = ACTION_MIDNIGHT_REFRESH
            }
            val pi = PendingIntent.getBroadcast(
                context,
                REQ_MIDNIGHT,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.cancel(pi)
            // Cancel any legacy alarm that targeted the exported provider directly
            val legacyIntent = Intent(context, NeuroDeckWidgetProvider::class.java).apply {
                action = ACTION_MIDNIGHT_REFRESH
            }
            val legacyPi = PendingIntent.getBroadcast(
                context,
                REQ_MIDNIGHT,
                legacyIntent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (legacyPi != null) am.cancel(legacyPi)
        }

        internal fun stripTransientPrefix(name: String): String {
            var cur = name
            while (cur.startsWith("✕ ") || cur.startsWith("⛓ ")) {
                cur = when {
                    cur.startsWith("✕ ") -> cur.removePrefix("✕ ")
                    cur.startsWith("⛓ ") -> cur.removePrefix("⛓ ")
                    else -> cur
                }
            }
            return cur
        }

        private fun markHabitDoneLocally(context: Context, habitId: Long) {
            synchronized(STATE_LOCK) {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val stateRaw = prefs.getString(KEY_STATE, null) ?: return
                try {
                    val state = JSONObject(stateRaw)
                    val today = logicalToday(context)
                    val storedDay = state.optString("day", "")
                    val items = state.optJSONArray("items") ?: JSONArray()
                    val total = state.optInt("total", 0)
                    if (storedDay.isNotEmpty() && storedDay != today) {
                        state.put("day", today)
                        state.put("done", 0)
                        state.put("pending", total.coerceAtLeast(0))
                        for (i in 0 until items.length()) {
                            val it = items.optJSONObject(i) ?: continue
                            it.put("done", false)
                            it.put("name", stripTransientPrefix(it.optString("name", "")))
                        }
                    }
                    var changed = false
                    for (i in 0 until items.length()) {
                        val item = items.optJSONObject(i) ?: continue
                        if (item.optLong("id", 0L) == habitId && !item.optBoolean("done", false)) {
                            item.put("done", true)
                            changed = true
                        }
                    }
                    if (changed) {
                        val nextDone = state.optInt("done", 0) + 1
                        state.put("done", nextDone.coerceIn(0, total.coerceAtLeast(0)))
                        if (state.has("pending")) {
                            state.put("pending", (state.optInt("pending", 0) - 1).coerceAtLeast(0))
                        }
                        val pendingRaw = try {
                            JSONArray(prefs.getString(KEY_PENDING, "[]") ?: "[]")
                        } catch (_: Exception) {
                            JSONArray()
                        }
                        val pending = JSONArray()
                        var alreadyQueued = false
                        for (j in 0 until pendingRaw.length()) {
                            val prev = pendingRaw.optJSONObject(j) ?: continue
                            val pDay = prev.optString("day", "")
                            if (pDay.isNotEmpty() && pDay != today) continue
                            if (prev.optLong("id", 0L) == habitId) alreadyQueued = true
                            pending.put(prev)
                        }
                        if (!alreadyQueued) {
                            val act = JSONObject()
                            act.put("id", habitId)
                            act.put("day", today)
                            pending.put(act)
                        }
                        prefs.edit()
                            .putString(KEY_STATE, state.toString())
                            .putString(KEY_PENDING, pending.toString())
                            .apply()
                    }
                } catch (_: Exception) {
                }
            }
        }

        private fun updateSingleWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_neurodeck)

            val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                val openPi = PendingIntent.getActivity(
                    context,
                    0,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                views.setOnClickPendingIntent(R.id.nd_widget_root, openPi)
                views.setOnClickPendingIntent(R.id.nd_widget_header, openPi)
            }

            val raw = synchronized(STATE_LOCK) {
                val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                prefs.getString(KEY_STATE, null)
            }
            val en = isEn(context)
            if (raw.isNullOrBlank()) {
                views.setTextViewText(R.id.nd_widget_title, "⚔ NeuroDeck")
                views.setTextViewText(
                    R.id.nd_widget_sub,
                    if (en) "Open the app to sync today's deeds" else "Открой приложение, чтобы синхронизировать дела"
                )
                for (rowId in ROW_IDS) views.setViewVisibility(rowId, View.GONE)
                appWidgetManager.updateAppWidget(appWidgetId, views)
                return
            }

            try {
                val state = JSONObject(raw)
                val today = logicalToday(context)
                val staleDay = state.optString("day", "").let { it.isNotEmpty() && it != today }
                val streak = state.optInt("streak", 0)
                val done = if (staleDay) 0 else state.optInt("done", 0)
                val total = state.optInt("total", 0)
                val pendingLeft = if (staleDay) total
                    else if (state.has("pending")) state.optInt("pending", (total - done).coerceAtLeast(0)).coerceAtLeast(0)
                    else (total - done).coerceAtLeast(0)
                val kingdom = state.optString("kingdom", "")
                val sphereAp = state.optString("sphereAp", "")
                val items = state.optJSONArray("items") ?: JSONArray()

                val allDone = total > 0 && (done >= total || pendingLeft == 0)
                val dUnit = if (en) "d" else "д"
                views.setTextViewText(
                    R.id.nd_widget_title,
                    if (allDone) "⚔ NeuroDeck · ✓ $done/$total · 🔥 ${streak}$dUnit" else "⚔ NeuroDeck · 🔥 ${streak}$dUnit · $done/$total"
                )
                val subBase = when {
                    allDone && kingdom.isNotBlank() -> (if (en) "✓ All deeds done · " else "✓ Все дела закрыты · ") + kingdom
                    allDone -> if (en) "✓ All daily deeds complete!" else "✓ Все дела дня закрыты!"
                    kingdom.isNotBlank() -> kingdom
                    else -> if (en) "Daily Habits" else "Привычки дня"
                }
                views.setTextViewText(
                    R.id.nd_widget_sub,
                    if (sphereAp.isNotBlank()) "$subBase · $sphereAp" else subBase
                )

                for (i in 0 until 3) {
                    if (i < items.length()) {
                        val item = items.getJSONObject(i)
                        val id = item.optLong("id", 0L)
                        val icon = item.optString("icon", "⚔")
                        val rawName = item.optString("name", "")
                        val name = if (staleDay) stripTransientPrefix(rawName) else rawName
                        val isDone = if (staleDay) false else item.optBoolean("done", false)
                        val isSkipped = isDone && name.startsWith("✕ ")

                        views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
                        views.setTextViewText(
                            LABEL_IDS[i],
                            when {
                                isSkipped -> name
                                isDone -> "✓ $name"
                                else -> "$icon $name"
                            }
                        )
                        views.setTextViewText(BTN_IDS[i], if (isDone) "✓" else if (en) "Done" else "Готово")
                        views.setViewVisibility(BTN_IDS[i], if (isDone) View.INVISIBLE else View.VISIBLE)

                        val doneIntent = Intent(context, NeuroDeckReminderReceiver::class.java).apply {
                            action = ACTION_COMPLETE_HABIT
                            putExtra(EXTRA_HABIT_ID, id)
                        }
                        val donePi = PendingIntent.getBroadcast(
                            context,
                            1000 + i,
                            doneIntent,
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                        )
                        views.setOnClickPendingIntent(BTN_IDS[i], donePi)
                    } else {
                        views.setViewVisibility(ROW_IDS[i], View.GONE)
                    }
                }
            } catch (_: Exception) {
                views.setTextViewText(R.id.nd_widget_title, "⚔ NeuroDeck")
                views.setTextViewText(R.id.nd_widget_sub, "Открой приложение")
                for (rowId in ROW_IDS) views.setViewVisibility(rowId, View.GONE)
            }

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
