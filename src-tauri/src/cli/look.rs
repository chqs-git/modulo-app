use serde_json::{json, Value};

use super::arguments::Arguments;
use super::target::{self, Target};
use super::Context;
use crate::herdr::Error;
use crate::html::{page, PANE_TYPE};
use crate::spaces::document::{Pane, TERMINAL};
use crate::spaces::store;

pub fn read(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let id = arguments.take_target()?;
    let lines = arguments.take_number("lines")?.unwrap_or(0);
    arguments.finish()?;
    let target = target::find(context, &id)?;
    if let Some(terminal) = target.terminal() {
        let read = json!({ "terminal": terminal, "lines": lines });
        let screen = context.client.call("terminal.read", read)?;
        let text = screen["text"].as_str().unwrap_or_default();
        return Ok(text.trim_end().into());
    }
    let pane = page_pane(target)?;
    let seen = page::get(&context.client, &pane.id)?.seen;
    if seen.refused {
        return Err(page::password_refused());
    }
    let submitted = seen.submitted;
    Ok(json!({ "text": seen.text, "values": seen.values, "submitted": submitted }).to_string())
}

pub fn page_pane(target: Target) -> Result<Pane, Error> {
    match target {
        Target::Pane(pane) if pane.kind == PANE_TYPE => Ok(pane),
        _ => Err(Error::new(
            "refused",
            "only terminals and HTML panes can be read or waited for",
        )),
    }
}

pub fn list(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    arguments.finish()?;
    let layout = store::read(&context.client)?;
    let mut rows: Vec<Value> = Vec::new();
    for space in &layout.spaces {
        for tab in &space.tabs {
            for pane in tab.layout.panes() {
                rows.push(json!({
                    "id": pane.id, "type": pane.kind, "terminal": pane.terminal(),
                    "space": space.id, "space_name": space.name, "tab": tab.id, "tab_name": tab.name,
                }));
            }
        }
    }
    for tool in &layout.tools {
        rows.push(json!({
            "id": tool.pane.id, "type": tool.pane.kind, "terminal": null, "space": tool.space,
        }));
    }
    for (owner, terminals) in &layout.placement.hidden {
        for terminal in terminals {
            rows.push(json!({ "id": terminal, "type": TERMINAL, "hidden_in": owner }));
        }
    }
    for terminal in &layout.placement.unplaced {
        rows.push(json!({ "id": terminal, "type": TERMINAL, "hidden_in": null }));
    }
    let rows: Vec<String> = rows.iter().map(Value::to_string).collect();
    Ok(rows.join("\n"))
}
