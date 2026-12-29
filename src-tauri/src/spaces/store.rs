use serde::Serialize;
use serde_json::{json, Value};

use super::document::{Document, Space};
use super::edit::{Change, Edit};
use super::placement::{Placement, Terminal};
use crate::herdr::{Client, Error};

pub const NAME: &str = "modulo.spaces";
const ATTEMPTS: usize = 100;

#[derive(Serialize)]
pub struct Layout {
    pub spaces: Vec<Space>,
    #[serde(flatten)]
    pub placement: Placement,
}

struct Stored {
    document: Document,
    version: Value,
}

pub fn read(client: &Client) -> Result<Layout, Error> {
    let mut listed = client.call("terminal.list", json!({}))?;
    let live: Vec<Terminal> = parse(listed["terminals"].take())?;
    let Stored { document, .. } = load(client)?;
    Ok(Layout {
        placement: Placement::of(&document, &live),
        spaces: document.spaces,
    })
}

pub fn edit(client: &Client, edit: &Edit) -> Result<Change, Error> {
    let change = update(client, |document| edit.apply(document))?;
    for terminal in change.closed.iter().filter_map(|pane| pane.terminal()) {
        // One that could not be ended is still live, so it shows up as unplaced.
        let _ = client.call("terminal.kill", json!({ "terminal": terminal }));
    }
    Ok(change)
}

pub fn update<T>(
    client: &Client,
    mut change: impl FnMut(&mut Document) -> Result<T, Error>,
) -> Result<T, Error> {
    for _ in 0..ATTEMPTS {
        let Stored {
            mut document,
            version,
        } = load(client)?;
        let result = change(&mut document)?;
        let written = json!({ "name": NAME, "value": document, "version": version });
        match client.call("doc.set", written) {
            Ok(_) => return Ok(result),
            Err(error) if error.kind == "conflict" => {}
            Err(error) => return Err(error),
        }
    }
    Err(Error::new(
        "conflict",
        "the spaces kept changing, try again",
    ))
}

fn load(client: &Client) -> Result<Stored, Error> {
    let mut stored = client.call("doc.get", json!({ "name": NAME }))?;
    let document = match stored["value"].take() {
        Value::Null => Document::default(),
        value => parse(value)?,
    };
    Ok(Stored {
        document,
        version: stored["version"].take(),
    })
}

fn parse<T: serde::de::DeserializeOwned>(value: Value) -> Result<T, Error> {
    serde_json::from_value(value).map_err(|error| {
        let message = format!("this modulo cannot read the saved spaces: {error}");
        Error::new("unreadable", message)
    })
}
