use tauri::{AppHandle, Runtime};

use super::folders::{is_plain, Folders, Plugin};
use super::log;
use crate::herdr::commands::blocking;
use crate::herdr::Error;

#[tauri::command]
pub async fn plugins_list<R: Runtime>(app: AppHandle<R>) -> Result<Vec<Plugin>, Error> {
    let folders = Folders::of(&app)?;
    blocking(move || folders.list().map_err(failed)).await
}

#[tauri::command]
pub async fn plugins_log<R: Runtime>(
    app: AppHandle<R>,
    plugin: String,
    text: String,
) -> Result<(), Error> {
    if !is_plain(&plugin) {
        return Err(Error::new("refused", format!("“{plugin}” is not a plugin")));
    }
    let folders = Folders::of(&app)?;
    blocking(move || log::append(&folders.logs, &plugin, &text).map_err(failed)).await
}

fn failed(error: std::io::Error) -> Error {
    Error::new("unavailable", format!("could not use the plugins: {error}"))
}
