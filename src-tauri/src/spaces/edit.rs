use std::{env, mem};

use serde::Deserialize;
use serde_json::{Map, Value};

use super::document::{Document, Pane, Space, Tab, Tool};
use super::layout::{Node, Side};
use crate::herdr::Error;

// Closing names the panes the user saw, so one that another window just added survives.
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum Edit {
    CreateSpace {
        #[serde(default)]
        name: String,
        #[serde(default)]
        folder: String,
        #[serde(default)]
        icon: String,
    },
    UpdateSpace {
        space: String,
        name: Option<String>,
        folder: Option<String>,
        icon: Option<String>,
    },
    MoveSpace {
        space: String,
        index: usize,
    },
    CloseSpace {
        space: String,
        panes: Vec<String>,
    },
    CreateTab {
        space: String,
        #[serde(default)]
        name: String,
        pane: NewPane,
    },
    RenameTab {
        tab: String,
        name: String,
    },
    MoveTab {
        tab: String,
        space: String,
        index: usize,
    },
    CloseTab {
        tab: String,
        panes: Vec<String>,
    },
    SplitPane {
        target: String,
        side: Side,
        pane: NewPane,
    },
    ReplacePane {
        pane: String,
        with: NewPane,
    },
    MovePane {
        pane: String,
        target: String,
        side: Side,
    },
    MovePaneToNewTab {
        pane: String,
        space: String,
    },
    ResizePanes {
        before: String,
        after: String,
        share: f64,
    },
    SetPaneOptions {
        pane: String,
        options: Map<String, Value>,
    },
    ClosePane {
        pane: String,
    },
    OpenTool {
        space: Option<String>,
        pane: NewPane,
    },
}

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewPane {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub options: Value,
}

#[derive(Debug, Default)]
pub struct Change {
    pub created: Option<String>,
    pub closed: Vec<Pane>,
}

impl Edit {
    pub fn apply(&self, document: &mut Document) -> Result<Change, Error> {
        let mut change = Change::default();
        match self {
            Edit::CreateSpace { name, folder, icon } => {
                let id = document.new_id("s");
                document.spaces.push(Space {
                    id: id.clone(),
                    name: name.clone(),
                    folder: expand_home(folder),
                    icon: icon.clone(),
                    tabs: Vec::new(),
                });
                change.created = Some(id);
            }
            Edit::UpdateSpace {
                space,
                name,
                folder,
                icon,
            } => {
                let space = document.space_mut(space)?;
                if let Some(name) = name {
                    space.name = name.clone();
                }
                if let Some(folder) = folder {
                    space.folder = expand_home(folder);
                }
                if let Some(icon) = icon {
                    space.icon = icon.clone();
                }
            }
            Edit::MoveSpace { space, index } => {
                let from = document.space_index(space)?;
                let space = document.spaces.remove(from);
                insert_at(&mut document.spaces, *index, space);
            }
            Edit::CloseSpace { space, panes } => {
                let tabs = &document.space_mut(space)?.tabs;
                let held = tabs.iter().flat_map(|tab| tab.layout.panes());
                let closing = chosen(held, panes);
                change.closed = take_all(document, closing)?;
                let index = document.space_index(space)?;
                if document.spaces[index].tabs.is_empty() {
                    document.spaces.remove(index);
                    let of_space = |tool: &&Tool| tool.space.as_ref() == Some(space);
                    let tools = document.tools.iter().filter(of_space);
                    let tools = tools.map(|tool| tool.pane.id.clone()).collect();
                    change.closed.extend(take_all(document, tools)?);
                }
            }
            Edit::CreateTab { space, name, pane } => {
                document.space_index(space)?;
                let pane = create_pane(document, pane)?;
                change.created = Some(pane.id.clone());
                add_tab(document, space, name, pane)?;
            }
            Edit::RenameTab { tab, name } => document.tab_mut(tab)?.name = name.clone(),
            Edit::MoveTab { tab, space, index } => {
                document.space_index(space)?;
                let tab = document.take_tab(tab)?;
                insert_at(&mut document.space_mut(space)?.tabs, *index, tab);
            }
            Edit::CloseTab { tab, panes } => {
                let closing = chosen(document.tab_mut(tab)?.layout.panes(), panes);
                change.closed = take_all(document, closing)?;
            }
            Edit::SplitPane { target, side, pane } => {
                document.tab_holding(target)?;
                let pane = create_pane(document, pane)?;
                change.created = Some(pane.id.clone());
                let tab = document.tab_holding(target)?;
                tab.layout.insert_beside(target, *side, pane);
            }
            Edit::ReplacePane { pane, with } => {
                document.tab_holding(pane)?;
                let new = create_pane(document, with)?;
                change.created = Some(new.id.clone());
                let place = document.tab_holding(pane)?.layout.pane_mut(pane);
                change
                    .closed
                    .extend(place.map(|old| mem::replace(old, new)));
            }
            Edit::MovePane { pane, target, side } => {
                if pane == target {
                    return Ok(change);
                }
                document.tab_holding(target)?;
                let pane = document.take_pane(pane)?;
                let tab = document.tab_holding(target)?;
                tab.layout.insert_beside(target, *side, pane);
            }
            Edit::MovePaneToNewTab { pane, space } => {
                document.space_index(space)?;
                let pane = document.take_pane(pane)?;
                add_tab(document, space, "", pane)?;
            }
            Edit::ResizePanes {
                before,
                after,
                share,
            } => {
                let tab = document.tab_holding(before)?;
                if !tab.layout.resize(before, after, *share) {
                    return Err(Error::new("not_found", "this divider is gone"));
                }
            }
            Edit::SetPaneOptions { pane, options } => {
                let kept = document.pane_mut(pane)?.options.as_object_mut();
                let kept = kept.ok_or_else(|| Error::new("refused", "this pane has no options"))?;
                kept.extend(options.clone());
            }
            Edit::ClosePane { pane } => change.closed.push(document.take_pane(pane)?),
            Edit::OpenTool { space, pane } => {
                if let Some(space) = space {
                    document.space_index(space)?;
                }
                let same = |tool: &&Tool| tool.space == *space && tool.pane.kind == pane.kind;
                let id = match document.tools.iter().find(same) {
                    Some(open) => open.pane.id.clone(),
                    None => {
                        let pane = create_pane(document, pane)?;
                        let id = pane.id.clone();
                        let space = space.clone();
                        document.tools.push(Tool { space, pane });
                        id
                    }
                };
                change.created = Some(id);
            }
        }
        Ok(change)
    }
}

fn create_pane(document: &mut Document, new: &NewPane) -> Result<Pane, Error> {
    let pane = Pane {
        id: document.new_id("p"),
        kind: new.kind.clone(),
        options: new.options.clone(),
    };
    let terminal = pane.terminal();
    if terminal.is_some() && document.panes().any(|other| other.terminal() == terminal) {
        return Err(Error::new(
            "already_placed",
            "this terminal is already in a space",
        ));
    }
    Ok(pane)
}

fn add_tab(document: &mut Document, space: &str, name: &str, pane: Pane) -> Result<(), Error> {
    let tab = Tab {
        id: document.new_id("tab"),
        name: name.into(),
        layout: Node::Pane(pane),
    };
    document.space_mut(space)?.tabs.push(tab);
    Ok(())
}

fn chosen<'a>(held: impl IntoIterator<Item = &'a Pane>, wanted: &[String]) -> Vec<String> {
    let ids = held.into_iter().map(|pane| pane.id.clone());
    ids.filter(|id| wanted.contains(id)).collect()
}

fn take_all(document: &mut Document, panes: Vec<String>) -> Result<Vec<Pane>, Error> {
    panes.iter().map(|id| document.take_pane(id)).collect()
}

fn insert_at<T>(items: &mut Vec<T>, index: usize, item: T) {
    items.insert(index.min(items.len()), item);
}

fn expand_home(folder: &str) -> String {
    let folder = folder.trim();
    let inside = folder.strip_prefix('~');
    let inside = inside.filter(|rest| rest.is_empty() || rest.starts_with('/'));
    match (inside, env::home_dir()) {
        (Some(rest), Some(home)) => format!("{}{rest}", home.display()),
        _ => folder.into(),
    }
}
