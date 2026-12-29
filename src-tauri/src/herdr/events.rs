use std::io::BufRead;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};

use super::error::Error;
use super::program::{request, Process, Program};

const RECONNECT_DELAY: Duration = Duration::from_secs(1);
const SUBSCRIBE_ID: u64 = 1;

#[derive(Serialize)]
#[serde(tag = "type", content = "data", rename_all = "lowercase")]
pub enum Update {
    Snapshot(Value),
    Event(Value),
    Disconnected(Error),
}

pub struct Watch {
    state: Arc<Mutex<State>>,
}

#[derive(Default)]
struct State {
    stopped: bool,
    process: Option<Process>,
}

impl Watch {
    pub fn start(program: Program, mut on_update: impl FnMut(Update) + Send + 'static) -> Self {
        let state = Arc::new(Mutex::new(State::default()));
        let watch = Self {
            state: state.clone(),
        };
        thread::spawn(move || {
            let mut socket = None;
            loop {
                let error = match follow(&program, &state, &mut socket, &mut on_update) {
                    Ok(()) => Error::disconnected(),
                    Err(error) => error,
                };
                if state.lock().unwrap().stopped {
                    return;
                }
                on_update(Update::Disconnected(error));
                thread::sleep(RECONNECT_DELAY);
                while socket.as_ref().is_some_and(|socket| !socket.exists()) {
                    if state.lock().unwrap().stopped {
                        return;
                    }
                    thread::sleep(RECONNECT_DELAY);
                }
            }
        });
        watch
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        let mut state = self.state.lock().unwrap();
        state.stopped = true;
        state.process = None;
    }
}

fn follow(
    program: &Program,
    state: &Mutex<State>,
    socket: &mut Option<PathBuf>,
    on_update: &mut impl FnMut(Update),
) -> Result<(), Error> {
    if state.lock().unwrap().stopped {
        return Ok(());
    }
    let mut link = program.connect(false)?;
    *socket = program.live_socket();
    link.send_line(&request(SUBSCRIBE_ID, "events.subscribe", json!({})))
        .map_err(|_| Error::disconnected())?;
    {
        let mut state = state.lock().unwrap();
        if state.stopped {
            return Ok(());
        }
        state.process = Some(link.process);
    }

    // Closing its input would end the subscription.
    let _input = link.input;
    let mut snapshot_seq = 0;
    for line in link.output.lines().map_while(Result::ok) {
        let mut message: Value = serde_json::from_str(&line).unwrap_or_default();
        let snapshot = if message["id"] == SUBSCRIBE_ID {
            if let Some(error) = message.get("error") {
                return Err(Error::from_core(error));
            }
            message["result"].take()
        } else if message["method"] == "missed" {
            message["params"].take()
        } else {
            let event = message["params"].take();
            let is_new = event["seq"].as_u64() > Some(snapshot_seq);
            if message["method"] == "event" && is_new {
                on_update(Update::Event(event));
            }
            continue;
        };
        snapshot_seq = snapshot["seq"].as_u64().unwrap_or_default();
        on_update(Update::Snapshot(snapshot["terminals"].clone()));
    }
    Ok(())
}
