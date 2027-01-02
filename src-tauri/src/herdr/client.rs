use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::attachment::Attachment;
use super::connection::{Connection, OnOutput};
use super::error::Error;
use super::events::{Update, Watch};
use super::program::Program;

const OWN_DOCUMENTS: &str = "modulo.";

#[derive(Default)]
pub struct Client {
    program: Program,
    connection: Mutex<Option<Arc<Connection>>>,
}

#[derive(Serialize, Deserialize)]
pub struct AttachRequest {
    pub terminal: String,
    pub cols: u16,
    pub rows: u16,
    #[serde(default)]
    pub history: u32,
    #[serde(default)]
    pub display: Display,
}

#[derive(Default, Serialize, Deserialize)]
pub struct Display {
    pub bg: Option<String>,
    pub fg: Option<String>,
    pub cursor: Option<String>,
}

impl Client {
    #[cfg(test)]
    pub fn new(program: Program) -> Self {
        Self {
            program,
            connection: Mutex::default(),
        }
    }

    pub fn call(&self, method: &str, params: Value) -> Result<Value, Error> {
        if method == "doc.set" {
            check_document(&params)?;
        }
        self.connection()?.call(method, params, None)
    }

    // Stands in for the app that owns a document modulo must not write.
    #[cfg(test)]
    pub fn call_unchecked(&self, method: &str, params: Value) -> Result<Value, Error> {
        self.connection()?.call(method, params, None)
    }

    pub fn attach(
        &self,
        request: &AttachRequest,
        on_output: OnOutput,
    ) -> Result<Attachment, Error> {
        let connection = self.connection()?;
        let attached = connection.call("terminal.attach", json!(request), Some(on_output))?;
        let channel = attached["channel"]
            .as_u64()
            .ok_or_else(|| Error::new("unknown", "herdr-core opened no stream"))?;
        Ok(Attachment {
            sender: connection.sender.clone(),
            channel: channel as u32,
        })
    }

    pub fn watch(&self, on_update: impl FnMut(Update) + Send + 'static) -> Watch {
        Watch::start(self.program.clone(), on_update)
    }

    fn connection(&self) -> Result<Arc<Connection>, Error> {
        let mut current = self.connection.lock().unwrap();
        if let Some(open) = current.as_ref().filter(|connection| connection.is_open()) {
            return Ok(open.clone());
        }
        let opened = Arc::new(Connection::open(&self.program)?);
        *current = Some(opened.clone());
        Ok(opened)
    }
}

fn check_document(params: &Value) -> Result<(), Error> {
    let name = params["name"].as_str().unwrap_or_default();
    if name.starts_with(OWN_DOCUMENTS) {
        return Ok(());
    }
    Err(Error::new(
        "refused",
        format!("modulo only writes documents named {OWN_DOCUMENTS}*, not \"{name}\""),
    ))
}
