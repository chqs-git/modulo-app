#[cfg(test)]
mod tests;

use std::env;
use std::fs;
use std::io::{self, IsTerminal, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use super::finish;
use crate::herdr::Error;
use crate::plugins::failed;
use crate::plugins::folders::{installed_in, is_plain, names_in};
use crate::plugins::package::{Manifest, Source};
use crate::plugins::release::{check_repo, Release, GITHUB};
use crate::plugins::versions::{self, Staging};

const HELP: &str = include_str!("help.txt");
const TRUST: &str =
    "Plugins are trusted code. Nothing holds them back: they can do anything modulo can, such as
run programs and read or change your files. Only add the ones you trust.";

struct Context {
    installed: PathBuf,
    host: String,
    confirm: fn(&str) -> Result<bool, Error>,
}

struct Download {
    // Deletes the files once this is dropped.
    _staging: Staging,
    folder: PathBuf,
    manifest: Manifest,
}

pub fn run(arguments: &[String]) -> ExitCode {
    let Some(home) = env::home_dir() else {
        return finish(Err(refused("there is no home folder")));
    };
    let context = Context {
        installed: installed_in(&home),
        host: GITHUB.into(),
        confirm: ask,
    };
    finish(answer(&context, arguments))
}

fn answer(context: &Context, arguments: &[String]) -> Result<String, Error> {
    let arguments: Vec<&str> = arguments.iter().map(String::as_str).collect();
    if arguments
        .iter()
        .any(|&argument| argument == "--help" || argument == "-h")
    {
        return Ok(HELP.trim_end().into());
    }
    match arguments[..] {
        [] | ["help"] => Ok(HELP.trim_end().into()),
        ["install", "--yes", repo] | ["install", repo, "--yes"] => {
            install(context, repo, |_| Ok(true))
        }
        ["install", repo] => install(context, repo, context.confirm),
        ["update"] => update_all(context),
        ["update", name] => update(context, name),
        ["list"] => list(context),
        ["remove", name] => remove(context, name),
        _ => {
            let given = arguments.join(" ");
            let problem = format!("cannot do “{given}”. See: modulo plugin --help");
            Err(Error::new("usage", problem))
        }
    }
}

fn install(
    context: &Context,
    repo: &str,
    confirm: fn(&str) -> Result<bool, Error>,
) -> Result<String, Error> {
    check_repo(repo)?;
    for name in names_in(&context.installed).map_err(failed)? {
        let source = Source::read(&context.installed.join(&name));
        if source.is_some_and(|source| source.repo.eq_ignore_ascii_case(repo)) {
            return update(context, &name);
        }
    }
    let release = Release::latest(&context.host, repo)?;
    let download = download(context, &release)?;
    let Manifest { name, version, .. } = &download.manifest;
    let place = context.installed.join(name);
    if fs::symlink_metadata(&place).is_ok() {
        return Err(refused(format!(
            "there is another plugin “{name}”, {}. Remove it first",
            origin(&place)
        )));
    }
    let tag = &release.tag;
    println!(
        "{name} {version}\nfrom {}/{repo}, release {tag}\n\n{TRUST}\n",
        context.host
    );
    if !confirm("Install it?")? {
        return Err(refused("nothing was installed"));
    }
    put(context, &download, repo, &release)?;
    Ok(format!(
        "Installed {name} {tag}. The app loads it within a second."
    ))
}

fn update_all(context: &Context) -> Result<String, Error> {
    let names = names_in(&context.installed).map_err(failed)?;
    let is_installed = |name: &String| Source::read(&context.installed.join(name)).is_some();
    let mut done = vec![];
    let mut problems = vec![];
    for name in names.into_iter().filter(is_installed) {
        match update(context, &name) {
            Ok(text) => done.push(text),
            Err(error) => problems.push(format!("{name}: {}", error.message)),
        }
    }
    if problems.is_empty() {
        return Ok(done.join("\n"));
    }
    if !done.is_empty() {
        println!("{}", done.join("\n"));
    }
    Err(Error::new("refused", problems.join("\n")))
}

fn update(context: &Context, name: &str) -> Result<String, Error> {
    let place = find(context, name)?;
    let Some(Source { repo, tag }) = Source::read(&place) else {
        return Err(refused(format!(
            "“{name}” is {}, so there is no release to update it from",
            origin(&place)
        )));
    };
    let release = Release::latest(&context.host, &repo)?;
    if release.tag == tag {
        return Ok(format!("{name} is up to date ({tag})"));
    }
    let download = download(context, &release)?;
    if download.manifest.name != name {
        return Err(refused(format!(
            "release {} of {repo} is another plugin, “{}”",
            release.tag, download.manifest.name
        )));
    }
    put(context, &download, &repo, &release)?;
    Ok(format!(
        "Updated {name} from {tag} to {}. The old version comes back if the app cannot load this one.",
        release.tag
    ))
}

fn list(context: &Context) -> Result<String, Error> {
    let mut names = names_in(&context.installed).map_err(failed)?;
    names.sort();
    let lines = names.iter().map(|name| {
        let place = context.installed.join(name);
        format!("{name}  {}", origin(&place))
    });
    Ok(lines.collect::<Vec<_>>().join("\n"))
}

fn remove(context: &Context, name: &str) -> Result<String, Error> {
    let place = find(context, name)?;
    if !place.is_symlink() && Source::read(&place).is_none() {
        // It may be the only copy of somebody's work.
        return Err(refused(format!(
            "“{name}” was put there by hand. Delete {} yourself",
            place.display()
        )));
    }
    versions::remove(&context.installed, name).map_err(failed)?;
    Ok(format!("Removed {name}"))
}

fn download(context: &Context, release: &Release) -> Result<Download, Error> {
    let staging = Staging::create(&context.installed).map_err(failed)?;
    let folder = release.unpack(&staging.folder)?;
    let manifest = Manifest::read(&folder)?;
    manifest.check(&folder)?;
    Ok(Download {
        _staging: staging,
        folder,
        manifest,
    })
}

fn put(context: &Context, download: &Download, repo: &str, release: &Release) -> Result<(), Error> {
    let source = Source {
        repo: repo.into(),
        tag: release.tag.clone(),
    };
    source.write(&download.folder)?;
    versions::put(
        &context.installed,
        &download.manifest.name,
        &download.folder,
    )
    .map_err(failed)
}

fn find(context: &Context, name: &str) -> Result<PathBuf, Error> {
    let place = context.installed.join(name);
    if !is_plain(name) || fs::symlink_metadata(&place).is_err() {
        return Err(refused(format!(
            "there is no plugin “{name}” in ~/.modulo/plugins"
        )));
    }
    Ok(place)
}

fn origin(place: &Path) -> String {
    if let Ok(target) = fs::read_link(place) {
        return format!("linked to {}", target.display());
    }
    match Source::read(place) {
        Some(Source { repo, tag }) => format!("{tag} from {repo}"),
        None => "put there by hand".into(),
    }
}

fn ask(question: &str) -> Result<bool, Error> {
    if !io::stdin().is_terminal() {
        return Err(refused(
            "there is no terminal to ask in. Add --yes if you trust this plugin",
        ));
    }
    print!("{question} [y/N] ");
    let mut answer = String::new();
    let asked = io::stdout()
        .flush()
        .and_then(|()| io::stdin().read_line(&mut answer));
    asked.map_err(failed)?;
    Ok(["y", "yes"].contains(&answer.trim().to_lowercase().as_str()))
}

fn refused(problem: impl Into<String>) -> Error {
    Error::new("refused", problem)
}
