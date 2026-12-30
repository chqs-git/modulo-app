pub mod assets;
pub mod commands;
pub mod folders;
mod log;
pub mod package;
pub mod release;
pub mod versions;

use crate::herdr::Error;

pub fn failed(error: std::io::Error) -> Error {
    Error::new("unavailable", format!("could not use the plugins: {error}"))
}

fn refused(problem: impl Into<String>) -> Error {
    Error::new("refused", problem)
}
