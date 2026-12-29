use serde_json::{json, Value};

use crate::herdr::{change_document, Client, Error};

// What is selected lives in the app, so a command leaves its wish here for the app to pick up.
const NAME: &str = "modulo.focus";

pub fn request(client: &Client, pane: &str) -> Result<(), Error> {
    change_document(client, NAME, |wish| {
        *wish = json!({ "pane": pane });
        Ok(())
    })
}

pub fn take(client: &Client) -> Result<Option<String>, Error> {
    change_document(client, NAME, |wish: &mut Value| {
        Ok(wish.take()["pane"].as_str().map(Into::into))
    })
}
