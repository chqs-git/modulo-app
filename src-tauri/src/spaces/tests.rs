use std::collections::HashMap;
use std::thread;

use serde_json::{json, Value};

use super::document::Document;
use super::edit::{Change, Edit};
use super::placement::{Placement, Terminal};
use super::store;
use crate::helpers;
use crate::herdr::testing::Session;
use crate::herdr::{Client, Error};

fn edit(value: Value) -> Edit {
    serde_json::from_value(value).unwrap()
}

fn try_apply(document: &mut Document, value: Value) -> Result<Change, Error> {
    edit(value).apply(document)
}

fn apply(document: &mut Document, value: Value) -> Change {
    try_apply(document, value).unwrap()
}

fn created(document: &mut Document, value: Value) -> String {
    apply(document, value).created.unwrap()
}

fn add_space(document: &mut Document, name: &str) -> String {
    created(document, json!({ "action": "create_space", "name": name }))
}

fn add_tab(document: &mut Document, space: &str, terminal: &str) -> String {
    let create = json!({ "action": "create_tab", "space": space, "pane": shell(terminal) });
    created(document, create)
}

fn split(document: &mut Document, target: &str, side: &str, terminal: &str) -> String {
    let split = json!({
        "action": "split_pane", "target": target, "side": side, "pane": shell(terminal)
    });
    created(document, split)
}

fn shell(terminal: &str) -> Value {
    json!({ "type": "terminal", "options": { "terminal": terminal } })
}

fn drawn(document: &Document, space: usize, tab: usize) -> String {
    fn draw(node: &Value) -> String {
        let Some(children) = node["children"].as_array() else {
            return node["options"]["terminal"].as_str().unwrap().into();
        };
        let children = children
            .iter()
            .map(|child| format!("{}:{}", draw(&child["node"]), child["size"]));
        let children: Vec<_> = children.collect();
        let direction = node["direction"].as_str().unwrap();
        format!("{direction}({})", children.join(" "))
    }
    draw(&json!(document.spaces[space].tabs[tab].layout))
}

fn space_names(document: &Document) -> Vec<&str> {
    let spaces = document.spaces.iter();
    spaces.map(|space| space.name.as_str()).collect()
}

fn tab_id(document: &Document, space: usize, tab: usize) -> String {
    document.spaces[space].tabs[tab].id.clone()
}

struct Sample {
    document: Document,
    space: String,
    first: String,
    second: String,
    third: String,
}

fn sample() -> Sample {
    let mut document = Document::default();
    let space = add_space(&mut document, "work");
    let first = add_tab(&mut document, &space, "t1");
    let second = split(&mut document, &first, "right", "t2");
    let third = split(&mut document, &second, "down", "t3");
    Sample {
        document,
        space,
        first,
        second,
        third,
    }
}

#[test]
fn splits_nest_and_share_the_space_of_their_target() {
    let Sample {
        mut document,
        first,
        ..
    } = sample();
    assert_eq!(
        drawn(&document, 0, 0),
        "row(t1:1.0 column(t2:1.0 t3:1.0):1.0)"
    );

    split(&mut document, &first, "left", "t4");
    split(&mut document, &first, "up", "t5");

    assert_eq!(
        drawn(&document, 0, 0),
        "row(t4:0.5 column(t5:1.0 t1:1.0):0.5 column(t2:1.0 t3:1.0):1.0)"
    );
}

#[test]
fn closing_a_pane_folds_its_split_and_then_its_tab() {
    let Sample {
        mut document,
        first,
        second,
        third,
        ..
    } = sample();
    let close = |pane: &str| json!({ "action": "close_pane", "pane": pane });

    let change = apply(&mut document, close(&second));
    assert_eq!(change.closed[0].terminal(), Some("t2"));
    assert_eq!(drawn(&document, 0, 0), "row(t1:1.0 t3:1.0)");
    apply(&mut document, close(&first));
    assert_eq!(drawn(&document, 0, 0), "t3");
    apply(&mut document, close(&third));
    assert!(document.spaces[0].tabs.is_empty());

    let again = try_apply(&mut document, close(&third));
    assert_eq!(again.unwrap_err().kind, "not_found");
}

#[test]
fn a_divider_moves_between_its_two_neighbours() {
    let Sample {
        mut document,
        first,
        second,
        third,
        ..
    } = sample();
    let resize = |before: &str, after: &str, share: f64| json!({ "action": "resize_panes", "before": before, "after": after, "share": share });

    apply(&mut document, resize(&second, &third, 0.25));
    assert_eq!(
        drawn(&document, 0, 0),
        "row(t1:1.0 column(t2:0.5 t3:1.5):1.0)"
    );

    split(&mut document, &first, "down", "t4");
    apply(&mut document, resize(&first, &second, 0.75));
    assert_eq!(
        drawn(&document, 0, 0),
        "row(column(t1:1.0 t4:1.0):1.5 column(t2:0.5 t3:1.5):0.5)"
    );
}

#[test]
fn panes_move_beside_others_and_to_their_own_tab() {
    let Sample {
        mut document,
        space,
        first,
        second,
        third,
    } = sample();

    let beside = json!({ "action": "move_pane", "pane": first, "target": third, "side": "right" });
    apply(&mut document, beside);
    assert_eq!(
        drawn(&document, 0, 0),
        "column(t2:1.0 row(t3:1.0 t1:1.0):1.0)"
    );

    let away = json!({ "action": "move_pane_to_new_tab", "pane": second, "space": space });
    apply(&mut document, away);
    assert_eq!(drawn(&document, 0, 0), "row(t3:1.0 t1:1.0)");
    assert_eq!(drawn(&document, 0, 1), "t2");

    let back = json!({ "action": "move_pane", "pane": second, "target": first, "side": "left" });
    apply(&mut document, back);
    assert_eq!(document.spaces[0].tabs.len(), 1);
    assert_eq!(drawn(&document, 0, 0), "row(t3:1.0 t2:0.5 t1:0.5)");
}

#[test]
fn a_pane_moved_onto_itself_or_a_closed_one_stays() {
    let Sample {
        mut document,
        first,
        ..
    } = sample();
    let before = document.clone();

    for target in [&first, "p99"] {
        let onto =
            json!({ "action": "move_pane", "pane": first, "target": target, "side": "left" });
        let _ = try_apply(&mut document, onto);
        assert_eq!(document, before);
    }
}

#[test]
fn spaces_are_renamed_reordered_and_closed() {
    let mut document = Document::default();
    let first = add_space(&mut document, "a");
    let second = add_space(&mut document, "b");
    let update = json!({ "action": "update_space", "space": first, "name": "c", "icon": "🌱" });
    apply(&mut document, update);
    let last = json!({ "action": "move_space", "space": first, "index": 9 });
    apply(&mut document, last);
    assert_eq!(space_names(&document), ["b", "c"]);
    assert_eq!(document.spaces[1].icon, "🌱");

    let close = json!({ "action": "close_space", "space": second, "panes": [] });
    apply(&mut document, close);
    assert_eq!(space_names(&document), ["c"]);
}

#[test]
fn a_space_folder_may_start_at_home() {
    let mut document = Document::default();
    let home = std::env::home_dir().unwrap();
    for (typed, kept) in [
        ("~/code", format!("{}/code", home.display())),
        ("~other", "~other".into()),
        ("/tmp", "/tmp".into()),
    ] {
        let create = json!({ "action": "create_space", "folder": typed });
        apply(&mut document, create);
        assert_eq!(document.spaces.last().unwrap().folder, kept);
    }
}

#[test]
fn tabs_are_renamed_and_move_between_spaces() {
    let Sample { mut document, .. } = sample();
    let other = add_space(&mut document, "other");
    add_tab(&mut document, &other, "t9");
    let tab = tab_id(&document, 0, 0);

    let rename = json!({ "action": "rename_tab", "tab": tab, "name": "build" });
    apply(&mut document, rename);
    let across = json!({ "action": "move_tab", "tab": tab, "space": other, "index": 0 });
    apply(&mut document, across);

    assert!(document.spaces[0].tabs.is_empty());
    assert_eq!(document.spaces[1].tabs[0].name, "build");
    assert_eq!(drawn(&document, 1, 1), "t9");

    let nowhere = json!({ "action": "move_tab", "tab": tab, "space": "s99", "index": 0 });
    try_apply(&mut document, nowhere).unwrap_err();
    assert_eq!(document.spaces[1].tabs.len(), 2);
}

#[test]
fn closing_leaves_panes_the_user_had_not_seen() {
    let Sample {
        mut document,
        space,
        first,
        second,
        third,
    } = sample();
    let tab = tab_id(&document, 0, 0);

    let close = json!({ "action": "close_tab", "tab": tab, "panes": [first, second] });
    assert_eq!(apply(&mut document, close).closed.len(), 2);
    assert_eq!(drawn(&document, 0, 0), "t3");

    add_tab(&mut document, &space, "t4");
    let close = json!({ "action": "close_space", "space": space, "panes": [third] });
    assert_eq!(apply(&mut document, close).closed.len(), 1);
    assert_eq!(drawn(&document, 0, 0), "t4");
}

#[test]
fn a_pane_keeps_the_options_it_is_not_given() {
    let Sample {
        mut document,
        second,
        ..
    } = sample();
    let page = json!({ "type": "web", "options": { "url": "https://a.test/", "zoom": 2 } });
    let open = json!({ "action": "split_pane", "target": second, "side": "down", "pane": page });
    let web = created(&mut document, open);
    let set = |pane: &str| json!({ "action": "set_pane_options", "pane": pane, "options": { "url": "https://b.test/" } });

    apply(&mut document, set(&web));

    let kept = document.panes().find(|pane| pane.id == web).unwrap();
    assert_eq!(kept.options, json!({ "url": "https://b.test/", "zoom": 2 }));
    let gone = try_apply(&mut document, set("p99")).unwrap_err();
    assert_eq!(gone.kind, "not_found");
}

#[test]
fn a_replaced_pane_gives_up_its_place_and_its_terminal() {
    let Sample {
        mut document,
        second,
        ..
    } = sample();
    let replace = json!({ "action": "replace_pane", "pane": second, "with": shell("t9") });

    let change = apply(&mut document, replace.clone());

    assert_eq!(
        drawn(&document, 0, 0),
        "row(t1:1.0 column(t9:1.0 t3:1.0):1.0)"
    );
    assert_eq!(change.closed[0].terminal(), Some("t2"));
    assert_ne!(change.created.unwrap(), second);
    let again = try_apply(&mut document, replace).unwrap_err();
    assert_eq!(again.kind, "not_found");
}

#[test]
fn a_terminal_is_placed_only_once() {
    let Sample {
        mut document,
        space,
        ..
    } = sample();

    let again = json!({ "action": "create_tab", "space": space, "pane": shell("t1") });

    let error = try_apply(&mut document, again).unwrap_err();
    assert_eq!(error.kind, "already_placed");
}

#[test]
fn terminals_without_a_pane_are_hidden_or_unplaced() {
    let Sample {
        document,
        first,
        second,
        third,
        ..
    } = sample();
    let terminal = |address: &str, parent: Option<&str>| Terminal {
        address: address.into(),
        parent: parent.map(Into::into),
        labels: HashMap::new(),
    };
    let helper = |address: &str, pane: &str| Terminal {
        labels: HashMap::from([(helpers::LABEL.into(), pane.into())]),
        ..terminal(address, None)
    };
    let live = [
        terminal("t1", None),
        terminal("t2", Some("t1")),
        terminal("t4", Some("t1")),
        terminal("t5", Some("t4")),
        terminal("t6", Some("t2")),
        terminal("t7", None),
        terminal("t8", Some("t70")),
        terminal("vps/t9", Some("t1")),
        helper("t10", &third),
        terminal("t11", Some("t10")),
        helper("t12", "gone"),
        helper("vps/t13", &third),
    ];

    let Placement {
        hidden, unplaced, ..
    } = Placement::of(&document, &live);

    assert_eq!(hidden[&first], ["t4", "t5"]);
    assert_eq!(hidden[&second], ["t6"]);
    assert_eq!(hidden[&third], ["t11"]);
    assert_eq!(unplaced, ["t7", "t8", "vps/t9", "t12", "vps/t13"]);
}

fn names(client: &Client) -> Vec<String> {
    let spaces = store::read(client).unwrap().spaces;
    spaces.into_iter().map(|space| space.name).collect()
}

fn create(client: &Client, name: &str) {
    let create = json!({ "action": "create_space", "name": name });
    store::edit(client, &edit(create)).unwrap();
}

#[test]
fn a_conflicting_edit_is_applied_again_on_the_newer_document() {
    let session = Session::new();
    let (ours, theirs) = (session.isolated(), session.isolated());
    create(&ours, "first");

    let mut attempts = 0;
    let added = store::update(&ours, |document| {
        attempts += 1;
        if attempts == 1 {
            create(&theirs, "theirs");
        }
        edit(json!({ "action": "create_space", "name": "ours" })).apply(document)
    });

    assert_eq!(attempts, 2);
    assert_eq!(added.unwrap().created.unwrap(), "s3");
    assert_eq!(names(&ours), ["first", "theirs", "ours"]);
}

#[test]
fn two_windows_editing_at_once_lose_nothing() {
    let session = Session::new();
    let windows = [session.isolated(), session.isolated()];

    thread::scope(|scope| {
        for window in &windows {
            scope.spawn(|| (0..20).for_each(|_| create(window, "space")));
        }
    });

    assert_eq!(names(&windows[0]).len(), 40);
}

#[test]
fn the_layout_outlives_the_app_and_keeps_unknown_panes() {
    let session = Session::new();
    let client = session.isolated();
    create(&client, "kept");
    let map = json!({ "type": "acme.map", "options": { "zoom": [1, null] } });
    let add = json!({ "action": "create_tab", "space": "s1", "pane": map });
    store::edit(&client, &edit(add)).unwrap();
    drop(client);

    let reopened = session.isolated();
    create(&reopened, "new");

    let spaces = json!(store::read(&reopened).unwrap().spaces);
    let pane = json!({ "id": "p2", "type": "acme.map", "options": { "zoom": [1, null] } });
    assert_eq!(spaces[0]["tabs"][0]["layout"], pane);
}

#[test]
fn closing_a_terminal_pane_ends_its_terminal() {
    let session = Session::new();
    let client = session.isolated();
    create(&client, "work");
    let started = client.call("terminal.run", json!({ "line": "cat" }));
    let terminal = started.unwrap()["address"].as_str().unwrap().to_string();
    assert_eq!(
        store::read(&client).unwrap().placement.unplaced,
        std::slice::from_ref(&terminal)
    );
    let place = json!({ "action": "create_tab", "space": "s1", "pane": shell(&terminal) });
    let pane = store::edit(&client, &edit(place)).unwrap().created.unwrap();
    assert!(store::read(&client).unwrap().placement.unplaced.is_empty());

    let close = json!({ "action": "close_pane", "pane": pane });
    store::edit(&client, &edit(close)).unwrap();

    let live = client.call("terminal.list", json!({})).unwrap();
    assert_eq!(live["terminals"], json!([]));
}

#[test]
fn a_document_from_a_newer_modulo_is_left_alone() {
    let session = Session::new();
    let client = session.isolated();
    let newer = json!({ "last_id": 0, "spaces": [], "machines": [] });
    let set = json!({ "name": store::NAME, "value": newer, "version": 0 });
    client.call("doc.set", set).unwrap();

    let create = edit(json!({ "action": "create_space" }));

    assert_eq!(
        store::edit(&client, &create).unwrap_err().kind,
        "unreadable"
    );
    let kept = client.call("doc.get", json!({ "name": store::NAME }));
    assert_eq!(kept.unwrap()["value"], newer);
}

#[test]
fn a_tool_is_opened_once_per_space_and_goes_with_it() {
    let mut document = Document::default();
    let [work, home] = ["work", "home"].map(|name| add_space(&mut document, name));
    let open = |document: &mut Document, space: Option<&str>| {
        let pane = json!({ "type": "tool:git", "options": { "folder": "/a" } });
        created(
            document,
            json!({ "action": "open_tool", "space": space, "pane": pane }),
        )
    };
    let git = open(&mut document, Some(&work));
    assert_eq!(open(&mut document, Some(&work)), git);
    let [other, global] = [Some(&*home), None].map(|space| open(&mut document, space));
    assert_eq!(document.panes().count(), 3);

    let save = json!({ "action": "set_pane_options", "pane": git, "options": { "chosen": 1 } });
    apply(&mut document, save);
    let kept = document.panes().find(|pane| pane.id == git).unwrap();
    assert_eq!(kept.options, json!({ "folder": "/a", "chosen": 1 }));

    let close = json!({ "action": "close_space", "space": work, "panes": [] });
    assert_eq!(apply(&mut document, close).closed[0].id, git);
    apply(
        &mut document,
        json!({ "action": "close_pane", "pane": other }),
    );
    let left: Vec<_> = document.panes().map(|pane| pane.id.clone()).collect();
    assert_eq!(left, [global]);

    let gone = json!({ "type": "tool:git", "options": {} });
    let open = json!({ "action": "open_tool", "space": work, "pane": gone });
    assert_eq!(
        try_apply(&mut document, open).unwrap_err().kind,
        "not_found"
    );
}
