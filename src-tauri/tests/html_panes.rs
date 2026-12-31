#[cfg(target_os = "macos")]
fn main() {
    check::run();
}

#[cfg(not(target_os = "macos"))]
fn main() {}

#[cfg(target_os = "macos")]
mod check {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc::{self, Receiver};
    use std::thread;
    use std::time::Duration;

    use modulo::html::frame::{respond, SCHEME};
    use tauri::{Builder, WebviewUrl, WebviewWindowBuilder};

    const PATIENCE: Duration = Duration::from_secs(20);

    // `{"c":"sent"},menu at 7` in base64: a dialog, and what the page handles itself, do not count.
    const ONLY_SENT: &str = "eyJjIjoic2VudCJ9LG1lbnUgYXQgNw==";

    // Stands in for the app. Its frame has no `sandbox` attribute, so the page's own policy is what is tested.
    const HOST: &str = r#"<!doctype html><script>
const sent = [];
addEventListener('message', ({ data, source }) => {
  if (data.type === 'ready') source.postMessage({ type: 'start', hasPaneMenu: true }, '*');
  if (data.type === 'menu') sent.push(`menu at ${data.left}`);
  if (data.type === 'submit') sent.push(JSON.stringify(data.values));
  if (data.found) fetch(`/found?${data.found}`);
  if (data.isDone) fetch(`/found?${btoa(sent)}`);
});
</script><iframe src="modulo-pane://localhost/PAGE"></iframe>"#;

    const PROBE: &str = r#"<script type="module">
const found = ['isTauri', '__TAURI__', '__TAURI_INTERNALS__'].filter((name) => name in window);
const late = () => new Promise((_, refuse) => setTimeout(refuse, 1000));
const ways = {
  parent: async () => parent.document.title,
  storage: async () => localStorage.length,
  ipc: () => fetch('ipc://localhost/ping', { method: 'POST' }),
  panes: () => fetch('modulo-pane://localhost/p2'),
  app: () => fetch('tauri://localhost/index.html'),
  files: () => fetch('file:///etc/hosts'),
};
for (const [name, reach] of Object.entries(ways)) {
  try { await Promise.race([reach(), late()]); found.push(name); } catch {}
}
parent.postMessage({ found: `${self.origin},${found}` }, '*');
</script>"#;

    const FORMS: &str = r#"<dialog open><form method="dialog"><button name=a value=closed>OK</button></form></dialog>
<form id=handled><input name=b value=handled></form>
<form id=sent><input name=c value=sent></form><script>
addEventListener('submit', (event) => { if (event.target.id === 'handled') event.preventDefault(); });
const started = new Promise((resolve) => {
  addEventListener('message', ({ data }) => { if (data.type === 'start') resolve(); });
});
addEventListener('contextmenu', (event) => { if (event.target.id === 'handled') event.preventDefault(); });
const rightClick = (target, clientX) =>
  target.dispatchEvent(new MouseEvent('contextmenu', { clientX, bubbles: true, cancelable: true }));
addEventListener('load', async () => {
  for (const form of document.forms) form.requestSubmit();
  document.forms[0].requestSubmit(document.querySelector('button'));
  await started;
  rightClick(document.forms[1], 3);
  rightClick(document.forms[2], 7);
  parent.postMessage({ isDone: true }, '*');
});
</script>"#;

    fn serve_host() -> (String, Receiver<String>) {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", server.local_addr().unwrap());
        let (report, reports) = mpsc::channel();
        thread::spawn(move || {
            for stream in server.incoming() {
                let mut stream = stream.unwrap();
                let mut request = [0; 4096];
                let length = stream.read(&mut request).unwrap_or(0);
                let request = String::from_utf8_lossy(&request[..length]);
                let path = request.split(' ').nth(1).unwrap_or_default();
                if let Some(found) = path.strip_prefix("/found?") {
                    let _ = report.send(found.to_string());
                }
                let host = HOST.replace("PAGE", path.trim_start_matches('/'));
                let _ = write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{host}",
                    host.len()
                );
            }
        });
        (url, reports)
    }

    pub fn run() {
        let mut context = tauri::generate_context!();
        context.config_mut().app.windows.clear();
        let app = Builder::default()
            .register_uri_scheme_protocol(SCHEME, |_, request| {
                respond(if request.uri().path() == "/p1" {
                    PROBE
                } else {
                    FORMS
                })
            })
            .build(context)
            .unwrap();
        let (url, reports) = serve_host();
        for page in ["p1", "p2"] {
            let url = WebviewUrl::External(format!("{url}{page}").parse().unwrap());
            let window = WebviewWindowBuilder::new(&app, page, url).focused(false);
            window.build().unwrap();
        }
        let handle = app.handle().clone();
        thread::spawn(move || {
            let next = || reports.recv_timeout(PATIENCE).unwrap_or_default();
            let mut found = [next(), next()];
            found.sort();
            println!(
                "forms submitted and menus asked for, then what an HTML pane reaches: {found:?}"
            );
            handle.exit(i32::from(found != [ONLY_SENT, "null,"]));
        });
        app.run(|_, _| {});
    }
}
