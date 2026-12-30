use std::borrow::Cow;
use std::fs;
use std::sync::OnceLock;

use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{App, Assets, Context, Runtime};

use super::folders::Folders;
use super::log;

const PREFIX: &str = "/plugin-files/";

// Serves the plugins next to the page itself: WebKit hides where an error came from when a script has another origin.
struct WithPlugins<R: Runtime> {
    page: Option<Box<dyn Assets<R>>>,
    folders: OnceLock<Folders>,
}

pub fn add_plugins<R: Runtime>(context: &mut Context<R>) {
    let with = |page| WithPlugins {
        page,
        folders: OnceLock::new(),
    };
    let page = context.set_assets(Box::new(with(None)));
    context.set_assets(Box::new(with(Some(page))));
}

impl<R: Runtime> Assets<R> for WithPlugins<R> {
    fn setup(&self, app: &App<R>) {
        if let Ok(folders) = Folders::of(app.handle()) {
            let _ = self.folders.set(folders);
        }
        if let Some(page) = &self.page {
            page.setup(app);
        }
    }

    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        match key.as_ref().strip_prefix(PREFIX) {
            Some(path) => find(self.folders.get()?, path).map(Cow::Owned),
            None => self.page.as_ref()?.get(key),
        }
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        match &self.page {
            Some(page) => page.iter(),
            None => Box::new(std::iter::empty()),
        }
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        match &self.page {
            Some(page) => page.csp_hashes(html_path),
            None => Box::new(std::iter::empty()),
        }
    }
}

// `<plugin>/<load>/<file>`: every load has its own addresses, since the page never imports one twice.
fn find(folders: &Folders, path: &str) -> Option<Vec<u8>> {
    let mut parts = path.splitn(3, '/');
    let (plugin, _load, file) = (parts.next()?, parts.next()?, parts.next()?);
    let path = folders.file(plugin, file)?;
    // Without an answer Tauri sends `index.html`, which fails as a script in a way nobody understands.
    Some(fs::read(path).unwrap_or_else(|error| {
        let _ = log::append(
            &folders.logs,
            plugin,
            &format!("could not read {file}: {error}"),
        );
        vec![]
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_file_is_named_in_the_log() {
        let root = std::env::temp_dir().join(format!("modulo-assets-{}", std::process::id()));
        let folders = Folders {
            installed: root.join("plugins"),
            shipped: None,
            logs: root.join("logs"),
        };
        fs::create_dir_all(root.join("plugins/chat")).unwrap();
        fs::write(root.join("plugins/chat/main.js"), "text").unwrap();

        assert_eq!(find(&folders, "chat/1/main.js").unwrap(), b"text");
        assert!(!folders.logs.exists());
        assert_eq!(find(&folders, "chat/1/src/more.js").unwrap(), b"");
        let logged = fs::read_to_string(folders.logs.join("chat.log")).unwrap();
        assert!(logged.starts_with("could not read src/more.js: "));
        assert_eq!(find(&folders, "chat/1/../../logs/chat.log"), None);
        fs::remove_dir_all(root).unwrap();
    }
}
