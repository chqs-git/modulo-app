use std::env;
use std::io::{self, BufRead, BufReader, ErrorKind, Read, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use super::error::Error;

const INSTALL: &str = "curl -fsSL https://releases.herdr.dev/core/install.sh | sh";
const NEEDED_METHODS: [&str; 3] = ["terminal.attach", "events.subscribe", "doc.set"];

const FAILURE_LIMIT: u64 = 64 << 10;
const FAILURE_WAIT: Duration = Duration::from_secs(1);

#[derive(Clone)]
pub struct Program {
    pub path: Option<PathBuf>,
    pub socket: Option<PathBuf>,
    pub timeout: Duration,
}

impl Default for Program {
    fn default() -> Self {
        Self {
            path: None,
            socket: None,
            timeout: Duration::from_secs(30),
        }
    }
}

pub struct Link {
    pub process: Process,
    pub input: ChildStdin,
    pub output: BufReader<ChildStdout>,
}

struct Greeting {
    line: String,
    output: BufReader<ChildStdout>,
}

pub struct Process {
    child: Child,
}

impl Drop for Process {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Program {
    pub fn connect(&self, framed: bool) -> Result<Link, Error> {
        let path = self.path.clone().or_else(installed);
        let mut command = Command::new(path.ok_or_else(not_installed)?);
        // A core started here keeps this folder for new terminals; Finder would give it `/`.
        if let Some(home) = env::home_dir().filter(|home| home.is_dir()) {
            command.current_dir(home);
        }
        let mut child = command
            .arg("connect")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|error| match error.kind() {
                ErrorKind::NotFound => not_installed(),
                _ => Error::new("unavailable", format!("could not run herdr-core: {error}")),
            })?;
        let mut input = child.stdin.take().unwrap();
        let greeting = read_greeting(child.stdout.take().unwrap());
        let complaint = drain(child.stderr.take().unwrap());
        let process = Process { child };

        // A failed write means it already gave up, and said why on stderr.
        let hello = request(0, "hello", json!({ "framed": framed }));
        let _ = writeln!(input, "{hello}");
        let Greeting { line, output } = greeting
            .recv_timeout(self.timeout)
            .map_err(|_| Error::timeout())?;

        let Ok(reply) = serde_json::from_str::<Value>(&line) else {
            drop(process);
            return Err(failure(complaint));
        };
        if let Some(error) = reply.get("error") {
            return Err(Error::from_core(error));
        }
        check_age(&reply["result"], framed)?;
        Ok(Link {
            process,
            input,
            output,
        })
    }

    pub fn live_socket(&self) -> Option<PathBuf> {
        self.socket
            .clone()
            .or_else(usual_socket)
            .filter(|socket| socket.exists())
    }
}

impl Link {
    pub fn send_line(&mut self, message: &Value) -> io::Result<()> {
        writeln!(self.input, "{message}")
    }
}

fn read_greeting(stdout: ChildStdout) -> Receiver<Greeting> {
    let (send, greeting) = channel();
    thread::spawn(move || {
        let mut output = BufReader::new(stdout);
        let mut line = String::new();
        let _ = output.read_line(&mut line);
        let _ = send.send(Greeting { line, output });
    });
    greeting
}

fn drain(mut stderr: ChildStderr) -> Receiver<String> {
    let (send, complaint) = channel();
    thread::spawn(move || {
        let mut said = Vec::new();
        let _ = stderr.by_ref().take(FAILURE_LIMIT).read_to_end(&mut said);
        let _ = send.send(String::from_utf8_lossy(&said).into_owned());
        let _ = io::copy(&mut stderr, &mut io::sink());
    });
    complaint
}

fn failure(complaint: Receiver<String>) -> Error {
    let said = complaint.recv_timeout(FAILURE_WAIT).unwrap_or_default();
    match serde_json::from_str::<Value>(&said) {
        Ok(failure) => Error::from_core(&failure["error"]),
        Err(_) => Error::new(
            "unavailable",
            format!("herdr-core did not start: {}", said.trim()),
        ),
    }
}

fn usual_socket() -> Option<PathBuf> {
    let folder = |name| env::var_os(name).map(PathBuf::from);
    if let Some(socket) = folder("HC_SOCKET") {
        return Some(socket);
    }
    let session = env::var("HC_SESSION").unwrap_or_else(|_| "default".into());
    let file = format!("{session}.sock");
    if let Some(runtime) = folder("XDG_RUNTIME_DIR") {
        return Some(runtime.join("herdr-core").join(file));
    }
    let state = folder("XDG_STATE_HOME").or_else(|| Some(env::home_dir()?.join(".local/state")))?;
    Some(state.join("herdr-core").join(session).join(file))
}

pub fn request(id: u64, method: &str, params: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })
}

pub fn installed() -> Option<PathBuf> {
    let path = env::var_os("PATH").unwrap_or_default();
    let home = env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    env::split_paths(&path)
        .chain([home.join(".local/bin"), "/opt/homebrew/bin".into()])
        .map(|folder| folder.join("herdr-core"))
        .find(|program| program.is_file())
}

fn not_installed() -> Error {
    Error::new(
        "not_installed",
        format!("herdr-core is not installed. Install it with: {INSTALL}"),
    )
}

fn check_age(hello: &Value, framed: bool) -> Result<(), Error> {
    let methods = hello["methods"].as_array().cloned().unwrap_or_default();
    let complete = NEEDED_METHODS
        .iter()
        .all(|needed| methods.iter().any(|method| method == needed));
    if complete && (!framed || hello["framed"] == true) {
        return Ok(());
    }
    let version = hello["version"].as_str().unwrap_or("(unknown version)");
    Err(Error::new(
        "too_old",
        format!("herdr-core {version} is too old for modulo. Update it with: {INSTALL}"),
    ))
}
