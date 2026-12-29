use serde::Deserialize;
use tauri::ipc::Channel;
use tauri::{Runtime, State, Webview, Window};

use super::events::{Event, Watching};
use super::native;
use crate::herdr::Error;
use crate::menu::Command;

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
