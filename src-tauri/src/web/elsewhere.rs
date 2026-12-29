use tauri::{AppHandle, Runtime, Window};

use super::commands::{Going, WebPane};
use crate::herdr::Error;

pub fn show<R: Runtime>(_window: &Window<R>, panes: &[WebPane]) -> Result<(), Error> {
    if panes.iter().all(|pane| pane.place.is_none()) {
        return Ok(());
    }
    Err(unavailable())
}

pub fn go(_pane: &str, _going: &Going) -> Result<(), Error> {
    Err(unavailable())
}

pub fn take_picture(_pane: &str, _taken: impl Fn(Vec<u8>) + 'static) {}

pub fn has_focus<R: Runtime>(_window: &Window<R>) -> Result<bool, Error> {
    Ok(false)
}

pub fn popup_takes(_command: &str) -> bool {
    false
}

pub fn watch_presses<R: Runtime>(_app: &AppHandle<R>) {}

fn unavailable() -> Error {
    Error::new("unavailable", "web panes need macOS")
}
