/// All answered by the Android plugin.
const COMMANDS: &[&str] = &["update_widget", "put_avatar", "insert_appointment"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
