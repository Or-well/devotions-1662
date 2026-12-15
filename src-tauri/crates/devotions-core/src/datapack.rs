use crate::bible_db::BibleDbState;
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use zip::ZipArchive;

pub const CURRENT_SPEC_MAJOR: u64 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManifestSummary {
    pub spec_version: String,
    pub pack_version: String,
    pub min_app_version: String,
    pub created_at: String,
    pub description: Option<String>,
    pub is_sample: Option<bool>,
    pub files: HashMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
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

pub fn ensure_packs_dir(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root.join("packs"))
        .map_err(|e| format!("Cannot create packs directory: {e}"))
}

pub fn pointer_file_path(root: &Path) -> PathBuf {
    root.join("active_pack.json")
}

/// Reads the currently active pack pointer from `root` if installed and valid on disk.
pub fn load_active_pointer_from_root(
    root: &Path,
) -> Result<Option<(ActivePackPointer, PathBuf)>, String> {
    ensure_packs_dir(root)?;
    let ptr_path = pointer_file_path(root);
    if !ptr_path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&ptr_path)
        .map_err(|e| format!("Failed reading active_pack.json: {e}"))?;
    let ptr: ActivePackPointer =
        serde_json::from_str(&raw).map_err(|e| format!("Corrupt active_pack.json: {e}"))?;
    let pack_dir = root.join("packs").join(&ptr.pack_dir_name);
    if !pack_dir.join("bibles.sqlite").exists() || !pack_dir.join("manifest.json").exists() {
        return Ok(None);
    }
    Ok(Some((ptr, pack_dir)))
}

/// Safely validates a relative archive or pack entry path against zip-slip / traversal.
pub fn sanitize_relative_path(name: &str) -> Result<PathBuf, String> {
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

pub fn compute_sha256(path: &Path) -> Result<String, String> {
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

pub fn prune_obsolete_packs(packs_dir: &Path, keep_dir: &str, staging_to_remove: Option<&Path>) {
    if let Some(staging) = staging_to_remove {
        let _ = fs::remove_file(staging);
    }
    if let Ok(entries) = fs::read_dir(packs_dir) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                if name != keep_dir {
                    let _ = fs::remove_dir_all(entry.path());
                }
            }
        }
    }
}

/// Section 6.2: Zero-downtime atomic datapack import & version switch.
///
/// Steps:
///   1. Verify cached staging zip file copied from SAF `content://` URI
///   2. Read `manifest.json`, validate `spec_version` and `min_app_version`
///   3. Extract into isolated directory `packs/<pack_version>_<ts>/` & verify all SHA-256 digests
///   4. Probe-open new `bibles.sqlite` read-only and verify queryable schema
///   5. Explicitly `drop` old `rusqlite` handle & atomically rename `active_pack.json.tmp` -> `active_pack.json`
///   6. Reconnect `BibleDbState` to new `bibles.sqlite`
///
/// Returns `(ActivePackPointer, packs_dir)` so the caller can prune obsolete packs
/// either synchronously (in tests) or in a background thread (in the UI runtime).
pub fn import_datapack_zip_to_root<F>(
    root: &Path,
    app_version: &str,
    db_state: &BibleDbState,
    cached_zip_path: &Path,
    mut on_progress: F,
) -> Result<(ActivePackPointer, PathBuf), String>
where
    F: FnMut(ImportProgressEvent),
{
    let mut emit = |step: u8, code: &str, zh: &str, en: &str| {
        on_progress(ImportProgressEvent {
            step,
            total_steps: 6,
            code: code.to_string(),
            message_zh: zh.to_string(),
            message_en: en.to_string(),
        });
    };

    emit(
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
    emit(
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

    let app_ver =
        Version::parse(app_version).map_err(|e| format!("Invalid app version: {e}"))?;
    let min_app_ver = Version::parse(&manifest.min_app_version)
        .map_err(|e| format!("Invalid min_app_version '{}': {e}", manifest.min_app_version))?;
    if app_ver < min_app_ver {
        return Err(format!(
            "Datapack requires app version >= {}, current app is {}",
            min_app_ver, app_ver
        ));
    }

    // Step 3: Extract to isolated versioned directory & verify every SHA-256 hash
    emit(
        3,
        "extract_verify",
        "正在解压至独立版本目录并核验 SHA-256…",
        "Extracting into isolated version folder & verifying SHA-256…",
    );

    ensure_packs_dir(root)?;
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
    let packs_dir = root.join("packs");
    let mut pack_dir_name = format!("{safe_ver}_{now_epoch}");
    if packs_dir.join(&pack_dir_name).exists() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.subsec_nanos())
            .unwrap_or(1);
        pack_dir_name = format!("{safe_ver}_{now_epoch}_{nanos}");
    }
    let target_dir = packs_dir.join(&pack_dir_name);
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
        emit(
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
    emit(
        5,
        "atomic_swap",
        "正在释放旧句柄并原子切换活跃数据包指针…",
        "Closing old SQLite handle & atomically switching active_pack.json…",
    );

    db_state.close()?;

    let new_pointer = ActivePackPointer {
        pack_dir_name,
        pack_version: manifest.pack_version,
        spec_version: manifest.spec_version,
        activated_at_epoch: now_epoch,
        verse_count,
    };

    let tmp_ptr = root.join("active_pack.json.tmp");
    let final_ptr = pointer_file_path(root);
    let ptr_json = serde_json::to_string_pretty(&new_pointer)
        .map_err(|e| format!("Failed serializing pointer: {e}"))?;
    fs::write(&tmp_ptr, ptr_json)
        .map_err(|e| format!("Failed writing active_pack.json.tmp: {e}"))?;
    fs::rename(&tmp_ptr, &final_ptr)
        .map_err(|e| format!("Atomic pointer rename failed: {e}"))?;

    // Step 6: Immediately reconnect SQLite to new pack
    emit(
        6,
        "reconnect_cleanup",
        "正在重连只读数据库并清理旧版本目录…",
        "Reconnecting read-only database & cleaning old pack versions…",
    );

    db_state.open(target_dir.join("bibles.sqlite"))?;

    Ok((new_pointer, packs_dir))
}

/// Reads a JSON file from the currently active pack directory safely.
pub fn read_active_pack_file_from_root(root: &Path, relative_path: &str) -> Result<String, String> {
    let (_, pack_dir) = load_active_pointer_from_root(root)?
        .ok_or_else(|| "No active datapack installed".to_string())?;
    let rel = sanitize_relative_path(relative_path)?;
    let full = pack_dir.join(rel);
    fs::read_to_string(&full)
        .map_err(|e| format!("Failed reading pack file '{relative_path}': {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::{params, Connection};
    use std::io::Write;
    use std::sync::atomic::{AtomicU64, Ordering};
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(prefix: &str) -> Self {
            let id = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "devotions1662_dp_{prefix}_{}_{}",
                std::process::id(),
                id
            ));
            fs::create_dir_all(&path).expect("create temp dir");
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn build_sqlite_bytes(work_dir: &Path, name: &str, verse_text: &str) -> Vec<u8> {
        let p = work_dir.join(name);
        let conn = Connection::open(&p).unwrap();
        conn.execute_batch(
            "CREATE TABLE verses (
                translation TEXT NOT NULL,
                book_id TEXT NOT NULL,
                chapter INTEGER NOT NULL,
                verse INTEGER NOT NULL,
                is_paragraph_start INTEGER NOT NULL DEFAULT 0,
                text TEXT NOT NULL,
                PRIMARY KEY (translation, book_id, chapter, verse)
            ) WITHOUT ROWID;",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO verses VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params!["kjv", "Gen", 1, 1, 1, verse_text],
        )
        .unwrap();
        conn.execute_batch("PRAGMA journal_mode = DELETE; VACUUM;")
            .unwrap();
        drop(conn);
        fs::read(&p).unwrap()
    }

    fn sha256_bytes(bytes: &[u8]) -> String {
        let mut h = Sha256::new();
        h.update(bytes);
        hex::encode(h.finalize())
    }

    struct ZipBuildSpec<'a> {
        spec_version: &'a str,
        pack_version: &'a str,
        min_app_version: &'a str,
        sqlite_bytes: Vec<u8>,
        extra_files: Vec<(&'a str, Vec<u8>)>,
        override_hash: Option<(&'a str, &'a str)>,
        raw_unhashed_entry: Option<(&'a str, Vec<u8>)>,
    }

    fn create_datapack_zip(zip_path: &Path, spec: ZipBuildSpec<'_>) {
        let mut files_map = HashMap::new();
        files_map.insert("bibles.sqlite".to_string(), sha256_bytes(&spec.sqlite_bytes));
        for (rel, bytes) in &spec.extra_files {
            files_map.insert((*rel).to_string(), sha256_bytes(bytes));
        }
        if let Some((k, v)) = spec.override_hash {
            files_map.insert(k.to_string(), v.to_string());
        }

        let manifest = ManifestSummary {
            spec_version: spec.spec_version.to_string(),
            pack_version: spec.pack_version.to_string(),
            min_app_version: spec.min_app_version.to_string(),
            created_at: "2026-12-15T00:00:00Z".to_string(),
            description: Some("test fixture".to_string()),
            is_sample: Some(true),
            files: files_map,
        };
        let manifest_json = serde_json::to_vec_pretty(&manifest).unwrap();

        let file = File::create(zip_path).unwrap();
        let mut zw = ZipWriter::new(file);
        let opts = SimpleFileOptions::default();

        zw.start_file("manifest.json", opts).unwrap();
        zw.write_all(&manifest_json).unwrap();

        zw.start_file("bibles.sqlite", opts).unwrap();
        zw.write_all(&spec.sqlite_bytes).unwrap();

        for (rel, bytes) in spec.extra_files {
            zw.start_file(rel, opts).unwrap();
            zw.write_all(&bytes).unwrap();
        }
        if let Some((raw_name, bytes)) = spec.raw_unhashed_entry {
            zw.start_file(raw_name, opts).unwrap();
            zw.write_all(&bytes).unwrap();
        }
        zw.finish().unwrap();
    }

    #[test]
    fn sanitize_relative_path_blocks_traversal_and_absolute() {
        assert_eq!(
            sanitize_relative_path("liturgy/prayers.json").unwrap(),
            PathBuf::from("liturgy/prayers.json")
        );
        assert!(sanitize_relative_path("../escape.txt").is_err());
        assert!(sanitize_relative_path("liturgy/../../etc/passwd").is_err());
        assert!(sanitize_relative_path("/etc/passwd").is_err());
        assert!(sanitize_relative_path("").is_err());
    }

    #[test]
    fn atomic_import_and_hot_swap_v1_to_v2_prunes_old_pack() {
        let td = TempDir::new("hotswap");
        let root = td.path.join("no_backup");
        let db_state = BibleDbState::default();

        let zip1 = td.path.join("pack_v1.zip");
        create_datapack_zip(
            &zip1,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "v1.0",
                min_app_version: "0.1.0",
                sqlite_bytes: build_sqlite_bytes(&td.path, "v1.sqlite", "Verse v1"),
                extra_files: vec![("liturgy/prayers.json", b"{\"hello\":\"v1\"}".to_vec())],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );

        let mut steps = Vec::new();
        let (ptr1, packs_dir) =
            import_datapack_zip_to_root(&root, "0.1.0", &db_state, &zip1, |ev| {
                steps.push(ev.step);
            })
            .unwrap();
        assert_eq!(steps, vec![1, 2, 3, 4, 5, 6]);
        assert_eq!(ptr1.pack_version, "v1.0");
        assert_eq!(ptr1.verse_count, 1);
        prune_obsolete_packs(&packs_dir, &ptr1.pack_dir_name, Some(&zip1));
        assert!(!zip1.exists());

        assert_eq!(
            db_state.query_range("kjv", "Gen", 1, 1, 1, 1).unwrap()[0].text,
            "Verse v1"
        );
        assert_eq!(
            read_active_pack_file_from_root(&root, "liturgy/prayers.json").unwrap(),
            "{\"hello\":\"v1\"}"
        );

        // Hot-swap to v2
        let zip2 = td.path.join("pack_v2.zip");
        create_datapack_zip(
            &zip2,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "v2.0",
                min_app_version: "0.1.0",
                sqlite_bytes: build_sqlite_bytes(&td.path, "v2.sqlite", "Verse v2"),
                extra_files: vec![("liturgy/prayers.json", b"{\"hello\":\"v2\"}".to_vec())],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );

        let (ptr2, packs_dir2) =
            import_datapack_zip_to_root(&root, "0.1.0", &db_state, &zip2, |_| {}).unwrap();
        assert_eq!(ptr2.pack_version, "v2.0");
        prune_obsolete_packs(&packs_dir2, &ptr2.pack_dir_name, Some(&zip2));

        assert_eq!(
            db_state.query_range("kjv", "Gen", 1, 1, 1, 1).unwrap()[0].text,
            "Verse v2"
        );
        assert_eq!(
            read_active_pack_file_from_root(&root, "liturgy/prayers.json").unwrap(),
            "{\"hello\":\"v2\"}"
        );
        // Old pack directory should be pruned
        assert!(!packs_dir2.join(&ptr1.pack_dir_name).exists());
        assert!(packs_dir2.join(&ptr2.pack_dir_name).exists());
    }

    #[test]
    fn sha256_mismatch_rolls_back_and_keeps_active_pack_intact() {
        let td = TempDir::new("sha_fail");
        let root = td.path.join("no_backup");
        let db_state = BibleDbState::default();

        let good_zip = td.path.join("good.zip");
        create_datapack_zip(
            &good_zip,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "good-1",
                min_app_version: "0.1.0",
                sqlite_bytes: build_sqlite_bytes(&td.path, "good.sqlite", "Good verse"),
                extra_files: vec![("liturgy/prayers.json", b"{}".to_vec())],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );
        let (ptr_good, _) =
            import_datapack_zip_to_root(&root, "0.1.0", &db_state, &good_zip, |_| {}).unwrap();

        let bad_zip = td.path.join("tampered.zip");
        create_datapack_zip(
            &bad_zip,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "bad-2",
                min_app_version: "0.1.0",
                sqlite_bytes: build_sqlite_bytes(&td.path, "bad.sqlite", "Bad verse"),
                extra_files: vec![("liturgy/prayers.json", b"{}".to_vec())],
                override_hash: Some((
                    "liturgy/prayers.json",
                    "0000000000000000000000000000000000000000000000000000000000000000",
                )),
                raw_unhashed_entry: None,
            },
        );

        let err = import_datapack_zip_to_root(&root, "0.1.0", &db_state, &bad_zip, |_| {})
            .unwrap_err();
        assert!(err.contains("SHA-256 mismatch"), "unexpected error: {err}");

        // Active pointer & SQLite remain completely intact on good-1
        let (active_ptr, _) = load_active_pointer_from_root(&root).unwrap().unwrap();
        assert_eq!(active_ptr, ptr_good);
        assert_eq!(
            db_state.query_range("kjv", "Gen", 1, 1, 1, 1).unwrap()[0].text,
            "Good verse"
        );
        // Rolled-back directory must not linger under packs/
        let pack_count = fs::read_dir(root.join("packs")).unwrap().count();
        assert_eq!(pack_count, 1);
    }

    #[test]
    fn zip_slip_and_version_checks_and_corrupt_sqlite_rejected() {
        let td = TempDir::new("rejects");
        let root = td.path.join("no_backup");
        let db_state = BibleDbState::default();
        let valid_db = build_sqlite_bytes(&td.path, "ok.sqlite", "ok");

        // 1. Zip-Slip traversal
        let slip_zip = td.path.join("slip.zip");
        create_datapack_zip(
            &slip_zip,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "slip",
                min_app_version: "0.1.0",
                sqlite_bytes: valid_db.clone(),
                extra_files: vec![],
                override_hash: None,
                raw_unhashed_entry: Some(("../evil.txt", b"pwned".to_vec())),
            },
        );
        let err = import_datapack_zip_to_root(&root, "0.1.0", &db_state, &slip_zip, |_| {})
            .unwrap_err();
        assert!(err.contains("Unsafe archive path"), "unexpected: {err}");
        assert!(!root.join("packs/evil.txt").exists());
        assert!(!root.join("evil.txt").exists());

        // 2. Incompatible spec_version major
        let bad_spec = td.path.join("bad_spec.zip");
        create_datapack_zip(
            &bad_spec,
            ZipBuildSpec {
                spec_version: "2.0.0",
                pack_version: "v2spec",
                min_app_version: "0.1.0",
                sqlite_bytes: valid_db.clone(),
                extra_files: vec![],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );
        let err = import_datapack_zip_to_root(&root, "0.1.0", &db_state, &bad_spec, |_| {})
            .unwrap_err();
        assert!(err.contains("Unsupported datapack spec_version"), "unexpected: {err}");

        // 3. min_app_version too new
        let bad_app = td.path.join("bad_app.zip");
        create_datapack_zip(
            &bad_app,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "future",
                min_app_version: "9.9.9",
                sqlite_bytes: valid_db,
                extra_files: vec![],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );
        let err = import_datapack_zip_to_root(&root, "0.1.0", &db_state, &bad_app, |_| {})
            .unwrap_err();
        assert!(err.contains("requires app version >="), "unexpected: {err}");

        // 4. Corrupt bibles.sqlite fails Step 4 probe & rolls back
        let corrupt_db = td.path.join("corrupt.zip");
        create_datapack_zip(
            &corrupt_db,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "corrupt",
                min_app_version: "0.1.0",
                sqlite_bytes: b"not a sqlite file".to_vec(),
                extra_files: vec![],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );
        let err = import_datapack_zip_to_root(&root, "0.1.0", &db_state, &corrupt_db, |_| {})
            .unwrap_err();
        assert!(err.contains("SQLite probe") || err.contains("open bibles.sqlite"), "unexpected: {err}");
        assert!(load_active_pointer_from_root(&root).unwrap().is_none());
    }

    #[test]
    fn read_active_pack_file_blocks_traversal() {
        let td = TempDir::new("read_guard");
        let root = td.path.join("no_backup");
        let db_state = BibleDbState::default();
        let zip_path = td.path.join("ok.zip");
        create_datapack_zip(
            &zip_path,
            ZipBuildSpec {
                spec_version: "1.0.0",
                pack_version: "ok",
                min_app_version: "0.1.0",
                sqlite_bytes: build_sqlite_bytes(&td.path, "ok.sqlite", "ok"),
                extra_files: vec![],
                override_hash: None,
                raw_unhashed_entry: None,
            },
        );
        import_datapack_zip_to_root(&root, "0.1.0", &db_state, &zip_path, |_| {}).unwrap();

        let err = read_active_pack_file_from_root(&root, "../active_pack.json").unwrap_err();
        assert!(err.contains("Unsafe archive path"), "unexpected: {err}");
    }
}
