package ru.neurodeck.plugin

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.RecognizerIntent
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResult
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.Invoke
import org.json.JSONArray
import org.json.JSONObject

@InvokeArg
class WidgetItemArg {
    var id: Long = 0
    var name: String = ""
    var icon: String = "⚔"
    var done: Boolean = false
}

@InvokeArg
class WidgetPayloadArg {
    var day: String = ""
    var streak: Int = 0
    var done: Int = 0
    var total: Int = 0
    var kingdom: String = ""
    var items: List<WidgetItemArg> = emptyList()
}

@InvokeArg
class ReminderConfigArg {
    var enabled: Boolean = true
    var hour: Int = 21
    var min: Int = 0
    var title: String = "NeuroDeck"
    var body: String = "Отметь привычки дня"
}

@InvokeArg
class HapticArg {
    var kind: String = "light"
}

@InvokeArg
class FocusTimerArg {
    var label: String = "Фокус-осада"
    var target: String = "Оплот Порока"
    var durationSecs: Int = 1500
    var startedAtMs: Long = 0L
}

@TauriPlugin
class NeuroDeckPlugin(private val activity: Activity) : Plugin(activity) {
    private var webViewRef: WebView? = null

    override fun load(webView: WebView) {
        super.load(webView)
        webViewRef = webView
        if (activity is ComponentActivity) {
            activity.onBackPressedDispatcher.addCallback(
                activity,
                object : OnBackPressedCallback(true) {
                    override fun handleOnBackPressed() {
                        webViewRef?.post {
                            webViewRef?.evaluateJavascript(
                                "window.dispatchEvent(new CustomEvent('nd-android-back'));",
                                null
                            )
                        }
                    }
                }
            )
        }
    }

    @Command
    fun updateWidget(invoke: Invoke) {
        val args = invoke.parseArgs(WidgetPayloadArg::class.java)
        val root = JSONObject()
        root.put("day", args.day)
        root.put("streak", args.streak)
        root.put("done", args.done)
        root.put("total", args.total)
        root.put("kingdom", args.kingdom)
        val prefs = activity.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
        // Preserve any unconsumed 1-tap widget completions for the same day
        val pendingIds = HashSet<Long>()
        try {
            val pendArr = JSONArray(prefs.getString(NeuroDeckWidgetProvider.KEY_PENDING, "[]") ?: "[]")
            for (i in 0 until pendArr.length()) {
                val it = pendArr.optJSONObject(i) ?: continue
                val pDay = it.optString("day", "")
                if (pDay.isEmpty() || pDay == args.day) {
                    pendingIds.add(it.optLong("id", 0L))
                }
            }
        } catch (_: Exception) {
        }
        var extraDone = 0
        val arr = JSONArray()
        for (item in args.items.take(3)) {
            val isDone = item.done || pendingIds.contains(item.id)
            if (!item.done && isDone) extraDone++
            val obj = JSONObject()
            obj.put("id", item.id)
            obj.put("name", item.name)
            obj.put("icon", item.icon)
            obj.put("done", isDone)
            arr.put(obj)
        }
        val mergedDone = args.done + extraDone
        root.put("done", if (args.total > 0) mergedDone.coerceAtMost(args.total) else mergedDone)
        root.put("items", arr)

        prefs.edit().putString(NeuroDeckWidgetProvider.KEY_STATE, root.toString()).apply()
        NeuroDeckWidgetProvider.refreshAll(activity)
        invoke.resolve(JSObject())
    }

    @Command
    fun consumePendingActions(invoke: Invoke) {
        val prefs = activity.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(NeuroDeckWidgetProvider.KEY_PENDING, "[]") ?: "[]"
        prefs.edit().putString(NeuroDeckWidgetProvider.KEY_PENDING, "[]").apply()

        val outArr = JSArray()
        try {
            val parsed = JSONArray(raw)
            for (i in 0 until parsed.length()) {
                val it = parsed.optJSONObject(i) ?: continue
                val obj = JSObject()
                obj.put("id", it.optLong("id", 0L))
                obj.put("day", it.optString("day", ""))
                outArr.put(obj)
            }
        } catch (_: Exception) {
        }
        val ret = JSObject()
        ret.put("actions", outArr)
        invoke.resolve(ret)
    }

    @Command
    fun scheduleReminders(invoke: Invoke) {
        val args = invoke.parseArgs(ReminderConfigArg::class.java)
        if (args.enabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            val remPrefs = activity.getSharedPreferences(NeuroDeckReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE)
            if (!granted && !remPrefs.getBoolean("asked_notif_perm", false)) {
                remPrefs.edit().putBoolean("asked_notif_perm", true).apply()
                ActivityCompat.requestPermissions(
                    activity,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    9101
                )
            }
        }
        NeuroDeckReminderReceiver.saveAndSchedule(
            activity,
            args.enabled,
            args.hour.coerceIn(0, 23),
            args.min.coerceIn(0, 59),
            args.title,
            args.body
        )
        invoke.resolve(JSObject())
    }

    @Command
    fun haptic(invoke: Invoke) {
        val args = invoke.parseArgs(HapticArg::class.java)
        try {
            val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                activity.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                val ms = when (args.kind) {
                    "heavy", "error" -> 45L
                    "medium", "success", "warning" -> 28L
                    else -> 14L
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(ms)
                }
            }
        } catch (_: Exception) {
        }
        invoke.resolve(JSObject())
    }

    @Command
    fun startFocusTimer(invoke: Invoke) {
        val args = invoke.parseArgs(FocusTimerArg::class.java)
        try {
            val intent = Intent(activity, NeuroDeckFocusService::class.java).apply {
                action = NeuroDeckFocusService.ACTION_START
                putExtra(NeuroDeckFocusService.EXTRA_LABEL, args.label)
                putExtra(NeuroDeckFocusService.EXTRA_TARGET, args.target)
                putExtra(NeuroDeckFocusService.EXTRA_DURATION, args.durationSecs)
                putExtra(NeuroDeckFocusService.EXTRA_STARTED_AT, args.startedAtMs)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                activity.startForegroundService(intent)
            } else {
                activity.startService(intent)
            }
        } catch (_: Exception) {
        }
        invoke.resolve(JSObject())
    }

    @Command
    fun stopFocusTimer(invoke: Invoke) {
        try {
            val intent = Intent(activity, NeuroDeckFocusService::class.java)
            activity.stopService(intent)
        } catch (_: Exception) {
        }
        invoke.resolve(JSObject())
    }

    @Command
    fun startVoiceInput(invoke: Invoke) {
        try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU")
                putExtra(RecognizerIntent.EXTRA_PROMPT, "Назови задачу (напр. «Завтра до 18:00 сдать отчёт»)")
            }
            if (intent.resolveActivity(activity.packageManager) == null) {
                val ret = JSObject()
                ret.put("text", "")
                invoke.resolve(ret)
                return
            }
            startActivityForResult(invoke, intent, "onVoiceResult")
        } catch (_: Exception) {
            val ret = JSObject()
            ret.put("text", "")
            invoke.resolve(ret)
        }
    }

    @ActivityCallback
    fun onVoiceResult(invoke: Invoke, result: ActivityResult) {
        val ret = JSObject()
        val text = if (result.resultCode == Activity.RESULT_OK) {
            result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() ?: ""
        } else {
            ""
        }
        ret.put("text", text)
        invoke.resolve(ret)
    }

    @Command
    fun exitApp(invoke: Invoke) {
        activity.runOnUiThread { activity.finish() }
        invoke.resolve(JSObject())
    }
}
