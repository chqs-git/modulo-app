use std::sync::Arc;

use tauri::State;

use super::edit::Edit;
use super::focus;
use super::import::{self, Imported};
use super::store::{self, Layout};
use crate::herdr::commands::blocking;
use crate::herdr::{Client, Error};

#[tauri::command]
pub async fn spaces_read(client: State<'_, Arc<Client>>) -> Result<Layout, Error> {
    let client = client.inner().clone();
    blocking(move || store::read(&client)).await
}

#[tauri::command]
pub async fn spaces_edit(
    client: State<'_, Arc<Client>>,
    edit: Edit,
) -> Result<Option<String>, Error> {
    let client = client.inner().clone();
    blocking(move || Ok(store::edit(&client, &edit)?.created)).await
}

#[tauri::command]
pub async fn spaces_take_focus(client: State<'_, Arc<Client>>) -> Result<Option<String>, Error> {
    let client = client.inner().clone();
    blocking(move || focus::take(&client)).await
}

#[tauri::command]
pub async fn spaces_import(client: State<'_, Arc<Client>>) -> Result<Imported, Error> {
    let client = client.inner().clone();
    blocking(move || import::run(&client)).await
}
