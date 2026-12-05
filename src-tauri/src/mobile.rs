//! Mobile access (change mobile-access, design 1): an HTTPS relay between the phone page and the webview.
//! The server checks the token and the allow-list, then sends the request to the webview as the event
//! "mobile-request" and waits for mobile_reply. It also serves the phone page (mobile.html) and the CA.
//! Port of the share server of Hasina.
//! Tunnel mode (change mobile-tunnel): plain HTTP on 127.0.0.1, no certificate and no /ca.crt; a tunnel with a public
//! HTTPS address (Tailscale Funnel, a Cloudflare tunnel, a reverse proxy) does the TLS.

use std::collections::HashMap;
use std::fs;
use std::io::{self, Read};
use std::net::{IpAddr, SocketAddr, TcpListener, UdpSocket};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rcgen::{
    string::Ia5String, BasicConstraints, CertificateParams, DistinguishedName, DnType,
    ExtendedKeyUsagePurpose, IsCa, Issuer, KeyPair, KeyUsagePurpose, SanType,
};
use tauri::{AppHandle, Emitter, Manager, State};
use time::OffsetDateTime;

use crate::mods;
use tiny_http::{Header, Method, Request, Response, Server, SslConfig};

/// Same list as MOBILE_ACTIONS (src/domain/mobile.ts).
const ACTIONS: [&str; 12] = [
    "pair", "capture", "agents", "send", "threads", "thread", "reply", "message", "boards",
    "cards", "card", "mods",
];
/// MOBILE_LIMITS.maxBodyBytes.
const MAX_BODY_BYTES: u64 = 262_144;
/// MOBILE_LIMITS.replyTimeoutMs.
const REPLY_TIMEOUT: Duration = Duration::from_millis(10_000);

const CA_CERT_FILE: &str = "mobile-ca-cert.pem";
const CA_KEY_FILE: &str = "mobile-ca-key.pem";
const PAGE: &str = "/mobile.html";
const CSP: &str = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'";

const UNKNOWN_ACTION: &str = r#"{"error":"Unknown action."}"#;
const USE_POST: &str = r#"{"error":"Use POST."}"#;
const TOO_LARGE: &str = r#"{"error":"Request too large."}"#;
const BAD_BODY: &str = r#"{"error":"The request body could not be read."}"#;
const BAD_CODE: &str =
    r#"{"error":"The pairing code is wrong or expired. Show a new QR code on the desktop."}"#;
const NOT_PAIRED: &str = r#"{"error":"This phone is not paired. Scan a new QR code."}"#;
const NO_ANSWER: &str = r#"{"error":"Toko did not answer."}"#;
const TOO_MANY: &str = r#"{"error":"Too many wrong attempts. Wait a minute and try again."}"#;

/// The window of the attempt limits, and the time a limit blocks.
const LIMIT_WINDOW_MS: u64 = 60_000;
/// Wrong pairing codes in LIMIT_WINDOW_MS, then every pair request gets 429.
const MAX_WRONG_CODES: usize = 5;
/// Requests with a missing or wrong token in LIMIT_WINDOW_MS, then these requests get 429.
const MAX_WRONG_TOKENS: usize = 20;

/// direct: HTTPS on the address. tunnel: HTTP on 127.0.0.1, behind a tunnel that does the TLS.
#[derive(serde::Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum MobileMode {
    Direct,
    Tunnel,
}

/// A limit against guessing. Global: behind a tunnel, every client has the address 127.0.0.1.
#[derive(Default)]
struct Limit {
    /// The times of the failures in the last LIMIT_WINDOW_MS (unix ms).
    failures: Vec<u64>,
    blocked_until: u64,
}

impl Limit {
    fn blocked(&self, now_ms: u64) -> bool {
        now_ms < self.blocked_until
    }

    /// Records a failure. The max-th failure in LIMIT_WINDOW_MS blocks for LIMIT_WINDOW_MS.
    fn fail(&mut self, now_ms: u64, max: usize) {
        self.failures
            .retain(|&at| now_ms.saturating_sub(at) < LIMIT_WINDOW_MS);
        self.failures.push(now_ms);
        if self.failures.len() >= max {
            self.failures.clear();
            self.blocked_until = now_ms + LIMIT_WINDOW_MS;
        }
    }
}

#[derive(Default)]
struct Limits {
    pairing: Limit,
    token: Limit,
}

/// A paired phone, as the Rust server needs it.
#[derive(serde::Deserialize, Clone)]
pub struct DeviceAuth {
    pub id: String,
    pub token: String,
}

/// The one-time pairing code. expires_at: unix ms.
#[derive(serde::Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Pairing {
    pub code: String,
    pub expires_at: u64,
}

#[derive(Default)]
struct Auth {
    devices: Vec<DeviceAuth>,
    pairing: Option<Pairing>,
}

/// Payload of the event "mobile-request" (MobileRequestEvent in src/domain/mobile.ts).
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct MobileRequestEvent {
    id: u64,
    action: String,
    body: String,
    device_id: Option<String>,
}

/// Data that the commands and the running server share. It stays when the server stops.
#[derive(Default)]
struct Shared {
    auth: Mutex<Auth>,
    pending: Mutex<HashMap<u64, Sender<(u16, String)>>>,
    next_id: AtomicU64,
    /// The ids of the mods that the phone can load (mobile_set_mods). Empty at start.
    mods: Mutex<Vec<String>>,
    limits: Mutex<Limits>,
}

struct Running {
    server: Arc<Server>,
    handle: JoinHandle<()>,
}

/// Managed state of the app.
#[derive(Default)]
pub struct MobileState {
    shared: Arc<Shared>,
    running: Mutex<Option<Running>>,
}

/// True when the action is one of the relay actions.
fn allowed_action(action: &str) -> bool {
    ACTIONS.contains(&action)
}

/// Compares two secrets in a time that does not depend on the first different byte.
fn same_secret(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0, |acc, (x, y)| acc | (x ^ y))
            == 0
}

/// The id of the device of the header "Authorization: Bearer <token>". None: no device has this token.
fn device_for(devices: &[DeviceAuth], authorization: Option<&str>) -> Option<String> {
    let token = authorization?.strip_prefix("Bearer ")?;
    devices
        .iter()
        .find(|device| !device.token.is_empty() && same_secret(&device.token, token))
        .map(|device| device.id.clone())
}

#[derive(serde::Deserialize)]
struct PairBody {
    code: String,
}

/// True when the body has the pairing code and the code is not expired. A right code is cleared: one use only.
fn take_pairing(pairing: &mut Option<Pairing>, body: &str, now_ms: u64) -> bool {
    let Ok(PairBody { code }) = serde_json::from_str(body) else {
        return false;
    };
    let right = matches!(pairing, Some(p) if now_ms < p.expires_at && !p.code.is_empty() && same_secret(&p.code, &code));
    if right {
        *pairing = None;
    }
    right
}

/// The asset key of a GET path. "/" and the paths without a dot are routes of the phone page.
/// None: 404 (a ".." path, or the desktop page).
fn static_key(path: &str) -> Option<&str> {
    if path.contains("..") || path == "/index.html" {
        return None;
    }
    Some(if path.contains('.') { path } else { PAGE })
}

/// Files in /assets/ have a hash in their name: they never change.
fn cache_control(key: &str) -> &'static str {
    if key.starts_with("/assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-store"
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn validity(params: &mut CertificateParams, days: i64) {
    let now = OffsetDateTime::now_utc();
    params.not_before = now - time::Duration::days(1);
    params.not_after = now + time::Duration::days(days);
}

/// The CA of the app, made once and kept in the data folder: the CA on the phone stays valid across the runs.
fn read_or_generate_ca(dir: &Path) -> Result<(String, String), String> {
    let cert_path = dir.join(CA_CERT_FILE);
    let key_path = dir.join(CA_KEY_FILE);
    if let (Ok(cert), Ok(key)) = (
        fs::read_to_string(&cert_path),
        fs::read_to_string(&key_path),
    ) {
        if KeyPair::from_pem(&key).is_ok() {
            return Ok((cert, key));
        }
    }
    let key = KeyPair::generate().map_err(|e| e.to_string())?;
    let mut params = CertificateParams::new(vec![]).map_err(|e| e.to_string())?;
    params.is_ca = IsCa::Ca(BasicConstraints::Unconstrained);
    params.key_usages = vec![KeyUsagePurpose::KeyCertSign, KeyUsagePurpose::CrlSign];
    validity(&mut params, 3650);
    let mut name = DistinguishedName::new();
    name.push(DnType::CommonName, "Toko mobile CA");
    params.distinguished_name = name;
    let cert = params.self_signed(&key).map_err(|e| e.to_string())?;
    let pems = (cert.pem(), key.serialize_pem());
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    fs::write(&cert_path, &pems.0).map_err(|e| e.to_string())?;
    fs::write(&key_path, &pems.1).map_err(|e| e.to_string())?;
    // The CA key can sign a certificate for any site: only the owner reads it.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&key_path, fs::Permissions::from_mode(0o600))
            .map_err(|e| e.to_string())?;
    }
    Ok(pems)
}

/// Parameters of the leaf certificate: localhost, 127.0.0.1 and the listen address.
fn leaf_params(ip: IpAddr) -> Result<CertificateParams, String> {
    let mut params = CertificateParams::new(vec![]).map_err(|e| e.to_string())?;
    let localhost = Ia5String::try_from("localhost").map_err(|e| e.to_string())?;
    params.subject_alt_names = vec![
        SanType::DnsName(localhost),
        SanType::IpAddress(IpAddr::from([127, 0, 0, 1])),
        SanType::IpAddress(ip),
    ];
    params.key_usages = vec![
        KeyUsagePurpose::DigitalSignature,
        KeyUsagePurpose::KeyEncipherment,
    ];
    params.extended_key_usages = vec![ExtendedKeyUsagePurpose::ServerAuth];
    validity(&mut params, 825);
    Ok(params)
}

/// A fresh leaf certificate for this run, signed by the CA. Returns (certificate PEM, key PEM).
fn leaf_certificate(
    ca_cert_pem: &str,
    ca_key_pem: &str,
    ip: IpAddr,
) -> Result<(String, String), String> {
    let ca_key = KeyPair::from_pem(ca_key_pem).map_err(|e| e.to_string())?;
    let issuer = Issuer::from_ca_cert_pem(ca_cert_pem, ca_key).map_err(|e| e.to_string())?;
    let key = KeyPair::generate().map_err(|e| e.to_string())?;
    let cert = leaf_params(ip)?
        .signed_by(&key, &issuer)
        .map_err(|e| e.to_string())?;
    Ok((cert.pem(), key.serialize_pem()))
}

fn bind_error(ip: IpAddr, port: u16, error: &io::Error) -> String {
    match error.kind() {
        io::ErrorKind::AddrNotAvailable => {
            format!("address-unavailable: {ip} is not an address of this computer ({error})")
        }
        io::ErrorKind::AddrInUse => format!("port-in-use: port {port} is already in use ({error})"),
        _ => format!("start-failed: {ip}:{port}: {error}"),
    }
}

/// Binds the listen socket. A stopped server closes its socket on its own thread, a short time
/// after the stop: "address in use" is tried again for 0.5 s.
fn bind(ip: IpAddr, port: u16) -> Result<TcpListener, String> {
    let mut attempts = 0;
    loop {
        match TcpListener::bind((ip, port)) {
            Err(error) if error.kind() == io::ErrorKind::AddrInUse && attempts < 20 => {
                attempts += 1;
                thread::sleep(Duration::from_millis(25));
            }
            result => return result.map_err(|error| bind_error(ip, port, &error)),
        }
    }
}

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes()).expect("valid header")
}

fn respond(request: Request, status: u16, content_type: &str, cache: &str, body: Vec<u8>) {
    let mut response = Response::from_data(body)
        .with_status_code(status)
        .with_header(header("Content-Type", content_type))
        .with_header(header("Cache-Control", cache));
    if content_type.starts_with("text/html") {
        response.add_header(header("Content-Security-Policy", CSP));
    }
    let _ = request.respond(response);
}

fn json(request: Request, status: u16, body: &str) {
    respond(
        request,
        status,
        "application/json; charset=utf-8",
        "no-store",
        body.as_bytes().to_vec(),
    );
}

fn not_found(request: Request) {
    respond(
        request,
        404,
        "text/plain; charset=utf-8",
        "no-store",
        b"Not found.".to_vec(),
    );
}

/// Sends the request to the webview and waits for mobile_reply. No answer in time: 503.
fn forward(
    app: &AppHandle,
    shared: &Shared,
    action: &str,
    body: String,
    device_id: Option<String>,
) -> (u16, String) {
    let id = shared.next_id.fetch_add(1, Ordering::Relaxed) + 1;
    let (sender, receiver) = mpsc::channel();
    shared.pending.lock().unwrap().insert(id, sender);
    let event = MobileRequestEvent {
        id,
        action: action.to_string(),
        body,
        device_id,
    };
    let answer = match app.emit("mobile-request", event) {
        Ok(()) => receiver.recv_timeout(REPLY_TIMEOUT).ok(),
        Err(_) => None,
    };
    shared.pending.lock().unwrap().remove(&id);
    answer.unwrap_or((503, NO_ANSWER.to_string()))
}

fn serve_api(app: &AppHandle, mut request: Request, shared: &Shared, action: &str) {
    if !allowed_action(action) {
        return json(request, 404, UNKNOWN_ACTION);
    }
    if *request.method() != Method::Post {
        return json(request, 405, USE_POST);
    }
    let device_id = if action == "pair" {
        if shared.limits.lock().unwrap().pairing.blocked(now_ms()) {
            return json(request, 429, TOO_MANY);
        }
        None
    } else {
        let authorization = request
            .headers()
            .iter()
            .find(|h| h.field.equiv("Authorization"))
            .map(|h| h.value.as_str());
        match device_for(&shared.auth.lock().unwrap().devices, authorization) {
            Some(id) => Some(id),
            // A valid token is never blocked: the limit counts only the missing and wrong tokens.
            None => {
                let mut limits = shared.limits.lock().unwrap();
                let now = now_ms();
                if limits.token.blocked(now) {
                    return json(request, 429, TOO_MANY);
                }
                limits.token.fail(now, MAX_WRONG_TOKENS);
                return json(request, 401, NOT_PAIRED);
            }
        }
    };
    let mut body = Vec::new();
    if request
        .as_reader()
        .take(MAX_BODY_BYTES + 1)
        .read_to_end(&mut body)
        .is_err()
    {
        return json(request, 400, BAD_BODY);
    }
    if body.len() as u64 > MAX_BODY_BYTES {
        return json(request, 413, TOO_LARGE);
    }
    let body = String::from_utf8_lossy(&body).into_owned();
    if action == "pair" && !take_pairing(&mut shared.auth.lock().unwrap().pairing, &body, now_ms())
    {
        shared
            .limits
            .lock()
            .unwrap()
            .pairing
            .fail(now_ms(), MAX_WRONG_CODES);
        return json(request, 403, BAD_CODE);
    }
    let (status, answer) = forward(app, shared, action, body, device_id);
    json(request, status, &answer);
}

/// Content type of a file of the frontend build, by its extension.
pub(crate) fn mime_type(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html",
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "json" => "application/json",
        "webmanifest" => "application/manifest+json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "wasm" => "application/wasm",
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "txt" => "text/plain",
        _ => "application/octet-stream",
    }
}

/// A file of the frontend build: the bundled assets, then in debug builds the dist folder (pnpm build).
fn static_file(app: &AppHandle, key: &str) -> Option<(Vec<u8>, String)> {
    let resolver = app.asset_resolver();
    // get() falls back to index.html for an unknown path: look for the exact key first.
    if resolver.iter().any(|(name, _)| name == key) {
        if let Some(asset) = resolver.get(key.to_string()) {
            return Some((asset.bytes, asset.mime_type));
        }
    }
    #[cfg(debug_assertions)]
    {
        let dist = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../dist/"));
        if let Ok(bytes) = fs::read(dist.join(key.trim_start_matches('/'))) {
            return Some((bytes, mime_type(key).to_string()));
        }
    }
    None
}

/// The answer to GET `/_sdk/<file>` or `/mods/<id>/<path>`: mods::serve, only for an id of the allow list and a mod
/// with `phone: true`. Else None (404). `base`: the origin of the phone server, for the mod CSP.
fn mod_answer(
    root: &Path,
    path: &str,
    allowed: &[String],
    base: &str,
) -> Option<tauri::http::Response<Vec<u8>>> {
    let url_path = if path.starts_with(mods::SDK_DIR) {
        path
    } else {
        let url_path = path.strip_prefix("/mods")?;
        let id = url_path.strip_prefix('/')?.split('/').next()?;
        let on = allowed.iter().any(|a| a == id) && mods::valid_id(id);
        if !on || !mods::read_mod(id, &root.join(id)).phone {
            return None;
        }
        url_path
    };
    Some(mods::serve(root, url_path, base))
}

/// The origin of the phone server from the Host header, for the mod CSP. `'self'` without a safe Host header.
fn origin_of(host: Option<&str>) -> String {
    match host {
        Some(host)
            if !host.is_empty()
                && host
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || ".:-[]".contains(c)) =>
        {
            format!("https://{host}")
        }
        _ => "'self'".into(),
    }
}

fn serve_mod(app: &AppHandle, request: Request, shared: &Shared, path: &str) {
    let host = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Host"))
        .map(|h| h.value.to_string());
    let base = origin_of(host.as_deref());
    let allowed = shared.mods.lock().unwrap().clone();
    let answer = mods::mods_dir(app)
        .ok()
        .and_then(|root| mod_answer(&root, path, &allowed, &base));
    let Some(answer) = answer else {
        return not_found(request);
    };
    let mut response =
        Response::from_data(answer.body().clone()).with_status_code(answer.status().as_u16());
    for (name, value) in answer.headers() {
        if let Ok(value) = value.to_str() {
            response.add_header(header(name.as_str(), value));
        }
    }
    let _ = request.respond(response);
}

/// ca_cert: None in tunnel mode (no /ca.crt).
fn serve(app: &AppHandle, request: Request, shared: &Shared, ca_cert: Option<&str>) {
    let path = request.url().split('?').next().unwrap_or("/").to_string();
    if let Some(action) = path.strip_prefix("/api/") {
        return serve_api(app, request, shared, action);
    }
    if *request.method() != Method::Get {
        return respond(
            request,
            405,
            "text/plain; charset=utf-8",
            "no-store",
            b"Use GET.".to_vec(),
        );
    }
    // The phone installs this CA once: then the page has a trusted origin. Tunnel mode: 404 below.
    if let (true, Some(ca_cert)) = (path == "/ca.crt", ca_cert) {
        return respond(
            request,
            200,
            "application/x-x509-ca-cert",
            "no-store",
            ca_cert.as_bytes().to_vec(),
        );
    }
    if path.starts_with(mods::SDK_DIR) || path.starts_with("/mods/") {
        return serve_mod(app, request, shared, &path);
    }
    let Some(key) = static_key(&path) else {
        return not_found(request);
    };
    match static_file(app, key) {
        Some((bytes, mime)) => respond(request, 200, &mime, cache_control(key), bytes),
        None => not_found(request),
    }
}

fn stop_running(running: &mut Option<Running>) {
    if let Some(r) = running.take() {
        // recv() blocks: unblock() makes it return an error, so the loop ends.
        r.server.unblock();
        let _ = r.handle.join();
    }
}

/// The listen address: the typed IP in direct mode, 127.0.0.1 in tunnel mode (the address is ignored).
fn listen_ip(mode: MobileMode, address: &str) -> Result<IpAddr, String> {
    match mode {
        MobileMode::Tunnel => Ok(IpAddr::from([127, 0, 0, 1])),
        MobileMode::Direct => address
            .trim()
            .parse()
            .map_err(|_| format!("invalid-address: {address} is not an IP address")),
    }
}

/// Starts (or restarts) the server on address:port. Returns the URL of the server: "https://<address>:<port>", or
/// "http://127.0.0.1:<port>" in tunnel mode.
/// Errors: "invalid-address: ...", "address-unavailable: ...", "port-in-use: ...", "start-failed: ...".
/// Runs off the main thread: the stop, the certificates and the bind retries take time.
#[tauri::command(async)]
pub fn mobile_start(
    app: AppHandle,
    state: State<'_, MobileState>,
    address: String,
    port: u16,
    mode: MobileMode,
) -> Result<String, String> {
    let ip = listen_ip(mode, &address)?;
    let mut running = state.running.lock().unwrap();
    stop_running(&mut running);
    let failed = |e: String| format!("start-failed: {e}");
    let (ssl, ca_cert) = match mode {
        MobileMode::Tunnel => (None, None),
        MobileMode::Direct => {
            let dir = app
                .path()
                .app_data_dir()
                .map_err(|e| failed(e.to_string()))?;
            let (ca_cert, ca_key) = read_or_generate_ca(&dir).map_err(failed)?;
            let (leaf, leaf_key) = leaf_certificate(&ca_cert, &ca_key, ip).map_err(failed)?;
            let ssl = SslConfig {
                certificate: leaf.into_bytes(),
                private_key: leaf_key.into_bytes(),
            };
            (Some(ssl), Some(Arc::<str>::from(ca_cert)))
        }
    };
    let listener = bind(ip, port)?;
    let server = Arc::new(Server::from_listener(listener, ssl).map_err(|e| failed(e.to_string()))?);
    let handle = {
        let server = Arc::clone(&server);
        let shared = Arc::clone(&state.shared);
        thread::spawn(move || {
            while let Ok(request) = server.recv() {
                // One thread per request: a wait for the webview does not block the other requests.
                let (app, shared, ca_cert) = (app.clone(), Arc::clone(&shared), ca_cert.clone());
                thread::spawn(move || serve(&app, request, &shared, ca_cert.as_deref()));
            }
        })
    };
    *running = Some(Running { server, handle });
    let scheme = if mode == MobileMode::Tunnel {
        "http"
    } else {
        "https"
    };
    Ok(format!("{scheme}://{}", SocketAddr::new(ip, port)))
}

#[tauri::command]
pub fn mobile_stop(state: State<'_, MobileState>) {
    stop_running(&mut state.running.lock().unwrap());
}

/// Replaces the paired devices and the pairing code. Kept when the server is off.
#[tauri::command]
pub fn mobile_set_auth(
    state: State<'_, MobileState>,
    devices: Vec<DeviceAuth>,
    pairing: Option<Pairing>,
) {
    *state.shared.auth.lock().unwrap() = Auth { devices, pairing };
}

/// Replaces the ids of the mods that the phone can load. Kept when the server is off.
#[tauri::command]
pub fn mobile_set_mods(state: State<'_, MobileState>, ids: Vec<String>) {
    *state.shared.mods.lock().unwrap() = ids;
}

/// The answer of the webview to the request id. Unknown id (too late, or never sent): no effect.
#[tauri::command]
pub fn mobile_reply(state: State<'_, MobileState>, id: u64, status: u16, body: String) {
    if let Some(sender) = state.shared.pending.lock().unwrap().remove(&id) {
        let _ = sender.send((status, body));
    }
}

/// The QR code of the text, as SVG markup.
#[tauri::command]
pub fn mobile_qr(text: String) -> Result<String, String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::with_error_correction_level(text.as_bytes(), qrcode::EcLevel::M)
        .map_err(|e| e.to_string())?;
    Ok(code
        .render::<svg::Color>()
        .dark_color(svg::Color("#111111"))
        .light_color(svg::Color("#ffffff"))
        .quiet_zone(true)
        .build())
}

/// The address of the interface of the default route. A UDP connect sends no packet.
#[tauri::command]
pub fn mobile_default_address() -> Option<String> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    Some(socket.local_addr().ok()?.ip().to_string())
}

/// The public address of this computer in Tailscale: "https://" and Self.DNSName without its last dot.
fn tailscale_url(status_json: &str) -> Result<String, String> {
    let status: serde_json::Value = serde_json::from_str(status_json)
        .map_err(|e| format!("The answer of tailscale status is not JSON: {e}"))?;
    let name = status["Self"]["DNSName"]
        .as_str()
        .unwrap_or("")
        .trim_end_matches('.');
    if name.is_empty() {
        return Err(
            "Tailscale gave no name for this computer. Is Tailscale connected (tailscale up)?"
                .into(),
        );
    }
    Ok(format!("https://{name}"))
}

/// Runs `tailscale status --json` and returns the public address. Toko does not start or stop the tunnel.
#[tauri::command(async)]
pub fn mobile_tailscale_address() -> Result<String, String> {
    let output = std::process::Command::new("tailscale")
        .args(["status", "--json"])
        .stdin(std::process::Stdio::null())
        .output()
        .map_err(|error| {
            if error.kind() == io::ErrorKind::NotFound {
                "tailscale was not found. Install Tailscale, or type the address.".to_string()
            } else {
                format!("tailscale did not start: {error}")
            }
        })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("tailscale status failed: {}", stderr.trim()));
    }
    tailscale_url(&String::from_utf8_lossy(&output.stdout))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn devices() -> Vec<DeviceAuth> {
        vec![DeviceAuth {
            id: "phone-1".into(),
            token: "abc123".into(),
        }]
    }

    #[test]
    fn allow_list_has_only_the_relay_actions() {
        assert!(allowed_action("capture"));
        assert!(allowed_action("pair"));
        assert!(allowed_action("card"));
        assert!(allowed_action("mods"));
        assert!(allowed_action("message"));
        assert!(!allowed_action("sql"));
        assert!(!allowed_action(""));
    }

    #[test]
    fn mod_paths_need_the_allow_list_and_phone() {
        let root = std::env::temp_dir().join(format!("toko-mobile-mods-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let write = |id: &str, manifest: &str| {
            fs::create_dir_all(root.join(id)).unwrap();
            fs::write(root.join(id).join("mod.json"), manifest).unwrap();
            fs::write(root.join(id).join("index.html"), "<p>Hi</p>").unwrap();
        };
        write("on", r#"{"name":"On","kind":"view","phone":true}"#);
        write("desk", r#"{"name":"Desk","kind":"view"}"#);
        write("other", r#"{"name":"Other","kind":"view","phone":true}"#);
        let allowed = vec!["on".to_string(), "desk".to_string()];
        let base = "https://10.0.0.2:8443";
        let status =
            |path: &str| mod_answer(&root, path, &allowed, base).map(|r| r.status().as_u16());
        assert_eq!(status("/mods/on/index.html"), Some(200));
        for path in [
            "/_sdk/toko.js",
            "/_sdk/mock.js",
            "/_sdk/ui.js",
            "/_sdk/ui.css",
        ] {
            assert_eq!(status(path), Some(200), "{path}");
        }
        assert_eq!(status("/_sdk/other.js"), Some(404));
        assert_eq!(status("/mods/on/missing.html"), Some(404));
        let answer = mod_answer(&root, "/mods/on/index.html", &allowed, base).unwrap();
        assert_eq!(
            answer.headers()["content-security-policy"],
            mods::csp(base, false).as_str()
        );
        for path in [
            "/mods/desk/index.html",
            "/mods/other/index.html",
            "/mods/%6fn/index.html",
            "/mods/../on/index.html",
            "/mods",
            "/modson/index.html",
            "/on/index.html",
        ] {
            assert_eq!(status(path), None, "{path}");
        }
        assert_eq!(
            mod_answer(&root, "/mods/on/index.html", &[], base).map(|_| ()),
            None
        );
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn mod_csp_origin_comes_from_a_safe_host() {
        assert_eq!(
            origin_of(Some("192.168.1.5:8443")),
            "https://192.168.1.5:8443"
        );
        assert_eq!(origin_of(Some("[fe80::1]:8443")), "https://[fe80::1]:8443");
        assert_eq!(origin_of(Some("a; script-src *")), "'self'");
        assert_eq!(origin_of(Some("")), "'self'");
        assert_eq!(origin_of(None), "'self'");
    }

    #[test]
    fn token_gives_the_device() {
        assert_eq!(
            device_for(&devices(), Some("Bearer abc123")),
            Some("phone-1".into())
        );
        assert_eq!(device_for(&devices(), Some("Bearer abc124")), None);
        assert_eq!(device_for(&devices(), Some("abc123")), None);
        assert_eq!(device_for(&devices(), None), None);
        let empty = vec![DeviceAuth {
            id: "x".into(),
            token: String::new(),
        }];
        assert_eq!(device_for(&empty, Some("Bearer ")), None);
    }

    #[test]
    fn pairing_code_is_checked_and_used_once() {
        let pairing = || {
            Some(Pairing {
                code: "c0de".into(),
                expires_at: 1_000,
            })
        };
        let mut p = pairing();
        assert!(!take_pairing(&mut p, r#"{"code":"bad"}"#, 500));
        assert!(p.is_some());
        assert!(!take_pairing(&mut p, "not json", 500));
        assert!(take_pairing(
            &mut p,
            r#"{"code":"c0de","deviceName":"Pixel"}"#,
            500
        ));
        assert!(p.is_none());
        assert!(!take_pairing(&mut p, r#"{"code":"c0de"}"#, 500));
        let mut expired = pairing();
        assert!(!take_pairing(&mut expired, r#"{"code":"c0de"}"#, 1_000));
    }

    #[test]
    fn static_paths_map_to_the_phone_page() {
        assert_eq!(static_key("/"), Some(PAGE));
        assert_eq!(static_key("/threads"), Some(PAGE));
        assert_eq!(static_key("/assets/a.js"), Some("/assets/a.js"));
        assert_eq!(static_key("/mobile-sw.js"), Some("/mobile-sw.js"));
        assert_eq!(static_key("/../secret.txt"), None);
        assert_eq!(static_key("/assets/../../x"), None);
        assert_eq!(static_key("/index.html"), None);
    }

    #[test]
    fn only_hashed_assets_are_cached() {
        assert_eq!(
            cache_control("/assets/a.js"),
            "public, max-age=31536000, immutable"
        );
        assert_eq!(cache_control(PAGE), "no-store");
        assert_eq!(cache_control("/mobile-sw.js"), "no-store");
    }

    #[test]
    fn leaf_certificate_names_the_listen_address() {
        let ip: IpAddr = "10.8.0.2".parse().unwrap();
        let names = leaf_params(ip).unwrap().subject_alt_names;
        assert!(names.contains(&SanType::IpAddress(ip)));
        assert!(names.contains(&SanType::IpAddress(IpAddr::from([127, 0, 0, 1]))));
    }

    #[test]
    fn ca_and_leaf_start_an_https_server() {
        let dir = std::env::temp_dir().join(format!("toko-mobile-test-{}", std::process::id()));
        let (ca_cert, ca_key) = read_or_generate_ca(&dir).unwrap();
        // The second call reads the same CA.
        assert_eq!(read_or_generate_ca(&dir).unwrap().0, ca_cert);
        let ip = IpAddr::from([127, 0, 0, 1]);
        let (leaf, leaf_key) = leaf_certificate(&ca_cert, &ca_key, ip).unwrap();
        let listener = bind(ip, 0).unwrap();
        let ssl = SslConfig {
            certificate: leaf.into_bytes(),
            private_key: leaf_key.into_bytes(),
        };
        assert!(Server::from_listener(listener, Some(ssl)).is_ok());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn tunnel_mode_listens_on_loopback_only() {
        let loopback = IpAddr::from([127, 0, 0, 1]);
        assert_eq!(listen_ip(MobileMode::Tunnel, "10.8.0.2"), Ok(loopback));
        assert_eq!(listen_ip(MobileMode::Tunnel, "not an ip"), Ok(loopback));
        assert_eq!(
            listen_ip(MobileMode::Direct, " 10.8.0.2 "),
            Ok(IpAddr::from([10, 8, 0, 2]))
        );
        assert!(listen_ip(MobileMode::Direct, "x")
            .unwrap_err()
            .starts_with("invalid-address: "));
        let mode: MobileMode = serde_json::from_str(r#""tunnel""#).unwrap();
        assert_eq!(mode, MobileMode::Tunnel);
        assert!(serde_json::from_str::<MobileMode>(r#""other""#).is_err());
        // Tunnel mode: a plain HTTP server, no certificate.
        let listener = bind(IpAddr::from([127, 0, 0, 1]), 0).unwrap();
        assert!(Server::from_listener(listener, None).is_ok());
    }

    #[test]
    fn limit_blocks_after_max_failures_for_a_minute() {
        let mut limit = Limit::default();
        for at in 0..4 {
            limit.fail(at * 1_000, MAX_WRONG_CODES);
            assert!(!limit.blocked(at * 1_000));
        }
        limit.fail(5_000, MAX_WRONG_CODES);
        assert!(limit.blocked(5_000));
        assert!(limit.blocked(64_999));
        assert!(!limit.blocked(65_000));
        // Failures older than the window do not count.
        let mut slow = Limit::default();
        for at in 0..10 {
            slow.fail(at * 20_000, MAX_WRONG_CODES);
            assert!(!slow.blocked(at * 20_000));
        }
        let mut tokens = Limit::default();
        for _ in 0..MAX_WRONG_TOKENS - 1 {
            tokens.fail(1_000, MAX_WRONG_TOKENS);
        }
        assert!(!tokens.blocked(1_000));
        tokens.fail(1_000, MAX_WRONG_TOKENS);
        assert!(tokens.blocked(1_000));
    }

    #[test]
    fn tailscale_status_gives_the_public_address() {
        let status = r#"{"Version":"1.76.1","BackendState":"Running",
            "Self":{"ID":"n1","HostName":"toko","DNSName":"toko.tail1234.ts.net.","TailscaleIPs":["100.64.0.1"]},
            "MagicDNSSuffix":"tail1234.ts.net"}"#;
        assert_eq!(
            tailscale_url(status),
            Ok("https://toko.tail1234.ts.net".to_string())
        );
        assert!(tailscale_url(r#"{"Self":{"DNSName":""}}"#).is_err());
        assert!(tailscale_url(r#"{"BackendState":"NeedsLogin"}"#).is_err());
        assert!(tailscale_url("not json").is_err());
    }

    #[test]
    fn bind_errors_have_a_code() {
        let ip = IpAddr::from([127, 0, 0, 1]);
        let taken = TcpListener::bind((ip, 0)).unwrap();
        let port = taken.local_addr().unwrap().port();
        assert!(bind(ip, port).unwrap_err().starts_with("port-in-use: "));
        // 192.0.2.1 (TEST-NET-1) is not an address of this computer.
        let other = IpAddr::from([192, 0, 2, 1]);
        assert!(bind(other, 0)
            .unwrap_err()
            .starts_with("address-unavailable: "));
    }
}
