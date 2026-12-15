use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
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
pub struct BibleDbState {
    inner: Mutex<Option<DbHandle>>,
}

impl Default for BibleDbState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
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

    #[allow(dead_code)]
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
