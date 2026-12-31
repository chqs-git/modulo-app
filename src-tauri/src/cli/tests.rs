use std::time::Duration;
use std::{fs, thread};

use serde_json::{json, Value};

use super::{answer, Context};
use crate::herdr::testing::Session;
use crate::herdr::{Client, Error};
use crate::html::page;
use crate::spaces::{focus, store};

const FORM: &str = "<form><input name=city></form>";

fn context(session: &Session, caller: Option<&str>) -> Context {
    Context {
        client: session.isolated(),
        caller: caller.map(Into::into),
    }
}

fn pane(context: &Context, arguments: &[&str]) -> Result<String, Error> {
    let arguments: Vec<String> = arguments.iter().map(|&argument| argument.into()).collect();
    answer(context, &arguments)
}

fn write(session: &Session, name: &str, text: &str) -> String {
    let path = session.root.join(name);
    fs::write(&path, text).unwrap();
    path.display().to_string()
}

fn report(client: &Client, pane: &str, report: Value) {
    let report = serde_json::from_value(report).unwrap();
    page::report(client, pane, &report).unwrap();
}

fn page_document(client: &Client, pane: &str) -> Value {
    let name = format!("modulo.pane.{pane}");
    client.call("doc.get", json!({ "name": name })).unwrap()["value"].take()
}

fn drawn(client: &Client) -> Value {
    json!(store::read(client).unwrap().spaces)
}

#[test]
fn an_agent_opens_a_form_beside_itself_and_gets_its_values() {
    let session = Session::new();
    let outside = context(&session, None);
    let agent = pane(&outside, &["open", "--run", "cat"]).unwrap();
    let terminal = drawn(&outside.client)[0]["tabs"][0]["layout"]["options"]["terminal"].clone();
    let inside = context(&session, terminal.as_str());
    let path = write(&session, "form.html", FORM);

    let form = pane(&inside, &["open", "--html", &path]).unwrap();

    let layout = drawn(&inside.client)[0]["tabs"][0]["layout"].take();
    assert_eq!(layout["direction"], "row");
    assert_eq!(layout["children"][0]["node"]["id"], agent);
    assert_eq!(layout["children"][1]["node"]["id"], form);

    let typed = json!({ "revision": 1, "text": "City", "values": { "city": "Por" } });
    report(&outside.client, &form, typed);
    let read: Value = serde_json::from_str(&pane(&inside, &["read", &form]).unwrap()).unwrap();
    assert_eq!(read["text"], "City");
    assert_eq!(read["values"]["city"], "Por");
    let early = pane(&inside, &["wait", &form, "--timeout", "0"]);
    assert_eq!(early.unwrap_err().kind, "timeout");

    let sent = json!({ "revision": 1, "submitted": { "city": "Porto" } });
    let values = thread::scope(|scope| {
        let waiting = scope.spawn(|| pane(&inside, &["wait", &form, "--timeout", "20"]));
        report(&outside.client, &form, sent);
        waiting.join().unwrap()
    });
    assert_eq!(values.unwrap(), r#"{"city":"Porto"}"#);
}

#[test]
fn a_closed_page_leaves_no_document() {
    let session = Session::new();
    let context = context(&session, None);
    let path = write(&session, "form.html", FORM);
    let form = pane(&context, &["open", "--html", &path]).unwrap();
    assert_eq!(
        page_document(&context.client, &form)["source"]["html"],
        FORM
    );

    pane(&context, &["close", &form]).unwrap();
    assert_eq!(page_document(&context.client, &form), Value::Null);

    report(&context.client, &form, json!({ "revision": 1 }));
    assert_eq!(page_document(&context.client, &form), Value::Null);
    let again = pane(&context, &["read", &form]).unwrap_err();
    assert_eq!(again.kind, "not_found");
}

#[test]
fn an_updated_page_forgets_what_the_old_one_said() {
    let session = Session::new();
    let context = context(&session, None);
    let path = write(&session, "form.html", FORM);
    let form = pane(&context, &["open", "--html", &path]).unwrap();
    let sent = json!({ "revision": 1, "submitted": { "city": "Porto" } });
    report(&context.client, &form, sent.clone());

    pane(&context, &["update", &form, "--html", &path]).unwrap();
    report(&context.client, &form, sent);

    let early = pane(&context, &["wait", &form, "--timeout", "0"]);
    assert_eq!(early.unwrap_err().kind, "timeout");
    let wrong = pane(&context, &["update", &form, "--run", "cat"]);
    assert_eq!(wrong.unwrap_err().kind, "refused");
}

#[test]
fn the_same_values_submitted_again_are_told_apart() {
    let session = Session::new();
    let context = context(&session, None);
    let path = write(&session, "form.html", FORM);
    let form = pane(&context, &["open", "--html", &path]).unwrap();
    let wait = |after| {
        pane(
            &context,
            &["wait", &form, "--timeout", "0", "--after", after],
        )
    };
    let sent = |revision, submissions| {
        let sent = json!({ "city": "Porto" });
        let sent = json!({ "revision": revision, "submitted": sent, "submissions": submissions });
        report(&context.client, &form, sent);
    };
    assert_eq!(wait("0").unwrap_err().kind, "timeout");

    sent(1, 1);
    let first: Value = serde_json::from_str(&wait("0").unwrap()).unwrap();
    assert_eq!(
        first,
        json!({ "submission": 1, "values": { "city": "Porto" } })
    );
    assert_eq!(wait("1").unwrap_err().kind, "timeout");
    sent(1, 2);
    assert!(wait("1").is_ok());

    pane(&context, &["update", &form, "--html", &path]).unwrap();
    assert_eq!(wait("1").unwrap_err().kind, "timeout");
    let page = page_document(&context.client, &form);
    assert_eq!(page["seen"]["submissions"], 2);
}

#[test]
fn a_form_submitted_before_they_were_counted_counts_once() {
    let session = Session::new();
    let context = context(&session, None);
    let path = write(&session, "form.html", FORM);
    let form = pane(&context, &["open", "--html", &path]).unwrap();
    let sent = json!({ "revision": 1, "submitted": { "city": "Porto" } });
    report(&context.client, &form, sent);

    let wait = |after| {
        let words = ["wait", &form, "--timeout", "0", "--after", after];
        pane(&context, &words)
    };
    let first: Value = serde_json::from_str(&wait("0").unwrap()).unwrap();
    assert_eq!(first["submission"], 1);
    assert_eq!(wait("1").unwrap_err().kind, "timeout");
}

#[test]
fn a_large_page_stays_in_its_file() {
    let session = Session::new();
    let context = context(&session, None);
    let html = format!("<p>{}</p>", "x".repeat(2 << 20));
    let path = write(&session, "large.html", &html);

    let large = pane(&context, &["open", "--html", &path]).unwrap();

    assert!(page_document(&context.client, &large)["source"]["file"].is_string());
    assert_eq!(page::html(&context.client, &large).unwrap(), html);
}

#[test]
fn a_form_with_a_password_never_opens() {
    let session = Session::new();
    let context = context(&session, None);
    let path = write(&session, "form.html", "<input type=password name=a>");

    let refused = pane(&context, &["open", "--html", &path]);

    assert_eq!(refused.unwrap_err().kind, "refused");
    assert_eq!(drawn(&context.client), json!([]));
}

#[test]
fn programs_run_hidden_or_shown_and_tell_how_they_ended() {
    let session = Session::new();
    let outside = context(&session, None);
    let owner = pane(&outside, &["open", "--run", "cat"]).unwrap();
    let list = pane(&outside, &["list"]).unwrap();
    let row: Value = serde_json::from_str(&list).unwrap();
    assert_eq!(row["id"], owner);
    let inside = context(&session, row["terminal"].as_str());

    let failing = ["open", "--run", "echo out; exit 3", "--place", "hidden"];
    let hidden = pane(&inside, &failing).unwrap();
    let ended = pane(&inside, &["wait", &hidden, "--timeout", "20"]).unwrap();
    let ended: Value = serde_json::from_str(&ended).unwrap();
    assert_eq!(ended["exit_code"], 3);
    assert_eq!(pane(&inside, &["read", &hidden]).unwrap(), "out");

    let helper = pane(&inside, &["open", "--run", "cat", "--place", "hidden"]).unwrap();
    assert!(pane(&inside, &["list"]).unwrap().contains("hidden_in"));
    let shown = pane(&inside, &["move", &helper, "--place", "down"]).unwrap();
    let layout = drawn(&inside.client)[0]["tabs"][0]["layout"].take();
    assert_eq!(layout["children"][1]["node"]["id"], shown);

    pane(&inside, &["update", &shown, "--run", "sleep 60"]).unwrap();
    let replaced = pane(&inside, &["wait", &helper, "--timeout", "20"]).unwrap();
    assert!(replaced.contains("killed"), "{replaced}");
}

#[test]
fn panes_move_and_ask_for_the_focus() {
    let session = Session::new();
    let context = context(&session, None);
    let first = pane(&context, &["open", "--web", "https://example.com"]).unwrap();
    let plugin = [
        "open",
        "--type",
        "acme.map",
        "--options",
        r#"{"zoom":3}"#,
        "--beside",
        &first,
    ];
    let second = pane(&context, &plugin).unwrap();
    assert!(pane(&context, &["move", &second]).is_err());

    pane(&context, &["move", &second, "--place", "tab"]).unwrap();
    assert_eq!(
        drawn(&context.client)[0]["tabs"][1]["layout"]["options"]["zoom"],
        3
    );
    pane(
        &context,
        &["move", &second, "--beside", &first, "--place", "up"],
    )
    .unwrap();
    let tabs = drawn(&context.client)[0]["tabs"].take();
    assert_eq!(tabs[0]["layout"]["children"][0]["node"]["id"], second);
    assert_eq!(tabs[1], Value::Null);

    pane(&context, &["focus", &second]).unwrap();
    assert_eq!(focus::take(&context.client).unwrap(), Some(second));
    assert_eq!(focus::take(&context.client).unwrap(), None);
}

#[test]
fn a_mistyped_command_does_nothing() {
    let session = Session::new();
    let context = context(&session, None);
    for arguments in [
        vec!["opne"],
        vec!["open"],
        vec!["open", "--run", "cat", "--web", "https://example.com"],
        vec!["open", "--run", "cat", "--palce", "tab"],
        vec!["open", "--web", "https://example.com", "--place", "hidden"],
        vec!["open", "--run"],
        vec!["read"],
        vec!["list", "p1"],
    ] {
        let error = pane(&context, &arguments).unwrap_err();
        assert_eq!(error.kind, "usage", "{arguments:?}");
    }
    assert_eq!(pane(&context, &["list"]).unwrap(), "");
}

#[test]
fn a_program_that_replaces_its_own_starter_lives_on() {
    let session = Session::new();
    let outside = context(&session, None);
    let id = pane(&outside, &["open", "--run", "cat"]).unwrap();
    let row: Value = serde_json::from_str(&pane(&outside, &["list"]).unwrap()).unwrap();
    let old = row["terminal"].as_str().unwrap();
    let inside = context(&session, Some(old));

    pane(&inside, &["update", &id, "--run", "cat"]).unwrap();
    pane(&outside, &["wait", old, "--timeout", "20"]).unwrap();

    let running = pane(&outside, &["wait", &id, "--timeout", "1"]);
    assert_eq!(running.unwrap_err().kind, "timeout");
}

#[test]
fn a_terminal_in_a_pane_can_be_asked_for_by_name() {
    let session = Session::new();
    let context = context(&session, None);
    let run = json!({ "line": "cat", "name": "bob" });
    let started = context.client.call("terminal.run", run).unwrap();
    let address = started["address"].as_str().unwrap();
    pane(&context, &["move", "bob"]).unwrap();

    pane(&context, &["focus", "bob"]).unwrap();
    pane(&context, &["close", "bob"]).unwrap();

    assert_eq!(pane(&context, &["list"]).unwrap(), "", "{address}");
}

#[test]
fn a_long_submission_makes_room_for_itself() {
    let session = Session::new();
    let context = context(&session, None);
    let path = write(&session, "form.html", FORM);
    let form = pane(&context, &["open", "--html", &path]).unwrap();
    let sent = |length: usize| {
        let values = json!({ "city": "x".repeat(length) });
        let report =
            json!({ "revision": 1, "text": "City", "values": values, "submitted": values });
        page::report(
            &context.client,
            &form,
            &serde_json::from_value(report).unwrap(),
        )
    };

    assert_eq!(sent(2 << 20).unwrap_err().kind, "too_large");
    sent(600 << 10).unwrap();

    let values = pane(&context, &["wait", &form, "--timeout", "5"]).unwrap();
    assert!(values.len() > 600 << 10);
}

#[test]
fn waiting_ends_with_the_core_and_does_not_start_it_again() {
    let session = Session::new();
    let context = context(&session, None);
    let id = pane(&context, &["open", "--run", "cat"]).unwrap();

    let ended = thread::scope(|scope| {
        let waiting = scope.spawn(|| pane(&context, &["wait", &id, "--timeout", "20"]));
        thread::sleep(Duration::from_secs(1));
        session.server("stop");
        waiting.join().unwrap()
    });

    assert_ne!(ended.map_err(|error| error.kind), Err("timeout".into()));
    assert!(!session.root.join("run/herdr-core/test.sock").exists());
}

#[test]
fn a_helper_opens_panes_beside_its_own() {
    let session = Session::new();
    let outside = context(&session, None);
    pane(&outside, &["open", "--run", "cat"]).unwrap();
    let chat = json!({ "action": "create_space" });
    let space = store::edit(&outside.client, &serde_json::from_value(chat).unwrap()).unwrap();
    let tab = json!({
        "action": "create_tab", "space": space.created, "pane": { "type": "chat", "options": {} }
    });
    let tab = serde_json::from_value(tab).unwrap();
    let owner = store::edit(&outside.client, &tab).unwrap().created.unwrap();
    let labels = json!({ "line": "cat", "labels": { "modulo.helper": owner } });
    let helper = outside.client.call("terminal.run", labels).unwrap()["address"].take();
    let inside = context(&session, helper.as_str());
    let path = write(&session, "form.html", FORM);

    let form = pane(&inside, &["open", "--html", &path]).unwrap();

    let layout = drawn(&outside.client)[1]["tabs"][0]["layout"].take();
    assert_eq!(layout["children"][0]["node"]["id"], owner);
    assert_eq!(layout["children"][1]["node"]["id"], form);
}
