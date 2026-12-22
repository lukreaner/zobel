//! Zobel outside the app on Android: the widget with the chats and the calendar's form for a new
//! appointment, both in `android/`. Elsewhere the plugin is there and has no commands.

use tauri::Runtime;
use tauri::plugin::{Builder, TauriPlugin};

#[must_use]
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("zobel-home")
        .setup(|_app, api| {
            #[cfg(target_os = "android")]
            api.register_android_plugin("io.github.lukreaner.zobel.home", "ZobelHomePlugin")?;
            #[cfg(not(target_os = "android"))]
            let _ = api;
            Ok(())
        })
        .build()
}
