use std::mem::transmute;

use objc2::runtime::{AnyObject, Imp, Sel};
use objc2::{ffi, sel};
use objc2_foundation::{ns_string, NSError, NSString};
use objc2_web_kit::WKWebView;

use super::native::load_failed;

type Failed = unsafe extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &AnyObject, &NSError);

const CANCELLED: isize = -999;
// What WebKit calls a load that turned into a download.
const INTERRUPTED: isize = 102;

// wry never says when a page could not load, so its delegate gets the method it leaves out.
pub fn watch(view: &WKWebView) {
    // SAFETY: the function has the arguments and the encoding that WebKit calls it with.
    unsafe {
        let Some(delegate) = view.navigationDelegate() else {
            return;
        };
        let object: &AnyObject = (*delegate).as_ref();
        ffi::class_addMethod(
            std::ptr::from_ref(object.class()).cast_mut(),
            sel!(webView:didFailProvisionalNavigation:withError:),
            transmute::<Failed, Imp>(failed),
            c"v@:@@@".as_ptr(),
        );
        // WebKit looks up which methods there are only when it is given the delegate.
        view.setNavigationDelegate(None);
        view.setNavigationDelegate(Some(&delegate));
    }
}

unsafe extern "C-unwind" fn failed(
    _: &AnyObject,
    _: Sel,
    view: &WKWebView,
    _: &AnyObject,
    error: &NSError,
) {
    if matches!(error.code(), CANCELLED | INTERRUPTED) {
        return;
    }
    let url = error
        .userInfo()
        .objectForKey(ns_string!("NSErrorFailingURLStringKey"));
    let url = url.and_then(|url| url.downcast::<NSString>().ok());
    let url = url.map(|url| url.to_string()).unwrap_or_default();
    load_failed(view, url, error.localizedDescription().to_string());
}
