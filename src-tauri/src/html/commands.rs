use std::sync::Arc;

use tauri::State;

use super::page::{self, Report, Shown};
use crate::herdr::commands::blocking;
use crate::herdr::{Client, Error};

#[tauri::command]
pub async fn html_read(
    client: State<'_, Arc<Client>>,
    pane: String,
) -> Result<Option<Shown>, Error> {
    let client = client.inner().clone();
    blocking(move || Ok(page::find(&client, &pane)?.map(Shown::from))).await
}

#[tauri::command]
pub async fn html_report(
    client: State<'_, Arc<Client>>,
    pane: String,
    report: Report,
) -> Result<(), Error> {
    let client = client.inner().clone();
    blocking(move || page::report(&client, &pane, &report)).await
}
