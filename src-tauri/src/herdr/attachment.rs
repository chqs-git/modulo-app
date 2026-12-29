use std::sync::Arc;

use serde_json::json;

use super::client::Display;
use super::connection::Sender;
use super::error::Error;
use super::wire::{CLOSE, CREDIT, DATA, FACTS, RESIZE};

pub struct Attachment {
    pub(super) sender: Arc<Sender>,
    pub(super) channel: u32,
}

impl Attachment {
    pub fn input(&self, bytes: &[u8]) -> Result<(), Error> {
        self.sender.send(self.channel, DATA, bytes)
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), Error> {
        let size = [cols.to_le_bytes(), rows.to_le_bytes()].concat();
        self.sender.send(self.channel, RESIZE, &size)
    }

    // Attaching again would do too, but tells the program it was resized, and shells then draw a new prompt.
    pub fn recolor(&self, display: &Display) -> Result<(), Error> {
        let facts = json!(display).to_string();
        self.sender.send(self.channel, FACTS, facts.as_bytes())
    }

    pub fn acknowledge(&self, bytes: u32) -> Result<(), Error> {
        self.sender.send(self.channel, CREDIT, &bytes.to_le_bytes())
    }
}

impl Drop for Attachment {
    fn drop(&mut self) {
        let _ = self.sender.send(self.channel, CLOSE, &[]);
    }
}
