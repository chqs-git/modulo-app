use std::iter;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::arguments::Arguments;
use super::look::page_pane;
use super::{target, usage, Context};
use crate::herdr::{Error, Update};
use crate::html::page;

enum Awaited {
    Program { terminal: String },
    Form { pane: String, after: Option<u32> },
}

pub fn wait(context: &Context, arguments: &mut Arguments) -> Result<String, Error> {
    let id = arguments.take_target()?;
    let timeout = arguments.take_number("timeout")?;
    let after = arguments.take_number("after")?;
    arguments.finish()?;
    let deadline = timeout.map(|seconds| Instant::now() + Duration::from_secs(seconds.into()));
    let target = target::find(context, &id)?;
    let awaited = match target.terminal() {
        Some(_) if after.is_some() => return Err(usage("--after is for forms")),
        Some(terminal) => Awaited::Program {
            terminal: terminal.into(),
        },
        None => Awaited::Form {
            pane: page_pane(target)?.id,
            after,
        },
    };

    // It starts with a snapshot, so nothing is missed between looking and listening.
    let (changed, changes) = mpsc::channel();
    let _watch = context.client.watch(move |update| {
        let _ = changed.send(update);
    });
    loop {
        if let Some(result) = awaited.result(context)? {
            return Ok(result.to_string());
        }
        let left = deadline.map(|deadline| deadline.saturating_duration_since(Instant::now()));
        let woken = match left {
            Some(Duration::ZERO) => Err(RecvTimeoutError::Timeout),
            Some(left) => changes.recv_timeout(left),
            None => changes.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        let first = woken.map_err(|error| match error {
            RecvTimeoutError::Timeout => Error::new("timeout", format!("{id} is not done yet")),
            RecvTimeoutError::Disconnected => Error::disconnected(),
        })?;
        // Asking again would start a core that the user stopped.
        for update in iter::once(first).chain(changes.try_iter()) {
            if let Update::Disconnected(error) = update {
                return Err(error);
            }
        }
    }
}

impl Awaited {
    fn result(&self, context: &Context) -> Result<Option<Value>, Error> {
        match self {
            Self::Program { terminal } => {
                let terminal = json!({ "terminal": terminal });
                let terminal = context.client.call("terminal.get", terminal)?;
                let result = json!({
                    "exit_code": terminal["exit_code"], "signal": terminal["signal"], "reason": terminal["reason"],
                });
                Ok((!terminal["finished_ms"].is_null()).then_some(result))
            }
            Self::Form { pane, after } => {
                let seen = page::get(&context.client, pane)?.seen;
                if seen.refused {
                    return Err(page::password_refused());
                }
                let count = seen.submissions;
                let values = seen.submitted.map(Value::Object);
                Ok(match after {
                    None => values,
                    Some(after) => values
                        .filter(|_| count > *after)
                        .map(|values| json!({ "submission": count, "values": values })),
                })
            }
        }
    }
}
