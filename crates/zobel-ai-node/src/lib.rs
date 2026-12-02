//! Zobel: Whisper for the desktop app, loaded by `electron/src/zobel-ai.ts`. See "AI" in
//! `docs/zobel.md`.
//!
//! The work is done by the modules of `plugins/tauri-plugin-zobel-ai`, compiled into this crate
//! as they are, so the desktop runs the same downloads, checks and transcription as Android.
//! Errors reach JavaScript as JSON `{ code, message }` in the error's message, which the app
//! turns into a message as it does the plugin's.

#![expect(
    clippy::missing_errors_doc,
    reason = "every error is the module's `{ code, message }`, described above"
)]
#![expect(
    clippy::needless_pass_by_value,
    reason = "napi functions take their arguments by value, as the plugin's Tauri commands do"
)]

#[path = "../../../plugins/tauri-plugin-zobel-ai/src/device.rs"]
mod device;
#[path = "../../../plugins/tauri-plugin-zobel-ai/src/error.rs"]
#[expect(unreachable_pub, reason = "public for the plugin, which exports them")]
mod error;
#[path = "../../../plugins/tauri-plugin-zobel-ai/src/models.rs"]
mod models;
#[path = "../../../plugins/tauri-plugin-zobel-ai/src/whisper.rs"]
mod whisper;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use napi::bindgen_prelude::{Buffer, PromiseRaw};
use napi::{Env, Status};
use napi_derive::napi;
use serde::Serialize;

struct ZobelAi {
    models_dir: PathBuf,
    whisper: Arc<whisper::Whisper>,
    downloads: Mutex<HashMap<&'static str, Download>>,
    /// How far the running transcription is, in percent, or -1.
    transcribing: Arc<AtomicI32>,
}

struct Download {
    cancel: Arc<AtomicBool>,
    progress: Arc<Mutex<models::Progress>>,
}

static STATE: OnceLock<ZobelAi> = OnceLock::new();

fn state() -> napi::Result<&'static ZobelAi> {
    STATE
        .get()
        .ok_or_else(|| napi::Error::new(Status::GenericFailure, "zobel-ai is not set up"))
}

fn failed(error: &error::Error) -> napi::Error {
    let json = serde_json::to_string(error).unwrap_or_else(|_| error.to_string());
    napi::Error::new(Status::GenericFailure, json)
}

fn json(value: &impl Serialize) -> napi::Result<String> {
    serde_json::to_string(value)
        .map_err(|error| napi::Error::new(Status::GenericFailure, error.to_string()))
}

/// Sets where the models are kept. Called once, before anything else.
#[napi]
pub fn init(models_dir: String) {
    // whisper.cpp and ggml print their progress to stderr otherwise.
    whisper_rs::install_logging_hooks();
    let _ = STATE.set(ZobelAi {
        models_dir: PathBuf::from(models_dir),
        whisper: Arc::default(),
        downloads: Mutex::default(),
        transcribing: Arc::new(AtomicI32::new(-1)),
    });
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
struct WhisperStatus {
    unsupported: Option<&'static str>,
    threads: usize,
    models: Vec<ModelStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AiStatus {
    memory: Option<device::Memory>,
    whisper: WhisperStatus,
}

/// As the plugin's `status`, as JSON.
#[napi]
pub fn status() -> napi::Result<String> {
    let state = state()?;
    let downloads = state
        .downloads
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    let installed = models::installed(&state.models_dir);
    json(&AiStatus {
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
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    downloads: HashMap<&'static str, models::Progress>,
    /// Percent of the running transcription, or none.
    transcription: Option<i32>,
}

/// What the downloads and the transcription have done so far, as JSON; the app asks for it
/// while they run.
#[napi]
pub fn progress() -> napi::Result<String> {
    let state = state()?;
    let downloads = state
        .downloads
        .lock()
        .unwrap_or_else(PoisonError::into_inner);
    let percent = state.transcribing.load(Ordering::SeqCst);
    json(&Progress {
        downloads: downloads
            .iter()
            .map(|(id, download)| {
                (
                    *id,
                    *download
                        .progress
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner),
                )
            })
            .collect(),
        transcription: (percent >= 0).then_some(percent),
    })
}

/// Downloads a model; a second request for the same one takes over from the first.
#[napi]
pub fn download_model(env: &Env, id: String) -> napi::Result<PromiseRaw<'_, ()>> {
    let state = state()?;
    let model = models::find(&id).map_err(|error| failed(&error))?;
    let cancel = Arc::new(AtomicBool::new(false));
    let progress = Arc::new(Mutex::new(models::Progress {
        received_bytes: 0,
        total_bytes: model.bytes,
    }));
    {
        let mut downloads = state
            .downloads
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Some(running) = downloads.get(model.id) {
            running.cancel.store(true, Ordering::SeqCst);
        }
        downloads.insert(
            model.id,
            Download {
                cancel: Arc::clone(&cancel),
                progress: Arc::clone(&progress),
            },
        );
    }
    env.spawn_future(async move {
        let result = models::download(&state.models_dir, model, Arc::clone(&cancel), |now| {
            *progress.lock().unwrap_or_else(PoisonError::into_inner) = now;
        })
        .await;
        let mut downloads = state
            .downloads
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if downloads
            .get(model.id)
            .is_some_and(|current| Arc::ptr_eq(&current.cancel, &cancel))
        {
            downloads.remove(model.id);
        }
        result.map_err(|error| failed(&error))
    })
}

#[napi]
pub fn cancel_download(id: String) -> napi::Result<()> {
    let state = state()?;
    if let Some(download) = state
        .downloads
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .get(id.as_str())
    {
        download.cancel.store(true, Ordering::SeqCst);
    }
    Ok(())
}

#[napi]
pub fn delete_model(id: String) -> napi::Result<()> {
    let state = state()?;
    let model = models::find(&id).map_err(|error| failed(&error))?;
    cancel_download(id)?;
    state.whisper.release(Some(model.id));
    models::delete(&state.models_dir, model).map_err(|error| failed(&error))
}

/// Transcribes 16 kHz mono 16-bit little-endian PCM; resolves with the transcript as JSON.
#[napi]
pub fn transcribe(
    env: &Env,
    model: String,
    language: Option<String>,
    pcm: Buffer,
) -> napi::Result<PromiseRaw<'_, String>> {
    let state = state()?;
    if let Some(reason) = device::whisper_unsupported() {
        return Err(failed(&error::Error::Unsupported(reason)));
    }
    let model = models::find(&model).map_err(|error| failed(&error))?;
    let pcm = whisper::pcm_from_le_bytes(&pcm).map_err(|error| failed(&error))?;
    let path = models::path(&state.models_dir, model);
    let whisper = Arc::clone(&state.whisper);
    let language = language.filter(|code| !code.is_empty() && code != "auto");
    let transcribing = Arc::clone(&state.transcribing);
    env.spawn_future(async move {
        transcribing.store(0, Ordering::SeqCst);
        let progress = Arc::clone(&transcribing);
        let result = tokio::task::spawn_blocking(move || {
            whisper.transcribe(
                whisper::Request {
                    model: model.id,
                    path: &path,
                    pcm,
                    language: language.as_deref(),
                    threads: device::whisper_threads(),
                },
                move |percent| progress.store(percent, Ordering::SeqCst),
            )
        })
        .await;
        transcribing.store(-1, Ordering::SeqCst);
        let transcript = result
            .map_err(|error| napi::Error::new(Status::GenericFailure, error.to_string()))?
            .map_err(|error| failed(&error))?;
        json(&transcript)
    })
}

#[napi]
pub fn cancel_transcription() -> napi::Result<()> {
    state()?.whisper.cancel();
    Ok(())
}
