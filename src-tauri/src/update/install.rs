use std::env;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::herdr::Error;

const INSTALLER: &str = include_str!("../../../install.sh");

// The swap waits for modulo to quit, since a running one follows the plugins in its bundle.
const RESTART: &str = r#"
while kill -0 "$1" 2>/dev/null; do sleep 0.1; done
sh -c "$2" sh --swap
exec open -n "$3"
"#;

// None for a build from source, since the installer would update another copy than the one that runs.
pub fn installed_app() -> Option<PathBuf> {
    app_of(&env::current_exe().ok()?, &env::home_dir()?)
}

fn app_of(program: &Path, home: &Path) -> Option<PathBuf> {
    let app = home.join("Applications/modulo.app");
    program.starts_with(&app).then_some(app)
}

pub fn stage() -> Result<(), Error> {
    run(INSTALLER)
}

fn run(script: &str) -> Result<(), Error> {
    let ended = Command::new("sh")
        .args(["-c", script, "sh", "--stage"])
        .output()
        .map_err(|error| failed(&error.to_string()))?;
    if ended.status.success() {
        return Ok(());
    }
    // The last line is the installer's own, after what the programs it runs have said.
    let said = String::from_utf8_lossy(&ended.stderr);
    let problem = said.trim().lines().last().unwrap_or("the installer failed");
    Err(failed(problem.trim_start_matches("modulo: ")))
}

pub fn swap_after_quit(app: &Path) -> Result<(), Error> {
    restart_after(std::process::id(), INSTALLER, app)
}

fn restart_after(process: u32, installer: &str, app: &Path) -> Result<(), Error> {
    Command::new("sh")
        .args(["-c", RESTART, "sh", &process.to_string(), installer])
        .arg(app)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        // launchd ends what is left in the group of an app that quits.
        .process_group(0)
        .spawn()
        .map(|_| ())
        .map_err(|error| failed(&error.to_string()))
}

fn failed(problem: &str) -> Error {
    Error::new("unavailable", format!("could not update modulo: {problem}"))
}

#[cfg(test)]
mod tests {
    use std::thread::sleep;
    use std::time::Duration;

    use super::*;

    #[test]
    fn only_the_installed_app_updates_itself() {
        let home = Path::new("/Users/me");
        let app = home.join("Applications/modulo.app");
        let program = app.join("Contents/MacOS/modulo");
        assert_eq!(app_of(&program, home), Some(app));
        for other in [
            "/Users/me/modulo-app/target/debug/modulo",
            "/Applications/modulo.app/Contents/MacOS/modulo",
        ] {
            assert_eq!(app_of(Path::new(other), home), None, "{other}");
        }
    }

    #[test]
    fn the_swap_waits_for_modulo_to_quit() {
        let folder = env::temp_dir().join(format!("modulo-restart-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let swapped = folder.join("swapped");
        let mut modulo = Command::new("sleep").arg("60").spawn().unwrap();
        let installer = format!("echo \"$1\" >'{}'", swapped.display());

        restart_after(modulo.id(), &installer, &folder.join("none.app")).unwrap();
        sleep(Duration::from_millis(500));
        assert!(!swapped.exists());

        modulo.kill().unwrap();
        modulo.wait().unwrap();
        let is_swapped = (0..100).any(|_| {
            sleep(Duration::from_millis(50));
            std::fs::read_to_string(&swapped).is_ok_and(|step| step == "--swap\n")
        });
        std::fs::remove_dir_all(&folder).unwrap();
        assert!(is_swapped);
    }

    #[test]
    fn a_failed_install_tells_what_the_installer_said() {
        assert!(run("echo fine").is_ok());
        let script = "echo 'curl: (6)' >&2; echo 'modulo: could not download it' >&2; exit 1";
        assert_eq!(
            run(script).unwrap_err().message,
            "could not update modulo: could not download it"
        );
    }
}
