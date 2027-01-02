use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};

use super::document::Document;
use crate::helpers;

#[derive(Deserialize)]
pub struct Terminal {
    pub address: String,
    pub parent: Option<String>,
    #[serde(default)]
    pub labels: HashMap<String, String>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Placement {
    pub hidden: BTreeMap<String, Vec<String>>,
    pub unplaced: Vec<String>,
    // The pane of each helper, by its terminal.
    #[serde(skip)]
    pub helpers: BTreeMap<String, String>,
}

impl Placement {
    pub fn of(document: &Document, live: &[Terminal]) -> Self {
        // One whose pane is gone stays out, so it shows up as unplaced and can be ended.
        let helpers: BTreeMap<String, String> = live
            .iter()
            .filter_map(|terminal| Some((terminal.address.clone(), terminal.helper_pane()?.into())))
            .filter(|(_, owner)| document.panes().any(|pane| pane.id == *owner))
            .collect();
        let mut panes: HashMap<&str, &str> = document
            .panes()
            .filter_map(|pane| Some((pane.terminal()?, pane.id.as_str())))
            .collect();
        panes.extend(helpers.iter().map(|(address, pane)| (&**address, &**pane)));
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
            // The panel of a tool has no list of hidden terminals.
            let owner = owner.filter(|&&pane| !document.is_tool(pane));
            match owner {
                Some(pane) => placement.hidden.entry(pane.to_string()).or_default(),
                None => &mut placement.unplaced,
            }
            .push(address.clone());
        }
        placement.helpers = helpers;
        placement
    }
}

impl Terminal {
    // Panes on other machines have the same ids.
    pub fn helper_pane(&self) -> Option<&str> {
        let pane = self.labels.get(helpers::LABEL)?;
        (!helpers::is_remote(&self.address)).then_some(pane)
    }

    // Another machine names a parent without itself: the parent of `vps/t2` is `t1`, not `vps/t1`.
    fn parent_address(&self) -> Option<String> {
        let parent = self.parent.as_ref()?;
        match self.address.rsplit_once('/') {
            Some((machine, _)) if !parent.contains('/') => Some(format!("{machine}/{parent}")),
            _ => Some(parent.clone()),
        }
    }
}
