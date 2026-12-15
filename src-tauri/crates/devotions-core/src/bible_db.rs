use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct VerseRow {
    pub chapter: i32,
    pub verse: i32,
    pub is_paragraph_start: bool,
    pub text: String,
}

struct DbHandle {
    path: PathBuf,
    conn: Connection,
}

/// Managed read-only SQLite state for `bibles.sqlite`.
/// Uses direct `rusqlite` in read-only mode so handles can be deterministically
/// dropped before atomic datapack version swaps (no async pool file locks).
#[derive(Default)]
pub struct BibleDbState {
    inner: Mutex<Option<DbHandle>>,
}

impl BibleDbState {
    /// Opens a candidate `bibles.sqlite` read-only and executes a fast probe query
    /// to verify schema and readability before switching `active_pack.json`.
    pub fn probe_database(db_path: &Path) -> Result<i64, String> {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let conn = Connection::open_with_flags(db_path, flags)
            .map_err(|e| format!("Failed to open bibles.sqlite for probe: {e}"))?;

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM verses", [], |row| row.get(0))
            .map_err(|e| format!("SQLite probe failed on verses table: {e}"))?;

        if count <= 0 {
            return Err("bibles.sqlite verses table is empty".to_string());
        }

        // Verify expected columns exist
        let _sample: (String, String, i32, i32, i32, String) = conn
            .query_row(
                "SELECT translation, book_id, chapter, verse, is_paragraph_start, text FROM verses LIMIT 1",
                [],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                    ))
                },
            )
            .map_err(|e| format!("SQLite probe schema mismatch: {e}"))?;

        drop(conn);
        Ok(count)
    }

    /// Explicitly drops any open `rusqlite::Connection` handle immediately.
    pub fn close(&self) -> Result<(), String> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "BibleDbState mutex poisoned".to_string())?;
        if let Some(handle) = guard.take() {
            drop(handle.conn);
        }
        Ok(())
    }

    /// Connects (or reconnects) the read-only handle to a verified `bibles.sqlite`.
    pub fn open(&self, db_path: PathBuf) -> Result<(), String> {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let conn = Connection::open_with_flags(&db_path, flags)
            .map_err(|e| format!("Failed to open active bibles.sqlite: {e}"))?;

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "BibleDbState mutex poisoned".to_string())?;
        // Ensure any previous connection is explicitly closed before replacement
        if let Some(old) = guard.take() {
            drop(old.conn);
        }
        *guard = Some(DbHandle { path: db_path, conn });
        Ok(())
    }

    pub fn active_path(&self) -> Option<PathBuf> {
        self.inner
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|h| h.path.clone()))
    }

    /// Queries an ordered verse range (single-chapter or cross-chapter) using the WITHOUT ROWID clustered PK.
    pub fn query_range(
        &self,
        translation: &str,
        book_id: &str,
        start_chapter: i32,
        start_verse: i32,
        end_chapter: i32,
        end_verse: i32,
    ) -> Result<Vec<VerseRow>, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "BibleDbState mutex poisoned".to_string())?;
        let handle = guard
            .as_ref()
            .ok_or_else(|| "No active Bible database loaded".to_string())?;

        let mut rows_out = Vec::new();
        if start_chapter == end_chapter {
            let mut stmt = handle
                .conn
                .prepare_cached(
                    "SELECT chapter, verse, is_paragraph_start, text \
                     FROM verses \
                     WHERE translation = ?1 AND book_id = ?2 AND chapter = ?3 \
                       AND verse BETWEEN ?4 AND ?5 \
                     ORDER BY verse ASC",
                )
                .map_err(|e| format!("SQLite prepare error: {e}"))?;
            let iter = stmt
                .query_map(
                    params![translation, book_id, start_chapter, start_verse, end_verse],
                    |row| {
                        Ok(VerseRow {
                            chapter: row.get(0)?,
                            verse: row.get(1)?,
                            is_paragraph_start: row.get::<_, i32>(2)? != 0,
                            text: row.get(3)?,
                        })
                    },
                )
                .map_err(|e| format!("SQLite query error: {e}"))?;
            for item in iter {
                rows_out.push(item.map_err(|e| format!("Row read error: {e}"))?);
            }
        } else {
            let mut stmt = handle
                .conn
                .prepare_cached(
                    "SELECT chapter, verse, is_paragraph_start, text \
                     FROM verses \
                     WHERE translation = ?1 AND book_id = ?2 AND ( \
                         (chapter = ?3 AND verse >= ?4) \
                         OR (chapter > ?3 AND chapter < ?5) \
                         OR (chapter = ?5 AND verse <= ?6) \
                     ) \
                     ORDER BY chapter ASC, verse ASC",
                )
                .map_err(|e| format!("SQLite prepare error: {e}"))?;
            let iter = stmt
                .query_map(
                    params![
                        translation,
                        book_id,
                        start_chapter,
                        start_verse,
                        end_chapter,
                        end_verse
                    ],
                    |row| {
                        Ok(VerseRow {
                            chapter: row.get(0)?,
                            verse: row.get(1)?,
                            is_paragraph_start: row.get::<_, i32>(2)? != 0,
                            text: row.get(3)?,
                        })
                    },
                )
                .map_err(|e| format!("SQLite query error: {e}"))?;
            for item in iter {
                rows_out.push(item.map_err(|e| format!("Row read error: {e}"))?);
            }
        }
        Ok(rows_out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(prefix: &str) -> Self {
            let id = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "devotions1662_{prefix}_{}_{}",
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

    fn create_sample_db(path: &Path, rows: &[(&str, &str, i32, i32, i32, &str)]) {
        let conn = Connection::open(path).expect("open sqlite");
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
        .expect("create schema");
        for &(t, b, c, v, p, txt) in rows {
            conn.execute(
                "INSERT INTO verses (translation, book_id, chapter, verse, is_paragraph_start, text)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![t, b, c, v, p, txt],
            )
            .expect("insert verse");
        }
        conn.execute_batch("PRAGMA journal_mode = DELETE; VACUUM;")
            .expect("vacuum");
    }

    #[test]
    fn probe_database_validates_schema_and_non_empty() {
        let td = TempDir::new("probe");

        let valid_db = td.path.join("valid.sqlite");
        create_sample_db(
            &valid_db,
            &[("kjv", "Gen", 1, 1, 1, "In the beginning God created...")],
        );
        assert_eq!(BibleDbState::probe_database(&valid_db).unwrap(), 1);

        let empty_db = td.path.join("empty.sqlite");
        create_sample_db(&empty_db, &[]);
        let err = BibleDbState::probe_database(&empty_db).unwrap_err();
        assert!(err.contains("empty"), "unexpected error: {err}");

        let bad_schema_db = td.path.join("bad_schema.sqlite");
        {
            let conn = Connection::open(&bad_schema_db).unwrap();
            conn.execute_batch(
                "CREATE TABLE verses (id INTEGER PRIMARY KEY); INSERT INTO verses VALUES (1);",
            )
            .unwrap();
        }
        let err = BibleDbState::probe_database(&bad_schema_db).unwrap_err();
        assert!(err.contains("schema mismatch"), "unexpected error: {err}");
    }

    #[test]
    fn query_range_handles_single_chapter_and_cross_chapter_ordering() {
        let td = TempDir::new("query");
        let db = td.path.join("bibles.sqlite");
        create_sample_db(
            &db,
            &[
                ("kjv", "Gen", 1, 30, 0, "v1:30"),
                ("kjv", "Gen", 1, 31, 0, "v1:31"),
                ("kjv", "Gen", 2, 1, 1, "v2:1"),
                ("kjv", "Gen", 2, 2, 0, "v2:2"),
                ("kjv", "Gen", 2, 3, 0, "v2:3"),
                ("kjv", "Gen", 3, 1, 1, "v3:1"),
                ("cuv", "Gen", 1, 31, 0, "cuv 1:31"),
            ],
        );

        let state = BibleDbState::default();
        assert!(state.query_range("kjv", "Gen", 1, 30, 1, 31).is_err());

        state.open(db.clone()).unwrap();
        assert_eq!(state.active_path(), Some(db));

        let single = state.query_range("kjv", "Gen", 2, 1, 2, 2).unwrap();
        assert_eq!(
            single,
            vec![
                VerseRow {
                    chapter: 2,
                    verse: 1,
                    is_paragraph_start: true,
                    text: "v2:1".to_string()
                },
                VerseRow {
                    chapter: 2,
                    verse: 2,
                    is_paragraph_start: false,
                    text: "v2:2".to_string()
                },
            ]
        );

        let cross = state.query_range("kjv", "Gen", 1, 31, 3, 1).unwrap();
        let coords: Vec<(i32, i32)> = cross.iter().map(|r| (r.chapter, r.verse)).collect();
        assert_eq!(coords, vec![(1, 31), (2, 1), (2, 2), (2, 3), (3, 1)]);
    }

    #[test]
    fn close_drops_handle_and_open_switches_database() {
        let td = TempDir::new("switch");
        let db1 = td.path.join("v1.sqlite");
        let db2 = td.path.join("v2.sqlite");
        create_sample_db(&db1, &[("kjv", "Ps", 1, 1, 1, "v1 text")]);
        create_sample_db(&db2, &[("kjv", "Ps", 1, 1, 1, "v2 text")]);

        let state = BibleDbState::default();
        state.open(db1.clone()).unwrap();
        assert_eq!(
            state.query_range("kjv", "Ps", 1, 1, 1, 1).unwrap()[0].text,
            "v1 text"
        );

        state.close().unwrap();
        assert_eq!(state.active_path(), None);
        assert!(state.query_range("kjv", "Ps", 1, 1, 1, 1).is_err());

        state.open(db2.clone()).unwrap();
        assert_eq!(state.active_path(), Some(db2));
        assert_eq!(
            state.query_range("kjv", "Ps", 1, 1, 1, 1).unwrap()[0].text,
            "v2 text"
        );
    }
}
