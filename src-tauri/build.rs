fn main() {
    tauri_build::build();
    embed_info_plist();
}

// Outside an app bundle, macOS reads it from the binary. Without it, WebKit hides the microphone and the camera.
fn embed_info_plist() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("macos") {
        return;
    }
    let plist = concat!(env!("CARGO_MANIFEST_DIR"), "/Info.plist");
    println!("cargo:rerun-if-changed={plist}");
    println!("cargo:rustc-link-arg-bins=-Wl,-sectcreate,__TEXT,__info_plist,{plist}");
}
