//! View mods (change view-mods): a mod is a folder in `<app_data_dir>/mods` with a mod.json
//! and an HTML page (or a style sheet for a skin). The webview shows the page in a sandboxed iframe.
//! The `toko-mod` URL scheme serves the mod files and the SDK, with a CSP from the mod permissions.

use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::http::{header, Response};
use tauri::{AppHandle, Manager, Runtime, UriSchemeResponder};

use crate::mobile::mime_type;

const MANIFEST: &str = "mod.json";
const PERMISSIONS: [&str; 3] = ["read", "write", "network"];
const KINDS: [&str; 5] = ["view", "overlay", "skin", "window", "card"];
/// mods_stamp stops after this number of files.
const MAX_FILES: usize = 5000;
/// Base source list of the mod CSP: the two URL forms of the scheme (Windows uses the second).
pub const SOURCES: &str = "toko-mod: http://toko-mod.localhost";
/// URL folder of the SDK files. Mods load the SDK with `<script src="/_sdk/toko.js"></script>`.
pub const SDK_DIR: &str = "/_sdk/";
/// The SDK files: name, MIME type, text. `serve` gives them under SDK_DIR. `write_sdk` copies them into the mods folder.
const SDK_FILES: [(&str, &str, &str); 4] = [
    (
        "toko.js",
        "text/javascript; charset=utf-8",
        include_str!("../../mods/sdk/toko.js"),
    ),
    (
        "mock.js",
        "text/javascript; charset=utf-8",
        include_str!("../../mods/sdk/mock.js"),
    ),
    (
        "ui.js",
        "text/javascript; charset=utf-8",
        include_str!("../../mods/sdk/ui.js"),
    ),
    (
        "ui.css",
        "text/css; charset=utf-8",
        include_str!("../../mods/sdk/ui.css"),
    ),
];
/// mods_pack and mods_unpack refuse a mod with more file bytes.
const MAX_BUNDLE_BYTES: u64 = 20 * 1024 * 1024;
/// Folder of the mod bundles that other computers send, under `~/.cache/toko/herdr/`.
pub use crate::herdr::MOD_INBOX_DIR;
const CLAUDE_MD: &str = "Read AGENTS.md before you edit this mod.\n\n@AGENTS.md\n";

#[derive(Serialize, Debug, PartialEq)]
pub struct ModCommand {
    pub id: String,
    pub title: String,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModWindow {
    pub width: u64,
    pub height: u64,
    pub always_on_top: bool,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub kind: String,
    pub entry: String,
    pub description: String,
    pub permissions: Vec<String>,
    pub commands: Vec<ModCommand>,
    pub phone: bool,
    pub immersive: bool,
    pub card_tag: Option<String>,
    pub window: Option<ModWindow>,
    pub error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModsListing {
    dir: String,
    mods: Vec<ModInfo>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    name: String,
    #[serde(default)]
    version: String,
    kind: String,
    entry: Option<String>,
    #[serde(default)]
    description: String,
    #[serde(default)]
    permissions: Vec<String>,
    #[serde(default)]
    commands: Vec<Value>,
    #[serde(default)]
    phone: bool,
    #[serde(default)]
    immersive: bool,
    card_tag: Option<String>,
    window: Option<Value>,
}

/// The entry when mod.json has none: `style.css` for a skin, `index.html` for the other kinds.
fn default_entry(kind: &str) -> String {
    if kind == "skin" {
        "style.css"
    } else {
        "index.html"
    }
    .into()
}

/// True for `^[a-z0-9][a-z0-9-]{0,max-1}$`.
fn valid_slug(text: &str, max: usize) -> bool {
    let bytes = text.as_bytes();
    (1..=max).contains(&bytes.len())
        && bytes[0] != b'-'
        && bytes
            .iter()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-')
}

/// True for `^[a-z0-9][a-z0-9-]{0,63}$`.
pub fn valid_id(id: &str) -> bool {
    valid_slug(id, 64)
}

/// True when the path has only normal parts: no `..`, no `.`, not absolute, not empty.
fn relative_inside(path: &str) -> bool {
    !path.is_empty()
        && Path::new(path)
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
}

/// A palette command of mod.json: id `^[a-z0-9][a-z0-9-]{0,31}$`, title of 1 to 60 characters.
fn command_of(value: &Value) -> Option<ModCommand> {
    let id = value.get("id")?.as_str()?;
    let title = value.get("title")?.as_str()?;
    let valid = valid_slug(id, 32) && !title.trim().is_empty() && title.chars().count() <= 60;
    valid.then(|| ModCommand {
        id: id.into(),
        title: title.into(),
    })
}

/// The window of mod.json with its defaults (360 x 240, always on top). None when it is not valid.
fn window_of(value: Option<&Value>) -> Option<ModWindow> {
    if value.is_some_and(|v| !v.is_object()) {
        return None;
    }
    let field = |key| value.and_then(|v| v.get(key));
    let size = |key, default| match field(key) {
        None => Some(default),
        Some(v) => v.as_u64().filter(|n| (120..=2000).contains(n)),
    };
    let always_on_top = match field("alwaysOnTop") {
        None => true,
        Some(v) => v.as_bool()?,
    };
    Some(ModWindow {
        width: size("width", 360)?,
        height: size("height", 240)?,
        always_on_top,
    })
}

/// The checked commands, cardTag and window of the manifest, or the first error.
#[allow(clippy::type_complexity)]
fn check(
    m: &Manifest,
    entry: &str,
    dir: &Path,
) -> Result<(Vec<ModCommand>, Option<String>, Option<ModWindow>), String> {
    if !KINDS.contains(&m.kind.as_str()) {
        return Err(format!("Kind \"{}\" is not supported.", m.kind));
    }
    if let Some(p) = m
        .permissions
        .iter()
        .find(|p| !PERMISSIONS.contains(&p.as_str()))
    {
        return Err(format!("Unknown permission \"{p}\"."));
    }
    let commands = if m.kind == "skin" {
        Vec::new()
    } else {
        m.commands
            .iter()
            .enumerate()
            .map(|(i, c)| command_of(c).ok_or(format!("Command {} is not valid.", i + 1)))
            .collect::<Result<_, _>>()?
    };
    let card_tag = match &m.card_tag {
        _ if m.kind != "card" => None,
        Some(tag) if valid_slug(tag, 32) => Some(tag.clone()),
        _ => return Err("A card mod needs a cardTag.".into()),
    };
    let window = if m.kind == "window" {
        Some(window_of(m.window.as_ref()).ok_or("The window size is not valid.")?)
    } else {
        None
    };
    if !relative_inside(entry) {
        return Err(format!(
            "The entry {entry} must be a relative path in the mod folder."
        ));
    }
    if !dir.join(entry).is_file() {
        return Err(format!("The entry file {entry} does not exist."));
    }
    Ok((commands, card_tag, window))
}

/// The mod info from `<dir>/mod.json`. A bad manifest gives a mod with an error, never a failure.
pub fn read_mod(id: &str, dir: &Path) -> ModInfo {
    let mut info = ModInfo {
        id: id.into(),
        name: id.into(),
        version: String::new(),
        kind: String::new(),
        entry: default_entry(""),
        description: String::new(),
        permissions: Vec::new(),
        commands: Vec::new(),
        phone: false,
        immersive: false,
        card_tag: None,
        window: None,
        error: None,
    };
    let text = match fs::read_to_string(dir.join(MANIFEST)) {
        Ok(text) => text,
        Err(_) => {
            info.error = Some("The file mod.json does not exist.".into());
            return info;
        }
    };
    let manifest: Manifest = match serde_json::from_str(&text) {
        Ok(manifest) => manifest,
        Err(e) => {
            info.error = Some(format!("The file mod.json is not valid: {e}."));
            return info;
        }
    };
    if manifest.name.trim().is_empty() {
        info.error = Some("The name in mod.json is empty.".into());
        return info;
    }
    let entry = manifest
        .entry
        .clone()
        .unwrap_or_else(|| default_entry(&manifest.kind));
    match check(&manifest, &entry, dir) {
        Ok((commands, card_tag, window)) => {
            info.commands = commands;
            info.card_tag = card_tag;
            info.window = window;
        }
        Err(error) => info.error = Some(error),
    }
    info.phone = manifest.phone && manifest.kind == "view";
    info.immersive = manifest.immersive && manifest.kind == "view";
    info.name = manifest.name;
    info.version = manifest.version;
    info.kind = manifest.kind;
    info.entry = entry;
    info.description = manifest.description;
    info.permissions = manifest.permissions;
    info
}

/// The mods of the folder, sorted by id. Creates the folder. Ignores files and invalid ids.
/// A mod folder can be a symbolic link (a mod in development elsewhere).
pub fn list_mods(root: &Path) -> io::Result<Vec<ModInfo>> {
    fs::create_dir_all(root)?;
    let mut mods = Vec::new();
    for entry in fs::read_dir(root)? {
        let path = entry?.path();
        let Some(id) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if valid_id(id) && path.is_dir() {
            mods.push(read_mod(id, &path));
        }
    }
    mods.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(mods)
}

/// Writes the SDK files into `<root>/_sdk/`, so that a simple web server of the mods folder can show a mod
/// outside Toko (mock mode). Writes a file only when its text changed. `list_mods` ignores `_sdk`: not a valid id.
pub fn write_sdk(root: &Path) -> io::Result<()> {
    let dir = root.join(SDK_DIR.trim_matches('/'));
    fs::create_dir_all(&dir)?;
    for (name, _, text) in SDK_FILES {
        let path = dir.join(name);
        if fs::read(&path).ok().as_deref() != Some(text.as_bytes()) {
            fs::write(path, text)?;
        }
    }
    Ok(())
}

/// The latest modification time (ms since epoch) of the files and folders under the folder.
/// Folders count too: a delete or a rename changes only the folder time.
/// Skips symbolic links, node_modules and .git. Stops after MAX_FILES files.
pub fn stamp(dir: &Path) -> io::Result<u64> {
    let millis = |m: &fs::Metadata| {
        m.modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_millis() as u64)
    };
    let mut latest = millis(&fs::metadata(dir)?);
    let mut stack = vec![dir.to_path_buf()];
    let mut files = 0;
    while let Some(folder) = stack.pop() {
        for entry in fs::read_dir(&folder)? {
            let entry = entry?;
            let file_type = entry.file_type()?;
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                if entry.file_name() != "node_modules" && entry.file_name() != ".git" {
                    latest = latest.max(millis(&entry.metadata()?));
                    stack.push(entry.path());
                }
            } else {
                latest = latest.max(millis(&entry.metadata()?));
                files += 1;
                if files >= MAX_FILES {
                    return Ok(latest);
                }
            }
        }
    }
    Ok(latest)
}

/// The CSP of a mod page. `base`: the origin of the mod files (SOURCES on the desktop, the phone server origin
/// on the phone). `network` adds `https:` to the fetch directives.
pub fn csp(base: &str, network: bool) -> String {
    let s = if network {
        format!("{base} https:")
    } else {
        base.to_string()
    };
    format!(
        "default-src {base}; script-src {s} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; \
         style-src {s} 'unsafe-inline'; img-src {s} data: blob:; media-src {s} data: blob:; \
         font-src {s} data:; connect-src {s} data: blob:; worker-src {base} blob:; frame-src 'none'; \
         object-src 'none'; base-uri 'none'; form-action 'none'"
    )
}

/// Decodes `%XX` sequences. None for a bad sequence or a result that is not UTF-8.
fn percent_decode(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// The mod id and the canonical file of a URL path `/<id>/<path>`. None when the id is not valid,
/// the path has `..` or is absolute, or the canonical file is not a regular file in the canonical mod folder.
pub fn resolve(root: &Path, url_path: &str) -> Option<(String, PathBuf)> {
    let decoded = percent_decode(url_path)?;
    let (id, rest) = decoded.trim_start_matches('/').split_once('/')?;
    if !valid_id(id) || !relative_inside(rest) {
        return None;
    }
    let mod_dir = fs::canonicalize(root.join(id)).ok()?;
    let file = fs::canonicalize(mod_dir.join(rest)).ok()?;
    (file.starts_with(&mod_dir) && file.is_file()).then(|| (id.to_string(), file))
}

/// The answer to a URL path `/<id>/<path>` or `/_sdk/<file>`. 404 for a bad path, an unknown SDK file
/// or a mod with an error. `base`: see csp.
pub fn serve(root: &Path, url_path: &str, base: &str) -> Response<Vec<u8>> {
    if let Some(name) = url_path.strip_prefix(SDK_DIR) {
        return match SDK_FILES.iter().find(|(file, _, _)| *file == name) {
            Some((_, mime, text)) => {
                response(200, mime, &csp(base, false), text.as_bytes().to_vec())
            }
            None => not_found(base),
        };
    }
    let found = resolve(root, url_path).and_then(|(id, file)| {
        let info = read_mod(&id, &root.join(&id));
        if info.error.is_some() {
            return None;
        }
        let bytes = fs::read(&file).ok()?;
        let name = file.to_string_lossy().to_ascii_lowercase();
        let mime = mime_type(&name);
        let mime = if mime.starts_with("text/") {
            format!("{mime}; charset=utf-8")
        } else {
            mime.to_string()
        };
        let network = info.permissions.iter().any(|p| p == "network");
        Some((mime, csp(base, network), bytes))
    });
    match found {
        Some((mime, policy, bytes)) => response(200, &mime, &policy, bytes),
        None => not_found(base),
    }
}

fn not_found(base: &str) -> Response<Vec<u8>> {
    response(
        404,
        "text/plain; charset=utf-8",
        &csp(base, false),
        b"Not found.".to_vec(),
    )
}

fn response(status: u16, mime: &str, policy: &str, bytes: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::CONTENT_SECURITY_POLICY, policy)
        // The iframe has an opaque origin (null): module scripts and fetch of mod files use CORS.
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(bytes)
        .expect("valid response")
}

/// Handler of the `toko-mod` scheme: `toko-mod://localhost/<id>/<path>`, or
/// `http://toko-mod.localhost/<id>/<path>` on Windows. Reads the file on a blocking thread.
pub fn protocol<R: Runtime>(app: &AppHandle<R>, url_path: &str, responder: UriSchemeResponder) {
    let root = mods_dir(app);
    let url_path = url_path.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        responder.respond(match root {
            Ok(root) => serve(&root, &url_path, SOURCES),
            Err(_) => not_found(SOURCES),
        })
    });
}

/// `<app_data_dir>/mods`.
pub fn mods_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("mods"))
}

#[tauri::command]
pub fn mods_list(app: AppHandle) -> Result<ModsListing, String> {
    let dir = mods_dir(&app)?;
    let mods = list_mods(&dir).map_err(|e| e.to_string())?;
    // The copy of the SDK is for mod authors only: a failure does not stop the list.
    if let Err(error) = write_sdk(&dir) {
        eprintln!("Toko: the SDK could not be copied into the mods folder: {error}");
    }
    Ok(ModsListing {
        dir: dir.to_string_lossy().into_owned(),
        mods,
    })
}

#[tauri::command]
pub fn mods_stamp(app: AppHandle, id: String) -> Result<u64, String> {
    if !valid_id(&id) {
        return Err(format!("The mod id {id} is not valid."));
    }
    let dir = mods_dir(&app)?.join(&id);
    let dir = fs::canonicalize(&dir).map_err(|_| format!("The mod {id} does not exist."))?;
    stamp(&dir).map_err(|e| e.to_string())
}

fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// `<resource_dir>/mods`: the bundled examples, the templates and AGENTS.md (bundle.resources).
fn bundled_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(app.path().resource_dir().map_err(text)?.join("mods"))
}

/// Writes the name and the kind into `<dir>/mod.json` and keeps the other fields. Kind `skin` also sets
/// the entry to `style.css`.
fn rewrite_manifest(dir: &Path, name: Option<&str>, kind: Option<&str>) -> Result<(), String> {
    if name.is_none() && kind.is_none() {
        return Ok(());
    }
    let path = dir.join(MANIFEST);
    let content = fs::read_to_string(&path).map_err(text)?;
    let mut manifest: serde_json::Map<String, Value> = serde_json::from_str(&content)
        .map_err(|e| format!("The file mod.json is not valid: {e}."))?;
    if let Some(name) = name {
        manifest.insert("name".into(), name.into());
    }
    if let Some(kind) = kind {
        manifest.insert("kind".into(), kind.into());
        if kind == "skin" {
            manifest.insert("entry".into(), "style.css".into());
        }
        // A card mod needs a tag: the mod id, cut to the 32 characters of a cardTag.
        if kind == "card" && !manifest.contains_key("cardTag") {
            let id = dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let tag: String = id.chars().take(32).collect();
            manifest.insert("cardTag".into(), tag.trim_end_matches('-').into());
        }
    }
    let json = serde_json::to_string_pretty(&manifest).map_err(text)?;
    fs::write(path, json + "\n").map_err(text)
}

/// Copies the bundled source (`template`, `template-agents` or `example:<name>`) into `<root>/<id>`, writes the name and the kind
/// when given, and writes AGENTS.md and CLAUDE.md when the mod has none. `bundled`: see bundled_dir.
pub fn install(
    bundled: &Path,
    root: &Path,
    source: &str,
    id: &str,
    name: Option<&str>,
    kind: Option<&str>,
) -> Result<ModInfo, String> {
    if !valid_id(id) {
        return Err(format!("The mod id {id} is not valid."));
    }
    let from = match source.strip_prefix("example:") {
        None if source == "template" || source == "template-agents" => bundled.join(source),
        Some(example) if valid_id(example) => bundled.join("examples").join(example),
        _ => return Err(format!("The source {source} is not valid.")),
    };
    if !from.is_dir() {
        return Err(format!("The source {source} does not exist."));
    }
    let dir = root.join(id);
    if fs::symlink_metadata(&dir).is_ok() {
        return Err(format!("A mod with the id {id} exists already."));
    }
    fs::create_dir_all(root).map_err(text)?;
    let fill = || -> Result<(), String> {
        crate::copy_dir(&from, &dir).map_err(text)?;
        rewrite_manifest(&dir, name, kind)?;
        add_agent_files(bundled, &dir)
    };
    if let Err(error) = fill() {
        let _ = fs::remove_dir_all(&dir);
        return Err(error);
    }
    Ok(read_mod(id, &dir))
}

/// Writes AGENTS.md (the bundled guide) and CLAUDE.md into the mod folder `dir` when the mod has none.
fn add_agent_files(bundled: &Path, dir: &Path) -> Result<(), String> {
    let agents = dir.join("AGENTS.md");
    if !agents.exists() {
        fs::copy(bundled.join("AGENTS.md"), agents).map_err(text)?;
    }
    let claude = dir.join("CLAUDE.md");
    if !claude.exists() {
        fs::write(claude, CLAUDE_MD).map_err(text)?;
    }
    Ok(())
}

/// Moves `<root>/<id>` to `<root>/.old/<id>-<unix seconds>` and returns the new path.
/// `list_mods` ignores `.old`: not a valid id.
pub fn back_up(root: &Path, id: &str) -> Result<PathBuf, String> {
    let old = root.join(".old");
    fs::create_dir_all(&old).map_err(text)?;
    let seconds = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(text)?
        .as_secs();
    let to = old.join(format!("{id}-{seconds}"));
    fs::rename(root.join(id), &to).map_err(text)?;
    Ok(to)
}

/// Replaces the installed mod `<root>/<id>` with the bundled example `id`. The old folder goes to `.old`
/// (see back_up). When the copy fails, the old folder comes back. `bundled`: see bundled_dir.
pub fn update(bundled: &Path, root: &Path, id: &str) -> Result<ModInfo, String> {
    if !valid_id(id) {
        return Err(format!("The mod id {id} is not valid."));
    }
    let from = bundled.join("examples").join(id);
    if !from.is_dir() {
        return Err(format!("The example {id} does not exist."));
    }
    let dir = root.join(id);
    if fs::symlink_metadata(&dir).is_err() {
        return Err(format!("The mod {id} is not installed."));
    }
    let backup = back_up(root, id)?;
    let fill = || -> Result<(), String> {
        crate::copy_dir(&from, &dir).map_err(text)?;
        add_agent_files(bundled, &dir)
    };
    if let Err(error) = fill() {
        let _ = fs::remove_dir_all(&dir);
        let _ = fs::rename(&backup, &dir);
        return Err(error);
    }
    Ok(read_mod(id, &dir))
}

/// A mod as one JSON text, to send it to another computer.
#[derive(Serialize, Deserialize)]
struct Bundle {
    id: String,
    files: Vec<BundleFile>,
}

/// path: relative, with `/`. data: base64.
#[derive(Serialize, Deserialize)]
struct BundleFile {
    path: String,
    data: String,
}

/// The bundle of `<root>/<id>`: its regular files, without node_modules, .git and symbolic links.
pub fn pack(root: &Path, id: &str) -> Result<String, String> {
    if !valid_id(id) {
        return Err(format!("The mod id {id} is not valid."));
    }
    let dir =
        fs::canonicalize(root.join(id)).map_err(|_| format!("The mod {id} does not exist."))?;
    let mut files = Vec::new();
    let mut total = 0;
    let mut stack = vec![dir.clone()];
    while let Some(folder) = stack.pop() {
        for entry in fs::read_dir(&folder).map_err(text)? {
            let entry = entry.map_err(text)?;
            // DirEntry::file_type does not follow a symbolic link: a link is neither a folder nor a file.
            let file_type = entry.file_type().map_err(text)?;
            let path = entry.path();
            if file_type.is_dir() {
                if entry.file_name() != "node_modules" && entry.file_name() != ".git" {
                    stack.push(path);
                }
            } else if file_type.is_file() {
                total += entry.metadata().map_err(text)?.len();
                if total > MAX_BUNDLE_BYTES {
                    return Err(format!("The mod {id} is larger than 20 MB."));
                }
                let relative = path.strip_prefix(&dir).map_err(text)?;
                let parts: Option<Vec<&str>> = relative.iter().map(|p| p.to_str()).collect();
                let name = parts
                    .ok_or_else(|| format!("The file name {} is not valid.", relative.display()))?
                    .join("/");
                let data = STANDARD.encode(fs::read(&path).map_err(text)?);
                files.push(BundleFile { path: name, data });
            }
        }
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    serde_json::to_string(&Bundle {
        id: id.into(),
        files,
    })
    .map_err(text)
}

/// Writes the mod of the bundle into `<root>/<id>`, then adds AGENTS.md and CLAUDE.md (see add_agent_files).
/// When `<root>/<id>` exists: `replace` moves it to `.old` (see back_up) and writes in its place, and puts it back
/// when the write fails. Else the mod gets `<id>-2`, `<id>-3`... `bundled`: see bundled_dir.
pub fn unpack(bundled: &Path, root: &Path, bundle: &str, replace: bool) -> Result<ModInfo, String> {
    let invalid = || "The mod bundle is not valid.".to_string();
    let bundle: Bundle = serde_json::from_str(bundle).map_err(|_| invalid())?;
    if !valid_id(&bundle.id) {
        return Err(format!("The mod id {} is not valid.", bundle.id));
    }
    let mut files = Vec::new();
    let mut total = 0;
    for file in &bundle.files {
        if !relative_inside(&file.path) {
            return Err(format!(
                "The path {} in the mod bundle is not valid.",
                file.path
            ));
        }
        let bytes = STANDARD.decode(&file.data).map_err(|_| invalid())?;
        total += bytes.len() as u64;
        if total > MAX_BUNDLE_BYTES {
            return Err("The mod bundle is larger than 20 MB.".into());
        }
        files.push((&file.path, bytes));
    }
    fs::create_dir_all(root).map_err(text)?;
    let mut id = bundle.id.clone();
    let mut backup = None;
    if replace && fs::symlink_metadata(root.join(&id)).is_ok() {
        backup = Some(back_up(root, &id)?);
    }
    for n in 2.. {
        if fs::symlink_metadata(root.join(&id)).is_err() {
            break;
        }
        id = format!("{}-{n}", bundle.id);
    }
    if !valid_id(&id) {
        return Err(format!("The mod id {id} is not valid."));
    }
    let dir = root.join(&id);
    let put_back = || {
        if let Some(backup) = &backup {
            let _ = fs::rename(backup, &dir);
        }
    };
    if let Err(error) = fs::create_dir(&dir) {
        put_back();
        return Err(text(error));
    }
    let write = || -> Result<(), String> {
        for (path, bytes) in &files {
            let target = dir.join(path);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(text)?;
            }
            fs::write(target, bytes).map_err(text)?;
        }
        add_agent_files(bundled, &dir)
    };
    if let Err(error) = write() {
        let _ = fs::remove_dir_all(&dir);
        put_back();
        return Err(error);
    }
    Ok(read_mod(&id, &dir))
}

/// The texts of the `*.json` regular files of `<home>/.cache/toko/herdr/mod-inbox/`, sorted by name. Each file
/// returned is deleted. A file that Toko cannot read or delete now stays for the next take. A file too large
/// or not UTF-8 is deleted and not returned. No inbox folder: an empty list.
pub fn inbox_take(home: &Path) -> Result<Vec<String>, String> {
    let dir = home.join(crate::herdr::CACHE_DIR).join(MOD_INBOX_DIR);
    let entries = match fs::read_dir(&dir) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        entries => entries.map_err(text)?,
    };
    let mut found: Vec<(PathBuf, u64)> = entries
        .flatten()
        .filter_map(|entry| {
            // DirEntry::metadata does not follow a symbolic link: a link is not a regular file.
            let metadata = entry.metadata().ok().filter(|m| m.is_file())?;
            let path = entry.path();
            (path.extension()? == "json").then_some((path, metadata.len()))
        })
        .collect();
    found.sort();
    let mut texts = Vec::new();
    for (path, len) in found {
        // Base64 makes a bundle 4/3 larger than its files.
        if len > 2 * MAX_BUNDLE_BYTES {
            let _ = fs::remove_file(&path);
            continue;
        }
        let Ok(bytes) = fs::read(&path) else {
            continue;
        };
        let content = String::from_utf8(bytes);
        if fs::remove_file(&path).is_ok() {
            texts.extend(content.ok());
        }
    }
    Ok(texts)
}

/// The text of a mod bundle file (a `.tokomod` file of the website). Refuses a file larger than 2 * MAX_BUNDLE_BYTES
/// (base64 makes a bundle 4/3 larger than its files) or not UTF-8.
pub fn read_bundle(path: &Path) -> Result<String, String> {
    if fs::metadata(path).map_err(text)?.len() > 2 * MAX_BUNDLE_BYTES {
        return Err("The file is larger than 40 MB.".into());
    }
    String::from_utf8(fs::read(path).map_err(text)?)
        .map_err(|_| "This file is not a Toko mod.".into())
}

/// The bundled example mods.
#[tauri::command(async)]
pub fn mods_examples(app: AppHandle) -> Result<Vec<ModInfo>, String> {
    list_mods(&bundled_dir(&app)?.join("examples")).map_err(text)
}

/// Installs the template or an example as the mod `id`. See install.
#[tauri::command(async)]
pub fn mods_install(
    app: AppHandle,
    source: String,
    id: String,
    name: Option<String>,
    kind: Option<String>,
) -> Result<ModInfo, String> {
    install(
        &bundled_dir(&app)?,
        &mods_dir(&app)?,
        &source,
        &id,
        name.as_deref(),
        kind.as_deref(),
    )
}

/// Replaces the installed mod `id` with the bundled example `id`. See update.
#[tauri::command(async)]
pub fn mods_update(app: AppHandle, id: String) -> Result<ModInfo, String> {
    update(&bundled_dir(&app)?, &mods_dir(&app)?, &id)
}

/// The bundle JSON of a mod. See pack.
#[tauri::command(async)]
pub fn mods_pack(app: AppHandle, id: String) -> Result<String, String> {
    pack(&mods_dir(&app)?, &id)
}

/// Writes the mod of a bundle into the mods folder. See unpack.
#[tauri::command(async)]
pub fn mods_unpack(app: AppHandle, bundle: String, replace: bool) -> Result<ModInfo, String> {
    unpack(&bundled_dir(&app)?, &mods_dir(&app)?, &bundle, replace)
}

/// The mod bundles that other computers sent to this computer. See inbox_take.
#[tauri::command(async)]
pub fn mods_inbox_take(app: AppHandle) -> Result<Vec<String>, String> {
    inbox_take(&app.path().home_dir().map_err(text)?)
}

/// The text of a mod bundle file (Import... in Settings > Mods). See read_bundle.
#[tauri::command(async)]
pub fn mods_read_bundle(path: String) -> Result<String, String> {
    read_bundle(Path::new(&path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    /// A new empty folder under the temp folder.
    fn temp(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("toko-mods-{name}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// A mod folder `<root>/<id>` with the manifest text and an index.html.
    fn make_mod(root: &Path, id: &str, manifest: &str) -> PathBuf {
        let dir = root.join(id);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(MANIFEST), manifest).unwrap();
        fs::write(dir.join("index.html"), "<p>Hello</p>").unwrap();
        dir
    }

    fn error_of(manifest: &str) -> Option<String> {
        let root = temp("error");
        let info = read_mod("m", &make_mod(&root, "m", manifest));
        fs::remove_dir_all(root).unwrap();
        info.error
    }

    #[test]
    fn id_check() {
        for id in ["a", "hello", "my-mod-2", "0x", &"a".repeat(64)] {
            assert!(valid_id(id), "{id}");
        }
        for id in [
            "",
            "-a",
            "Hello",
            "a_b",
            "a.b",
            "..",
            "a/b",
            &"a".repeat(65),
        ] {
            assert!(!valid_id(id), "{id}");
        }
    }

    #[test]
    fn valid_manifest() {
        let root = temp("valid");
        let dir = make_mod(
            &root,
            "hello",
            r#"{"name":"Hello","version":"0.1.0","kind":"view","permissions":["read","network"]}"#,
        );
        assert_eq!(
            read_mod("hello", &dir),
            ModInfo {
                id: "hello".into(),
                name: "Hello".into(),
                version: "0.1.0".into(),
                kind: "view".into(),
                entry: "index.html".into(),
                description: String::new(),
                permissions: vec!["read".into(), "network".into()],
                commands: Vec::new(),
                phone: false,
                immersive: false,
                card_tag: None,
                window: None,
                error: None,
            }
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn manifest_errors() {
        let root = temp("missing");
        fs::create_dir_all(root.join("m")).unwrap();
        let info = read_mod("m", &root.join("m"));
        assert_eq!(info.name, "m");
        assert_eq!(
            info.error.as_deref(),
            Some("The file mod.json does not exist.")
        );
        fs::remove_dir_all(root).unwrap();

        let bad = error_of("{not json").unwrap();
        assert!(bad.starts_with("The file mod.json is not valid:"), "{bad}");
        let missing = error_of(r#"{"kind":"view"}"#).unwrap();
        assert!(missing.contains("missing field `name`"), "{missing}");
        assert_eq!(
            error_of(r#"{"name":" ","kind":"view"}"#).as_deref(),
            Some("The name in mod.json is empty.")
        );
        assert_eq!(
            error_of(r#"{"name":"A","kind":"panel"}"#).as_deref(),
            Some("Kind \"panel\" is not supported.")
        );
        assert_eq!(
            error_of(r#"{"name":"A","kind":"view","permissions":["read","root"]}"#).as_deref(),
            Some("Unknown permission \"root\".")
        );
        assert_eq!(
            error_of(r#"{"name":"A","kind":"view","entry":"main.html"}"#).as_deref(),
            Some("The entry file main.html does not exist.")
        );
        for entry in ["../index.html", "/etc/passwd", "./index.html"] {
            let manifest = format!(r#"{{"name":"A","kind":"view","entry":"{entry}"}}"#);
            assert_eq!(
                error_of(&manifest),
                Some(format!(
                    "The entry {entry} must be a relative path in the mod folder."
                ))
            );
        }
    }

    #[test]
    fn list_sorted_and_filtered() {
        let root = temp("list").join("mods");
        assert!(list_mods(&root).unwrap().is_empty());
        make_mod(&root, "zeta", r#"{"name":"Z","kind":"view"}"#);
        make_mod(&root, "alpha", r#"{"name":"A","kind":"view"}"#);
        make_mod(&root, "Bad_Id", r#"{"name":"B","kind":"view"}"#);
        fs::write(root.join("file.txt"), "x").unwrap();
        let ids: Vec<_> = list_mods(&root)
            .unwrap()
            .into_iter()
            .map(|m| m.id)
            .collect();
        assert_eq!(ids, ["alpha", "zeta"]);
        fs::remove_dir_all(root.parent().unwrap()).unwrap();
    }

    #[test]
    fn resolve_rejects_traversal() {
        let root = temp("traversal");
        make_mod(&root, "m", r#"{"name":"A","kind":"view"}"#);
        fs::write(root.join("secret.txt"), "secret").unwrap();
        let file = resolve(&root, "/m/index.html").unwrap().1;
        assert_eq!(file, fs::canonicalize(root.join("m/index.html")).unwrap());
        assert!(resolve(&root, "/m/ind%65x.html").is_some());
        for path in [
            "/m/../secret.txt",
            "/m/%2e%2e/secret.txt",
            "/m/%2E%2E%2Fsecret.txt",
            "/m/./index.html",
            "/m//etc/passwd",
            "/m/%2Fetc/passwd",
            "/../m/index.html",
            "/m/",
            "/m",
            "/m/missing.html",
            "/m/%zz",
            "/M/index.html",
        ] {
            assert!(resolve(&root, path).is_none(), "{path}");
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn resolve_rejects_symlink_out() {
        let root = temp("symlink");
        let dir = make_mod(&root, "m", r#"{"name":"A","kind":"view"}"#);
        fs::write(root.join("secret.txt"), "secret").unwrap();
        std::os::unix::fs::symlink(root.join("secret.txt"), dir.join("link.txt")).unwrap();
        std::os::unix::fs::symlink(&root, dir.join("up")).unwrap();
        assert!(resolve(&root, "/m/link.txt").is_none());
        assert!(resolve(&root, "/m/up/secret.txt").is_none());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn serve_headers() {
        let root = temp("serve");
        make_mod(
            &root,
            "m",
            r#"{"name":"A","kind":"view","permissions":["network"]}"#,
        );
        make_mod(&root, "broken", r#"{"name":"A","kind":"panel"}"#);
        let ok = serve(&root, "/m/index.html", SOURCES);
        assert_eq!(ok.status(), 200);
        assert_eq!(ok.body(), b"<p>Hello</p>");
        assert_eq!(ok.headers()["content-type"], "text/html; charset=utf-8");
        assert_eq!(ok.headers()["cache-control"], "no-store");
        assert_eq!(ok.headers()["access-control-allow-origin"], "*");
        assert_eq!(
            ok.headers()["content-security-policy"],
            csp(SOURCES, true).as_str()
        );
        let missing = serve(&root, "/m/../broken/index.html", SOURCES);
        assert_eq!(missing.status(), 404);
        assert_eq!(missing.headers()["access-control-allow-origin"], "*");
        assert_eq!(
            missing.headers()["content-security-policy"],
            csp(SOURCES, false).as_str()
        );
        assert_eq!(serve(&root, "/broken/index.html", SOURCES).status(), 404);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn stamp_changes_after_write() {
        let root = temp("stamp");
        let dir = make_mod(&root, "m", r#"{"name":"A","kind":"view"}"#);
        fs::create_dir_all(dir.join("node_modules")).unwrap();
        let before = stamp(&dir).unwrap();
        assert!(before > 0);
        std::thread::sleep(Duration::from_millis(20));
        fs::write(dir.join("node_modules/x.js"), "ignored").unwrap();
        assert_eq!(stamp(&dir).unwrap(), before);
        fs::write(dir.join("index.html"), "<p>Changed</p>").unwrap();
        assert!(stamp(&dir).unwrap() > before);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn csp_with_and_without_network() {
        let local = csp(SOURCES, false);
        assert!(!local.contains("https:"));
        assert!(local.starts_with("default-src toko-mod: http://toko-mod.localhost; script-src toko-mod: http://toko-mod.localhost 'unsafe-inline'"));
        assert!(local
            .contains("frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"));
        let network = csp(SOURCES, true);
        for directive in [
            "script-src",
            "style-src",
            "img-src",
            "media-src",
            "font-src",
            "connect-src",
        ] {
            assert!(
                network.contains(&format!("{directive} {SOURCES} https: ")),
                "{directive}"
            );
        }
        assert!(network.contains(&format!("default-src {SOURCES}; ")));
        assert!(network.contains(&format!("worker-src {SOURCES} blob:")));
    }

    /// The mod info of a manifest, with an index.html and a style.css in the folder.
    fn info_of(manifest: &str) -> ModInfo {
        let root = temp("info");
        let dir = make_mod(&root, "m", manifest);
        fs::write(dir.join("style.css"), "body {}").unwrap();
        let info = read_mod("m", &dir);
        fs::remove_dir_all(root).unwrap();
        info
    }

    #[test]
    fn manifest_v2_fields_and_defaults() {
        let view = info_of(
            r#"{"name":"A","kind":"view","description":"Shows agents.","phone":true,"immersive":true,
                "commands":[{"id":"spin","title":"Spin the fire"}]}"#,
        );
        assert_eq!(view.error, None);
        assert_eq!(view.description, "Shows agents.");
        assert!(view.phone);
        assert!(view.immersive);
        assert_eq!(
            view.commands,
            [ModCommand {
                id: "spin".into(),
                title: "Spin the fire".into()
            }]
        );
        assert_eq!((view.card_tag, view.window), (None, None));

        let skin = info_of(r#"{"name":"A","kind":"skin","commands":[{"id":"Bad"}]}"#);
        assert_eq!(skin.error, None);
        assert_eq!(skin.entry, "style.css");
        assert!(skin.commands.is_empty());

        let overlay = info_of(r#"{"name":"A","kind":"overlay","phone":true,"immersive":true}"#);
        assert_eq!(overlay.error, None);
        assert_eq!(overlay.entry, "index.html");
        assert!(!overlay.phone, "phone is only for a view");
        assert!(!overlay.immersive, "immersive is only for a view");

        let window = info_of(r#"{"name":"A","kind":"window"}"#);
        assert_eq!(window.error, None);
        let defaults = ModWindow {
            width: 360,
            height: 240,
            always_on_top: true,
        };
        assert_eq!(window.window, Some(defaults));
        let sized = info_of(
            r#"{"name":"A","kind":"window","window":{"width":120,"height":2000,"alwaysOnTop":false}}"#,
        );
        let expected = ModWindow {
            width: 120,
            height: 2000,
            always_on_top: false,
        };
        assert_eq!(sized.window, Some(expected));
        assert_eq!(
            info_of(r#"{"name":"A","kind":"view","window":{}}"#).window,
            None
        );

        let card = info_of(r#"{"name":"A","kind":"card","cardTag":"chart"}"#);
        assert_eq!(card.error, None);
        assert_eq!(card.card_tag.as_deref(), Some("chart"));
        assert_eq!(
            info_of(r#"{"name":"A","kind":"view","cardTag":"x"}"#).card_tag,
            None
        );

        let json = serde_json::to_value(info_of(r#"{"name":"A","kind":"window"}"#)).unwrap();
        assert_eq!(json["window"]["alwaysOnTop"], true);
        assert_eq!(json["cardTag"], Value::Null);
    }

    #[test]
    fn manifest_v2_errors() {
        let command = |commands: &str| {
            error_of(&format!(
                r#"{{"name":"A","kind":"view","commands":{commands}}}"#
            ))
        };
        assert_eq!(command(r#"[{"id":"a","title":"A"}]"#), None);
        let long = "x".repeat(61);
        for bad in [
            r#"[{"id":"a","title":"A"},{"id":"-a","title":"A"}]"#.to_string(),
            r#"[{"id":"a","title":"A"},{"id":"a","title":""}]"#.to_string(),
            r#"[{"id":"a","title":"A"},{"id":"a","title":"  "}]"#.to_string(),
            r#"[{"id":"a","title":"A"},{"id":"a"}]"#.to_string(),
            r#"[{"id":"a","title":"A"},"a"]"#.to_string(),
            format!(r#"[{{"id":"a","title":"A"}},{{"id":"a","title":"{long}"}}]"#),
            format!(
                r#"[{{"id":"a","title":"A"}},{{"id":"{}","title":"A"}}]"#,
                "a".repeat(33)
            ),
        ] {
            assert_eq!(
                command(&bad).as_deref(),
                Some("Command 2 is not valid."),
                "{bad}"
            );
        }
        for card in [
            r#"{"name":"A","kind":"card"}"#,
            r#"{"name":"A","kind":"card","cardTag":"Chart"}"#,
            r#"{"name":"A","kind":"card","cardTag":""}"#,
        ] {
            assert_eq!(
                error_of(card).as_deref(),
                Some("A card mod needs a cardTag."),
                "{card}"
            );
        }
        for window in [
            r#"{"width":119}"#,
            r#"{"height":2001}"#,
            r#"{"width":200.5}"#,
            r#"{"width":"300"}"#,
            r#"{"alwaysOnTop":"yes"}"#,
            r#"[360,240]"#,
        ] {
            let manifest = format!(r#"{{"name":"A","kind":"window","window":{window}}}"#);
            assert_eq!(
                error_of(&manifest).as_deref(),
                Some("The window size is not valid."),
                "{window}"
            );
        }
        assert_eq!(
            error_of(r#"{"name":"A","kind":"skin"}"#).as_deref(),
            Some("The entry file style.css does not exist.")
        );
    }

    #[test]
    fn serve_sdk() {
        let root = temp("sdk");
        let base = "https://10.0.0.2:8443";
        for (name, mime) in [
            ("toko.js", "text/javascript; charset=utf-8"),
            ("mock.js", "text/javascript; charset=utf-8"),
            ("ui.js", "text/javascript; charset=utf-8"),
            ("ui.css", "text/css; charset=utf-8"),
        ] {
            let sdk = serve(&root, &format!("/_sdk/{name}"), base);
            assert_eq!(sdk.status(), 200, "{name}");
            let text = SDK_FILES.iter().find(|f| f.0 == name).unwrap().2;
            assert_eq!(sdk.body(), text.as_bytes());
            assert_eq!(sdk.headers()["content-type"], mime);
            assert_eq!(sdk.headers()["cache-control"], "no-store");
            assert_eq!(sdk.headers()["access-control-allow-origin"], "*");
            assert_eq!(
                sdk.headers()["content-security-policy"],
                csp(base, false).as_str()
            );
        }
        for path in [
            "/_sdk/other.js",
            "/_sdk/",
            "/_sdk/../toko.js",
            "/_sdk/sub/toko.js",
            "/_sdk/toko.js/",
        ] {
            assert_eq!(serve(&root, path, base).status(), 404, "{path}");
        }
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn write_sdk_copies_and_list_ignores_it() {
        let root = temp("sdk-copy").join("mods");
        make_mod(&root, "alpha", r#"{"name":"A","kind":"view"}"#);
        write_sdk(&root).unwrap();
        for (name, _, text) in SDK_FILES {
            assert_eq!(
                fs::read_to_string(root.join("_sdk").join(name)).unwrap(),
                text
            );
        }
        // A changed copy is written again; the same text is not written again.
        fs::write(root.join("_sdk/ui.css"), "old").unwrap();
        let toko = root.join("_sdk/toko.js");
        let before = fs::metadata(&toko).unwrap().modified().unwrap();
        std::thread::sleep(Duration::from_millis(20));
        write_sdk(&root).unwrap();
        assert_eq!(
            fs::read_to_string(root.join("_sdk/ui.css")).unwrap(),
            SDK_FILES[3].2
        );
        assert_eq!(fs::metadata(&toko).unwrap().modified().unwrap(), before);
        let ids: Vec<_> = list_mods(&root)
            .unwrap()
            .into_iter()
            .map(|m| m.id)
            .collect();
        assert_eq!(ids, ["alpha"]);
        fs::remove_dir_all(root.parent().unwrap()).unwrap();
    }

    /// A bundled folder: AGENTS.md, two templates, and the example `demo` with its own CLAUDE.md.
    fn bundled(root: &Path) -> PathBuf {
        let bundled = root.join("bundled");
        make_mod(&bundled, "template", r#"{"name":"New mod","kind":"view"}"#);
        fs::write(bundled.join("template/style.css"), "body {}").unwrap();
        make_mod(
            &bundled,
            "template-agents",
            r#"{"name":"Agent view","kind":"view","permissions":["read","write"]}"#,
        );
        let demo = make_mod(
            &bundled.join("examples"),
            "demo",
            r#"{"name":"Demo","version":"1.2.0","kind":"view","permissions":["read"],"phone":true}"#,
        );
        fs::write(demo.join("CLAUDE.md"), "Mine.").unwrap();
        fs::write(bundled.join("AGENTS.md"), "# Guide").unwrap();
        bundled
    }

    #[test]
    fn install_template_and_example() {
        let root = temp("install");
        let bundled = bundled(&root);
        let mods = root.join("mods");

        let info = install(
            &bundled,
            &mods,
            "template",
            "glow",
            Some("Glow"),
            Some("skin"),
        )
        .unwrap();
        assert_eq!((info.name.as_str(), info.kind.as_str()), ("Glow", "skin"));
        assert_eq!((info.entry.as_str(), info.error), ("style.css", None));
        let manifest: Value =
            serde_json::from_str(&fs::read_to_string(mods.join("glow/mod.json")).unwrap()).unwrap();
        assert_eq!(manifest["entry"], "style.css");

        let info = install(
            &bundled,
            &mods,
            "template-agents",
            "crew",
            Some("Crew"),
            Some("view"),
        )
        .unwrap();
        assert_eq!((info.name.as_str(), info.kind.as_str()), ("Crew", "view"));
        assert_eq!(info.permissions, ["read", "write"]);
        assert!(mods.join("crew/AGENTS.md").exists());

        let info = install(&bundled, &mods, "template", "bars", None, Some("card")).unwrap();
        assert_eq!((info.card_tag.as_deref(), info.error), (Some("bars"), None));
        assert_eq!(
            fs::read_to_string(mods.join("glow/AGENTS.md")).unwrap(),
            "# Guide"
        );
        assert_eq!(
            fs::read_to_string(mods.join("glow/CLAUDE.md")).unwrap(),
            CLAUDE_MD
        );

        let info = install(
            &bundled,
            &mods,
            "example:demo",
            "demo",
            None,
            Some("overlay"),
        )
        .unwrap();
        assert_eq!(
            (info.name.as_str(), info.version.as_str()),
            ("Demo", "1.2.0")
        );
        assert_eq!(
            (info.kind.as_str(), info.permissions.as_slice()),
            ("overlay", ["read".to_string()].as_slice())
        );
        let manifest: Value =
            serde_json::from_str(&fs::read_to_string(mods.join("demo/mod.json")).unwrap()).unwrap();
        assert_eq!(manifest["phone"], true);
        assert_eq!(
            fs::read_to_string(mods.join("demo/CLAUDE.md")).unwrap(),
            "Mine."
        );
        assert_eq!(
            fs::read_to_string(mods.join("demo/index.html")).unwrap(),
            "<p>Hello</p>"
        );

        let untouched = install(&bundled, &mods, "example:demo", "demo-copy", None, None).unwrap();
        assert_eq!(untouched.kind, "view");
        assert_eq!(
            fs::read_to_string(mods.join("demo-copy/mod.json")).unwrap(),
            fs::read_to_string(bundled.join("examples/demo/mod.json")).unwrap()
        );

        assert_eq!(
            install(&bundled, &mods, "template", "glow", None, None).unwrap_err(),
            "A mod with the id glow exists already."
        );
        assert_eq!(
            install(&bundled, &mods, "template", "Bad", None, None).unwrap_err(),
            "The mod id Bad is not valid."
        );
        for source in [
            "example:../template",
            "templates",
            "template-agent",
            "example:",
        ] {
            assert_eq!(
                install(&bundled, &mods, source, "x", None, None).unwrap_err(),
                format!("The source {source} is not valid.")
            );
        }
        assert_eq!(
            install(&bundled, &mods, "example:none", "x", None, None).unwrap_err(),
            "The source example:none does not exist."
        );
        assert!(!mods.join("x").exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn update_example() {
        let root = temp("update");
        let bundled = bundled(&root);
        let mods = root.join("mods");
        let dir = make_mod(
            &mods,
            "demo",
            r#"{"name":"Demo","version":"1.0.0","kind":"view"}"#,
        );
        fs::write(dir.join("index.html"), "<p>Mine</p>").unwrap();

        let info = update(&bundled, &mods, "demo").unwrap();
        assert_eq!((info.version.as_str(), info.error), ("1.2.0", None));
        assert_eq!(
            fs::read_to_string(dir.join("index.html")).unwrap(),
            "<p>Hello</p>"
        );
        assert_eq!(fs::read_to_string(dir.join("CLAUDE.md")).unwrap(), "Mine.");
        assert_eq!(
            fs::read_to_string(dir.join("AGENTS.md")).unwrap(),
            "# Guide"
        );
        let backups: Vec<_> = fs::read_dir(mods.join(".old"))
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect();
        assert_eq!(backups.len(), 1);
        assert!(backups[0]
            .file_name()
            .unwrap()
            .to_str()
            .unwrap()
            .starts_with("demo-"));
        assert_eq!(
            fs::read_to_string(backups[0].join("index.html")).unwrap(),
            "<p>Mine</p>"
        );
        let ids: Vec<_> = list_mods(&mods)
            .unwrap()
            .into_iter()
            .map(|m| m.id)
            .collect();
        assert_eq!(ids, ["demo"]);

        assert_eq!(
            update(&bundled, &mods, "none").unwrap_err(),
            "The example none does not exist."
        );
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(
            update(&bundled, &mods, "demo").unwrap_err(),
            "The mod demo is not installed."
        );
        assert_eq!(
            update(&bundled, &mods, "../demo").unwrap_err(),
            "The mod id ../demo is not valid."
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn pack_then_unpack() {
        let root = temp("pack");
        let mods = root.join("mods");
        let dir = make_mod(&mods, "m", r#"{"name":"A","kind":"view"}"#);
        fs::create_dir_all(dir.join("lib/deep")).unwrap();
        fs::write(dir.join("lib/deep/a.js"), "a").unwrap();
        for skipped in ["node_modules", ".git"] {
            fs::create_dir_all(dir.join(skipped)).unwrap();
            fs::write(dir.join(skipped).join("x.js"), "x").unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(root.join("secret.txt"), dir.join("link.txt")).unwrap();

        let bundle = pack(&mods, "m").unwrap();
        let json: Value = serde_json::from_str(&bundle).unwrap();
        assert_eq!(json["id"], "m");
        let paths: Vec<_> = json["files"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["path"].as_str().unwrap())
            .collect();
        assert_eq!(paths, ["index.html", "lib/deep/a.js", "mod.json"]);
        assert_eq!(json["files"][0]["data"], STANDARD.encode("<p>Hello</p>"));

        let bundled = bundled(&root);
        let other = root.join("other");
        assert_eq!(unpack(&bundled, &other, &bundle, false).unwrap().id, "m");
        assert_eq!(
            fs::read_to_string(other.join("m/lib/deep/a.js")).unwrap(),
            "a"
        );
        assert_eq!(
            fs::read_to_string(other.join("m/AGENTS.md")).unwrap(),
            "# Guide"
        );
        assert_eq!(
            fs::read_to_string(other.join("m/CLAUDE.md")).unwrap(),
            CLAUDE_MD
        );
        assert_eq!(unpack(&bundled, &other, &bundle, false).unwrap().id, "m-2");
        assert_eq!(unpack(&bundled, &other, &bundle, false).unwrap().id, "m-3");
        assert_eq!(
            pack(&mods, "none").unwrap_err(),
            "The mod none does not exist."
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unpack_replace() {
        let root = temp("unpack-replace");
        let bundled = bundled(&root);
        let mods = root.join("mods");
        make_mod(
            &mods,
            "m",
            r#"{"name":"A","version":"2.0.0","kind":"view"}"#,
        );
        let bundle = pack(&mods, "m").unwrap();
        let dir = make_mod(
            &mods,
            "m",
            r#"{"name":"A","version":"1.0.0","kind":"view"}"#,
        );
        fs::write(dir.join("index.html"), "<p>Mine</p>").unwrap();
        fs::write(dir.join("extra.js"), "x").unwrap();

        let info = unpack(&bundled, &mods, &bundle, true).unwrap();
        assert_eq!((info.id.as_str(), info.version.as_str()), ("m", "2.0.0"));
        assert_eq!(
            fs::read_to_string(dir.join("index.html")).unwrap(),
            "<p>Hello</p>"
        );
        assert!(!dir.join("extra.js").exists());
        assert!(dir.join("AGENTS.md").exists() && dir.join("CLAUDE.md").exists());
        let backups: Vec<_> = fs::read_dir(mods.join(".old"))
            .unwrap()
            .map(|e| e.unwrap().path())
            .collect();
        assert_eq!(backups.len(), 1);
        assert_eq!(
            fs::read_to_string(backups[0].join("index.html")).unwrap(),
            "<p>Mine</p>"
        );
        assert!(backups[0].join("extra.js").exists());

        // No mod with the id: replace writes it, with no backup.
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(unpack(&bundled, &mods, &bundle, true).unwrap().id, "m");
        assert_eq!(fs::read_dir(mods.join(".old")).unwrap().count(), 1);

        // A failed write puts the old folder back.
        let missing = root.join("none");
        assert!(unpack(&missing, &mods, &bundle, true).is_err());
        assert!(dir.join("index.html").exists());
        let ids: Vec<_> = list_mods(&mods)
            .unwrap()
            .into_iter()
            .map(|m| m.id)
            .collect();
        assert_eq!(ids, ["m"]);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unpack_rejects_bad_bundles() {
        let root = temp("unpack");
        // Not created: the checks fail before Toko reads it.
        let bundled = root.join("bundled");
        let data = STANDARD.encode("x");
        for path in ["../x", "/etc/x", "./x", "a/../../x", ""] {
            let bundle = format!(r#"{{"id":"m","files":[{{"path":"{path}","data":"{data}"}}]}}"#);
            assert_eq!(
                unpack(&bundled, &root, &bundle, false).unwrap_err(),
                format!("The path {path} in the mod bundle is not valid.")
            );
        }
        let bad_id = format!(r#"{{"id":"../m","files":[{{"path":"x","data":"{data}"}}]}}"#);
        assert_eq!(
            unpack(&bundled, &root, &bad_id, false).unwrap_err(),
            "The mod id ../m is not valid."
        );
        for bad in [
            "{",
            r#"{"id":"m"}"#,
            r#"{"id":"m","files":[{"path":"x","data":"%%"}]}"#,
        ] {
            assert_eq!(
                unpack(&bundled, &root, bad, false).unwrap_err(),
                "The mod bundle is not valid."
            );
        }
        let big = STANDARD.encode(vec![0u8; MAX_BUNDLE_BYTES as usize + 1]);
        let bundle = format!(r#"{{"id":"m","files":[{{"path":"x","data":"{big}"}}]}}"#);
        assert_eq!(
            unpack(&bundled, &root, &bundle, false).unwrap_err(),
            "The mod bundle is larger than 20 MB."
        );
        assert!(
            fs::read_dir(&root).unwrap().next().is_none(),
            "nothing is written"
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn pack_size_limit() {
        let root = temp("pack-size");
        let dir = make_mod(&root, "m", r#"{"name":"A","kind":"view"}"#);
        // A sparse file: no 20 MB write.
        fs::File::create(dir.join("big.bin"))
            .unwrap()
            .set_len(MAX_BUNDLE_BYTES)
            .unwrap();
        assert_eq!(
            pack(&root, "m").unwrap_err(),
            "The mod m is larger than 20 MB."
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn read_bundle_checks_size_and_text() {
        let root = temp("read-bundle");
        let file = root.join("m.tokomod");
        fs::write(&file, r#"{"id":"m","files":[]}"#).unwrap();
        assert_eq!(read_bundle(&file).unwrap(), r#"{"id":"m","files":[]}"#);
        fs::write(&file, [0xff, 0xfe]).unwrap();
        assert_eq!(
            read_bundle(&file).unwrap_err(),
            "This file is not a Toko mod."
        );
        // A sparse file: no 40 MB write.
        fs::File::create(&file)
            .unwrap()
            .set_len(2 * MAX_BUNDLE_BYTES + 1)
            .unwrap();
        assert_eq!(
            read_bundle(&file).unwrap_err(),
            "The file is larger than 40 MB."
        );
        assert!(read_bundle(&root.join("none.tokomod")).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn inbox_take_reads_and_deletes() {
        let home = temp("inbox");
        assert!(inbox_take(&home).unwrap().is_empty());
        let dir = home.join(crate::herdr::CACHE_DIR).join(MOD_INBOX_DIR);
        fs::create_dir_all(dir.join("folder.json")).unwrap();
        fs::write(dir.join("b.json"), "B").unwrap();
        fs::write(dir.join("a.json"), "A").unwrap();
        fs::write(dir.join("c.json.part"), "C").unwrap();
        fs::write(dir.join("d.txt"), "D").unwrap();
        fs::write(dir.join("e.json"), [0xff, 0xfe]).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(dir.join("d.txt"), dir.join("link.json")).unwrap();
        assert_eq!(inbox_take(&home).unwrap(), ["A", "B"]);
        for gone in ["a.json", "b.json", "e.json"] {
            assert!(!dir.join(gone).exists(), "{gone}");
        }
        for kept in ["c.json.part", "d.txt", "folder.json"] {
            assert!(dir.join(kept).exists(), "{kept}");
        }
        assert!(inbox_take(&home).unwrap().is_empty());
        fs::remove_dir_all(home).unwrap();
    }
}
