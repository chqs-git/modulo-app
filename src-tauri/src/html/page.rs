use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use super::password::has_password_field;
use crate::herdr::{change_document, Client, Error};

// A document holds 1 MiB. The other half is for the page's text and the form's values.
const DOCUMENT_LIMIT: usize = 1 << 20;
const INLINE_LIMIT: usize = 512 << 10;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Html(String),
    File(PathBuf),
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Page {
    revision: u64,
    source: Source,
    #[serde(default)]
    pub seen: Seen,
}

// What the app saw on the page.
#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(default)]
pub struct Seen {
    pub text: Option<String>,
    pub values: Option<Map<String, Value>>,
    pub submitted: Option<Map<String, Value>>,
    // Goes on counting when the page is updated, so the same values sent twice can be told apart.
    pub submissions: u32,
    pub refused: bool,
}

#[derive(Deserialize)]
pub struct Report {
    revision: u64,
    #[serde(flatten)]
    seen: Seen,
}

#[derive(Serialize)]
pub struct Shown {
    revision: u64,
    #[serde(flatten)]
    seen: Seen,
}

impl From<Page> for Shown {
    fn from(page: Page) -> Self {
        Self {
            revision: page.revision,
            seen: page.seen,
        }
    }
}

impl Source {
    pub fn from_file(path: PathBuf) -> Result<Self, Error> {
        let source = Self::File(path);
        let html = source.load()?;
        if json!(html).to_string().len() <= INLINE_LIMIT {
            return Self::from_text(html);
        }
        check(&html)?;
        Ok(source)
    }

    pub fn from_text(html: String) -> Result<Self, Error> {
        check(&html)?;
        if json!(html).to_string().len() > INLINE_LIMIT {
            let message = "this page is too large to pass along, save it to a file first";
            return Err(Error::new("too_large", message));
        }
        Ok(Self::Html(html))
    }

    fn load(&self) -> Result<String, Error> {
        match self {
            Self::Html(html) => Ok(html.clone()),
            Self::File(path) => fs::read_to_string(path).map_err(|error| {
                let message = format!("could not read {}: {error}", path.display());
                Error::new("unreadable", message)
            }),
        }
    }
}

pub fn password_refused() -> Error {
    let message = "HTML panes cannot ask for passwords, because what is typed is saved to disk";
    Error::new("refused", message)
}

fn check(html: &str) -> Result<(), Error> {
    if has_password_field(html) {
        return Err(password_refused());
    }
    Ok(())
}

pub fn create(client: &Client, pane: &str, source: &Source) -> Result<(), Error> {
    change_document(client, &name_of(pane), |value| {
        *value = json!(Page {
            revision: 1,
            source: source.clone(),
            seen: Seen::default(),
        });
        Ok(())
    })
}

pub fn update(client: &Client, pane: &str, source: &Source) -> Result<(), Error> {
    change_document(client, &name_of(pane), |value| {
        let old = parse(value.take())?.ok_or_else(gone)?;
        *value = json!(Page {
            revision: old.revision + 1,
            source: source.clone(),
            seen: Seen {
                submissions: old.seen.submissions,
                ..Seen::default()
            },
        });
        Ok(())
    })
}

// One about a closed pane or an older page comes too late to matter.
pub fn report(client: &Client, pane: &str, report: &Report) -> Result<(), Error> {
    change_document(client, &name_of(pane), |value| {
        let Some(mut page) = parse(value.clone())? else {
            return Ok(());
        };
        if page.revision == report.revision {
            page.seen = report.seen.clone();
            *value = fit(page)?;
        }
        Ok(())
    })
}

// What was submitted matters most, so the rest makes room for it.
fn fit(mut page: Page) -> Result<Value, Error> {
    let fits = |page: &Page| json!(page).to_string().len() <= DOCUMENT_LIMIT;
    if !fits(&page) {
        page.seen.text = None;
    }
    if !fits(&page) {
        page.seen.values = None;
    }
    if !fits(&page) {
        let message = "This is too much to submit. Shorten it and try again.";
        return Err(Error::new("too_large", message));
    }
    Ok(json!(page))
}

pub fn remove(client: &Client, pane: &str) -> Result<(), Error> {
    change_document(client, &name_of(pane), |value| {
        *value = Value::Null;
        Ok(())
    })
}

pub fn find(client: &Client, pane: &str) -> Result<Option<Page>, Error> {
    let mut stored = client.call("doc.get", json!({ "name": name_of(pane) }))?;
    parse(stored["value"].take())
}

pub fn get(client: &Client, pane: &str) -> Result<Page, Error> {
    find(client, pane)?.ok_or_else(gone)
}

pub fn html(client: &Client, pane: &str) -> Result<String, Error> {
    get(client, pane)?.source.load()
}

fn name_of(pane: &str) -> String {
    format!("modulo.pane.{pane}")
}

fn parse(value: Value) -> Result<Option<Page>, Error> {
    let mut page: Option<Page> = serde_json::from_value(value).map_err(|error| {
        let message = format!("this modulo cannot read the page of this pane: {error}");
        Error::new("unreadable", message)
    })?;
    // Older versions saved what was submitted without counting it.
    if let Some(Page { seen, .. }) = &mut page {
        if seen.submitted.is_some() {
            seen.submissions = seen.submissions.max(1);
        }
    }
    Ok(page)
}

fn gone() -> Error {
    Error::new("not_found", "this pane has no page, or is closed")
}
