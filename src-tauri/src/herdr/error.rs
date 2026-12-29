use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Serialize)]
pub struct Error {
    pub kind: String,
    pub message: String,
}

impl Error {
    pub fn new(kind: &str, message: impl Into<String>) -> Self {
        Self {
            kind: kind.into(),
            message: message.into(),
        }
    }

    pub fn disconnected() -> Self {
        Self::new("disconnected", "lost the connection to herdr-core")
    }

    pub fn timeout() -> Self {
        Self::new("timeout", "herdr-core did not answer")
    }

    pub fn from_core(error: &Value) -> Self {
        let kind = error["data"]["kind"].as_str().or(error["kind"].as_str());
        let message = error["message"].as_str().unwrap_or("herdr-core failed");
        Self::new(kind.unwrap_or("unknown"), message)
    }
}

impl From<tauri::Error> for Error {
    fn from(error: tauri::Error) -> Self {
        Self::new("internal", error.to_string())
    }
}
