use std::ffi::CString;
use std::fs;
use std::io::{Error, ErrorKind, Result};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use super::folders::stamp_of;
use super::package::Source;
use crate::helpers::is_alive;

// The versions that worked, each until the one that replaced it has started in the app.
const PREVIOUS: &str = ".previous";
const STAGING: &str = ".staging-";

// Next to the plugins, since a folder can only be renamed within its own disk.
pub struct Staging {
    pub folder: PathBuf,
}

impl Staging {
    pub fn create(installed: &Path) -> Result<Self> {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let count = COUNT.fetch_add(1, Ordering::Relaxed);
        remove_abandoned(installed)?;
        let folder = installed.join(format!("{STAGING}{}-{count}", std::process::id()));
        remove_folder(&folder)?;
        fs::create_dir_all(&folder)?;
        Ok(Self { folder })
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        let _ = remove_folder(&self.folder);
    }
}

// Left by an install that was interrupted, as with Ctrl+C at its question.
fn remove_abandoned(installed: &Path) -> Result<()> {
    fs::create_dir_all(installed)?;
    for entry in fs::read_dir(installed)?.flatten() {
        let name = entry.file_name();
        let owner = name.to_str().and_then(|name| name.strip_prefix(STAGING));
        let owner = owner.and_then(|owner| owner.split('-').next()?.parse().ok());
        if owner.is_some_and(|process| !is_alive(process)) {
            let _ = remove_folder(&entry.path());
        }
    }
    Ok(())
}

// `new` is in a staging folder, which afterwards may hold a version that is no longer needed.
pub fn put(installed: &Path, name: &str, new: &Path) -> Result<()> {
    let current = installed.join(name);
    let previous = previous(installed, name);
    if !current.exists() {
        discard(installed, &previous)?;
        return fs::rename(new, current);
    }
    if previous.exists() {
        // The current one never started, so the one before it is still the last that worked.
        return swap(new, &current);
    }
    fs::create_dir_all(installed.join(PREVIOUS))?;
    fs::rename(new, &previous)?;
    swap(&previous, &current).inspect_err(|_| drop(discard(installed, &previous)))
}

// `stamp` is that of the version that started, which an update may have replaced since.
pub fn confirm(installed: &Path, name: &str, stamp: &str) -> Result<()> {
    let previous = previous(installed, name);
    if previous.exists() && stamp_of(&installed.join(name)) == stamp {
        return discard(installed, &previous);
    }
    Ok(())
}

// Gives whether there was a version to go back to.
pub fn go_back(installed: &Path, name: &str, stamp: &str) -> Result<bool> {
    let current = installed.join(name);
    let previous = previous(installed, name);
    // Without a source it was put there by hand, after the plugin that the previous version is of.
    let is_update = previous.exists() && Source::read(&current).is_some();
    if !is_update || stamp_of(&current) != stamp {
        return Ok(false);
    }
    swap(&previous, &current)?;
    discard(installed, &previous)?;
    Ok(true)
}

// Of a linked plugin, only the link.
pub fn remove(installed: &Path, name: &str) -> Result<()> {
    discard(installed, &installed.join(name))?;
    discard(installed, &previous(installed, name))
}

fn previous(installed: &Path, name: &str) -> PathBuf {
    installed.join(PREVIOUS).join(name)
}

// The app looks at the plugins every second, and must never find one half deleted.
fn discard(installed: &Path, folder: &Path) -> Result<()> {
    if fs::symlink_metadata(folder).is_err() {
        return Ok(());
    }
    let staging = Staging::create(installed)?;
    fs::rename(folder, staging.folder.join("discarded"))
}

// In one step: a plugin that is gone for a moment has its tools closed by the app.
fn swap(one: &Path, other: &Path) -> Result<()> {
    let one = CString::new(one.as_os_str().as_bytes())?;
    let other = CString::new(other.as_os_str().as_bytes())?;
    #[cfg(target_os = "macos")]
    let failed = unsafe { libc::renamex_np(one.as_ptr(), other.as_ptr(), libc::RENAME_SWAP) };
    #[cfg(target_os = "linux")]
    let failed = unsafe {
        let here = libc::AT_FDCWD;
        libc::renameat2(
            here,
            one.as_ptr(),
            here,
            other.as_ptr(),
            libc::RENAME_EXCHANGE,
        )
    };
    if failed == 0 {
        return Ok(());
    }
    Err(Error::last_os_error())
}

fn remove_folder(folder: &Path) -> Result<()> {
    match fs::remove_dir_all(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        removed => removed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Shelf {
        root: PathBuf,
    }

    impl Shelf {
        fn new(test: &str) -> Self {
            let root = format!("modulo-versions-{test}-{}", std::process::id());
            let root = std::env::temp_dir().join(root);
            fs::create_dir_all(&root).unwrap();
            Self { root }
        }

        fn put(&self, version: &str) {
            let new = self.root.join(".new");
            fs::create_dir_all(&new).unwrap();
            fs::write(new.join("main.js"), version).unwrap();
            let source = Source {
                repo: "someone/chat".into(),
                tag: version.into(),
            };
            source.write(&new).unwrap();
            put(&self.root, "chat", &new).unwrap();
            let _ = fs::remove_dir_all(new);
        }

        fn version(&self) -> String {
            fs::read_to_string(self.root.join("chat/main.js")).unwrap()
        }

        fn stamp(&self) -> String {
            stamp_of(&self.root.join("chat"))
        }
    }

    impl Drop for Shelf {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn a_version_that_fails_makes_way_for_the_last_one_that_started() {
        let shelf = Shelf::new("back");
        shelf.put("one");
        assert!(!go_back(&shelf.root, "chat", &shelf.stamp()).unwrap());
        shelf.put("second");
        shelf.put("the third");

        assert!(go_back(&shelf.root, "chat", &shelf.stamp()).unwrap());

        assert_eq!(shelf.version(), "one");
        assert!(!go_back(&shelf.root, "chat", &shelf.stamp()).unwrap());
    }

    #[test]
    fn what_an_interrupted_install_left_is_cleared() {
        let shelf = Shelf::new("left");
        let mut ended = std::process::Command::new("true").spawn().unwrap();
        ended.wait().unwrap();
        let abandoned = shelf.root.join(format!("{STAGING}{}-0", ended.id()));
        fs::create_dir(&abandoned).unwrap();

        let staging = Staging::create(&shelf.root).unwrap();

        assert!(staging.folder.is_dir() && !abandoned.exists());
    }

    #[test]
    fn news_about_a_version_that_was_replaced_changes_nothing() {
        let shelf = Shelf::new("late");
        shelf.put("one");
        let replaced = shelf.stamp();
        shelf.put("second");

        confirm(&shelf.root, "chat", &replaced).unwrap();
        assert!(!go_back(&shelf.root, "chat", &replaced).unwrap());
        assert_eq!(shelf.version(), "second");

        confirm(&shelf.root, "chat", &shelf.stamp()).unwrap();
        assert!(!go_back(&shelf.root, "chat", &shelf.stamp()).unwrap());
    }

    #[test]
    fn a_plugin_is_never_missing_or_incomplete_while_it_changes() {
        let shelf = Shelf::new("gap");
        shelf.put("one");
        let is_done = AtomicU32::new(0);
        let script = shelf.root.join("chat/main.js");
        std::thread::scope(|scope| {
            let looking = scope.spawn(|| {
                let mut missed = 0;
                while is_done.load(Ordering::Relaxed) == 0 {
                    missed += u32::from(!script.exists());
                }
                missed
            });
            for _ in 0..200 {
                shelf.put("second");
                shelf.put("the third");
                go_back(&shelf.root, "chat", &shelf.stamp()).unwrap();
            }
            is_done.store(1, Ordering::Relaxed);
            assert_eq!(looking.join().unwrap(), 0);
        });
        assert_eq!(shelf.version(), "one");
    }

    #[test]
    fn a_plugin_made_by_hand_is_not_replaced_by_an_old_download() {
        let shelf = Shelf::new("hand");
        shelf.put("one");
        shelf.put("second");
        let place = shelf.root.join("chat");
        fs::remove_dir_all(&place).unwrap();
        fs::create_dir(&place).unwrap();
        fs::write(place.join("main.js"), "my own").unwrap();

        assert!(!go_back(&shelf.root, "chat", &shelf.stamp()).unwrap());
        assert_eq!(shelf.version(), "my own");

        fs::remove_dir_all(&place).unwrap();
        shelf.put("the fourth");
        assert!(!go_back(&shelf.root, "chat", &shelf.stamp()).unwrap());
    }
}
