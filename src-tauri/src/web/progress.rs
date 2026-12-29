use std::ffi::c_void;
use std::ptr::null_mut;

use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{define_class, msg_send, MainThreadMarker, MainThreadOnly};
use objc2_foundation::{
    ns_string, NSDictionary, NSKeyValueObservingOptions, NSObject,
    NSObjectNSKeyValueObserverRegistration, NSString,
};
use objc2_web_kit::WKWebView;

use super::native::load_moved_on;

thread_local! {
    static OBSERVER: Retained<Observer> = {
        let main = MainThreadMarker::new().expect("web views live on the main thread");
        // SAFETY: `init` of a class without fields.
        unsafe { msg_send![Observer::alloc(main), init] }
    };
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    struct Observer;

    impl Observer {
        #[unsafe(method(observeValueForKeyPath:ofObject:change:context:))]
        fn observe(
            &self,
            _: Option<&NSString>,
            view: Option<&AnyObject>,
            _: Option<&NSDictionary>,
            _: *mut c_void,
        ) {
            if let Some(view) = view.and_then(|view| view.downcast_ref::<WKWebView>()) {
                // SAFETY: both only read the view, on its own thread.
                let progress = unsafe { view.isLoading().then(|| view.estimatedProgress()) };
                load_moved_on(view, progress);
            }
        }
    }
);

fn watched() -> [&'static NSString; 2] {
    [ns_string!("loading"), ns_string!("estimatedProgress")]
}

pub fn watch(view: &WKWebView) {
    OBSERVER.with(|observer| {
        for key in watched() {
            // SAFETY: `unwatch` takes the observer away before the view goes.
            unsafe {
                view.addObserver_forKeyPath_options_context(
                    observer,
                    key,
                    NSKeyValueObservingOptions::Initial,
                    null_mut(),
                );
            }
        }
    });
}

pub fn unwatch(view: &WKWebView) {
    OBSERVER.with(|observer| {
        for key in watched() {
            // SAFETY: `watch` added it for the same keys.
            unsafe { view.removeObserver_forKeyPath(observer, key) };
        }
    });
}
