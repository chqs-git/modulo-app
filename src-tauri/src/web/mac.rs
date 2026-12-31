use std::cell::{OnceCell, RefCell};
use std::collections::HashMap;
use std::ptr::NonNull;
use std::rc::Rc;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSEvent, NSEventMask, NSEventModifierFlags, NSEventType, NSView, NSWindow};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, Runtime, Window};
use tauri_runtime_wry::wry::raw_window_handle::{
    AppKitWindowHandle, HandleError, HasWindowHandle, RawWindowHandle, WindowHandle,
};
use tauri_runtime_wry::wry::{
    self, NewWindowResponse, PageLoadEvent, PermissionResponse, Rect, WebView, WebViewBuilder,
    WebViewExtMacOS,
};

use super::commands::{Going, Place, WebPane};
use super::events::{tell, Change};
use super::{context_menu, failures, keys, picture, popup, progress};
use crate::browser::web_address;
use crate::herdr::Error;

// WebKit leaves the version out of its own user agent, and some sites then serve a broken page.
const SAFARI: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";
const WHITE: wry::RGBA = (255, 255, 255, 255);

type Tell = Box<dyn Fn(&str, Change)>;

thread_local! {
    // Never borrowed to change it while a view is at work, since views call back in here.
    static OPEN: RefCell<HashMap<String, WebView>> = RefCell::default();
    static TELL: OnceCell<Tell> = const { OnceCell::new() };
}

struct Content {
    view: Retained<NSView>,
}

impl HasWindowHandle for Content {
    fn window_handle(&self) -> Result<WindowHandle<'_>, HandleError> {
        let handle = AppKitWindowHandle::new(NonNull::from(&*self.view).cast());
        // SAFETY: the view lives as long as this handle to it.
        Ok(unsafe { WindowHandle::borrow_raw(RawWindowHandle::AppKit(handle)) })
    }
}

impl From<Place> for Rect {
    fn from(place: Place) -> Self {
        Rect {
            position: LogicalPosition::new(place.left, place.top).into(),
            size: LogicalSize::new(place.width, place.height).into(),
        }
    }
}

pub fn show<R: Runtime>(window: &Window<R>, panes: &[WebPane]) -> Result<(), Error> {
    let closed: Vec<WebView> = OPEN.with_borrow_mut(|open| {
        let is_closed = |id: &String, _: &mut WebView| !panes.iter().any(|pane| pane.id == *id);
        open.extract_if(is_closed).map(|(_, view)| view).collect()
    });
    for view in closed {
        progress::unwatch(&view.webview());
    }
    for WebPane { id, url, place } in panes {
        let is_open = OPEN.with_borrow(|open| {
            let Some(view) = open.get(id) else {
                return Ok(false);
            };
            if let Some(place) = *place {
                view.set_bounds(place.into())?;
            }
            view.set_visible(place.is_some())?;
            Ok::<_, wry::Error>(true)
        });
        if let (false, Some(place)) = (is_open.map_err(failed)?, *place) {
            let view = open(window, id, url, place)?;
            context_menu::add_to(view.webview().class());
            keys::pass_to(&view.webview());
            failures::watch(&view.webview());
            let opened = view.webview();
            OPEN.with_borrow_mut(|open| open.insert(id.clone(), view));
            progress::watch(&opened);
        }
    }
    Ok(())
}

pub fn go(pane: &str, going: &Going) -> Result<(), Error> {
    OPEN.with_borrow(|open| {
        let view = open.get(pane);
        let view = view.ok_or_else(|| Error::new("not_found", "this web page is not open"))?;
        match going {
            Going::Address { url } => view.load_url(web_address(url)?.as_str()),
            Going::Back => view.evaluate_script("history.back()"),
            Going::Forward => view.evaluate_script("history.forward()"),
            Going::Reload => view.reload(),
            Going::Focus => view.focus(),
        }
        .map_err(failed)
    })
}

pub fn take_picture(pane: &str, taken: impl Fn(Vec<u8>) + 'static) {
    let view = OPEN.with_borrow(|open| open.get(pane).map(|view| view.webview()));
    if let Some(view) = view {
        picture::take(&view, taken);
    }
}

// Not one of Tauri's webviews: those can all call the app, and web pages must not.
fn open<R: Runtime>(
    window: &Window<R>,
    pane: &str,
    url: &str,
    place: Place,
) -> Result<WebView, Error> {
    let content = native_window(window)?.contentView();
    let content = content.ok_or_else(|| Error::new("internal", "the window has no content"))?;
    let loading = teller(window.app_handle(), pane);
    let downloaded = teller(window.app_handle(), pane);
    let names = Rc::new(RefCell::new(HashMap::new()));
    let started = names.clone();
    let titled = teller(window.app_handle(), pane);
    let (moved, opener) = (pane.to_string(), pane.to_string());
    WebViewBuilder::new()
        .with_url(web_address(url)?)
        .with_bounds(place.into())
        .with_user_agent(SAFARI)
        .with_background_color(WHITE)
        .with_focused(false)
        .with_devtools(cfg!(debug_assertions))
        .with_on_page_load_handler(move |event, url| {
            if matches!(event, PageLoadEvent::Started) {
                loading(Change::Address(url));
            }
        })
        .with_document_title_changed_handler(move |title| {
            titled(Change::Title(title));
            // Pages that change their address without a load usually change their title too.
            if let Some(url) = address_of(&moved) {
                titled(Change::Moved(url));
            }
        })
        // wry would let every page use the camera and the microphone.
        .with_permission_handler(|_| PermissionResponse::Default)
        .with_download_started_handler(move |url, path| {
            let name = path.file_name().unwrap_or_default().to_string_lossy();
            names.borrow_mut().insert(url, name.into());
            true
        })
        .with_download_completed_handler(move |url, _, saved| {
            let name = started.borrow_mut().remove(&url).unwrap_or(url);
            downloaded(Change::Downloaded { name, saved });
        })
        .with_new_window_req_handler(move |url, features| {
            // A link to a new tab stays in the pane. A sized or still empty window has to report to its opener.
            if features.size.is_some() || web_address(&url).is_err() {
                return match popup::open(&features, SAFARI) {
                    Some(webview) => NewWindowResponse::Create { webview },
                    None => NewWindowResponse::Deny,
                };
            }
            let _ = go(&opener, &Going::Address { url });
            NewWindowResponse::Deny
        })
        .build_as_child(&Content { view: content })
        .map_err(failed)
}

fn teller<R: Runtime>(app: &AppHandle<R>, pane: &str) -> impl Fn(Change) + 'static {
    let (app, pane) = (app.clone(), pane.to_string());
    move |change| tell(&app, &pane, change)
}

fn address_of(pane: &str) -> Option<String> {
    OPEN.with_borrow(|open| open.get(pane)?.url().ok())
}

pub fn popup_takes(command: &str) -> bool {
    popup::takes(command)
}

pub fn is_pane(view: &NSView) -> bool {
    pane_holding(view).is_some()
}

pub fn load_failed(view: &NSView, url: String, message: String) {
    tell_of(view, Change::Failed { url, message });
}

pub fn load_moved_on(view: &NSView, progress: Option<f64>) {
    tell_of(view, Change::Loading { progress });
}

fn tell_of(view: &NSView, change: Change) {
    if let Some(pane) = pane_holding(view) {
        TELL.with(|tell| {
            if let Some(tell) = tell.get() {
                tell(&pane, change);
            }
        });
    }
}

// Clicks and keys in a native view never reach the app's page.
pub fn watch_presses<R: Runtime>(app: &AppHandle<R>) {
    context_menu::prepare(app);
    let page = app.clone();
    TELL.with(|kept| {
        kept.set(Box::new(move |pane, change| tell(&page, pane, change)))
            .ok()
    });
    let app = app.clone();
    let pressed = RcBlock::new(move |event: NonNull<NSEvent>| {
        // SAFETY: AppKit passes a live event.
        let pressed = unsafe { event.as_ref() };
        if pressed.r#type() == NSEventType::KeyDown {
            if let Some(pane) = pane_typed_in(pressed) {
                tell(&app, &pane, Change::Typed);
            }
        } else if let Some(pane) = pane_under(pressed) {
            tell(&app, &pane, Change::Clicked);
        } else if let Some(change) = app_press(pressed) {
            tell(&app, "", change);
        }
        event.as_ptr()
    });
    let presses = NSEventMask::LeftMouseDown | NSEventMask::RightMouseDown | NSEventMask::KeyDown;
    // SAFETY: the block gives back the event it was given.
    let monitor =
        unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(presses, &pressed) };
    // It watches for as long as the app runs.
    std::mem::forget(monitor);
}

pub fn has_focus<R: Runtime>(window: &Window<R>) -> Result<bool, Error> {
    let focused = native_window(window)?.firstResponder();
    let focused = focused.and_then(|responder| responder.downcast::<NSView>().ok());
    Ok(focused.is_some_and(|focused| pane_holding(&focused).is_some()))
}

fn app_press(event: &NSEvent) -> Option<Change> {
    let content = event.window(MainThreadMarker::new()?)?.contentView()?;
    let place = event.locationInWindow();
    // AppKit counts from the bottom.
    let top = content.frame().size.height - place.y;
    let opens_menu = event.r#type() == NSEventType::RightMouseDown
        || event
            .modifierFlags()
            .contains(NSEventModifierFlags::Control);
    Some(Change::AppPressed {
        left: place.x,
        top,
        opens_menu,
    })
}

fn pane_typed_in(event: &NSEvent) -> Option<String> {
    let focused = event.window(MainThreadMarker::new()?)?.firstResponder()?;
    pane_holding(&*focused.downcast::<NSView>().ok()?)
}

fn pane_under(event: &NSEvent) -> Option<String> {
    let content = event.window(MainThreadMarker::new()?)?.contentView()?;
    pane_holding(&*content.hitTest(event.locationInWindow())?)
}

fn pane_holding(part: &NSView) -> Option<String> {
    OPEN.with_borrow(|open| {
        let mut views = open.iter();
        let holder = views.find(|(_, view)| part.isDescendantOf(&view.webview()));
        holder.map(|(pane, _)| pane.clone())
    })
}

fn native_window<R: Runtime>(window: &Window<R>) -> Result<&NSWindow, Error> {
    // SAFETY: Tauri hands out its live window, which lasts as long as `window`.
    Ok(unsafe { &*window.ns_window()?.cast::<NSWindow>() })
}

fn failed(error: wry::Error) -> Error {
    Error::new("internal", error.to_string())
}
