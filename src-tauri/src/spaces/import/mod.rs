mod format;
#[cfg(test)]
mod tests;

use std::collections::HashSet;

use serde::Serialize;
use serde_json::{json, Value};

use super::document::{Document, Pane, Space, Tab, TERMINAL};
use super::layout::{Child, Direction, Node, Split};
use super::store;
use crate::helpers;
use crate::herdr::{Client, Error};
use format::{Content, HerdrDocument, HerdrNode, HerdrSpace, HerdrTab, Kind};

const HERDR_APP: &str = "herdr-app";

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Imported {
    pub spaces: Vec<String>,
    pub left_out: usize,
}

pub fn run(client: &Client) -> Result<Imported, Error> {
    let mut stored = client.call("doc.get", json!({ "name": HERDR_APP }))?;
    let herdr = read(stored["value"].take())?;
    let live = store::terminals(client)?;
    // A helper belongs to its plugin, and closing it as a pane would end it.
    let live = live
        .iter()
        .filter(|terminal| terminal.helper_pane().is_none());
    let live: Vec<&str> = live.map(|terminal| &*terminal.address).collect();
    store::update(client, |document| {
        let imported = add_new(document, &herdr, &live);
        for id in &imported.spaces {
            let space = &document.spaces[document.space_index(id)?];
            for pane in space.tabs.iter().flat_map(|tab| tab.layout.panes()) {
                helpers::clear_former(client, &pane.id)?;
            }
        }
        Ok(imported)
    })
}

fn read(value: Value) -> Result<HerdrDocument, Error> {
    if value.is_null() {
        return Err(Error::new("not_found", "Herdr.app has no saved spaces"));
    }
    serde_json::from_value(value).map_err(|error| {
        let message =
            format!("nothing was imported, modulo cannot read the spaces of Herdr.app: {error}");
        Error::new("unreadable", message)
    })
}

// An imported space keeps its Herdr id, which is how the next import knows it.
fn add_new(document: &mut Document, herdr: &HerdrDocument, live: &[&str]) -> Imported {
    let placed: HashSet<String> = document
        .panes()
        .filter_map(|pane| pane.terminal().map(Into::into))
        .collect();
    let free = live.iter().filter(|address| !placed.contains(**address));
    let mut import = Import {
        free: free.copied().collect(),
        imported: Imported::default(),
        document,
    };
    for space in &herdr.spaces {
        if import.document.space_index(&space.id).is_err() {
            import.add_space(space);
        }
    }
    import.imported
}

struct Import<'a> {
    document: &'a mut Document,
    // Live terminals in no pane yet: one can only be in a single pane.
    free: HashSet<&'a str>,
    imported: Imported,
}

impl Import<'_> {
    fn add_space(&mut self, space: &HerdrSpace) {
        let tabs: Vec<Tab> = space.tabs.iter().filter_map(|tab| self.tab(tab)).collect();
        if tabs.is_empty() {
            return;
        }
        self.imported.spaces.push(space.id.clone());
        self.document.spaces.push(Space {
            id: space.id.clone(),
            name: space.name.clone(),
            folder: space.folder.clone(),
            icon: String::new(),
            tabs,
        });
    }

    fn tab(&mut self, tab: &HerdrTab) -> Option<Tab> {
        let layout = self.node(&tab.root)?;
        Some(Tab {
            id: self.document.new_id("tab"),
            name: tab.name.clone(),
            layout,
        })
    }

    fn node(&mut self, node: &HerdrNode) -> Option<Node> {
        match &node.kind {
            Kind::Block { content } => self.pane(content).map(Node::Pane),
            Kind::Row { children } => self.split(Direction::Row, children),
            Kind::Column { children } => self.split(Direction::Column, children),
        }
    }

    fn split(&mut self, direction: Direction, nodes: &[HerdrNode]) -> Option<Node> {
        let weights: Vec<f64> = nodes.iter().filter_map(HerdrNode::weight).collect();
        let equal_share = match weights.len() {
            0 => 1.0,
            count => weights.iter().sum::<f64>() / count as f64,
        };
        let children = nodes.iter().filter_map(|node| {
            let size = node.weight().unwrap_or(equal_share);
            let node = self.node(node)?;
            Some(Child { size, node })
        });
        let mut children: Vec<Child> = children.collect();
        // Herdr.app wraps even a lone pane in a row.
        if children.len() < 2 {
            return children.pop().map(|child| child.node);
        }
        // Sizes that add up to less than 1 would leave a gap.
        let average = children.iter().map(|child| child.size).sum::<f64>() / children.len() as f64;
        for child in &mut children {
            child.size /= average;
        }
        Some(Node::Split(Split {
            direction,
            children,
        }))
    }

    fn pane(&mut self, content: &Content) -> Option<Pane> {
        let free = match content {
            Content::Terminal { terminal } => self.free.take(terminal.as_str()),
            Content::Mod { .. } => None,
        };
        let Some(terminal) = free else {
            self.imported.left_out += 1;
            return None;
        };
        Some(Pane {
            id: self.document.new_id("p"),
            kind: TERMINAL.into(),
            options: json!({ "terminal": terminal }),
        })
    }
}
