use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{self, ErrorKind, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::Duration;

const FULL_PIPE_WAIT: Duration = Duration::from_millis(1);

// What a helper reads and writes. A terminal in between would cut long lines and echo the input.
#[derive(Clone)]
pub struct Files {
    pub folder: PathBuf,
    input: PathBuf,
    pub output: PathBuf,
}

impl Files {
    pub fn at(folder: &Path) -> Self {
        Self {
            folder: folder.into(),
            input: folder.join("input"),
            output: folder.join("output.jsonl"),
        }
    }

    pub fn create(&self) -> io::Result<()> {
        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&self.folder)?;
        OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.output)?;
        if self.input.exists() {
            return Ok(());
        }
        let made = Command::new("mkfifo").arg(&self.input).output()?;
        // Another window may have made it in the meantime.
        if made.status.success() || self.input.exists() {
            return Ok(());
        }
        Err(io::Error::other(String::from_utf8_lossy(&made.stderr)))
    }

    // The input goes first: without it a follower knows the pane is closed, and reports no end.
    pub fn remove(&self) -> io::Result<()> {
        unless_missing(fs::remove_file(&self.input))?;
        unless_missing(fs::remove_dir_all(&self.folder))
    }

    pub fn are_removed(&self) -> bool {
        !self.input.exists()
    }

    // The last run that is ready for messages.
    pub fn started(&self) -> Option<u32> {
        let id = fs::read_to_string(self.folder.join("pid")).ok()?;
        id.trim().parse().ok()
    }

    pub fn send(&self, line: &str, process: u32) -> io::Result<()> {
        let turn = File::open(&self.output)?;
        turn.lock()?;
        // Without waiting, opening a pipe that nobody reads fails.
        let mut input = OpenOptions::new()
            .write(true)
            .custom_flags(libc::O_NONBLOCK)
            .open(&self.input)?;
        let line = format!("{line}\n");
        let mut left = line.as_bytes();
        while !left.is_empty() {
            match input.write(left) {
                Ok(written) => left = &left[written..],
                Err(error) if error.kind() == ErrorKind::WouldBlock && is_alive(process) => {
                    thread::sleep(FULL_PIPE_WAIT)
                }
                Err(error) if error.kind() == ErrorKind::Interrupted => {}
                Err(error) => return Err(error),
            }
        }
        Ok(())
    }
}

pub fn is_alive(process: u32) -> bool {
    // Signal 0 only asks.
    unsafe { libc::kill(process as libc::pid_t, 0) == 0 }
}

fn unless_missing(done: io::Result<()>) -> io::Result<()> {
    match done {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        done => done,
    }
}
