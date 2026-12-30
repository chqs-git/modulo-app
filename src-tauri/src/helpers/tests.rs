use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

use super::files::Files;
use super::follow::{follow, Heard, Line};
use super::run::{prepare, running, send, start, stop, Helper, Launch};
use crate::herdr::testing::Session;
use crate::herdr::{change_document, Client, Error};
use crate::spaces::edit::Edit;
use crate::spaces::store;

const PATIENCE: Duration = Duration::from_secs(20);

const COUNT: &str =
    r#"n=0; while [ $n -lt 1000 ]; do n=$((n+1)); echo "{\"n\":$n}"; sleep 0.02; done"#;
const ECHO: &str = r#"echo "{\"args\":\"$*\",\"folder\":\"$PWD\"}"; while IFS= read -r line; do
[ "$line" = '"quit"' ] && printf '{"cut' && exit; printf '%s\n' "$line"; done"#;

struct Home {
    client: Client,
    session: Session,
    pane: String,
}

impl Home {
    fn new() -> Self {
        let session = Session::new();
        let client = session.isolated();
        edit(&client, json!({ "action": "create_space" }));
        let chat = json!({ "type": "chat", "options": {} });
        let tab = json!({ "action": "create_tab", "space": "s1", "pane": chat });
        let pane = edit(&client, tab).unwrap();
        Self {
            client,
            session,
            pane,
        }
    }

    fn launch(&self, script: &str) -> Launch {
        let program = self.session.root.join("counter");
        fs::write(&program, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        Launch {
            program,
            arguments: vec!["one".into(), "two words".into()],
            folder: Some("/usr".into()),
        }
    }

    fn start(&self, script: &str) {
        start(&self.client, &self.pane, &self.launch(script)).unwrap();
    }

    fn send(&self, line: &str) -> Result<(), Error> {
        send(&self.client, &self.pane, line)
    }

    fn follow(&self, after: u64) -> Follow {
        let files = prepare(&self.client, &self.pane).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let (tell, heard) = channel();
        let stopped = stop.clone();
        let (client, pane) = (self.session.isolated(), self.pane.clone());
        thread::spawn(move || {
            let running = || running(&client, &pane);
            follow(&files, after, &stopped, running, |news| {
                drop(tell.send(news))
            })
        });
        Follow { heard, stop }
    }

    fn close(&self) {
        let close = json!({ "action": "close_pane", "pane": self.pane });
        edit(&self.client, close);
    }

    fn live(&self) -> Vec<Value> {
        let listed = self.client.call("terminal.list", json!({})).unwrap();
        listed["terminals"].as_array().unwrap().clone()
    }
}

fn edit(client: &Client, edit: Value) -> Option<String> {
    let edit = serde_json::from_value(edit).unwrap();
    store::edit(client, &edit).unwrap().created
}

struct Follow {
    heard: Receiver<Heard>,
    stop: Arc<AtomicBool>,
}

impl Drop for Follow {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

impl Follow {
    fn next(&self) -> Heard {
        self.heard.recv_timeout(PATIENCE).expect("nothing came")
    }

    fn lines(&self) -> Vec<Line> {
        match self.next() {
            Heard::Lines { lines } => lines,
            other => panic!("expected lines, not {other:?}"),
        }
    }

    fn texts(&self, count: usize) -> Vec<String> {
        let mut texts = vec![];
        while texts.len() < count {
            texts.extend(self.lines().into_iter().map(|line| line.text));
        }
        texts
    }

    // Everything up to the end of the replay.
    fn replay(&self, is_running: bool) -> Vec<Line> {
        let mut replayed = vec![];
        loop {
            match self.next() {
                Heard::Lines { lines } => replayed.extend(lines),
                news => {
                    assert_eq!(news, Heard::CaughtUp { is_running });
                    return replayed;
                }
            }
        }
    }
}

fn numbers(lines: &[Line]) -> Vec<u64> {
    let number = |line: &Line| serde_json::from_str::<Value>(&line.text).unwrap()["n"].as_u64();
    lines.iter().map(|line| number(line).unwrap()).collect()
}

#[test]
fn a_helper_counts_on_while_nobody_listens() {
    let home = Home::new();
    home.start(COUNT);
    let first = home.follow(0);
    first.replay(true);
    first.lines();
    drop(first);
    thread::sleep(Duration::from_millis(500));

    let second = home.follow(0);
    let mut seen = second.replay(true);
    assert!(seen.len() > 10);
    seen.extend(second.lines());

    let expected: Vec<u64> = (1..=seen.len() as u64).collect();
    assert_eq!(numbers(&seen), expected);
    let rest = home.follow(seen[4].position).replay(true);
    assert_eq!(numbers(&rest)[0], 6);
    home.close();
}

#[test]
fn closing_the_pane_leaves_nothing_behind() {
    let home = Home::new();
    home.start("sleep 1234 & echo $!; echo $$; exec sleep 1234");
    let follow = home.follow(0);
    let mut processes = follow.replay(true);
    while processes.len() < 2 {
        processes.extend(follow.lines());
    }
    let files = prepare(&home.client, &home.pane).unwrap();

    home.close();

    let ended = |line: &Line| {
        let id: i32 = line.text.parse().unwrap();
        (0..100).any(|_| {
            thread::sleep(Duration::from_millis(20));
            unsafe { libc::kill(id, 0) != 0 }
        })
    };
    assert!(processes.iter().all(ended));
    assert!(home.live().is_empty());
    assert!(!files.output.exists());
    let name = format!("modulo.helper.{}", home.pane);
    let stored = home.client.call("doc.get", json!({ "name": name }));
    assert_eq!(stored.unwrap()["value"], Value::Null);
    // No end is reported, or a plugin would start it again.
    assert!(follow.heard.recv_timeout(PATIENCE).is_err());

    let late = start(&home.client, &home.pane, &home.launch(COUNT));
    assert_eq!(late.unwrap_err().kind, "closed");
    assert!(home.live().is_empty());
    let left = home.client.call("doc.get", json!({ "name": name }));
    assert_eq!(left.unwrap()["value"], Value::Null);
}

#[test]
fn messages_of_any_length_go_both_ways() {
    let home = Home::new();
    let follow = home.follow(0);
    assert!(follow.replay(false).is_empty());
    assert_eq!(home.send("1").unwrap_err().kind, "not_running");

    home.start(ECHO);

    let hello = r#"{"args":"one two words","folder":"/usr"}"#;
    assert_eq!(follow.texts(1), [hello]);
    let long = format!("\"{}\"", "é".repeat(200_000));
    home.send(&long).unwrap();
    home.send("2").unwrap();
    assert_eq!(follow.texts(2), [long.as_str(), "2"]);
    home.close();
}

#[test]
fn an_end_is_told_and_the_next_run_goes_on_in_the_same_log() {
    let home = Home::new();
    let follow = home.follow(0);
    follow.replay(false);
    home.start(ECHO);
    follow.texts(1);

    home.send("\"quit\"").unwrap();
    assert_eq!(follow.next(), Heard::Exited);
    home.start(ECHO);
    let after = follow.texts(2);
    assert_eq!(after[0], "{\"cut");
    assert!(after[1].starts_with("{\"args\""));

    stop(&home.client, &home.pane).unwrap();
    assert_eq!(follow.next(), Heard::Exited);
    stop(&home.client, &home.pane).unwrap();

    home.start("echo 1");
    assert_eq!(follow.texts(1), ["1"]);
    assert_eq!(follow.next(), Heard::Exited);
    home.close();
}

#[test]
fn one_helper_runs_per_pane_and_none_shows_as_a_terminal() {
    let home = Home::new();
    let launch = home.launch(ECHO);
    let (client, pane) = (&home.client, &home.pane);
    thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| start(client, pane, &launch).unwrap());
        }
    });

    assert_eq!(home.live().len(), 1);
    let placement = store::read(client).unwrap().placement;
    assert!(placement.unplaced.is_empty() && placement.hidden.is_empty());
    home.close();
}

#[test]
fn a_helper_that_cannot_run_is_named() {
    let home = Home::new();
    let launch = Launch {
        program: PathBuf::from("/nowhere/helper"),
        arguments: vec![],
        folder: None,
    };

    let error = start(&home.client, &home.pane, &launch).unwrap_err();

    assert!(error.message.contains("/nowhere/helper"));
    home.close();
}

#[test]
fn a_long_log_is_replayed_in_order() {
    let root = std::env::temp_dir().join(format!("modulo-replay-{}", std::process::id()));
    let files = Files::at(&root);
    files.create().unwrap();
    let text: String = (1..=2000).map(|n| format!("{{\"n\":{n}}}\n")).collect();
    fs::write(&files.output, format!("\n#start 1\n{text}")).unwrap();

    let mut heard = vec![];
    let stop = AtomicBool::new(false);
    follow(
        &files,
        0,
        &stop,
        || Ok(None),
        |news| {
            if let Heard::Lines { lines } = news {
                heard.extend(lines);
            } else {
                assert_eq!(news, Heard::CaughtUp { is_running: false });
                stop.store(true, Ordering::Relaxed);
            }
        },
    )
    .unwrap();

    assert_eq!(numbers(&heard), (1..=2000).collect::<Vec<u64>>());
    files.remove().unwrap();
}

#[test]
fn a_helper_started_again_as_soon_as_it_ends_runs() {
    let home = Home::new();
    let follow = home.follow(0);
    follow.replay(false);
    for _ in 0..15 {
        home.start("exit");
        assert_eq!(follow.next(), Heard::Exited);
        home.start("exec sleep 1234");
        assert!(running(&home.client, &home.pane).unwrap().is_some());
        stop(&home.client, &home.pane).unwrap();
        assert_eq!(follow.next(), Heard::Exited);
    }
    home.close();
}

#[test]
fn a_start_is_never_told_as_an_end() {
    let home = Home::new();
    let follow = home.follow(0);
    follow.replay(false);
    for _ in 0..10 {
        home.start("echo 1; exec sleep 1234");
        assert_eq!(follow.texts(1), ["1"]);
        let early = follow.heard.recv_timeout(Duration::from_millis(120));
        assert!(early.is_err(), "{early:?}");
        stop(&home.client, &home.pane).unwrap();
        assert_eq!(follow.next(), Heard::Exited);
    }
    home.close();
}

#[test]
fn a_helper_that_reads_nothing_still_counts_as_running() {
    let home = Home::new();
    let follow = home.follow(0);
    follow.replay(false);

    home.start("exec </dev/null; echo 1; exec sleep 1234");

    assert_eq!(follow.texts(1), ["1"]);
    assert!(follow
        .heard
        .recv_timeout(Duration::from_millis(300))
        .is_err());
    assert_eq!(home.follow(0).replay(true).len(), 1);
    assert_eq!(home.send("1").unwrap_err().kind, "not_running");
    home.close();
}

#[test]
fn a_process_left_over_does_not_stand_in_for_its_helper() {
    let home = Home::new();
    let follow = home.follow(0);
    follow.replay(false);
    // Reads the same input, and survives the hangup.
    home.start("exec 3<&0; (trap '' HUP TERM; exec sleep 5) <&3 & echo 1");
    assert_eq!(follow.texts(1), ["1"]);
    assert_eq!(follow.next(), Heard::Exited);
    assert_eq!(home.send("1").unwrap_err().kind, "not_running");

    home.start(ECHO);
    follow.texts(1);
    home.send("2").unwrap();
    assert_eq!(follow.texts(1), ["2"]);
    home.close();
}

#[test]
fn any_kind_of_pane_ends_its_helper() {
    let mut home = Home::new();
    let page = json!({ "type": "html", "options": {} });
    let split =
        json!({ "action": "split_pane", "target": home.pane, "side": "right", "pane": page });
    home.pane = edit(&home.client, split).unwrap();
    home.start(ECHO);

    home.close();

    assert!(home.live().is_empty());
}

#[test]
fn a_helper_can_close_its_own_pane() {
    let home = Home::new();
    let files = prepare(&home.client, &home.pane).unwrap();
    home.start(ECHO);
    let close = json!({ "action": "close_pane", "pane": home.pane });
    store::update(&home.client, |document| {
        serde_json::from_value::<Edit>(close.clone())
            .unwrap()
            .apply(document)
    })
    .unwrap();

    // Up to here the caller lives, so nothing may be left but the helper itself.
    super::forget(&home.client, &home.pane).unwrap();

    assert_eq!(home.live().len(), 1);
    assert!(!files.folder.exists());
    stop(&home.client, &home.pane).unwrap();
    assert!(home.live().is_empty());
}

#[test]
fn a_new_pane_does_not_take_over_what_an_old_one_left() {
    let home = Home::new();
    home.start(COUNT);
    let old = prepare(&home.client, &home.pane).unwrap();
    change_document(&home.client, store::NAME, |spaces| {
        *spaces = Value::Null;
        Ok(())
    })
    .unwrap();

    edit(&home.client, json!({ "action": "create_space" }));
    let chat = json!({ "type": "chat", "options": {} });
    let tab = json!({ "action": "create_tab", "space": "s1", "pane": chat });
    assert_eq!(edit(&home.client, tab).unwrap(), home.pane);

    assert!(home.live().is_empty());
    assert!(!old.folder.exists());
    assert!(home.follow(0).replay(false).is_empty());
    home.close();
}

#[test]
fn a_tool_has_a_helper_until_it_closes() {
    let mut home = Home::new();
    let tool = json!({ "type": "tool:git", "options": {} });
    let open = json!({ "action": "open_tool", "space": "s1", "pane": tool });
    home.pane = edit(&home.client, open).unwrap();
    home.start(ECHO);
    assert_eq!(home.live().len(), 1);
    assert!(store::read(&home.client)
        .unwrap()
        .placement
        .unplaced
        .is_empty());

    home.close();

    assert!(home.live().is_empty());
}

#[test]
fn a_helper_that_herdr_is_still_starting_can_be_listed() {
    let listed = json!([{ "address": "t1", "pid": null }, { "address": "t2", "pid": 7 }]);
    let helpers: Vec<Helper> = serde_json::from_value(listed).unwrap();
    assert_eq!(helpers[0].pid, None);
    assert_eq!(helpers[1].pid, Some(7));
}
