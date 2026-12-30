use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};

use super::arguments::Arguments;
use super::content::{Content, Lifetime};
use super::place::{Place, Spot};
use super::target::{self, Target};
use super::{usage, Context};
use crate::herdr::Error;
use crate::html::page::{self, Source};
use crate::html::PANE_TYPE;
use crate::spaces::document::{Pane, TERMINAL};
use crate::spaces::edit::{Edit, NewPane};
use crate::spaces::{focus as wish, store};

const WEB: &str = "web";

pub fn open(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let content = Content::read(arguments)?;
    let place = Place::read(context, arguments)?;
    arguments.finish()?;
    let is_hidden = matches!(place.spot, Spot::Hidden);
    match content {
        Content::Program(program) => {
            let terminal = program.start(context, Lifetime::WithCaller)?;
            if is_hidden {
                return Ok(terminal);
            }
            let placed = place.put(context, terminal_pane(&terminal));
            if placed.is_err() {
                let _ = end(context, &terminal);
            }
            placed
        }
        _ if is_hidden => Err(usage("only a program can be hidden")),
        Content::Page(source) => open_page(context, &place, &source),
        Content::Web { url } => place.put(context, new_pane(WEB, json!({ "url": url }))),
        Content::Plugin { kind, options } => place.put(context, new_pane(&kind, options)),
    }
}

fn open_page(context: &Context, place: &Place, source: &Source) -> Result<String, Error> {
    let id = place.put(context, new_pane(PANE_TYPE, json!({})))?;
    if let Err(error) = page::create(&context.client, &id, source) {
        let _ = close_pane(context, &id);
        return Err(error);
    }
    // Closed before its page was there to remove.
    if let Err(error) = target::find(context, &id) {
        page::remove(&context.client, &id)?;
        return Err(error);
    }
    Ok(id)
}

pub fn update(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let id = arguments.take_target()?;
    let content = Content::read(arguments)?;
    arguments.finish()?;
    let Target::Pane(pane) = target::find(context, &id)? else {
        let message = format!("{id} is hidden, so there is no pane to update");
        return Err(Error::new("refused", message));
    };
    match content {
        Content::Page(source) if pane.kind == PANE_TYPE => {
            page::update(&context.client, &pane.id, &source)?;
        }
        Content::Program(program) if pane.kind == TERMINAL => {
            // The caller may run in the very terminal that is replaced.
            let terminal = program.start(context, Lifetime::OnItsOwn)?;
            if let Err(error) = set_options(context, &pane, json!({ "terminal": terminal })) {
                let _ = end(context, &terminal);
                return Err(error);
            }
            if let Some(replaced) = pane.terminal() {
                let _ = end(context, replaced);
            }
        }
        Content::Web { url } if pane.kind == WEB => {
            // The app saves every address the page moves to, so it needs a way to tell this one.
            let sent = SystemTime::now().duration_since(UNIX_EPOCH);
            let sent = sent.unwrap_or_default().as_millis() as u64;
            set_options(
                context,
                &pane,
                json!({ "url": url, "sent": { "url": url, "at": sent } }),
            )?;
        }
        Content::Plugin { kind, options } if pane.kind == kind => {
            set_options(context, &pane, options)?;
        }
        _ => {
            let message = format!("{} is a pane of type “{}”", pane.id, pane.kind);
            return Err(Error::new("refused", message));
        }
    }
    Ok(String::new())
}

pub fn relocate(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let id = arguments.take_target()?;
    let place = Place::read(context, arguments)?;
    arguments.finish()?;
    if matches!(place.spot, Spot::Hidden) {
        return Err(usage("a pane can only be hidden when it opens"));
    }
    let pane = match target::find(context, &id)? {
        Target::Pane(pane) => {
            target::refuse_tool(context, &pane)?;
            pane.id
        }
        Target::Terminal { address } => return place.put(context, terminal_pane(&address)),
    };
    let edit = match (place.spot, &place.beside) {
        (Spot::Side(side), Some(target)) if *target != pane => Edit::MovePane {
            pane: pane.clone(),
            target: target.clone(),
            side,
        },
        (Spot::Side(_), _) => return Err(usage("say which pane with --beside")),
        _ => Edit::MovePaneToNewTab {
            pane: pane.clone(),
            space: place.space(context)?,
        },
    };
    store::edit(&context.client, &edit)?;
    Ok(pane)
}

pub fn focus(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let id = arguments.take_target()?;
    arguments.finish()?;
    let Target::Pane(pane) = target::find(context, &id)? else {
        let message = format!("{id} is hidden. Show it first: modulo pane move {id}");
        return Err(Error::new("refused", message));
    };
    target::refuse_tool(context, &pane)?;
    wish::request(&context.client, &pane.id)?;
    Ok(String::new())
}

pub fn close(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let id = arguments.take_target()?;
    arguments.finish()?;
    match target::find(context, &id)? {
        Target::Pane(pane) => close_pane(context, &pane.id)?,
        Target::Terminal { address } => end(context, &address)?,
    }
    Ok(String::new())
}

fn close_pane(context: &Context, id: &str) -> Result<(), Error> {
    let close = Edit::ClosePane { pane: id.into() };
    store::edit(&context.client, &close)?;
    Ok(())
}

fn end(context: &Context, terminal: &str) -> Result<(), Error> {
    let terminal = json!({ "terminal": terminal });
    context.client.call("terminal.kill", terminal)?;
    Ok(())
}

fn set_options(context: &Context, pane: &Pane, options: Value) -> Result<(), Error> {
    let options: Map<String, Value> = serde_json::from_value(options)
        .map_err(|error| Error::new("internal", error.to_string()))?;
    let set = Edit::SetPaneOptions {
        pane: pane.id.clone(),
        options,
    };
    store::edit(&context.client, &set)?;
    Ok(())
}

fn terminal_pane(address: &str) -> NewPane {
    new_pane(TERMINAL, json!({ "terminal": address }))
}

fn new_pane(kind: &str, options: Value) -> NewPane {
    NewPane {
        kind: kind.into(),
        options,
    }
}
