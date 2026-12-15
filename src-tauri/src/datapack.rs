use crate::bible_db::BibleDbState;
pub use devotions_core::datapack::{ActivePackPointer, ImportProgressEvent, PackStatus};
use devotions_core::datapack::{
    ensure_packs_dir, import_datapack_zip_to_root, load_active_pointer_from_root,
    prune_obsolete_packs, read_active_pack_file_from_root,
};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

/// Base directory inside App private storage (excluded from Android Auto Backup via allowBackup="false").
pub fn datapack_root_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app_data_dir: {e}"))?;
    let root = base.join("no_backup");
    ensure_packs_dir(&root)?;
    Ok(root)
}

/// Reads the currently active pack pointer if installed and valid on disk.
pub fn load_active_pointer(app: &AppHandle) -> Result<Option<(ActivePackPointer, PathBuf)>, String> {
    let root = datapack_root_dir(app)?;
    load_active_pointer_from_root(&root)
}

/// Executes the 6-step zero-downtime atomic datapack import and schedules background pruning.
pub fn import_datapack_zip(
    app: &AppHandle,
    db_state: &BibleDbState,
    cached_zip_path: &Path,
) -> Result<ActivePackPointer, String> {
    let root = datapack_root_dir(app)?;
    let app_version = app.package_info().version.to_string();

    let (new_pointer, packs_dir) =
        import_datapack_zip_to_root(&root, &app_version, db_state, cached_zip_path, |ev| {
            let _ = app.emit("datapack-import-progress", ev);
        })?;

    // Clean staging zip & obsolete packs asynchronously off the critical path
    let keep_dir = new_pointer.pack_dir_name.clone();
    let staging_to_remove = cached_zip_path.to_path_buf();
    std::thread::spawn(move || {
        prune_obsolete_packs(&packs_dir, &keep_dir, Some(&staging_to_remove));
    });

    Ok(new_pointer)
}

/// Reads a JSON file from the currently active pack directory safely.
pub fn read_active_pack_file(app: &AppHandle, relative_path: &str) -> Result<String, String> {
    let root = datapack_root_dir(app)?;
    read_active_pack_file_from_root(&root, relative_path)
}
