use std::cell::{OnceCell, RefCell};
use std::mem::transmute;

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, Bool, Imp, Sel};
use objc2::{ffi, sel, MainThreadMarker, Message};
use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSView};
use tauri_runtime_wry::wry::WryWebView;

use super::native::is_pane;

type Perform = unsafe extern "C-unwind" fn(&NSView, Sel, &NSEvent) -> Bool;

const ARROWS: std::ops::RangeInclusive<u16> = 123..=126;

struct Usual {
    // The app's own page keeps what wry does, and a web pane gets what WebKit does.
    wry: Perform,
    webkit: Perform,
}

thread_local! {
    static OFFERED: RefCell<Option<Retained<NSEvent>>> = const { RefCell::new(None) };
    static USUAL: OnceCell<Usual> = const { OnceCell::new() };
}

// wry keeps every Cmd key from a child view, so pages would never hear of theirs.
pub fn pass_to(view: &WryWebView) {
    USUAL.with(|usual| {
        usual.get_or_init(|| replace(view.class()));
    });
}

fn replace(class: &AnyClass) -> Usual {
    let key = sel!(performKeyEquivalent:);
    let webkit = class.superclass().expect("wry's view is a WebKit view");
    let find = |class: &AnyClass| {
        class
            .instance_method(key)
            .expect("every view has it")
            .implementation()
    };
    // SAFETY: all of them are the same method, with the arguments of `Perform`.
    unsafe {
        let usual = Usual {
            wry: transmute::<Imp, Perform>(find(class)),
            webkit: transmute::<Imp, Perform>(find(webkit)),
        };
        let ours = transmute::<Perform, Imp>(perform);
        ffi::class_replaceMethod(
            std::ptr::from_ref(class).cast_mut(),
            key,
            ours,
            c"B@:@".as_ptr(),
        );
        usual
    }
}

unsafe extern "C-unwind" fn perform(view: &NSView, key: Sel, event: &NSEvent) -> Bool {
    let usual = USUAL.with(|usual| usual.get().map(|usual| (usual.wry, usual.webkit)));
    let Some((wry, webkit)) = usual else {
        return Bool::NO;
    };
    if !is_pane(view) {
        return wry(view, key, event);
    }
    if !has_focus(view) {
        return Bool::NO;
    }
    // WebKit sends a key the page left unused through here once more, and then it is the app's.
    if selects_text(event) && !was_offered(event) {
        view.keyDown(event);
        return Bool::YES;
    }
    if menu_takes(event) {
        return Bool::YES;
    }
    webkit(view, key, event)
}

fn has_focus(view: &NSView) -> bool {
    let focused = view.window().and_then(|window| window.firstResponder());
    let focused = focused.and_then(|responder| responder.downcast::<NSView>().ok());
    focused.is_some_and(|focused| focused.isDescendantOf(view))
}

fn was_offered(event: &NSEvent) -> bool {
    let last = OFFERED.replace(Some(event.retain()));
    last.is_some_and(|last| std::ptr::eq(&*last, event))
}

fn selects_text(event: &NSEvent) -> bool {
    let held = event.modifierFlags();
    held.contains(NSEventModifierFlags::Command | NSEventModifierFlags::Shift)
        && !held.intersects(NSEventModifierFlags::Option | NSEventModifierFlags::Control)
        && ARROWS.contains(&event.keyCode())
}

fn menu_takes(event: &NSEvent) -> bool {
    let menu =
        MainThreadMarker::new().and_then(|main| NSApplication::sharedApplication(main).mainMenu());
    menu.is_some_and(|menu| menu.performKeyEquivalent(event))
}
