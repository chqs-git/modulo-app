use std::collections::HashMap;
use std::sync::Mutex;

use super::attachment::Attachment;
use super::error::Error;

#[derive(Default)]
pub struct Views {
    views: Mutex<OpenViews>,
}

#[derive(Default)]
struct OpenViews {
    last_id: u32,
    open: HashMap<u32, Option<Attachment>>,
}

impl Views {
    pub fn reserve(&self) -> u32 {
        let mut views = self.views.lock().unwrap();
        views.last_id += 1;
        let id = views.last_id;
        views.open.insert(id, None);
        id
    }

    pub fn fill(&self, view: u32, attachment: Attachment) {
        if let Some(place) = self.views.lock().unwrap().open.get_mut(&view) {
            *place = Some(attachment);
        }
    }

    pub fn with(
        &self,
        view: u32,
        act: impl FnOnce(&Attachment) -> Result<(), Error>,
    ) -> Result<(), Error> {
        let views = self.views.lock().unwrap();
        let attachment = views.open.get(&view).and_then(Option::as_ref);
        act(attachment.ok_or_else(|| Error::new("not_found", "this view is not attached"))?)
    }

    pub fn remove(&self, view: u32) {
        self.views.lock().unwrap().open.remove(&view);
    }

    pub fn clear(&self) {
        self.views.lock().unwrap().open.clear();
    }
}
