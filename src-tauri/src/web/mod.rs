#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub mod commands;
#[cfg(target_os = "macos")]
mod context_menu;
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
mod events;
#[cfg(target_os = "macos")]
mod failures;
#[cfg(target_os = "macos")]
mod keys;
#[cfg_attr(target_os = "macos", path = "mac.rs")]
#[cfg_attr(not(target_os = "macos"), path = "elsewhere.rs")]
mod native;
#[cfg(target_os = "macos")]
mod picture;
#[cfg(target_os = "macos")]
mod popup;
#[cfg(target_os = "macos")]
mod progress;

pub use commands::{Place, WebPane};
pub use events::Watching;
pub use native::{popup_takes, show, take_picture, watch_presses};
