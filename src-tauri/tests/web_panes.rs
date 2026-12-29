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
    use std::panic::{catch_unwind, AssertUnwindSafe};
    use std::sync::mpsc::{self, Receiver};
    use std::thread;
    use std::time::Duration;

    use modulo::web::{show, take_picture, Place, Watching, WebPane};
    use tauri::{AppHandle, Builder, Url, WebviewUrl, WebviewWindowBuilder};

    const PATIENCE: Duration = Duration::from_secs(20);

    const PROBE: &str = r#"<!doctype html><script type="module">
const found = ['isTauri', 'ipc', '__TAURI__', '__TAURI_INTERNALS__'].filter((name) => name in window);
const late = new Promise((_, refuse) => setTimeout(refuse, 1000));
const ways = {
  invoke: () => window.__TAURI__.core.invoke('ping'),
  internals: () => window.__TAURI_INTERNALS__.invoke('ping'),
  message: () => window.webkit.messageHandlers.ipc.postMessage('{}'),
  request: async () => { if (!(await fetch('ipc://localhost/ping', { method: 'POST' })).ok) throw 0; },
};
for (const [name, call] of Object.entries(ways)) {
  try { await Promise.race([call(), late]); found.push(name); } catch {}
}
await fetch(`/found?${found}`);
</script>"#;

    #[tauri::command]
    fn ping() {}

    struct Site {
        url: Url,
        reports: Receiver<String>,
    }

    impl Site {
        fn serve() -> Self {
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
                    let _ = write!(
                        stream,
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{PROBE}",
                        PROBE.len()
                    );
                }
            });
            Self {
                url: url.parse().unwrap(),
                reports,
            }
        }

        fn report(&self) -> String {
            self.reports
                .recv_timeout(PATIENCE)
                .expect("the page never reported")
        }
    }

    pub fn run() {
        let mut context = tauri::generate_context!();
        context.config_mut().app.windows.clear();
        let app = Builder::default()
            .manage(Watching::default())
            .invoke_handler(tauri::generate_handler![ping])
            .build(context)
            .unwrap();
        let handle = app.handle().clone();
        thread::spawn(move || {
            let check = AssertUnwindSafe(|| {
                a_remote_page_cannot_call_the_app(&handle);
                a_shown_page_can_be_pictured(&handle);
            });
            let checked = catch_unwind(check);
            handle.exit(i32::from(checked.is_err()));
        });
        app.run(|_, _| {});
    }

    fn a_remote_page_cannot_call_the_app(app: &AppHandle) {
        let site = Site::serve();

        // Without this, a probe that finds nothing anywhere would pass.
        let plain = WebviewWindowBuilder::new(app, "plain", WebviewUrl::External(site.url.clone()));
        let plain = plain.focused(false).build().unwrap();
        let exposed = site.report();
        assert!(exposed.contains("__TAURI__"), "the probe missed: {exposed}");

        let window = plain.as_ref().window();
        let site_url = site.url.to_string();
        app.run_on_main_thread(move || {
            let pane = WebPane {
                id: "p1".into(),
                url: site_url,
                place: Some(Place {
                    left: 0.0,
                    top: 0.0,
                    width: 200.0,
                    height: 200.0,
                }),
            };
            show(&window, &[pane])
                .map_err(|error| error.message)
                .unwrap();
        })
        .unwrap();
        assert_eq!(site.report(), "", "a web pane reached the app");
        println!("a remote page cannot call the app: ok (a Tauri webview exposes {exposed})");
    }

    // Uses the pane the check above leaves open.
    fn a_shown_page_can_be_pictured(app: &AppHandle) {
        let (send, taken) = mpsc::channel();
        app.run_on_main_thread(move || {
            take_picture("p1", move |picture| drop(send.send(picture)));
        })
        .unwrap();
        let picture = taken.recv_timeout(PATIENCE).expect("no picture came");
        assert!(picture.starts_with(&[0xff, 0xd8]), "not a JPEG");
        println!("a shown page can be pictured: ok");
    }
}
