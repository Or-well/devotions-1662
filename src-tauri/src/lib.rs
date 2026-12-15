mod bible_db;
mod datapack;

use bible_db::{BibleDbState, VerseRow};
use datapack::{
    import_datapack_zip, load_active_pointer, read_active_pack_file, ActivePackPointer, PackStatus,
};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
fn get_active_pack_status(app: AppHandle) -> Result<PackStatus, String> {
    let app_version = app.package_info().version.to_string();
    match load_active_pointer(&app)? {
        Some((ptr, _)) => Ok(PackStatus {
            installed: true,
            active: Some(ptr),
            app_version,
        }),
        None => Ok(PackStatus {
            installed: false,
            active: None,
            app_version,
        }),
    }
}

#[tauri::command]
fn import_datapack_from_cache(
    app: AppHandle,
    db_state: State<'_, BibleDbState>,
    cached_zip_path: String,
) -> Result<ActivePackPointer, String> {
    let path = PathBuf::from(cached_zip_path);
    import_datapack_zip(&app, &db_state, &path)
}

#[tauri::command]
fn read_datapack_json(app: AppHandle, relative_path: String) -> Result<String, String> {
    read_active_pack_file(&app, &relative_path)
}

#[tauri::command]
fn query_bible_verses(
    db_state: State<'_, BibleDbState>,
    translation: String,
    book_id: String,
    start_chapter: i32,
    start_verse: i32,
    end_chapter: i32,
    end_verse: i32,
) -> Result<Vec<VerseRow>, String> {
    db_state.query_range(
        &translation,
        &book_id,
        start_chapter,
        start_verse,
        end_chapter,
        end_verse,
    )
}

#[tauri::command]
fn set_keep_screen_on(_enabled: bool) -> Result<(), String> {
    // On Android, MainActivity Kotlin bridge listens to WebView keepScreenOn flag / window flag.
    // Exposed as a stable Tauri IPC command for uniform desktop/Android invocation.
    Ok(())
}

#[tauri::command]
fn sync_system_bars(_theme: String, _bg_hex: String, _is_dark_icons: bool) -> Result<(), String> {
    // Synchronized via Android WindowInsetsControllerCompat in MainActivity overlay.
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(BibleDbState::default())
        .setup(|app| {
            // On cold start, eagerly open the active pack's read-only bibles.sqlite if present
            if let Ok(Some((_, pack_dir))) = load_active_pointer(app.handle()) {
                let db_path = pack_dir.join("bibles.sqlite");
                let state = app.state::<BibleDbState>();
                if let Err(err) = state.open(db_path) {
                    eprintln!("[devotions-1662] Failed opening active bibles.sqlite on boot: {err}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_active_pack_status,
            import_datapack_from_cache,
            read_datapack_json,
            query_bible_verses,
            set_keep_screen_on,
            sync_system_bars,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Devotions 1662 Tauri application");
}
