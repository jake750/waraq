//! Notes and documents written in Waraq: one JSON file each, in the app's own data folder
//! (`library/notes`, `library/docs`). Unlike files the user opens, these belong to the app, so they
//! are replaced on every save: always through a temporary file and a rename, so a crash or a power cut
//! leaves either the old text or the new one, never half of it.

use crate::files::FileError;
use std::path::{Path, PathBuf};

/// The folder of one kind of item, under the app's data folder. Only known kinds have one.
fn kind_dir(root: &Path, kind: &str) -> Result<PathBuf, FileError> {
    match kind {
        "notes" | "docs" => Ok(root.join("library").join(kind)),
        _ => Err(FileError::NotAllowed),
    }
}

/// An item's file. Ids are made by the app: short, and nothing that could leave the folder.
fn item_path(root: &Path, kind: &str, id: &str) -> Result<PathBuf, FileError> {
    let ok = !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    if !ok {
        return Err(FileError::NotAllowed);
    }
    Ok(kind_dir(root, kind)?.join(format!("{id}.json")))
}

pub fn write_item(root: &Path, kind: &str, id: &str, bytes: &[u8]) -> Result<(), FileError> {
    use std::io::Write;
    let path = item_path(root, kind, id)?;
    std::fs::create_dir_all(kind_dir(root, kind)?).map_err(|_| FileError::WriteFailed)?;
    let part = path.with_extension("part");
    let done = std::fs::File::create(&part)
        .and_then(|mut f| f.write_all(bytes).and_then(|_| f.sync_all()))
        .and_then(|_| std::fs::rename(&part, &path));
    done.map_err(|e| {
        eprintln!("library: {e}");
        let _ = std::fs::remove_file(&part);
        FileError::WriteFailed
    })
}

pub fn read_item(root: &Path, kind: &str, id: &str) -> Result<Vec<u8>, FileError> {
    crate::files::read_bytes(&item_path(root, kind, id)?)
}

/// Removes an item; one that is already gone is fine.
pub fn remove_item(root: &Path, kind: &str, id: &str) -> Result<(), FileError> {
    match std::fs::remove_file(item_path(root, kind, id)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(FileError::WriteFailed),
        _ => Ok(()),
    }
}

/// The ids of all items of a kind (none when nothing was ever saved).
pub fn list_items(root: &Path, kind: &str) -> Result<Vec<String>, FileError> {
    let dir = match std::fs::read_dir(kind_dir(root, kind)?) {
        Ok(d) => d,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(_) => return Err(FileError::Unreadable),
    };
    Ok(dir
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".json")).map(str::to_string))
        .filter(|id| item_path(root, kind, id).is_ok())
        .collect())
}

fn root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    app.path().app_data_dir().map_err(|_| FileError::Unreadable.into())
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, FileError> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|_| FileError::Unreadable.code().to_string())?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn library_list(app: tauri::AppHandle, kind: String) -> Result<Vec<String>, String> {
    let root = root(&app)?;
    blocking(move || list_items(&root, &kind)).await
}

#[tauri::command]
pub async fn library_read(app: tauri::AppHandle, kind: String, id: String) -> Result<String, String> {
    let root = root(&app)?;
    blocking(move || String::from_utf8(read_item(&root, &kind, &id)?).map_err(|_| FileError::Unreadable)).await
}

#[tauri::command]
pub async fn library_write(app: tauri::AppHandle, kind: String, id: String, text: String) -> Result<(), String> {
    let root = root(&app)?;
    blocking(move || write_item(&root, &kind, &id, text.as_bytes())).await
}

#[tauri::command]
pub async fn library_remove(app: tauri::AppHandle, kind: String, id: String) -> Result<(), String> {
    let root = root(&app)?;
    blocking(move || remove_item(&root, &kind, &id)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("waraq-library-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn saved_replaced_listed_and_removed() {
        let root = scratch("cycle");
        assert_eq!(list_items(&root, "notes").unwrap(), Vec::<String>::new());
        write_item(&root, "notes", "a1", "first".as_bytes()).unwrap();
        write_item(&root, "notes", "a1", "ثانية".as_bytes()).unwrap();
        assert_eq!(read_item(&root, "notes", "a1").unwrap(), "ثانية".as_bytes());
        assert_eq!(list_items(&root, "notes").unwrap(), vec!["a1"]);
        assert!(list_items(&root, "docs").unwrap().is_empty());
        // Nothing half-written is left beside it.
        assert_eq!(std::fs::read_dir(root.join("library/notes")).unwrap().count(), 1);
        remove_item(&root, "notes", "a1").unwrap();
        remove_item(&root, "notes", "a1").unwrap();
        assert_eq!(read_item(&root, "notes", "a1"), Err(FileError::Missing));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn names_cannot_leave_the_folder() {
        let root = scratch("names");
        for id in ["", "../x", "a/b", "a\\b", "A", "a.json", "c:x", &"a".repeat(65)] {
            assert_eq!(write_item(&root, "notes", id, b"x"), Err(FileError::NotAllowed), "{id}");
        }
        assert_eq!(write_item(&root, "../evil", "a", b"x"), Err(FileError::NotAllowed));
        assert!(!root.exists());
    }
}
