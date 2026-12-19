const COMMANDS: &[&str] = &[
    "update_widget",
    "consume_pending_actions",
    "schedule_reminders",
    "haptic",
    "start_focus_timer",
    "stop_focus_timer",
    "start_voice_input",
    "consume_launch_shortcut",
    "get_notification_status",
    "exit_app",
    "open_external_url",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
