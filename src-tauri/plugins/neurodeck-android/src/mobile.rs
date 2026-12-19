use serde::de::DeserializeOwned;
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::{
    EmptyPayload, FocusTimerConfig, HapticRequest, LaunchShortcutResult, NotificationStatus,
    OpenExternalUrlRequest, PendingActionsResponse, PendingWidgetAction, ReminderConfig,
    VoiceResult, WidgetPayload,
};
use crate::Result;

const PLUGIN_IDENTIFIER: &str = "ru.neurodeck.plugin";

pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> Result<NeuroDeck<R>> {
    let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "NeuroDeckPlugin")?;
    Ok(NeuroDeck(handle))
}

pub struct NeuroDeck<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> NeuroDeck<R> {
    pub fn update_widget(&self, payload: WidgetPayload) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("updateWidget", payload)
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn consume_pending_actions(&self) -> Result<Vec<PendingWidgetAction>> {
        let resp: PendingActionsResponse = self
            .0
            .run_mobile_plugin("consumePendingActions", EmptyPayload {})?;
        Ok(resp.actions)
    }

    pub fn schedule_reminders(&self, config: ReminderConfig) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("scheduleReminders", config)
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn haptic(&self, kind: String) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("haptic", HapticRequest { kind })
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn start_focus_timer(&self, config: FocusTimerConfig) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("startFocusTimer", config)
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn stop_focus_timer(&self) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("stopFocusTimer", EmptyPayload {})
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn start_voice_input(&self) -> Result<String> {
        let resp: VoiceResult = self
            .0
            .run_mobile_plugin("startVoiceInput", EmptyPayload {})?;
        Ok(resp.text)
    }

    pub fn consume_launch_shortcut(&self) -> Result<String> {
        let resp: LaunchShortcutResult = self
            .0
            .run_mobile_plugin("consumeLaunchShortcut", EmptyPayload {})?;
        Ok(resp.action)
    }

    pub fn get_notification_status(&self) -> Result<NotificationStatus> {
        let resp: NotificationStatus = self
            .0
            .run_mobile_plugin("getNotificationStatus", EmptyPayload {})?;
        Ok(resp)
    }

    pub fn exit_app(&self) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("exitApp", EmptyPayload {})
            .map(|_| ())
            .map_err(Into::into)
    }

    pub fn open_external_url(&self, url: String) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("openExternalUrl", OpenExternalUrlRequest { url })
            .map(|_| ())
            .map_err(Into::into)
    }
}
