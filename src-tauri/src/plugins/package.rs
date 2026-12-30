use std::fs::{self, File};
use std::io::Write;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::folders::is_plain;
use super::{failed, refused};
use crate::herdr::Error;

const SOURCE: &str = ".source.json";

// Only what installing needs: the page checks the rest when it loads the plugin.
#[derive(Deserialize)]
pub struct Manifest {
    pub name: String,
    pub version: String,
    script: String,
    css: Option<String>,
    helper: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub struct Source {
    pub repo: String,
    pub tag: String,
}

impl Manifest {
    pub fn read(folder: &Path) -> Result<Self, Error> {
        let text = fs::read_to_string(folder.join("plugin.json"))
            .map_err(|_| refused("the release has no plugin.json"))?;
        serde_json::from_str(&text).map_err(|error| refused(format!("plugin.json: {error}")))
    }

    pub fn check(&self, folder: &Path) -> Result<(), Error> {
        let is_letter = |letter: char| letter.is_ascii_lowercase();
        let is_allowed =
            |letter: char| is_letter(letter) || letter.is_ascii_digit() || letter == '-';
        if !self.name.starts_with(is_letter) || !self.name.chars().all(is_allowed) {
            return Err(refused(
                "the plugin's name must be lowercase letters, digits and dashes",
            ));
        }
        // Shown in a terminal, where other characters could hide what is really being installed.
        let is_visible = |letter: char| letter.is_ascii_graphic() || letter == ' ';
        if !self.version.chars().all(is_visible) {
            return Err(refused("the plugin's version is not plain text"));
        }
        let files = [Some(&self.script), self.css.as_ref(), self.helper.as_ref()];
        for file in files.into_iter().flatten() {
            if !file.split('/').all(is_plain) || !folder.join(file).is_file() {
                return Err(refused(format!(
                    "the release lacks the plugin's file {file:?}"
                )));
            }
        }
        match &self.helper {
            Some(helper) if !is_executable(&folder.join(helper)) => Err(refused(format!(
                "the plugin's helper {helper:?} is not executable"
            ))),
            _ => Ok(()),
        }
    }
}

fn is_executable(path: &Path) -> bool {
    fs::metadata(path).is_ok_and(|about| about.permissions().mode() & 0o111 != 0)
}

impl Source {
    // None for a plugin that was put there by hand.
    pub fn read(folder: &Path) -> Option<Self> {
        if folder.is_symlink() {
            return None;
        }
        serde_json::from_str(&fs::read_to_string(folder.join(SOURCE)).ok()?).ok()
    }

    pub fn write(&self, folder: &Path) -> Result<(), Error> {
        let text = serde_json::to_string(self).expect("two texts are valid JSON");
        let path = folder.join(SOURCE);
        // The archive may hold a link of this name, which would lead the text to another file.
        if fs::symlink_metadata(&path).is_ok() {
            fs::remove_file(&path).map_err(failed)?;
        }
        let file = File::create_new(path);
        file.and_then(|mut file| file.write_all(text.as_bytes()))
            .map_err(failed)
    }
}
