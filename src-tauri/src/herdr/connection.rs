use std::collections::HashMap;
use std::io::{BufReader, Read, Write};
use std::process::ChildStdin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use super::error::Error;
use super::program::{request, Link, Process, Program};
use super::wire::{encode_frame, read_frame, CALLS, CLOSE, DATA};

const PING_TIMEOUT: Duration = Duration::from_secs(2);
const SLOW_METHOD: &str = "terminal.run";

pub enum Output {
    Bytes(Vec<u8>),
    Ended(Value),
}

pub type OnOutput = Box<dyn FnMut(Output) + Send>;

struct Waiting {
    reply: mpsc::Sender<Result<Value, Error>>,
    on_output: Option<OnOutput>,
}

struct Pending {
    id: u64,
    answer: mpsc::Receiver<Result<Value, Error>>,
}

pub struct Connection {
    pub sender: Arc<Sender>,
    waiting: Arc<Mutex<Option<HashMap<u64, Waiting>>>>,
    last_id: AtomicU64,
    process: Mutex<Option<Process>>,
    timeout: Duration,
}

pub struct Sender {
    frames: mpsc::Sender<Vec<u8>>,
}

impl Sender {
    fn start(mut input: ChildStdin) -> Self {
        let (frames, queue) = mpsc::channel::<Vec<u8>>();
        thread::spawn(move || {
            for frame in queue {
                if input.write_all(&frame).is_err() {
                    return;
                }
            }
        });
        Self { frames }
    }

    pub fn send(&self, channel: u32, kind: u8, payload: &[u8]) -> Result<(), Error> {
        let frame = encode_frame(channel, kind, payload)
            .map_err(|error| Error::new("not_sent", error.to_string()))?;
        self.frames.send(frame).map_err(|_| Error::disconnected())
    }
}

impl Connection {
    pub fn open(program: &Program) -> Result<Self, Error> {
        let Link {
            process,
            input,
            output,
        } = program.connect(true)?;
        let connection = Self {
            sender: Arc::new(Sender::start(input)),
            waiting: Arc::new(Mutex::new(Some(HashMap::new()))),
            last_id: AtomicU64::new(0),
            process: Mutex::new(Some(process)),
            timeout: program.timeout,
        };
        let router = Router {
            sender: connection.sender.clone(),
            waiting: connection.waiting.clone(),
            streams: HashMap::new(),
        };
        thread::spawn(move || router.run(output));
        Ok(connection)
    }

    pub fn is_open(&self) -> bool {
        self.waiting.lock().unwrap().is_some()
    }

    pub fn call(
        &self,
        method: &str,
        params: Value,
        on_output: Option<OnOutput>,
    ) -> Result<Value, Error> {
        let Pending { id, answer } = self.ask(method, params, on_output)?;
        loop {
            match answer.recv_timeout(self.timeout) {
                Ok(answer) => return answer,
                Err(RecvTimeoutError::Disconnected) => return Err(Error::disconnected()),
                Err(RecvTimeoutError::Timeout) => {}
            }
            if !self.responds() {
                self.close();
                return Err(Error::timeout());
            }
            // Nothing to forget means the answer just came in.
            if method != SLOW_METHOD && self.forget(id) {
                return Err(Error::timeout());
            }
        }
    }

    fn ask(
        &self,
        method: &str,
        params: Value,
        on_output: Option<OnOutput>,
    ) -> Result<Pending, Error> {
        let id = self.last_id.fetch_add(1, Ordering::Relaxed) + 1;
        let (reply, answer) = mpsc::channel();
        self.waiting
            .lock()
            .unwrap()
            .as_mut()
            .ok_or_else(Error::disconnected)?
            .insert(id, Waiting { reply, on_output });

        let message = request(id, method, params).to_string();
        if let Err(error) = self.sender.send(CALLS, DATA, message.as_bytes()) {
            self.forget(id);
            return Err(error);
        }
        Ok(Pending { id, answer })
    }

    fn forget(&self, id: u64) -> bool {
        let mut waiting = self.waiting.lock().unwrap();
        waiting
            .as_mut()
            .is_some_and(|waiting| waiting.remove(&id).is_some())
    }

    fn responds(&self) -> bool {
        self.ask("server.status", json!({}), None)
            .is_ok_and(|ping| ping.answer.recv_timeout(PING_TIMEOUT).is_ok())
    }

    fn close(&self) {
        self.waiting.lock().unwrap().take();
        self.process.lock().unwrap().take();
    }
}

struct Router {
    sender: Arc<Sender>,
    waiting: Arc<Mutex<Option<HashMap<u64, Waiting>>>>,
    streams: HashMap<u32, OnOutput>,
}

impl Router {
    fn run(mut self, output: BufReader<impl Read>) {
        let mut output = output;
        while let Ok(frame) = read_frame(&mut output) {
            match (frame.channel, frame.kind) {
                (CALLS, DATA) => self.answer(&frame.payload),
                (channel, DATA) => self.forward(channel, frame.payload),
                (channel, CLOSE) => {
                    let reason = serde_json::from_slice(&frame.payload).unwrap_or_default();
                    self.end(channel, reason);
                }
                _ => {}
            }
        }
        // Closed before the streams hear of it, so attaching again opens a new connection.
        self.waiting.lock().unwrap().take();
        for (_, mut on_output) in self.streams {
            on_output(Output::Ended(json!({ "reason": "disconnected" })));
        }
    }

    fn answer(&mut self, payload: &[u8]) {
        let message: Value = serde_json::from_slice(payload).unwrap_or_default();
        let waiting = message["id"]
            .as_u64()
            .and_then(|id| self.waiting.lock().unwrap().as_mut()?.remove(&id));
        let answer = match message.get("error") {
            Some(error) => Err(Error::from_core(error)),
            None => Ok(message["result"].clone()),
        };
        let on_output = waiting.and_then(|Waiting { reply, on_output }| {
            reply.send(answer).ok()?;
            on_output
        });
        let Some(channel) = message["result"]["channel"].as_u64() else {
            return;
        };
        if let Some(on_output) = on_output {
            self.streams.insert(channel as u32, on_output);
        } else {
            let _ = self.sender.send(channel as u32, CLOSE, &[]);
        }
    }

    fn forward(&mut self, channel: u32, bytes: Vec<u8>) {
        if let Some(on_output) = self.streams.get_mut(&channel) {
            on_output(Output::Bytes(bytes));
        }
    }

    fn end(&mut self, channel: u32, reason: Value) {
        if let Some(mut on_output) = self.streams.remove(&channel) {
            on_output(Output::Ended(reason));
        }
    }
}
