use serde::Serialize;
use serde_json::{json, Value};

use super::document::{Document, Pane, Space, Tool};
use super::edit::{Change, Edit};
use super::placement::{Placement, Terminal};
use crate::herdr::{change_document, Client, Error};
use crate::{helpers, html};

pub const NAME: &str = "modulo.spaces";

#[derive(Serialize)]
pub struct Layout {
    pub spaces: Vec<Space>,
    pub tools: Vec<Tool>,
    #[serde(flatten)]
    pub placement: Placement,
}

impl Layout {
    pub fn panes(&self) -> impl Iterator<Item = &Pane> {
        let tabs = self.spaces.iter().flat_map(|space| &space.tabs);
        let placed = tabs.flat_map(|tab| tab.layout.panes());
        placed.chain(self.tools.iter().map(|tool| &tool.pane))
    }

    pub fn tool(&self, id: &str) -> Option<&Tool> {
        self.tools.iter().find(|tool| tool.pane.id == id)
    }
}

pub fn read(client: &Client) -> Result<Layout, Error> {
    let live = terminals(client)?;
    let document = document(client)?;
    Ok(Layout {
        placement: Placement::of(&document, &live),
        spaces: document.spaces,
        tools: document.tools,
    })
}

pub fn terminals(client: &Client) -> Result<Vec<Terminal>, Error> {
    let mut listed = client.call("terminal.list", json!({}))?;
    parse(listed["terminals"].take())
}

pub fn holds(client: &Client, pane: &str) -> Result<bool, Error> {
    Ok(document(client)?.panes().any(|held| held.id == pane))
}

fn document(client: &Client) -> Result<Document, Error> {
    let mut stored = client.call("doc.get", json!({ "name": NAME }))?;
    parse_document(stored["value"].take())
}

pub fn edit(client: &Client, edit: &Edit) -> Result<Change, Error> {
    let change = update(client, |document| {
        let change = edit.apply(document)?;
        if let Some(created) = &change.created {
            helpers::clear_former(client, created)?;
        }
        Ok(change)
    })?;
    let mut cleaned = Ok(());
    for pane in &change.closed {
        cleaned = helpers::forget(client, &pane.id).and(cleaned);
        if pane.kind == html::PANE_TYPE {
            cleaned = html::page::remove(client, &pane.id).and(cleaned);
        }
    }
    // Last, since closing a pane from inside it ends this very program.
    for pane in &change.closed {
        let _ = helpers::stop(client, &pane.id);
        if let Some(terminal) = pane.terminal() {
            // One that could not be ended is still live, so it shows up as unplaced.
            let _ = client.call("terminal.kill", json!({ "terminal": terminal }));
        }
    }
    cleaned.map(|()| change)
}

pub fn update<T>(
    client: &Client,
    mut change: impl FnMut(&mut Document) -> Result<T, Error>,
) -> Result<T, Error> {
    change_document(client, NAME, |value| {
        let mut document = parse_document(value.take())?;
        let result = change(&mut document)?;
        *value = json!(document);
        Ok(result)
    })
}

fn parse_document(value: Value) -> Result<Document, Error> {
    match value {
        Value::Null => Ok(Document::default()),
        value => parse(value),
    }
}

fn parse<T: serde::de::DeserializeOwned>(value: Value) -> Result<T, Error> {
    serde_json::from_value(value).map_err(|error| {
        let message = format!("this modulo cannot read the saved spaces: {error}");
        Error::new("unreadable", message)
    })
}
