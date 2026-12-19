use serde::de::DeserializeOwned;
use std::fs;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{plugin::PluginApi, AppHandle, Manager, Runtime};

use crate::models::{
    FocusTimerConfig, NotificationStatus, PendingWidgetAction, ReminderConfig, WidgetPayload,
};
use crate::Result;

pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> Result<NeuroDeck<R>> {
    Ok(NeuroDeck {
        app: app.clone(),
        focus_cancel: Mutex::new(None),
    })
}

pub struct NeuroDeck<R: Runtime> {
    app: AppHandle<R>,
    focus_cancel: Mutex<Option<Arc<AtomicBool>>>,
}

fn send_desktop_notification(title: &str, body: &str) {
    let clean_t: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let clean_b: String = body.chars().filter(|c| !c.is_control()).take(160).collect();
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("osascript")
            .args([
                "-e",
                "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run",
                &clean_t,
                &clean_b,
            ])
            .spawn();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = Command::new("notify-send").args([&clean_t, &clean_b]).spawn();
    }
    #[cfg(target_os = "windows")]
    {
        let _ = (&clean_t, &clean_b);
    }
}

impl<R: Runtime> NeuroDeck<R> {
    pub fn update_widget(&self, _payload: WidgetPayload) -> Result<()> {
        let _ = &self.app;
        Ok(())
    }

    pub fn consume_pending_actions(&self) -> Result<Vec<PendingWidgetAction>> {
        Ok(Vec::new())
    }

    pub fn schedule_reminders(&self, config: ReminderConfig) -> Result<()> {
        if let Ok(dir) = self.app.path().app_config_dir() {
            let _ = fs::create_dir_all(&dir);
            if let Ok(json) = serde_json::to_string_pretty(&config) {
                let _ = fs::write(dir.join("reminders.json"), json);
            }
        }
        Ok(())
    }

    pub fn haptic(&self, _kind: String) -> Result<()> {
        Ok(())
    }

    pub fn start_focus_timer(&self, config: FocusTimerConfig) -> Result<()> {
        self.stop_focus_timer()?;
        let cancel = Arc::new(AtomicBool::new(false));
        if let Ok(mut guard) = self.focus_cancel.lock() {
            *guard = Some(cancel.clone());
        }
        let app = self.app.clone();
        let dur = config.duration_secs.clamp(60, 7200);
        let label = config.label;
        let target = config.target;
        let is_en = config.lang.as_deref() == Some("en");
        std::thread::spawn(move || {
            for left in (1..=dur).rev() {
                if cancel.load(Ordering::Relaxed) {
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.set_title("NeuroDeck");
                    }
                    return;
                }
                if let Some(win) = app.get_webview_window("main") {
                    let mm = left / 60;
                    let ss = left % 60;
                    let _ = win.set_title(&format!("NeuroDeck · ⚔ {:02}:{:02} — {}", mm, ss, label));
                }
                std::thread::sleep(Duration::from_secs(1));
            }
            if !cancel.load(Ordering::Relaxed) {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_title("NeuroDeck");
                }
                let title = if is_en {
                    "⚡ Focus Siege Complete!"
                } else {
                    "⚡ Боевой прорыв Фокус-осады!"
                };
                let body = if is_en {
                    format!("{} — {} weakened. Return to NeuroDeck.", label, target)
                } else {
                    format!("«{}» — {} ослаблен. Открой NeuroDeck.", label, target)
                };
                send_desktop_notification(title, &body);
            }
        });
        Ok(())
    }

    pub fn stop_focus_timer(&self) -> Result<()> {
        if let Ok(mut guard) = self.focus_cancel.lock() {
            if let Some(flag) = guard.take() {
                flag.store(true, Ordering::Relaxed);
            }
        }
        if let Some(win) = self.app.get_webview_window("main") {
            let _ = win.set_title("NeuroDeck");
        }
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
        self.app.exit(0);
        Ok(())
    }

    pub fn open_external_url(&self, url: String) -> Result<()> {
        let trimmed = url.trim();
        if !trimmed.starts_with("https://")
            || trimmed.len() > 2048
            || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
        {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        {
            let _ = Command::new("open").arg(trimmed).spawn();
        }
        #[cfg(target_os = "windows")]
        {
            let _ = Command::new("cmd").args(["/C", "start", "", trimmed]).spawn();
        }
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            let _ = Command::new("xdg-open").arg(trimmed).spawn();
        }
        Ok(())
    }
}
