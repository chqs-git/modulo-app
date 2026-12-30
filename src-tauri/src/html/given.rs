use std::collections::HashMap;
use std::sync::Mutex;

// Pages of plugins, kept only as long as the app's own page shows them.
#[derive(Default)]
pub struct GivenPages {
    open: Mutex<Open>,
}

#[derive(Default)]
struct Open {
    last_id: u32,
    pages: HashMap<u32, String>,
}

impl GivenPages {
    pub fn add(&self, html: String) -> u32 {
        let mut open = self.open.lock().unwrap();
        open.last_id += 1;
        let id = open.last_id;
        open.pages.insert(id, html);
        id
    }

    pub fn remove(&self, id: u32) {
        self.open.lock().unwrap().pages.remove(&id);
    }

    pub fn clear(&self) {
        self.open.lock().unwrap().pages.clear();
    }

    // `None` when the path is not of a given page, but of a pane.
    pub fn at(&self, path: &str) -> Option<String> {
        let id = path.strip_prefix("given/")?.parse().ok()?;
        let page = self.open.lock().unwrap().pages.get(&id).cloned();
        Some(page.unwrap_or_default())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_is_found_until_it_is_removed() {
        let given = GivenPages::default();
        let (first, second) = (given.add("one".into()), given.add("two".into()));
        assert_eq!(given.at(&format!("given/{first}")).unwrap(), "one");
        given.remove(first);
        assert_eq!(given.at(&format!("given/{first}")).unwrap(), "");
        assert_eq!(given.at(&format!("given/{second}")).unwrap(), "two");
        given.clear();
        assert_eq!(given.at(&format!("given/{second}")).unwrap(), "");
        assert_eq!(given.at("p1"), None);
    }
}
