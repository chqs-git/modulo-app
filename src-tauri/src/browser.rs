use std::process::Command;

use tauri::Url;

use crate::herdr::commands::blocking;
use crate::herdr::Error;

#[tauri::command]
pub async fn open_in_browser(url: String) -> Result<(), Error> {
    let url = web_address(&url)?;
    blocking(move || {
        let opened = Command::new("open").arg(url.as_str()).status();
        if opened.is_ok_and(|status| status.success()) {
            return Ok(());
        }
        Err(Error::new("unavailable", format!("could not open {url}")))
    })
    .await
}

// Terminal output picks the link, and `open` would also launch files and apps.
pub fn web_address(url: &str) -> Result<Url, Error> {
    Url::parse(url)
        .ok()
        .filter(|url| matches!(url.scheme(), "http" | "https"))
        .ok_or_else(|| Error::new("refused", format!("{url} is not a web address")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_addresses_open() {
        assert!(web_address("https://example.com/a?b=c#d").is_ok());
        for url in [
            "file:///Applications/Calculator.app",
            "-a Calculator",
            "ssh://host",
            "",
        ] {
            assert_eq!(web_address(url).unwrap_err().kind, "refused", "{url}");
        }
    }
}
