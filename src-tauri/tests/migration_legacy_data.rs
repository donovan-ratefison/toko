//! Integration test: the first launch copies the data of Prompt Forger into the Toko folders.

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};

use toko_lib::copy_legacy_data;

static COUNTER: AtomicU32 = AtomicU32::new(0);

/// Unique temporary root for one test: process id plus a counter.
fn temp_root(name: &str) -> PathBuf {
    let count = COUNTER.fetch_add(1, Ordering::SeqCst);
    std::env::temp_dir().join(format!(
        "toko-migration-{}-{count}-{name}",
        std::process::id()
    ))
}

#[test]
fn copies_the_database_and_the_data_folder_once() {
    let root = temp_root("copy");
    let old_config = root.join("old-config");
    let new_config = root.join("new-config");
    let old_data = root.join("old-data");
    let new_data = root.join("new-data");
    fs::create_dir_all(&old_config).unwrap();
    fs::create_dir_all(old_data.join("sub")).unwrap();
    fs::write(old_config.join("prompt-forger.db"), "db").unwrap();
    fs::write(old_config.join("prompt-forger.db-wal"), "wal").unwrap();
    fs::write(old_config.join("prompt-forger.db-shm"), "shm").unwrap();
    fs::write(old_data.join("sub").join("file"), "data").unwrap();

    let copied = copy_legacy_data(&old_config, &new_config, &old_data, &new_data).unwrap();
    assert!(copied);
    assert_eq!(
        fs::read_to_string(new_config.join("toko.db")).unwrap(),
        "db"
    );
    assert_eq!(
        fs::read_to_string(new_config.join("toko.db-wal")).unwrap(),
        "wal"
    );
    assert_eq!(
        fs::read_to_string(new_config.join("toko.db-shm")).unwrap(),
        "shm"
    );
    assert_eq!(
        fs::read_to_string(new_data.join("sub").join("file")).unwrap(),
        "data"
    );
    // Never moves or deletes: the old folders stay as a backup.
    assert!(old_config.join("prompt-forger.db").exists());
    assert!(old_config.join("prompt-forger.db-wal").exists());
    assert!(old_config.join("prompt-forger.db-shm").exists());
    assert!(old_data.join("sub").join("file").exists());

    // A second call does nothing: the Toko database already exists, its content stays.
    fs::write(new_config.join("toko.db"), "changed").unwrap();
    let again = copy_legacy_data(&old_config, &new_config, &old_data, &new_data).unwrap();
    assert!(!again);
    assert_eq!(
        fs::read_to_string(new_config.join("toko.db")).unwrap(),
        "changed"
    );

    fs::remove_dir_all(&root).unwrap();
}

#[test]
fn does_nothing_without_an_old_database() {
    let root = temp_root("empty");
    let old_config = root.join("old-config");
    let new_config = root.join("new-config");
    fs::create_dir_all(&old_config).unwrap();

    let copied = copy_legacy_data(
        &old_config,
        &new_config,
        &root.join("old-data"),
        &root.join("new-data"),
    )
    .unwrap();
    assert!(!copied);
    assert!(!new_config.exists());
    assert!(!root.join("new-data").exists());

    fs::remove_dir_all(&root).unwrap();
}
