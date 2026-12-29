use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage, NSImageCompressionFactor};
use objc2_foundation::{NSDictionary, NSError, NSNumber};
use objc2_web_kit::{WKSnapshotConfiguration, WKWebView};

const QUALITY: f64 = 0.9;

// Drops `taken` without a call when there is no picture.
pub fn take(view: &WKWebView, taken: impl Fn(Vec<u8>) + 'static) {
    let Some(main) = MainThreadMarker::new() else {
        return;
    };
    let done = RcBlock::new(move |image: *mut NSImage, _: *mut NSError| {
        // SAFETY: WebKit passes a live image, or none when it failed.
        if let Some(picture) = unsafe { image.as_ref() }.and_then(jpeg) {
            taken(picture);
        }
    });
    // SAFETY: called on the main thread, and WebKit keeps the block until it is done.
    unsafe {
        let options = WKSnapshotConfiguration::new(main);
        // What is on screen already is what the picture stands in for.
        options.setAfterScreenUpdates(false);
        view.takeSnapshotWithConfiguration_completionHandler(Some(&options), &done);
    }
}

fn jpeg(image: &NSImage) -> Option<Vec<u8>> {
    let bitmap = NSBitmapImageRep::imageRepWithData(&*image.TIFFRepresentation()?)?;
    let quality: Retained<AnyObject> = NSNumber::new_f64(QUALITY).into();
    // SAFETY: the compression factor is a number.
    let encoded = unsafe {
        let options = NSDictionary::from_retained_objects(&[NSImageCompressionFactor], &[quality]);
        bitmap.representationUsingType_properties(NSBitmapImageFileType::JPEG, &options)
    };
    Some(encoded?.to_vec())
}
