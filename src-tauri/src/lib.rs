use serde::{Deserialize, Serialize};
use tauri_plugin_neurodeck::{
    FocusTimerConfig, NeuroDeckExt, NotificationStatus, PendingWidgetAction, ReminderConfig,
    WidgetItem, WidgetPayload,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeInfo {
    pub platform: &'static str,
    pub version: &'static str,
}

pub fn sanitize_text(input: &str, max_chars: usize) -> String {
    let cleaned: String = input
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let trimmed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = String::new();
    for (idx, ch) in trimmed.chars().enumerate() {
        if idx >= max_chars {
            break;
        }
        out.push(ch);
    }
    out
}

pub fn normalize_widget_payload(mut payload: WidgetPayload) -> WidgetPayload {
    payload.day = sanitize_text(&payload.day, 16);
    payload.kingdom = sanitize_text(&payload.kingdom, 64);
    payload.done = payload.done.min(payload.total);
    payload.pending = payload.pending.map(|p| p.min(payload.total));
    payload.items.truncate(3);
    payload.items = payload
        .items
        .into_iter()
        .map(|mut item: WidgetItem| {
            item.name = sanitize_text(&item.name, 36);
            item.icon = sanitize_text(&item.icon, 4);
            item
        })
        .collect();
    payload
}

pub fn normalize_reminder_config(mut config: ReminderConfig) -> ReminderConfig {
    config.hour = config.hour.min(23);
    config.min = config.min.min(59);
    config.title = sanitize_text(&config.title, 64);
    config.body = sanitize_text(&config.body, 140);
    if config.title.is_empty() {
        config.title = "NeuroDeck".to_string();
    }
    if config.body.is_empty() {
        config.body = "Отметь привычки дня".to_string();
    }
    config
}

#[tauri::command]
fn sync_widget_state(app: tauri::AppHandle, payload: WidgetPayload) -> Result<(), String> {
    let clean = normalize_widget_payload(payload);
    app.neurodeck()
        .update_widget(clean)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn consume_widget_actions(app: tauri::AppHandle) -> Result<Vec<PendingWidgetAction>, String> {
    app.neurodeck()
        .consume_pending_actions()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn schedule_reminders(app: tauri::AppHandle, config: ReminderConfig) -> Result<(), String> {
    let clean = normalize_reminder_config(config);
    app.neurodeck()
        .schedule_reminders(clean)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn trigger_haptic(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    let clean = sanitize_text(&kind, 16);
    app.neurodeck().haptic(clean).map_err(|e| e.to_string())
}

pub fn normalize_focus_timer_config(mut config: FocusTimerConfig) -> FocusTimerConfig {
    config.label = sanitize_text(&config.label, 48);
    config.target = sanitize_text(&config.target, 48);
    if config.label.is_empty() {
        config.label = "Фокус-осада".to_string();
    }
    if config.target.is_empty() {
        config.target = "Оплот Порока".to_string();
    }
    config.duration_secs = config.duration_secs.clamp(60, 7200);
    config.started_at_ms = config.started_at_ms.max(0);
    config
}

#[tauri::command]
fn start_focus_timer(app: tauri::AppHandle, config: FocusTimerConfig) -> Result<(), String> {
    let clean = normalize_focus_timer_config(config);
    app.neurodeck()
        .start_focus_timer(clean)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn stop_focus_timer(app: tauri::AppHandle) -> Result<(), String> {
    app.neurodeck()
        .stop_focus_timer()
        .map_err(|e| e.to_string())
}

pub fn normalize_shortcut_action(raw: &str) -> String {
    match raw.trim() {
        "voice_task" => "voice_task".to_string(),
        "day_ritual" => "day_ritual".to_string(),
        "strongholds" => "strongholds".to_string(),
        "deck" => "deck".to_string(),
        _ => String::new(),
    }
}

#[tauri::command]
fn start_voice_input(app: tauri::AppHandle) -> Result<String, String> {
    app.neurodeck()
        .start_voice_input()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn consume_launch_shortcut(app: tauri::AppHandle) -> Result<String, String> {
    app.neurodeck()
        .consume_launch_shortcut()
        .map(|s| normalize_shortcut_action(&s))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_notification_status(app: tauri::AppHandle) -> Result<NotificationStatus, String> {
    app.neurodeck()
        .get_notification_status()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn exit_app(app: tauri::AppHandle) -> Result<(), String> {
    app.neurodeck().exit_app().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_native_info() -> NativeInfo {
    NativeInfo {
        platform: if cfg!(target_os = "android") {
            "android"
        } else {
            "desktop"
        },
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_neurodeck::init())
        .invoke_handler(tauri::generate_handler![
            sync_widget_state,
            consume_widget_actions,
            schedule_reminders,
            trigger_haptic,
            start_focus_timer,
            stop_focus_timer,
            start_voice_input,
            consume_launch_shortcut,
            get_notification_status,
            exit_app,
            get_native_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running NeuroDeck Tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn widget_payload_is_clamped_and_sanitized() {
        let p = WidgetPayload {
            day: "2026-12-14\n".into(),
            streak: 12,
            done: 9,
            total: 4,
            pending: Some(9),
            kingdom: "Нед. 3/12\t·\nЛогова 2/5".into(),
            items: (1..=5)
                .map(|i| WidgetItem {
                    id: i,
                    name: format!("Привычка {} {}", i, "а".repeat(50)),
                    icon: "⚔".into(),
                    done: false,
                })
                .collect(),
        };
        let clean = normalize_widget_payload(p);
        assert_eq!(clean.day, "2026-12-14");
        assert_eq!(clean.kingdom, "Нед. 3/12 · Логова 2/5");
        assert_eq!(clean.done, 4);
        assert_eq!(clean.pending, Some(4));
        assert_eq!(clean.items.len(), 3);
        assert!(clean.items[0].name.chars().count() <= 36);

        let empty = normalize_widget_payload(WidgetPayload {
            day: "2026-12-17".into(),
            streak: 0,
            done: 5,
            total: 0,
            pending: Some(3),
            kingdom: "".into(),
            items: vec![],
        });
        assert_eq!(empty.done, 0);
        assert_eq!(empty.pending, Some(0));
    }

    #[test]
    fn reminder_config_clamps_time_and_defaults_empty_text() {
        let c = ReminderConfig {
            enabled: true,
            hour: 99,
            min: 75,
            title: "   ".into(),
            body: "\n\t".into(),
        };
        let clean = normalize_reminder_config(c);
        assert_eq!(clean.hour, 23);
        assert_eq!(clean.min, 59);
        assert_eq!(clean.title, "NeuroDeck");
        assert_eq!(clean.body, "Отметь привычки дня");
    }

    #[test]
    fn focus_timer_config_clamps_duration_and_defaults_empty_fields() {
        let cfg = FocusTimerConfig {
            label: " \n ".into(),
            target: "\t".into(),
            duration_secs: 5,
            started_at_ms: -500,
        };
        let clean = normalize_focus_timer_config(cfg);
        assert_eq!(clean.duration_secs, 60);
        assert_eq!(clean.started_at_ms, 0);
        assert_eq!(clean.label, "Фокус-осада");
        assert_eq!(clean.target, "Оплот Порока");
    }

    #[test]
    fn shortcut_action_is_strictly_whitelisted() {
        assert_eq!(normalize_shortcut_action("voice_task"), "voice_task");
        assert_eq!(normalize_shortcut_action(" day_ritual "), "day_ritual");
        assert_eq!(normalize_shortcut_action("strongholds"), "strongholds");
        assert_eq!(normalize_shortcut_action("deck"), "deck");
        assert_eq!(normalize_shortcut_action("javascript:alert(1)"), "");
        assert_eq!(normalize_shortcut_action(""), "");
    }
}
