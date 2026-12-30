use std::collections::BTreeMap;
use std::fs::{self, DirEntry};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{ErrorKind, Result};
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime};

const TEMPLATE: &str = "template";
// Dependencies and builds, too large to look through every second.
const UNWATCHED: [&str; 3] = ["node_modules", "target", "__pycache__"];

pub struct Folders {
    pub installed: PathBuf,
    pub shipped: Option<PathBuf>,
    pub logs: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plugin {
    name: String,
    folder: PathBuf,
    is_shipped: bool,
    // Another one whenever a file changes.
    stamp: String,
    manifest: Option<String>,
}

impl Folders {
    pub fn of<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Self> {
        let home = app.path().home_dir()?;
        let own = home.join(".modulo");
        Ok(Self {
            installed: installed_in(&home),
            logs: own.join("logs"),
            shipped: app
                .path()
                .resource_dir()
                .ok()
                .map(|folder| folder.join("plugins")),
        })
    }

    // An installed plugin replaces the one of the same name that ships with the app.
    pub fn list(&self) -> Result<Vec<Plugin>> {
        let mut plugins = BTreeMap::new();
        if let Some(shipped) = &self.shipped {
            for name in names_in(shipped)?
                .into_iter()
                .filter(|name| name != TEMPLATE)
            {
                plugins.insert(name.clone(), read(shipped, name, true));
            }
        }
        for name in names_in(&self.installed)? {
            plugins.insert(name.clone(), read(&self.installed, name, false));
        }
        Ok(plugins.into_values().collect())
    }

    pub fn file(&self, plugin: &str, path: &str) -> Option<PathBuf> {
        if !is_plain(plugin) || !path.split('/').all(is_plain) {
            return None;
        }
        [Some(&self.installed), self.shipped.as_ref()]
            .into_iter()
            .flatten()
            .map(|folder| folder.join(plugin))
            .find(|folder| folder.is_dir())
            .map(|folder| folder.join(path))
    }
}

pub fn installed_in(home: &Path) -> PathBuf {
    home.join(".modulo/plugins")
}

// Cannot lead out of the folder it is looked up in.
pub fn is_plain(part: &str) -> bool {
    !part.is_empty() && !part.starts_with('.') && !part.contains(['/', '\\', '%'])
}

pub fn names_in(folder: &Path) -> Result<Vec<String>> {
    let entries = match fs::read_dir(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(vec![]),
        entries => entries?,
    };
    // `is_dir` follows links, so a linked folder counts too.
    let names = entries
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| is_plain(name));
    Ok(names.collect())
}

fn read(parent: &Path, name: String, is_shipped: bool) -> Plugin {
    let folder = parent.join(&name);
    Plugin {
        name,
        is_shipped,
        stamp: stamp_of(&folder),
        manifest: fs::read_to_string(folder.join("plugin.json")).ok(),
        folder: fs::canonicalize(&folder).unwrap_or(folder),
    }
}

pub fn stamp_of(folder: &Path) -> String {
    let mut hasher = DefaultHasher::new();
    hash_files(folder, &mut hasher);
    format!("{:x}", hasher.finish())
}

// Linked folders inside a plugin are not looked through, since they can lead in circles.
fn hash_files(folder: &Path, hasher: &mut DefaultHasher) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    let mut entries: Vec<DirEntry> = entries.flatten().collect();
    entries.sort_by_key(DirEntry::file_name);
    for entry in entries {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') || UNWATCHED.contains(&&*name) {
            continue;
        }
        let path = entry.path();
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            hash_files(&path, hasher);
        } else if let Ok(about) = fs::metadata(&path) {
            path.hash(hasher);
            about.modified().ok().hash(hasher);
            about.len().hash(hasher);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::symlink;

    use super::*;

    fn write(path: PathBuf, text: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn folders(test: &str) -> (PathBuf, Folders) {
        let root = std::env::temp_dir().join(format!("modulo-{test}-{}", std::process::id()));
        let folders = Folders {
            installed: root.join("installed"),
            shipped: Some(root.join("shipped")),
            logs: root.join("logs"),
        };
        (root, folders)
    }

    #[test]
    fn finds_shipped_installed_and_linked_plugins() {
        let (root, folders) = folders("plugins");
        assert!(folders.list().unwrap().is_empty());

        write(root.join("shipped/api.d.ts"), "");
        write(root.join("shipped/template/plugin.json"), "{}");
        write(root.join("shipped/git/plugin.json"), "shipped");
        write(root.join("shipped/notes/plugin.json"), "shipped");
        write(root.join("installed/git/plugin.json"), "installed");
        write(root.join("work/chat/plugin.json"), "linked");
        symlink(root.join("work/chat"), root.join("installed/chat")).unwrap();

        let found = folders.list().unwrap();
        let found: Vec<_> = found
            .iter()
            .map(|plugin| (&*plugin.name, plugin.manifest.as_deref().unwrap()))
            .collect();
        let expected = [
            ("chat", "linked"),
            ("git", "installed"),
            ("notes", "shipped"),
        ];
        assert_eq!(found, expected);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_stamp_follows_the_files_of_a_linked_plugin() {
        let (root, folders) = folders("stamp");
        let work = root.join("work/chat");
        write(work.join("src/main.js"), "one");
        fs::create_dir_all(&folders.installed).unwrap();
        symlink(&work, folders.installed.join("chat")).unwrap();
        let stamp = || folders.list().unwrap().remove(0).stamp;

        let first = stamp();
        write(work.join("node_modules/x.js"), "");
        write(work.join(".git/index"), "");
        write(work.join("helper/__pycache__/git.pyc"), "");
        assert_eq!(stamp(), first);
        write(work.join("src/main.js"), "three");
        let second = stamp();
        assert_ne!(second, first);
        write(work.join("src/more.js"), "");
        assert_ne!(stamp(), second);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_file_is_only_found_inside_its_plugin() {
        let (root, folders) = folders("inside");
        write(root.join("shipped/git/src/main.js"), "");

        let found = folders.file("git", "src/main.js");
        assert_eq!(found, Some(root.join("shipped/git/src/main.js")));
        for (plugin, path) in [
            ("git", "../api.d.ts"),
            ("git", "src/../../api.d.ts"),
            ("git", "%2e%2e/api.d.ts"),
            ("git", "/etc/hosts"),
            ("git", ".env"),
            ("git", ""),
            ("..", "installed"),
            ("nope", "main.js"),
        ] {
            assert_eq!(folders.file(plugin, path), None, "{plugin} {path}");
        }
        fs::remove_dir_all(root).unwrap();
    }
}
