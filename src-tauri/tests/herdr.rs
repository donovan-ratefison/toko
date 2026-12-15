//! Tests for the Herdr commands: POSIX quoting (the security boundary over SSH), SSH targets and local runs.

use std::path::PathBuf;
use std::process::Command;
use std::sync::OnceLock;
use std::time::Duration;

use toko_lib::herdr::{
    after_marker, cache_file_parts, check_target, clean_local, exec, expand_home, find_program,
    herdr_clean_cache, herdr_read_file, herdr_start_server, herdr_write_file, host_command,
    inbox_finish, inbox_take, local_hostname, quote_posix, read_local, remote_clean_command,
    remote_command, remote_read_command, remote_write_command, valid_hc_program, valid_herdr_app_program, valid_machine,
    valid_direct_program, valid_program, valid_ssh_target, working_folder, write_local, HerdrTarget, InboxFile, Jobs, INBOX_MAX_BYTES,
};

fn strings(values: &[&str]) -> Vec<String> {
    values.iter().map(|value| value.to_string()).collect()
}

#[test]
fn quote_posix_keeps_each_character_literal() {
    assert_eq!(quote_posix("a b"), "'a b'");
    assert_eq!(quote_posix("it's"), r"'it'\''s'");
    assert_eq!(quote_posix("$HOME"), "'$HOME'");
    assert_eq!(quote_posix("`x`"), "'`x`'");
    assert_eq!(quote_posix("a\nb"), "'a\nb'");
    assert_eq!(quote_posix(""), "''");
}

#[test]
fn remote_command_quotes_the_program_and_each_argument() {
    assert_eq!(
        remote_command("herdr", &strings(&["api", "snapshot"])),
        "'herdr' 'api' 'snapshot'"
    );
    assert_eq!(
        remote_command("~/.local/bin/herdr", &strings(&["it's"])),
        r#""$HOME"/'.local/bin/herdr' 'it'\''s'"#
    );
}

#[test]
fn the_shell_gets_back_the_exact_arguments() {
    let args = strings(&[
        "%s\n",
        "agent",
        "prompt",
        "w1:p1",
        "it's $HOME `x`\nline2",
        "a;b|c&&d",
    ]);
    // HOME=/usr: the program ~/bin/printf is /usr/bin/printf.
    let output = Command::new("sh")
        .arg("-c")
        .arg(remote_command("~/bin/printf", &args))
        .env("HOME", "/usr")
        .output()
        .expect("sh runs");
    assert!(output.status.success());
    assert_eq!(
        String::from_utf8(output.stdout).unwrap(),
        "agent\nprompt\nw1:p1\nit's $HOME `x`\nline2\na;b|c&&d\n"
    );
}

#[test]
fn expand_home_replaces_a_leading_tilde_only() {
    assert_eq!(
        expand_home("~/.local/bin/herdr", Some("/home/me")),
        "/home/me/.local/bin/herdr"
    );
    assert_eq!(
        expand_home("~/.local/bin/herdr", Some("/home/me/")),
        "/home/me/.local/bin/herdr"
    );
    assert_eq!(
        expand_home("~/.local/bin/herdr", None),
        "~/.local/bin/herdr"
    );
    assert_eq!(expand_home("herdr", Some("/home/me")), "herdr");
    assert_eq!(
        expand_home("/opt/a~/herdr", Some("/home/me")),
        "/opt/a~/herdr"
    );
}

#[test]
fn valid_ssh_target_accepts_destinations_only() {
    for good in [
        "atlas",
        "me@atlas.example",
        "me@[::1]",
        "host-1.lan",
        "10.0.0.2",
    ] {
        assert!(valid_ssh_target(good), "{good} must be valid");
    }
    for bad in ["-oProxyCommand=x", "a b", "a;b", "", "a$(x)", "a\nb", "a'b"] {
        assert!(!valid_ssh_target(bad), "{bad:?} must be invalid");
    }
}

#[test]
fn valid_program_accepts_the_herdr_program_only() {
    for good in ["herdr", "/usr/local/bin/herdr", "~/.local/bin/herdr"] {
        assert!(valid_program(good), "{good} must be valid");
    }
    for bad in [
        "/bin/sh",
        "herdr2",
        "herdr/x",
        "",
        "/usr/bin/herdr/",
        "hc",
        "herdr-core",
    ] {
        assert!(!valid_program(bad), "{bad:?} must be invalid");
    }
}

#[test]
fn valid_herdr_app_program_accepts_herdr_app_only() {
    for good in ["herdr-app", "/home/me/.local/bin/herdr-app"] {
        assert!(valid_herdr_app_program(good), "{good} must be valid");
    }
    for bad in ["hc", "herdr", "herdr-app2", "herdr-app/x", ""] {
        assert!(!valid_herdr_app_program(bad), "{bad:?} must be invalid");
    }
}

#[test]
fn valid_hc_program_accepts_hc_and_herdr_core_only() {
    for good in [
        "hc",
        "herdr-core",
        "/usr/local/bin/hc",
        "~/.cargo/bin/herdr-core",
    ] {
        assert!(valid_hc_program(good), "{good} must be valid");
    }
    for bad in ["herdr", "/bin/sh", "hc2", "hc/x", "", "/usr/bin/hc/"] {
        assert!(!valid_hc_program(bad), "{bad:?} must be invalid");
    }
}

#[test]
fn the_programs_accept_a_windows_path() {
    for good in [r"C:\Users\me\AppData\Local\Programs\herdr-core\hc.exe", r"D:\tools\herdr-core.EXE", "hc.exe"] {
        assert!(valid_hc_program(good), "{good} must be valid");
    }
    for bad in [r"C:\tools\hc2.exe", r"C:\tools\hc.exe\", r"C:\hc.exe.bak", r"C:\tools\cmd.exe", ".exe"] {
        assert!(!valid_hc_program(bad), "{bad:?} must be invalid");
    }
    assert!(valid_herdr_app_program(r"C:\x\herdr-app.exe"));
    assert!(valid_program(r"C:\x\herdr.exe"));
    assert!(valid_direct_program(r"C:\Users\me\.local\bin\claude.exe"));
}

#[test]
fn valid_machine_accepts_hc_machine_names_only() {
    let longest = "a".repeat(64);
    for good in ["tower", "a.b_c-1", "9", longest.as_str()] {
        assert!(valid_machine(good), "{good} must be valid");
    }
    let too_long = "a".repeat(65);
    for bad in [
        "",
        "-x",
        ".x",
        "a b",
        "tower/t7",
        "a;b",
        "\u{e9}t\u{e9}",
        too_long.as_str(),
    ] {
        assert!(!valid_machine(bad), "{bad:?} must be invalid");
    }
}

fn hc(program: &str, machine: Option<&str>) -> HerdrTarget {
    HerdrTarget {
        ssh_target: None,
        program: program.to_string(),
        kind: Some("hc".into()),
        machine: machine.map(str::to_string),
    }
}

#[test]
fn check_target_checks_the_program_of_each_kind() {
    assert_eq!(check_target(&local("/usr/local/bin/herdr")), Ok(false));
    let herdr = HerdrTarget {
        kind: Some("herdr".into()),
        ..local("herdr")
    };
    assert_eq!(check_target(&herdr), Ok(false));
    assert_eq!(
        check_target(&local("hc")).unwrap_err(),
        "invalid-program: hc is not the herdr program"
    );
    for good in ["hc", "/usr/local/bin/herdr-core", "~/.local/bin/hc"] {
        assert_eq!(check_target(&hc(good, None)), Ok(true), "{good}");
    }
    assert_eq!(check_target(&hc("hc", Some("tower"))), Ok(true));
    assert_eq!(
        check_target(&hc("/usr/local/bin/herdr", None)).unwrap_err(),
        "invalid-program: /usr/local/bin/herdr is not the hc program"
    );
    let other = HerdrTarget {
        kind: Some("herdr3".into()),
        ..local("herdr")
    };
    assert!(check_target(&other)
        .unwrap_err()
        .starts_with("invalid-target: "));
}

#[test]
fn check_target_refuses_an_hc_target_with_ssh_or_a_bad_machine() {
    let over_ssh = HerdrTarget {
        ssh_target: Some("atlas".into()),
        ..hc("hc", None)
    };
    assert!(check_target(&over_ssh)
        .unwrap_err()
        .starts_with("invalid-target: "));
    for bad in ["", "-oProxyCommand=x", "tower/t7", "a b"] {
        assert!(
            check_target(&hc("hc", Some(bad)))
                .unwrap_err()
                .starts_with("invalid-target: "),
            "{bad:?}"
        );
    }
}

fn args_of(command: &tokio::process::Command) -> Vec<String> {
    command
        .as_std()
        .get_args()
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect()
}

#[test]
fn host_command_runs_the_script_with_hc_exec_on_the_machine() {
    let script = remote_write_command("s1", "a.png");
    let command = host_command(
        &hc("/usr/local/bin/hc", Some("tower")),
        script.clone(),
        false,
    )
    .unwrap()
    .expect("an hc machine is remote");
    assert_eq!(command.as_std().get_program(), "/usr/local/bin/hc");
    assert_eq!(
        args_of(&command),
        [
            "exec",
            "--on",
            "tower",
            "-i",
            "--",
            "sh",
            "-c",
            script.as_str()
        ]
    );
    // ssh_in_sh does not change hc: the script is always one argument of sh -c.
    let read = host_command(&hc("hc", Some("tower")), "true".into(), true)
        .unwrap()
        .unwrap();
    assert_eq!(args_of(&read).last().unwrap(), "true");
    assert!(host_command(&hc("hc", None), script.clone(), false)
        .unwrap()
        .is_none());
    assert!(host_command(&local("herdr"), script, false)
        .unwrap()
        .is_none());
}

#[test]
fn host_command_keeps_the_ssh_command_line() {
    let atlas = HerdrTarget {
        ssh_target: Some("atlas".into()),
        ..local("herdr")
    };
    let write = host_command(&atlas, "a && b".into(), false)
        .unwrap()
        .unwrap();
    assert_eq!(write.as_std().get_program(), "ssh");
    assert_eq!(
        args_of(&write),
        [
            "-o",
            "BatchMode=yes",
            "-o",
            "ConnectTimeout=5",
            "-o",
            "ServerAliveInterval=15",
            "-T",
            "--",
            "atlas",
            "a && b"
        ]
    );
    let read = host_command(&atlas, "a && b".into(), true)
        .unwrap()
        .unwrap();
    assert_eq!(args_of(&read).last().unwrap(), "sh -c 'a && b'");
}

#[test]
fn find_program_takes_the_first_folder_then_the_first_name() {
    let root = temp_home("locate");
    let (empty, core, both) = (root.join("empty"), root.join("core"), root.join("both"));
    for dir in [&empty, &core, &both] {
        std::fs::create_dir_all(dir).unwrap();
    }
    // A folder named hc is not a program.
    std::fs::create_dir_all(empty.join("hc")).unwrap();
    std::fs::write(core.join("herdr-core"), "").unwrap();
    std::fs::write(both.join("herdr-core"), "").unwrap();
    std::fs::write(both.join("hc"), "").unwrap();
    let names = ["hc", "herdr-core"];
    assert_eq!(
        find_program(&[empty.clone(), core.clone(), both.clone()], &names),
        Some(core.join("herdr-core").to_string_lossy().into_owned())
    );
    assert_eq!(
        find_program(&[empty.clone(), both.clone()], &names),
        Some(both.join("hc").to_string_lossy().into_owned())
    );
    assert_eq!(find_program(&[empty, core], &["herdr"]), None);
}

fn local(program: &str) -> HerdrTarget {
    HerdrTarget {
        ssh_target: None,
        program: program.to_string(),
        kind: None,
        machine: None,
    }
}

/// Programs named herdr, hc, claude and pi that are /bin/sh (symbolic links): the tests run "herdr -c <script> ...".
/// A link, not a copied file: no write handle, so no "text file busy" when a test runs it.
fn sh_as(name: &str) -> String {
    static DIR: OnceLock<PathBuf> = OnceLock::new();
    let dir = DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("toko-herdr-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["herdr", "hc", "claude", "pi"] {
            let link = dir.join(name);
            let _ = std::fs::remove_file(&link);
            std::os::unix::fs::symlink("/bin/sh", &link).unwrap();
        }
        dir
    });
    dir.join(name).to_string_lossy().into_owned()
}

fn sh_as_herdr() -> String {
    sh_as("herdr")
}

#[tokio::test]
async fn exec_runs_a_local_program_without_a_shell() {
    let jobs = Jobs::default();
    let script = r#"printf '%s|' "$@""#;
    let output = exec(
        &jobs,
        local(&sh_as_herdr()),
        strings(&["-c", script, "herdr", "$HOME", "a b"]),
        5000,
        None,
        None,
        None,
        None,
    )
    .await
    .unwrap();
    assert_eq!(output.code, 0);
    assert_eq!(output.stdout, "$HOME|a b|");
    let failed = exec(
        &jobs,
        local(&sh_as_herdr()),
        strings(&["-c", "exit 1"]),
        5000,
        None,
        None,
        None,
        None,
    )
    .await
    .unwrap();
    assert_eq!(failed.code, 1);
}

#[tokio::test]
async fn exec_reports_the_error_kinds() {
    let jobs = Jobs::default();
    let missing = exec(
        &jobs,
        local("/toko-no-such-dir/herdr"),
        vec![],
        5000,
        None,
        None,
        None,
        None,
    )
    .await;
    assert!(missing.unwrap_err().starts_with("program-not-found: "));
    let late = exec(
        &jobs,
        local(&sh_as_herdr()),
        strings(&["-c", "sleep 5"]),
        100,
        None,
        None,
        None,
        None,
    )
    .await;
    assert!(late.unwrap_err().starts_with("timeout: "));
    let target = HerdrTarget {
        ssh_target: Some("-oProxyCommand=x".into()),
        program: "herdr".into(),
        kind: None,
        machine: None,
    };
    let invalid = exec(&jobs, target, vec![], 5000, None, None, None, None).await;
    assert!(invalid.unwrap_err().starts_with("invalid-target: "));
}

#[tokio::test]
async fn exec_refuses_another_program() {
    let jobs = Jobs::default();
    let shell = exec(
        &jobs,
        local("/bin/sh"),
        strings(&["-c", "echo x"]),
        5000,
        None,
        None,
        None,
        None,
    )
    .await;
    assert_eq!(
        shell.unwrap_err(),
        "invalid-program: /bin/sh is not the herdr program"
    );
    let remote = HerdrTarget {
        ssh_target: Some("atlas".into()),
        program: "herdr2".into(),
        kind: None,
        machine: None,
    };
    let refused = exec(&jobs, remote, vec![], 5000, None, None, None, None).await;
    assert!(refused.unwrap_err().starts_with("invalid-program: "));
    assert_eq!(
        herdr_start_server("/bin/sh".into()).unwrap_err(),
        "invalid-program: /bin/sh is not the herdr program"
    );
    // The hc program is accepted: it is not on this path.
    assert!(herdr_start_server("/toko-no-such-dir/hc".into())
        .unwrap_err()
        .starts_with("program-not-found: "));
}

#[tokio::test]
async fn exec_writes_the_input_then_closes_stdin() {
    let jobs = Jobs::default();
    for target in [local(&sh_as("herdr")), hc(&sh_as("hc"), None)] {
        let output = exec(
            &jobs,
            target,
            strings(&["-c", "cat; echo end"]),
            5000,
            None,
            Some("line 1\n".into()),
            None,
            None,
        )
        .await
        .unwrap();
        assert_eq!(output.stdout, "line 1\nend\n");
    }
    // No input: stdin is empty.
    let empty = exec(
        &jobs,
        hc(&sh_as("hc"), Some("tower")),
        strings(&["-c", "cat; echo end"]),
        5000,
        None,
        None,
        None,
        None,
    )
    .await
    .unwrap();
    assert_eq!(empty.stdout, "end\n");
    // A program that does not read a large input does not block the run.
    let early = exec(
        &jobs,
        local(&sh_as("herdr")),
        strings(&["-c", "exit 4"]),
        5000,
        None,
        Some("x".repeat(1 << 20)),
        None,
        None,
    )
    .await
    .unwrap();
    assert_eq!(early.code, 4);
}

#[tokio::test]
async fn exec_sends_each_line_of_stdout_while_the_program_runs() {
    use std::sync::{Arc, Mutex};
    let jobs = Jobs::default();
    let lines = Arc::new(Mutex::new(Vec::new()));
    let seen = lines.clone();
    let output = exec(
        &jobs,
        local(&sh_as_herdr()),
        strings(&["-c", r#"printf 'a\nb\n\nc'"#]),
        5000,
        None,
        None,
        None,
        Some(Box::new(move |line| seen.lock().unwrap().push(line))),
    )
    .await
    .unwrap();
    // The last line has no newline: it is sent at the end. stdout keeps its newlines.
    assert_eq!(*lines.lock().unwrap(), strings(&["a", "b", "", "c"]));
    assert_eq!(output.stdout, "a\nb\n\nc");
}

#[tokio::test]
async fn cancel_stops_the_job() {
    let jobs = Jobs::default();
    let (result, _) = tokio::join!(
        exec(
            &jobs,
            local(&sh_as_herdr()),
            strings(&["-c", "sleep 5"]),
            10_000,
            Some("job-1".into()),
            None,
            None,
            None
        ),
        async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            jobs.cancel("job-1");
        }
    );
    assert!(result.unwrap_err().starts_with("cancelled: "));
    // An unknown id has no effect.
    jobs.cancel("job-1");
}

/// A new empty folder for one test.
fn temp_home(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("toko-herdr-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn cache_file_parts_accepts_a_send_folder_and_a_file_only() {
    assert_eq!(
        cache_file_parts(".cache/toko/herdr/0f3a-b_c.1/image-1.png"),
        Some(("0f3a-b_c.1", "image-1.png"))
    );
    for bad in [
        ".cache/toko/herdr/../image-1.png",
        ".cache/toko/herdr/send/..",
        ".cache/toko/herdr/./image-1.png",
        ".cache/toko/herdr/-x/image-1.png",
        ".cache/toko/herdr/send/-image.png",
        ".cache/toko/herdr/send/.hidden",
        ".cache/toko/herdr/send/a/b.png",
        ".cache/toko/herdr/send/a b.png",
        ".cache/toko/herdr/send/a'b.png",
        ".cache/toko/herdr/send/$(x).png",
        ".cache/toko/herdr/send/",
        ".cache/toko/herdr/image-1.png",
        ".cache/toko/herdrx/send/image-1.png",
        "/etc/passwd",
        "../.cache/toko/herdr/send/image-1.png",
        "",
    ] {
        assert_eq!(cache_file_parts(bad), None, "{bad:?} must be invalid");
    }
}

#[test]
fn cache_file_parts_accepts_the_mod_inbox() {
    assert_eq!(
        cache_file_parts(".cache/toko/herdr/mod-inbox/my-mod.json"),
        Some(("mod-inbox", "my-mod.json"))
    );
}

#[test]
fn remote_write_command_keeps_home_expandable_and_quotes_the_rest() {
    assert_eq!(
        remote_write_command("s1", "image-1.png"),
        r#"umask 077 && mkdir -p "$HOME"/'.cache/toko/herdr/s1' && base64 -d > "$HOME"/'.cache/toko/herdr/s1'/'image-1.png.part' && mv "$HOME"/'.cache/toko/herdr/s1'/'image-1.png.part' "$HOME"/'.cache/toko/herdr/s1'/'image-1.png' && printf %s "$HOME"/'.cache/toko/herdr/s1'/'image-1.png'"#
    );
}

#[test]
fn the_shell_writes_the_decoded_file_and_prints_its_path() {
    use std::io::Write;
    use std::os::unix::fs::PermissionsExt;
    let home = temp_home("remote");
    let mut child = Command::new("sh")
        .arg("-c")
        .arg(remote_write_command("s1", "image-1.png"))
        .env("HOME", &home)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .expect("sh runs");
    // "aGVsbG8=" is "hello".
    child.stdin.take().unwrap().write_all(b"aGVsbG8=").unwrap();
    let output = child.wait_with_output().unwrap();
    assert!(output.status.success());
    let path = home.join(".cache/toko/herdr/s1/image-1.png");
    assert_eq!(
        String::from_utf8(output.stdout).unwrap(),
        path.to_string_lossy()
    );
    assert_eq!(std::fs::read(&path).unwrap(), b"hello");
    assert!(
        !home.join(".cache/toko/herdr/s1/image-1.png.part").exists(),
        "the part file is renamed"
    );
    let mode = |p: &std::path::Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&path), 0o600);
    assert_eq!(mode(path.parent().unwrap()), 0o700);
}

#[test]
fn write_local_writes_under_the_home_folder() {
    use std::os::unix::fs::PermissionsExt;
    let home = temp_home("local");
    let path = write_local(&home, ".cache/toko/herdr/s2/image-1.gif", "aGVsbG8=").unwrap();
    let expected = home.join(".cache/toko/herdr/s2/image-1.gif");
    assert_eq!(path, expected.to_string_lossy());
    assert_eq!(std::fs::read(&expected).unwrap(), b"hello");
    assert_eq!(
        std::fs::metadata(&expected).unwrap().permissions().mode() & 0o777,
        0o600
    );
    assert!(write_local(&home, ".cache/toko/herdr/../x.png", "aGVsbG8=")
        .unwrap_err()
        .starts_with("invalid-target: "));
    assert!(
        write_local(&home, ".cache/toko/herdr/s2/x.png", "not base64!")
            .unwrap_err()
            .starts_with("write-failed: ")
    );
}

#[tokio::test]
async fn herdr_write_file_refuses_a_bad_target_or_name_before_ssh() {
    let remote = |ssh: &str| HerdrTarget {
        ssh_target: Some(ssh.into()),
        program: "herdr".into(),
        kind: None,
        machine: None,
    };
    let option = herdr_write_file(
        remote("-oProxyCommand=x"),
        ".cache/toko/herdr/s/a.png".into(),
        String::new(),
    )
    .await;
    assert!(option.unwrap_err().starts_with("invalid-target: "));
    let name = herdr_write_file(
        remote("atlas"),
        ".cache/toko/herdr/s/../a.png".into(),
        String::new(),
    )
    .await;
    assert!(name.unwrap_err().starts_with("invalid-target: "));
}

#[test]
fn remote_read_command_keeps_home_expandable_and_quotes_the_rest() {
    assert_eq!(
        remote_read_command("r1", "reply.md", 100),
        r#"sh -c 'f="$HOME"/'\''.cache/toko/herdr/r1'\''/'\''reply.md'\''; [ -f "$f" ] || exit 3; echo TOKO-FILE-BEGIN; head -c 101 "$f"'"#
    );
}

/// Runs the remote command with sh and this home folder, as ssh does with a login shell sh.
fn sh_in(home: &std::path::Path, remote: &str) -> std::process::Output {
    login_shell_in("sh", home, remote, b"").unwrap()
}

/// Runs the remote command with this login shell, this home folder and this standard input. Shell not installed:
/// None.
fn login_shell_in(
    shell: &str,
    home: &std::path::Path,
    remote: &str,
    input: &[u8],
) -> Option<std::process::Output> {
    use std::io::Write;
    let mut command = Command::new(shell);
    if shell == "fish" {
        command.arg("--no-config");
    }
    let mut child = command
        .arg("-c")
        .arg(remote)
        .env("HOME", home)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .ok()?;
    child.stdin.take().unwrap().write_all(input).unwrap();
    Some(child.wait_with_output().unwrap())
}

/// sh, and fish when it is installed (a login shell without the POSIX syntax).
const LOGIN_SHELLS: [&str; 2] = ["sh", "fish"];

#[test]
fn the_remote_commands_work_with_a_fish_login_shell() {
    for shell in LOGIN_SHELLS {
        let home = temp_home(&format!("login-{shell}"));
        let Some(write) = login_shell_in(
            shell,
            &home,
            &remote_write_command("s1", "reply.md"),
            b"aGVsbG8=",
        ) else {
            continue;
        };
        assert!(write.status.success(), "{shell}: {write:?}");
        let read = login_shell_in(
            shell,
            &home,
            &remote_read_command("s1", "reply.md", 10),
            b"",
        )
        .unwrap();
        assert_eq!(after_marker(&read.stdout), Some(&b"hello"[..]), "{shell}");
        let missing =
            login_shell_in(shell, &home, &remote_read_command("s1", "x.md", 10), b"").unwrap();
        assert_eq!(missing.status.code(), Some(3), "{shell}");
        let clean = login_shell_in(shell, &home, &remote_clean_command(7), b"").unwrap();
        assert!(clean.status.success(), "{shell}: {clean:?}");
    }
}

#[test]
fn after_marker_skips_the_text_of_a_remote_bashrc() {
    let home = temp_home("remote-marker");
    let dir = home.join(".cache/toko/herdr/r1");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("reply.md"), "TOKO-FILE-BEGIN\nreply").unwrap();
    // A .bashrc prints a line before the command.
    let remote = format!(
        "echo Welcome to atlas; {}",
        remote_read_command("r1", "reply.md", 100)
    );
    let output = sh_in(&home, &remote);
    // The first marker only: the same text in the file stays in the file.
    assert_eq!(
        after_marker(&output.stdout),
        Some(&b"TOKO-FILE-BEGIN\nreply"[..])
    );
    assert_eq!(after_marker(b"Welcome\nreply"), None);
    assert_eq!(after_marker(b"TOKO-FILE-BEGIN\n"), Some(&b""[..]));
}

#[test]
fn the_shell_reads_the_file_or_exits_with_3() {
    let home = temp_home("remote-read");
    assert_eq!(
        sh_in(&home, &remote_read_command("r1", "reply.md", 4))
            .status
            .code(),
        Some(3)
    );
    let dir = home.join(".cache/toko/herdr/r1");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("reply.md"), "hello world").unwrap();
    let output = sh_in(&home, &remote_read_command("r1", "reply.md", 4));
    assert!(output.status.success());
    // One byte more than the limit, after the marker: the command sees that the file is too large.
    assert_eq!(output.stdout, b"TOKO-FILE-BEGIN\nhello");
}

#[test]
fn read_local_reads_a_small_utf8_file_only() {
    let home = temp_home("read");
    let name = ".cache/toko/herdr/r2/reply.md";
    assert_eq!(read_local(&home, name, 100), Ok(None));
    let path = home.join(name);
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(&path, "réponse").unwrap();
    assert_eq!(read_local(&home, name, 8), Ok(Some("réponse".to_string())));
    assert!(read_local(&home, name, 7)
        .unwrap_err()
        .starts_with("too-large: "));
    std::fs::write(&path, b"\xff\xfe").unwrap();
    assert!(read_local(&home, name, 100)
        .unwrap_err()
        .starts_with("read-failed: "));
    assert!(read_local(&home, ".cache/toko/herdr/../reply.md", 100)
        .unwrap_err()
        .starts_with("invalid-target: "));
    assert!(read_local(&home, "/etc/passwd", 100)
        .unwrap_err()
        .starts_with("invalid-target: "));
}

#[tokio::test]
async fn herdr_read_file_refuses_a_bad_target_or_name_before_ssh() {
    let remote = |ssh: &str| HerdrTarget {
        ssh_target: Some(ssh.into()),
        program: "herdr".into(),
        kind: None,
        machine: None,
    };
    let option = herdr_read_file(
        remote("-oProxyCommand=x"),
        ".cache/toko/herdr/s/a.md".into(),
        10,
    )
    .await;
    assert!(option.unwrap_err().starts_with("invalid-target: "));
    let name = herdr_read_file(remote("atlas"), ".cache/toko/herdr/s/../a.md".into(), 10).await;
    assert!(name.unwrap_err().starts_with("invalid-target: "));
    let clean = herdr_clean_cache(remote("-oProxyCommand=x"), 7).await;
    assert!(clean.unwrap_err().starts_with("invalid-target: "));
}

#[test]
fn remote_clean_command_removes_the_old_folders_only() {
    assert_eq!(
        remote_clean_command(7),
        r#"sh -c 'd="$HOME"/'\''.cache/toko/herdr'\''; [ -d "$d" ] || exit 0; find "$d" -mindepth 1 -maxdepth 1 -type d ! -name robots ! -name inbox ! -name mod-inbox -mmin +10080 -exec rm -rf {} +'"#
    );
}

/// A cache folder with send folders of 10 days (old), 7.5 days (mid) and now (new), robots and inbox folders of 10
/// days and an old file at the top.
fn cache_with_old_and_new(name: &str) -> PathBuf {
    let home = temp_home(name);
    let cache = home.join(".cache/toko/herdr");
    let days_ago = |hours: u64| std::time::SystemTime::now() - Duration::from_secs(hours * 60 * 60);
    for folder in ["old", "mid", "new", "robots", "inbox"] {
        std::fs::create_dir_all(cache.join(folder)).unwrap();
        std::fs::write(cache.join(folder).join("image-1.png"), "x").unwrap();
    }
    std::fs::write(cache.join("note.txt"), "x").unwrap();
    for (old, hours) in [
        ("old", 240),
        ("mid", 180),
        ("robots", 240),
        ("inbox", 240),
        ("note.txt", 240),
    ] {
        std::fs::File::open(cache.join(old))
            .unwrap()
            .set_modified(days_ago(hours))
            .unwrap();
    }
    home
}

fn assert_cleaned(home: &std::path::Path) {
    let cache = home.join(".cache/toko/herdr");
    assert!(!cache.join("old").exists(), "the old folder is removed");
    assert!(
        !cache.join("mid").exists(),
        "a folder of 7.5 days is removed on both sides"
    );
    assert!(
        cache.join("robots/image-1.png").exists(),
        "the robots folder stays"
    );
    assert!(
        cache.join("inbox/image-1.png").exists(),
        "the inbox folder stays"
    );
    assert!(
        cache.join("new/image-1.png").exists(),
        "the new folder stays"
    );
    assert!(
        cache.join("note.txt").exists(),
        "a file is not a send folder: it stays"
    );
}

#[test]
fn clean_local_removes_the_old_send_folders() {
    let home = cache_with_old_and_new("clean");
    clean_local(&home, 7).unwrap();
    assert_cleaned(&home);
    assert_eq!(clean_local(&temp_home("clean-empty"), 7), Ok(()));
}

/// A home folder whose cache folder is a link to the cache of another home folder.
fn cache_as_link(name: &str) -> (PathBuf, PathBuf) {
    let real = cache_with_old_and_new(&format!("{name}-real"));
    let home = temp_home(name);
    std::fs::create_dir_all(home.join(".cache/toko")).unwrap();
    std::os::unix::fs::symlink(
        real.join(".cache/toko/herdr"),
        home.join(".cache/toko/herdr"),
    )
    .unwrap();
    (home, real)
}

#[test]
fn the_cleaning_does_not_follow_a_cache_folder_that_is_a_link() {
    let (home, real) = cache_as_link("clean-link");
    assert_eq!(clean_local(&home, 7), Ok(()));
    assert!(real.join(".cache/toko/herdr/old").exists());
    let (home, real) = cache_as_link("remote-clean-link");
    assert!(sh_in(&home, &remote_clean_command(7)).status.success());
    assert!(real.join(".cache/toko/herdr/old").exists());
}

#[test]
fn the_shell_removes_the_old_send_folders() {
    let home = cache_with_old_and_new("remote-clean");
    assert!(sh_in(&home, &remote_clean_command(7)).status.success());
    assert_cleaned(&home);
    assert!(
        sh_in(&temp_home("remote-clean-empty"), &remote_clean_command(7))
            .status
            .success()
    );
}

/// Writes a file of the inbox, modified hours ago.
fn inbox_file(home: &std::path::Path, name: &str, data: &[u8], hours: u64) {
    let dir = home.join(".cache/toko/herdr/inbox");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join(name), data).unwrap();
    std::fs::File::open(dir.join(name))
        .unwrap()
        .set_modified(std::time::SystemTime::now() - Duration::from_secs(hours * 60 * 60))
        .unwrap();
}

#[test]
fn inbox_take_returns_the_json_files_oldest_first() {
    let home = temp_home("inbox-take");
    assert_eq!(inbox_take(&home), Ok(vec![]), "no inbox folder");
    let inbox = home.join(".cache/toko/herdr/inbox");
    inbox_file(&home, "b.json", b"second", 2);
    inbox_file(&home, "a.json", b"third", 1);
    inbox_file(&home, "c.json", b"first", 3);
    inbox_file(&home, "d.json.part", b"half", 4);
    inbox_file(&home, "e.json.failed", b"bad", 4);
    inbox_file(&home, "notes.txt", b"x", 4);
    inbox_file(&home, "bad.json", &[0xff, 0xfe], 4);
    std::fs::create_dir(inbox.join("folder.json")).unwrap();
    let outside = home.join("outside.json");
    std::fs::write(&outside, "secret").unwrap();
    std::os::unix::fs::symlink(&outside, inbox.join("link.json")).unwrap();
    // A sparse file: one byte more than the limit, without a write of 50 MB.
    inbox_file(&home, "large.json", b"", 4);
    std::fs::OpenOptions::new()
        .write(true)
        .open(inbox.join("large.json"))
        .unwrap()
        .set_len(INBOX_MAX_BYTES + 1)
        .unwrap();
    let file = |name: &str, text: &str| InboxFile {
        name: name.into(),
        text: text.into(),
    };
    assert_eq!(
        inbox_take(&home),
        Ok(vec![
            file("c.json", "first"),
            file("b.json", "second"),
            file("a.json", "third")
        ])
    );
    assert!(inbox.join("bad.json.failed").exists(), "not UTF-8: renamed");
    assert!(
        inbox.join("large.json.failed").exists(),
        "too large: renamed"
    );
    assert!(!inbox.join("bad.json").exists());
    assert!(inbox.join("a.json").exists(), "take does not remove a file");
}

#[test]
fn inbox_finish_removes_or_renames_a_file_of_the_inbox_only() {
    let home = temp_home("inbox-finish");
    let inbox = home.join(".cache/toko/herdr/inbox");
    inbox_file(&home, "a.json", b"x", 0);
    inbox_file(&home, "b.json", b"x", 0);
    assert_eq!(inbox_finish(&home, "a.json", true), Ok(()));
    assert!(!inbox.join("a.json").exists());
    assert_eq!(inbox_finish(&home, "b.json", false), Ok(()));
    assert!(!inbox.join("b.json").exists());
    assert!(inbox.join("b.json.failed").exists());
    assert_eq!(inbox_finish(&home, "missing.json", true), Ok(()));
    assert_eq!(inbox_finish(&home, "missing.json", false), Ok(()));
    for bad in [
        "../a.json",
        "a/b.json",
        ".a.json",
        "-a.json",
        "a b.json",
        "a.txt",
        "a.json.failed",
        "",
    ] {
        assert!(
            inbox_finish(&home, bad, true)
                .unwrap_err()
                .starts_with("invalid-target: "),
            "{bad:?} must be invalid"
        );
    }
}

#[test]
fn local_hostname_is_not_empty() {
    let name = local_hostname();
    assert!(!name.is_empty());
    assert_eq!(name, name.trim());
}

/// A fake hc program in a new folder: it checks "exec --on tower -i --", then runs the rest with HOME=home.
fn fake_hc(home: &std::path::Path) -> String {
    use std::os::unix::fs::PermissionsExt;
    let path = home.join("hc");
    std::fs::write(
        &path,
        format!(
            "#!/bin/sh\n[ \"$1 $2 $3 $4 $5\" = 'exec --on tower -i --' ] || exit 9\nshift 5\nHOME={} exec \"$@\"\n",
            quote_posix(&home.to_string_lossy())
        ),
    )
    .unwrap();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    path.to_string_lossy().into_owned()
}

#[tokio::test]
async fn the_files_of_an_hc_machine_go_through_hc_exec() {
    let home = temp_home("hc-files");
    let program = fake_hc(&home);
    let target = || hc(&program, Some("tower"));
    let name = ".cache/toko/herdr/s1/reply.md";
    // "aGVsbG8=" is "hello".
    let path = herdr_write_file(target(), name.into(), "aGVsbG8=".into())
        .await
        .unwrap();
    assert_eq!(path, home.join(name).to_string_lossy());
    assert_eq!(
        herdr_read_file(target(), name.into(), 10).await.unwrap(),
        Some("hello".to_string())
    );
    assert_eq!(
        herdr_read_file(target(), ".cache/toko/herdr/s1/x.md".into(), 10)
            .await
            .unwrap(),
        None
    );
    herdr_clean_cache(target(), 7).await.unwrap();
    assert!(home.join(name).exists(), "a new folder stays");
    let bad = hc("hc", Some("-x"));
    assert!(herdr_clean_cache(bad, 7)
        .await
        .unwrap_err()
        .starts_with("invalid-target: "));
}

fn direct(program: &str) -> HerdrTarget {
    HerdrTarget {
        kind: Some("direct".into()),
        ..local(program)
    }
}

#[test]
fn check_target_accepts_claude_and_pi_only_for_a_direct_agent() {
    for good in ["claude", "pi", "/home/me/.local/bin/claude", "~/.local/bin/pi"] {
        assert!(valid_direct_program(good), "{good}");
        assert_eq!(check_target(&direct(good)), Ok(false), "{good}");
    }
    for bad in ["/bin/sh", "herdr", "hc", "claude-code", "pi2", "/usr/bin/claude/sh", ""] {
        assert!(!valid_direct_program(bad), "{bad}");
        assert!(check_target(&direct(bad))
            .unwrap_err()
            .starts_with("invalid-program: "));
    }
    // A direct agent never runs over ssh or hc.
    let over_ssh = HerdrTarget {
        ssh_target: Some("atlas".into()),
        ..direct("claude")
    };
    let on_machine = HerdrTarget {
        machine: Some("tower".into()),
        ..direct("claude")
    };
    for target in [over_ssh, on_machine] {
        assert!(check_target(&target)
            .unwrap_err()
            .starts_with("invalid-target: "));
    }
    // The herdr and hc kinds do not accept the agent programs.
    assert!(check_target(&local("claude")).is_err());
    assert!(check_target(&hc("pi", None)).is_err());
}

#[test]
fn working_folder_is_an_existing_folder_of_a_direct_agent_only() {
    let root = temp_home("direct-cwd");
    let folder = root.to_string_lossy().into_owned();
    assert_eq!(
        working_folder(&direct("claude"), Some(&folder)),
        Ok(Some(root.clone()))
    );
    let file = root.join("file");
    std::fs::write(&file, "").unwrap();
    for bad in [file.to_string_lossy().into_owned(), root.join("missing").to_string_lossy().into_owned()] {
        assert!(working_folder(&direct("claude"), Some(&bad))
            .unwrap_err()
            .starts_with("invalid-target: "));
    }
    assert!(working_folder(&direct("pi"), None)
        .unwrap_err()
        .starts_with("invalid-target: "));
    assert!(working_folder(&local("herdr"), Some(&folder))
        .unwrap_err()
        .starts_with("invalid-target: "));
    assert_eq!(working_folder(&local("herdr"), None), Ok(None));
    let home = std::env::var("HOME").unwrap();
    assert_eq!(
        working_folder(&direct("pi"), Some("~")),
        Ok(Some(PathBuf::from(&home)))
    );
}

#[tokio::test]
async fn exec_runs_a_direct_agent_in_its_folder_with_the_prompt_on_stdin() {
    let jobs = Jobs::default();
    let root = temp_home("direct-run");
    let output = exec(
        &jobs,
        direct(&sh_as("claude")),
        strings(&["-c", "pwd; cat", "claude", "-p"]),
        5000,
        None,
        Some("-rm -rf; $(x)".into()),
        Some(root.to_string_lossy().into_owned()),
        None,
    )
    .await
    .unwrap();
    assert_eq!(output.code, 0);
    let real = root.canonicalize().unwrap();
    assert_eq!(output.stdout, format!("{}\n-rm -rf; $(x)", real.display()));
    let refused = exec(
        &jobs,
        direct("/bin/sh"),
        strings(&["-c", "echo x"]),
        5000,
        None,
        None,
        Some(root.to_string_lossy().into_owned()),
        None,
    )
    .await;
    assert!(refused.unwrap_err().starts_with("invalid-program: "));
    // Stop: the job id cancels a direct run as any other run.
    let (stopped, _) = tokio::join!(
        exec(
            &jobs,
            direct(&sh_as("pi")),
            strings(&["-c", "sleep 5"]),
            10_000,
            Some("direct-1".into()),
            None,
            Some(root.to_string_lossy().into_owned()),
            None,
        ),
        async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            jobs.cancel("direct-1");
        }
    );
    assert!(stopped.unwrap_err().starts_with("cancelled: "));
}

#[test]
fn find_program_finds_the_agent_programs() {
    let root = temp_home("locate-direct");
    std::fs::write(root.join("pi"), "").unwrap();
    assert_eq!(
        find_program(std::slice::from_ref(&root), &["pi"]),
        Some(root.join("pi").to_string_lossy().into_owned())
    );
    assert_eq!(find_program(&[root], &["claude"]), None);
}
