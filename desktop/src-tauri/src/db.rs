use std::collections::{HashMap, HashSet};
use std::path::Path;

use chrono::{DateTime, Duration, Local, NaiveDate, Utc};
use rusqlite::{params, Connection, OptionalExtension};

use crate::error::{AppError, AppResult};
use crate::models::{ActivityDay, Analytics, RunRecord, TopScript};

pub struct Database {
    conn: Connection,
}

impl Database {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS favorites (
                path TEXT PRIMARY KEY,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS locks (
                path TEXT PRIMARY KEY,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                target TEXT NOT NULL,
                title TEXT NOT NULL,
                command TEXT NOT NULL,
                args TEXT NOT NULL,
                started_at TEXT NOT NULL,
                finished_at TEXT NOT NULL,
                duration_ms INTEGER NOT NULL,
                exit_code INTEGER,
                status TEXT NOT NULL,
                output TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_runs_started_at ON runs(started_at DESC);
            CREATE INDEX IF NOT EXISTS idx_runs_target ON runs(target);
            ",
        )?;
        Ok(Self { conn })
    }

    pub fn get_setting(&self, key: &str) -> AppResult<Option<String>> {
        let value = self
            .conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        Ok(value)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> AppResult<()> {
        self.conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn favorites(&self) -> AppResult<HashSet<String>> {
        let mut stmt = self.conn.prepare("SELECT path FROM favorites")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        let mut set = HashSet::new();
        for row in rows {
            set.insert(row?);
        }
        Ok(set)
    }

    pub fn locked_paths(&self) -> AppResult<HashMap<String, String>> {
        let mut stmt = self.conn.prepare("SELECT path, password_hash FROM locks")?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut map = HashMap::new();
        for row in rows {
            let (path, hash) = row?;
            map.insert(path, hash);
        }
        Ok(map)
    }

    pub fn lock_hash(&self, path: &str) -> AppResult<Option<String>> {
        let value = self
            .conn
            .query_row(
                "SELECT password_hash FROM locks WHERE path = ?1",
                params![path],
                |row| row.get::<_, String>(0),
            )
            .optional()?;
        Ok(value)
    }

    pub fn set_favorite(&self, path: &str, favorite: bool) -> AppResult<()> {
        if favorite {
            self.conn.execute(
                "INSERT OR IGNORE INTO favorites (path, created_at) VALUES (?1, ?2)",
                params![path, Utc::now().to_rfc3339()],
            )?;
        } else {
            self.conn
                .execute("DELETE FROM favorites WHERE path = ?1", params![path])?;
        }
        Ok(())
    }

    pub fn set_lock(&self, path: &str, password_hash: &str) -> AppResult<()> {
        self.conn.execute(
            "INSERT INTO locks (path, password_hash, created_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(path) DO UPDATE SET password_hash = excluded.password_hash, created_at = excluded.created_at",
            params![path, password_hash, Utc::now().to_rfc3339()],
        )?;
        Ok(())
    }

    pub fn remove_lock(&self, path: &str) -> AppResult<()> {
        self.conn
            .execute("DELETE FROM locks WHERE path = ?1", params![path])?;
        Ok(())
    }

    pub fn delete_script_metadata(&self, path: &str) -> AppResult<()> {
        self.conn
            .execute("DELETE FROM favorites WHERE path = ?1", params![path])?;
        self.conn
            .execute("DELETE FROM locks WHERE path = ?1", params![path])?;
        Ok(())
    }

    pub fn rename_script_metadata(&self, old_path: &str, new_path: &str) -> AppResult<()> {
        self.conn.execute(
            "UPDATE favorites SET path = ?2 WHERE path = ?1",
            params![old_path, new_path],
        )?;
        self.conn.execute(
            "UPDATE locks SET path = ?2 WHERE path = ?1",
            params![old_path, new_path],
        )?;
        self.conn.execute(
            "UPDATE runs SET target = ?2, title = ?2 WHERE kind = 'script' AND target = ?1",
            params![old_path, new_path],
        )?;
        Ok(())
    }

    pub fn insert_run(&self, run: &RunRecord) -> AppResult<()> {
        let args_json = serde_json::to_string(&run.args).unwrap_or_else(|_| "[]".to_string());
        self.conn.execute(
            "INSERT OR REPLACE INTO runs
             (id, kind, target, title, command, args, started_at, finished_at, duration_ms, exit_code, status, output)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                run.id,
                run.kind,
                run.target,
                run.title,
                run.command,
                args_json,
                run.started_at,
                run.finished_at,
                run.duration_ms as i64,
                run.exit_code,
                run.status,
                run.output,
            ],
        )?;
        Ok(())
    }

    pub fn list_runs(&self, limit: u32) -> AppResult<Vec<RunRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, kind, target, title, command, args, started_at, finished_at,
                    duration_ms, exit_code, status, output
             FROM runs
             ORDER BY started_at DESC
             LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], row_to_run)?;
        let mut runs = Vec::new();
        for row in rows {
            runs.push(row?);
        }
        Ok(runs)
    }

    pub fn clear_runs(&self) -> AppResult<u32> {
        let count = self.conn.execute("DELETE FROM runs", [])? as u32;
        Ok(count)
    }

    pub fn analytics(&self) -> AppResult<Analytics> {
        let runs = self.list_runs(100_000)?;
        Ok(compute_analytics(&runs))
    }
}

fn row_to_run(row: &rusqlite::Row<'_>) -> rusqlite::Result<RunRecord> {
    let args_json: String = row.get(5)?;
    let duration_ms: i64 = row.get(8)?;
    Ok(RunRecord {
        id: row.get(0)?,
        kind: row.get(1)?,
        target: row.get(2)?,
        title: row.get(3)?,
        command: row.get(4)?,
        args: serde_json::from_str(&args_json).unwrap_or_default(),
        started_at: row.get(6)?,
        finished_at: row.get(7)?,
        duration_ms: duration_ms.max(0) as u64,
        exit_code: row.get(9)?,
        status: row.get(10)?,
        output: row.get(11)?,
    })
}

fn run_local_date(run: &RunRecord) -> Option<NaiveDate> {
    DateTime::parse_from_rfc3339(&run.started_at)
        .ok()
        .map(|dt| dt.with_timezone(&Local).date_naive())
}

pub fn compute_analytics(runs: &[RunRecord]) -> Analytics {
    let total_runs = runs.len() as u32;
    let success_count = runs.iter().filter(|r| r.status == "success").count() as u32;
    let failed_runs = runs.iter().filter(|r| r.status == "failed").count() as u32;
    let success_rate = if total_runs == 0 {
        0.0
    } else {
        (success_count as f64 / total_runs as f64) * 100.0
    };
    let avg_duration_ms = if total_runs == 0 {
        0
    } else {
        runs.iter().map(|r| r.duration_ms).sum::<u64>() / total_runs as u64
    };

    let mut scripts: HashSet<&str> = HashSet::new();
    for run in runs {
        if run.kind == "script" {
            scripts.insert(run.target.as_str());
        }
    }

    // Activity for the last 30 calendar days, oldest first.
    let today = Local::now().date_naive();
    let mut by_day: HashMap<NaiveDate, (u32, u32, u32)> = HashMap::new();
    for run in runs {
        if let Some(day) = run_local_date(run) {
            if day >= today - Duration::days(29) && day <= today {
                let entry = by_day.entry(day).or_insert((0, 0, 0));
                entry.0 += 1;
                match run.status.as_str() {
                    "success" => entry.1 += 1,
                    "failed" => entry.2 += 1,
                    _ => {}
                }
            }
        }
    }
    let mut activity = Vec::with_capacity(30);
    for offset in (0..30).rev() {
        let day = today - Duration::days(offset);
        let (count, success, failed) = by_day.get(&day).copied().unwrap_or((0, 0, 0));
        activity.push(ActivityDay {
            date: day.format("%Y-%m-%d").to_string(),
            count,
            success,
            failed,
        });
    }

    // Consecutive active days ending today (or yesterday if today is still quiet).
    let active_days_set: HashSet<NaiveDate> =
        runs.iter().filter_map(run_local_date).collect();
    let mut current_streak = 0u32;
    let mut cursor = if active_days_set.contains(&today) {
        today
    } else {
        today - Duration::days(1)
    };
    while active_days_set.contains(&cursor) {
        current_streak += 1;
        cursor -= Duration::days(1);
    }

    // Aggregate script performance.
    struct Agg {
        title: String,
        runs: u32,
        success: u32,
        total_ms: u64,
    }
    let mut script_aggs: HashMap<&str, Agg> = HashMap::new();
    for run in runs.iter().filter(|r| r.kind == "script") {
        let entry = script_aggs.entry(run.target.as_str()).or_insert_with(|| Agg {
            title: run.title.clone(),
            runs: 0,
            success: 0,
            total_ms: 0,
        });
        entry.title = run.title.clone();
        entry.runs += 1;
        if run.status == "success" {
            entry.success += 1;
        }
        entry.total_ms += run.duration_ms;
    }
    let mut top_scripts: Vec<TopScript> = script_aggs
        .into_iter()
        .map(|(path, agg)| TopScript {
            path: path.to_string(),
            title: agg.title,
            runs: agg.runs,
            success_rate: if agg.runs == 0 {
                0.0
            } else {
                (agg.success as f64 / agg.runs as f64) * 100.0
            },
            avg_duration_ms: if agg.runs == 0 {
                0
            } else {
                agg.total_ms / agg.runs as u64
            },
        })
        .collect();
    top_scripts.sort_by(|a, b| b.runs.cmp(&a.runs).then(a.title.cmp(&b.title)));
    top_scripts.truncate(6);

    Analytics {
        total_runs,
        success_rate,
        avg_duration_ms,
        failed_runs,
        scripts_run: scripts.len() as u32,
        active_days: active_days_set.len() as u32,
        current_streak,
        activity,
        top_scripts,
    }
}

#[allow(dead_code)]
pub fn ensure_dir_for_db(path: &Path) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(AppError::from)?;
    }
    Ok(())
}
