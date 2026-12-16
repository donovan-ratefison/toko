//! Herdr commands (change herdr-integration, design 1): run the herdr program on this computer or over SSH.

use std::collections::HashMap;
use std::env;
use std::io;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Mutex;
use std::time::Duration;

use tauri::ipc::{Channel, JavaScriptChannelId};
use tauri::{State, Webview};
use tokio::process::Command;
use tokio::sync::oneshot;

/// Where a herdr command runs. ssh_target None: this computer.
/// Change herdr2: kind "hc" runs the hc program (Herdr 2) on this computer, never over ssh. machine: the hc machine
/// of the files (None: this computer). kind None or "herdr": Herdr 1.
/// Change direct-agents: kind "direct" runs the agent program (claude or pi) on this computer, in a working folder.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HerdrTarget {
    pub ssh_target: Option<String>,
    pub program: String,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub machine: Option<String>,
}

#[derive(serde::Serialize, Debug)]
pub struct ExecOutput {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// Runs that a job id can cancel. Managed state of the app.
#[derive(Default)]
pub struct Jobs(Mutex<HashMap<String, oneshot::Sender<()>>>);

impl Jobs {
    /// Stops the run with this job id. Unknown id: no effect.
    pub fn cancel(&self, job_id: &str) {
        if let Some(sender) = self.0.lock().unwrap().remove(job_id) {
            let _ = sender.send(());
        }
    }
}

/// Quotes one word for a POSIX shell: 'text', and each ' becomes '\''.
pub fn quote_posix(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', r"'\''"))
}

/// The command line that the remote shell runs: the program and each argument quoted.
/// A program that starts with ~/ becomes "$HOME"/'rest', so the remote shell expands the home folder.
pub fn remote_command(program: &str, args: &[String]) -> String {
    let mut words = vec![match program.strip_prefix("~/") {
        Some(rest) => format!("\"$HOME\"/{}", quote_posix(rest)),
        None => quote_posix(program),
    }];
    words.extend(args.iter().map(|arg| quote_posix(arg)));
    words.join(" ")
}

/// True for an SSH destination such as atlas, me@atlas.example or me@[::1]. Never an option (leading -).
pub fn valid_ssh_target(target: &str) -> bool {
    !target.is_empty()
        && !target.starts_with('-')
        && target
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._@:[]-".contains(c))
}

/// Replaces a leading ~/ of the program with the home folder. No home: the program does not change.
pub fn expand_home(program: &str, home: Option<&str>) -> String {
    match (program.strip_prefix("~/"), home) {
        (Some(rest), Some(home)) => format!("{}/{rest}", home.trim_end_matches('/')),
        _ => program.to_string(),
    }
}

/// The name of a program: the last part of its path ("/" or "\" separates the parts), without a ".exe" suffix
/// (Windows). C:\Users\me\AppData\Local\Programs\herdr-core\hc.exe gives hc.
pub fn program_name(program: &str) -> &str {
    let name = program.rsplit(['/', '\\']).next().unwrap_or(program);
    match name.len().checked_sub(4) {
        Some(end) if name.is_char_boundary(end) && name[end..].eq_ignore_ascii_case(".exe") => &name[..end],
        _ => name,
    }
}

/// True when the name of the program (see program_name) is exactly herdr:
/// herdr, /usr/local/bin/herdr or ~/.local/bin/herdr. Toko runs no other program.
pub fn valid_program(program: &str) -> bool {
    program_name(program) == "herdr"
}

fn check_program(program: &str) -> Result<(), String> {
    if valid_program(program) {
        Ok(())
    } else {
        Err(format!(
            "invalid-program: {program} is not the herdr program"
        ))
    }
}

/// True when the file name of the program is hc or herdr-core (Herdr 2).
pub fn valid_hc_program(program: &str) -> bool {
    matches!(program_name(program), "hc" | "herdr-core")
}

/// True when the file name of the program is herdr-app: the window of Herdr 2. Toko runs it only for New space
/// (`herdr-app do space.new`), with a target of kind hc.
pub fn valid_herdr_app_program(program: &str) -> bool {
    program_name(program) == "herdr-app"
}

/// True for an hc machine name: a letter or a digit first, then at most 63 letters, digits, ".", "_" or "-".
pub fn valid_machine(machine: &str) -> bool {
    machine.len() <= 64 && valid_part(machine)
}

/// True when the file name of the program is claude or pi: the agent programs of a direct agent.
pub fn valid_direct_program(program: &str) -> bool {
    matches!(program_name(program), "claude" | "pi")
}

/// True for kind hc. None, "herdr" or "direct": false. Another kind: invalid-target.
fn is_hc(target: &HerdrTarget) -> Result<bool, String> {
    match target.kind.as_deref() {
        None | Some("herdr" | "direct") => Ok(false),
        Some("hc") => Ok(true),
        Some(kind) => Err(format!("invalid-target: {kind} is not a Herdr kind")),
    }
}

fn is_direct(target: &HerdrTarget) -> bool {
    target.kind.as_deref() == Some("direct")
}

/// Checks the kind and the program. Kind hc: no ssh target and a valid machine name. Kind direct: the claude or pi
/// program, no ssh target and no machine. Returns true for kind hc.
pub fn check_target(target: &HerdrTarget) -> Result<bool, String> {
    if is_direct(target) {
        if !valid_direct_program(&target.program) {
            return Err(format!(
                "invalid-program: {} is not the claude or pi program",
                target.program
            ));
        }
        if target.ssh_target.is_some() || target.machine.is_some() {
            return Err(
                "invalid-target: a direct agent runs on this computer, not over ssh or hc".to_string(),
            );
        }
        return Ok(false);
    }
    if !is_hc(target)? {
        check_program(&target.program)?;
        return Ok(false);
    }
    if !valid_hc_program(&target.program) && !valid_herdr_app_program(&target.program) {
        return Err(format!(
            "invalid-program: {} is not the hc program",
            target.program
        ));
    }
    if target.ssh_target.is_some() {
        return Err("invalid-target: an hc target runs on this computer, not over ssh".to_string());
    }
    if let Some(machine) = target.machine.as_deref().filter(|m| !valid_machine(m)) {
        return Err(format!(
            "invalid-target: {machine} is not a valid hc machine name"
        ));
    }
    Ok(true)
}

pub(crate) fn home() -> Option<String> {
    env::var("HOME").ok().filter(|home| !home.is_empty())
}

pub(crate) fn spawn_error(program: &str, error: io::Error) -> String {
    if error.kind() == io::ErrorKind::NotFound {
        format!("program-not-found: {program} was not found")
    } else {
        format!("spawn-failed: {program} did not start: {error}")
    }
}

/// Windows: the console programs (hc, ssh) open no console window. Toko runs them often, each would flash.
fn no_console(command: &mut Command) {
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    #[cfg(not(windows))]
    let _ = command;
}

/// ssh to the target with the remote command line. The target is checked first: never an option.
fn ssh_command(ssh_target: &str, remote: String) -> Result<Command, String> {
    if !valid_ssh_target(ssh_target) {
        return Err(format!(
            "invalid-target: {ssh_target} is not a valid SSH target"
        ));
    }
    let mut command = Command::new("ssh");
    command
        .args(["-o", "BatchMode=yes", "-o", "ConnectTimeout=5"])
        .args(["-o", "ServerAliveInterval=15", "-T", "--"])
        .arg(ssh_target)
        .arg(remote);
    Ok(command)
}

/// The working folder of a direct run: cwd with a leading ~ replaced by the home folder. It must be an existing
/// folder. Only kind direct takes one, and kind direct needs one.
pub fn working_folder(target: &HerdrTarget, cwd: Option<&str>) -> Result<Option<PathBuf>, String> {
    match (is_direct(target), cwd) {
        (false, None) => Ok(None),
        (false, Some(_)) => {
            Err("invalid-target: only a direct agent takes a working folder".to_string())
        }
        (true, None) => Err("invalid-target: a direct agent needs a working folder".to_string()),
        (true, Some(cwd)) => {
            let home = home();
            let folder = match (cwd, &home) {
                ("~", Some(home)) => home.clone(),
                _ => expand_home(cwd, home.as_deref()),
            };
            let folder = PathBuf::from(folder);
            if folder.is_dir() {
                Ok(Some(folder))
            } else {
                Err(format!("invalid-target: {cwd} is not a folder"))
            }
        }
    }
}

/// The local command, or ssh with the remote command line. No shell on this computer. Kind hc and kind direct always
/// run here (check_target refuses an ssh target). has_input: stdin is piped, else it is null. cwd: the working folder
/// of kind direct (see working_folder).
fn command_for(
    target: &HerdrTarget,
    args: &[String],
    has_input: bool,
    cwd: Option<&str>,
) -> Result<(Command, String), String> {
    check_target(target)?;
    let folder = working_folder(target, cwd)?;
    let (mut command, program) = match &target.ssh_target {
        None => {
            let program = expand_home(&target.program, home().as_deref());
            let mut command = Command::new(&program);
            command.args(args);
            (command, program)
        }
        Some(ssh_target) => (
            ssh_command(ssh_target, remote_command(&target.program, args))?,
            "ssh".to_string(),
        ),
    };
    command
        .stdin(if has_input {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    no_console(&mut command);
    if let Some(folder) = folder {
        command.current_dir(folder);
    }
    Ok((command, program))
}

/// Receives each complete line of stdout (without its newline) while the program runs (change toko-el-parity-lot5).
pub type OnLine = Box<dyn Fn(String) + Send + Sync>;

async fn run(
    target: &HerdrTarget,
    args: &[String],
    timeout_ms: u64,
    cancel: Option<oneshot::Receiver<()>>,
    input: Option<&str>,
    cwd: Option<&str>,
    on_line: Option<OnLine>,
) -> Result<ExecOutput, String> {
    use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
    let (mut command, program) = command_for(target, args, input.is_some(), cwd)?;
    let mut child = command
        .spawn()
        .map_err(|error| spawn_error(&program, error))?;
    let stdin = child.stdin.take();
    let feed = async move {
        if let (Some(mut stdin), Some(input)) = (stdin, input) {
            // A write error (the program stopped early) shows in the exit code and stderr.
            let _ = stdin.write_all(input.as_bytes()).await;
        }
        // stdin drops here: the program reads the end of its input.
    };
    let stdout = child.stdout.take();
    let read_stdout = async move {
        let mut all = Vec::new();
        if let Some(stdout) = stdout {
            let mut reader = BufReader::new(stdout);
            loop {
                let start = all.len();
                // The last line can have no newline: read_until gives it, then 0 at the end.
                if reader.read_until(b'\n', &mut all).await? == 0 {
                    break;
                }
                if let Some(on_line) = &on_line {
                    let line = &all[start..];
                    let line = line.strip_suffix(b"\n").unwrap_or(line);
                    on_line(String::from_utf8_lossy(line).into_owned());
                }
            }
        }
        Ok::<_, io::Error>(all)
    };
    let stderr = child.stderr.take();
    let read_stderr = async move {
        let mut all = Vec::new();
        if let Some(mut stderr) = stderr {
            stderr.read_to_end(&mut all).await?;
        }
        Ok::<_, io::Error>(all)
    };
    // stdout and stderr are read at the same time: a full pipe would block the program.
    let output = async {
        let (_, stdout, stderr, status) =
            tokio::join!(feed, read_stdout, read_stderr, child.wait());
        Ok::<_, io::Error>((status?, stdout?, stderr?))
    };
    let cancelled = async move {
        if let Some(receiver) = cancel {
            if receiver.await.is_ok() {
                return;
            }
        }
        // No job id, or the sender went away without a cancel: wait for the end or the timeout.
        std::future::pending::<()>().await
    };
    // Timeout and cancel drop the wait future, so kill_on_drop kills the child.
    tokio::select! {
        output = output => {
            let (status, stdout, stderr) =
                output.map_err(|error| format!("spawn-failed: {program} failed: {error}"))?;
            Ok(ExecOutput {
                code: status.code().unwrap_or(-1),
                stdout: String::from_utf8_lossy(&stdout).into_owned(),
                stderr: String::from_utf8_lossy(&stderr).into_owned(),
            })
        }
        _ = tokio::time::sleep(Duration::from_millis(timeout_ms)) => {
            Err(format!("timeout: {program} did not finish in {timeout_ms} ms"))
        }
        _ = cancelled => Err("cancelled: the run was stopped".to_string()),
    }
}

/// herdr_exec without the Tauri state wrapper. Public for the tests.
#[allow(clippy::too_many_arguments)]
pub async fn exec(
    jobs: &Jobs,
    target: HerdrTarget,
    args: Vec<String>,
    timeout_ms: u64,
    job_id: Option<String>,
    input: Option<String>,
    cwd: Option<String>,
    on_line: Option<OnLine>,
) -> Result<ExecOutput, String> {
    let cancel = job_id.as_ref().map(|id| {
        let (sender, receiver) = oneshot::channel();
        jobs.0.lock().unwrap().insert(id.clone(), sender);
        receiver
    });
    let result = run(
        &target,
        &args,
        timeout_ms,
        cancel,
        input.as_deref(),
        cwd.as_deref(),
        on_line,
    )
    .await;
    if let Some(id) = &job_id {
        jobs.0.lock().unwrap().remove(id);
    }
    result
}

/// Runs herdr (or hc, or the program of a direct agent) with the arguments. input: text for the standard input, then
/// closed. cwd: the working folder, kind direct only. on_line: a JS Channel that gets each line of stdout while the
/// program runs (Option<Channel> is not a command argument, so the id and the webview make the channel).
/// A non-zero exit code is a result; errors are "<kind>: <message>".
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn herdr_exec(
    webview: Webview,
    jobs: State<'_, Jobs>,
    target: HerdrTarget,
    args: Vec<String>,
    timeout_ms: u64,
    job_id: Option<String>,
    input: Option<String>,
    cwd: Option<String>,
    on_line: Option<JavaScriptChannelId>,
) -> Result<ExecOutput, String> {
    let on_line = on_line.map(|id| {
        let channel: Channel<String> = id.channel_on(webview);
        // A send error (the webview is gone) only stops the stream, not the run.
        Box::new(move |line: String| {
            let _ = channel.send(line);
        }) as OnLine
    });
    exec(&jobs, target, args, timeout_ms, job_id, input, cwd, on_line).await
}

#[tauri::command]
pub fn herdr_cancel(jobs: State<'_, Jobs>, job_id: String) {
    jobs.cancel(&job_id);
}

/// The first file of the folders, in order, with one of the names (in this order in each folder). Windows: the
/// names get the ".exe" suffix (hc.exe).
pub fn find_program(dirs: &[PathBuf], names: &[&str]) -> Option<String> {
    dirs.iter()
        .flat_map(|dir| names.iter().map(move |name| dir.join(format!("{name}{}", env::consts::EXE_SUFFIX))))
        .find(|path| path.is_file())
        .map(|path| path.to_string_lossy().into_owned())
}

/// PATH first, then the usual install folders. The app started from the desktop menu often has no ~/.local/bin in
/// PATH. On Windows, the installer of Herdr 2 puts hc.exe in %LOCALAPPDATA%\Programs\herdr-core and adds it to the
/// user PATH, but Toko keeps the PATH of its start.
pub(crate) fn program_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = env::var_os("PATH")
        .map(|path| env::split_paths(&path).collect())
        .unwrap_or_default();
    if let Some(home) = home() {
        dirs.push(PathBuf::from(&home).join(".local/bin"));
        dirs.push(PathBuf::from(&home).join(".cargo/bin"));
    }
    if let Some(local) = env::var_os("LOCALAPPDATA").filter(|_| cfg!(windows)) {
        dirs.push(PathBuf::from(local).join("Programs").join("herdr-core"));
    }
    dirs.push("/usr/local/bin".into());
    dirs.push("/opt/homebrew/bin".into());
    dirs
}

/// Path of herdr on this computer, or None.
#[tauri::command]
pub fn herdr_locate() -> Option<String> {
    find_program(&program_dirs(), &["herdr"])
}

/// Path of hc (Herdr 2) on this computer: hc, then herdr-core in each folder. Or None.
#[tauri::command]
pub fn herdr_locate_hc() -> Option<String> {
    find_program(&program_dirs(), &["hc", "herdr-core"])
}

/// The paths of the agent programs of the direct agents on this computer (change direct-agents).
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct DirectPrograms {
    pub claude: Option<String>,
    pub pi: Option<String>,
}

/// Paths of claude and pi on this computer, in the folders of herdr_locate.
#[tauri::command]
pub fn herdr_locate_direct() -> DirectPrograms {
    let dirs = program_dirs();
    DirectPrograms {
        claude: find_program(&dirs, &["claude"]),
        pi: find_program(&dirs, &["pi"]),
    }
}

/// The arguments that start the server: `server start` for hc, `server` for herdr. Another program: invalid-program.
fn server_args(program: &str) -> Result<&'static [&'static str], String> {
    if valid_hc_program(program) {
        return Ok(&["server", "start"]);
    }
    check_program(program)?;
    Ok(&["server"])
}

/// Starts `herdr server` (or `hc server start`) detached, in its own process group: it survives Toko.
#[tauri::command]
pub fn herdr_start_server(program: String) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        let args = server_args(&program)?;
        let program = expand_home(&program, home().as_deref());
        let mut child = std::process::Command::new(&program)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .process_group(0)
            .spawn()
            .map_err(|error| spawn_error(&program, error))?;
        // Reap the server when it exits while Toko runs, so it does not stay as a zombie.
        std::thread::spawn(move || child.wait());
        Ok(())
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let args = server_args(&program)?;
        let mut child = std::process::Command::new(&program)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP: no console window, and the server survives Toko.
            .creation_flags(0x0000_0008 | 0x0000_0200)
            .spawn()
            .map_err(|error| spawn_error(&program, error))?;
        std::thread::spawn(move || child.wait());
        Ok(())
    }
    #[cfg(not(any(unix, windows)))]
    {
        server_args(&program)?;
        Err("unsupported: Toko starts the Herdr server only on Linux, macOS and Windows".to_string())
    }
}

/// The installer of Herdr 2 (hc) of herdr.dev, run when the user accepts it in the settings: it downloads the
/// latest release and puts hc (and herdr-app) in ~/.local/bin, without sudo. Minutes at most: a download.
const INSTALL_TIMEOUT: Duration = Duration::from_secs(600);

async fn installer_output(program: &str, args: &[&str]) -> Result<ExecOutput, String> {
    let mut command = Command::new(program);
    no_console(&mut command);
    let output = tokio::time::timeout(
        INSTALL_TIMEOUT,
        command
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .output(),
    )
    .await
    .map_err(|_| format!("timeout: {program} did not finish in {} s", INSTALL_TIMEOUT.as_secs()))?
    .map_err(|error| spawn_error(program, error))?;
    Ok(ExecOutput {
        code: output.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    })
}

/// Installs Herdr 2 (hc) with the official installer of herdr.dev. Toko only runs it after the user accepted in
/// Settings > Herdr 2. A non-zero exit code is a result; errors are "<kind>: <message>".
#[tauri::command]
pub async fn herdr_install_hc() -> Result<ExecOutput, String> {
    #[cfg(unix)]
    return installer_output("sh", &["-c", "curl -fsSL https://releases.herdr.dev/core/install.sh | sh"]).await;
    #[cfg(not(unix))]
    return installer_output("powershell", &["-NoProfile", "-Command", "irm https://releases.herdr.dev/core/install.ps1 | iex"]).await;
}

/// Folder of the files that Toko copies for the agents (card images, change herdr-round-3, R9), under the home
/// folder of the host. herdr_clean_cache removes the old send folders (H43).
pub const CACHE_DIR: &str = ".cache/toko/herdr";

const FILE_TIMEOUT: Duration = Duration::from_secs(30);
/// The send folder and the file name of ".cache/toko/herdr/<send folder>/<file name>". Each of the two parts
/// starts with a letter or a digit (no ".", "..", or option) and has only letters, digits, ".", "_" and "-".
/// Another name: None.
pub fn cache_file_parts(name: &str) -> Option<(&str, &str)> {
    let (folder, file) = name
        .strip_prefix(CACHE_DIR)?
        .strip_prefix('/')?
        .split_once('/')?;
    (valid_part(folder) && valid_part(file)).then_some((folder, file))
}

/// True when the name starts with a letter or a digit and has only letters, digits, ".", "_" and "-".
fn valid_part(part: &str) -> bool {
    part.starts_with(|c: char| c.is_ascii_alphanumeric())
        && part
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

/// The remote shell command that writes the base64 text of its standard input, decoded, to
/// $HOME/.cache/toko/herdr/<folder>/<file> and prints the absolute path. The folder and the file are owner only.
/// It writes <file>.part first and then renames it, so a reader never sees a half file.
pub fn remote_write_command(folder: &str, file: &str) -> String {
    let dir = format!(
        "\"$HOME\"/{}",
        quote_posix(&format!("{CACHE_DIR}/{folder}"))
    );
    let path = format!("{dir}/{}", quote_posix(file));
    let part = format!("{dir}/{}", quote_posix(&format!("{file}.part")));
    format!(
        "umask 077 && mkdir -p {dir} && base64 -d > {part} && mv {part} {path} && printf %s {path}"
    )
}

/// Writes the decoded bytes to <home>/.cache/toko/herdr/<folder>/<file> on this computer (folders 700, file 600).
/// Returns the absolute path.
pub fn write_local(home: &std::path::Path, name: &str, data: &str) -> Result<String, String> {
    use base64::Engine;
    let (folder, file) = cache_file_parts(name).ok_or_else(|| invalid_name(name))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.trim())
        .map_err(|error| format!("write-failed: the image data is not valid base64: {error}"))?;
    let dir = home.join(CACHE_DIR).join(folder);
    let path = dir.join(file);
    let write = || -> io::Result<()> {
        let mut builder = std::fs::DirBuilder::new();
        builder.recursive(true);
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
            builder.mode(0o700);
            options.mode(0o600);
        }
        builder.create(&dir)?;
        io::Write::write_all(&mut options.open(&path)?, &bytes)
    };
    write().map_err(|error| format!("write-failed: {}: {error}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

fn invalid_name(name: &str) -> String {
    format!("invalid-target: {name} is not a file name of {CACHE_DIR}")
}

/// The command that runs the shell script on the host of the target: ssh to the SSH host, or
/// `<hc> exec --on <machine> -i -- sh -c <script>` for an hc machine. None: the host is this computer.
/// ssh_in_sh: ssh runs the script in sh (in_sh), else in the login shell of the host. hc always runs it in sh.
pub fn host_command(
    target: &HerdrTarget,
    script: String,
    ssh_in_sh: bool,
) -> Result<Option<Command>, String> {
    if is_hc(target)? {
        check_target(target)?;
        let Some(machine) = &target.machine else {
            return Ok(None);
        };
        let mut command = Command::new(expand_home(&target.program, home().as_deref()));
        command.args(["exec", "--on", machine, "-i", "--", "sh", "-c"]);
        command.arg(script);
        return Ok(Some(command));
    }
    let Some(ssh_target) = &target.ssh_target else {
        return Ok(None);
    };
    let remote = if ssh_in_sh { in_sh(&script) } else { script };
    ssh_command(ssh_target, remote).map(Some)
}

/// Runs the command of host_command with this standard input. The timeout drops the run future, so kill_on_drop
/// kills the command.
async fn host_output(mut command: Command, input: &[u8]) -> Result<std::process::Output, String> {
    use tokio::io::AsyncWriteExt;
    no_console(&mut command);
    let program = command
        .as_std()
        .get_program()
        .to_string_lossy()
        .into_owned();
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| spawn_error(&program, error))?;
    let mut stdin = child.stdin.take().expect("stdin is piped");
    let feed = async move {
        // A write error (the remote command stopped early) shows in the exit code and stderr.
        let _ = stdin.write_all(input).await;
    };
    let run = async { tokio::join!(feed, child.wait_with_output()).1 };
    tokio::time::timeout(FILE_TIMEOUT, run)
        .await
        .map_err(|_| {
            format!(
                "timeout: {program} did not finish in {} s",
                FILE_TIMEOUT.as_secs()
            )
        })?
        .map_err(|error| format!("spawn-failed: {program} failed: {error}"))
}

/// The first line of stderr that is not empty, else the exit code.
fn failure_reason(output: &std::process::Output) -> String {
    String::from_utf8_lossy(&output.stderr)
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("exit code {}", output.status.code().unwrap_or(-1)))
}

/// Writes a file of the send (base64 data) to .cache/toko/herdr/ in the home folder of the host: this computer, the
/// SSH host over ssh, or the hc machine over hc. Returns the absolute path on the host. Errors are "<kind>: <message>".
#[tauri::command]
pub async fn herdr_write_file(
    target: HerdrTarget,
    name: String,
    data: String,
) -> Result<String, String> {
    let (folder, file) = cache_file_parts(&name).ok_or_else(|| invalid_name(&name))?;
    let Some(command) = host_command(&target, remote_write_command(folder, file), false)? else {
        let home = home().ok_or_else(|| "write-failed: HOME is not set".to_string())?;
        return write_local(std::path::Path::new(&home), &name, &data);
    };
    let output = host_output(command, data.as_bytes()).await?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    // A remote .bashrc can print text first: the path is the end of the output, after the last new line.
    let path = stdout.rsplit('\n').next().unwrap_or_default();
    if output.status.success() && path.starts_with('/') {
        return Ok(path.to_string());
    }
    Err(format!("write-failed: {}", failure_reason(&output)))
}

/// The script runs in sh: the login shell of the host can be fish or another shell without this syntax.
fn in_sh(script: &str) -> String {
    format!("sh -c {}", quote_posix(script))
}

/// Line that the remote read prints before the file. A remote .bashrc can print text first.
pub const FILE_MARKER: &[u8] = b"TOKO-FILE-BEGIN\n";

/// The bytes after the first FILE_MARKER, or None when the output has no marker.
pub fn after_marker(stdout: &[u8]) -> Option<&[u8]> {
    stdout
        .windows(FILE_MARKER.len())
        .position(|window| window == FILE_MARKER)
        .map(|start| &stdout[start + FILE_MARKER.len()..])
}

/// The remote shell command that prints FILE_MARKER, then at most max_bytes + 1 bytes of
/// $HOME/.cache/toko/herdr/<folder>/<file>. No such file: exit code 3.
pub fn remote_read_command(folder: &str, file: &str, max_bytes: u64) -> String {
    in_sh(&read_script(folder, file, max_bytes))
}

/// The script of remote_read_command, without sh -c.
fn read_script(folder: &str, file: &str, max_bytes: u64) -> String {
    format!(
        "f=\"$HOME\"/{}/{}; [ -f \"$f\" ] || exit 3; echo TOKO-FILE-BEGIN; head -c {} \"$f\"",
        quote_posix(&format!("{CACHE_DIR}/{folder}")),
        quote_posix(file),
        max_bytes.saturating_add(1)
    )
}

/// The file text, or too-large when the bytes are more than max_bytes, or read-failed when they are not UTF-8.
fn file_text(bytes: Vec<u8>, max_bytes: u64, name: &str) -> Result<String, String> {
    if bytes.len() as u64 > max_bytes {
        return Err(format!(
            "too-large: {name} is larger than {max_bytes} bytes"
        ));
    }
    String::from_utf8(bytes).map_err(|_| format!("read-failed: {name} is not UTF-8 text"))
}

/// Reads <home>/<name> on this computer (name: as write_local). No such file: None.
pub fn read_local(
    home: &std::path::Path,
    name: &str,
    max_bytes: u64,
) -> Result<Option<String>, String> {
    use std::io::Read;
    cache_file_parts(name).ok_or_else(|| invalid_name(name))?;
    let path = home.join(name);
    let read_failed = |error: io::Error| format!("read-failed: {}: {error}", path.display());
    let file = match std::fs::File::open(&path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        file => file.map_err(read_failed)?,
    };
    // Read one byte more than the limit only: a large file is not read in full.
    let mut bytes = Vec::new();
    file.take(max_bytes.saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(read_failed)?;
    file_text(bytes, max_bytes, name).map(Some)
}

/// Reads ~/<name> on the host as UTF-8 text (H41). name: as herdr_write_file. No such file: None.
/// Errors are "<kind>: <message>": too-large when the file has more than max_bytes bytes.
#[tauri::command]
pub async fn herdr_read_file(
    target: HerdrTarget,
    name: String,
    max_bytes: u64,
) -> Result<Option<String>, String> {
    let (folder, file) = cache_file_parts(&name).ok_or_else(|| invalid_name(&name))?;
    let Some(command) = host_command(&target, read_script(folder, file, max_bytes), true)? else {
        let home = home().ok_or_else(|| "read-failed: HOME is not set".to_string())?;
        return read_local(std::path::Path::new(&home), &name, max_bytes);
    };
    let output = host_output(command, &[]).await?;
    match output.status.code() {
        Some(0) => match after_marker(&output.stdout) {
            Some(bytes) => file_text(bytes.to_vec(), max_bytes, &name).map(Some),
            None => Err(format!(
                "read-failed: the output of the host has no start line for {name}"
            )),
        },
        Some(3) => Ok(None),
        _ => Err(format!("read-failed: {}", failure_reason(&output))),
    }
}

/// Sub-folder of the cache that the cleaning keeps: the fixed work folder of the robots on an agent. The agent
/// trusts this folder once and does not ask again.
pub const ROBOTS_DIR: &str = "robots";

/// Sub-folder of the cache that the cleaning keeps: the cards that other computers send (change card-transfer).
pub const INBOX_DIR: &str = "inbox";

/// Sub-folder of the cache that the cleaning keeps: the mods that other computers send (change view-mods).
pub const MOD_INBOX_DIR: &str = "mod-inbox";

/// The remote shell command that removes the folders of $HOME/.cache/toko/herdr modified more than days days ago,
/// except ROBOTS_DIR, INBOX_DIR and MOD_INBOX_DIR. No cache folder: no error. find -P (the default) does not follow a link: a cache
/// folder that is a link has nothing to clean.
pub fn remote_clean_command(days: u64) -> String {
    in_sh(&clean_script(days))
}

/// The script of remote_clean_command, without sh -c.
fn clean_script(days: u64) -> String {
    format!(
        "d=\"$HOME\"/{}; [ -d \"$d\" ] || exit 0; find \"$d\" -mindepth 1 -maxdepth 1 -type d ! -name {ROBOTS_DIR} ! -name {INBOX_DIR} ! -name {MOD_INBOX_DIR} -mmin +{} -exec rm -rf {{}} +",
        quote_posix(CACHE_DIR),
        days.saturating_mul(24 * 60)
    )
}

/// Removes the direct sub-folders of <home>/.cache/toko/herdr modified more than days days ago, except ROBOTS_DIR,
/// INBOX_DIR and MOD_INBOX_DIR.
/// No cache folder, or a cache folder that is a link: no error. A folder that Toko cannot remove does not stop the
/// others; the first error is returned at the end.
pub fn clean_local(home: &std::path::Path, days: u64) -> Result<(), String> {
    let dir = home.join(CACHE_DIR);
    let failed = |path: &std::path::Path, error: io::Error| {
        format!("write-failed: {}: {error}", path.display())
    };
    // As find -P on the host: do not follow a link for the cache folder.
    match std::fs::symlink_metadata(&dir) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(failed(&dir, error)),
        Ok(metadata) if !metadata.is_dir() => return Ok(()),
        Ok(_) => {}
    }
    let entries = std::fs::read_dir(&dir).map_err(|error| failed(&dir, error))?;
    let limit = Duration::from_secs(days.saturating_mul(24 * 60 * 60));
    let mut first_error = None;
    for entry in entries {
        let result = entry.and_then(|entry| {
            // DirEntry::metadata does not follow a symbolic link: a link to a folder is not removed.
            let metadata = entry.metadata()?;
            let old = metadata.modified()?.elapsed().is_ok_and(|age| age > limit);
            let kept = [ROBOTS_DIR, INBOX_DIR, MOD_INBOX_DIR].iter().any(|name| entry.file_name() == *name);
            if metadata.is_dir() && old && !kept {
                std::fs::remove_dir_all(entry.path())?;
            }
            Ok(())
        });
        if let Err(error) = result {
            first_error.get_or_insert(failed(&dir, error));
        }
    }
    first_error.map_or(Ok(()), Err)
}

/// Removes the folders of ~/.cache/toko/herdr/ on the host that are older than days days (H43).
/// Errors are "<kind>: <message>".
#[tauri::command]
pub async fn herdr_clean_cache(target: HerdrTarget, days: u64) -> Result<(), String> {
    let Some(command) = host_command(&target, clean_script(days), true)? else {
        let home = home().ok_or_else(|| "write-failed: HOME is not set".to_string())?;
        return clean_local(std::path::Path::new(&home), days);
    };
    let output = host_output(command, &[]).await?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!("write-failed: {}", failure_reason(&output)))
    }
}

/// A file of the card inbox, as card_inbox_take returns it.
#[derive(serde::Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InboxFile {
    pub name: String,
    pub text: String,
}

/// A larger inbox file is renamed <name>.failed and never read.
pub const INBOX_MAX_BYTES: u64 = 50 * 1024 * 1024;

/// True for a file name that the card inbox reads: a valid_part that ends with ".json".
fn valid_inbox_name(name: &str) -> bool {
    valid_part(name) && name.ends_with(".json")
}

fn inbox_dir(home: &std::path::Path) -> PathBuf {
    home.join(CACHE_DIR).join(INBOX_DIR)
}

/// The *.json regular files of <home>/.cache/toko/herdr/inbox, oldest first (modified time). A file that is too
/// large or not UTF-8 is renamed <name>.failed and is not returned. Links, folders and other names are skipped.
/// No inbox folder: an empty list.
pub fn inbox_take(home: &std::path::Path) -> Result<Vec<InboxFile>, String> {
    use std::io::Read;
    let dir = inbox_dir(home);
    let entries = match std::fs::read_dir(&dir) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        entries => entries.map_err(|error| format!("read-failed: {}: {error}", dir.display()))?,
    };
    let mut found = Vec::new();
    for entry in entries.flatten() {
        // DirEntry::metadata does not follow a symbolic link: a link is not a regular file.
        let (Ok(name), Ok(metadata)) = (entry.file_name().into_string(), entry.metadata()) else {
            continue;
        };
        if metadata.is_file() && valid_inbox_name(&name) {
            found.push((metadata.modified().unwrap_or(std::time::UNIX_EPOCH), name));
        }
    }
    found.sort();
    let mut files = Vec::new();
    for (_, name) in found {
        // A file that Toko cannot read now (gone, no permission) stays for the next take.
        let mut bytes = Vec::new();
        let read = std::fs::File::open(dir.join(&name))
            .and_then(|file| file.take(INBOX_MAX_BYTES + 1).read_to_end(&mut bytes));
        if read.is_err() {
            continue;
        }
        match file_text(bytes, INBOX_MAX_BYTES, &name) {
            Ok(text) => files.push(InboxFile { name, text }),
            // A failed rename does not stop the other files: the next take tries again.
            Err(_) => {
                let _ = inbox_finish(home, &name, false);
            }
        }
    }
    Ok(files)
}

/// ok: removes <home>/.cache/toko/herdr/inbox/<name>. Not ok: renames it to <name>.failed. A missing file: Ok.
pub fn inbox_finish(home: &std::path::Path, name: &str, ok: bool) -> Result<(), String> {
    if !valid_inbox_name(name) {
        return Err(format!(
            "invalid-target: {name} is not a file name of {CACHE_DIR}/{INBOX_DIR}"
        ));
    }
    let dir = inbox_dir(home);
    let path = dir.join(name);
    let result = if ok {
        std::fs::remove_file(&path)
    } else {
        std::fs::rename(&path, dir.join(format!("{name}.failed")))
    };
    match result {
        Err(error) if error.kind() != io::ErrorKind::NotFound => {
            Err(format!("write-failed: {}: {error}", path.display()))
        }
        _ => Ok(()),
    }
}

/// The files of the card inbox of this computer (change card-transfer). Errors are "<kind>: <message>".
#[tauri::command]
pub async fn card_inbox_take() -> Result<Vec<InboxFile>, String> {
    let home = home().ok_or_else(|| "read-failed: HOME is not set".to_string())?;
    inbox_take(std::path::Path::new(&home))
}

/// Removes (ok) or renames to <name>.failed (not ok) a file of the card inbox. Errors are "<kind>: <message>".
#[tauri::command]
pub async fn card_inbox_finish(name: String, ok: bool) -> Result<(), String> {
    let home = home().ok_or_else(|| "write-failed: HOME is not set".to_string())?;
    inbox_finish(std::path::Path::new(&home), &name, ok)
}

fn trimmed(text: String) -> Option<String> {
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_string())
}

/// Name of this computer, for the "from" of a cards file. Windows: COMPUTERNAME. Else /proc/sys/kernel/hostname,
/// /etc/hostname, then the hostname program. No name: "another computer".
#[tauri::command]
pub fn local_hostname() -> String {
    let name = if cfg!(windows) {
        env::var("COMPUTERNAME").ok().and_then(trimmed)
    } else {
        let file = |path: &str| std::fs::read_to_string(path).ok().and_then(trimmed);
        file("/proc/sys/kernel/hostname")
            .or_else(|| file("/etc/hostname"))
            .or_else(|| {
                let output = std::process::Command::new("hostname").output().ok()?;
                String::from_utf8(output.stdout).ok().and_then(trimmed)
            })
    };
    name.unwrap_or_else(|| "another computer".to_string())
}
