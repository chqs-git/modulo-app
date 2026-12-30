use std::fs::{self, OpenOptions};
use std::io::{Result, Write};
use std::path::Path;

pub fn append(folder: &Path, plugin: &str, text: &str) -> Result<()> {
    fs::create_dir_all(folder)?;
    let path = folder.join(format!("{plugin}.log"));
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    file.write_all(format!("{text}\n").as_bytes())
}
