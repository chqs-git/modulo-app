use serde_json::json;

use super::Context;
use crate::herdr::Error;
use crate::spaces::document::Pane;
use crate::spaces::store;

pub enum Target {
    Pane(Pane),
    // In no pane, so its address stands in for an id.
    Terminal { address: String },
}

impl Target {
    pub fn terminal(&self) -> Option<&str> {
        match self {
            Self::Pane(pane) => pane.terminal(),
            Self::Terminal { address } => Some(address),
        }
    }
}

pub fn find(context: &Context, id: &str) -> Result<Target, Error> {
    let layout = store::read(&context.client)?;
    let panes: Vec<&Pane> = layout.panes().collect();
    if let Some(&pane) = panes.iter().find(|pane| pane.id == id) {
        return Ok(Target::Pane(pane.clone()));
    }
    let terminal = json!({ "terminal": id });
    let terminal = context.client.call("terminal.get", terminal);
    let terminal = terminal.map_err(|error| match error.kind.as_str() {
        "not_found" => Error::new("not_found", format!("there is no pane {id}")),
        _ => error,
    })?;
    // It may have been asked for by name.
    let address = terminal["address"].as_str().unwrap_or(id);
    let holder = panes.iter().find(|pane| pane.terminal() == Some(address));
    Ok(match holder {
        Some(&pane) => Target::Pane(pane.clone()),
        None => Target::Terminal {
            address: address.into(),
        },
    })
}

pub fn refuse_tool(context: &Context, pane: &Pane) -> Result<(), Error> {
    if store::read(&context.client)?.tool(&pane.id).is_none() {
        return Ok(());
    }
    let message = format!("{} is a tool, which is opened with its icon", pane.id);
    Err(Error::new("refused", message))
}

pub fn pane_of_caller(context: &Context) -> Result<Option<String>, Error> {
    let Some(caller) = &context.caller else {
        return Ok(None);
    };
    let layout = store::read(&context.client)?;
    if let Some(pane) = layout.panes().find(|pane| pane.terminal() == Some(caller)) {
        return Ok(Some(pane.id.clone()));
    }
    if let Some(pane) = layout.placement.helpers.get(caller) {
        return Ok(Some(pane.clone()));
    }
    let mut hidden = layout.placement.hidden.into_iter();
    let owner = hidden.find(|(_, terminals)| terminals.contains(caller));
    Ok(owner.map(|(pane, _)| pane))
}
