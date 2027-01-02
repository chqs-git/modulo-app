mod browser;
pub mod cli;
mod config;
mod git;
mod helpers;
mod herdr;
pub mod html;
mod menu;
mod notification;
mod plugins;
mod spaces;
mod update;
pub mod web;

use std::sync::Arc;

use herdr::commands::{self, Watching};
use herdr::Views;
use tauri::webview::PageLoadEvent;
use tauri::{App, Builder, Manager, Runtime};

fn build<R: Runtime>(builder: Builder<R>) -> tauri::Result<App<R>> {
    let mut context = tauri::generate_context!();
    plugins::assets::add_plugins(&mut context);
    builder
        .manage(Arc::new(herdr::Client::default()))
        .manage(Watching::default())
        .manage(menu::Picked::default())
        .manage(Arc::new(Views::default()))
        .manage(web::Watching::default())
        .manage(helpers::commands::Followers::default())
        .manage(html::given::GivenPages::default())
        .register_asynchronous_uri_scheme_protocol(html::frame::SCHEME, html::frame::serve)
        .on_menu_event(menu::on_pick)
        .on_page_load(|page, load| {
            // A reloaded page no longer knows its old views.
            if load.event() == PageLoadEvent::Started {
                page.state::<Arc<Views>>().clear();
                page.state::<helpers::commands::Followers>().clear();
                page.state::<html::given::GivenPages>().clear();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::herdr_call,
            commands::herdr_watch,
            commands::terminal_attach,
            commands::terminal_input,
            commands::terminal_input_bytes,
            commands::terminal_resize,
            commands::terminal_recolor,
            commands::terminal_detach,
            commands::terminal_ack,
            browser::open_in_browser,
            config::commands::config_read,
            config::commands::config_write,
            config::commands::config_open,
            git::commands::git_branches,
            helpers::commands::helper_connect,
            helpers::commands::helper_disconnect,
            helpers::commands::helper_start,
            helpers::commands::helper_send,
            helpers::commands::helper_stop,
            html::commands::html_read,
            html::commands::html_report,
            html::commands::html_give,
            html::commands::html_take_back,
            menu::menu_set,
            notification::notify_in_background,
            plugins::commands::plugins_list,
            plugins::commands::plugins_log,
            plugins::commands::plugins_confirm,
            plugins::commands::plugins_go_back,
            spaces::commands::spaces_read,
            spaces::commands::spaces_edit,
            spaces::commands::spaces_take_focus,
            spaces::commands::spaces_import,
            update::commands::update_check,
            update::commands::update_install,
            update::commands::update_restart,
            web::commands::web_watch,
            web::commands::web_show,
            web::commands::web_picture,
            web::commands::web_go,
            web::commands::web_take_focus_back,
        ])
        .build(context)
}

pub fn run() {
    let app = build(Builder::default()).expect("modulo failed to start");
    web::watch_presses(app.handle());
    app.run(|_, _| {});
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::WebviewWindowBuilder;

    #[test]
    fn opens_one_main_window_at_start() {
        let app = build(mock_builder()).unwrap();

        let [window] = app.config().app.windows.as_slice() else {
            panic!("expected exactly one window");
        };

        assert_eq!(window.label, "main");
        assert!(window.create);
    }

    #[test]
    fn ships_the_page() {
        let app = build(mock_builder()).unwrap();

        assert!(app.asset_resolver().get("index.html".into()).is_some());
    }

    #[test]
    fn the_page_reaches_herdr_only_through_allowed_calls() {
        let app = build(mock_builder()).unwrap();
        let page = WebviewWindowBuilder::new(&app, "page", Default::default())
            .build()
            .unwrap();
        let refusal = |command: &str, arguments: Value| {
            let request = InvokeRequest {
                cmd: command.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: "tauri://localhost".parse().unwrap(),
                body: InvokeBody::Json(arguments),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.into(),
            };
            get_ipc_response(&page, request).unwrap_err()["kind"].clone()
        };

        let stop = json!({ "method": "server.stop", "params": {} });
        assert_eq!(refusal("herdr_call", stop), "refused");
        let typed = json!({ "view": 7, "data": "x" });
        assert_eq!(refusal("terminal_input", typed), "not_found");
    }
}
