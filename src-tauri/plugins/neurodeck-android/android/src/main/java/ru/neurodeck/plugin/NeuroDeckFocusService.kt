package ru.neurodeck.plugin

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
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import java.util.Locale

class NeuroDeckFocusService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var label: String = "Фокус-осада"
    private var target: String = "Оплот Порока"
    private var durationSecs: Int = 1500
    private var startedAtMs: Long = 0L
    private var lastMilestone: Int = 0
    private var running: Boolean = false

    private val tickRunnable = object : Runnable {
        override fun run() {
            if (!running) return
            val elapsed = ((System.currentTimeMillis() - startedAtMs) / 1000L).coerceIn(0L, durationSecs.toLong()).toInt()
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
                pulseVibe(120L)
                stopForeground(STOP_FOREGROUND_REMOVE)
                postDoneNotification()
                stopSelf()
                return
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            try {
                nm?.notify(NOTIF_ID, buildProgressNotification(elapsed, left))
            } catch (_: SecurityException) {
            }
            handler.postDelayed(this, 1000L)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null || intent.action == ACTION_STOP) {
            running = false
            handler.removeCallbacks(tickRunnable)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }
        label = intent.getStringExtra(EXTRA_LABEL)?.takeIf { it.isNotBlank() } ?: "Фокус-осада"
        target = intent.getStringExtra(EXTRA_TARGET)?.takeIf { it.isNotBlank() } ?: "Оплот Порока"
        durationSecs = intent.getIntExtra(EXTRA_DURATION, 1500).coerceIn(60, 7200)
        val nowMs = System.currentTimeMillis()
        val rawStart = intent.getLongExtra(EXTRA_STARTED_AT, 0L)
        startedAtMs = if (rawStart > 0L) rawStart.coerceAtMost(nowMs) else nowMs
        val elapsed = ((nowMs - startedAtMs) / 1000L).coerceIn(0L, durationSecs.toLong()).toInt()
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
            stopSelf()
            return START_NOT_STICKY
        }
        handler.removeCallbacks(tickRunnable)
        if (elapsed >= durationSecs) {
            running = false
            pulseVibe(120L)
            stopForeground(STOP_FOREGROUND_REMOVE)
            postDoneNotification()
            stopSelf()
            return START_NOT_STICKY
        }
        handler.postDelayed(tickRunnable, 1000L)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = false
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
        val mm = leftSecs / 60
        val ss = leftSecs % 60
        val clock = String.format(Locale.US, "%02d:%02d", mm, ss)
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
            .setContentTitle(if (pomo) "🍅 $label · $clock" else "🔥 $label · $clock")
            .setContentText(if (pomo) "Фокус-сессия Помодоро" else "Осада: $target")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setProgress(durationSecs, elapsed.coerceAtMost(durationSecs), false)
            .setContentIntent(openPi)
            .addAction(0, "⏹ Свернуть таймер", stopPi)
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
            .setContentTitle(if (pomo) "🍅 Помодоро завершён!" else "⚡ Боевой прорыв Фокус-осады!")
            .setContentText(
                if (pomo) "«$label» — $mins мин фокуса выдержаны (+5 XP)"
                else "«$target» ослаблен — открой NeuroDeck и закрепи победу"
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
        const val EXTRA_LABEL = "label"
        const val EXTRA_TARGET = "target"
        const val EXTRA_DURATION = "duration_secs"
        const val EXTRA_STARTED_AT = "started_at_ms"
        private const val CHANNEL_ONGOING = "neurodeck_focus_timer"
        private const val CHANNEL_DONE = "neurodeck_focus_done"
        private const val NOTIF_ID = 4501
        private const val NOTIF_DONE_ID = 4502
    }
}
