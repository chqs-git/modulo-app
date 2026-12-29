use std::collections::HashMap;
use std::path::Path;

use super::branch::branch_of;
use crate::herdr::commands::blocking;
use crate::herdr::Error;

#[tauri::command]
pub async fn git_branches(folders: Vec<String>) -> Result<HashMap<String, String>, Error> {
    blocking(move || {
        let folders = folders.into_iter();
        Ok(folders
            .filter_map(|folder| {
                let branch = branch_of(Path::new(&folder))?;
                Some((folder, branch))
            })
            .collect())
    })
    .await
}
