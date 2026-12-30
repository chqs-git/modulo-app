use std::env;

use super::arguments::Arguments;
use super::target::{self, Target};
use super::{usage, Context};
use crate::herdr::Error;
use crate::spaces::edit::{Edit, NewPane};
use crate::spaces::layout::Side;
use crate::spaces::store;

pub struct Place {
    pub spot: Spot,
    pub beside: Option<String>,
    // Of the tool it was to go beside, whose panel holds nothing else.
    space: Option<String>,
}

#[derive(Clone, Copy)]
pub enum Spot {
    Side(Side),
    Tab,
    Hidden,
}

impl Place {
    pub fn read(context: &Context, arguments: &mut Arguments) -> Result<Self, Error> {
        let spot = match arguments.take("place").as_deref() {
            None | Some("right") => Spot::Side(Side::Right),
            Some("left") => Spot::Side(Side::Left),
            Some("up") => Spot::Side(Side::Up),
            Some("down") => Spot::Side(Side::Down),
            Some("tab") => Spot::Tab,
            Some("hidden") => Spot::Hidden,
            Some(other) => return Err(usage(format!("“{other}” is not a place"))),
        };
        let beside = match arguments.take("beside") {
            Some(id) => match target::find(context, &id)? {
                Target::Pane(pane) => Some(pane.id),
                Target::Terminal { .. } => {
                    let message = format!("{id} is hidden, so nothing can go beside it");
                    return Err(Error::new("refused", message));
                }
            },
            None => target::pane_of_caller(context)?,
        };
        let layout = store::read(&context.client)?;
        Ok(match beside.as_deref().and_then(|id| layout.tool(id)) {
            Some(tool) => Self {
                spot: match spot {
                    Spot::Side(_) => Spot::Tab,
                    other => other,
                },
                beside: None,
                space: tool.space.clone(),
            },
            None => Self {
                spot,
                beside,
                space: None,
            },
        })
    }

    pub fn put(&self, context: &Context, pane: NewPane) -> Result<String, Error> {
        let edit = match (self.spot, &self.beside) {
            (Spot::Side(side), Some(target)) => Edit::SplitPane {
                target: target.clone(),
                side,
                pane,
            },
            _ => Edit::CreateTab {
                space: self.space(context)?,
                name: String::new(),
                pane,
            },
        };
        created(context, &edit)
    }

    pub fn space(&self, context: &Context) -> Result<String, Error> {
        if let Some(space) = &self.space {
            return Ok(space.clone());
        }
        let spaces = store::read(&context.client)?.spaces;
        let holding = spaces.iter().find(|space| {
            let mut layouts = space.tabs.iter().map(|tab| &tab.layout);
            let beside = self.beside.as_deref();
            beside.is_some_and(|pane| layouts.any(|layout| layout.holds(pane)))
        });
        if let Some(space) = holding.or(spaces.first()) {
            return Ok(space.id.clone());
        }
        let here = env::current_dir().unwrap_or_default();
        let new = Edit::CreateSpace {
            name: String::new(),
            folder: here.display().to_string(),
            icon: String::new(),
        };
        created(context, &new)
    }
}

fn created(context: &Context, edit: &Edit) -> Result<String, Error> {
    let created = store::edit(&context.client, edit)?.created;
    created.ok_or_else(|| Error::new("internal", "nothing was created"))
}
