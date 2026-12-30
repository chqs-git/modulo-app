use serde_json::{json, Value};

use super::{answer, Context};
use crate::helpers;
use crate::herdr::testing::Session;
use crate::herdr::{Client, Error};
use crate::spaces::store;

fn edit(client: &Client, edit: Value) -> String {
    let edit = serde_json::from_value(edit).unwrap();
    store::edit(client, &edit).unwrap().created.unwrap()
}

fn pane(context: &Context, arguments: &[&str]) -> Result<String, Error> {
    let arguments: Vec<String> = arguments.iter().map(|&argument| argument.into()).collect();
    answer(context, &arguments)
}

#[test]
fn a_tool_is_known_by_its_id_and_opens_panes_in_its_space() {
    let session = Session::new();
    let client = session.isolated();
    edit(
        &client,
        json!({ "action": "create_space", "name": "first" }),
    );
    let work = edit(&client, json!({ "action": "create_space", "name": "work" }));
    let new = json!({ "type": "tool:git", "options": { "folder": "/a" } });
    let tool = edit(
        &client,
        json!({ "action": "open_tool", "space": work, "pane": new }),
    );
    let labels = json!({ helpers::LABEL: tool });
    let run = |request: Value| client.call("terminal.run", request).unwrap()["address"].take();
    let helper = run(json!({ "line": "cat", "labels": labels }));
    let context = Context {
        client: session.isolated(),
        caller: helper.as_str().map(Into::into),
    };

    let opened = pane(&context, &["open", "--type", "notes"]).unwrap();
    let layout = store::read(&client).unwrap();
    let tab = json!(layout.spaces[1].tabs[0].layout);
    assert_eq!(tab["id"], opened);

    let started = run(json!({ "line": "cat", "parent": helper }));
    let placement = store::read(&client).unwrap().placement;
    assert_eq!(json!(placement.unplaced), json!([started]));

    let change = [
        "update",
        &tool,
        "--type",
        "tool:git",
        "--options",
        r#"{"folder":"/b"}"#,
    ];
    pane(&context, &change).unwrap();
    assert_eq!(
        store::read(&client).unwrap().tools[0].pane.options["folder"],
        "/b"
    );
    assert!(pane(&context, &["list"]).unwrap().contains(&tool));
    for refused in [vec!["focus", &tool], vec!["move", &tool, "--place", "tab"]] {
        assert_eq!(pane(&context, &refused).unwrap_err().kind, "refused");
    }
    pane(&context, &["close", &tool]).unwrap();
    assert!(store::read(&client).unwrap().tools.is_empty());
}
