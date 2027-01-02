use semver::Version;

// None for a tag that is not newer, as in a build that is ahead of the releases.
pub fn newer(tag: &str, current: &Version) -> Option<String> {
    let version = Version::parse(tag.strip_prefix('v').unwrap_or(tag)).ok()?;
    (version > *current).then(|| version.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_later_version_is_an_update() {
        let current = Version::new(0, 9, 0);
        assert_eq!(newer("v0.10.0", &current).as_deref(), Some("0.10.0"));
        for tag in ["v0.9.0", "v0.8.9", "v0.9.0-beta.1", "nightly", ""] {
            assert_eq!(newer(tag, &current), None, "{tag}");
        }
    }
}
