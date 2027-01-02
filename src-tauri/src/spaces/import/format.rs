use serde::Deserialize;

// What Herdr.app writes, from `src/mirror.rs` and `src/layout.rs` in herdrdev/herdr-app.
// Fields it adds are ignored, but a kind of node that is not listed here is an error.
#[derive(Debug, Deserialize)]
pub struct HerdrDocument {
    pub spaces: Vec<HerdrSpace>,
}

#[derive(Debug, Deserialize)]
pub struct HerdrSpace {
    pub id: String,
    pub name: String,
    pub folder: String,
    pub tabs: Vec<HerdrTab>,
}

#[derive(Debug, Deserialize)]
pub struct HerdrTab {
    pub name: String,
    pub root: HerdrNode,
}

#[derive(Debug, Deserialize)]
pub struct HerdrNode {
    #[serde(flatten)]
    pub kind: Kind,
    size: Option<Size>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Kind {
    Block { content: Content },
    Row { children: Vec<HerdrNode> },
    Column { children: Vec<HerdrNode> },
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum Content {
    Terminal {
        terminal: String,
    },
    // Drawn by Herdr.app itself, so modulo has nothing to show for it.
    Mod {
        #[serde(rename = "mod")]
        _name: String,
    },
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum Size {
    Weight {
        weight: f64,
    },
    Pixels {
        #[serde(rename = "px")]
        _pixels: f64,
    },
}

impl HerdrNode {
    // A width in pixels has no counterpart here.
    pub fn weight(&self) -> Option<f64> {
        match self.size {
            Some(Size::Weight { weight }) if weight > 0.0 => Some(weight),
            _ => None,
        }
    }
}
