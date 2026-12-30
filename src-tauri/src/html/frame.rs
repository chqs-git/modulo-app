use std::sync::Arc;

use tauri::http::{header, Request, Response};
use tauri::{Manager, Runtime, UriSchemeContext, UriSchemeResponder};

use super::given::GivenPages;
use super::page;
use crate::herdr::Client;

pub const SCHEME: &str = "modulo-pane";

// The sandbox gives a page an origin of its own, even if the frame's own attribute were lost.
const POLICY: &str = "sandbox allow-scripts allow-forms; \
    default-src https: data: blob: 'unsafe-inline' 'unsafe-eval'; form-action 'none'";

const STYLE: &str = include_str!("../../../ui/html/frame/frame.css");
const BRIDGE: &str = include_str!("../../../ui/html/frame/bridge.js");
const DOCTYPE: &str = "<!doctype html>";

pub fn serve<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let client = context.app_handle().state::<Arc<Client>>().inner().clone();
    let path = request.uri().path().trim_start_matches('/');
    if let Some(html) = context.app_handle().state::<GivenPages>().at(path) {
        return responder.respond(respond(&html));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let pane = request.uri().path().trim_start_matches('/');
        let html = page::html(&client, pane).unwrap_or_else(|error| as_text(&error.message));
        responder.respond(respond(&html));
    });
}

pub fn respond(html: &str) -> Response<Vec<u8>> {
    Response::builder()
        .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
        .header(header::CONTENT_SECURITY_POLICY, POLICY)
        .header(header::CACHE_CONTROL, "no-store")
        .body(with_bridge(html).into_bytes())
        .expect("these headers are fixed")
}

// Before anything of the page's own, but after its doctype, or it would be drawn in quirks mode.
fn with_bridge(html: &str) -> String {
    let html = html.trim_start_matches('\u{feff}').trim_start();
    let has_doctype = html
        .get(..9)
        .is_some_and(|start| start.eq_ignore_ascii_case("<!doctype"));
    let (doctype, page) = match html.find('>') {
        Some(end) if has_doctype => html.split_at(end + 1),
        _ => (DOCTYPE, html),
    };
    format!("{doctype}<style>{STYLE}</style><script>{BRIDGE}</script>{page}")
}

fn as_text(message: &str) -> String {
    let escaped = message.replace('&', "&amp;").replace('<', "&lt;");
    format!("<p>{escaped}</p>")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bridge_comes_first_and_keeps_the_doctype() {
        let strict = with_bridge("\n<!DOCTYPE html>\n<p>hi");
        assert!(strict.starts_with("<!DOCTYPE html><style>"));
        assert!(strict.ends_with("</script>\n<p>hi"));

        let bare = with_bridge("<p>é");
        assert!(bare.starts_with("<!doctype html><style>"));
        assert!(bare.ends_with("</script><p>é"));
    }
}
