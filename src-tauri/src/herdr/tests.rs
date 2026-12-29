use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::attachment::Attachment;
use super::client::{AttachRequest, Client};
use super::connection::Output;
use super::events::{Update, Watch};
use super::program::{installed, Program};
use super::views::Views;

const PATIENCE: Duration = Duration::from_secs(20);

struct Session {
    root: PathBuf,
}

impl Session {
    fn new() -> Self {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let count = COUNT.fetch_add(1, Ordering::Relaxed);
        // Not the usual temporary folder: its long path does not fit in a socket address.
        let root = PathBuf::from(format!("/var/tmp/modulo-{}-{count}", std::process::id()));
        fs::create_dir_all(root.join("run")).unwrap();
        Self { root }
    }

    fn isolated(&self) -> Client {
        let real = installed().expect("these tests need herdr-core installed, see README.md");
        let root = self.root.display();
        self.program(&format!(
            "exec env -i PATH=/usr/bin:/bin SHELL=/bin/sh HC_SESSION=test HOME={root} \
             XDG_RUNTIME_DIR={root}/run XDG_STATE_HOME={root}/state XDG_CONFIG_HOME={root}/config \
             '{}' \"$@\"",
            real.display()
        ))
    }

    fn program(&self, script: &str) -> Client {
        let path = self.path();
        fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        Client::new(Program {
            socket: Some(self.root.join("run/herdr-core/test.sock")),
            ..program_at(&path)
        })
    }

    fn impatient(&self) -> Client {
        Client::new(Program {
            timeout: Duration::from_secs(1),
            ..program_at(&self.path())
        })
    }

    fn path(&self) -> PathBuf {
        self.root.join("herdr-core")
    }

    fn server(&self, verb: &str) {
        let done = Command::new(self.path())
            .args(["server", verb])
            .output()
            .unwrap();
        assert!(done.status.success(), "server {verb}: {done:?}");
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = Command::new(self.path()).args(["server", "stop"]).output();
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn client_for(path: &Path) -> Client {
    Client::new(program_at(path))
}

fn program_at(path: &Path) -> Program {
    Program {
        path: Some(path.into()),
        ..Program::default()
    }
}

fn run(client: &Client, line: &str) -> String {
    let started = client.call("terminal.run", json!({ "line": line }));
    let address = started.unwrap()["address"].clone();
    address.as_str().unwrap().to_string()
}

struct View {
    attachment: Attachment,
    output: Receiver<Output>,
    seen: String,
}

impl View {
    fn open(client: &Client, terminal: &str) -> Self {
        let (send, output) = channel();
        let request = AttachRequest {
            terminal: terminal.into(),
            cols: 80,
            rows: 24,
            history: 0,
        };
        let on_output = Box::new(move |piece| drop(send.send(piece)));
        Self {
            attachment: client.attach(&request, on_output).unwrap(),
            output,
            seen: String::new(),
        }
    }

    fn wait_for(&mut self, text: &str) {
        while !self.seen.contains(text) {
            match self.output.recv_timeout(PATIENCE) {
                Ok(Output::Bytes(bytes)) => {
                    self.seen += &String::from_utf8_lossy(&bytes);
                    self.attachment.acknowledge(bytes.len() as u32).unwrap();
                }
                Ok(Output::Ended(reason)) => panic!("ended before {text:?}: {reason}"),
                Err(_) => panic!("never showed {text:?}, only {:?}", self.seen),
            }
        }
    }

    fn end(&self) -> Value {
        loop {
            if let Output::Ended(reason) = self.output.recv_timeout(PATIENCE).unwrap() {
                return reason;
            }
        }
    }
}

struct Updates {
    received: Receiver<Update>,
    _watch: Watch,
}

impl Updates {
    fn of(client: &Client) -> Self {
        let (send, received) = channel();
        Self {
            _watch: client.watch(move |update| drop(send.send(update))),
            received,
        }
    }

    fn next(&self) -> Update {
        self.received.recv_timeout(PATIENCE).unwrap()
    }

    fn snapshot(&self) -> Value {
        loop {
            if let Update::Snapshot(terminals) = self.next() {
                return terminals;
            }
        }
    }

    fn event(&self, kind: &str) -> Value {
        loop {
            match self.next() {
                Update::Event(event) if event["type"] == kind => return event,
                _ => {}
            }
        }
    }
}

#[test]
fn a_call_starts_a_stopped_core_and_is_answered() {
    let session = Session::new();
    let client = session.isolated();

    let written = json!({ "name": "modulo.test", "value": { "a": 1 }, "version": 0 });
    client.call("doc.set", written.clone()).unwrap();
    let read = client.call("doc.get", json!({ "name": "modulo.test" }));
    assert_eq!(read.unwrap()["value"], json!({ "a": 1 }));

    let stale = client.call("doc.set", written).unwrap_err();
    assert_eq!(stale.kind, "conflict");
}

#[test]
fn events_follow_a_snapshot() {
    let session = Session::new();
    let client = session.isolated();
    let updates = Updates::of(&client);
    assert_eq!(updates.snapshot(), json!([]));

    let terminal = run(&client, "cat");

    assert_eq!(updates.event("created")["terminal"], terminal);
}

#[test]
fn an_attached_terminal_takes_input_and_resizes() {
    let session = Session::new();
    let client = session.isolated();
    let echo = "while read word; do echo \"$word is $(stty size)\"; done";
    let terminal = run(&client, echo);
    let mut view = View::open(&client, &terminal);

    view.attachment.input(b"first\r").unwrap();
    view.wait_for("first is 24 80");
    view.attachment.resize(100, 30).unwrap();
    view.attachment.input(b"second\r").unwrap();
    view.wait_for("second is 30 100");

    let kill = json!({ "terminal": terminal });
    client.call("terminal.kill", kill).unwrap();
    assert_eq!(view.end()["reason"], "killed");
}

#[test]
fn output_keeps_flowing_past_the_first_credit() {
    let session = Session::new();
    let client = session.isolated();
    let flood = "read go; head -c 1000000 /dev/zero | tr '\\0' x; echo finished; cat";
    let mut view = View::open(&client, &run(&client, flood));

    view.attachment.input(b"\r").unwrap();

    view.wait_for("finished");
    assert!(view.seen.len() > 1_000_000);
}

#[test]
fn output_pauses_until_it_is_acknowledged() {
    let session = Session::new();
    let client = session.isolated();
    let flood = "read go; head -c 20000000 /dev/zero | tr '\\0' x; cat";
    let view = View::open(&client, &run(&client, flood));
    view.attachment.input(b"\r").unwrap();

    let mut received = 0;
    while let Ok(Output::Bytes(bytes)) = view.output.recv_timeout(Duration::from_secs(2)) {
        received += bytes.len();
    }

    assert!(
        received < 10_000_000,
        "{received} bytes came unacknowledged"
    );
}

#[test]
fn a_large_paste_during_a_flood_blocks_nobody() {
    let session = Session::new();
    let client = session.isolated();
    let mut view = View::open(&client, &run(&client, "yes"));

    let start = Instant::now();
    for _ in 0..8 {
        view.attachment.input(&[b'x'; 1 << 20]).unwrap();
    }

    assert!(start.elapsed() < Duration::from_secs(1));
    view.wait_for("y");
    client.call("terminal.list", json!({})).unwrap();
}

#[test]
fn a_view_removed_while_attaching_is_detached() {
    let session = Session::new();
    let client = session.isolated();
    let terminal = run(&client, "cat");
    let views = Views::default();
    let id = views.reserve();
    let View {
        attachment, output, ..
    } = View::open(&client, &terminal);

    views.clear();
    views.fill(id, attachment);

    while !matches!(output.recv_timeout(PATIENCE).unwrap(), Output::Ended(_)) {}
    assert_eq!(views.with(id, |_| Ok(())).unwrap_err().kind, "not_found");
}

#[test]
fn a_stopped_core_stays_stopped_until_it_is_needed() {
    let session = Session::new();
    let client = session.isolated();
    let updates = Updates::of(&client);
    updates.snapshot();

    session.server("stop");

    assert!(matches!(updates.next(), Update::Disconnected(_)));
    let quiet = updates.received.recv_timeout(Duration::from_secs(4));
    assert!(quiet.is_err(), "the watcher started it again");
    client.call("terminal.list", json!({})).unwrap();
    updates.snapshot();
}

#[test]
fn a_run_may_take_longer_than_other_calls() {
    let session = Session::new();
    session.isolated().call("terminal.list", json!({})).unwrap();

    let slow = json!({ "line": "sleep 3; echo done", "wait": true });
    let finished = session.impatient().call("terminal.run", slow).unwrap();

    assert_eq!(finished["wait"]["reason"], "exit");
}

#[test]
fn a_core_that_never_greets_times_out() {
    let session = Session::new();
    session.program("[ $1 = server ] || exec sleep 60");

    let error = session.impatient().call("terminal.list", json!({}));

    assert_eq!(error.unwrap_err().kind, "timeout");
}

#[test]
fn a_silent_connection_is_replaced() {
    let session = Session::new();
    let methods = r#"["terminal.attach","events.subscribe","doc.set"]"#;
    let hello = format!(r#"{{"id":0,"result":{{"framed":true,"methods":{methods}}}}}"#);
    let count = session.root.join("connections");
    session.program(&format!(
        "[ $1 = server ] && exit; echo >> {}; read hello; echo '{hello}'; exec sleep 60",
        count.display()
    ));
    let client = session.impatient();

    for _ in 0..2 {
        let error = client.call("terminal.list", json!({})).unwrap_err();
        assert_eq!(error.kind, "timeout");
    }

    assert_eq!(fs::read_to_string(count).unwrap().lines().count(), 2);
}

#[test]
fn a_noisy_core_does_not_stall() {
    let session = Session::new();
    let methods = r#"["terminal.attach","events.subscribe","doc.set"]"#;
    let hello = format!(r#"{{"id":0,"result":{{"methods":{methods}}}}}"#);
    let snapshot = r#"{"id":1,"result":{"seq":0,"terminals":[]}}"#;
    let client = session.program(&format!(
        "read hello; echo '{hello}'; head -c 1000000 /dev/zero >&2; echo '{snapshot}'; cat"
    ));

    assert_eq!(Updates::of(&client).snapshot(), json!([]));
}

#[test]
fn terminals_open_in_the_home_folder() {
    let session = Session::new();
    let client = session.program("pwd >&2; exit 1");

    let error = client.call("terminal.list", json!({})).unwrap_err();

    let home = std::env::home_dir().unwrap();
    let said = error.message.rsplit(' ').next().unwrap();
    assert_eq!(
        fs::canonicalize(said).unwrap(),
        fs::canonicalize(home).unwrap()
    );
}

#[test]
fn detaching_leaves_the_terminal_running() {
    let session = Session::new();
    let client = session.isolated();
    let terminal = run(&client, "cat");
    let View {
        attachment, output, ..
    } = View::open(&client, &terminal);

    drop(attachment);

    while !matches!(output.recv_timeout(PATIENCE).unwrap(), Output::Ended(_)) {}
    let mut again = View::open(&client, &terminal);
    again.attachment.input(b"still here\r").unwrap();
    again.wait_for("still here");
}

#[test]
fn everything_reconnects_after_a_restart() {
    let session = Session::new();
    let client = session.isolated();
    let updates = Updates::of(&client);
    updates.snapshot();
    let terminal = run(&client, "cat");
    let view = View::open(&client, &terminal);

    session.server("restart");

    assert_eq!(view.end()["reason"], "disconnected");
    let snapshot = updates.snapshot();
    assert_eq!(snapshot[0]["address"], terminal);
    let mut again = View::open(&client, &terminal);
    again.attachment.input(b"hello again\r").unwrap();
    again.wait_for("hello again");
}

#[test]
fn a_dropped_watch_goes_quiet() {
    let session = Session::new();
    let client = session.isolated();
    let Updates { received, _watch } = Updates::of(&client);
    drop(_watch);

    let start = Instant::now();
    while received.recv_timeout(PATIENCE).is_ok() {}

    assert!(start.elapsed() < PATIENCE);
}

#[test]
fn a_missing_core_says_how_to_install_it() {
    let client = client_for(Path::new("/nowhere/herdr-core"));

    let error = client.call("terminal.list", json!({})).unwrap_err();

    assert_eq!(error.kind, "not_installed");
    assert!(error.message.contains("install.sh"), "{}", error.message);
    let Update::Disconnected(error) = Updates::of(&client).next() else {
        panic!("expected the watcher to report it too");
    };
    assert_eq!(error.kind, "not_installed");
}

#[test]
fn an_old_core_says_how_to_update_it() {
    let session = Session::new();
    let hello = r#"{"id":0,"result":{"version":"0.0.1","methods":["terminal.list"]}}"#;
    let client = session.program(&format!("read hello; echo '{hello}'; cat"));

    let error = client.call("terminal.list", json!({})).unwrap_err();

    assert_eq!(error.kind, "too_old");
    assert!(error.message.contains("0.0.1"), "{}", error.message);
    assert!(error.message.contains("install.sh"), "{}", error.message);
}

#[test]
fn a_core_that_cannot_start_says_why() {
    let session = Session::new();
    let failure = r#"{"error":{"kind":"unavailable","message":"no room"}}"#;
    let client = session.program(&format!("echo '{failure}' >&2; exit 1"));

    let error = client.call("terminal.list", json!({})).unwrap_err();

    assert_eq!(error.message, "no room");
}

#[test]
fn documents_of_other_apps_are_never_written() {
    let client = client_for(Path::new("/nowhere/herdr-core"));

    for name in ["herdr-app", "modulo", "modulox.spaces", ""] {
        let params = json!({ "name": name, "value": 1, "version": 0 });
        assert_eq!(client.call("doc.set", params).unwrap_err().kind, "refused");
    }
    let unnamed = json!({ "value": 1, "version": 0 });
    assert_eq!(client.call("doc.set", unnamed).unwrap_err().kind, "refused");
}
