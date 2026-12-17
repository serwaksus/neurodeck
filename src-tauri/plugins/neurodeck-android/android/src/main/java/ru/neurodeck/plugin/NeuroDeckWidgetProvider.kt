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
        super.onReceive(context, intent)
        when (intent.action) {
            ACTION_COMPLETE_HABIT -> {
                val habitId = intent.getLongExtra(EXTRA_HABIT_ID, 0L)
                if (habitId > 0L) {
                    markHabitDoneLocally(context, habitId)
                    refreshAll(context)
                }
            }
            ACTION_MIDNIGHT_REFRESH -> {
                refreshAll(context)
            }
        }
    }

    companion object {
        const val PREFS_NAME = "neurodeck_widget"
        const val KEY_STATE = "state_json"
        const val KEY_PENDING = "pending_actions"
        const val ACTION_COMPLETE_HABIT = "ru.neurodeck.action.COMPLETE_HABIT"
        const val ACTION_MIDNIGHT_REFRESH = "ru.neurodeck.action.MIDNIGHT_REFRESH"
        const val EXTRA_HABIT_ID = "habit_id"
        private const val REQ_MIDNIGHT = 4601

        private val ROW_IDS = intArrayOf(R.id.nd_row_1, R.id.nd_row_2, R.id.nd_row_3)
        private val LABEL_IDS = intArrayOf(R.id.nd_label_1, R.id.nd_label_2, R.id.nd_label_3)
        private val BTN_IDS = intArrayOf(R.id.nd_btn_1, R.id.nd_btn_2, R.id.nd_btn_3)

        fun mskToday(): String {
            val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("Europe/Moscow")
            return fmt.format(Date())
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
            val cal = Calendar.getInstance(TimeZone.getTimeZone("Europe/Moscow")).apply {
                add(Calendar.DAY_OF_YEAR, 1)
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 1)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            val intent = Intent(context, NeuroDeckWidgetProvider::class.java).apply {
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
            val intent = Intent(context, NeuroDeckWidgetProvider::class.java).apply {
                action = ACTION_MIDNIGHT_REFRESH
            }
            val pi = PendingIntent.getBroadcast(
                context,
                REQ_MIDNIGHT,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            am.cancel(pi)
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
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val stateRaw = prefs.getString(KEY_STATE, null) ?: return
            try {
                val state = JSONObject(stateRaw)
                val today = mskToday()
                val storedDay = state.optString("day", "")
                val items = state.optJSONArray("items") ?: JSONArray()
                val total = state.optInt("total", 0)
                if (storedDay.isNotEmpty() && storedDay != today) {
                    state.put("day", today)
                    state.put("done", 0)
                    if (total > 0) state.put("pending", total)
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
                    state.put("done", if (total > 0) nextDone.coerceAtMost(total) else nextDone)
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

            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val raw = prefs.getString(KEY_STATE, null)
            if (raw.isNullOrBlank()) {
                views.setTextViewText(R.id.nd_widget_title, "⚔ NeuroDeck")
                views.setTextViewText(R.id.nd_widget_sub, "Открой приложение, чтобы синхронизировать дела")
                for (rowId in ROW_IDS) views.setViewVisibility(rowId, View.GONE)
                appWidgetManager.updateAppWidget(appWidgetId, views)
                return
            }

            try {
                val state = JSONObject(raw)
                val today = mskToday()
                val staleDay = state.optString("day", "").let { it.isNotEmpty() && it != today }
                val streak = state.optInt("streak", 0)
                val done = if (staleDay) 0 else state.optInt("done", 0)
                val total = state.optInt("total", 0)
                val pendingLeft = if (staleDay) total
                    else if (state.has("pending")) state.optInt("pending", (total - done).coerceAtLeast(0)).coerceAtLeast(0)
                    else (total - done).coerceAtLeast(0)
                val kingdom = state.optString("kingdom", "")
                val items = state.optJSONArray("items") ?: JSONArray()

                val allDone = total > 0 && (done >= total || pendingLeft == 0)
                views.setTextViewText(
                    R.id.nd_widget_title,
                    if (allDone) "⚔ NeuroDeck · ✓ $done/$total · 🔥 ${streak}д" else "⚔ NeuroDeck · 🔥 ${streak}д · $done/$total"
                )
                views.setTextViewText(
                    R.id.nd_widget_sub,
                    if (allDone && kingdom.isNotBlank()) "✓ Все дела закрыты · $kingdom"
                    else if (allDone) "✓ Все дела дня закрыты!"
                    else if (kingdom.isNotBlank()) kingdom
                    else "Привычки дня"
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
                        views.setTextViewText(BTN_IDS[i], if (isDone) "✓" else "Готово")
                        views.setViewVisibility(BTN_IDS[i], if (isDone) View.INVISIBLE else View.VISIBLE)

                        val doneIntent = Intent(context, NeuroDeckWidgetProvider::class.java).apply {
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
