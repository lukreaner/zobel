//! Zobel's AI features that run on the device. See "AI" in `docs/zobel.md`.
//!
//! - Whisper (whisper.cpp) turns voice messages into text with a model the user downloads.
//! - On Android, the commands `system_*` reach ML Kit's speech recognition, which the
//!   system provides; they are answered by `android/…/ZobelAiPlugin.kt`.

#![allow(
    clippy::needless_pass_by_value,
    reason = "Tauri commands take their state and arguments by value"
)]

mod device;
mod error;
mod models;
mod whisper;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime, State};

pub use error::{Error, Result};

struct ZobelAi {
    models_dir: PathBuf,
    whisper: Arc<whisper::Whisper>,
    downloads: Mutex<HashMap<&'static str, Arc<AtomicBool>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WhisperStatus {
    /// Why Whisper cannot run here (`cpu`), or none.
    unsupported: Option<&'static str>,
    threads: usize,
    models: Vec<ModelStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ModelStatus {
    #[serde(flatten)]
    model: models::Model,
    #[serde(flatten)]
    installed: models::Installed,
    downloading: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Status {
    memory: Option<device::Memory>,
    whisper: WhisperStatus,
}

#[tauri::command]
fn status(state: State<'_, ZobelAi>) -> Status {
    let downloads = state
        .downloads
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    let installed = models::installed(&state.models_dir);
    Status {
        memory: device::memory(),
        whisper: WhisperStatus {
            unsupported: device::whisper_unsupported(),
            threads: device::whisper_threads(),
            models: models::MODELS
                .iter()
                .zip(installed)
                .map(|(model, installed)| ModelStatus {
                    model: *model,
                    installed,
                    downloading: downloads.contains_key(model.id),
                })
                .collect(),
        },
    }
}

#[tauri::command]
async fn download_model(
    state: State<'_, ZobelAi>,
    id: String,
    on_progress: Channel<models::Progress>,
) -> Result<()> {
    let model = models::find(&id)?;
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut downloads = state
            .downloads
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(running) = downloads.get(model.id) {
            // A second request for the same model takes over the progress of the first.
            running.store(true, Ordering::SeqCst);
        }
        downloads.insert(model.id, Arc::clone(&cancel));
    }
    let result = models::download(&state.models_dir, model, Arc::clone(&cancel), |progress| {
        let _ = on_progress.send(progress);
    })
    .await;
    let mut downloads = state
        .downloads
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    if downloads
        .get(model.id)
        .is_some_and(|current| Arc::ptr_eq(current, &cancel))
    {
        downloads.remove(model.id);
    }
    result
}

#[tauri::command]
fn cancel_download(state: State<'_, ZobelAi>, id: String) {
    if let Some(cancel) = state
        .downloads
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .get(id.as_str())
    {
        cancel.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
fn delete_model(state: State<'_, ZobelAi>, id: String) -> Result<()> {
    let model = models::find(&id)?;
    cancel_download(state.clone(), id);
    state.whisper.release(Some(model.id));
    models::delete(&state.models_dir, model)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TranscribeArgs {
    model: String,
    /// An ISO 639-1 code, or none to let Whisper detect the language.
    language: Option<String>,
    /// 16 kHz mono 16-bit little-endian PCM, base64: Android's IPC carries no raw bodies.
    pcm: String,
}

#[tauri::command]
async fn transcribe(
    state: State<'_, ZobelAi>,
    request: TranscribeArgs,
    on_progress: Channel<i32>,
) -> Result<whisper::Transcript> {
    if let Some(reason) = device::whisper_unsupported() {
        return Err(Error::Unsupported(reason));
    }
    let model = models::find(&request.model)?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(request.pcm.as_bytes())
        .map_err(|_| Error::BadAudio)?;
    let pcm = whisper::pcm_from_le_bytes(&bytes)?;
    drop(bytes);
    let path = models::path(&state.models_dir, model);
    let whisper = Arc::clone(&state.whisper);
    let language = request
        .language
        .filter(|code| !code.is_empty() && code != "auto");
    tauri::async_runtime::spawn_blocking(move || {
        whisper.transcribe(
            whisper::Request {
                model: model.id,
                path: &path,
                pcm,
                language: language.as_deref(),
                threads: device::whisper_threads(),
            },
            move |percent| {
                let _ = on_progress.send(percent);
            },
        )
    })
    .await
    .map_err(|error| Error::Whisper(error.to_string()))?
}

#[tauri::command]
fn cancel_transcription(state: State<'_, ZobelAi>) {
    state.whisper.cancel();
}

#[must_use]
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::<R>::new("zobel-ai")
        .invoke_handler(tauri::generate_handler![
            status,
            download_model,
            cancel_download,
            delete_model,
            transcribe,
            cancel_transcription,
        ])
        .setup(|app, api| {
            // whisper.cpp and ggml print their progress to stderr otherwise.
            whisper_rs::install_logging_hooks();
            app.manage(ZobelAi {
                models_dir: app.path().app_data_dir()?.join("whisper-models"),
                whisper: Arc::default(),
                downloads: Mutex::default(),
            });
            #[cfg(target_os = "android")]
            api.register_android_plugin("io.github.lukreaner.zobel.ai", "ZobelAiPlugin")?;
            #[cfg(not(target_os = "android"))]
            let _ = api;
            Ok(())
        })
        .build()
}
