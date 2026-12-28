//! Whisper on the device's CPU through whisper.cpp.
//!
//! Nothing runs and nothing stays in memory unless a voice message is being transcribed:
//! the model is loaded for the first one and let go a minute after the last, so a phone
//! does not carry hundreds of megabytes around for a feature it uses now and then.

use std::ffi::{c_int, c_void};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde::Serialize;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use crate::error::{Error, Result};

const IDLE: Duration = Duration::from_secs(60);
const SAMPLE_RATE: usize = 16_000;

struct Loaded {
    model: &'static str,
    context: WhisperContext,
}

#[derive(Default)]
pub(crate) struct Whisper {
    loaded: Mutex<Option<Loaded>>,
    /// Counts transcriptions, so a pending unload knows whether another came since.
    uses: AtomicU64,
    abort: Arc<AtomicBool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Transcript {
    pub(crate) text: String,
    /// What Whisper heard, as an ISO 639-1 code, when it was asked to detect it.
    pub(crate) language: Option<String>,
    pub(crate) seconds: f32,
    /// UTF-16 offsets into text and milliseconds into the recording, for JS.
    pub(crate) cues: Vec<(usize, i64)>,
}

pub(crate) struct Request<'a> {
    pub(crate) model: &'static str,
    pub(crate) path: &'a Path,
    pub(crate) pcm: Vec<f32>,
    pub(crate) language: Option<&'a str>,
    pub(crate) threads: usize,
}

impl Whisper {
    /// Runs on the calling thread for as long as the transcription takes; callers put it on
    /// a blocking thread. One transcription at a time: a second waits for the model.
    pub(crate) fn transcribe(
        self: &Arc<Self>,
        request: Request<'_>,
        progress: impl FnMut(i32) + 'static,
    ) -> Result<Transcript> {
        if request.pcm.is_empty() {
            return Err(Error::BadAudio);
        }
        let started = Instant::now();
        let mut loaded = self.loaded.lock().unwrap_or_else(PoisonError::into_inner);
        self.uses.fetch_add(1, Ordering::SeqCst);
        self.abort.store(false, Ordering::SeqCst);

        if loaded
            .as_ref()
            .is_none_or(|current| current.model != request.model)
        {
            // The old model goes first, so two never sit in memory together.
            *loaded = None;
            let path = request.path.to_str().ok_or(Error::NotDownloaded)?;
            if !request.path.is_file() {
                return Err(Error::NotDownloaded);
            }
            let mut parameters = WhisperContextParameters::default();
            parameters.use_gpu(false).flash_attn(true);
            let context = WhisperContext::new_with_params(path, parameters)
                .map_err(|error| Error::Whisper(error.to_string()))?;
            *loaded = Some(Loaded {
                model: request.model,
                context,
            });
        }
        let Some(current) = loaded.as_ref() else {
            return Err(Error::NotDownloaded);
        };
        let language = request.language;
        let result = run(
            &current.context,
            request.pcm,
            language,
            request.threads,
            Arc::clone(&self.abort),
            progress,
        );
        drop(loaded);
        self.unload_when_idle();
        if self.abort.load(Ordering::SeqCst) {
            return Err(Error::Cancelled);
        }
        let (text, language, cues) = result?;
        Ok(Transcript {
            text,
            language,
            seconds: started.elapsed().as_secs_f32(),
            cues,
        })
    }

    pub(crate) fn cancel(&self) {
        self.abort.store(true, Ordering::SeqCst);
    }

    /// Lets go of the model now, unless a transcription is using it.
    pub(crate) fn release(&self, model: Option<&str>) {
        if let Ok(mut loaded) = self.loaded.try_lock()
            && model.is_none_or(|id| loaded.as_ref().is_some_and(|current| current.model == id))
        {
            *loaded = None;
        }
    }

    fn unload_when_idle(self: &Arc<Self>) {
        let uses = self.uses.load(Ordering::SeqCst);
        let whisper = Arc::downgrade(self);
        std::thread::spawn(move || {
            std::thread::sleep(IDLE);
            if let Some(whisper) = whisper.upgrade()
                && whisper.uses.load(Ordering::SeqCst) == uses
            {
                whisper.release(None);
            }
        });
    }
}

type TimedText = (String, Option<String>, Vec<(usize, i64)>);

fn run(
    context: &WhisperContext,
    mut pcm: Vec<f32>,
    language: Option<&str>,
    threads: usize,
    abort: Arc<AtomicBool>,
    progress: impl FnMut(i32) + 'static,
) -> Result<TimedText> {
    let mut state = context
        .create_state()
        .map_err(|error| Error::Whisper(error.to_string()))?;
    // Greedy decoding: beam search finds a little more in hard audio but takes several
    // times the work, and a voice message is mostly one clear speaker.
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_n_threads(i32::try_from(threads).unwrap_or(4));
    params.set_language(Some(language.unwrap_or("auto")));
    params.set_translate(false);
    params.set_no_context(true);
    params.set_no_timestamps(false);
    params.set_suppress_blank(true);
    params.set_suppress_nst(true);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_special(false);
    params.set_print_timestamps(false);
    // Both live until `full` has returned, which is all the callbacks need.
    let mut sink: Progress = Box::new(progress);
    install_callbacks(&mut params, &abort, &mut sink);

    // whisper.cpp wants at least a second.
    if pcm.len() < SAMPLE_RATE + SAMPLE_RATE / 10 {
        pcm.resize(SAMPLE_RATE + SAMPLE_RATE / 10, 0.0);
    }
    state
        .full(params, &pcm)
        .map_err(|error| Error::Whisper(error.to_string()))?;

    let mut text = String::new();
    let mut cues = Vec::new();
    let mut offset = 0;
    for segment in state.as_iter() {
        let part = segment
            .to_str_lossy()
            .map_err(|error| Error::Whisper(error.to_string()))?;
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        if !text.is_empty() {
            text.push(' ');
            offset += 1;
        }
        // Whisper gives centiseconds. Offsets avoid storing or syncing the text twice.
        cues.push((offset, segment.start_timestamp().max(0) * 10));
        text.push_str(part);
        offset += part.encode_utf16().count();
    }
    let language = (language.is_none())
        .then(|| whisper_rs::get_lang_str(state.full_lang_id_from_state()))
        .flatten()
        .map(str::to_owned);
    Ok((text, language, cues))
}

type Progress = Box<dyn FnMut(i32)>;

/// whisper-rs 0.16's `set_abort_callback_safe` hands whisper.cpp a pointer of another type
/// than its trampoline reads, and `set_progress_callback_safe` leaks its closure on every
/// call. These take the raw route instead: each callback gets a pointer to exactly what it
/// reads, owned by `run`.
///
/// The caller keeps `abort` and `sink` alive and in place until `full` with these `params`
/// has returned.
#[expect(
    unsafe_code,
    reason = "whisper.cpp's callbacks are C functions with a data pointer"
)]
fn install_callbacks(
    params: &mut FullParams<'_, '_>,
    abort: &Arc<AtomicBool>,
    sink: &mut Progress,
) {
    let flag: *const AtomicBool = Arc::as_ptr(abort);
    let progress: *mut Progress = sink;
    // SAFETY: `should_abort` matches `ggml_abort_callback` and only reads its data pointer.
    unsafe { params.set_abort_callback(Some(should_abort)) };
    // SAFETY: the flag outlives `full`, as the caller promises; it is only read, atomically.
    unsafe { params.set_abort_callback_user_data(flag.cast_mut().cast::<c_void>()) };
    // SAFETY: `report_progress` matches `whisper_progress_callback`.
    unsafe { params.set_progress_callback(Some(report_progress)) };
    // SAFETY: the sink outlives `full`, as the caller promises, and only whisper.cpp's
    // calling thread uses it while `full` runs.
    unsafe { params.set_progress_callback_user_data(progress.cast::<c_void>()) };
}

#[expect(unsafe_code, reason = "called by whisper.cpp")]
unsafe extern "C" fn should_abort(data: *mut c_void) -> bool {
    // SAFETY: `data` is the `AtomicBool` that `install_callbacks` was given, still alive.
    let flag = unsafe { &*data.cast::<AtomicBool>() };
    flag.load(Ordering::Relaxed)
}

#[expect(unsafe_code, reason = "called by whisper.cpp")]
unsafe extern "C" fn report_progress(
    _context: *mut whisper_rs::whisper_rs_sys::whisper_context,
    _state: *mut whisper_rs::whisper_rs_sys::whisper_state,
    progress: c_int,
    data: *mut c_void,
) {
    // SAFETY: `data` is the `Progress` that `install_callbacks` was given, still alive and
    // used by no one else while whisper.cpp runs.
    let sink = unsafe { &mut *data.cast::<Progress>() };
    sink(progress);
}

/// 16-bit little-endian PCM to the floats Whisper takes.
pub(crate) fn pcm_from_le_bytes(bytes: &[u8]) -> Result<Vec<f32>> {
    if bytes.is_empty() || !bytes.len().is_multiple_of(2) {
        return Err(Error::BadAudio);
    }
    Ok(bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| f32::from(i16::from_le_bytes(*pair)) / 32768.0)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_pcm() {
        let pcm = pcm_from_le_bytes(&[0, 0, 0xff, 0x7f, 0, 0x80]).unwrap();
        assert_eq!(pcm[0], 0.0);
        assert!((pcm[1] - 1.0).abs() < 0.001);
        assert_eq!(pcm[2], -1.0);
        assert!(pcm_from_le_bytes(&[1]).is_err());
        assert!(pcm_from_le_bytes(&[]).is_err());
    }
}
