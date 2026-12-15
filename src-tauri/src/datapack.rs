use crate::bible_db::BibleDbState;
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use zip::ZipArchive;

pub const CURRENT_SPEC_MAJOR: u64 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(dead_code)]
pub struct ManifestSummary {
    pub spec_version: String,
    pub pack_version: String,
    pub min_app_version: String,
    pub created_at: String,
    pub description: Option<String>,
    pub is_sample: Option<bool>,
    pub files: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivePackPointer {
    pub pack_dir_name: String,
    pub pack_version: String,
    pub spec_version: String,
    pub activated_at_epoch: u64,
    pub verse_count: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PackStatus {
    pub installed: bool,
    pub active: Option<ActivePackPointer>,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportProgressEvent {
    pub step: u8,
    pub total_steps: u8,
    pub code: String,
    pub message_zh: String,
    pub message_en: String,
}

fn emit_progress(app: &AppHandle, step: u8, code: &str, zh: &str, en: &str) {
    let _ = app.emit(
        "datapack-import-progress",
        ImportProgressEvent {
            step,
            total_steps: 6,
            code: code.to_string(),
            message_zh: zh.to_string(),
            message_en: en.to_string(),
        },
    );
}

/// Base directory inside App private storage (excluded from Android Auto Backup via allowBackup="false").
pub fn datapack_root_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app_data_dir: {e}"))?;
    let root = base.join("no_backup");
    fs::create_dir_all(root.join("packs"))
        .map_err(|e| format!("Cannot create packs directory: {e}"))?;
    Ok(root)
}

fn pointer_file_path(root: &Path) -> PathBuf {
    root.join("active_pack.json")
}

/// Reads the currently active pack pointer if installed and valid on disk.
pub fn load_active_pointer(app: &AppHandle) -> Result<Option<(ActivePackPointer, PathBuf)>, String> {
    let root = datapack_root_dir(app)?;
    let ptr_path = pointer_file_path(&root);
    if !ptr_path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&ptr_path)
        .map_err(|e| format!("Failed reading active_pack.json: {e}"))?;
    let ptr: ActivePackPointer = serde_json::from_str(&raw)
        .map_err(|e| format!("Corrupt active_pack.json: {e}"))?;
    let pack_dir = root.join("packs").join(&ptr.pack_dir_name);
    if !pack_dir.join("bibles.sqlite").exists() || !pack_dir.join("manifest.json").exists() {
        return Ok(None);
    }
    Ok(Some((ptr, pack_dir)))
}

/// Safely validates a relative archive entry path against zip-slip traversal.
fn sanitize_relative_path(name: &str) -> Result<PathBuf, String> {
    let p = Path::new(name);
    let mut clean = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(seg) => clean.push(seg),
            Component::CurDir => {}
            _ => return Err(format!("Unsafe archive path detected: {name}")),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err(format!("Empty archive path: {name}"));
    }
    Ok(clean)
}

fn compute_sha256(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| format!("Cannot open file for SHA-256: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("Read error during SHA-256: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Section 6.2: Zero-downtime atomic datapack import & version switch.
///
/// Steps:
///   1. Verify cached staging zip file copied from SAF `content://` URI
///   2. Read `manifest.json`, validate `spec_version` and `min_app_version`
///   3. Extract into isolated directory `packs/<pack_version>_<ts>/` & verify all SHA-256 digests
///   4. Probe-open new `bibles.sqlite` read-only and verify queryable schema
///   5. Explicitly `drop` old `rusqlite` handle & atomically rename `active_pack.json.tmp` -> `active_pack.json`
///   6. Reconnect `BibleDbState` to new `bibles.sqlite` & asynchronously prune obsolete pack directories
pub fn import_datapack_zip(
    app: &AppHandle,
    db_state: &BibleDbState,
    cached_zip_path: &Path,
) -> Result<ActivePackPointer, String> {
    emit_progress(
        app,
        1,
        "staging",
        "正在读取本地数据包压缩文件…",
        "Reading staged datapack archive…",
    );

    if !cached_zip_path.exists() {
        return Err(format!(
            "Staged zip file does not exist: {}",
            cached_zip_path.display()
        ));
    }

    let zip_file = File::open(cached_zip_path)
        .map_err(|e| format!("Unable to open datapack archive: {e}"))?;
    let mut archive =
        ZipArchive::new(zip_file).map_err(|e| format!("Invalid ZIP archive: {e}"))?;

    // Step 2: Parse & validate manifest.json inside archive
    emit_progress(
        app,
        2,
        "manifest",
        "正在校验 manifest.json 与版本兼容性…",
        "Validating manifest.json and version compatibility…",
    );

    let manifest: ManifestSummary = {
        let mut mf = archive
            .by_name("manifest.json")
            .map_err(|_| "Archive is missing required manifest.json".to_string())?;
        let mut s = String::new();
        mf.read_to_string(&mut s)
            .map_err(|e| format!("Failed to read manifest.json: {e}"))?;
        serde_json::from_str(&s).map_err(|e| format!("Invalid manifest.json format: {e}"))?
    };

    let spec_ver = Version::parse(&manifest.spec_version)
        .map_err(|e| format!("Invalid spec_version '{}': {e}", manifest.spec_version))?;
    if spec_ver.major != CURRENT_SPEC_MAJOR {
        return Err(format!(
            "Unsupported datapack spec_version {} (expected {}.x)",
            manifest.spec_version, CURRENT_SPEC_MAJOR
        ));
    }

    let app_ver = Version::parse(&app.package_info().version.to_string())
        .map_err(|e| format!("Invalid app version: {e}"))?;
    let min_app_ver = Version::parse(&manifest.min_app_version)
        .map_err(|e| format!("Invalid min_app_version '{}': {e}", manifest.min_app_version))?;
    if app_ver < min_app_ver {
        return Err(format!(
            "Datapack requires app version >= {}, current app is {}",
            min_app_ver, app_ver
        ));
    }

    // Step 3: Extract to isolated versioned directory & verify every SHA-256 hash
    emit_progress(
        app,
        3,
        "extract_verify",
        "正在解压至独立版本目录并核验 SHA-256…",
        "Extracting into isolated version folder & verifying SHA-256…",
    );

    let root = datapack_root_dir(app)?;
    let now_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let safe_ver: String = manifest
        .pack_version
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let pack_dir_name = format!("{safe_ver}_{now_epoch}");
    let target_dir = root.join("packs").join(&pack_dir_name);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed creating target pack dir: {e}"))?;

    let extract_result: Result<i64, String> = (|| {
        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| format!("Zip entry read error: {e}"))?;
            if entry.is_dir() {
                continue;
            }
            let rel = sanitize_relative_path(entry.name())?;
            let out_path = target_dir.join(&rel);
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating subdirectory: {e}"))?;
            }
            let mut out_file = File::create(&out_path)
                .map_err(|e| format!("Failed writing {}: {e}", rel.display()))?;
            io::copy(&mut entry, &mut out_file)
                .map_err(|e| format!("Failed extracting {}: {e}", rel.display()))?;
        }

        // Verify SHA-256 for every file declared in manifest.files
        for (rel_str, expected_hash) in &manifest.files {
            let rel = sanitize_relative_path(rel_str)?;
            let full = target_dir.join(&rel);
            if !full.exists() {
                return Err(format!("Manifest file missing from archive: {rel_str}"));
            }
            let actual_hash = compute_sha256(&full)?;
            if !actual_hash.eq_ignore_ascii_case(expected_hash) {
                return Err(format!(
                    "SHA-256 mismatch for {rel_str}: expected {expected_hash}, got {actual_hash}"
                ));
            }
        }

        // Step 4: Probe-open new bibles.sqlite before touching active pointer
        emit_progress(
            app,
            4,
            "probe_db",
            "正在试开圣经数据库并执行完整性探针…",
            "Probing new bibles.sqlite integrity…",
        );
        let new_db_path = target_dir.join("bibles.sqlite");
        let verse_count = BibleDbState::probe_database(&new_db_path)?;
        Ok(verse_count)
    })();

    let verse_count = match extract_result {
        Ok(cnt) => cnt,
        Err(err) => {
            // Roll back partial extraction cleanly; existing active pack remains intact!
            let _ = fs::remove_dir_all(&target_dir);
            return Err(err);
        }
    };

    // Step 5: Explicitly drop old SQLite handle & atomically swap active_pack.json
    emit_progress(
        app,
        5,
        "atomic_swap",
        "正在释放旧句柄并原子切换活跃数据包指针…",
        "Closing old SQLite handle & atomically switching active_pack.json…",
    );

    db_state.close()?;

    let new_pointer = ActivePackPointer {
        pack_dir_name: pack_dir_name.clone(),
        pack_version: manifest.pack_version.clone(),
        spec_version: manifest.spec_version.clone(),
        activated_at_epoch: now_epoch,
        verse_count,
    };

    let tmp_ptr = root.join("active_pack.json.tmp");
    let final_ptr = pointer_file_path(&root);
    let ptr_json = serde_json::to_string_pretty(&new_pointer)
        .map_err(|e| format!("Failed serializing pointer: {e}"))?;
    fs::write(&tmp_ptr, ptr_json)
        .map_err(|e| format!("Failed writing active_pack.json.tmp: {e}"))?;
    fs::rename(&tmp_ptr, &final_ptr)
        .map_err(|e| format!("Atomic pointer rename failed: {e}"))?;

    // Step 6: Immediately reconnect SQLite to new pack & clean up obsolete packs asynchronously
    emit_progress(
        app,
        6,
        "reconnect_cleanup",
        "正在重连只读数据库并清理旧版本目录…",
        "Reconnecting read-only database & cleaning old pack versions…",
    );

    db_state.open(target_dir.join("bibles.sqlite"))?;

    // Clean staging zip & old packs in background thread
    let packs_dir = root.join("packs");
    let keep_dir = pack_dir_name;
    let staging_to_remove = cached_zip_path.to_path_buf();
    std::thread::spawn(move || {
        let _ = fs::remove_file(&staging_to_remove);
        if let Ok(entries) = fs::read_dir(&packs_dir) {
            for entry in entries.flatten() {
                if let Some(name) = entry.file_name().to_str() {
                    if name != keep_dir {
                        let _ = fs::remove_dir_all(entry.path());
                    }
                }
            }
        }
    });

    Ok(new_pointer)
}

/// Reads a JSON file from the currently active pack directory safely.
pub fn read_active_pack_file(app: &AppHandle, relative_path: &str) -> Result<String, String> {
    let (_, pack_dir) = load_active_pointer(app)?
        .ok_or_else(|| "No active datapack installed".to_string())?;
    let rel = sanitize_relative_path(relative_path)?;
    let full = pack_dir.join(rel);
    fs::read_to_string(&full)
        .map_err(|e| format!("Failed reading pack file '{relative_path}': {e}"))
}
