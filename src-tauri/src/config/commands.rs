use std::path::PathBuf;
use std::process::Command;

use tauri::{AppHandle, Manager, Runtime};

use super::file;
use crate::herdr::commands::blocking;
use crate::herdr::Error;

#[tauri::command]
pub async fn config_read<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, Error> {
    let path = path(&app)?;
    blocking(move || file::read(&path).map_err(failed)).await
}

#[tauri::command]
pub async fn config_write<R: Runtime>(app: AppHandle<R>, text: String) -> Result<(), Error> {
    let path = path(&app)?;
    blocking(move || file::write(&path, &text).map_err(failed)).await
}

#[tauri::command]
pub async fn config_open<R: Runtime>(app: AppHandle<R>) -> Result<(), Error> {
    let path = path(&app)?;
    blocking(move || {
        // `-t` is the text editor: the app for JSON files may not be one that edits them.
        let opened = Command::new("open").arg("-t").arg(&path).status();
        if opened.is_ok_and(|status| status.success()) {
            return Ok(());
        }
        Err(Error::new(
            "unavailable",
            format!("could not open {}", path.display()),
        ))
    })
    .await
}

fn path<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, Error> {
    Ok(app.path().home_dir()?.join(".modulo/config.json"))
}

fn failed(error: std::io::Error) -> Error {
    Error::new("unavailable", error.to_string())
}
