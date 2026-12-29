use serde_json::{json, Value};

use super::client::Client;
use super::error::Error;

const ATTEMPTS: usize = 100;

// Applied again on the newer document when someone else wrote it first. `null` deletes it.
pub fn change_document<T>(
    client: &Client,
    name: &str,
    mut change: impl FnMut(&mut Value) -> Result<T, Error>,
) -> Result<T, Error> {
    for _ in 0..ATTEMPTS {
        let mut stored = client.call("doc.get", json!({ "name": name }))?;
        let before = stored["value"].take();
        let mut value = before.clone();
        let result = change(&mut value)?;
        if value == before {
            return Ok(result);
        }
        let written = json!({ "name": name, "value": value, "version": stored["version"] });
        match client.call("doc.set", written) {
            Ok(_) => return Ok(result),
            Err(error) if error.kind == "conflict" => {}
            Err(error) => return Err(error),
        }
    }
    let message = format!("{name} kept changing, try again");
    Err(Error::new("conflict", message))
}
