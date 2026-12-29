use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};

use super::document::Document;

#[derive(Deserialize)]
pub struct Terminal {
    pub address: String,
    pub parent: Option<String>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Placement {
    pub hidden: BTreeMap<String, Vec<String>>,
    pub unplaced: Vec<String>,
}

impl Placement {
    pub fn of(document: &Document, live: &[Terminal]) -> Self {
        let panes: HashMap<&str, &str> = document
            .panes()
            .filter_map(|pane| Some((pane.terminal()?, pane.id.as_str())))
            .collect();
        let parents: HashMap<&str, String> = live
            .iter()
            .filter_map(|terminal| Some((terminal.address.as_str(), terminal.parent_address()?)))
            .collect();

        let mut placement = Self::default();
        for Terminal { address, .. } in live {
            if panes.contains_key(address.as_str()) {
                continue;
            }
            let mut ancestor = parents.get(address.as_str());
            let mut owner = None;
            while let (Some(parent), None) = (ancestor, owner) {
                owner = panes.get(parent.as_str());
                ancestor = parents.get(parent.as_str());
            }
            match owner {
                Some(pane) => placement.hidden.entry(pane.to_string()).or_default(),
                None => &mut placement.unplaced,
            }
            .push(address.clone());
        }
        placement
    }
}

impl Terminal {
    // Another machine names a parent without itself: the parent of `vps/t2` is `t1`, not `vps/t1`.
    fn parent_address(&self) -> Option<String> {
        let parent = self.parent.as_ref()?;
        match self.address.rsplit_once('/') {
            Some((machine, _)) if !parent.contains('/') => Some(format!("{machine}/{parent}")),
            _ => Some(parent.clone()),
        }
    }
}
