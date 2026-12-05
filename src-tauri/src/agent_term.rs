//! Direct agents in a terminal (change toko-el-parity, lots 3 and 4): open a system terminal that runs the agent,
//! and read the session files of claude and pi.

use std::env;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::UNIX_EPOCH;

use crate::herdr::{check_target, expand_home, home, working_folder, HerdrTarget};

/// The Linux terminals that Toko knows, in the order of choice, with the arguments before the program. Each one
/// waits for the program and ends with it.
const TERMINALS: &[(&str, &[&str])] = &[
    ("ghostty", &["--gtk-single-instance=false", "-e"]),
    ("kitty", &[]),
    ("alacritty", &["-e"]),
    ("foot", &[]),
    ("wezterm", &["start", "--always-new-process", "--"]),
    ("konsole", &["--nofork", "-e"]),
    ("gnome-terminal", &["--wait", "--"]),
    ("xfce4-terminal", &["--disable-server", "-x"]),
    ("xterm", &["-e"]),
];

/// The known terminal of a name or a path: the file name without a ".wrapper" suffix (Debian alternatives). Else None.
fn known_terminal(name: &str) -> Option<&'static str> {
    let name = name.rsplit('/').next()?;
    let name = name.strip_suffix(".wrapper").unwrap_or(name);
    TERMINALS.iter().map(|(known, _)| *known).find(|known| *known == name)
}

/// The first known terminal that locate finds: the preferred names in order (unknown names are skipped), then the
/// table order. Returns the name and the result of locate.
pub fn pick_terminal<T>(
    preferred: &[Option<&str>],
    locate: impl Fn(&str) -> Option<T>,
) -> Option<(&'static str, T)> {
    preferred
        .iter()
        .flatten()
        .filter_map(|name| known_terminal(name))
        .chain(TERMINALS.iter().map(|(name, _)| *name))
        .find_map(|name| locate(name).map(|found| (name, found)))
}

/// The arguments of the terminal: its own arguments, then the program and one item for each argument. No shell.
/// An unknown terminal: None.
pub fn terminal_argv(terminal: &str, program: &str, args: &[String]) -> Option<Vec<String>> {
    let (_, before) = TERMINALS.iter().find(|(name, _)| *name == terminal)?;
    let mut argv: Vec<String> = before.iter().map(|arg| arg.to_string()).collect();
    argv.push(program.to_string());
    argv.extend(args.iter().cloned());
    Some(argv)
}

/// The terminal command on Linux and the other Unix systems: the terminal argument, $TERMINAL, the target of
/// x-terminal-emulator, then the table order. None found: no-terminal.
#[cfg(not(windows))]
fn terminal_command(
    terminal: Option<&str>,
    program: &str,
    args: &[String],
) -> Result<(tokio::process::Command, String), String> {
    use crate::herdr::{find_program, program_dirs};
    if cfg!(target_os = "macos") {
        return Err("no-terminal: Toko opens a terminal only on Linux and Windows".to_string());
    }
    let dirs = program_dirs();
    let env_terminal = env::var("TERMINAL").ok();
    let x_default = find_program(&dirs, &["x-terminal-emulator"])
        .and_then(|path| std::fs::canonicalize(path).ok())
        .and_then(|path| Some(path.file_name()?.to_str()?.to_string()));
    let preferred = [terminal, env_terminal.as_deref(), x_default.as_deref()];
    let Some((name, path)) = pick_terminal(&preferred, |name| find_program(&dirs, &[name])) else {
        let tried: Vec<&str> = TERMINALS.iter().map(|(name, _)| *name).collect();
        return Err(format!(
            "no-terminal: no terminal was found (tried {})",
            tried.join(", ")
        ));
    };
    let mut command = tokio::process::Command::new(&path);
    command.args(terminal_argv(name, program, args).expect("a terminal of the table"));
    Ok((command, path))
}

/// The terminal command on Windows: cmd.exe /C start "Toko" /WAIT <program> <args...>.
#[cfg(windows)]
fn terminal_command(
    _terminal: Option<&str>,
    program: &str,
    args: &[String],
) -> Result<(tokio::process::Command, String), String> {
    use std::os::windows::process::CommandExt;
    let mut command = std::process::Command::new("cmd.exe");
    // The title must have its quotes, else start takes it as the program.
    command.args(["/C", "start"]).raw_arg("\"Toko\"").arg("/WAIT").arg(program).args(args);
    Ok((command.into(), "cmd.exe".to_string()))
}

/// Opens a system terminal that runs the program of a direct agent (claude or pi) with the arguments, in the folder
/// cwd (a leading ~ is the home folder). Resolves when the terminal ends, with no timeout. terminal: a preferred
/// terminal name (Linux). Errors are "<kind>: <message>"; no-terminal when Toko finds no known terminal.
#[tauri::command]
pub async fn direct_open_terminal(
    program: String,
    args: Vec<String>,
    cwd: String,
    terminal: Option<String>,
) -> Result<(), String> {
    let target = HerdrTarget {
        ssh_target: None,
        program,
        kind: Some("direct".to_string()),
        machine: None,
    };
    check_target(&target)?;
    let folder = working_folder(&target, Some(&cwd))?.expect("kind direct has a folder");
    let program = expand_home(&target.program, home().as_deref());
    let (mut command, terminal) = terminal_command(terminal.as_deref(), &program, &args)?;
    let mut child = command
        .current_dir(folder)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| crate::herdr::spawn_error(&terminal, error))?;
    // The exit code is not an error: the caller reads the session file in all cases.
    child
        .wait()
        .await
        .map_err(|error| format!("spawn-failed: {terminal} failed: {error}"))?;
    Ok(())
}

/// A part of a session file, as agent_session_read returns it.
#[derive(serde::Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionText {
    pub path: String,
    /// The file size in bytes when Toko read it.
    pub size: u64,
    pub text: String,
}

/// The claude folder of the sessions of a working folder: each char that is not A-Z, a-z or 0-9 becomes "-".
/// ponytail: claude also shortens very long paths (more than 200 chars) with a hash; Toko does not find those.
pub fn claude_project_folder(cwd: &str) -> String {
    cwd.chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

/// The pi folder of the sessions of a working folder: "--", the folder without its first "/" and with each "/"
/// (and "\" or ":" on Windows) as "-", then "--".
pub fn pi_session_folder(cwd: &str) -> String {
    let rest = cwd.strip_prefix(['/', '\\']).unwrap_or(cwd);
    format!("--{}--", rest.replace(['/', '\\', ':'], "-"))
}

/// True for a session id: letters, digits, "-" and "_" only, not empty.
fn valid_session(session: &str) -> bool {
    !session.is_empty()
        && session
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn read_failed(path: &Path, error: io::Error) -> String {
    format!("read-failed: {}: {error}", path.display())
}

/// The entries of a folder. No such folder: an empty list.
fn entries(dir: &Path) -> Result<Vec<std::fs::DirEntry>, String> {
    match std::fs::read_dir(dir) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(read_failed(dir, error)),
        Ok(entries) => Ok(entries.flatten().collect()),
    }
}

/// The session file of the agent kind under the base folder. With a session id: the file of that session. Else
/// the newest .jsonl file of the folder of cwd, modified after since_ms (milliseconds since the epoch). None: no
/// such file.
pub fn find_session(
    base: &Path,
    kind: &str,
    session: Option<&str>,
    cwd: Option<&str>,
    since_ms: Option<u64>,
) -> Result<Option<PathBuf>, String> {
    let pi = match kind {
        "claude" => false,
        "pi" => true,
        _ => return Err(format!("invalid-kind: {kind} is not claude or pi")),
    };
    if let Some(session) = session {
        if !valid_session(session) {
            return Err(format!("invalid-target: {session} is not a session id"));
        }
        if !pi {
            let name = format!("{session}.jsonl");
            return Ok(entries(&base.join("projects"))?
                .iter()
                .map(|entry| entry.path().join(&name))
                .find(|path| path.is_file()));
        }
        let suffix = format!("_{session}.jsonl");
        for folder in entries(&base.join("sessions"))? {
            let found = entries(&folder.path())?.into_iter().find(|entry| {
                entry.file_name().to_string_lossy().ends_with(&suffix)
                    && entry.file_type().is_ok_and(|kind| kind.is_file())
            });
            if let Some(entry) = found {
                return Ok(Some(entry.path()));
            }
        }
        return Ok(None);
    }
    let Some(cwd) = cwd else {
        return Err("invalid-target: a session id or a folder is needed".to_string());
    };
    let dir = if pi {
        base.join("sessions").join(pi_session_folder(cwd))
    } else {
        base.join("projects").join(claude_project_folder(cwd))
    };
    let since_ms = since_ms.unwrap_or(0);
    let newest = entries(&dir)?
        .into_iter()
        .filter(|entry| entry.file_name().to_string_lossy().ends_with(".jsonl"))
        .filter_map(|entry| {
            let metadata = entry.metadata().ok().filter(|metadata| metadata.is_file())?;
            let ms = metadata.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis();
            (ms > since_ms as u128).then(|| (ms, entry.path()))
        })
        .max();
    Ok(newest.map(|(_, path)| path))
}

/// The text of the file from from_byte to the end, at most max_bytes bytes. A larger rest: its last max_bytes bytes,
/// from the first whole line. max_bytes 0: an empty text (the size only).
pub fn read_session_text(path: &Path, from_byte: u64, max_bytes: u64) -> Result<SessionText, String> {
    let read = || -> io::Result<SessionText> {
        let mut file = std::fs::File::open(path)?;
        let size = file.metadata()?.len();
        let rest = size.saturating_sub(from_byte);
        let length = rest.min(max_bytes);
        let mut bytes = Vec::new();
        if length > 0 {
            file.seek(SeekFrom::Start(size - length))?;
            // Read length bytes only: the file can grow while Toko reads it.
            file.take(length).read_to_end(&mut bytes)?;
        }
        if rest > max_bytes {
            let start = bytes.iter().position(|byte| *byte == b'\n').map_or(bytes.len(), |at| at + 1);
            bytes.drain(..start);
        }
        Ok(SessionText {
            path: path.to_string_lossy().into_owned(),
            size,
            text: String::from_utf8_lossy(&bytes).into_owned(),
        })
    };
    read().map_err(|error| read_failed(path, error))
}

/// The base folder of the agent files: claude $CLAUDE_CONFIG_DIR, else ~/.claude; pi $PI_CODING_AGENT_DIR, else
/// ~/.pi/agent.
fn agent_base(kind: &str) -> Result<PathBuf, String> {
    let (variable, default) = match kind {
        "claude" => ("CLAUDE_CONFIG_DIR", ".claude"),
        "pi" => ("PI_CODING_AGENT_DIR", ".pi/agent"),
        _ => return Err(format!("invalid-kind: {kind} is not claude or pi")),
    };
    if let Some(dir) = env::var_os(variable).filter(|dir| !dir.is_empty()) {
        return Ok(PathBuf::from(dir));
    }
    let home = home().ok_or_else(|| "read-failed: HOME is not set".to_string())?;
    Ok(Path::new(&home).join(default))
}

/// The folder as the agent sees it: a leading ~ is the home folder, and links are resolved (the agent names its
/// folder from the real path of its working folder). A folder that does not exist stays as it is.
fn agent_folder(cwd: &str) -> String {
    let home = home();
    let folder = match (cwd, &home) {
        ("~", Some(home)) => home.clone(),
        _ => expand_home(cwd, home.as_deref()),
    };
    std::fs::canonicalize(&folder)
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or(folder)
}

/// Reads a session file of claude or pi (kind) on this computer: the file of the session id, or else the newest
/// session file of the folder cwd modified after since_ms. Returns the text from from_byte, at most max_bytes bytes
/// (the end of the file, from a whole line). No file: None. Errors are "<kind>: <message>".
#[tauri::command]
pub async fn agent_session_read(
    kind: String,
    session: Option<String>,
    cwd: Option<String>,
    since_ms: Option<u64>,
    from_byte: u64,
    max_bytes: u64,
) -> Result<Option<SessionText>, String> {
    let base = agent_base(&kind)?;
    let cwd = cwd.as_deref().map(agent_folder);
    match find_session(&base, &kind, session.as_deref(), cwd.as_deref(), since_ms)? {
        Some(path) => read_session_text(&path, from_byte, max_bytes).map(Some),
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    #[test]
    fn terminal_argv_gives_one_item_for_each_argument() {
        let args = strings(&["--resume", "a b; rm -rf ~"]);
        assert_eq!(
            terminal_argv("ghostty", "/usr/bin/claude", &args).unwrap(),
            strings(&["--gtk-single-instance=false", "-e", "/usr/bin/claude", "--resume", "a b; rm -rf ~"])
        );
        assert_eq!(terminal_argv("kitty", "pi", &[]).unwrap(), strings(&["pi"]));
        assert_eq!(
            terminal_argv("wezterm", "pi", &strings(&["-c"])).unwrap(),
            strings(&["start", "--always-new-process", "--", "pi", "-c"])
        );
        assert_eq!(
            terminal_argv("gnome-terminal", "pi", &[]).unwrap(),
            strings(&["--wait", "--", "pi"])
        );
        assert_eq!(terminal_argv("bash", "pi", &[]), None);
    }

    #[test]
    fn pick_terminal_takes_the_preferred_known_found_terminal() {
        let found = |names: &'static [&'static str]| move |name: &str| names.contains(&name).then_some(());
        // The terminal argument first, when it is found.
        assert_eq!(
            pick_terminal(&[Some("foot"), Some("kitty"), None], found(&["kitty", "foot"])),
            Some(("foot", ()))
        );
        // Not found: $TERMINAL (a path), then the x-terminal-emulator target without .wrapper.
        assert_eq!(
            pick_terminal(&[Some("foot"), Some("/usr/bin/xterm"), None], found(&["kitty", "xterm"])),
            Some(("xterm", ()))
        );
        assert_eq!(
            pick_terminal(&[Some("bash"), None, Some("gnome-terminal.wrapper")], found(&["kitty", "gnome-terminal"])),
            Some(("gnome-terminal", ()))
        );
        // Else the table order.
        assert_eq!(
            pick_terminal(&[None, Some("st"), None], found(&["xterm", "alacritty"])),
            Some(("alacritty", ()))
        );
        assert_eq!(pick_terminal(&[Some("kitty")], found(&[])), None);
    }

    #[test]
    fn session_folders_are_the_folders_of_claude_and_pi() {
        assert_eq!(
            claude_project_folder("/home/me/dev/prompt-forger"),
            "-home-me-dev-prompt-forger"
        );
        assert_eq!(claude_project_folder("/home/me/.cache/a_b"), "-home-me--cache-a-b");
        assert_eq!(pi_session_folder("/home/me/dev"), "--home-me-dev--");
        assert_eq!(
            pi_session_folder("/home/me/.cache/toko/herdr/robots"),
            "--home-me-.cache-toko-herdr-robots--"
        );
        assert_eq!(
            pi_session_folder("/tmp/claude-1000/-home-x/scratchpad"),
            "--tmp-claude-1000--home-x-scratchpad--"
        );
    }

    fn temp(name: &str) -> PathBuf {
        let dir = env::temp_dir().join(format!("toko-agent-term-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn find_session_finds_the_file_of_a_session_or_of_a_folder() {
        let base = temp("find");
        let claude = base.join("projects/-home-me-x");
        let pi = base.join("sessions/--home-me-x--");
        std::fs::create_dir_all(&claude).unwrap();
        std::fs::create_dir_all(&pi).unwrap();
        std::fs::write(claude.join("s-1.jsonl"), "a\n").unwrap();
        std::fs::write(pi.join("2026-01-01T00-00-00-000Z_s_2.jsonl"), "b\n").unwrap();

        let found = |kind, session, cwd, since| find_session(&base, kind, session, cwd, since).unwrap();
        assert_eq!(found("claude", Some("s-1"), None, None), Some(claude.join("s-1.jsonl")));
        assert_eq!(found("claude", Some("s-9"), None, None), None);
        assert_eq!(
            found("pi", Some("s_2"), None, None),
            Some(pi.join("2026-01-01T00-00-00-000Z_s_2.jsonl"))
        );
        assert_eq!(found("claude", None, Some("/home/me/x"), None), Some(claude.join("s-1.jsonl")));
        assert_eq!(found("claude", None, Some("/home/me/x"), Some(u64::MAX)), None);
        assert_eq!(found("pi", None, Some("/home/me/y"), None), None);
        assert!(find_session(&base, "codex", None, Some("/x"), None)
            .unwrap_err()
            .starts_with("invalid-kind: "));
        assert!(find_session(&base, "claude", Some("../x"), None, None)
            .unwrap_err()
            .starts_with("invalid-target: "));
        // No base folder: no file.
        assert_eq!(find_session(&base.join("none"), "pi", Some("s"), None, None).unwrap(), None);
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn read_session_text_reads_the_rest_from_a_whole_line() {
        let base = temp("read");
        let path = base.join("s.jsonl");
        std::fs::write(&path, "one\ntwo\nthree\n").unwrap();
        let text = |from, max| read_session_text(&path, from, max).unwrap();
        assert_eq!(text(0, 100).text, "one\ntwo\nthree\n");
        assert_eq!(text(0, 100).size, 14);
        assert_eq!(text(4, 100).text, "two\nthree\n");
        assert_eq!(text(0, 0).text, "");
        assert_eq!(text(0, 0).size, 14);
        assert_eq!(text(14, 100).text, "");
        assert_eq!(text(99, 100).text, "");
        // The last 8 bytes are "o\nthree\n": the text starts after the cut line.
        assert_eq!(text(0, 8).text, "three\n");
        assert_eq!(text(0, 3).text, "");
        std::fs::remove_dir_all(&base).unwrap();
    }
}
