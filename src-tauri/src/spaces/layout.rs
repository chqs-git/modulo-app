use std::mem;

use serde::{Deserialize, Serialize};

use super::document::Pane;

const MIN_SHARE: f64 = 0.05;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Node {
    Split(Split),
    Pane(Pane),
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Split {
    pub direction: Direction,
    pub children: Vec<Child>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Child {
    pub size: f64,
    pub node: Node,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Row,
    Column,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Left,
    Right,
    Up,
    Down,
}

impl Side {
    fn direction(self) -> Direction {
        match self {
            Side::Left | Side::Right => Direction::Row,
            Side::Up | Side::Down => Direction::Column,
        }
    }

    fn is_after(self) -> bool {
        matches!(self, Side::Right | Side::Down)
    }
}

impl Split {
    fn child_holding(&self, pane: &str) -> Option<usize> {
        self.children
            .iter()
            .position(|child| child.node.holds(pane))
    }
}

impl Node {
    pub fn panes(&self) -> Vec<&Pane> {
        match self {
            Node::Pane(pane) => vec![pane],
            Node::Split(split) => {
                let children = split.children.iter();
                children.flat_map(|child| child.node.panes()).collect()
            }
        }
    }

    pub fn pane_mut(&mut self, id: &str) -> Option<&mut Pane> {
        match self {
            Node::Pane(pane) => (pane.id == id).then_some(pane),
            Node::Split(split) => {
                let mut children = split.children.iter_mut();
                children.find_map(|child| child.node.pane_mut(id))
            }
        }
    }

    pub fn holds(&self, pane: &str) -> bool {
        self.panes().iter().any(|held| held.id == pane)
    }

    pub fn insert_beside(&mut self, target: &str, side: Side, pane: Pane) {
        let direction = side.direction();
        if let Node::Split(split) = self {
            let Some(at) = split.child_holding(target) else {
                return;
            };
            let child = &mut split.children[at];
            if split.direction != direction || matches!(child.node, Node::Split(_)) {
                return child.node.insert_beside(target, side, pane);
            }
            child.size /= 2.0;
            let added = Child {
                size: child.size,
                node: Node::Pane(pane),
            };
            split
                .children
                .insert(at + usize::from(side.is_after()), added);
            return;
        }
        let children = Vec::new();
        let target = mem::replace(
            self,
            Node::Split(Split {
                direction,
                children,
            }),
        );
        let mut nodes = [target, Node::Pane(pane)];
        if !side.is_after() {
            nodes.reverse();
        }
        if let Node::Split(split) = self {
            split.children = nodes.map(|node| Child { size: 1.0, node }).into();
        }
    }

    pub fn without(self, pane: &str) -> Option<Node> {
        let mut split = match self {
            Node::Pane(held) => return (held.id != pane).then_some(Node::Pane(held)),
            Node::Split(split) => split,
        };
        let children = split.children.into_iter();
        split.children = children
            .filter_map(|Child { size, node }| {
                let node = node.without(pane)?;
                Some(Child { size, node })
            })
            .collect();
        if split.children.len() > 1 {
            return Some(Node::Split(split));
        }
        split.children.pop().map(|child| child.node)
    }

    pub fn resize(&mut self, before: &str, after: &str, share: f64) -> bool {
        let Node::Split(split) = self else {
            return false;
        };
        let (Some(first), Some(second)) = (split.child_holding(before), split.child_holding(after))
        else {
            return false;
        };
        if first == second {
            return split.children[first].node.resize(before, after, share);
        }
        let share = share.clamp(MIN_SHARE, 1.0 - MIN_SHARE);
        let total = split.children[first].size + split.children[second].size;
        split.children[first].size = total * share;
        split.children[second].size = total * (1.0 - share);
        true
    }
}
