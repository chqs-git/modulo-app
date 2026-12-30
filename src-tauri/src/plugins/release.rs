use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use super::{failed, refused};
use crate::herdr::Error;

pub const GITHUB: &str = "https://github.com";
const ARCHIVE: &str = "plugin.tar.gz";
const CHECKSUM: &str = "plugin.tar.gz.sha256";

pub struct Release {
    pub tag: String,
    files: String,
}

pub fn check_repo(repo: &str) -> Result<(), Error> {
    let is_name = |part: &str| {
        let mut letters = part.chars();
        !part.starts_with(['.', '-'])
            && !part.is_empty()
            && letters.all(|letter| letter.is_ascii_alphanumeric() || "._-".contains(letter))
    };
    match repo.split_once('/') {
        Some((owner, name)) if is_name(owner) && is_name(name) => Ok(()),
        _ => Err(refused(format!(
            "“{repo}” is not a GitHub repo, written like owner/repo"
        ))),
    }
}

impl Release {
    // GitHub sends `latest` on to the tag, without the limits of its API.
    pub fn latest(host: &str, repo: &str) -> Result<Self, Error> {
        let latest = format!("{host}/{repo}/releases/latest");
        let options = ["--head", "--output", "/dev/null"];
        let found = curl(&latest, options.iter().chain(&["-w", "%{url_effective}"]))
            .map_err(|error| refused(format!("could not find {repo} on GitHub: {error}")))?;
        let Some((page, tag)) = found.split_once("/releases/tag/") else {
            return Err(refused(format!("{repo} has no release yet")));
        };
        Ok(Self {
            tag: tag.into(),
            files: format!("{page}/releases/download/{tag}"),
        })
    }

    // Gives the folder with the plugin's files.
    pub fn unpack(&self, staging: &Path) -> Result<PathBuf, Error> {
        let archive = self.download(ARCHIVE, staging)?;
        let expected = fs::read_to_string(self.download(CHECKSUM, staging)?).map_err(failed)?;
        let actual = run(Command::new("shasum").args(["-a", "256"]).arg(&archive))
            .map_err(|error| refused(format!("could not check the download: {error}")))?;
        let sum = |text: &str| text.split_whitespace().next().map(str::to_lowercase);
        if sum(&expected).is_none() || sum(&expected) != sum(&actual) {
            return Err(refused(format!(
                "the download does not match the checksum of release {}",
                self.tag
            )));
        }
        let folder = staging.join("files");
        fs::create_dir(&folder).map_err(failed)?;
        // `-m`: with the times of the archive, a new version could look unchanged to the app.
        run(Command::new("tar")
            .arg("-xzmf")
            .arg(&archive)
            .arg("-C")
            .arg(&folder))
        .map_err(|error| refused(format!("could not unpack the download: {error}")))?;
        // Files in a read-only folder could not be deleted at the next update.
        run(Command::new("chmod").args(["-R", "u+rwX"]).arg(&folder))
            .map_err(|error| refused(format!("could not unpack the download: {error}")))?;
        Ok(folder)
    }

    fn download(&self, file: &str, staging: &Path) -> Result<PathBuf, Error> {
        let path = staging.join(file);
        curl(
            &format!("{}/{file}", self.files),
            [OsStr::new("--output"), path.as_os_str()],
        )
        .map_err(|error| {
            refused(format!(
                "could not download {file} of release {}: {error}",
                self.tag
            ))
        })?;
        Ok(path)
    }
}

fn curl(
    address: &str,
    options: impl IntoIterator<Item = impl AsRef<OsStr>>,
) -> Result<String, String> {
    let scheme = address.split(':').next().unwrap_or_default();
    run(Command::new("curl")
        .args(["-fsSL", "--connect-timeout", "20"])
        // Also holds for where it is sent on to.
        .args(["--proto", &format!("={scheme}")])
        .args(options)
        .arg(address))
}

fn run(command: &mut Command) -> Result<String, String> {
    let ended = command.output().map_err(|error| error.to_string())?;
    if ended.status.success() {
        return Ok(String::from_utf8_lossy(&ended.stdout).into());
    }
    Err(String::from_utf8_lossy(&ended.stderr).trim().into())
}
