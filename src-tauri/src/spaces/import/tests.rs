use serde_json::{json, Value};

use super::{add_new, read, run, Imported, HERDR_APP};
use crate::herdr::testing::Session;
use crate::herdr::Client;
use crate::spaces::document::Document;
use crate::spaces::layout::Node;
use crate::spaces::store;

const LIVE: [&str; 7] = ["t2", "t3", "t5", "t7", "t8", "t9", "t27"];

fn saved() -> Value {
    serde_json::from_str(include_str!("saved.json")).unwrap()
}

fn import(document: &mut Document, saved: Value, live: &[&str]) -> Imported {
    add_new(document, &read(saved).unwrap(), live)
}

fn drawn(node: &Node) -> String {
    let split = match node {
        Node::Pane(pane) => return pane.terminal().unwrap().into(),
        Node::Split(split) => split,
    };
    let children = split.children.iter();
    let children = children.map(|child| format!("{}:{:.2}", drawn(&child.node), child.size));
    let children: Vec<_> = children.collect();
    format!("{:?}({})", split.direction, children.join(" "))
}

fn outline(document: &Document) -> Vec<String> {
    let spaces = document.spaces.iter();
    let lines = spaces.map(|space| {
        let tabs = space.tabs.iter();
        let tabs: Vec<_> = tabs
            .map(|tab| format!("{}={}", tab.name, drawn(&tab.layout)))
            .collect();
        format!("{} in {}: {}", space.name, space.folder, tabs.join(", "))
    });
    lines.collect()
}

#[test]
fn a_saved_copy_keeps_its_order_names_folders_tabs_and_sizes() {
    let mut document = Document::default();

    let imported = import(&mut document, saved(), &LIVE);

    assert_eq!(
        outline(&document),
        [
            "korvo in /Users/me: =Row(t2:0.95 Column(t3:0.61 t7:1.29 t8:1.10):1.05)",
            "korvo 2 in /Users/me: =t5",
            " in /Users/me/activity: build=t9, =t27",
        ]
    );
    assert_eq!(imported.spaces, ["sp21c7", "sp1482", "sp3397"]);
    assert_eq!(imported.left_out, 0);
}

#[test]
fn importing_again_adds_only_new_spaces() {
    let mut document = Document::default();
    let mut herdr = saved();
    let added = herdr["spaces"].as_array_mut().unwrap().remove(1);
    import(&mut document, herdr.clone(), &LIVE);
    document.spaces[0].name = "renamed".into();
    let before = document.clone();

    assert_eq!(
        import(&mut document, herdr.clone(), &LIVE),
        Imported::default()
    );
    assert_eq!(document, before);

    herdr["spaces"].as_array_mut().unwrap().insert(0, added);
    assert_eq!(import(&mut document, herdr, &LIVE).spaces, ["sp1482"]);
    assert_eq!(document.spaces[..2], before.spaces);
}

#[test]
fn panes_that_cannot_come_along_are_counted_and_leave_no_gap() {
    let mut document = Document::default();
    let mut herdr = saved();
    let stack = &mut herdr["spaces"][0]["tabs"][0]["root"]["children"][1]["children"];
    stack[0]["content"] = json!({ "mod": "markdown", "props": { "file": "README.md" } });
    let twice = herdr["spaces"][0]["tabs"][0].clone();
    herdr["spaces"][1]["tabs"] = json!([twice]);

    let imported = import(&mut document, herdr, &["t2", "t7", "t8", "t9"]);

    assert_eq!(
        outline(&document),
        [
            "korvo in /Users/me: =Row(t2:0.95 Column(t7:1.08 t8:0.92):1.05)",
            " in /Users/me/activity: build=t9",
        ]
    );
    assert_eq!(imported.left_out, 6);
}

#[test]
fn a_size_in_pixels_becomes_an_equal_share() {
    let mut document = Document::default();
    let mut herdr = saved();
    let stack = &mut herdr["spaces"][0]["tabs"][0]["root"]["children"][1]["children"];
    stack[0]["size"] = json!({ "px": 200.0 });
    stack[1]["size"] = json!({ "weight": 0.25 });
    stack[2]["size"] = json!({ "weight": 0.25 });

    import(&mut document, herdr, &LIVE);

    let sizes = "Column(t3:1.00 t7:1.00 t8:1.00)";
    assert!(outline(&document)[0].contains(sizes), "{document:?}");
}

#[test]
fn an_unexpected_shape_stops_with_a_message() {
    let mut stacked = saved();
    stacked["spaces"][0]["tabs"][0]["root"]["type"] = json!("stack");
    let mut unnamed = saved();
    unnamed["spaces"][2]
        .as_object_mut()
        .unwrap()
        .remove("folder");
    for (shape, reason) in [
        (stacked, "stack"),
        (unnamed, "folder"),
        (json!({}), "spaces"),
    ] {
        let error = read(shape).unwrap_err();
        assert_eq!(error.kind, "unreadable");
        assert!(error.message.contains(reason), "{}", error.message);
    }
    assert_eq!(read(Value::Null).unwrap_err().kind, "not_found");
}

fn start(client: &Client) -> String {
    let started = client.call("terminal.run", json!({ "line": "cat" }));
    started.unwrap()["address"].as_str().unwrap().into()
}

#[test]
fn the_same_terminals_are_shared_and_the_document_of_herdr_is_not_written() {
    let session = Session::new();
    let client = session.isolated();
    let terminal = start(&client);
    let pane = json!({ "type": "block", "content": { "terminal": terminal } });
    let tab = json!({ "id": "tb1", "name": "", "root": pane });
    let space = json!({ "id": "sp1", "name": "work", "folder": "/tmp", "tabs": [tab] });
    let set = json!({ "name": HERDR_APP, "version": 0, "value": { "spaces": [space] } });
    client.call_unchecked("doc.set", set).unwrap();
    let herdr = || {
        client
            .call("doc.get", json!({ "name": HERDR_APP }))
            .unwrap()
    };
    let before = herdr();

    assert_eq!(run(&client).unwrap().spaces, ["sp1"]);
    assert_eq!(run(&client).unwrap(), Imported::default());

    assert_eq!(herdr(), before);
    let layout = store::read(&client).unwrap();
    let pane = layout.panes().next().unwrap();
    assert_eq!(pane.terminal(), Some(&*terminal));
    assert_eq!(layout.placement.unplaced, [""; 0]);
}

#[test]
fn helpers_are_not_imported_and_a_new_pane_does_not_inherit_one() {
    let session = Session::new();
    let client = session.isolated();
    let terminal = start(&client);
    let helper = |pane: &str| -> String {
        let request = json!({ "line": "cat", "labels": { "modulo.helper": pane } });
        let started = client.call("terminal.run", request).unwrap();
        started["address"].as_str().unwrap().into()
    };
    let pane = Document::default().new_id("p");
    let (former, other) = (helper(&pane), helper("p99"));
    let block = |terminal: &str| json!({ "type": "block", "content": { "terminal": terminal } });
    let children = [block(&terminal), block(&former), block(&other)];
    let tab = json!({ "name": "", "root": { "type": "row", "children": children } });
    let space = json!({ "id": "sp1", "name": "work", "folder": "/tmp", "tabs": [tab] });
    let set = json!({ "name": HERDR_APP, "version": 0, "value": { "spaces": [space] } });
    client.call_unchecked("doc.set", set).unwrap();

    assert_eq!(run(&client).unwrap().left_out, 2);

    let layout = store::read(&client).unwrap();
    let panes: Vec<_> = layout.panes().collect();
    assert_eq!(panes.len(), 1);
    assert_eq!(panes[0].id, pane);
    assert_eq!(panes[0].terminal(), Some(&*terminal));
    assert!(layout.placement.helpers.is_empty());
    assert_eq!(layout.placement.unplaced, [other]);
}
