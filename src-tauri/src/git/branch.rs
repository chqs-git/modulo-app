use std::fs;
use std::path::{Path, PathBuf};

const SHORT_COMMIT: usize = 7;
// What git leaves in HEAD when the reftable format keeps the real branch elsewhere.
const REFTABLE_HEAD: &str = "ref: refs/heads/.invalid";

// Read from disk, since it is asked every few seconds and starting git each time would add up.
pub fn branch_of(folder: &Path) -> Option<String> {
    if !folder.is_absolute() {
        return None;
    }
    let git = folder.ancestors().find_map(git_folder)?;
    let head = fs::read_to_string(git.join("HEAD")).ok()?;
    let head = head.trim();
    if head == REFTABLE_HEAD {
        return None;
    }
    match head.strip_prefix("ref: ") {
        Some(name) => Some(name.strip_prefix("refs/heads/").unwrap_or(name).into()),
        None => head.get(..SHORT_COMMIT).map(String::from),
    }
}

fn git_folder(folder: &Path) -> Option<PathBuf> {
    let git = folder.join(".git");
    if git.is_dir() {
        return Some(git);
    }
    // In a worktree or a submodule, `.git` is a file that names the real folder.
    let link = fs::read_to_string(git).ok()?;
    Some(folder.join(link.strip_prefix("gitdir:")?.trim()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn follows_the_branch_of_a_folder() {
        let root = env::temp_dir().join(format!("modulo-branch-{}", std::process::id()));
        let write = |path: &str, text: &str| {
            let path = root.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        };
        let branch = |folder: &str| branch_of(&root.join(folder));

        write("repo/.git/HEAD", "ref: refs/heads/main\n");
        write("repo/src/deep/file", "");
        assert_eq!(branch("repo/src/deep").as_deref(), Some("main"));
        write("repo/.git/HEAD", "ref: refs/heads/feature/one\n");
        assert_eq!(branch("repo").as_deref(), Some("feature/one"));
        write("repo/.git/HEAD", "0123456789abcdef\n");
        assert_eq!(branch("repo").as_deref(), Some("0123456"));

        write("repo/.git/HEAD", "ref: refs/heads/.invalid\n");
        assert_eq!(branch("repo"), None);

        write("repo/.git/worktrees/tree/HEAD", "ref: refs/heads/side\n");
        write("tree/.git", "gitdir: ../repo/.git/worktrees/tree\n");
        assert_eq!(branch("tree").as_deref(), Some("side"));

        write("plain/file", "");
        assert_eq!(branch("plain"), None);
        assert_eq!(branch_of(Path::new("")), None);
        fs::remove_dir_all(&root).unwrap();
    }
}
