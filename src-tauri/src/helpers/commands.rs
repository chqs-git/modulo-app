use std::sync::Arc;
use std::thread;

use tauri::ipc::Channel;
use tauri::{AppHandle, Runtime, State};

pub use super::follow::Followers;
use super::follow::{follow, Connection, Heard};
use super::run::{self, Launch};
use crate::herdr::commands::blocking;
use crate::herdr::{Client, Error};
use crate::plugins::folders::Folders;

#[tauri::command]
pub async fn helper_connect(
    client: State<'_, Arc<Client>>,
    followers: State<'_, Followers>,
    pane: String,
    after: u64,
    heard: Channel<Heard>,
) -> Result<u32, Error> {
    let client = client.inner().clone();
    let Connection { id, stop } = followers.add();
    let asking = client.clone();
    let prepared = pane.clone();
    match blocking(move || run::prepare(&asking, &prepared)).await {
        Ok(files) => {
            thread::spawn(move || {
                let running = || run::running(&client, &pane);
                let tell = |news| drop(heard.send(news));
                if let Err(error) = follow(&files, after, &stop, running, tell) {
                    let message = run::failed(error).message;
                    let _ = heard.send(Heard::Failed { message });
                }
            });
            Ok(id)
        }
        Err(error) => {
            followers.remove(id);
            Err(error)
        }
    }
}

#[tauri::command]
pub fn helper_disconnect(followers: State<Followers>, connection: u32) {
    followers.remove(connection);
}

#[tauri::command]
pub async fn helper_start<R: Runtime>(
    app: AppHandle<R>,
    client: State<'_, Arc<Client>>,
    plugin: String,
    program: String,
    pane: String,
    args: Vec<String>,
    folder: Option<String>,
) -> Result<(), Error> {
    let program = Folders::of(&app)?
        .file(&plugin, &program)
        .ok_or_else(|| Error::new("refused", format!("“{plugin}” has no helper {program}")))?;
    let launch = Launch {
        program,
        arguments: args,
        folder,
    };
    let client = client.inner().clone();
    blocking(move || run::start(&client, &pane, &launch)).await
}

#[tauri::command]
pub async fn helper_send(
    client: State<'_, Arc<Client>>,
    pane: String,
    line: String,
) -> Result<(), Error> {
    let client = client.inner().clone();
    blocking(move || run::send(&client, &pane, &line)).await
}

#[tauri::command]
pub async fn helper_stop(client: State<'_, Arc<Client>>, pane: String) -> Result<(), Error> {
    let client = client.inner().clone();
    blocking(move || run::stop(&client, &pane)).await
}
