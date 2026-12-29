use std::fs;
use std::path::{Path, PathBuf};

const STYLED: [&str; 7] = [
    "color",
    "background",
    "border",
    "outline",
    "font",
    "shadow",
    "fill",
];
const PLAIN: [&str; 4] = ["none", "inherit", "transparent", "currentcolor"];
const UNITS: [&str; 4] = ["px", "rem", "em", "pt"];
const COLOR_FUNCTIONS: [&str; 4] = ["rgb", "hsl", "oklch", "color-mix("];

fn page_files(folder: &Path) -> Vec<PathBuf> {
    let entries = fs::read_dir(folder).unwrap().map(|entry| entry.unwrap());
    entries
        .flat_map(|entry| match entry.path() {
            path if path.ends_with("vendor") || path.ends_with("styles/themes") => vec![],
            path if path.is_dir() => page_files(&path),
            path => vec![path],
        })
        .filter(|path| {
            let extension = path.extension().and_then(|extension| extension.to_str());
            matches!(extension, Some("css" | "js" | "html")) && !path.ends_with("tokens.css")
        })
        .collect()
}

fn has_size(line: &str) -> bool {
    UNITS.iter().any(|unit| {
        line.match_indices(unit).any(|(at, _)| {
            let ends = !line[at + unit.len()..].starts_with(|next: char| next.is_alphanumeric());
            ends && line[..at].ends_with(|previous: char| previous.is_ascii_digit())
        })
    })
}

fn has_hex_color(line: &str) -> bool {
    line.split('#').skip(1).any(|rest| {
        let word = rest.split(|next: char| !next.is_alphanumeric() && next != '-');
        let word = word.into_iter().next().unwrap_or_default();
        matches!(word.len(), 3 | 4 | 6 | 8) && word.chars().all(|digit| digit.is_ascii_hexdigit())
    })
}

fn sets_its_own_look(line: &str) -> bool {
    line.split(['{', ';']).any(|declaration| {
        let Some((property, value)) = declaration.split_once(':') else {
            return false;
        };
        let value = value.trim_end_matches([' ', '}']).trim().to_lowercase();
        STYLED.iter().any(|styled| property.contains(styled))
            && !property.contains("radius")
            && !property.contains("offset")
            && !value.contains("var(")
            && !PLAIN.contains(&value.as_str())
    })
}

fn breaks_the_rule(line: &str, is_css: bool) -> bool {
    has_size(line)
        || has_hex_color(line)
        || COLOR_FUNCTIONS.iter().any(|name| line.contains(name))
        || (is_css && sets_its_own_look(line))
}

#[test]
fn only_tokens_and_themes_set_colours_fonts_and_sizes() {
    let ui = Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui");
    let files = page_files(&ui);
    assert!(files.len() > 10);

    for file in files {
        let is_css = file.extension().is_some_and(|extension| extension == "css");
        for line in fs::read_to_string(&file).unwrap().lines() {
            assert!(!breaks_the_rule(line, is_css), "{}: {line}", file.display());
        }
    }
}

#[test]
fn the_check_notices_a_stray_value() {
    for line in [
        "color: #fff;",
        "a { color: red; }",
        "gap: 4px;",
        "font: serif;",
    ] {
        assert!(breaks_the_rule(line, true), "{line}");
    }
    for line in [
        "border: none;",
        "a { color: var(--text); }",
        "#stage { flex: 1; }",
    ] {
        assert!(!breaks_the_rule(line, true), "{line}");
    }
}
