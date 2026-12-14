const COMMANDS: &[&str] = &[
    "update_widget",
    "consume_pending_actions",
    "schedule_reminders",
    "haptic",
    "exit_app",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
