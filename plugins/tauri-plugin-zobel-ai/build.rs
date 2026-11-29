const COMMANDS: &[&str] = &[
    "status",
    "download_model",
    "cancel_download",
    "delete_model",
    "transcribe",
    "cancel_transcription",
    // Answered by the Android plugin (ML Kit).
    "system_status",
    "system_download",
    "system_transcribe",
    "system_cancel",
    "check_permissions",
    "request_permissions",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
