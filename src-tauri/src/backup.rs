//! The daily copy of toko.db in `<app config folder>/backups`. The webview runs `VACUUM INTO` on the temporary
//! file of `backup_begin` (the database pool is in the webview), then `backup_end` renames the file and removes
//! the old copies. Only the files named `toko-YYYY-MM-DD.db` are ever removed.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use serde::Serialize;
use tauri::{AppHandle, Manager};

const KEEP: usize = 7;

#[derive(Serialize)]
pub struct BackupStatus {
    folder: String,
    /// The date of the most recent copy, `YYYY-MM-DD`.
    latest: Option<String>,
}

/// The date of a backup file name `toko-YYYY-MM-DD.db`, or None for any other name.
fn backup_date(name: &str) -> Option<&str> {
    let date = name.strip_prefix("toko-")?.strip_suffix(".db")?;
    let valid = date.len() == 10
        && date.bytes().enumerate().all(|(index, byte)| {
            if index == 4 || index == 7 {
                byte == b'-'
            } else {
                byte.is_ascii_digit()
            }
        });
    valid.then_some(date)
}

/// The backup files to remove: all except the `keep` most recent. A name out of the pattern is never in the list.
pub fn backups_to_delete(names: &[String], keep: usize) -> Vec<String> {
    let mut backups: Vec<&String> = names.iter().filter(|name| backup_date(name).is_some()).collect();
    // Same prefix and fixed width: the name order is the date order.
    backups.sort_unstable_by(|a, b| b.cmp(a));
    backups.into_iter().skip(keep).cloned().collect()
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = app.path().app_config_dir().map_err(|error| error.to_string())?.join("backups");
    fs::create_dir_all(&folder).map_err(|error| format!("Cannot create {}: {error}", folder.display()))?;
    Ok(folder)
}

fn file_names(folder: &Path) -> Result<Vec<String>, String> {
    let entries = fs::read_dir(folder).map_err(|error| format!("Cannot read {}: {error}", folder.display()))?;
    Ok(entries
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect())
}

fn status(folder: &Path) -> Result<BackupStatus, String> {
    let names = file_names(folder)?;
    let latest = names.iter().filter_map(|name| backup_date(name)).max().map(str::to_owned);
    Ok(BackupStatus { folder: folder.display().to_string(), latest })
}

/// The copy of `date` and its temporary file. Err when `date` is not `YYYY-MM-DD`.
fn paths(folder: &Path, date: &str) -> Result<(PathBuf, PathBuf), String> {
    let name = format!("toko-{date}.db");
    if backup_date(&name).is_none() {
        return Err(format!("Bad backup date: {date}"));
    }
    Ok((folder.join(&name), folder.join(format!("{name}.tmp"))))
}

#[tauri::command]
pub fn backup_status(app: AppHandle) -> Result<BackupStatus, String> {
    status(&folder(&app)?)
}

/// The path of the temporary file for the copy of `date`. A file left by a failed copy is removed first:
/// VACUUM INTO does not write over a file.
#[tauri::command]
pub fn backup_begin(app: AppHandle, date: String) -> Result<String, String> {
    let (_, temp) = paths(&folder(&app)?, &date)?;
    match fs::remove_file(&temp) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => {
            return Err(format!("Cannot remove {}: {error}", temp.display()))
        }
        _ => {}
    }
    temp.into_os_string().into_string().map_err(|_| "The backup folder path is not UTF-8.".to_owned())
}

/// Renames the temporary file to the copy of `date`, then removes the old copies.
#[tauri::command]
pub fn backup_end(app: AppHandle, date: String) -> Result<BackupStatus, String> {
    let folder = folder(&app)?;
    let (target, temp) = paths(&folder, &date)?;
    fs::rename(&temp, &target).map_err(|error| format!("Cannot rename {}: {error}", temp.display()))?;
    for name in backups_to_delete(&file_names(&folder)?, KEEP) {
        if let Err(error) = fs::remove_file(folder.join(&name)) {
            eprintln!("Toko: the old backup {name} could not be removed: {error}");
        }
    }
    status(&folder)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(list: &[&str]) -> Vec<String> {
        list.iter().map(|name| name.to_string()).collect()
    }

    #[test]
    fn keeps_the_seven_most_recent_copies() {
        let list = names(&[
            "toko-2026-11-20.db",
            "toko-2026-11-28.db",
            "toko-2026-11-21.db",
            "toko-2026-11-22.db",
            "toko-2026-11-27.db",
            "toko-2026-11-23.db",
            "toko-2026-11-26.db",
            "toko-2026-11-24.db",
            "toko-2026-11-25.db",
        ]);
        assert_eq!(backups_to_delete(&list, 7), names(&["toko-2026-11-21.db", "toko-2026-11-20.db"]));
        assert!(backups_to_delete(&list[..7], 7).is_empty());
    }

    #[test]
    fn never_removes_a_name_out_of_the_pattern() {
        let list = names(&[
            "toko.db",
            "toko-2026-11-01.db.tmp",
            "toko-2026-1-01.db",
            "toko-2026-11-0a.db",
            "toko-2026-11-01-copy.db",
            "notes.txt",
            "toko-2026-11-01.db",
        ]);
        assert_eq!(backups_to_delete(&list, 0), names(&["toko-2026-11-01.db"]));
    }

    /// The webview runs this statement through tauri-plugin-sql, which uses sqlx.
    #[tokio::test]
    async fn vacuum_into_a_bound_path_copies_the_wal_content() {
        use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
        let dir = std::env::temp_dir().join(format!("toko-backup-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let options = SqliteConnectOptions::new()
            .filename(dir.join("toko.db"))
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal);
        let pool = SqlitePoolOptions::new().connect_with(options).await.unwrap();
        sqlx::raw_sql("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('a');").execute(&pool).await.unwrap();
        let copy = dir.join("toko-2026-11-29.db.tmp");
        sqlx::query("VACUUM INTO $1").bind(copy.to_str().unwrap()).execute(&pool).await.unwrap();
        let copied = SqlitePoolOptions::new().connect_with(SqliteConnectOptions::new().filename(&copy)).await.unwrap();
        let (value,): (String,) = sqlx::query_as("SELECT v FROM t").fetch_one(&copied).await.unwrap();
        assert_eq!(value, "a");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_bad_date() {
        assert!(paths(Path::new("/tmp"), "../x").is_err());
        assert!(paths(Path::new("/tmp"), "2026-11-29").is_ok());
    }
}
