use std::sync::mpsc;
use std::time::Duration;

use serde::Deserialize;
use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Runtime, State, Webview, Window};

use super::events::{Event, Watching};
use super::native;
use crate::herdr::commands::blocking;
use crate::herdr::Error;
use crate::menu::Command;

// A page that hangs never has its picture taken, and must not stay over what covers it.
const PICTURE_TIMEOUT: Duration = Duration::from_millis(300);

#[derive(Deserialize)]
pub struct WebPane {
    pub id: String,
    pub url: String,
    pub place: Option<Place>,
}

#[derive(Clone, Copy, Deserialize)]
pub struct Place {
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Deserialize)]
#[serde(tag = "to", rename_all = "snake_case")]
pub enum Going {
    Address { url: String },
    Back,
    Forward,
    Reload,
    Focus,
}

#[tauri::command]
pub fn web_watch(state: State<Watching>, events: Channel<Event>, menu: Vec<Command>) {
    *state.menu.lock().unwrap() = menu;
    *state.page.lock().unwrap() = Some(events);
}

// Not async: native views belong to the main thread, and an older place must not land after a newer one.
#[tauri::command]
pub fn web_show<R: Runtime>(window: Window<R>, panes: Vec<WebPane>) -> Result<(), Error> {
    native::show(&window, &panes)
}

#[tauri::command]
pub async fn web_picture<R: Runtime>(app: AppHandle<R>, pane: String) -> Result<Response, Error> {
    let (send, taken) = mpsc::channel();
    app.run_on_main_thread(move || {
        native::take_picture(&pane, move |picture| drop(send.send(picture)));
    })?;
    blocking(move || {
        let picture = taken.recv_timeout(PICTURE_TIMEOUT);
        picture.map_err(|_| Error::new("unavailable", "there is no picture of this page"))
    })
    .await
    .map(Response::new)
}

#[tauri::command]
pub fn web_go(pane: String, going: Going) -> Result<(), Error> {
    native::go(&pane, &going)
}

#[tauri::command]
pub fn web_take_focus_back<R: Runtime>(page: Webview<R>) -> Result<(), Error> {
    if native::has_focus(&page.window())? {
        page.set_focus()?;
    }
    Ok(())
}
