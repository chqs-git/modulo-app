use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use super::client::Client;
use super::program::{installed, Program};

pub struct Session {
    pub root: PathBuf,
}

impl Session {
    pub fn new() -> Self {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let count = COUNT.fetch_add(1, Ordering::Relaxed);
        // Not the usual temporary folder: its long path does not fit in a socket address.
        let root = PathBuf::from(format!("/var/tmp/modulo-{}-{count}", std::process::id()));
        fs::create_dir_all(root.join("run")).unwrap();
        Self { root }
    }

    pub fn isolated(&self) -> Client {
        let real = installed().expect("these tests need herdr-core installed, see README.md");
        let root = self.root.display();
        self.program(&format!(
            "exec env -i PATH=/usr/bin:/bin SHELL=/bin/sh HC_SESSION=test HOME={root} \
             XDG_RUNTIME_DIR={root}/run XDG_STATE_HOME={root}/state XDG_CONFIG_HOME={root}/config \
             '{}' \"$@\"",
            real.display()
        ))
    }

    pub fn program(&self, script: &str) -> Client {
        let path = self.path();
        fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        Client::new(Program {
            socket: Some(self.root.join("run/herdr-core/test.sock")),
            ..program_at(&path)
        })
    }

    pub fn impatient(&self) -> Client {
        Client::new(Program {
            timeout: Duration::from_secs(1),
            ..program_at(&self.path())
        })
    }

    fn path(&self) -> PathBuf {
        self.root.join("herdr-core")
    }

    pub fn server(&self, verb: &str) {
        let done = Command::new(self.path())
            .args(["server", verb])
            .output()
            .unwrap();
        assert!(done.status.success(), "server {verb}: {done:?}");
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = Command::new(self.path()).args(["server", "stop"]).output();
        let _ = fs::remove_dir_all(&self.root);
    }
}

pub fn client_for(path: &Path) -> Client {
    Client::new(program_at(path))
}

fn program_at(path: &Path) -> Program {
    Program {
        path: Some(path.into()),
        ..Program::default()
    }
}
