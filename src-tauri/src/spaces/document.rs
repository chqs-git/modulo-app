use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::layout::Node;
use crate::herdr::Error;

pub const TERMINAL: &str = "terminal";

// Unknown fields are refused: dropping what a newer modulo wrote would lose it on the next edit.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Document {
    pub last_id: u64,
    pub spaces: Vec<Space>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tools: Vec<Tool>,
}

// Shown in the side panel. Without a space it belongs to them all.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tool {
    pub space: Option<String>,
    pub pane: Pane,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Space {
    pub id: String,
    pub name: String,
    pub folder: String,
    pub icon: String,
    pub tabs: Vec<Tab>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tab {
    pub id: String,
    pub name: String,
    pub layout: Node,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pane {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub options: Value,
}

impl Pane {
    pub fn terminal(&self) -> Option<&str> {
        self.options["terminal"]
            .as_str()
            .filter(|_| self.kind == TERMINAL)
    }
}

impl Document {
    pub fn new_id(&mut self, prefix: &str) -> String {
        self.last_id += 1;
        format!("{prefix}{}", self.last_id)
    }

    pub fn space_index(&self, id: &str) -> Result<usize, Error> {
        let index = self.spaces.iter().position(|space| space.id == id);
        index.ok_or_else(|| gone("space"))
    }

    pub fn space_mut(&mut self, id: &str) -> Result<&mut Space, Error> {
        let index = self.space_index(id)?;
        Ok(&mut self.spaces[index])
    }

    pub fn tab_mut(&mut self, id: &str) -> Result<&mut Tab, Error> {
        self.tabs_mut()
            .find(|tab| tab.id == id)
            .ok_or_else(|| gone("tab"))
    }

    pub fn tab_holding(&mut self, pane: &str) -> Result<&mut Tab, Error> {
        self.tabs_mut()
            .find(|tab| tab.layout.holds(pane))
            .ok_or_else(|| gone("pane"))
    }

    pub fn take_tab(&mut self, id: &str) -> Result<Tab, Error> {
        for space in &mut self.spaces {
            if let Some(index) = space.tabs.iter().position(|tab| tab.id == id) {
                return Ok(space.tabs.remove(index));
            }
        }
        Err(gone("tab"))
    }

    pub fn take_pane(&mut self, id: &str) -> Result<Pane, Error> {
        let pane = self.panes().find(|pane| pane.id == id).cloned();
        let pane = pane.ok_or_else(|| gone("pane"))?;
        for space in &mut self.spaces {
            let tabs = std::mem::take(&mut space.tabs).into_iter();
            space.tabs = tabs.filter_map(|tab| tab.without(id)).collect();
        }
        self.tools.retain(|tool| tool.pane.id != id);
        Ok(pane)
    }

    pub fn is_tool(&self, id: &str) -> bool {
        self.tools.iter().any(|tool| tool.pane.id == id)
    }

    pub fn pane_mut(&mut self, id: &str) -> Result<&mut Pane, Error> {
        if let Some(index) = self.tools.iter().position(|tool| tool.pane.id == id) {
            return Ok(&mut self.tools[index].pane);
        }
        let pane = self.tab_holding(id)?.layout.pane_mut(id);
        pane.ok_or_else(|| gone("pane"))
    }

    pub fn panes(&self) -> impl Iterator<Item = &Pane> {
        let tabs = self.spaces.iter().flat_map(|space| &space.tabs);
        let placed = tabs.flat_map(|tab| tab.layout.panes());
        placed.chain(self.tools.iter().map(|tool| &tool.pane))
    }

    fn tabs_mut(&mut self) -> impl Iterator<Item = &mut Tab> {
        self.spaces.iter_mut().flat_map(|space| &mut space.tabs)
    }
}

impl Tab {
    fn without(self, pane: &str) -> Option<Self> {
        let layout = self.layout.without(pane)?;
        Some(Self { layout, ..self })
    }
}

fn gone(what: &str) -> Error {
    Error::new("not_found", format!("this {what} is gone"))
}
