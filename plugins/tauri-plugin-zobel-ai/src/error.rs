use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("unknown model {0}")]
    UnknownModel(String),
    #[error("the model is not downloaded")]
    NotDownloaded,
    #[error("whisper does not run on this device ({0})")]
    Unsupported(&'static str),
    #[error("cancelled")]
    Cancelled,
    #[error("the download does not match the model")]
    Corrupt,
    #[error("the audio is empty or not 16-bit PCM")]
    BadAudio,
    #[error("whisper failed: {0}")]
    Whisper(String),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Http(#[from] reqwest::Error),
}

impl Error {
    /// A stable name the app turns into a message.
    const fn code(&self) -> &'static str {
        match self {
            Self::UnknownModel(_) => "unknown_model",
            Self::NotDownloaded => "not_downloaded",
            Self::Unsupported(_) => "unsupported",
            Self::Cancelled => "cancelled",
            Self::Corrupt => "corrupt",
            Self::BadAudio => "bad_audio",
            Self::Whisper(_) => "whisper",
            Self::Io(_) => "io",
            Self::Http(_) => "network",
        }
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let mut error = serializer.serialize_struct("Error", 2)?;
        error.serialize_field("code", self.code())?;
        error.serialize_field("message", &self.to_string())?;
        error.end()
    }
}

pub type Result<T> = std::result::Result<T, Error>;
