use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::{
    FocusTimerConfig, NotificationStatus, PendingWidgetAction, ReminderConfig, WidgetPayload,
};
use crate::Result;

pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> Result<NeuroDeck<R>> {
    Ok(NeuroDeck(app.clone()))
}

pub struct NeuroDeck<R: Runtime>(AppHandle<R>);

impl<R: Runtime> NeuroDeck<R> {
    pub fn update_widget(&self, _payload: WidgetPayload) -> Result<()> {
        let _ = &self.0;
        Ok(())
    }

    pub fn consume_pending_actions(&self) -> Result<Vec<PendingWidgetAction>> {
        Ok(Vec::new())
    }

    pub fn schedule_reminders(&self, _config: ReminderConfig) -> Result<()> {
        Ok(())
    }

    pub fn haptic(&self, _kind: String) -> Result<()> {
        Ok(())
    }

    pub fn start_focus_timer(&self, _config: FocusTimerConfig) -> Result<()> {
        Ok(())
    }

    pub fn stop_focus_timer(&self) -> Result<()> {
        Ok(())
    }

    pub fn start_voice_input(&self) -> Result<String> {
        Ok(String::new())
    }

    pub fn consume_launch_shortcut(&self) -> Result<String> {
        Ok(String::new())
    }

    pub fn get_notification_status(&self) -> Result<NotificationStatus> {
        Ok(NotificationStatus {
            granted: true,
            api_level: 0,
        })
    }

    pub fn exit_app(&self) -> Result<()> {
        self.0.exit(0);
        Ok(())
    }

    pub fn open_external_url(&self, _url: String) -> Result<()> {
        Ok(())
    }
}
