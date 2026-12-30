use std::sync::Arc;

use tauri::State;

use super::given::GivenPages;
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

#[tauri::command]
pub fn html_give(given: State<GivenPages>, html: String) -> u32 {
    given.add(html)
}

#[tauri::command]
pub fn html_take_back(given: State<GivenPages>, id: u32) {
    given.remove(id);
}
