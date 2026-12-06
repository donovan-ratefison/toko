# Toko mods

A mod is a folder of web files that changes Toko. You write it in HTML, CSS and JavaScript, with no build step. Toko has five kinds of mods:

| Kind | What it does |
| --- | --- |
| `view` | A page that shows in place of the board. |
| `overlay` | A transparent page over the board. It gets no clicks. |
| `skin` | A CSS file that changes the look of the Toko window. |
| `window` | A page in a small window of its own, on top of the other apps. |
| `card` | A page that shows inside each card with a given tag. |

A mod reads and writes Toko data through the Toko SDK, with the permissions of its manifest. Toko reloads the mod each time you save a file.

Toko copies this guide as `AGENTS.md` into each mod that it creates. An AI agent can write a correct mod with only this file.

## For AI agents

You work in the folder of one mod. Follow these rules:

1. Read this whole file before you edit.
2. Edit only the files of this folder. Do not edit `AGENTS.md` and `CLAUDE.md`.
3. No build step, no package manager. Write plain HTML, CSS and JavaScript. Put each library that you need as a file in this folder (see [Files and libraries](#files-and-libraries)).
4. Load the SDK first: `<script src="/_sdk/toko.js"></script>`, then your script. Use only the actions and events of this file. Use `/_sdk/ui.css` and `/_sdk/ui.js` for buttons, menus, popovers and Markdown, when the mod needs them.
5. Use the SDK helpers before you write your own code: `toko.agents.watch`, `toko.threads.watch`, `toko.store`, `toko.canvas`, `toko.ui`, `toko.message`. See [Recipes](#recipes).
6. Everything that the mod shows must match the look of the mod: panels, menus, tooltips, messages. The chat panel of Toko (`toko.chat.open`) has the look of Toko, not the look of the mod: use it only when this look fits the mod (a sober list, a dashboard). A mod with its own look (a scene, a game, a themed page) shows its own chat panel, with the actions `thread`, `message`, `reply`, `question`, `answer` and `queue`. Give the `.tk-*` classes of `ui.css` the look of the mod with your own CSS.
7. Keep `mod.json` valid. Ask only for the permissions that the mod uses. Do not add `network` unless the user asks for it.
8. Toko reloads the mod each time you save a file. The user sees each save at once. Keep the page working after each save. A change of `mod.json` shows at once only for a `view` mod: for the other kinds, tell the user to turn the mod off and on.
9. Show the `error` text of a failed request in the page. `alert`, `confirm` and `prompt` do not work.
10. Use `toko.log(...)` to debug. The user sees the log in the **Dev** panel of a `view` mod.
11. Check the mod in mock mode before you finish when you cannot see Toko. See [Check a mod outside Toko](#check-a-mod-outside-toko).
12. At the end, write a short `README.md`: what the mod shows, and the permissions that it needs.

## A minimal mod

```
my-mod/
  mod.json
  index.html
  main.js
```

`mod.json`:

```json
{ "name": "My mod", "version": "0.1.0", "kind": "view", "permissions": ["read"] }
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>My mod</title>
    <style>
      body { background: var(--toko-background); color: var(--toko-foreground); font: 14px system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <ul id="agents"></ul>
    <script src="/_sdk/toko.js"></script>
    <script src="main.js"></script>
  </body>
</html>
```

`main.js`:

```js
const list = document.getElementById("agents");
// toko.agents.watch gives a Map of the live agents, now and at each change.
toko.agents.watch((agents) => {
  list.replaceChildren(...[...agents.values()].map((agent) => {
    const li = document.createElement("li");
    li.textContent = `${agent.name}: ${agent.status}`;
    return li;
  }));
});
```

The template of **New mod** is this mod, with a style sheet. **Build a mod with an agent** can also start from the template **Agent view** (see [Build a mod with an agent](#build-a-mod-with-an-agent)).

## The mods folder

Each mod is one subfolder of the mods folder. Toko creates the mods folder the first time it lists the mods.

| System | Mods folder |
| --- | --- |
| Linux | `~/.local/share/mg.toko/mods` |
| macOS | `~/Library/Application Support/mg.toko/mods` |
| Windows | `%APPDATA%\mg.toko\mods` |

**Settings > Mods** shows the exact path. **Copy path** copies it.

The name of the subfolder is the mod id: 1 to 64 characters, lowercase letters, digits and `-`, and the first character is a letter or a digit (`^[a-z0-9][a-z0-9-]{0,63}$`). Toko ignores a folder with an invalid id.

## Install a mod from the website

The Mods page of the website (https://donovan-ratefison.github.io/toko/#mods) has **Open in Toko** on each mod. The button opens a `toko://mod/install?id=<id>` link. Toko starts, or comes to the front, and shows **Settings > Mods** with the install dialog of the mod: its name, version, kind, description and permissions. Nothing is installed before you click **Install** (or **Replace** for an installed mod). A new mod is off.

## Import a mod file

**Download** on the Mods page of the website gives a `.tokomod` file: the files of one mod in one JSON text. In **Settings > Mods**, click **Import...** and select the file. The install dialog of the mod opens. When a mod with the same id is installed, **Replace** puts the files of the file in its place, and moves the old files to the folder `.old` of the mods folder.

## The manifest `mod.json`

```json
{
  "name": "Keep the fire on",
  "version": "0.1.0",
  "kind": "view",
  "description": "A fire that grows with each finished agent.",
  "permissions": ["read"],
  "commands": [{ "id": "add-log", "title": "Add a log" }]
}
```

| Field | Required | Default | Value |
| --- | --- | --- | --- |
| `name` | yes | | The name that Toko shows. Not empty. |
| `version` | no | `""` | Free text. |
| `kind` | yes | | `view`, `overlay`, `skin`, `window` or `card`. |
| `entry` | no | `style.css` for `skin`, `index.html` for the other kinds | The start file, relative to the mod folder. No `..`, not absolute. |
| `description` | no | `""` | One sentence. **Settings > Mods** shows it. |
| `permissions` | no | `[]` | A list of `read`, `write`, `network`. |
| `commands` | no | `[]` | Palette commands: `{ "id", "title" }`. `id` matches `^[a-z0-9][a-z0-9-]{0,31}$`. `title` has 1 to 60 characters. Ignored for `skin`. |
| `phone` | no | `false` | Only for `view`: the mod also shows on the phone page. Ignored for the other kinds. |
| `immersive` | no | `false` | Only for `view`: the mod takes the full screen when it shows (see [Immersive mode](#immersive-mode)). Ignored for the other kinds. |
| `cardTag` | for `card` | | The tag name of the cards that show the mod. Matches `^[a-z0-9][a-z0-9-]{0,31}$`. Toko compares it with the tag names in lower case. **New mod** and **Build a mod with an agent** set it to the mod id (at most 32 characters). Ignored for the other kinds. |
| `window` | no | `{ "width": 360, "height": 240, "alwaysOnTop": true }` | Only for `window`. `width` and `height` are integers from 120 to 2000. `alwaysOnTop` is a boolean. |

Toko still lists a mod with a problem, with an error text. You cannot turn on a mod with an error, and Toko serves none of its files. The errors are:

- `The file mod.json does not exist.`
- `The file mod.json is not valid: <reason>.` (bad JSON, or `name` or `kind` is missing)
- `The name in mod.json is empty.`
- `Kind "<kind>" is not supported.`
- `Unknown permission "<value>".`
- `Command <n> is not valid.` (`n` starts at 1)
- `A card mod needs a cardTag.`
- `The window size is not valid.`
- `The entry <entry> must be a relative path in the mod folder.`
- `The entry file <entry> does not exist.`

## Kinds

### `view`

The page shows in place of the board, on the board page only, under a thin bar with the mod name, **Dev**, **Reload** and **Exit**. **Exit** turns the mod off. One `view` mod is on at a time. While the view mod shows, the board keys (such as `N` for a new card) do nothing.

When the user opens another page (for example the Threads view), the page of the view mod stays alive but hidden. It keeps its state and still gets the events. It shows again as it was when the user comes back to the board. The page also stays alive and hidden when the user shows the board in place of the mod with `Ctrl+M`. The page starts again only at a reload, when the mod is turned off, or with `Ctrl+Shift+M`.

### `overlay`

The page shows over the board or the view mod, on the board page only. It is over the board controls and the dock, and under the dialogs, the menus and the toasts. Make the page transparent: `html, body { background: transparent; }`. The overlay gets no clicks and no keys: they go to Toko. Use it for effects and notices. One `overlay` mod is on at a time.

### `skin`

A skin is only a CSS file. Toko adds it to the main Toko window with `<link rel="stylesheet">`, after its own styles. Mod windows do not get it. A skin has no page, no script and no SDK. It needs no permission.

The root element `<html>` has the class `dark` in dark mode and the attribute `data-color-theme` (`default`, `ayu`, `gruvbox`, `bamboo`, `dracula`). Change the Toko colors with these CSS variables:

| Variables | Use |
| --- | --- |
| `--background`, `--foreground` | Page background and text. |
| `--card`, `--card-foreground`, `--popover`, `--popover-foreground` | Cards, menus and dialogs. |
| `--canvas` | Board background. |
| `--primary`, `--primary-foreground` | Main buttons. |
| `--secondary`, `--secondary-foreground`, `--muted`, `--muted-foreground`, `--accent`, `--accent-foreground` | Calm surfaces and secondary text. |
| `--border`, `--input`, `--ring` | Borders, fields, focus rings. |
| `--destructive`, `--destructive-foreground` | Delete buttons and errors. |
| `--canvas-blueprint`, `--grid-minor`, `--grid-major`, `--canvas-notebook`, `--notebook-line`, `--notebook-margin` | Board backgrounds. |

The color themes set these variables with strong selectors. Put `!important` on each value:

```css
:root.dark {
  --background: #0a0a16 !important;
  --primary: #22d3ee !important;
}
```

Keep the text readable: a high contrast between each `-foreground` variable and its background. The class names of the Toko elements can change between versions. The variables stay. A `url()` in the skin can load an image or a font of the mod folder with a relative path.

### `window`

The page shows in a window of its own, with the size of `window` in the manifest. The window is transparent and has no frame: draw your own shape. Toko adds a thin bar at the top with the mod name and a **Close** button. Drag the bar to move the window. **Close** turns the mod off.

- The window opens when you turn the mod on, and at the start of Toko when the mod is on.
- If the window manager closes the window, the mod stays on. The window opens again at the next start of Toko.
- The bar of the window keeps the theme of the start of the window. The page still gets the `theme` events.
- `Ctrl+Shift+M` does not hide a mod window. Toko closes the mod windows when it closes.

### `card`

The page shows in each card of the board that has the tag `cardTag`, in place of the text of the card. The page has a fixed height (128 px). An expanded card shows its text, not the page. When you zoom far out, the cards show no page. `toko.context.cardId` is the id of this card. Read the card with the action `card`. The page gets clicks only when the card is selected. A board shows at most 12 card pages, for the first cards of the board. The other cards show their text. Use a transparent background.

Any number of `skin`, `window` and `card` mods can be on at the same time.

## Permissions

| Permission | Gives |
| --- | --- |
| `read` | The actions `agents`, `threads`, `thread`, `boards`, `cards`, `card`, `open`, `thread.read`, `question`, `queue`, `hosts`, `chat.open`, `chat.close`. All the events except `ready`, `theme`, `command` and `visibility`. |
| `write` | The actions `capture`, `send`, `reply`, `message`, `answer`, `queue.edit`, `queue.now`, `queue.cancel`, `agent.close`, `agent.start`, `agent.rename`. |
| `network` | Scripts, styles, images, media, fonts and requests from `https:` addresses. |

The actions `data` and `data.save` need no permission. `toko.context.actions` lists the actions that the mod can run.

**Settings > Mods** shows the permissions in plain words: `Reads your boards, cards and threads` (`read`), `Creates cards and sends to agents` (`write`), `Uses the internet` (`network`), or `Needs no permission`. To turn on a mod with `write` or `network`, you confirm the dialog **Turn on <name>?**. It lists the permissions under `This mod asks for these permissions:`. **Turn on** turns the mod on. **Cancel** keeps the mod off.

A `capture` of a mod that creates cards is one step of the undo list (`Capture from a mod`). `Ctrl+Z` deletes these cards. `Ctrl+Shift+Z` puts them back.

## The sandbox

Toko loads each page (all kinds except `skin`) in `<iframe sandbox="allow-scripts">`. The page has an opaque origin.

The mod can:

- Run JavaScript, inline or from files of its folder. ES modules, WebAssembly and `eval` work.
- Load files of its folder with relative paths: scripts, styles, images, media, fonts, JSON, 3D models.
- Use the Toko SDK, with the permissions of its manifest.
- Show its page in full screen with the Fullscreen API, after a click or a key press: `document.documentElement.requestFullscreen()`. `Esc` or `document.exitFullscreen()` stops it. For a `view` mod that always takes the full screen, use `"immersive": true` (see [Immersive mode](#immersive-mode)).
- With `network`: load files and call APIs on `https:` addresses. The server must allow CORS for the origin `null`.

The mod cannot:

- Call Tauri, read the Toko database, or read the Toko settings.
- Use `localStorage`, `sessionStorage`, IndexedDB or cookies. Keep state in memory, or save it as a card.
- Submit a form. The `submit` event does not fire. Use a `click` handler on a `<button type="button">`.
- Open a popup or a dialog (`alert`, `confirm`, `prompt`).
- Load another frame, a plugin (`<object>`), or a file outside its folder.

Toko serves each file with `Cache-Control: no-store` and a Content Security Policy built from the permissions. A symbolic link that points outside the mod folder gives a 404.

**Heartbeat.** The SDK sends `toko:ping` each second. When Toko gets no ping for 5 seconds after `toko:hello` (for example a long loop blocks the page), it stops the page with the text `The mod <name> stopped answering.` Toko does not check while the window of the page is hidden.

- A view mod: Toko shows the text in a toast and hides all the mods, as with `Ctrl+Shift+M`.
- An overlay or a card page: the page goes away until the next change of a mod file.
- A mod window: the window shows the text until the next change of a mod file.

Split long work into small steps (for example with `requestAnimationFrame` or `setTimeout`).

## Files and libraries

- Put every file in the mod folder. Link your own files with relative paths (`main.js`, `lib/chart.js`), never with a path that starts with `/`. Only the SDK files use `/_sdk/`: `toko.js`, and the optional `ui.js` and `ui.css`.
- A library is a file that you copy into the folder. No `npm install`, no CDN (without `network`).
- Both forms work:
  - A classic script: `<script src="lib/three.min.js"></script>`, then the global of the library.
  - An ES module: `<script type="module" src="main.js"></script>`, and in `main.js`: `import * as THREE from "./lib/three.module.js";`.
- The SDK is a classic script. It sets `window.toko`, which ES modules can use too.
- Toko skips `node_modules` and `.git` when it checks the files and when it sends a mod to another computer.

## The SDK

Load it before your script:

```html
<script src="/_sdk/toko.js"></script>
```

It gives the global `toko`:

| Member | Type | Use |
| --- | --- | --- |
| `toko.ready` | `Promise<ReadyData>` | Resolves when Toko answers the SDK. Wait for it before the first request. |
| `toko.context` | `ReadyData` or `null` | The data of `ready`. `null` before. |
| `toko.theme` | `ThemeData` or `null` | The latest theme. |
| `toko.hidden` | `boolean` | `true` while Toko hides the mod (the event `visibility`). |
| `toko.request(action, body?)` | `Promise` | Runs an action. Resolves with the answer. Rejects with `Error(error text)` when the status is 400 or more. |
| `toko.query(action, body?)` | `Promise` | Same as `request`. Use it for read actions. |
| `toko.do(action, body?)` | `Promise` | Same as `request`. Use it for write actions. |
| `toko.on(name, fn)` | `() => void` | Calls `fn(data)` for each event `name`. The name `"*"` calls `fn(name, data)` for all events. Returns the function that stops it. An error in `fn` goes to the **Dev** log and does not stop the other functions. |
| `toko.log(...args)` | | Writes to the log of the **Dev** panel (view mods) and to the console. |
| `toko.uuid()` | `string` | A version 4 UUID, for the card ids of `capture` and `reply`. |
| `toko.mock` | `boolean` | `true` in mock mode (see [Mock mode](#mock-mode)). |
| `toko.can(action)` | `boolean` | `true` when the mod can run the action. See [toko.can](#tokocan). |
| `toko.store` | object | The data of the mod, with a delayed save. See [toko.store](#tokostore). |
| `toko.agentKey(agent)` | `string` | `"<hostId>\|<paneId>"`: the `id` of an agent in `agent.state` and `agent.done`. |
| `toko.agents.watch(fn)` | `() => void` | Follows the live agents. See [toko.agents](#tokoagents). |
| `toko.agents.get(key)` | agent or `undefined` | The latest data of the agent with this key. |
| `toko.threads.watch(fn)` | `() => void` | Follows the conversations. See [toko.threads](#tokothreads). |
| `toko.threads.of(agentOrKey)` | thread or `null` | The newest conversation of the agent, not archived. |
| `toko.threads.unread()` | thread list | The unread conversations. |
| `toko.message(agentOrKey, body, options?)` | `Promise` | Sends a message to an agent. See [toko.message](#tokomessage). |
| `toko.chat.open(agentOrKey)`, `toko.chat.open({ cardId })` | `Promise` | Opens the chat panel of Toko. See [toko.chat](#tokochat). |
| `toko.chat.close()` | `Promise` | Closes the chat panel. |

The SDK sends `Ctrl+M` to Toko (switch between the board and the view mod) and stops it in the page. The page gets all the other keys. Not in mock mode.

Before it calls the `theme` functions, the SDK sets the Toko colors as CSS variables on `<html>`: `--toko-background`, `--toko-foreground`, `--toko-card`, `--toko-primary`, `--toko-primary-foreground`, `--toko-muted`, `--toko-muted-foreground`, `--toko-border`, `--toko-accent`, `--toko-destructive`.

```css
body { background: var(--toko-background); color: var(--toko-foreground); }
button { background: var(--toko-primary); color: var(--toko-primary-foreground); }
```

Examples:

```js
// Read, then write.
await toko.ready;
const { boards } = await toko.query("boards");
const inbox = boards.find((board) => board.isInbox);
await toko.do("capture", { cards: [{ id: toko.uuid(), body: "Hello", createdAt: new Date().toISOString(), boardId: inbox.id }] });

// Show the error text of a failed request.
try {
  await toko.do("send", { cardId, hostId, paneId });
} catch (error) {
  status.textContent = error.message;
}

// Events.
const stop = toko.on("agent.done", ({ name }) => toko.log(`${name} is done`));
toko.on("command", ({ id }) => { if (id === "add-log") addLog(); });

// Read the question of a blocked agent, then answer it.
const { agents } = await toko.query("agents");
const agent = agents.find((item) => item.status === "blocked");
if (agent) {
  const { hostId, paneId } = agent;
  const { question } = await toko.query("question", { hostId, paneId });
  if (question && question.options.length > 0) await toko.do("answer", { hostId, paneId, key: question.options[0].key });
  else if (question) await toko.do("answer", { hostId, paneId, text: "Go on" });
}

// Save the settings of the mod, and read them at the next start. toko.store does this for you (see below).
await toko.do("data.save", { data: { speed: 2 } });
const { data } = await toko.query("data");

// Canvas colors from the theme.
const color = getComputedStyle(document.documentElement).getPropertyValue("--toko-primary");
```

### SDK helpers

`toko.js` also gives the helpers of the table above, from `toko.mock` to `toko.chat.close`. They use the actions and the events of this file.

`agentOrKey` is an agent of `agents` (an object with `hostId` and `paneId`) or its key `"<hostId>|<paneId>"`.

#### toko.can

`toko.can(action)` is `true` when `toko.context.actions` has the action. Toko puts in `actions` only the actions that the mod can run on this platform, with its permissions.

Before `ready`, or when `ready` has no `actions` (an old Toko), `toko.can` uses the list of the actions of an old Toko: `agents`, `threads`, `thread`, `boards`, `cards`, `card`, `open`, `thread.read`, `question`, `queue`, `capture`, `send`, `reply`, `answer`, `queue.edit`, `queue.now`, `queue.cancel`, `agent.close`, `data`, `data.save`. This list does not look at the permissions or the platform. For the other actions (for example `message` and `chat.open`), it is `false`.

```js
await toko.ready;
sendButton.hidden = !toko.can("message");
```

#### toko.store

Keeps the data of the mod (actions `data` and `data.save`) in an object.

| Member | Use |
| --- | --- |
| `toko.store.load(defaults)` | Waits for `ready`, reads `data`, and resolves with `{ ...defaults, ...saved data }`. When the saved data is not an object, or Toko has no `data` action (the phone, an old Toko), it resolves with a copy of `defaults`. |
| `toko.store.get()` | The current object. |
| `toko.store.set(patch)` | Puts the keys of `patch` in the object (a shallow merge). Saves all the object with `data.save` 300 ms after the last `set`. Returns the `Promise` of this save: all the `set` calls of these 300 ms get the same `Promise`. |

- Call `load` before `set`. A `set` before `load` rejects with `Error("Call toko.store.load before toko.store.set.")`: else the save replaces the saved data with only the patch.
- A failed save writes `Can't save the data of the mod: <error>` to the log and rejects the `Promise`, for example with `The data is larger than 64 KB.`
- When Toko has no `data.save` action (the phone, an old Toko), `set` saves nothing and resolves. There is no error.

```js
const settings = await toko.store.load({ speed: 1, sound: false });
speedInput.value = settings.speed;
speedInput.addEventListener("change", () => {
  toko.store.set({ speed: Number(speedInput.value) }).catch((error) => toko.ui.toast(error.message, { error: true }));
});
```

#### toko.agents

`toko.agents.watch(fn)` calls `fn(map, change)`:

- `map` is a `Map` from the agent key to the agent (the items of the action `agents`). It is the same `Map` at each call. Do not change it.
- `change` is `{ type: "list" }` after a new list (the event `agents`, or the first read), or `{ type: "state", id, state, previous }` after the event `agent.state`. On `agent.state`, the SDK first sets `status` of the agent in the map to `state`. An `agent.state` of an agent that is not in the map does not call `fn`.

When the SDK has no list yet, `watch` reads `agents` one time after `ready`. When the SDK has a list, `watch` calls `fn` with it after `ready`. `watch` returns the function that stops it. On the phone, Toko sends no `agents` event: the SDK reads `agents` again every 10 seconds.

```js
toko.agents.watch((agents, change) => {
  if (change.type === "state" && change.state === "blocked") toko.ui.toast(`${agents.get(change.id).name} waits for you`);
  render([...agents.values()]);
});
```

#### toko.threads

- `toko.threads.watch(fn)` calls `fn(threads)` with the list of the action `threads`, at each event `threads`. When the SDK has no list yet, it reads `threads` one time after `ready`. Else it calls `fn` with the current list after `ready`. It returns the function that stops it. When Toko does not send the event `threads` (an old Toko without `ready.actions`, or the phone), the SDK reads `threads` again every 10 seconds and gives the answer as an event `threads`.
- `toko.threads.of(agentOrKey)` is the conversation of the latest list with this agent in `agent`, not archived, with the newest `updatedAt`. It is `null` when there is none, or before the first list.
- `toko.threads.unread()` is the conversations of the latest list with `unread: true`, not archived. It is `[]` before the first list.

`of` and `unread` use the latest list. Call `watch` first, so that the SDK has a list.

```js
toko.threads.watch(() => {
  badge.textContent = String(toko.threads.unread().length);
});
```

When a read fails (for example the mod has no `read` permission), the SDK writes `Can't read <action>: <error>` to the log and stops the reads every 10 seconds.

#### toko.message

`toko.message(agentOrKey, body, options)` runs the action `message` with `{ hostId, paneId, body, ...options }`. `options` can have `clearFirst` and `at`, as in `reply`. The message continues the conversation of the agent. When the agent has no conversation, Toko creates a new card.

```js
const { cardId, queued, threadCardId } = await toko.message(agent, "Run the tests again.");
```

#### toko.chat

On the desktop, Toko can show its chat panel at the right of a view mod.

- `toko.chat.open(agentOrKey)` runs `chat.open` with `{ hostId, paneId }`.
- `toko.chat.open({ cardId })` runs `chat.open` with `{ cardId }`: the conversation of this card.
- `toko.chat.close()` runs `chat.close`.

Follow the panel with the events `chat.opened { hostId, paneId, width }`, `chat.resized { width }`, `chat.closed {}` and `chat.sent { hostId, paneId, kind, cardId }`. Use `width` to keep your content out from under the panel.

### Mock mode

You can open a mod outside Toko, in a web browser, to work on its look. Then the SDK does not talk to Toko. It answers the actions with data in memory. This is the mock mode.

The SDK is in mock mode when one of these is true:

- The page is not in a frame (`window.parent === window`).
- The URL has `?mock`, and Toko does not serve the page. Toko serves the pages from `toko-mod:` and `http://toko-mod.localhost` on the desktop, and from `/mods/` on the phone.

Toko always shows a mod in a frame, so the mock mode never starts in Toko.

In mock mode:

- `toko.mock` is `true`.
- `toko.js` adds the script `mock.js` of its own folder (`/_sdk/mock.js`).
- `mock.js` reads `mock.json` of the mod folder, if it exists. Else it uses sample data: 3 agents of 3 projects (one `working`, one `blocked`, one `idle`), 3 conversations (2 unread) and 2 boards.
- Then it sends `ready` (with all the actions and `version: "mock"`), `theme`, `agents` and `threads`. `theme` uses the light or the dark colors of Toko, from the `prefers-color-scheme` of the browser, and changes with it.
- `toko.log` writes only to the console of the browser.

The mock answers these actions in memory:

| Action | Mock answer |
| --- | --- |
| `agents`, `threads`, `boards`, `cards`, `card` | The data. `cards` looks for the text in the title and the excerpt. |
| `thread` | The messages of the conversation. A conversation without messages in `mock.json` gets two: its title and its `lastText`. |
| `message`, `reply` | Adds your message to the conversation, makes it the newest, and sends `threads`. No agent answers. |
| `capture` | Adds the cards to `cards`. |
| `thread.read` | Sets `unread` to `false` and sends `threads`. |
| `agent.close` | Removes the agent and sends `agents`. |
| `hosts` | One host for `local` and one for each other `hostId` of the agents. `label` is the `hostLabel` of the agents (`This computer` for `local`), `live` and `canRename` are `true`, `kinds` is `["claude", "pi", "codex"]` and `recentFolders` is `[]`. |
| `agent.start` | Adds an `idle` agent with a new `paneId`, `cwd` set to `folder` and `project` set to the last folder of `folder`, and sends `agents`. |
| `agent.rename` | Changes the `name` of the agent and sends `agents`. |
| `chat.open` | Shows a simple panel in the page with the agent name and a **Close** button. Sends `chat.opened`, and `chat.closed` when you click **Close** or call `chat.close`. |
| `data`, `data.save` | Uses the `localStorage` of the browser, when it is available. Else `data` gives `null`. |
| `question` | `{ question: null }`. |
| `queue` | `{ sends: [] }`. |
| `open`, `send`, `answer`, `queue.edit`, `queue.now`, `queue.cancel` | `{ ok: true }`. |

The other actions give 404 `Unknown action.`. The mock sends no `agent.state`, `agent.done` or card events: use the **Dev** panel in Toko to test them.

`mock.json` is optional. Its keys replace the keys of the sample data: `agents`, `threads`, `boards`, `cards`, and `messages` (an object from the `rootCardId` of a conversation to its messages, as in the answer of `thread`).

```json
{
  "agents": [
    { "hostId": "local", "paneId": "w1:p1", "name": "api", "hostLabel": "This computer", "place": "shop / main",
      "kind": "claude", "status": "working", "color": "blue", "colorHex": "#3b82f6", "queued": 0,
      "cwd": "/home/me/dev/shop", "project": "shop" }
  ],
  "threads": []
}
```

#### Open a mod outside Toko

Each time Toko lists the mods (at the start, and in **Settings > Mods**), it writes a copy of the SDK files in the folder `_sdk` of the mods folder. Toko writes a file again only when its text changed. `_sdk` is not a valid mod id, so Toko does not show it as a mod.

1. Open a terminal in the mods folder (see [The mods folder](#the-mods-folder)).
2. Start a web server: `python3 -m http.server 8000`.
3. Open `http://localhost:8000/<mod id>/` in a web browser. The page loads `/_sdk/toko.js` from the copy, and the SDK starts in mock mode.

Do not open the file `index.html` directly (`file://`): the path `/_sdk/toko.js` does not work there, and `mock.json` cannot load.

### UI kit: `ui.css` and `ui.js`

Two optional files give a sober look that follows the Toko theme, and the common controls of a mod. The look is a start: a mod with its own look overrides the `.tk-*` classes in its CSS, so that the popovers, menus, tooltips and toasts match the mod. Load them after `toko.js`:

```html
<link rel="stylesheet" href="/_sdk/ui.css">
<script src="/_sdk/toko.js"></script>
<script src="/_sdk/ui.js"></script>
<script src="main.js"></script>
```

#### `ui.css`

The classes use the `--toko-*` variables, so they follow the light and the dark mode. Without the variables, they use the light colors of Toko.

| Class | Use |
| --- | --- |
| `body` | Font, text color and background of the theme. For an `overlay` or a `card` mod, set `background: transparent` after it. |
| `.tk-button` | A button with a border. Add `primary`, `ghost` or `danger` for the variants, and `icon-only` for a square button with only an icon (give it an `aria-label`). |
| `.tk-input` | A text field or a text area. |
| `.tk-chip` | A small rounded label, for example a filter. `.active` or `aria-pressed="true"` marks it. |
| `.tk-badge` | A small count. Add `danger` for a red badge. |
| `.tk-pop` | A glass panel: a half-transparent background with a blur, a border, a shadow and round corners. |
| `.tk-row` | A row of a list in a panel: a button with an icon, a `.tk-name` and a `.tk-count`. `aria-pressed="true"` or `aria-selected="true"` marks it. |
| `.tk-menu`, `.tk-menu-item` | The menu of `toko.ui.menu`. Add `danger` to an item for a delete action. |
| `.tk-tooltip` | The bubble of `toko.ui.tooltip`. |
| `.tk-toasts`, `.tk-toast` | The messages of `toko.ui.toast`. `.error` for an error. |
| `.tk-icon` | The icons of `toko.ui.icon`. |

The buttons, rows, chips, menu items and fields show a focus ring for the keyboard (`:focus-visible`).

#### `ui.js`

`ui.js` adds `toko.ui`, `toko.canvas` and `toko.markdown`. It needs `toko.js` before it. All the panels stay inside the page.

| Member | Returns | Use |
| --- | --- | --- |
| `toko.ui.popover(anchor, content, { placement, onClose })` | `{ el, close }` | Shows a `.tk-pop` panel with `role="dialog"` under the anchor element (`placement: "bottom"`, the default) or above it (`"top"`). It goes to the other side when it does not fit. `content` is a node or a text. The focus goes to the first control of the panel. `Esc` and a click outside the panel and the anchor close it. `Esc` gives the focus back to the anchor. The anchor gets `aria-expanded`. `onClose` runs after each close. |
| `toko.ui.menu(x, y, items)` | `{ el, close }` | Shows a menu at `x`, `y` (page pixels). `items`: `[{ label, icon?, danger?, disabled?, title?, onSelect }]`. Roles `menu` and `menuitem`. The focus goes to the first active item. Keys: up and down arrows, `Home`, `End`, `Enter` or `Space` to select, `Esc` to close. A click outside closes it. After a select or `Esc`, the focus goes back to the element that had it. |
| `toko.ui.tooltip()` | `{ show(text, x, y), hide() }` | The one tooltip bubble of the page. `text` is a text or a list of lines. The bubble shows above the point, or below it near the top edge. |
| `toko.ui.toast(text, { error })` | element | Shows a message at the bottom of the page for 4 seconds. `role="status"`, or `role="alert"` for an error. |
| `toko.ui.icon(name, { size })` | `SVGElement` | A [Lucide](https://lucide.dev) icon, 16 px by default, with `aria-hidden="true"`. Names: `x`, `check`, `send`, `clock`, `folder`, `terminal`, `filter`, `maximize`, `minimize`, `shuffle`, `bookmark`, `trash`, `power`, `more-horizontal`, `message-square`, `chevron-down`. An unknown name throws an error. |
| `toko.ui.key(keys, fn)` | `() => void` | A keyboard shortcut, for example `"f"`, `"Escape"`, `"shift+a"`, `"ctrl+k"`. Ctrl, Alt and Meta must match. Shift must match for a letter or a named key, and is free for a sign such as `"?"`. The shortcut does not run when the focus is in a field, a text area, a list box or an editable element. Returns the function that stops it. |
| `toko.canvas(canvas, options)` | `{ start(), stop(), size }` | A drawing loop for a `<canvas>`. See below. |
| `toko.markdown(text)` | `string` | Safe HTML from Markdown. See below. |

```js
const more = document.getElementById("more");
more.addEventListener("click", () => {
  const box = more.getBoundingClientRect();
  toko.ui.menu(box.left, box.bottom + 4, [
    { label: "Open in Toko", icon: "message-square", onSelect: () => toko.chat.open(agent) },
    { label: "Close the agent", icon: "power", danger: true, disabled: !toko.can("agent.close"),
      onSelect: () => toko.do("agent.close", agent).catch((error) => toko.ui.toast(error.message, { error: true })) },
  ]);
});
toko.ui.key("f", () => document.documentElement.requestFullscreen());
```

#### `toko.canvas`

```js
const loop = toko.canvas(document.querySelector("canvas"), {
  fps: 30, // The most frames per second. Default 30.
  draw(ctx, { dt, time, width, height, ratio, calm }) {
    ctx.clearRect(0, 0, width, height);
    // Draw in CSS pixels: the SDK sets the scale of the pixel ratio.
  },
  resize({ width, height, ratio }) {
    // Optional: the size changed. Build the layers again here.
  },
});
```

- The canvas has `width × ratio` by `height × ratio` pixels. `ratio` is `devicePixelRatio`, 2 at most. Before each `draw`, the SDK sets the transform of `ctx` to this ratio, so you draw in CSS pixels.
- The SDK follows the size of the canvas element (`ResizeObserver`, and the `resize` event of the window). When the element has a size of 0 (for example, the view mod is hidden behind another page of Toko), the SDK keeps the old size. The drawing does not start before the element has a size.
- The loop uses `requestAnimationFrame`, at `fps` frames per second at most. It does not draw while `document.hidden` or `toko.hidden` is `true`.
- `dt` is the time since the last frame in seconds, 0.1 at most (after a pause). It is never 0: the first frame gets `1 / fps`, so you can divide by `dt`. `time` is the sum of `dt`. `calm` is `true` when the user asks for less motion (`prefers-reduced-motion: reduce`): make the motion slower or smaller.
- An error in `draw` stops the loop, so the **Dev** log gets one error and not one per frame. `loop.start()` starts it again. `loop.stop()` stops it. `loop.size` is `{ width, height, ratio }`.

#### `toko.markdown`

`toko.markdown(text)` returns HTML from a Markdown text, for example the `text` of a message of `thread`. The SDK escapes the text first, so a `<script>` or an HTML tag in the text stays text. Then it makes:

- Code blocks between ```` ``` ```` lines, and inline code between backticks. No other format is applied inside code.
- `**bold**` and `*italic*`.
- Headings `#` to `######` (`<h1>` to `<h6>`).
- Lists with `-`, `*`, `+` or `1.`.
- Links `[text](https://...)`: only `http:` and `https:` addresses, with `target="_blank" rel="noopener"`. Another link (for example `javascript:`) shows only its text.
- Paragraphs. A line break in a paragraph gives `<br>`.

```js
messageEl.innerHTML = toko.markdown(message.text);
```

In Toko, a click on a link does not open it: the frame of the mod has no `allow-popups` in its sandbox. Show the address as text when the user must open it.

### The SDK files

Toko serves these files for each mod page, with the CSP of a mod without `network`. Another path under `/_sdk/` gives 404.

| Path | Type | Use |
| --- | --- | --- |
| `/_sdk/toko.js` | `text/javascript` | The SDK. Necessary for each page that talks to Toko. |
| `/_sdk/mock.js` | `text/javascript` | The mock mode. `toko.js` loads it only outside Toko. |
| `/_sdk/ui.js` | `text/javascript` | Optional: `toko.ui`, `toko.canvas`, `toko.markdown`. |
| `/_sdk/ui.css` | `text/css` | Optional: the `.tk-*` styles. |

The phone page serves the same files.

## Events

Toko sends these events to the pages of `view`, `overlay`, `window` and `card` mods on the desktop. A page gets no event before its `toko:hello`. The `read` permission is necessary for all events except `ready`, `theme`, `command` and `visibility`. An event from the **Dev** panel has `fake: true` in its message. The SDK gives it to `toko.on` as a real event.

| Name | Data | When |
| --- | --- | --- |
| `ready` | `{ modId, kind, platform: "desktop" \| "phone", permissions: string[], cardId: string \| null, theme, actions: string[], version: string }` | Toko answers `toko:hello`. `toko.ready` resolves with this data. `cardId`: the card of a `card` mod, else `null`. `actions`: the actions that this mod can run now, from its permissions and the platform (the phone has no desktop action). `version`: the Toko version, for example `"0.8.0"`. |
| `theme` | `{ mode: "light" \| "dark", colorTheme: string, colors: Record<string, string> }` | Just after `ready`, then at each change of mode or color theme. `colors` keys: `background`, `foreground`, `card`, `primary`, `primary-foreground`, `muted`, `muted-foreground`, `border`, `accent`, `destructive`. |
| `visibility` | `{ hidden: boolean }` | Toko hides or shows the view mod: the user opens the board (Ctrl+M) or another page. A mod that starts hidden gets `{ hidden: true }` just after `theme`. The mod shares the main thread with Toko: stop the animations and the timers while it is hidden. `toko.canvas` does it for its loop. |
| `agents` | The answer of the action `agents`: `{ agents: [...] }` | After `ready`, then when the list or a state changes (at most every 500 ms). |
| `threads` | The answer of the action `threads`: `{ threads: [...] }`, with `unread` | After `agents`, then when the list or a read state changes: a conversation is read, a send starts, an agent replies, a follow-up card is added (at most every second). |
| `agent.state` | `{ id, name, state, previous }` | An agent changes state. `state` and `previous` are agent states. |
| `agent.done` | `{ id, name }` | An agent goes from `working` to `idle` or `done`. |
| `card.created` | `{ id, title, boardId }` | A card is put on the open board. |
| `card.updated` | `{ id, title, boardId }` | A card of the open board changes. |
| `card.deleted` | `{ id, title, boardId }` | A card goes from the open board. |
| `board.opened` | `{ id, name }` | The user opens another board. The cards of this board do not give `card.created`. |
| `command` | `{ id }` | The user runs a palette command of this mod (`commands` of the manifest). |
| `chat.opened` | `{ hostId, paneId, width }` | The chat panel of this mod opens on an agent (see `chat.open`). `width`: the panel width in pixels. |
| `chat.resized` | `{ width }` | The user changes the width of the chat panel of this mod. |
| `chat.closed` | `{}` | The chat panel of this mod closes. |
| `chat.sent` | `{ hostId, paneId, kind: "message" \| "card", cardId }` | The user sends from the chat panel of this mod. `kind`: a text (`message`) or a card. `cardId`: the card of the send. |

The `id` of an agent in `agent.state` and `agent.done` is `"<hostId>|<paneId>"`, for example `"local|w1:p3"`. It matches `hostId` and `paneId` of the action `agents`:

```js
const key = (agent) => `${agent.hostId}|${agent.paneId}`;
```

The agent states are `idle`, `working`, `blocked`, `done` and `unknown`.

## Actions

The actions are the actions of the phone page (Mobile access), with the same bodies and answers, plus `open`, `thread.read`, `question`, `answer`, `data`, `data.save`, `queue`, `queue.edit`, `queue.now`, `queue.cancel`, `agent.close`, `hosts`, `agent.start`, `agent.rename`, `chat.open` and `chat.close` on the desktop. A card id of `capture` and `reply` is a version 4 UUID that the mod makes with `toko.uuid()`. If you send the same id two times, Toko creates the card only one time.

To write to an agent, use `message`, not `reply` or `capture`: Toko continues the conversation of the agent, or creates a new card.

### `boards` (read)

Body: none. Answer: the boards that are not archived, in the order of the sidebar.

```ts
{ boards: { id: string; name: string; isInbox: boolean; cardCount: number }[] }
```

### `cards` (read)

Search the library, like the Library page. Archived cards are not included.

```ts
// Body
{ text?: string;      // Default "". Empty: newest first. At most 200 characters.
  boardId?: string;   // Absent: all the boards.
  limit?: number }    // Integer from 1 to 100. Default 50.
// Answer
{ cards: {
    id: string; title: string;
    excerpt: string;   // Plain text around the match, or the start of the card.
    status: "draft" | "ready" | "sent" | "archived";
    origin: "user" | "robot" | "herdr";
    tags: { name: string; color: string }[];
    boardIds: string[];
    updatedAt: string; // ISO date
  }[] }
```

### `card` (read)

One card with its full text.

```ts
// Body
{ id: string }
// Answer
{ id: string; title: string;
  body: string;        // Markdown.
  status: "draft" | "ready" | "sent" | "archived";
  tags: { name: string; color: string }[];
  updatedAt: string }
```

An unknown id gives 404 `This card does not exist.`

### `agents` (read)

Body: none. Answer: the live agents of the Herdr hosts.

```ts
{ agents: {
    hostId: string; paneId: string;
    name: string;      // The pane name.
    hostLabel: string; // "This computer" or the SSH host.
    place: string;     // Workspace and tab.
    kind: string;      // claude, codex, pi...
    status: "idle" | "working" | "blocked" | "done" | "unknown";
    color: "gray" | "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | null;
    queued: number;    // Sends that wait in the queue of the agent.
    cwd: string | null; // The working folder of the pane. null when the pane has none.
    colorHex: string;  // The color as hex, for example "#4fc9b8". Without a color: a color from the name, always the same.
    project: string | null; // The last folder of cwd, else the workspace of place, else null.
  }[] }
```

The hex colors are `gray #b4b4bc`, `red #f08a7e`, `orange #f4a259`, `yellow #f2cf5b`, `green #7fd08f`, `teal #4fc9b8`, `blue #6fa8e8`, `purple #a993e6`. An agent without a color gets one of `#f4a259 #f2cf5b #4fc9b8 #6fa8e8 #a993e6 #ee8fb8`.

### `threads` (read)

Body: none. Answer: the agent conversations of the last 14 days, newest first, at most 50. Archived conversations are not included.

```ts
{ threads: {
    rootCardId: string; leafCardId: string; // First card, newest card.
    title: string;
    lastText: string;  // At most 200 characters.
    lastRole: string;  // "You", "Robot" or the agent label.
    agentLabel: string | null;
    status: string | null;      // Status of the newest send.
    updatedAt: string;
    messageCount: number;
    boardId: string | null; boardName: string | null;
    agentStatus: string | null; // Live state of the agent, null when its pane is gone.
    archived: boolean;
    draft?: true;
    agent?: { hostId: string; paneId: string }; // The agent of the newest send. Absent when the conversation has no send.
    unread: boolean;   // Same rule as the Threads view: the newest message is not from you, and it is newer than the last read.
  }[] }
```

### `thread` (read)

```ts
// Body
{ cardId: string }   // A card of the conversation, usually leafCardId.
// Answer
{ messages: {
    cardId: string; role: string;
    side: "you" | "agent";
    text: string;      // Markdown.
    at: string;
    agent?: { kind: string | null; hostId: string; paneId: string };
    draft?: true;
    links?: { cardId: string; title: string }[];
  }[];
  replyTo: { hostId: string; paneId: string; agentLabel: string; cardId: string } | null;
  pending: boolean;  // A send waits for its reply.
  agent: { hostId: string; paneId: string; label: string; status: string } | null }
```

### `capture` (write)

Create cards. At most 50 cards in one request. A card has 1 to 20000 characters.

```ts
// Body
{ cards: {
    id: string;        // toko.uuid()
    body: string;      // Markdown.
    createdAt: string; // ISO date.
    boardId?: string;  // Absent, gone or archived board: the Inbox.
    target?: { hostId: string; paneId: string }; // Queue the card When idle on this agent.
    clearFirst?: boolean; // With target: Clear context first. Absent: the setting Clear context for a new topic (Settings > Herdr).
    at?: string;          // With target: an ISO date. The send goes At a time instead of When idle.
  }[] }
// Answer: one result per card, in the same order.
{ results: {
    id: string;
    status: "created" | "exists" | "error";
    queued: boolean;   // The card is in the queue of its target.
    error?: string;
  }[] }
```

A bad card gets a result with `status: "error"`. The other cards of the request are still created. A body without a `cards` list gives 400. With a `target`, a `clearFirst` that is not `true` or `false` gives the error `The clearFirst field must be true or false.`, an `at` that is not a date gives `The at field must be an ISO date.`, and a time that has passed gives `This time has passed. Pick a later time.`. An agent without a clear command never clears its context.

### `send` (write)

Queue an existing card When idle on an agent, with the templates of the agent.

```ts
// Body
{ cardId: string; hostId: string; paneId: string }
// Answer
{ ok: true }
```

### `reply` (write)

Add a follow-up card after a card of a conversation, and queue it When idle on the agent of `replyTo`. A follow-up keeps the context of the agent: Toko does not clear the context unless `clearFirst` is `true`.

```ts
// Body
{ id: string;          // toko.uuid()
  afterCardId: string; // Usually replyTo.cardId of the thread.
  body: string;
  clearFirst?: boolean; // Clear context first. Absent: false.
  at?: string }         // An ISO date: the send goes At a time instead of When idle.
// Answer
{ cardId: string; queued: boolean }
```

A `clearFirst` that is not `true` or `false` gives 400 `The clearFirst field must be true or false.` An `at` that is not a date gives 400 `The at field must be an ISO date.` A time that has passed gives 400 `This time has passed. Pick a later time.` An agent without a clear command never clears its context.

### `message` (write)

Write to an agent. Use this action to talk to an agent: Toko chooses between a follow-up and a new card.

- The agent has a conversation in `threads` (the newest one that is not archived, with `agent` equal to this agent): the message is a follow-up of this conversation, as `reply` after its `leafCardId`. Toko does not clear the context unless `clearFirst` is `true`.
- Else: a new card in the Inbox, queued on the agent, as `capture` with a `target`. `clearFirst` absent: the setting Clear context for a new topic (Settings > Herdr).

Toko makes the card id.

```ts
// Body
{ hostId: string; paneId: string; // From agents.
  body: string;         // Markdown. 1 to 20000 characters.
  clearFirst?: boolean; // Clear context first.
  at?: string }         // An ISO date: the send goes At a time instead of When idle.
// Answer
{ cardId: string; queued: boolean;
  threadCardId: string | null } // rootCardId of the conversation, null for a new card.
```

A body without a string `hostId` and a string `paneId` gives 400 `The body needs a hostId and a paneId.` An empty `body` gives 400 `Write a message.` A bad `clearFirst` or `at` gives 400, as in `reply`. An agent that is not in the agent list gives 404 `This agent is gone.` When the send fails, the status is 409 with the reason.

### `open` (read)

Open the conversation of a card in the Threads view, for example the reply card of an agent. Toko opens the Threads view and selects the thread of the card.

```ts
// Body
{ cardId: string }
// Answer
{ ok: true }
```

A body without a string `cardId` gives 400 `The body needs a cardId.` A card that is not in a listed thread (the threads of the last 14 days) gives 404 `This card has no thread.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `thread.read` (read)

Mark the conversation of a card as read, as when you open it in the Threads view. The Threads view shows it as read at once, and `threads` then gives `unread: false`.

```ts
// Body
{ cardId: string }   // A card of the conversation, usually leafCardId or rootCardId.
// Answer
{ ok: true }
```

A body without a string `cardId` gives 400 `The body needs a cardId.` A card that is not in a listed thread (the threads of the last 14 days) gives 404 `This card has no thread.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `question` (read)

Read the question of a blocked agent from the screen of its pane: a permission prompt, a question with options, or a question with several tabs. Use the `hostId` and `paneId` of `agents`.

```ts
// Body
{ hostId: string; paneId: string }
// Answer: null when the agent is not blocked.
{ question: {
    tabs: { label: string; done: boolean; active: boolean }[]; // [] when the question has one part.
    text: string;      // The question text above the options. "" when the screen shows none.
    options: {
      key: string;     // "1" to "9": the key that picks the option.
      label: string;
      description: string; // The lines under the label. "" when there are none.
      selected: boolean;   // The cursor is on this option.
    }[];               // [] when the screen shows no numbered menu.
    typeKey: string | null; // The key of the option that opens a text field ("Type something."), or null.
    screen: string;    // The last lines of the screen, as read. Show it when options is [].
  } | null }
```

Toko reads the screen text without colors, so `active` is a guess: the first tab without an answer, else the last tab. A body without a string `hostId` and a string `paneId` gives 400 `The body needs a hostId and a paneId.` An agent that is not in the agent list gives 404 `This agent is gone.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `answer` (write)

Answer the question of a blocked agent: pick an option with its key, or send a text.

```ts
// Body: an option...
{ hostId: string; paneId: string; key: string } // key: an option key of the question, "1" to "9".
// ...or a text.
{ hostId: string; paneId: string; text: string }
// Answer
{ ok: true }
```

Toko reads the question again before it answers. A text goes in the text field of the `typeKey` option. When the question has no such option, Toko presses Escape and sends the text as a new prompt. A body without a string `hostId` and a string `paneId` gives 400 `The body needs a hostId and a paneId.` A body without a string `key` or a string `text` gives 400 `The body needs a key or a text.` An agent that is not in the agent list gives 404 `This agent is gone.` When Toko cannot answer, the status is 409 with the reason, for example `The agent is not blocked.`, `The question changed. Read it again.` or `The answer is empty.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `data` (no permission)

Read the data that the mod saved with `data.save`. Each mod has its own data.

```ts
// Body: none.
// Answer: null when the mod saved nothing.
{ data: unknown }
```

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `data.save` (no permission)

Save data of the mod, for example its settings. The data replaces the data saved before. It stays after a restart of Toko.

```ts
// Body
{ data: unknown }    // Any JSON value.
// Answer
{ ok: true }
```

A body without `data` gives 400 `The body needs data.` Data whose JSON text is longer than 65536 characters gives 413 `The data is larger than 64 KB.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `queue` (read)

Read the queue of an agent: the sends that wait for the agent, first send first. The send that the agent works on now is not in the queue. Use the `hostId` and `paneId` of `agents`.

```ts
// Body
{ hostId: string; paneId: string }
// Answer
{ sends: {
    id: string;        // The id for queue.edit, queue.now and queue.cancel.
    cardId: string;
    title: string;     // The title of the card, else the start of its text. At most 60 characters.
    scheduleMode: "idle" | "time"; // When idle, or At a time.
    scheduledAt: string | null;    // ISO date of an At a time send, else null.
    clearFirst: boolean; // Clear context first.
    canClear: boolean;   // The agent has a clear command. When it is false, clearFirst has no effect.
    forcedStart: boolean;
  }[] }              // [] when no send waits.
```

A body without a string `hostId` and a string `paneId` gives 400 `The body needs a hostId and a paneId.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `queue.edit` (write)

Change a send of the queue: Clear context first, and When idle or At a time.

```ts
// Body
{ sendId: string;
  clearFirst?: boolean;  // Absent: no change.
  at?: string | null }   // null: When idle. An ISO date: At a time. Absent: no change.
// Answer
{ ok: true }
```

A send that goes When idle while its agent is free starts at once. A body without a string `sendId` gives 400 `The body needs a sendId.` A send that is not in the queue gives 404 `This send is not in the queue.` A time that has passed gives 400 `This time has passed. Pick a later time.` A bad `clearFirst` or `at` gives 400, as in `reply`.

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `queue.now` (write)

Send a send of the queue now, as **Send now** in the queue of the agent. When the agent works or waits for a reply, the send goes first in the queue, When idle.

```ts
// Body
{ sendId: string }
// Answer
{ ok: true }
```

A body without a string `sendId` gives 400 `The body needs a sendId.` A send that is not in the queue gives 404 `This send is not in the queue.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `queue.cancel` (write)

Remove a send from the queue, as **Cancel** in the queue of the agent. The card stays.

```ts
// Body
{ sendId: string }
// Answer
{ ok: true }
```

A body without a string `sendId` gives 400 `The body needs a sendId.` A send that is not in the queue gives 404 `This send is not in the queue.`

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `agent.close` (write)

Close the pane of an agent, as **Close** on the pane in the Herdr sidebar. The agent stops. A send that waits for its reply on this pane stops.

```ts
// Body
{ hostId: string; paneId: string }
// Answer
{ ok: true }
```

A body without a string `hostId` and a string `paneId` gives 400 `The body needs a hostId and a paneId.` An agent that is not in the agent list gives 404 `This agent is gone.` When Herdr cannot close the pane, the status is 409 with the reason, for example `Can't close: <error>`.

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `hosts` (read)

Read the hosts where Toko can start an agent: the hosts of the **Host** list of **New agent**. This computer comes first, then the SSH hosts, then the Herdr 2 hosts. Toko gives only the hosts of the Herdr integrations that are on in **Settings > Herdr**.

```ts
// Body: none.
// Answer
{ hosts: {
    hostId: string;    // The hostId for agent.start, as in agents.
    label: string;     // "This computer", the SSH host, or "<name> (Herdr 2)". The same text as hostLabel of agents.
    live: boolean;     // Toko can reach Herdr on this host now. agent.start needs a live host.
    canRename: boolean; // false for a Herdr 2 host: agent.rename gives 409 there.
    kinds: string[];   // The agent kinds for agent.start: claude, codex, pi...
    recentFolders: string[]; // At most 5 folders, newest first. With no recent folder: the folder of the first agent of the host, when it has one.
  }[] }
```

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `agent.start` (write)

Start a new agent, as **New agent** in the Herdr sidebar. Toko sends no card to it. Toko starts the agent with the command that **New agent** remembers for the kind (with its arguments), else with the kind name. Toko keeps the folder in the recent folders of the host. The new agent comes in the next `agents` event.

```ts
// Body
{ hostId: string;  // A hostId of hosts.
  kind: string;    // A kind of hosts.
  name: string;    // The agent name.
  folder: string;  // The working folder on the host, for example "~/dev/shop" or "/home/me/dev/shop".
  near?: string }  // The paneId of an agent of the same host. The new agent goes next to it.
// Answer
{ ok: true }
```

The place of the new agent:

- With `near`, on a Herdr host: a new tab in the workspace of the `near` agent.
- With `near`, on a Herdr 2 host: the space of the `near` agent.
- Without `near`, or when the `near` agent is gone: the first place of **New agent**. On a Herdr host, this is a new tab in the first workspace. On a Herdr 2 host, this is no space.

On a Herdr host, the name has 1 to 40 letters, digits, dots, dashes or underscores, and does not start with a dash. On a Herdr 2 host, Toko changes the other characters.

| Status | When |
| --- | --- |
| 400 | `The body needs a hostId, a kind, a name and a folder.` (a field is absent or is not a string), `Unknown agent kind.`, `Enter a folder.`, or `Use letters, digits, dot, dash or underscore.` |
| 409 | The host is not on or Toko cannot reach it, for example `Herdr is not reachable on tower.` |
| 500 | The start failed, for example `Can't start the agent: <error>` or `Use a full path, for example /home/me/project.` |

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `agent.rename` (write)

Rename an agent, as **Rename** on the agent in the Herdr sidebar. The new name comes in the next `agents` event.

```ts
// Body
{ hostId: string; paneId: string; name: string }
// Answer
{ ok: true }
```

The name rule is the rule of `agent.start` on a Herdr host.

| Status | When |
| --- | --- |
| 400 | `The body needs a hostId, a paneId and a name.` or `Use letters, digits, dot, dash or underscore.` |
| 404 | `This agent is gone.` |
| 409 | `This host cannot rename an agent.` (a Herdr 2 host, `canRename` is `false`), or Herdr cannot rename the agent, for example `Can't rename: <error>`. |

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `chat.open` (read)

Open the chat panel of Toko for this mod, on an agent: the conversation with the agent and a field to write to it. The mod gets `chat.opened`, then `chat.resized`, `chat.sent` and `chat.closed`. One chat panel shows at a time: a new `chat.open` replaces it.

```ts
// Body: an agent...
{ hostId: string; paneId: string }
// ...or a card of a conversation of threads: the agent of this conversation.
{ cardId: string }
// Answer
{ ok: true }
```

A body without a string `hostId` and a string `paneId`, or a string `cardId`, gives 400 `The body needs a hostId and a paneId, or a cardId.` A card that is not in a listed thread with an agent gives 404 `This card has no thread.` With `{ hostId, paneId }`, an agent that is not in the agent list gives 404 `This agent is gone.` With `{ cardId }`, the panel opens also when the agent is gone: it shows the conversation, without the message field. The card of `{ cardId }` shows in the middle of the panel with a highlight for 2 s. The panel keeps the last width that the user gave.

This action is for the desktop only. The phone page answers 404 `Unknown action.`

### `chat.close` (read)

Close the chat panel of this mod. When the panel shows for another mod, or no panel shows, nothing changes.

```ts
// Body: none.
// Answer
{ ok: true }
```

This action is for the desktop only. The phone page answers 404 `Unknown action.`

`pair` and `mods` are never allowed: they give 404 `Unknown action.`

### Errors

| Status | When |
| --- | --- |
| 400 | Bad message or bad body. |
| 403 | No permission: `This mod has no read permission.` or `This mod has no write permission.` |
| 404 | `Unknown action.`, `This card does not exist.`, `This card is not on the desktop yet.`, `This card has no thread.`, `This agent is gone.`, or `This send is not in the queue.` |
| 409 | The action cannot run now, for example `No agent to reply to.` or `The agent is not blocked.` |
| 413 | `The data is larger than 64 KB.` |
| 500 | Another error. |
| 503 | `Toko is still loading.` |

The SDK rejects the promise with `Error(text)`. Show `error.message` to the user.

## Recipes

Short and complete examples. Each one uses the SDK helpers. Put the HTML in `index.html` and the script in `main.js`.

### Talk to an agent

The chat panel of Toko shows the conversation with the agent, a field to write, the queue and the questions of the agent. Open it with `toko.chat.open`. It needs `read`. It has the look of Toko: when your mod has its own look, show your own panel instead (rule 6 of [For AI agents](#for-ai-agents)), and send with `toko.message`.

```html
<link rel="stylesheet" href="/_sdk/ui.css">
<div id="agents"></div>
<p id="status" role="status"></p>
<script src="/_sdk/toko.js"></script>
<script src="main.js"></script>
```

```js
const list = document.getElementById("agents");
const status = document.getElementById("status");
toko.agents.watch((agents) => {
  list.replaceChildren(...[...agents.values()].map((agent) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tk-button";
    button.textContent = agent.name;
    button.addEventListener("click", () => toko.chat.open(agent).catch((error) => (status.textContent = error.message)));
    return button;
  }));
});
```

To send a text without the panel, use `toko.message`. It needs `write`. The message continues the conversation of the agent, or creates a new card in the Inbox.

```js
async function askForTests(agent) {
  try {
    await toko.message(agent, "Run the tests again.");
    status.textContent = `Message queued for ${agent.name}.`;
  } catch (error) {
    status.textContent = error.message;
  }
}
```

### Show the unread conversations

`toko.threads.watch` calls the function at each change of the conversations. `toko.threads.unread()` gives the unread ones. It needs `read`.

```html
<link rel="stylesheet" href="/_sdk/ui.css">
<h1>Unread <span id="count" class="tk-badge" hidden></span></h1>
<div id="threads"></div>
<script src="/_sdk/toko.js"></script>
<script src="main.js"></script>
```

```js
const count = document.getElementById("count");
const list = document.getElementById("threads");
toko.threads.watch(() => {
  const unread = toko.threads.unread();
  count.hidden = unread.length === 0;
  count.textContent = String(unread.length);
  list.replaceChildren(...unread.map((thread) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "tk-row";
    row.textContent = `${thread.agentLabel ?? "You"}: ${thread.title}`;
    // Open the conversation in the chat panel. thread.read marks it as read.
    row.addEventListener("click", () => {
      toko.chat.open({ cardId: thread.leafCardId }).catch((error) => toko.log(error.message));
      toko.do("thread.read", { cardId: thread.leafCardId }).catch((error) => toko.log(error.message));
    });
    return row;
  }));
});
```

`toko.threads.of(agent)` gives the newest conversation of one agent. Count the unread conversations of each agent with `thread.agent` and `toko.agentKey`.

### Save settings

`toko.store` reads the data of the mod one time, and saves it 300 ms after the last change. It needs no permission.

```html
<label><input type="checkbox" id="compact" disabled> Compact</label>
<script src="/_sdk/toko.js"></script>
<script src="main.js"></script>
```

```js
const box = document.getElementById("compact");
toko.store.load({ compact: false }).then((settings) => {
  box.checked = settings.compact;
  box.disabled = false; // A set before load rejects: keep the field off until load.
  document.body.classList.toggle("compact", settings.compact);
});
box.addEventListener("change", () => {
  document.body.classList.toggle("compact", box.checked);
  toko.store.set({ compact: box.checked }).catch((error) => toko.log(error.message));
});
```

### A drawing loop

`toko.canvas` sets the size of the canvas for the pixel ratio, follows its size, and runs the loop. It pauses while the page is hidden. Draw in CSS pixels. `calm` is `true` when the user asks for less motion.

```html
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
<canvas id="scene" aria-label="One dot per agent, in the color of the agent."></canvas>
<script src="/_sdk/toko.js"></script>
<script src="/_sdk/ui.js"></script>
<script src="main.js"></script>
```

```js
let agents = [];
toko.agents.watch((map) => (agents = [...map.values()]));
toko.canvas(document.getElementById("scene"), {
  draw(ctx, { time, width, height, calm }) {
    ctx.clearRect(0, 0, width, height);
    const wave = calm ? 4 : 20; // Less motion when the user asks for it.
    agents.forEach((agent, i) => {
      const x = (width / (agents.length + 1)) * (i + 1);
      const y = height / 2 + Math.sin(time * 2 + i) * wave;
      ctx.fillStyle = agent.colorHex;
      ctx.beginPath();
      ctx.arc(x, y, agent.status === "working" ? 12 : 8, 0, Math.PI * 2);
      ctx.fill();
    });
  },
});
```

### A menu on a right-click

`toko.ui.menu` shows a menu that works with the keyboard. The `contextmenu` event comes from a right-click, the Menu key and `Shift+F10`. `toko.can` tells if the mod can run an action: disable the item when it cannot. Load `ui.css` and `ui.js`. The menu below needs `read`, and `write` for **Terminate agent**.

```js
// Each agent is a <button data-key="hostId|paneId"> in #agents. toko.agents.get needs a toko.agents.watch first.
document.getElementById("agents").addEventListener("contextmenu", (event) => {
  const button = event.target.closest("[data-key]");
  const agent = button && toko.agents.get(button.dataset.key);
  if (!agent) return;
  event.preventDefault();
  const box = button.getBoundingClientRect();
  const canClose = toko.can("agent.close");
  // A key gives no pointer position: open the menu under the button.
  toko.ui.menu(event.clientX || box.left, event.clientY || box.bottom, [
    { label: "Open chat", icon: "message-square", onSelect: () => toko.chat.open(agent) },
    {
      label: "Terminate agent", icon: "power", danger: true, disabled: !canClose,
      title: canClose ? undefined : "This mod needs the write permission.",
      onSelect: () => toko.do("agent.close", { hostId: agent.hostId, paneId: agent.paneId })
        .catch((error) => toko.ui.toast(error.message, { error: true })),
    },
  ]);
});
```

### Check a mod outside Toko

Use the mock mode to see the mod in a web browser, without Toko (see [Mock mode](#mock-mode)).

1. Start Toko, or open **Settings > Mods**, one time: Toko writes the SDK files in the folder `_sdk` of the mods folder.
2. Serve the mods folder: `python3 -m http.server 8000 --directory ~/.local/share/mg.toko/mods` (Linux; see [The mods folder](#the-mods-folder) for the other systems).
3. Open `http://localhost:8000/<mod id>/`. The SDK starts in mock mode, with the sample data.
4. To test your own data, write a `mock.json` in the mod folder, then reload the page. The template **Agent view** has one.
5. An agent that cannot see the screen can take a capture with a headless browser, if it has one. For example: `chromium --headless --virtual-time-budget=3000 --window-size=1280,800 --screenshot=/tmp/mod.png http://localhost:8000/<mod id>/`. Look at the capture, and at the errors of the console.

The mock mode sends no `agent.state`, `agent.done` or card events. In Toko, use the **Dev** panel to test them.

## The bridge protocol

The SDK uses `postMessage` between the mod page and Toko. You need this only to write a mod without the SDK.

From the mod to Toko:

| Message | Meaning |
| --- | --- |
| `{ type: "toko:hello" }` | The page started. Toko answers with the event `ready`. |
| `{ type: "toko:ping" }` | The page is alive. Send it every 1000 ms. |
| `{ type: "toko:request", id: number, action: string, body?: object }` | Run an action. |
| `{ type: "toko:error", message: string, stack?: string }` | An uncaught error. |
| `{ type: "toko:log", text: string }` | A line for the **Dev** log. |
| `{ type: "toko:key", key: "ctrl+m" }` | The user pressed `Ctrl+M` in the page: Toko switches between the board and the view mod. |

From Toko to the mod:

| Message | Meaning |
| --- | --- |
| `{ type: "toko:reply", id: number, status: number, body: unknown }` | The answer to the request with the same `id`. Status 400 or more: `body` is `{ error: string }`. |
| `{ type: "toko:event", name: string, data: unknown, fake?: true }` | An event. |

Send with `window.parent.postMessage(message, "*")`. Toko accepts only the messages of the mod page. A request without a number `id` gets no reply.

```mermaid
sequenceDiagram
    participant Mod as Mod page (iframe)
    participant Toko as Toko window
    Mod->>Toko: toko:hello
    Toko-->>Mod: toko:event ready, then theme, agents and threads
    loop Every second
        Mod->>Toko: toko:ping
    end
    Mod->>Toko: toko:request { id, action, body }
    Toko->>Toko: Check the message and the permission
    Toko-->>Mod: toko:reply { id, status, body }
    Toko-->>Mod: toko:event (agent.state, card.created...)
```

## Settings > Mods

The top of the page has three buttons, then the path of the mods folder:

- **New mod**: a dialog with **Name** and **Kind**. **Create** makes the mod from the template (a `view` that lists the agents) in the mods folder. The new mod is off.
- **Build a mod with an agent**: see [Build a mod with an agent](#build-a-mod-with-an-agent).
- **Refresh** reads the mods folder again.
- **Copy path** copies the path of the mods folder.

**Your mods** has one row per mod of the mods folder: its name, version, id, kind, description, and its permissions in plain words or its error text. Each row has **Ask an agent**, **Send to host** and a switch. You cannot turn on a mod with an error. You can still turn it off.

**Get mods** lists the mods that you can install: the examples that come with Toko and the mods of the online catalog of the Toko website (`https://donovan-ratefison.github.io/toko/mods/catalog.json`). Toko reads the catalog once when you open the tab. When a mod is in both lists, the catalog version shows only when it is newer; else Toko uses the example that comes with it, with no download. **Install** copies the mod into your mods folder, off. For a catalog mod, Toko downloads its file and compares its SHA-256 with the catalog. A different SHA-256 gives `The file of <name> is damaged. Try again later.` and Toko writes nothing. A mod that is in your mods folder shows **Installed**. When the list has a newer version of an installed mod, the row shows **Update to** and the new version. **Update** asks you to confirm, then replaces the files of the mod with the new files. The old folder goes to `.old/<id>-<seconds>` in the mods folder, so your changes stay there. If the mod is on and the new version asks for `write` or `network` in addition, Toko turns the mod off. Turn it on again to accept the new permissions. When Toko cannot reach the catalog (no network), the section shows `Can't reach the mod catalog. You see the mods that come with Toko.` and lists only the examples. Under the list, **toko website** copies the address of the Mods page of the website, with the previews of the mods.

**New mod** and **Build a mod with an agent** make the mod id from the name: lower case, `a-z`, `0-9` and `-`. If the id exists, Toko adds `-2`, `-3`, and so on. For the kind `card`, `cardTag` is the mod id. For the kind `skin`, `entry` is `style.css`.

Toko writes `AGENTS.md` (this guide) and `CLAUDE.md` into each mod that it creates or installs, when they are absent.

The examples:

| Example | Kind | What it shows |
| --- | --- | --- |
| `hello` | `view` | The boards with their card count, and a form that creates a card. |
| `fire` | `view` | Keep the fire on: a fire that grows with each finished agent and each new card. Palette command **Keep the fire on: Add a log**. |
| `aquarium` | `view` | Each agent is a fish. Its speed and glow show its state. Click a fish to talk to its agent. |
| `office` | `view` | An office building: each agent is a person at a desk, each project is a room. |
| `confetti` | `overlay` | A confetti burst when an agent is done. |
| `neon` | `skin` | A neon look for the dark mode. |
| `radar` | `window` | A round sonar of the agents, on top of the other apps. |
| `chart` | `card` | A bar chart from the lines `label: number` of each card with the tag `chart`. |

## Turn mods on

1. Put the mod folder in the mods folder, or use **New mod** or **Install**.
2. Open **Settings > Mods**. Click **Refresh** if the mod is not in the list.
3. Turn on the switch of the mod. For a mod with `write` or `network`, click **Turn on** in the dialog.

One `view` and one `overlay` can be on at a time: when you turn one on, Toko turns off the other mod of the same kind. Any number of `skin`, `window` and `card` mods can be on. At the start, Toko shows a toast for a mod that is on but missing (`The mod <id> is not in the mods folder.`) or that has an error (`The mod <name> has an error: <error>`).

For each mod that is on and has `commands`, the command palette has one command `<mod name>: <title>`. It sends the event `command` to the mod.

**Ctrl+Shift+M** hides or shows all the mods (view, overlay, skins, card pages) for this session. Mod windows stay open. It does not change the settings: the next start of Toko shows the mods again. When you turn a mod on, Toko shows the mods again. On another page than the board, with a view mod on, `Ctrl+Shift+M` opens the board with the mods. When no mod is on, it shows `No mod is on. Turn one on in Settings > Mods.` The command palette has the same command: **Show or hide mods**.

**Ctrl+M** switches between the board and the view mod. The page of the mod stays alive and hidden while the board shows: the switch back is instant, with no reload. The switch in the top bar (**Board** and the name of the mod) does the same. The command palette has the same command: **Switch board / mod**. On another page than the board, `Ctrl+M` opens the board with the view mod. When no view mod is on, or the mods are hidden, it shows `No view mod is on. Turn one on in Settings > Mods.`

A page that loads `/_sdk/toko.js` sends `Ctrl+M` to Toko. The other keys stay in the mod: if `Ctrl+Shift+M` does nothing, click the bar above the view mod first, or click **Exit**. A page without the SDK keeps all its keys: use the switch in the top bar (**Board** and the name of the mod).

### Immersive mode

A `view` mod with `"immersive": true` in its `mod.json` takes the full screen when it shows:

- The Toko window goes fullscreen. A window that was fullscreen before stays fullscreen after.
- The top bar and the sidebar of Toko do not show.
- The bar of the mod (the board / mod switch, the name, **Dev**, **Reload**, **Exit**) shows when the pointer touches the top edge of the screen. It hides when the pointer leaves it.
- `Ctrl+M` or **Board** in the bar of the mod shows the board with the normal interface, and the window leaves the fullscreen. `Ctrl+M` again shows the mod in immersive mode.
- Another page (for example Threads or Settings), `Ctrl+Shift+M` or a turn off of the mod also ends the immersive mode.
- `Esc` stays in the mod: Toko does not use it.
- The toasts, the command palette (`Ctrl+K` outside the page of the mod), the dialogs and the chat panel show on top of the mod.

The mod does not need the Fullscreen API of the browser for this.

## Hot reload

Toko checks the files of each mod that is on every 700 ms, for all the kinds. When a file changes, Toko reloads the page (or the style sheet of a skin). Toko skips the folders `node_modules` and `.git`, symbolic links, and the files after the first 5000.

Toko reads `mod.json` again at a reload only for a `view` mod. For the other kinds, turn the mod off and on to use a changed `mod.json`. If a change gives an error in the `mod.json` of a view mod, the view page shows the error in place of the mod. Correct the file and save it: Toko shows the mod again.

The page starts again from zero at each reload. Keep nothing important in memory only. A view mod page does not start again when the user opens another page: it stays alive, hidden. It starts again only at a reload, when the mod is turned off, or with `Ctrl+Shift+M`. **Reload** in the bar of a view mod reloads it at once.

## The Dev panel

Click **Dev** in the bar of a view mod. A panel opens at the right. Only a view mod has this panel.

- **Send test event**: choose an event in the list, then click **Send**. The list has only the events that the mod can get: `agent.state: blocked`, `agent.done`, `card.created`, `theme`, and `command: <id>` (the first command of the manifest). The test agent has the id `local|test` and the name `test-agent`. The test card has the id `test-card` and the title `Test card`. The message of a test event has `fake: true`.
- **Log**: the newest line first, at most 200 lines. Each line has the time, the type (`request`, `event`, `error` or `log`), the text, and the status of a request. A test event shows as `<name> (test)`.
- **Clear** empties the log.

Use it to test a mod without a real agent.

## Build a mod with an agent

1. In **Settings > Mods**, click **Build a mod with an agent**. The palette command **Build a mod with an agent** opens the same dialog.
2. Type a **Name**, choose a **Kind**, and write **What should the mod do?**. For the kind `view`, choose a template in **Start from**:
   - **Blank** (the default): the template of **New mod**, a list of the agents.
   - **Agent view**: a card for each agent, with its color, name, kind, project and state, and a badge with the count of its unread conversations. A click or `Enter` on a card opens the chat panel. A right-click or the Menu key opens a menu with **Open chat** and **Terminate agent**. The setting **Group by project** is saved with `toko.store`. It works in mock mode, with a `mock.json`. It asks for `read` and `write`.

   For another kind, Toko uses the blank template.
3. Click **Create**. Toko creates the mod from the template and turns it on. You chose the template in the dialog, so Toko does not show **Turn on <name>?**, also for the `write` permission of **Agent view**. Then it creates a card with the task and opens its board.
4. The send dialog opens for this card, on the default agent. Choose the agent and send.

When the default agent has a conversation of the last 14 days (not archived, on a board), the card is a follow-up of this conversation: Toko puts it on the board of the conversation, right of its newest card, with a `follow-up` arrow. Else the card goes in the Inbox. If you choose another agent in the send dialog, the arrow stays.

If no agent is available, Toko shows `No agent available. The card is in the Inbox.` The card stays in the Inbox: send it later. If Toko cannot create the mod, the dialog stays open and shows the error.

The agent edits the mod folder. Toko reloads the mod at each save, so you see the mod grow.

The card text is:

```
Build a Toko mod.

Folder: <mods folder>/<mod id>
Kind: <kind>
Goal: <your text>

Read AGENTS.md in this folder first. Edit only the files of this folder. Toko reloads the mod each time you save a file. Use only the actions and events of AGENTS.md. Put each library you need as a file in the folder (no build step).
```

With **Agent view**, the last paragraph has one more sentence after `Read AGENTS.md in this folder first.`: `Start from the Agent view template: it already lists the agents and opens the chat.`

To change a mod, click **Ask an agent** on its row. The dialog **Ask an agent to change <name>** has the field **What should change?**. **Continue** creates the card, opens its board and opens the send dialog, as above (a follow-up of the conversation of the default agent, else in the Inbox). The card starts with `Change this Toko mod.` and has `Change: <your text>` in place of the `Goal` line.

## Publish a mod in the catalog

The online catalog is built from the folder `mods/examples` of the Toko repository.

1. Copy the folder of the mod into `mods/examples/` of the Toko repository. The folder name is the mod id.
2. Increase `version` in `mod.json`. The apps show **Update to** only for a newer version.
3. If possible, add `preview.png` (1200 x 750) to the folder. The website gallery shows it.
4. Push to `main`.

The Pages workflow packs the mods again with `scripts/pack-mods.mjs` and publishes `mods/catalog.json`. The next time a user opens **Settings > Mods**, Toko offers **Install** or **Update to**.

## Send a mod to another computer

1. Click **Send to host** on the row of the mod. The dialog **Send <name> to another computer** opens.
2. Click an SSH host of **Settings > Herdr**. Without an SSH host, the dialog shows `Add an SSH host in Settings > Herdr.`
3. Toko packs the files of the mod (without `node_modules`, `.git` and symbolic links, at most 20 MB) and writes them on the host. It shows `Mod <name> sent to <host>`.

The Toko of the host checks for new mods with the cards that it receives. It adds the mod to its mods folder, off, and shows `Mod <name> received. Turn it on in Settings > Mods.` If a mod with the same id exists there, the new mod gets the id `<id>-2`, `<id>-3`, and so on. A bad mod gives `Can't receive a mod: <error>`.

## The phone

A `view` mod with `"phone": true` also shows on the phone page (Mobile access). When such a mod is on, the phone shows the **Mods** tab. The phone reads the list of mods when the phone app starts and each time it shows again. The tab opens the mod at once.

On the phone:

- `toko.context.platform` is `"phone"`.
- The mod gets only the events `ready` and `theme`. To follow changes, ask again with an action, for example every 10 seconds.
- The actions and the permissions are the same, except `open`, `thread.read`, `question`, `answer`, `data`, `data.save`, `queue`, `queue.edit`, `queue.now`, `queue.cancel`, `agent.close`, `hosts`, `agent.start`, `agent.rename`, `chat.open` and `chat.close`: they give 404 `Unknown action.` `toko.context.actions` does not list them.
- There is no heartbeat and no **Dev** panel.
- The SDK reads `agents` and `threads` again every 10 seconds for `toko.agents.watch` and `toko.threads.watch`.

## Safety

- Mods are off by default. Turn on only the mods that you trust.
- A mod page runs in a sandbox with an opaque origin. It cannot call Tauri, read the database or the settings, or load a file outside its folder.
- A mod uses only the actions of its permissions. Toko asks you to confirm `write` and `network`. The one exception is **Build a mod with an agent**: Toko turns on the template that you chose (see [Build a mod with an agent](#build-a-mod-with-an-agent)).
- Without `network`, a mod page cannot load or send anything outside Toko.
- A skin is CSS only: it runs no code. It can still hide or change what you see.
- A mod received from another computer is off until you turn it on.
