package ru.neurodeck.plugin

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class NeuroDeckBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            NeuroDeckReminderReceiver.restoreFromPrefs(context)
            NeuroDeckWidgetProvider.refreshAll(context)
            NeuroDeckWidgetProvider.scheduleMidnightRefresh(context)
        }
    }
}
