use std::cell::OnceCell;

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, Imp, Sel};
use objc2::{
    available, define_class, ffi, msg_send, sel, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use objc2_app_kit::{
    NSEvent, NSImage, NSMenu, NSMenuItem, NSUserInterfaceItemIdentification, NSView,
};
use objc2_foundation::{ns_string, NSObject, NSString};
use tauri::{AppHandle, Manager, Runtime};

use super::events::Watching;
use super::native::is_pane;
use crate::menu::{self, Command};

type WillOpen = unsafe extern "C-unwind" fn(&NSView, Sel, &NSMenu, &NSEvent);

thread_local! {
    static CHOOSER: OnceCell<Retained<Chooser>> = const { OnceCell::new() };
}

struct Commands {
    list: Box<dyn Fn() -> Vec<Command>>,
    run: Box<dyn Fn(&str)>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Commands]
    struct Chooser;

    impl Chooser {
        #[unsafe(method(choose:))]
        fn choose(&self, item: &NSMenuItem) {
            if let Some(id) = item.identifier() {
                (self.ivars().run)(&id.to_string());
            }
        }
    }
);

// WebKit offers its own menu to `willOpenMenu` for changes, and wry leaves that method out.
pub fn add_to(view: &AnyClass) {
    // SAFETY: the function has the arguments and the encoding that AppKit calls it with.
    unsafe {
        let function: WillOpen = will_open;
        ffi::class_addMethod(
            std::ptr::from_ref(view).cast_mut(),
            sel!(willOpenMenu:withEvent:),
            std::mem::transmute::<WillOpen, Imp>(function),
            c"v@:@@".as_ptr(),
        );
    }
}

pub fn prepare<R: Runtime>(app: &AppHandle<R>) {
    let Some(main_thread) = MainThreadMarker::new() else {
        return;
    };
    let (listing, running) = (app.clone(), app.clone());
    let commands = Commands {
        list: Box::new(move || listing.state::<Watching>().menu.lock().unwrap().clone()),
        run: Box::new(move |id| menu::pick(&running, id)),
    };
    let chooser = Chooser::alloc(main_thread).set_ivars(commands);
    // SAFETY: `init` of NSObject takes nothing and returns the object.
    let chooser: Retained<Chooser> = unsafe { msg_send![super(chooser), init] };
    CHOOSER.with(|kept| kept.set(chooser).ok());
}

unsafe extern "C-unwind" fn will_open(view: &NSView, _: Sel, menu: &NSMenu, _: &NSEvent) {
    // The app's own page is of the same class.
    if !is_pane(view) {
        return;
    }
    CHOOSER.with(|chooser| {
        if let Some(chooser) = chooser.get() {
            chooser.add_items(menu);
        }
    });
}

impl Chooser {
    fn add_items(&self, menu: &NSMenu) {
        let mut items = vec![heading(self.mtm())];
        items.extend(
            (self.ivars().list)()
                .iter()
                .map(|command| self.item(command)),
        );
        items.push(NSMenuItem::separatorItem(self.mtm()));
        for (index, item) in (0..).zip(&items) {
            menu.insertItem_atIndex(item, index);
        }
    }

    fn item(&self, command: &Command) -> Retained<NSMenuItem> {
        let item = NSMenuItem::new(self.mtm());
        item.setIdentifier(Some(&NSString::from_str(&command.id)));
        item.setTitle(&NSString::from_str(&command.title));
        item.setImage(icon(&command.id).as_deref());
        // SAFETY: the chooser lives as long as the app and answers to `choose:`.
        unsafe {
            item.setTarget(Some(self));
            item.setAction(Some(sel!(choose:)));
        }
        item
    }
}

fn heading(main_thread: MainThreadMarker) -> Retained<NSMenuItem> {
    let title = ns_string!("Pane");
    if available!(macos = 14.0) {
        return NSMenuItem::sectionHeaderWithTitle(title, main_thread);
    }
    let item = NSMenuItem::new(main_thread);
    item.setTitle(title);
    item.setEnabled(false);
    item
}

fn icon(command: &str) -> Option<Retained<NSImage>> {
    let symbol = match command {
        "pane.split-right" => ns_string!("rectangle.righthalf.inset.filled"),
        "pane.split-down" => ns_string!("rectangle.bottomhalf.inset.filled"),
        "pane.close" => ns_string!("xmark.rectangle"),
        _ => return None,
    };
    NSImage::imageWithSystemSymbolName_accessibilityDescription(symbol, None)
}
