# Security policy

## Supported versions

Only the latest release gets security fixes. See the [releases page](https://github.com/donovan-ratefison/toko/releases).

## Report a vulnerability

Do not report a vulnerability in a public issue.

1. Open the private report form: https://github.com/donovan-ratefison/toko/security/advisories/new.
2. Describe the problem, the affected version and the steps to reproduce it.

Only you and the maintainers can see a private report. We answer in the report.

## Security model

**Local data**

- Toko keeps all data on your computer, in a SQLite database: `~/.config/mg.toko/toko.db`.
- The app has no account. It runs a server only when you turn on mobile access (see below).

**Network**

- Robots are optional. Without an API key, a local mock answers. The only network call is then the download of the public model list from OpenRouter, when you open the AI settings, a robot tab or the run dialog.
- With a key, a robot sends the selected cards (or a library export, for a library robot) to OpenRouter (https://openrouter.ai).
- The Tauri capability file `src-tauri/capabilities/default.json` allows HTTP requests only to `https://openrouter.ai/*`.

**Mobile access**

- Mobile access is off by default. When you turn it on in **Settings > Mobile access**, Toko runs an HTTPS server on the address and the port that you set (default 8765), and on no other address.
- Tunnel mode (**Settings > Mobile access > Tunnel**): Toko runs a plain HTTP server on `127.0.0.1` and the port, and on no other address. It makes no certificate and does not serve `/ca.crt`. A tunnel that you start (Tailscale Funnel, a Cloudflare tunnel, a reverse proxy) gives a public HTTPS address and does the TLS. Toko does not start or stop the tunnel. The page is then reachable from the Internet: the device token and the attempt limits are the protection.
- The certificate of the server (direct mode) comes from a certificate authority (CA) that Toko makes once in its data folder (`mobile-ca-cert.pem`, `mobile-ca-key.pem`). You install this CA on the phone. Anyone who can read the CA key can make a certificate that the phone trusts: keep the data folder private.
- A phone pairs with a one-time code in a QR code. The code is valid for 2 minutes and for one phone. The phone then gets a device token (32 random bytes). Toko stores the tokens in the local database (app settings table, key `mobile.devices`). "Export all data" never includes them.
- The server is a thin relay. It checks the token of each request and forwards only 7 actions to the app: pair, capture, agents, send, threads, thread, reply. The app checks the body of each request. There is no SQL and no shell over the network. A request body is at most 256 KiB.
- A paired phone can create cards in the Inbox, queue cards on your Herdr agents and read the conversations of the sends of the last 14 days. Revoke a lost phone in **Settings > Mobile access**: its token stops working at once. A phone not seen for 30 days (last request, or pairing date) is removed at start and then once a day.
- Attempt limits, in both modes, global for all clients (behind a tunnel, every client has the address 127.0.0.1): after 5 wrong pairing codes in 60 seconds, every pairing request gets 429 for 60 seconds. After 20 requests with a missing or wrong token in 60 seconds, every request with a missing or wrong token gets 429 for 60 seconds. A request with a valid token is never blocked.

**API key**

- You set your OpenRouter API key in **Settings > AI integration**.
- The desktop app stores the key in the system keyring: Secret Service on Linux, Credential Manager on Windows (service `mg.toko`, name `openrouter.api_key`). The keyring commands accept only this name.
- A key that an older Toko stored in the database moves to the keyring at the next start. The database row goes only after the keyring gives back the same key.
- With no system keyring, Toko stores the key in plain text in the local database (app settings table, key `openrouter.api_key`), and **Settings > AI integration** says so. Anyone who can read your files can then read the key.
- The browser build keeps the key in its memory database.
- "Export all data" never includes the key. Toko never writes the key to a log or an error message.
- Use a key with a spend limit.

**Card content**

- The app renders card bodies through the TipTap editor schema, not as raw HTML.
- The app sets a Content Security Policy in `src-tauri/tauri.conf.json`.

**Imported files**

- An import file (a data export or a shared board) is data that you choose to trust.
- Import only files that come from a source you trust.
