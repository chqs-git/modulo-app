use std::sync::Mutex;

use serde::Deserialize;
use tauri::ipc::Channel;
use tauri::menu::{
    Menu, MenuBuilder, MenuEvent, MenuItemBuilder, SubmenuBuilder, WINDOW_SUBMENU_ID,
};
use tauri::{AppHandle, Manager, Runtime, State};

use crate::herdr::Error;
use crate::web;

#[derive(Default)]
pub struct Picked {
    page: Mutex<Option<Channel<String>>>,
}

#[derive(Deserialize)]
pub struct Group {
    title: String,
    commands: Vec<Command>,
}

#[derive(Clone, Deserialize)]
pub struct Command {
    pub id: String,
    pub title: String,
    shortcut: String,
}

#[tauri::command]
pub async fn menu_set<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, Picked>,
    groups: Vec<Group>,
    picked: Channel<String>,
) -> Result<(), Error> {
    *state.page.lock().unwrap() = Some(picked);
    build(&app, &groups)
        .and_then(|menu| app.set_menu(menu))
        .map_err(|error| Error::new("internal", format!("could not set the menu: {error}")))?;
    Ok(())
}

pub fn on_pick<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let command = event.id().as_ref();
    if !web::popup_takes(command) {
        pick(app, command);
    }
}

pub fn pick<R: Runtime>(app: &AppHandle<R>, command: &str) {
    if let Some(page) = &*app.state::<Picked>().page.lock().unwrap() {
        let _ = page.send(command.into());
    }
}

fn build<R: Runtime>(app: &AppHandle<R>, groups: &[Group]) -> tauri::Result<Menu<R>> {
    let about = SubmenuBuilder::new(app, &app.package_info().name)
        .about(None)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .separator()
        .quit()
        .build()?;
    // Without these, copy and paste would not reach the page.
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let window = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, "Window")
        .minimize()
        .maximize()
        .fullscreen()
        .build()?;

    let mut menu = MenuBuilder::new(app).items(&[&about, &edit]);
    for group in groups {
        let mut submenu = SubmenuBuilder::new(app, &group.title);
        for command in &group.commands {
            let item = MenuItemBuilder::with_id(&command.id, &command.title)
                .accelerator(&command.shortcut)
                .build(app)?;
            submenu = submenu.item(&item);
        }
        menu = menu.item(&submenu.build()?);
    }
    menu.item(&window).build()
}
