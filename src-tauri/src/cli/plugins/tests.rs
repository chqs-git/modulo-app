use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::os::unix::fs::{symlink, PermissionsExt};
use std::process::Command;
use std::thread;

use super::*;

const REPO: &str = "someone/plugin-chat";

// Stands in for GitHub: `latest` leads to the tag written in the file of that name.
struct Fixture {
    root: PathBuf,
    context: Context,
}

impl Fixture {
    fn new(test: &str) -> Self {
        let root = env::temp_dir().join(format!("modulo-install-{test}-{}", std::process::id()));
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let host = format!("http://{}", listener.local_addr().unwrap());
        let served = root.join("github");
        fs::create_dir_all(&served).unwrap();
        thread::spawn(move || {
            for asked in listener.incoming() {
                serve(asked.unwrap(), &served);
            }
        });
        let context = Context {
            installed: root.join("plugins"),
            host,
            confirm: |_| Ok(true),
        };
        Self { root, context }
    }

    fn release(&self, tag: &str, name: &str) {
        let work = self.root.join("work");
        fs::create_dir_all(work.join("bin")).unwrap();
        self.release_version(tag, name, tag);
    }

    fn release_version(&self, tag: &str, name: &str, version: &str) {
        let work = self.root.join("work");
        let manifest = format!(
            r#"{{"name":"{name}","version":"{version}","api":1,"script":"main.js","helper":"bin/helper"}}"#
        );
        fs::write(work.join("plugin.json"), manifest).unwrap();
        fs::write(work.join("main.js"), tag).unwrap();
        fs::write(work.join("bin/helper"), "").unwrap();
        fs::set_permissions(work.join("bin/helper"), fs::Permissions::from_mode(0o755)).unwrap();
        let files = self.files(tag);
        fs::create_dir_all(&files).unwrap();
        let packed = Command::new("sh")
            .args(["-c", r#"tar -czf "$1/plugin.tar.gz" -C "$2" . && cd "$1" && shasum -a 256 plugin.tar.gz > plugin.tar.gz.sha256"#, "pack"])
            .args([&files, &work])
            .status();
        assert!(packed.unwrap().success());
        let releases = self.root.join("github").join(REPO).join("releases");
        fs::write(releases.join("latest"), tag).unwrap();
    }

    fn files(&self, tag: &str) -> PathBuf {
        let releases = self.root.join("github").join(REPO).join("releases");
        releases.join("download").join(tag)
    }

    fn plugin(&self, arguments: &[&str]) -> Result<String, Error> {
        let arguments: Vec<String> = arguments.iter().map(|&argument| argument.into()).collect();
        answer(&self.context, &arguments)
    }

    fn refusal(&self, arguments: &[&str]) -> String {
        self.plugin(arguments).unwrap_err().message
    }

    fn script(&self) -> String {
        fs::read_to_string(self.context.installed.join("chat/main.js")).unwrap()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn serve(mut asked: TcpStream, folder: &Path) {
    let mut lines = BufReader::new(asked.try_clone().unwrap()).lines();
    let request = lines.next().unwrap().unwrap();
    while lines.next().is_some_and(|line| !line.unwrap().is_empty()) {}
    let path = request.split(' ').nth(1).unwrap();
    let found = fs::read(folder.join(path.trim_start_matches('/')));
    let (status, header, body) = match found {
        Ok(tag) if path.ends_with("/latest") => {
            let tag = String::from_utf8(tag).unwrap();
            let page = path.replace("/latest", &format!("/tag/{tag}"));
            ("302 Found", format!("Location: {page}\r\n"), vec![])
        }
        Ok(body) => ("200 OK", String::new(), body),
        Err(_) if path.contains("/tag/") => ("200 OK", String::new(), vec![]),
        Err(_) => ("404 Not Found", String::new(), vec![]),
    };
    let length = body.len();
    let head = format!(
        "HTTP/1.1 {status}\r\n{header}Content-Length: {length}\r\nConnection: close\r\n\r\n"
    );
    asked.write_all(head.as_bytes()).unwrap();
    if !request.starts_with("HEAD") {
        asked.write_all(&body).unwrap();
    }
}

#[test]
fn a_plugin_is_installed_updated_and_removed() {
    let github = Fixture::new("whole");
    github.release("v1", "chat");
    github.plugin(&["install", REPO]).unwrap();
    assert_eq!(github.script(), "v1");
    assert_eq!(
        github.plugin(&["list"]).unwrap(),
        format!("chat  v1 from {REPO}")
    );
    assert!(github.plugin(&["update"]).unwrap().contains("up to date"));

    github.release("v2", "chat");
    github.plugin(&["update", "chat"]).unwrap();
    assert_eq!(github.script(), "v2");
    github.release("v3", "chat");
    github.plugin(&["install", REPO]).unwrap();
    assert_eq!(github.script(), "v3");

    github.plugin(&["remove", "chat"]).unwrap();
    assert_eq!(github.plugin(&["list"]).unwrap(), "");
    let left = fs::read_dir(github.context.installed.join(".previous"));
    assert_eq!(left.unwrap().count(), 0);
}

#[test]
fn a_download_that_is_not_right_changes_nothing() {
    let github = Fixture::new("wrong");
    assert!(github
        .refusal(&["install", REPO])
        .contains("could not find"));
    github.release("v1", "chat");
    github.plugin(&["install", REPO]).unwrap();

    github.release("v2", "chat");
    fs::write(github.files("v2").join("plugin.tar.gz.sha256"), "0000").unwrap();
    assert!(github.refusal(&["update"]).contains("does not match"));
    fs::remove_file(github.files("v2").join("plugin.tar.gz.sha256")).unwrap();
    assert!(github.refusal(&["update"]).contains("could not download"));
    github.release("v3", "other");
    assert!(github.refusal(&["update"]).contains("another plugin"));

    assert_eq!(github.script(), "v1");
    let left = fs::read_dir(&github.context.installed).unwrap();
    assert_eq!(left.count(), 1);
}

#[test]
fn nothing_is_installed_without_a_yes() {
    let mut github = Fixture::new("asks");
    github.context.confirm = |_| Ok(false);
    github.release("v1", "chat");

    assert!(github
        .refusal(&["install", REPO])
        .contains("nothing was installed"));
    assert_eq!(github.plugin(&["list"]).unwrap(), "");
    github.plugin(&["install", REPO, "--yes"]).unwrap();
    assert_eq!(github.script(), "v1");
}

#[test]
fn a_plugin_somebody_works_on_is_left_alone() {
    let github = Fixture::new("own");
    github.release("v1", "chat");
    let work = github.root.join("mine");
    fs::create_dir_all(&work).unwrap();
    fs::create_dir_all(&github.context.installed).unwrap();
    let place = github.context.installed.join("chat");
    symlink(&work, &place).unwrap();

    assert!(github.refusal(&["install", REPO]).contains("linked to"));
    assert!(github.refusal(&["update", "chat"]).contains("linked to"));
    github.plugin(&["remove", "chat"]).unwrap();
    assert!(work.is_dir() && !place.is_symlink());

    fs::create_dir(&place).unwrap();
    assert!(github.refusal(&["remove", "chat"]).contains("by hand"));
    assert!(github.refusal(&["remove", ".."]).contains("no plugin"));
    assert!(place.is_dir());
}

#[test]
fn only_a_repo_is_looked_for() {
    let github = Fixture::new("repo");
    for repo in ["chat", "a/b/c", "../x", "a/", "--output/x", "a/b?c"] {
        assert!(github
            .refusal(&["install", repo])
            .contains("not a GitHub repo"));
    }
}

#[test]
fn an_archive_cannot_reach_outside_or_get_stuck() {
    let github = Fixture::new("hostile");
    let outside = github.root.join("zshrc");
    fs::write(&outside, "mine").unwrap();
    let work = github.root.join("work");
    fs::create_dir_all(work.join("closed")).unwrap();
    fs::write(work.join("closed/file"), "").unwrap();
    let close = |mode| fs::set_permissions(work.join("closed"), fs::Permissions::from_mode(mode));
    close(0o555).unwrap();
    symlink(&outside, work.join(".source.json")).unwrap();
    github.release("v1", "chat");
    close(0o755).unwrap();

    github.plugin(&["install", REPO]).unwrap();
    assert_eq!(fs::read_to_string(&outside).unwrap(), "mine");
    github.plugin(&["remove", "chat"]).unwrap();
    // `.previous` is only made by an update.
    let left = fs::read_dir(&github.context.installed).unwrap();
    assert_eq!(left.count(), 0);

    github.release_version("v2", "chat", "1.0\u{202e}");
    assert!(github
        .refusal(&["install", REPO])
        .contains("not plain text"));
}
