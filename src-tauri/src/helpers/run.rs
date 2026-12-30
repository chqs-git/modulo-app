use std::env;
use std::fs;
use std::io;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use serde_json::{json, Value};

use super::files::{is_alive, Files};
use crate::herdr::{change_document, Client, Error};
use crate::spaces::store;

// Holds the id of the helper's pane.
pub const LABEL: &str = "modulo.helper";

const START: &str = include_str!("start.sh");
const START_CHECK: Duration = Duration::from_millis(20);
const START_LIMIT: Duration = Duration::from_secs(5);

#[derive(Deserialize)]
pub struct Helper {
    address: String,
    // Missing while herdr is still starting it.
    pub pid: Option<u32>,
}

pub struct Launch {
    pub program: PathBuf,
    pub arguments: Vec<String>,
    pub folder: Option<String>,
}

// Makes the files on first use. They outlive the helper, and go with the pane.
pub fn prepare(client: &Client, pane: &str) -> Result<Files, Error> {
    let key = change_document(client, &document_of(pane), |value| {
        if value.is_null() {
            *value = json!({ "folder": new_key() });
        }
        key_in(value)
    })?;
    let files = files_of(&key)?;
    files.create().map_err(failed)?;
    check_open(client, pane)?;
    Ok(files)
}

pub fn start(client: &Client, pane: &str, launch: &Launch) -> Result<(), Error> {
    let files = prepare(client, pane)?;
    let deadline = Instant::now() + START_LIMIT;
    while running(client, pane)?.is_none() {
        check_program(&launch.program)?;
        match client.call("terminal.run", request(&files, pane, launch)) {
            Ok(_) => break,
            // By another window, or by a run that has ended but still has to be cleared away.
            Err(error) if error.kind == "name_taken" && Instant::now() < deadline => {
                thread::sleep(START_CHECK)
            }
            Err(error) => return Err(error),
        }
    }
    while Instant::now() < deadline {
        let running = running(client, pane)?;
        if running.is_none() || running == files.started() {
            break;
        }
        thread::sleep(START_CHECK);
    }
    // Closed while it started: whoever closed the pane found no helper to end.
    check_open(client, pane)
}

fn request(files: &Files, pane: &str, launch: &Launch) -> Value {
    let mut argv = vec![json!("/bin/sh"), json!("-c"), json!(START), json!("helper")];
    argv.extend([&files.folder, &launch.program].map(|path| json!(path)));
    argv.extend(launch.arguments.iter().map(|argument| json!(argument)));
    let home = || env::home_dir().map(|home| home.display().to_string());
    json!({
        "argv": argv,
        "cwd": launch.folder.clone().or_else(home),
        "labels": { LABEL: pane },
        // Unique among live terminals, so two windows never start two.
        "name": format!("modulo-helper-{pane}"),
        "no_parent": true,
    })
}

pub fn send(client: &Client, pane: &str, line: &str) -> Result<(), Error> {
    let not_running = || Error::new("not_running", "the helper of this pane is not running");
    let process = running(client, pane)?.ok_or_else(not_running)?;
    let files = find(client, pane)?.ok_or_else(not_running)?;
    files.send(line, process).map_err(|error| {
        let message = format!("the helper of this pane does not read its input: {error}");
        Error::new("not_running", message)
    })
}

pub fn stop(client: &Client, pane: &str) -> Result<(), Error> {
    for helper in live(client, pane)? {
        let kill = json!({ "terminal": helper.address });
        if let Err(error) = client.call("terminal.kill", kill) {
            // It may just have ended by itself.
            if helper.pid.is_none_or(is_alive) {
                return Err(error);
            }
        }
    }
    Ok(())
}

// Everything but the helper itself, which may be the one asking and would not survive to do the rest.
pub fn forget(client: &Client, pane: &str) -> Result<(), Error> {
    let Some(files) = find(client, pane)? else {
        return Ok(());
    };
    files.remove().map_err(failed)?;
    change_document(client, &document_of(pane), |value| {
        *value = Value::Null;
        Ok(())
    })
}

// Ids are used again when the spaces are reset, and a new pane must not take over what an old one left.
pub fn clear_former(client: &Client, pane: &str) -> Result<(), Error> {
    let is_clear = find(client, pane)?.is_none() && live(client, pane)?.is_empty();
    if is_clear || store::holds(client, pane)? {
        return Ok(());
    }
    remove(client, pane)
}

// The process of a terminal that is still listed can have ended already.
pub fn running(client: &Client, pane: &str) -> Result<Option<u32>, Error> {
    let mut processes = live(client, pane)?
        .into_iter()
        .filter_map(|helper| helper.pid);
    Ok(processes.find(|&process| is_alive(process)))
}

fn remove(client: &Client, pane: &str) -> Result<(), Error> {
    let forgotten = forget(client, pane);
    stop(client, pane).and(forgotten)
}

fn live(client: &Client, pane: &str) -> Result<Vec<Helper>, Error> {
    let mut listed = client.call("terminal.list", json!({ "labels": { LABEL: pane } }))?;
    let mut helpers: Vec<Helper> = serde_json::from_value(listed["terminals"].take())
        .map_err(|error| Error::new("unreadable", format!("the list of helpers: {error}")))?;
    // Panes on other machines have the same ids.
    helpers.retain(|helper| !is_remote(&helper.address));
    Ok(helpers)
}

pub fn is_remote(address: &str) -> bool {
    address.contains('/')
}

pub fn failed(error: io::Error) -> Error {
    Error::new("unavailable", format!("the helper's files: {error}"))
}

fn check_open(client: &Client, pane: &str) -> Result<(), Error> {
    if store::holds(client, pane)? {
        return Ok(());
    }
    remove(client, pane)?;
    Err(Error::new("closed", "this pane is closed"))
}

fn check_program(program: &Path) -> Result<(), Error> {
    let about = fs::metadata(program);
    if about.is_ok_and(|about| about.is_file() && about.permissions().mode() & 0o111 != 0) {
        return Ok(());
    }
    let message = format!("{} is missing or not executable", program.display());
    Err(Error::new("not_found", message))
}

fn find(client: &Client, pane: &str) -> Result<Option<Files>, Error> {
    let stored = client.call("doc.get", json!({ "name": document_of(pane) }))?;
    match &stored["value"] {
        Value::Null => Ok(None),
        value => files_of(&key_in(value)?).map(Some),
    }
}

fn new_key() -> String {
    let since = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    format!("{:x}", since.as_nanos())
}

// It names a folder that is deleted later, so nothing but a plain key will do.
fn key_in(value: &Value) -> Result<String, Error> {
    value["folder"]
        .as_str()
        .filter(|key| !key.is_empty() && key.chars().all(|each| each.is_ascii_alphanumeric()))
        .map(Into::into)
        .ok_or_else(|| {
            Error::new(
                "unreadable",
                "this modulo cannot read the helper of this pane",
            )
        })
}

fn files_of(key: &str) -> Result<Files, Error> {
    let root = if cfg!(test) {
        env::temp_dir().join("modulo-helpers")
    } else {
        env::home_dir()
            .ok_or_else(|| Error::new("unavailable", "there is no home folder"))?
            .join(".modulo/helpers")
    };
    Ok(Files::at(&root.join(key)))
}

fn document_of(pane: &str) -> String {
    format!("modulo.helper.{pane}")
}
