use std::process::Command;

use tauri::{Runtime, Window};

use crate::herdr::commands::blocking;
use crate::herdr::Error;

const SCRIPT: &str = "on run {title, message}
display notification message with title title
end run";

// Answers whether it was shown.
#[tauri::command]
pub async fn notify_in_background<R: Runtime>(
    window: Window<R>,
    title: String,
    body: String,
) -> Result<bool, Error> {
    if window.is_focused().unwrap_or(false) {
        return Ok(false);
    }
    blocking(move || {
        let shown = Command::new("osascript")
            .args(["-e", SCRIPT, "--", &title, &body])
            .status();
        if shown.is_ok_and(|status| status.success()) {
            return Ok(true);
        }
        Err(Error::new("unavailable", "could not show a notification"))
    })
    .await
}
