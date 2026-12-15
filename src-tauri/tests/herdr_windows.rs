//! Windows only: Toko finds hc.exe, accepts its Windows path and runs it without a console window. CI runs these
//! tests on windows-latest (tests/herdr.rs needs a POSIX shell).
#![cfg(windows)]

use std::path::PathBuf;

use toko_lib::herdr::{check_target, exec, find_program, herdr_locate_hc, HerdrTarget, Jobs};

fn hc_target(program: &str) -> HerdrTarget {
    HerdrTarget { ssh_target: None, program: program.to_string(), kind: Some("hc".to_string()), machine: None }
}

/// Puts hc.exe in the folder: a copy of whoami.exe, a console program of each Windows.
fn put_hc(dir: &PathBuf) {
    std::fs::create_dir_all(dir).unwrap();
    let whoami = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32").join("whoami.exe");
    std::fs::copy(whoami, dir.join("hc.exe")).unwrap();
}

#[tokio::test]
async fn hc_exe_is_found_accepted_and_run() {
    let dir = std::env::temp_dir().join(format!("toko-hc-run-{}", std::process::id()));
    put_hc(&dir);
    let found = find_program(std::slice::from_ref(&dir), &["hc", "herdr-core"]).unwrap();
    assert_eq!(found, dir.join("hc.exe").to_string_lossy());
    assert!(check_target(&hc_target(&found)).unwrap(), "{found} must be an hc program");
    let output = exec(&Jobs::default(), hc_target(&found), vec![], 10000, None, None, None, None).await.unwrap();
    assert_eq!(output.code, 0, "{}", output.stderr);
    assert!(!output.stdout.trim().is_empty());
}

#[test]
fn hc_is_found_in_the_install_folder_of_herdr_2() {
    let local = std::env::temp_dir().join(format!("toko-hc-local-{}", std::process::id()));
    let install = local.join("Programs").join("herdr-core");
    put_hc(&install);
    // The installer adds this folder to the user PATH, but Toko keeps the PATH of its start.
    std::env::set_var("LOCALAPPDATA", &local);
    assert_eq!(herdr_locate_hc(), Some(install.join("hc.exe").to_string_lossy().into_owned()));
}
