use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, Runtime};

use crate::menu::Command;

#[derive(Default)]
pub struct Watching {
    pub page: Mutex<Option<Channel<Event>>>,
    pub menu: Mutex<Vec<Command>>,
}

#[derive(Clone, Serialize)]
pub struct Event {
    pane: String,
    #[serde(flatten)]
    change: Change,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", content = "data", rename_all = "snake_case")]
pub enum Change {
    Address(String),
    Moved(String),
    Loading {
        progress: Option<f64>,
    },
    Failed {
        url: String,
        message: String,
    },
    Downloaded {
        name: String,
        saved: bool,
    },
    Title(String),
    Clicked,
    Typed,
    // On the app's own page, so in no pane.
    AppPressed {
        left: f64,
        top: f64,
        opens_menu: bool,
    },
}

pub fn tell<R: Runtime>(app: &AppHandle<R>, pane: &str, change: Change) {
    if let Some(page) = &*app.state::<Watching>().page.lock().unwrap() {
        let pane = pane.into();
        let _ = page.send(Event { pane, change });
    }
}
