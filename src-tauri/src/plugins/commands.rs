use tauri::{AppHandle, Runtime};

use super::folders::{is_plain, Folders, Plugin};
use super::{failed, log, refused, versions};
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
    check_name(&plugin)?;
    let folders = Folders::of(&app)?;
    blocking(move || log::append(&folders.logs, &plugin, &text).map_err(failed)).await
}

#[tauri::command]
pub async fn plugins_confirm<R: Runtime>(
    app: AppHandle<R>,
    plugin: String,
    stamp: String,
) -> Result<(), Error> {
    check_name(&plugin)?;
    let installed = Folders::of(&app)?.installed;
    blocking(move || versions::confirm(&installed, &plugin, &stamp).map_err(failed)).await
}

#[tauri::command]
pub async fn plugins_go_back<R: Runtime>(
    app: AppHandle<R>,
    plugin: String,
    stamp: String,
) -> Result<bool, Error> {
    check_name(&plugin)?;
    let installed = Folders::of(&app)?.installed;
    blocking(move || versions::go_back(&installed, &plugin, &stamp).map_err(failed)).await
}

fn check_name(plugin: &str) -> Result<(), Error> {
    if is_plain(plugin) {
        return Ok(());
    }
    Err(refused(format!("“{plugin}” is not a plugin")))
}
