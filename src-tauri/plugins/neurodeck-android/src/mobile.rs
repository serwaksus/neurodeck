use serde::de::DeserializeOwned;
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::models::{
    EmptyPayload, HapticRequest, PendingActionsResponse, PendingWidgetAction, ReminderConfig,
    WidgetPayload,
};
use crate::Result;

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "ru.neurodeck.plugin";

pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> Result<NeuroDeck<R>> {
    #[cfg(target_os = "android")]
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

    pub fn exit_app(&self) -> Result<()> {
        self.0
            .run_mobile_plugin::<EmptyPayload>("exitApp", EmptyPayload {})
            .map(|_| ())
            .map_err(Into::into)
    }
}
