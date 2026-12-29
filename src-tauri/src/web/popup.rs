use std::cell::RefCell;

use objc2::rc::Retained;
use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{define_class, msg_send, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSBackingStoreType, NSWindow, NSWindowDelegate, NSWindowStyleMask};
use objc2_foundation::{NSNotification, NSPoint, NSRect, NSSize, NSString};
use objc2_web_kit::{WKNavigation, WKNavigationDelegate, WKUIDelegate, WKWebView};
use tauri_runtime_wry::wry::NewWindowFeatures;

const WIDTH: f64 = 520.0;
const HEIGHT: f64 = 640.0;

struct Popup {
    window: Retained<NSWindow>,
    // The window and the view only point at it.
    _delegate: Retained<Delegate>,
}

thread_local! {
    static OPEN: RefCell<Vec<Popup>> = const { RefCell::new(Vec::new()) };
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    unsafe impl NSWindowDelegate for Delegate {
        #[unsafe(method(windowWillClose:))]
        fn will_close(&self, closing: &NSNotification) {
            let window = closing.object();
            let is_closing = |popup: &mut Popup| {
                window
                    .as_ref()
                    .is_some_and(|window| std::ptr::addr_eq(&**window, &*popup.window))
            };
            let closed: Vec<Popup> =
                OPEN.with_borrow_mut(|open| open.extract_if(.., is_closing).collect());
            for popup in closed {
                popup.window.setDelegate(None);
                popup.window.setContentView(None);
            }
        }
    }

    unsafe impl WKUIDelegate for Delegate {
        #[unsafe(method(webViewDidClose:))]
        fn did_close(&self, view: &WKWebView) {
            if let Some(window) = view.window() {
                window.close();
            }
        }
    }

    unsafe impl WKNavigationDelegate for Delegate {
        // There is no address bar here, so the title tells which site is asking.
        #[unsafe(method(webView:didCommitNavigation:))]
        fn did_commit(&self, view: &WKWebView, _: Option<&WKNavigation>) {
            let site = unsafe { view.URL() }.and_then(|url| url.host());
            if let (Some(window), Some(site)) = (view.window(), site) {
                window.setTitle(&site);
            }
        }
    }
);

// WebKit ties the view it gets back to the page that asked, which is how a sign-in reports to it.
pub fn open(features: &NewWindowFeatures, user_agent: &str) -> Option<Retained<WKWebView>> {
    let main = MainThreadMarker::new()?;
    let size = features.size.map_or(NSSize::new(WIDTH, HEIGHT), |size| {
        NSSize::new(size.width, size.height)
    });
    let frame = NSRect::new(NSPoint::ZERO, size);
    let style =
        NSWindowStyleMask::Titled | NSWindowStyleMask::Closable | NSWindowStyleMask::Resizable;
    // SAFETY: `init` of both classes, with the configuration WebKit asks to use.
    let (window, view, delegate): (_, _, Retained<Delegate>) = unsafe {
        let window = NSWindow::initWithContentRect_styleMask_backing_defer(
            main.alloc(),
            frame,
            style,
            NSBackingStoreType::Buffered,
            false,
        );
        window.setReleasedWhenClosed(false);
        let configuration = &features.opener.target_configuration;
        let view = WKWebView::initWithFrame_configuration(main.alloc(), frame, configuration);
        view.setCustomUserAgent(Some(&NSString::from_str(user_agent)));
        let delegate = msg_send![Delegate::alloc(main), init];
        (window, view, delegate)
    };
    unsafe {
        view.setUIDelegate(Some(ProtocolObject::from_ref(&*delegate)));
        view.setNavigationDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    }
    window.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    window.setContentView(Some(&view));
    window.center();
    window.makeKeyAndOrderFront(None);
    let popup = Popup {
        window,
        _delegate: delegate,
    };
    OPEN.with_borrow_mut(|open| open.push(popup));
    Some(view)
}

// The menu's shortcuts are about the main window, where closing would end a pane behind the popup.
pub fn takes(command: &str) -> bool {
    let front = OPEN.with_borrow(|open| {
        let mut popups = open.iter();
        popups
            .find(|popup| popup.window.isKeyWindow())
            .map(|popup| popup.window.clone())
    });
    let Some(window) = front else {
        return false;
    };
    if matches!(command, "pane.close" | "tab.close") {
        window.close();
    }
    true
}
