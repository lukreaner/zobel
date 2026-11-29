//! The Whisper models Zobel offers, and fetching, checking and deleting them.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::error::{Error, Result};

/// whisper.cpp's own conversions on Hugging Face. Quantized: a fifth to a third of the full
/// size, close to its accuracy, and faster on a phone, whose memory bandwidth is the limit.
const SOURCE: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Model {
    pub(crate) id: &'static str,
    pub(crate) file: &'static str,
    pub(crate) bytes: u64,
    #[serde(skip)]
    pub(crate) sha256: &'static str,
    /// Peak memory while transcribing a voice message: the resident set measured with
    /// whisper.cpp 1.8.3 on the CPU (flash attention, greedy decoding) for 20 to 45 seconds
    /// of German speech, rounded up. Whisper works in windows of 30 seconds, so a longer
    /// message needs no more.
    pub(crate) ram_bytes: u64,
}

const MIB: u64 = 1024 * 1024;

pub(crate) const MODELS: &[Model] = &[
    Model {
        id: "tiny",
        file: "ggml-tiny-q5_1.bin",
        bytes: 32_152_673,
        sha256: "818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7",
        ram_bytes: 130 * MIB,
    },
    Model {
        id: "base",
        file: "ggml-base-q5_1.bin",
        bytes: 59_707_625,
        sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
        ram_bytes: 210 * MIB,
    },
    Model {
        id: "small",
        file: "ggml-small-q5_1.bin",
        bytes: 190_085_487,
        sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
        ram_bytes: 410 * MIB,
    },
    Model {
        id: "medium",
        file: "ggml-medium-q5_0.bin",
        bytes: 539_212_467,
        sha256: "19fea4b380c3a618ec4723c3eef2eb785ffba0d0538cf43f8f235e7b3b34220f",
        ram_bytes: 860 * MIB,
    },
    Model {
        id: "large-v3-turbo",
        file: "ggml-large-v3-turbo-q5_0.bin",
        bytes: 574_041_195,
        sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
        ram_bytes: 780 * MIB,
    },
];

pub(crate) fn find(id: &str) -> Result<&'static Model> {
    MODELS
        .iter()
        .find(|model| model.id == id)
        .ok_or_else(|| Error::UnknownModel(id.to_owned()))
}

pub(crate) fn path(dir: &Path, model: &Model) -> PathBuf {
    dir.join(model.file)
}

fn partial_path(dir: &Path, model: &Model) -> PathBuf {
    dir.join(format!("{}.part", model.file))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Installed {
    pub(crate) id: &'static str,
    /// Bytes of an interrupted download that the next one continues from.
    pub(crate) partial_bytes: u64,
    pub(crate) downloaded: bool,
}

pub(crate) fn installed(dir: &Path) -> Vec<Installed> {
    MODELS
        .iter()
        .map(|model| Installed {
            id: model.id,
            downloaded: std::fs::metadata(path(dir, model))
                .is_ok_and(|meta| meta.len() == model.bytes),
            partial_bytes: std::fs::metadata(partial_path(dir, model)).map_or(0, |meta| meta.len()),
        })
        .collect()
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Progress {
    pub(crate) received_bytes: u64,
    pub(crate) total_bytes: u64,
}

/// Downloads a model next to the others. An interrupted download is kept and continued
/// with a range request; the file only gets its name once its SHA-256 matches, so a model
/// that is there is always whole.
pub(crate) async fn download(
    dir: &Path,
    model: &Model,
    cancel: Arc<AtomicBool>,
    mut progress: impl FnMut(Progress),
) -> Result<()> {
    tokio::fs::create_dir_all(dir).await?;
    let partial = partial_path(dir, model);
    let mut hasher = Sha256::new();
    let mut received = hash_existing(&partial, model.bytes, &mut hasher).await?;

    // Sable's own TLS setup and proxy. A bare reqwest client on Android picks rustls's
    // platform verifier, which panics there, and the release build aborts on a panic.
    let client =
        sable_core::tls::apply(reqwest::Client::builder().connect_timeout(Duration::from_secs(20)))
            .build()?;
    let mut request = client.get(format!("{SOURCE}{}", model.file));
    if received > 0 {
        request = request.header(reqwest::header::RANGE, format!("bytes={received}-"));
    }
    let mut response = request.send().await?.error_for_status()?;
    let resumed = response.status() == reqwest::StatusCode::PARTIAL_CONTENT;
    if received > 0 && !resumed {
        received = 0;
        hasher = Sha256::new();
    }
    let mut file = tokio::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(resumed)
        .truncate(!resumed)
        .open(&partial)
        .await?;

    progress(Progress {
        received_bytes: received,
        total_bytes: model.bytes,
    });
    let mut reported = Instant::now();
    while let Some(chunk) = response.chunk().await? {
        if cancel.load(Ordering::Relaxed) {
            file.flush().await?;
            return Err(Error::Cancelled);
        }
        received += chunk.len() as u64;
        if received > model.bytes {
            drop(file);
            let _ = tokio::fs::remove_file(&partial).await;
            return Err(Error::Corrupt);
        }
        hasher.update(&chunk);
        file.write_all(&chunk).await?;
        if reported.elapsed() >= Duration::from_millis(200) {
            reported = Instant::now();
            progress(Progress {
                received_bytes: received,
                total_bytes: model.bytes,
            });
        }
    }
    file.flush().await?;
    file.sync_all().await?;
    drop(file);

    if received != model.bytes || hex::encode(hasher.finalize()) != model.sha256 {
        let _ = tokio::fs::remove_file(&partial).await;
        return Err(Error::Corrupt);
    }
    tokio::fs::rename(&partial, path(dir, model)).await?;
    progress(Progress {
        received_bytes: received,
        total_bytes: model.bytes,
    });
    Ok(())
}

async fn hash_existing(partial: &Path, limit: u64, hasher: &mut Sha256) -> Result<u64> {
    let Ok(mut file) = tokio::fs::File::open(partial).await else {
        return Ok(0);
    };
    let length = file.metadata().await?.len();
    if length >= limit {
        drop(file);
        tokio::fs::remove_file(partial).await?;
        return Ok(0);
    }
    let mut buffer = vec![0; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer).await?;
        if read == 0 {
            break;
        }
        hasher.update(buffer.get(..read).unwrap_or_default());
    }
    Ok(length)
}

pub(crate) fn delete(dir: &Path, model: &Model) -> Result<()> {
    for file in [path(dir, model), partial_path(dir, model)] {
        match std::fs::remove_file(file) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_and_files_are_unique() {
        for (index, model) in MODELS.iter().enumerate() {
            assert_eq!(model.sha256.len(), 64, "{}", model.id);
            assert!(model.ram_bytes > model.bytes, "{}", model.id);
            for other in &MODELS[index + 1..] {
                assert_ne!(model.id, other.id);
                assert_ne!(model.file, other.file);
            }
        }
    }

    #[test]
    fn finds_models_by_id() {
        assert_eq!(find("base").unwrap().file, "ggml-base-q5_1.bin");
        assert!(matches!(find("huge"), Err(Error::UnknownModel(_))));
    }

    #[test]
    fn deleting_a_missing_model_is_fine() {
        let dir = std::env::temp_dir().join(format!("zobel-ai-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let model = find("tiny").unwrap();
        std::fs::write(partial_path(&dir, model), b"half").unwrap();
        assert_eq!(
            installed(&dir)
                .iter()
                .find(|m| m.id == "tiny")
                .unwrap()
                .partial_bytes,
            4
        );
        delete(&dir, model).unwrap();
        delete(&dir, model).unwrap();
        assert!(!partial_path(&dir, model).exists());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
