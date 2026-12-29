use std::io::{self, Read};
use std::{env, fs};

use serde_json::{json, Value};

use super::arguments::Arguments;
use super::{usage, Context};
use crate::browser::web_address;
use crate::herdr::Error;
use crate::html::page::Source;

pub enum Content {
    Program(Program),
    Page(Source),
    Web { url: String },
    Plugin { kind: String, options: Value },
}

pub struct Program {
    line: String,
    folder: Option<String>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Lifetime {
    WithCaller,
    OnItsOwn,
}

impl Content {
    pub fn read(arguments: &mut Arguments) -> Result<Self, Error> {
        let mut found = Vec::new();
        if let Some(line) = arguments.take("run") {
            let folder = arguments.take("cwd");
            found.push(Self::Program(Program { line, folder }));
        }
        if let Some(path) = arguments.take("html") {
            found.push(Self::Page(read_page(&path)?));
        }
        if let Some(url) = arguments.take("web") {
            let url = web_address(&url)?.to_string();
            found.push(Self::Web { url });
        }
        if let Some(kind) = arguments.take("type") {
            found.push(read_plugin(kind, arguments.take("options"))?);
        }
        match (found.pop(), found.pop()) {
            (Some(content), None) => Ok(content),
            _ => Err(usage("give one of --run, --html, --web and --type")),
        }
    }
}

fn read_page(path: &str) -> Result<Source, Error> {
    if path != "-" {
        let found = fs::canonicalize(path);
        let found = found.map_err(|error| unreadable(path, &error))?;
        return Source::from_file(found);
    }
    let mut html = String::new();
    let read = io::stdin().read_to_string(&mut html);
    read.map_err(|error| unreadable("stdin", &error))?;
    Source::from_text(html)
}

fn unreadable(what: &str, error: &io::Error) -> Error {
    Error::new("unreadable", format!("could not read {what}: {error}"))
}

fn read_plugin(kind: String, options: Option<String>) -> Result<Content, Error> {
    if ["terminal", "html", "web"].contains(&kind.as_str()) {
        return Err(usage(format!(
            "--type is for plugins, “{kind}” has an option of its own"
        )));
    }
    let options = serde_json::from_str(options.as_deref().unwrap_or("{}"));
    match options {
        Ok(options @ Value::Object(_)) => Ok(Content::Plugin { kind, options }),
        _ => Err(usage("--options needs a JSON object")),
    }
}

impl Program {
    pub fn start(&self, context: &Context, lifetime: Lifetime) -> Result<String, Error> {
        let here = env::current_dir().ok();
        let here = here.map(|folder| folder.display().to_string());
        let folder = match &self.folder {
            Some(folder) => {
                let found = fs::canonicalize(folder);
                let found = found.map_err(|error| unreadable(folder, &error))?;
                Some(found.display().to_string())
            }
            None => here,
        };
        // Notes about it would be typed into the terminal this runs in.
        let started = context.client.call(
            "terminal.run",
            json!({
                "line": self.line,
                "cwd": folder,
                "caller": context.caller,
                "parent": context.caller,
                "no_parent": context.caller.is_none(),
                "no_notify": true,
                "outlive_parent": lifetime == Lifetime::OnItsOwn,
            }),
        )?;
        let address = started["address"].as_str();
        let address =
            address.ok_or_else(|| Error::new("unknown", "herdr-core started no terminal"))?;
        Ok(address.into())
    }
}
