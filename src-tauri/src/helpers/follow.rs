use std::collections::HashMap;
use std::fs::File;
use std::io::{self, BufRead, BufReader, Seek, SeekFrom};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use super::files::{is_alive, Files};
use crate::herdr::Error;

const POLL: Duration = Duration::from_millis(50);
// Shortly after it was opened or wrote something, when somebody is likely to wait for more.
const QUICK_POLL: Duration = Duration::from_millis(10);
const QUICK_FOR: Duration = Duration::from_secs(2);
const STARTED: &str = "#start ";
const BATCH_LINES: usize = 500;
const BATCH_BYTES: u64 = 1 << 20;

#[derive(Debug, PartialEq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Heard {
    Lines { lines: Vec<Line> },
    CaughtUp { is_running: bool },
    Exited,
    Failed { message: String },
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Line {
    pub text: String,
    // Where the next line starts, to continue from there another time.
    pub position: u64,
}

pub struct Connection {
    pub id: u32,
    pub stop: Arc<AtomicBool>,
}

#[derive(Default)]
pub struct Followers {
    open: Mutex<Open>,
}

#[derive(Default)]
struct Open {
    last_id: u32,
    stops: HashMap<u32, Arc<AtomicBool>>,
}

impl Followers {
    pub fn add(&self) -> Connection {
        let mut open = self.open.lock().unwrap();
        open.last_id += 1;
        let id = open.last_id;
        let stop = Arc::new(AtomicBool::new(false));
        open.stops.insert(id, stop.clone());
        Connection { id, stop }
    }

    pub fn remove(&self, id: u32) {
        if let Some(stop) = self.open.lock().unwrap().stops.remove(&id) {
            stop.store(true, Ordering::Relaxed);
        }
    }

    pub fn clear(&self) {
        for stop in std::mem::take(&mut self.open.lock().unwrap().stops).values() {
            stop.store(true, Ordering::Relaxed);
        }
    }
}

struct Follower<Tell: FnMut(Heard)> {
    output: BufReader<File>,
    position: u64,
    unfinished: Vec<u8>,
    // Unknown until the log was read once: it also tells of runs that are long over.
    is_known: bool,
    process: Option<u32>,
    is_caught_up: bool,
    tell: Tell,
}

enum Batch {
    Full,
    // A run began, which may have ended already.
    Started,
    Last,
}

// Until it is stopped or the pane is closed, also while no helper runs.
pub fn follow(
    files: &Files,
    after: u64,
    stop: &AtomicBool,
    running: impl Fn() -> Result<Option<u32>, Error>,
    tell: impl FnMut(Heard),
) -> io::Result<()> {
    let mut output = File::open(&files.output)?;
    let position = after.min(output.metadata()?.len());
    output.seek(SeekFrom::Start(position))?;
    let mut follower = Follower {
        output: BufReader::new(output),
        position,
        unfinished: Vec::new(),
        is_known: false,
        process: None,
        is_caught_up: false,
        tell,
    };
    let mut heard_at = Instant::now();
    while !stop.load(Ordering::Relaxed) && !files.are_removed() {
        // Asked before reading, so the last words of a helper come before its end.
        let is_running = follower.process.is_some_and(is_alive);
        let position = follower.position;
        let batch = follower.read()?;
        if follower.position != position {
            heard_at = Instant::now();
        }
        if !matches!(batch, Batch::Last) {
            continue;
        }
        if follower.is_known {
            follower.settle(is_running);
        } else if let Ok(process) = running() {
            follower.process = process;
            follower.is_known = true;
            continue;
        }
        let is_quick = heard_at.elapsed() < QUICK_FOR;
        thread::sleep(if is_quick { QUICK_POLL } else { POLL });
    }
    Ok(())
}

impl<Tell: FnMut(Heard)> Follower<Tell> {
    fn read(&mut self) -> io::Result<Batch> {
        let start = self.position;
        let mut lines = Vec::new();
        let mut batch = Batch::Full;
        while lines.len() < BATCH_LINES && self.position - start < BATCH_BYTES {
            self.position += self.output.read_until(b'\n', &mut self.unfinished)? as u64;
            if !self.unfinished.ends_with(b"\n") {
                batch = Batch::Last;
                break;
            }
            let line = std::mem::take(&mut self.unfinished);
            let text = String::from_utf8_lossy(&line).trim_end().to_string();
            if let Some(process) = text.strip_prefix(STARTED).and_then(|id| id.parse().ok()) {
                if self.is_known && self.process != Some(process) {
                    self.tell_lines(lines);
                    self.begin(process);
                    return Ok(Batch::Started);
                }
            } else if !text.is_empty() {
                lines.push(Line {
                    text,
                    position: self.position,
                });
            }
        }
        self.tell_lines(lines);
        Ok(batch)
    }

    fn tell_lines(&mut self, lines: Vec<Line>) {
        if !lines.is_empty() {
            (self.tell)(Heard::Lines { lines });
        }
    }

    fn begin(&mut self, process: u32) {
        // The run before ended between two looks.
        if self.is_caught_up && self.process.is_some() {
            (self.tell)(Heard::Exited);
        }
        self.process = Some(process);
    }

    fn settle(&mut self, is_running: bool) {
        if !self.is_caught_up {
            self.is_caught_up = true;
            (self.tell)(Heard::CaughtUp { is_running });
        } else if self.process.is_some() && !is_running {
            (self.tell)(Heard::Exited);
        }
        if !is_running {
            self.process = None;
        }
    }
}
