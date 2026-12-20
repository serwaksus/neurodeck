package ru.neurodeck.plugin

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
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
import java.util.concurrent.atomic.AtomicReference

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
    var pending: Int? = null
    var kingdom: String = ""
    var items: List<WidgetItemArg> = emptyList()
    var tzMode: String? = null
    var tzOffsetMin: Int? = null
    var rolloverHour: Int? = null
    var lang: String? = null
    var sphereAp: String? = null
}

@InvokeArg
class ReminderConfigArg {
    var enabled: Boolean = true
    var hour: Int = 21
    var min: Int = 0
    var title: String = "NeuroDeck"
    var body: String = "Отметь привычки дня"
    var tzMode: String? = null
    var tzOffsetMin: Int? = null
    var rolloverHour: Int? = null
    var requestPermission: Boolean = false
    var lang: String? = null
}

@InvokeArg
class OpenExternalUrlArg {
    var url: String = ""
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
    var lang: String? = null
}

@TauriPlugin
class NeuroDeckPlugin(private val activity: Activity) : Plugin(activity) {
    @Volatile
    private var webViewRef: WebView? = null
    private val pendingShortcut = AtomicReference<String>("")

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val act = intent.getStringExtra(EXTRA_SHORTCUT) ?: ""
        if (act.isNotEmpty()) {
            pendingShortcut.set(act)
            intent.removeExtra(EXTRA_SHORTCUT)
            val wv = webViewRef
            wv?.post {
                wv.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('nd-android-shortcut'));",
                    null
                )
            }
        }
    }

    override fun load(webView: WebView) {
        super.load(webView)
        webViewRef = webView
        registerDynamicShortcuts()
        if (activity is ComponentActivity) {
            activity.onBackPressedDispatcher.addCallback(
                activity,
                object : OnBackPressedCallback(true) {
                    override fun handleOnBackPressed() {
                        val wv = webViewRef
                        if (wv != null) {
                            wv.post {
                                wv.evaluateJavascript(
                                    "window.dispatchEvent(new CustomEvent('nd-android-back'));",
                                    null
                                )
                            }
                        } else {
                            isEnabled = false
                            activity.onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            )
        }
    }

    @Command
    fun updateWidget(invoke: Invoke) {
        val args = invoke.parseArgs(WidgetPayloadArg::class.java)
        synchronized(NeuroDeckWidgetProvider.STATE_LOCK) {
            NeuroDeckWidgetProvider.saveTzConfig(activity, args.tzMode, args.tzOffsetMin, args.rolloverHour)
        NeuroDeckWidgetProvider.saveLang(activity, args.lang)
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
                        val pId = it.optLong("id", 0L)
                        if (pId > 0L) pendingIds.add(pId)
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
            root.put("done", mergedDone.coerceIn(0, args.total.coerceAtLeast(0)))
            val rawPending = args.pending
            if (rawPending != null && rawPending >= 0) {
                root.put("pending", (rawPending - extraDone).coerceAtLeast(0))
            }
            if (!args.sphereAp.isNullOrBlank()) {
                root.put("sphereAp", args.sphereAp)
            }
            root.put("items", arr)

            prefs.edit().putString(NeuroDeckWidgetProvider.KEY_STATE, root.toString()).apply()
        }
        NeuroDeckWidgetProvider.saveLang(activity, args.lang)
        NeuroDeckWidgetProvider.refreshAll(activity)
        invoke.resolve(JSObject())
    }

    @Command
    fun consumePendingActions(invoke: Invoke) {
        val raw = synchronized(NeuroDeckWidgetProvider.STATE_LOCK) {
            val prefs = activity.getSharedPreferences(NeuroDeckWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
            val current = prefs.getString(NeuroDeckWidgetProvider.KEY_PENDING, "[]") ?: "[]"
            prefs.edit().putString(NeuroDeckWidgetProvider.KEY_PENDING, "[]").apply()
            current
        }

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

    private fun ensureNotificationPermissionOnce() {
        requestNotificationPermission(explicit = false)
    }

    private fun requestNotificationPermission(explicit: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val granted = ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) return
        val remPrefs = activity.getSharedPreferences(NeuroDeckReminderReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        val alreadyAsked = remPrefs.getBoolean("asked_notif_perm", false)
        val canExplain = ActivityCompat.shouldShowRequestPermissionRationale(
            activity,
            Manifest.permission.POST_NOTIFICATIONS
        )
        if (!alreadyAsked || (explicit && canExplain)) {
            remPrefs.edit().putBoolean("asked_notif_perm", true).apply()
            ActivityCompat.requestPermissions(
                activity,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                9101
            )
        }
    }

    @Command
    fun scheduleReminders(invoke: Invoke) {
        val args = invoke.parseArgs(ReminderConfigArg::class.java)
        NeuroDeckWidgetProvider.saveTzConfig(activity, args.tzMode, args.tzOffsetMin, args.rolloverHour)
        NeuroDeckWidgetProvider.saveLang(activity, args.lang)
        if (args.enabled && args.requestPermission) {
            requestNotificationPermission(explicit = true)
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
        ensureNotificationPermissionOnce()
        try {
            val intent = Intent(activity, NeuroDeckFocusService::class.java).apply {
                action = NeuroDeckFocusService.ACTION_START
                putExtra(NeuroDeckFocusService.EXTRA_LABEL, args.label)
                putExtra(NeuroDeckFocusService.EXTRA_TARGET, args.target)
                putExtra(NeuroDeckFocusService.EXTRA_DURATION, args.durationSecs)
                putExtra(NeuroDeckFocusService.EXTRA_STARTED_AT, args.startedAtMs)
                if (!args.lang.isNullOrBlank()) putExtra(NeuroDeckFocusService.EXTRA_LANG, args.lang)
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

    private fun registerDynamicShortcuts() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return
        try {
            val sm = activity.getSystemService(ShortcutManager::class.java) ?: return
            fun mkIntent(actionName: String): Intent? {
                val base = activity.packageManager.getLaunchIntentForPackage(activity.packageName) ?: return null
                base.action = Intent.ACTION_VIEW
                base.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                base.putExtra(EXTRA_SHORTCUT, actionName)
                return base
            }
            val icon = Icon.createWithResource(activity, R.drawable.ic_shortcut_neurodeck)
            val list = ArrayList<ShortcutInfo>()
            mkIntent("voice_task")?.let {
                list.add(
                    ShortcutInfo.Builder(activity, "nd_voice_task")
                        .setShortLabel("Голосовая задача")
                        .setLongLabel("Новая задача голосом")
                        .setIcon(icon)
                        .setIntent(it)
                        .build()
                )
            }
            mkIntent("day_ritual")?.let {
                list.add(
                    ShortcutInfo.Builder(activity, "nd_day_ritual")
                        .setShortLabel("Итог дня")
                        .setLongLabel("Утренний совет и итог дня")
                        .setIcon(icon)
                        .setIntent(it)
                        .build()
                )
            }
            mkIntent("strongholds")?.let {
                list.add(
                    ShortcutInfo.Builder(activity, "nd_strongholds")
                        .setShortLabel("Королевство")
                        .setLongLabel("Открыть карту Королевства")
                        .setIcon(icon)
                        .setIntent(it)
                        .build()
                )
            }
            if (list.isNotEmpty()) {
                sm.dynamicShortcuts = list
            }
        } catch (_: Exception) {
        }
    }

    @Command
    fun consumeLaunchShortcut(invoke: Invoke) {
        val ret = JSObject()
        val buffered = pendingShortcut.getAndSet("") ?: ""
        val raw = if (buffered.isNotEmpty()) {
            buffered
        } else {
            try {
                val act = activity.intent?.getStringExtra(EXTRA_SHORTCUT) ?: ""
                if (act.isNotEmpty()) activity.intent?.removeExtra(EXTRA_SHORTCUT)
                act
            } catch (_: Exception) {
                ""
            }
        }
        ret.put("action", raw)
        invoke.resolve(ret)
    }

    @Command
    fun getNotificationStatus(invoke: Invoke) {
        val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        val ret = JSObject()
        ret.put("granted", granted)
        ret.put("apiLevel", Build.VERSION.SDK_INT)
        invoke.resolve(ret)
    }

    @Command
    fun openExternalUrl(invoke: Invoke) {
        val args = invoke.parseArgs(OpenExternalUrlArg::class.java)
        val clean = args.url.trim()
        if (clean.length > 2048 || !clean.startsWith("https://") || clean.any { it.isISOControl() || it.isWhitespace() }) {
            invoke.reject("Only https:// URLs are allowed")
            return
        }
        try {
            val uri = Uri.parse(clean)
            if (!"https".equals(uri.scheme, ignoreCase = true) || uri.host.isNullOrBlank()) {
                invoke.reject("Invalid https:// URL")
                return
            }
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            invoke.resolve(JSObject())
        } catch (e: Exception) {
            invoke.reject(e.message ?: "Failed to open URL")
        }
    }

    @Command
    fun exitApp(invoke: Invoke) {
        activity.runOnUiThread { activity.finish() }
        invoke.resolve(JSObject())
    }

    companion object {
        const val EXTRA_SHORTCUT = "nd_shortcut"
    }
}
