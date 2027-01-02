use std::path::PathBuf;

use tauri::{AppHandle, Runtime};

use super::{install, version};
use crate::herdr::commands::blocking;
use crate::herdr::Error;
use crate::plugins::release::{Release, GITHUB};

const REPO: &str = "chqs-git/modulo-app";

#[tauri::command]
pub async fn update_check<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, Error> {
    if install::installed_app().is_none() {
        return Ok(None);
    }
    let release = blocking(|| Release::latest(GITHUB, REPO)).await?;
    Ok(version::newer(&release.tag, &app.package_info().version))
}

#[tauri::command]
pub async fn update_install() -> Result<(), Error> {
    installed_app()?;
    blocking(install::stage).await
}

#[tauri::command]
pub async fn update_restart<R: Runtime>(app: AppHandle<R>) -> Result<(), Error> {
    install::swap_after_quit(&installed_app()?)?;
    app.exit(0);
    Ok(())
}

fn installed_app() -> Result<PathBuf, Error> {
    install::installed_app()
        .ok_or_else(|| Error::new("refused", "this modulo was not put here by the installer"))
}
