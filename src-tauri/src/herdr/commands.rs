use std::sync::{Arc, Mutex};

use serde_json::Value;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::State;

use super::client::{AttachRequest, Client, Display};
use super::connection::Output;
use super::error::Error;
use super::events::{Update, Watch};
use super::views::Views;

const PAGE_METHODS: [&str; 7] = [
    "terminal.list",
    "terminal.run",
    "terminal.kill",
    "terminal.rm",
    "terminal.label",
    "doc.get",
    "doc.set",
];

#[derive(Default)]
pub struct Watching {
    current: Mutex<Option<Watch>>,
}

#[tauri::command]
pub async fn herdr_call(
    client: State<'_, Arc<Client>>,
    method: String,
    params: Value,
) -> Result<Value, Error> {
    if !PAGE_METHODS.contains(&method.as_str()) {
        let message = format!("{method} is not available to the page");
        return Err(Error::new("refused", message));
    }
    let client = client.inner().clone();
    blocking(move || client.call(&method, params)).await
}

#[tauri::command]
pub async fn herdr_watch(
    client: State<'_, Arc<Client>>,
    watching: State<'_, Watching>,
    updates: Channel<Update>,
) -> Result<(), Error> {
    let watch = client.watch(move |update| {
        let _ = updates.send(update);
    });
    *watching.current.lock().unwrap() = Some(watch);
    Ok(())
}

#[tauri::command]
pub async fn terminal_attach(
    client: State<'_, Arc<Client>>,
    views: State<'_, Arc<Views>>,
    request: AttachRequest,
    output: Channel<InvokeResponseBody>,
) -> Result<u32, Error> {
    let client = client.inner().clone();
    let view = views.reserve();
    let open_views = views.inner().clone();
    let on_output = Box::new(move |piece| {
        let _ = output.send(match piece {
            Output::Bytes(bytes) => InvokeResponseBody::Raw(bytes),
            Output::Ended(reason) => {
                open_views.remove(view);
                InvokeResponseBody::Json(reason.to_string())
            }
        });
    });
    match blocking(move || client.attach(&request, on_output)).await {
        Ok(attachment) => views.fill(view, attachment),
        Err(error) => {
            views.remove(view);
            return Err(error);
        }
    }
    Ok(view)
}

// Not async: async commands can run out of order, which would scramble typing.
#[tauri::command]
pub fn terminal_input(views: State<Arc<Views>>, view: u32, data: String) -> Result<(), Error> {
    views.with(view, |attachment| attachment.input(data.as_bytes()))
}

#[tauri::command]
pub fn terminal_input_bytes(
    views: State<Arc<Views>>,
    view: u32,
    bytes: Vec<u8>,
) -> Result<(), Error> {
    views.with(view, |attachment| attachment.input(&bytes))
}

#[tauri::command]
pub fn terminal_resize(
    views: State<Arc<Views>>,
    view: u32,
    cols: u16,
    rows: u16,
) -> Result<(), Error> {
    views.with(view, |attachment| attachment.resize(cols, rows))
}

#[tauri::command]
pub fn terminal_recolor(
    views: State<Arc<Views>>,
    view: u32,
    display: Display,
) -> Result<(), Error> {
    views.with(view, |attachment| attachment.recolor(&display))
}

#[tauri::command]
pub fn terminal_detach(views: State<Arc<Views>>, view: u32) {
    views.remove(view);
}

#[tauri::command]
pub fn terminal_ack(views: State<Arc<Views>>, view: u32, bytes: u32) -> Result<(), Error> {
    views.with(view, |attachment| attachment.acknowledge(bytes))
}

pub async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, Error> + Send + 'static,
) -> Result<T, Error> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .unwrap_or_else(|error| Err(Error::new("internal", error.to_string())))
}
