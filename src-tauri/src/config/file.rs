use std::fs;
use std::io::{ErrorKind, Result, Write};
use std::path::{Path, PathBuf};

const MAX_LINKS: usize = 32;

pub fn read(path: &Path) -> Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

// Renamed into place, so a crash or a reader never meets half a file.
pub fn write(path: &Path, text: &str) -> Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let target = follow_links(path);
    let unfinished = target.with_extension("json.new");
    let mut file = fs::File::create(&unfinished)?;
    if let Ok(existing) = fs::metadata(&target) {
        file.set_permissions(existing.permissions())?;
    }
    file.write_all(text.as_bytes())?;
    fs::rename(unfinished, target)
}

// Dotfiles are often links, and a rename would replace the link itself. Unlike `canonicalize`,
// this also follows one to a file that is not there yet.
fn follow_links(path: &Path) -> PathBuf {
    let mut target = path.to_path_buf();
    for _ in 0..MAX_LINKS {
        let Ok(link) = fs::read_link(&target) else {
            break;
        };
        target = target.parent().unwrap_or(Path::new("")).join(link);
    }
    target
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::{symlink, PermissionsExt};

    use super::*;

    #[test]
    fn a_missing_file_is_created_and_a_link_is_kept() {
        let root = std::env::temp_dir().join(format!("modulo-config-{}", std::process::id()));
        let path = root.join("home/config.json");
        assert_eq!(read(&path).unwrap(), None);

        write(&path, "first").unwrap();
        assert_eq!(read(&path).unwrap().as_deref(), Some("first"));

        let link = root.join("link.json");
        symlink(&path, &link).unwrap();
        write(&link, "second").unwrap();
        assert!(link.is_symlink());
        assert_eq!(read(&path).unwrap().as_deref(), Some("second"));

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_link_to_a_missing_file_creates_that_file() {
        let root = std::env::temp_dir().join(format!("modulo-dangling-{}", std::process::id()));
        fs::create_dir_all(root.join("dotfiles")).unwrap();
        let link = root.join("config.json");
        symlink("dotfiles/modulo.json", &link).unwrap();

        write(&link, "text").unwrap();

        assert!(link.is_symlink());
        let target = root.join("dotfiles/modulo.json");
        assert_eq!(read(&target).unwrap().as_deref(), Some("text"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_private_file_stays_private() {
        let root = std::env::temp_dir().join(format!("modulo-private-{}", std::process::id()));
        let path = root.join("config.json");
        write(&path, "first").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();

        write(&path, "second").unwrap();

        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
        fs::remove_dir_all(root).unwrap();
    }
}
