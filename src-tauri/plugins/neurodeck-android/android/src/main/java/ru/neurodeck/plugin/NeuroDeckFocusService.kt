package ru.neurodeck.plugin

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import java.util.Locale

class NeuroDeckFocusService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var label: String = "Фокус-осада"
    private var target: String = "Оплот Порока"
    private var isEn: Boolean = false
    private var durationSecs: Int = 1500
    private var startedAtMs: Long = 0L
    private var startedAtMonoMs: Long = 0L
    private var lastMilestone: Int = 0
    private var lastStartId: Int = -1
    private var running: Boolean = false

    private val tickRunnable = object : Runnable {
        override fun run() {
            if (!running) return
            checkProgressAndSchedule()
        }
    }

    private fun checkProgressAndSchedule() {
        if (!running) return
        val elapsed = ((SystemClock.elapsedRealtime() - startedAtMonoMs) / 1000L).coerceIn(0L, durationSecs.toLong()).toInt()
        val left = (durationSecs - elapsed).coerceAtLeast(0)
        val pct = if (durationSecs > 0) ((elapsed * 100) / durationSecs).coerceIn(0, 100) else 100
        if (pct >= 60 && lastMilestone < 2) {
            lastMilestone = 2
            pulseVibe(60L)
        } else if (pct >= 20 && lastMilestone < 1) {
            lastMilestone = 1
            pulseVibe(40L)
        }
        if (left <= 0) {
            running = false
            cancelTickAlarm()
            handler.removeCallbacks(tickRunnable)
            pulseVibe(120L)
            stopForeground(STOP_FOREGROUND_REMOVE)
            postDoneNotification()
            if (lastStartId > 0) stopSelf(lastStartId) else stopSelf()
            return
        }
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        try {
            nm?.notify(NOTIF_ID, buildProgressNotification(elapsed, left))
        } catch (_: SecurityException) {
        }
        scheduleNextWakeup(elapsed)
    }

    private fun tickAlarmIntent(): PendingIntent {
        val intent = Intent(this, NeuroDeckFocusService::class.java).apply {
            action = ACTION_ALARM_TICK
        }
        return PendingIntent.getService(
            this,
            REQ_TICK_ALARM,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun scheduleNextWakeup(elapsed: Int) {
        val m1 = ((durationSecs * 20L + 99L) / 100L).toInt().coerceAtLeast(1)
        val m2 = ((durationSecs * 60L + 99L) / 100L).toInt().coerceAtLeast(1)
        val nextTargetSec = when {
            lastMilestone < 1 && elapsed < m1 -> m1
            lastMilestone < 2 && elapsed < m2 -> m2
            else -> durationSecs
        }
        val secsToTarget = (nextTargetSec - elapsed).coerceAtLeast(1)
        val handlerDelayMs = secsToTarget.coerceAtMost(30).toLong() * 1000L
        handler.removeCallbacks(tickRunnable)
        handler.postDelayed(tickRunnable, handlerDelayMs)

        val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val triggerAtMono = startedAtMonoMs + nextTargetSec.toLong() * 1000L
        val pi = tickAlarmIntent()
        am.cancel(pi)
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAtMono, pi)
    }

    private fun cancelTickAlarm() {
        val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        am.cancel(tickAlarmIntent())
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        lastStartId = startId
        if (intent == null || intent.action == ACTION_STOP) {
            running = false
            cancelTickAlarm()
            handler.removeCallbacks(tickRunnable)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }
        if (intent.action == ACTION_ALARM_TICK) {
            if (!running) {
                cancelTickAlarm()
                stopSelf(startId)
                return START_NOT_STICKY
            }
            checkProgressAndSchedule()
            return START_NOT_STICKY
        }
        val extraLang = intent.getStringExtra(EXTRA_LANG)
        isEn = if (!extraLang.isNullOrBlank()) extraLang.equals("en", ignoreCase = true) else NeuroDeckWidgetProvider.isEn(this)
        label = intent.getStringExtra(EXTRA_LABEL)?.takeIf { it.isNotBlank() } ?: (if (isEn) "Focus Siege" else "Фокус-осада")
        target = intent.getStringExtra(EXTRA_TARGET)?.takeIf { it.isNotBlank() } ?: (if (isEn) "Vice Stronghold" else "Оплот Порока")
        durationSecs = intent.getIntExtra(EXTRA_DURATION, 1500).coerceIn(60, 7200)
        val nowMs = System.currentTimeMillis()
        val nowMono = SystemClock.elapsedRealtime()
        val rawStart = intent.getLongExtra(EXTRA_STARTED_AT, 0L)
        startedAtMs = if (rawStart > 0L) rawStart.coerceAtMost(nowMs) else nowMs
        val initialElapsedMs = (nowMs - startedAtMs).coerceAtLeast(0L)
        startedAtMonoMs = nowMono - initialElapsedMs
        val elapsed = (initialElapsedMs / 1000L).coerceIn(0L, durationSecs.toLong()).toInt()
        val initPct = if (durationSecs > 0) ((elapsed * 100) / durationSecs).coerceIn(0, 100) else 100
        lastMilestone = when {
            initPct >= 60 -> 2
            initPct >= 20 -> 1
            else -> 0
        }
        running = true

        ensureChannels()
        (getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)?.cancel(NOTIF_DONE_ID)
        val notif = buildProgressNotification(elapsed, (durationSecs - elapsed).coerceAtLeast(0))
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIF_ID, notif)
            }
        } catch (_: Exception) {
            running = false
            cancelTickAlarm()
            stopSelf(startId)
            return START_NOT_STICKY
        }
        handler.removeCallbacks(tickRunnable)
        if (elapsed >= durationSecs) {
            running = false
            cancelTickAlarm()
            pulseVibe(120L)
            stopForeground(STOP_FOREGROUND_REMOVE)
            postDoneNotification()
            stopSelf(startId)
            return START_NOT_STICKY
        }
        scheduleNextWakeup(elapsed)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = false
        cancelTickAlarm()
        handler.removeCallbacks(tickRunnable)
        super.onDestroy()
    }

    private fun ensureChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val ongoingCh = NotificationChannel(
            CHANNEL_ONGOING,
            "Фокус-осада (таймер)",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Обратный отсчёт активной Фокус-осады"
        }
        val doneCh = NotificationChannel(
            CHANNEL_DONE,
            "Фокус-осада завершена",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Уведомление о боевом прорыве Фокус-осады"
        }
        nm.createNotificationChannel(ongoingCh)
        nm.createNotificationChannel(doneCh)
    }

    private fun isPomodoroSession(): Boolean =
        target.startsWith("Помодоро", ignoreCase = true)

    private fun buildProgressNotification(elapsed: Int, leftSecs: Int): Notification {
        val totalClock = String.format(Locale.US, "%02d:%02d", durationSecs / 60, durationSecs % 60)
        val endWallMs = System.currentTimeMillis() + leftSecs.toLong() * 1000L
        val pomo = isPomodoroSession()
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        val openPi = if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            launch.putExtra(NeuroDeckPlugin.EXTRA_SHORTCUT, if (pomo) "deck" else "strongholds")
            PendingIntent.getActivity(this, 4501, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        } else null
        val stopIntent = Intent(this, NeuroDeckFocusService::class.java).apply { action = ACTION_STOP }
        val stopPi = PendingIntent.getService(this, 4502, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

        return NotificationCompat.Builder(this, CHANNEL_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_neurodeck)
            .setContentTitle(if (pomo) "🍅 $label" else "🔥 $label")
            .setContentText(
                if (isEn) (if (pomo) "Pomodoro Focus · $totalClock" else "Siege: $target · $totalClock")
                else (if (pomo) "Фокус-сессия Помодоро · $totalClock" else "Осада: $target · $totalClock")
            )
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setWhen(endWallMs)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setProgress(durationSecs, elapsed.coerceAtMost(durationSecs), false)
            .setContentIntent(openPi)
            .addAction(0, if (isEn) "⏹ Stop timer" else "⏹ Свернуть таймер", stopPi)
            .build()
    }

    private fun postDoneNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val pomo = isPomodoroSession()
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        val openPi = if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            launch.putExtra(NeuroDeckPlugin.EXTRA_SHORTCUT, if (pomo) "deck" else "strongholds")
            PendingIntent.getActivity(this, 4503, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        } else null
        val mins = (durationSecs / 60).coerceAtLeast(1)
        val doneNotif = NotificationCompat.Builder(this, CHANNEL_DONE)
            .setSmallIcon(R.drawable.ic_stat_neurodeck)
            .setContentTitle(
                if (isEn) (if (pomo) "🍅 Pomodoro Complete!" else "⚡ Focus Siege Breakthrough!")
                else (if (pomo) "🍅 Помодоро завершён!" else "⚡ Боевой прорыв Фокус-осады!")
            )
            .setContentText(
                if (isEn) (if (pomo) "\"$label\" — $mins min focus complete (+5 XP)" else "\"$target\" weakened — open NeuroDeck to seal victory")
                else (if (pomo) "«$label» — $mins мин фокуса выдержаны (+5 XP)" else "«$target» ослаблен — открой NeuroDeck и закрепи победу")
            )
            .setAutoCancel(true)
            .setContentIntent(openPi)
            .build()
        try {
            nm.notify(NOTIF_DONE_ID, doneNotif)
        } catch (_: SecurityException) {
        }
    }

    private fun pulseVibe(ms: Long) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(ms)
            }
        } catch (_: Exception) {
        }
    }

    companion object {
        const val ACTION_START = "ru.neurodeck.action.FOCUS_START"
        const val ACTION_STOP = "ru.neurodeck.action.FOCUS_STOP"
        const val ACTION_ALARM_TICK = "ru.neurodeck.action.FOCUS_TICK"
        const val EXTRA_LABEL = "label"
        const val EXTRA_TARGET = "target"
        const val EXTRA_DURATION = "duration_secs"
        const val EXTRA_STARTED_AT = "started_at_ms"
        const val EXTRA_LANG = "lang"
        private const val CHANNEL_ONGOING = "neurodeck_focus_timer"
        private const val CHANNEL_DONE = "neurodeck_focus_done"
        private const val NOTIF_ID = 4501
        private const val NOTIF_DONE_ID = 4502
        private const val REQ_TICK_ALARM = 4504
    }
}
