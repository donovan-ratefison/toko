# Changelog

## Unreleased

## 0.12.4 (2026-12-16)

### Fixed

- Windows: an agent over SSH or on another hc machine opens no console window. Before, a window flashed each time Toko copied the prompt to the host, read the reply or cleaned the cache.

## 0.12.3 (2026-12-15)

### Added

- A click on the empty board background closes the floating editors and the terminal previews, as in toko.el. A toast shows `Closed 1 window` or `Closed N windows`. The text of the editors stays saved. A pan, a selection box or a double-click (a new card) closes nothing. Turn it off in Settings > General > Board.
- One edit gives one revision in the history of a card, as in toko.el. From the open of an editor to its close, all saves update the same revision, also after 5 minutes. The first save of an edit keeps the text from before the edit in the history. Two edits give two revisions. Writes from outside an editor (Threads, mods, robots) keep the 5 minute rule.
- The floating editor shows `Cancel` at the bottom when the card changed since the editor opened. `Undo changes` in the confirmation puts back the title and the text from the open of the editor and closes the editor. `Keep editing` keeps the editor open. Undo on the board gets the changes back.
- Move one end of a link to another card, as in toko.el. Click a link to select it: a dot shows at each end. Drag a dot to another card. The label and the color stay, and Undo puts the end back. A drop outside a card or Escape changes nothing. A loop or two cards that are already linked change nothing too (`These cards are already linked.`).
- Settings > Herdr 2: `Browse` opens the file dialog to choose the hc program. You do not type the path.

### Fixed

- Herdr 2 on Windows. Toko finds `hc.exe` and `herdr-core.exe`, also in `%LOCALAPPDATA%\Programs\herdr-core` when the PATH of Toko does not have it yet (the installer of Herdr 2 puts hc there). Toko accepts a Windows path such as `C:\...\hc.exe`: before, it refused it with `is not the hc program`. `Start Herdr 2` works on Windows, and the hc commands open no console window.

## 0.12.2 (2026-12-09)

### Changed

- A send shows `Sending...` at once. The card shows a `Sending...` row in place of its Send button or its older send, until Toko stores the send (the read of the screen and the copy of the files to Herdr take some seconds). The same goes for the follow-up button of the floating editor, the command field of the output window, the chat of a mod and the start guide.

### Fixed

- The `Send to <agent>` button of a follow-up card stays in the card: a long agent name is cut with `...`. Before, the button went past the edge of a narrow card.

## 0.12.1 (2026-12-06)

### Added

- Two new example mods come with Toko: Office 0.7.1 (an office building: each agent is a person at a desk, each project is a room) and Aquarium 0.2.2 (a click on a fish opens the chat of its agent).
- Mods from the website: Open in Toko (`toko://mod/install?id=<id>`) opens Toko, or brings it to the front, on Settings > Mods with an install dialog of the mod (name, version, kind, description, permissions). Import... in Settings > Mods installs a `.tokomod` file with the same dialog. Nothing is installed before a click on Install or Replace. Replace moves the old files to the folder `.old`, and an active mod that asks for more permissions turns off. The packages declare the `toko` scheme. On Linux and Windows, Toko also registers it at each start.
- Settings > Mods, Get mods: Toko reads the online mod catalog of the website and offers its mods with the examples that come with Toko. Install and Update to download the file of the mod and check its SHA-256 before they write it. A catalog mod shows only when it is new or newer than the example. Offline, the list shows the examples and the line `Can't reach the mod catalog. You see the mods that come with Toko.` The link toko website copies the address of the Mods page. A mod received from another computer or the catalog also gets AGENTS.md and CLAUDE.md.
- Settings > Mods, Examples: an installed example with a newer version in Toko shows Update to and the version. Update asks you to confirm, replaces the files of the mod, and moves the old files to the folder `.old` of the mods folder. An active mod that asks for more permissions (`write`, `network`) turns off until you turn it on again.
- Website: a Mods panel (link Mods in the header, `#mods`) shows the gallery of the example mods. Each card has the preview, the kind, the permissions in plain words, Open in Toko (`toko://mod/install?id=<id>`) and Download. The site build packs `mods/examples` with `scripts/pack-mods.mjs` into `mods/catalog.json` and one `.tokomod` file per mod, with its SHA-256 and size.

### Fixed

- The release builds the arm64 Linux packages again: the AppImage with the `toko` link scheme needs `xdg-mime`, and the release workflow now installs `xdg-utils`.

## 0.12.0 (2026-12-06)

Not published: the arm64 Linux build failed. Its changes are in 0.12.1.

## 0.11.0 (2026-12-05)

### Added

- Release workflow: a version tag builds the packages for Linux x64 and arm64 (`.deb`, `.rpm`, AppImage), macOS universal (`.dmg`) and Windows x64 (`.exe`, `.msi`), adds `SHA256SUMS.txt`, and publishes the release with the notes of its CHANGELOG section. Windows arm64 is not built: the HTTPS server of mobile access uses ring 0.16, which has no build for this target.
- Website on GitHub Pages (https://donovan-ratefison.github.io/toko/): one page for Toko and toko.el with a switch, the feature videos, a download panel from the latest release, the install commands of toko.el and a theme button.
- Showcase videos in the README: `make showcase` records 4 short videos with mock data (send to an agent, Threads, board, search) and converts them to MP4 and GIF in `docs/showcase`. The fake direct agent of the browser build takes a scripted reply (`setReply`: text, model and tool uses).
- Start guide: on a new install, a dialog of 3 steps adds a direct agent (claude or pi), offers Herdr 2, and sends a first card on the board Start here. The palette command Open start guide opens it again.
- One reply contract with toko.el: each send (reply file, or direct claude and pi) asks the agent for a reply that starts with a front matter (`title`, `status`, `choices`). Toko also reads a JSON reply with the same keys and `body`, and the older format (`# TITLE` line, `toko-choices` block). The reply card shows the title and the body, never the raw front matter.
- Reply status: `needs-input` shows Needs input in amber and `failed` shows Failed (agent) in red, on the send strip, in the agent history, in the Threads list and on the arrow to the reply card. The notification says "AGENT needs your answer" or "AGENT could not do the task", and a failed reply uses the failure kind of the notifications.
- Reply choices: they end the reply card body (`**Choose:**` and one line per choice) and show as buttons on the reply card and under the last answer in Threads, while the thread has no later send. A click sends the choice to the same agent as the next message of the thread.
- Direct agents, Open in terminal (reply card menu, send strip, Threads): a system terminal resumes the conversation of the reply in the interactive mode of claude or pi (Settings > Direct agents > Terminal). The agent is busy until the terminal ends, then each new exchange comes back to the thread as a prompt card (tags `reply` and `terminal`) and a reply card.
- Send dialog: a group Recent first with the last 3 Herdr 2 terminals of a send, the ready agents (idle, done) first in each group, and Add a machine... next to Agent.
- Direct agents, live answer: claude runs in stream-json mode. While a run works, the Threads view and Show output show the answer as it comes, with one dim line for each tool use, and the send strip shows Running 0:42.
- Direct agents, statistics: the reply card footer and the answer in Threads show the model, the run time, the tokens and the cost of the run (`opus · 38 s · 12k tokens · $0.04`).
- Direct agents, send options: Model, the presets of the kind (claude Permissions and High effort, pi Read-only tools, Trust project files, No context files) and Extra arguments in the send dialog. The send keeps them for Run again, the queue and Send later (migration 0047), the agent remembers them, and Skip all asks at each send.
- Reply in a file: when claude or pi on this computer stays idle for 2 minutes without reply.md, Toko takes the last answer of its session file. A toast says "No reply file: used the session text."

### Changed

- README: a shorter tagline ("Capture ideas on a board. Send them to your coding agents."), and a link to toko.el, the Emacs port of Toko.
- The inbox board is named Default (it was TokoTany). Migration 0048 renames it, and a user board already named Default gets the suffix 2.
- README: shorter, with What Toko is first. Toko is a capture board that hands notes to any CLI coding agent. The full feature list, the data and the privacy details moved to `docs/features.md`, the tech stack and the project layout to `CONTRIBUTING.md`.

### Fixed

- Reply in a file: Toko takes reply.md only when two reads 1 s apart give the same text, also when the agent is idle or done, after a late turn and with Use reply.md. A file that the agent still writes is read again at the next check.
- A reply title longer than 60 characters stays whole at the top of the reply card body (it lost its end).
- The reply of a direct pi run is the answer of the whole run: when the last message has only a front matter or choices, the text of the messages before it comes back.

## 0.10.1 (2026-11-29)

### Changed

- Memory: the desktop process keeps at most 2 malloc arenas (after 20 board changes about 85 MB in place of 151 MB, same speed). The card editors no longer add Markdown tokenizers at each start, so the Markdown parse stays fast in a long session (it went from 1.3 ms to 86 ms after 200 opened cards). In dev, the page loads about 500 modules in place of 2300 (the lucide icons), and the canvas shows in about 2 s in place of 4 s.

### Fixed

- The send dialog warning of a working agent says that the card waits in the queue when Clear context first is checked.
- The Threads list shows the Draft line as soon as the draft card is saved, and removes it when the card goes.
- Send later: a scheduled send keeps the Context choice of the send dialog, and the launch puts the live conversation before the live card text. A scheduled send with the templates None keeps None at launch, and no longer takes the remembered templates of the agent. A scheduled follow-up of a failed or stopped send keeps the rebound note ("The previous send failed: ...") before the card text.

### Tests

- The e2e specs follow the reply stacks (a reply card folds its chain, which hides the send strip), Clear context first on by default, the instant send of the Threads view and the integration switches: 212 of 214 pass, the 2 others pass alone.

## 0.10.0 (2026-11-29)

### Added

- Settings > AI integration: the desktop app stores the OpenRouter key in the system keyring (Secret Service on Linux, Credential Manager on Windows), no longer in plain text in `toko.db`. At the start, a key in the database moves to the keyring; the database row goes only after the keyring gives back the same key. With no keyring, the key stays in the database and the tab says so.
- Daily backup of `toko.db` (desktop): at the start when today has no copy, then a check each hour. The copy (`VACUUM INTO`, the WAL included) goes to `backups/toko-YYYY-MM-DD.db` next to `toko.db`, and Toko keeps the 7 most recent copies. Settings > Data, Backups: the date of the last copy, the folder, Back up now, and the error of a failed copy.
- Direct agents: send a card to claude or pi with no Herdr. The Agents tab shows This computer (direct) first, also when Herdr is not found. New agent saves the agent (kind, folder, name, arguments); each send runs the program once in its folder with the card text on its standard input, and the result text is the reply card. The next send resumes the conversation, Clear context first starts a new one, and the session stays after a restart. Interrupt and Stop waiting end the run. Show output shows the output of the last run. Rename and Remove change the saved agent.
- Settings > Direct agents: the programs that Toko found (claude, pi) and the saved agents with Remove.

- Settings > Features: one switch each for Robots, Planner, Mods, Widget, Day and Stats. A new install starts with all six off; an existing install keeps them on. A feature that is off has no button, shortcut or palette command, its page shows the board, and its data stays. The Planner is now in English.
- Mobile access: Tunnel mode. Toko listens on 127.0.0.1 only, behind a tunnel with a public HTTPS address (Tailscale Funnel, a Cloudflare tunnel, a reverse proxy). The phone then needs no VPN and no certificate. A Detect Tailscale address button fills the address. The server refuses pairing codes for one minute after 5 wrong ones, and missing or wrong tokens after 20. A phone not seen for 30 days is removed.
- Settings > Herdr 2, Add a machine: a dialog asks for the SSH target and an optional name, and Toko runs `hc machine add` for you; when the machine has no Herdr 2 yet, the dialog asks first, then runs it again with `--install` so hc copies itself there
- Settings > Herdr 2, Install: when hc is not on this computer, a button proposes the official installer of herdr.dev and runs it only after you accept; Detect then finds the new hc
- Settings > Herdr 2, Check for updates: after your confirmation Toko runs `hc update`, which installs a newer release when there is one (your terminals keep running) and tells you the outcome; the tab shows the release of this computer and of each machine, and a machine with an older release gets an Update button that copies this Herdr 2 there after your confirmation

### Changed

- Speed: at idle the page no longer draws at each frame. The working dot of an agent, the timeblock LED and the live dot of a terminal preview are steady, the due ring pulses 3 times then stays, and the other endless animations pause while the window has no focus. Measured in WebKit: the render process goes from about 150 % to 5 % of a core at idle. One poll timer serves all the agent hosts; without focus each host refreshes every 5 s, and at once when the focus comes back; an unreachable host every 15 s. A card click no longer renders the whole app (about 2 times faster), and a card drag no longer renders the canvas controls.
- Settings > General: the send options of the agents (Reply card, Mark card as sent after send, Clear context for a new topic) moved from Settings > Herdr, because they apply to the direct agents, Herdr and Herdr 2. They show while one of them is on.
- Settings > Features has a second group, Integrations, with one switch each for Direct agents, Herdr, Herdr 2 and Mobile access. It is the only place that turns them on or off: the Enabled switches of their tabs are gone. A settings tab shows only when its feature or integration is on (AI integration with Robots). The direct agents no longer need Herdr on.
- Agents tab: when several integrations are on, each one (Direct, Herdr, Herdr 2) is a section with its color, a rail on the left and a header that stays at the top while you scroll, with the number of visible agents and their states when folded. A section with one host uses its header for that host, so "This computer" does not repeat. A section with several hosts folds. An agent row no longer repeats its name when the name is the folder.
- Sidebar: the switch has two tabs, Boards and Agents. The Agents tab shows the hosts of Herdr, then the hosts of Herdr 2, in one list with one filter, under a label for each integration when the two are on. The agent link of a reply card, the notifications and Ctrl+Shift+H open the Agents tab. The settings stay in Settings > Herdr and Settings > Herdr 2.

### Fixed

- The Insert key alone no longer turns on the replace mode in the card editors (WebKitGTK on Linux). Shift+Insert and Ctrl+Insert still paste and copy.
- The phone gets no mod when the Mods feature is off.
- Send later, the queue and the Planner: a scheduled send now keeps the choices of the send dialog when it starts. Attach images off sends no image, Reply in a file adds the reply file, and the chosen templates stay, also when the agent remembers other templates since. The send still takes the card text of the moment it starts.

### Tests

- The unit tests are cut to the essential: about 1470 tests in 181 files (was about 2800 in 258). The suite runs in about 75 s and no longer depends on the date of the day.

## 0.9.0 (2026-11-16)

### Added

- Herdr 2: the + of a machine opens New space, as in Herdr 1; Toko runs `herdr-app do space.new` (name, folder, machine) and says to open the Herdr app when its window is closed; the machine menu has New space and New agent
- Herdr 2: New space works without the Herdr app; when its window is closed or herdr-app is not there, hc runs a shell with the labels of a new space, and the app adopts it when it opens and names it after its folder (no folder gives the home folder)

### Changed

- A move of cards, frames, labels or images reloads only the layout rows, and the minimap hides while a node is dragged: each drop reloaded the whole board
- The inspector loads Similar and Mentions only while their tab is open: each card click loaded and scored 500 cards on the main thread
- A Herdr poll with an unchanged answer keeps the stored host state, so the agent bar does not render again with no change
- `tauri dev` builds the dependencies with opt-level 2 (SQLite, sqlx, serde_json, Tauri); the code of Toko stays a debug build

### Fixed

- A hidden view mod gets the event `visibility { hidden: true }` and `toko.canvas` stops drawing: the aquarium drew 30 frames per second behind the board

## 0.8.0 (2026-11-16)

### Added

- Card stacks: an agent reply card and a follow-up from the Threads view collapse their chain by default (show last), so a long conversation stays one stacked card; Expand still shows all the cards, and an expanded stack stays expanded
- Herdr 2 (`hc`) as a second integration beside Herdr: its own tab in the sidebar switch (Boards / Herdr / Herdr 2) with the same tree, filter, scope, queue, colors and drag of an agent; Herdr 1 does not change, and each integration has its own Enabled switch; Toko reads the state of Herdr 2 every second, and Herdr 2 has no robots and no layout actions (Rename, New workspace, New tab, Split, Show in Herdr)
- Settings > Herdr 2: the Enabled switch, the state of this computer with Start Herdr 2 when hc is not running, the hc program path with Detect, and the hc machines with their state; Toko adds the machines of `hc machine ls`, and Remove shows only for a machine that hc no longer lists
- New agent on a host of Herdr 2: a Space choice (None, only in Toko, or a space of the Herdr app) instead of the place; Toko changes the name into a valid hc name; Duplicate agent keeps the space of the source
- Sends, queue, Send later, Shift, reply cards, notifications, widget and phone work with the agents of Herdr 2; the lists that mix the two show "(Herdr 2)" after the host
- Threads view (Ctrl+T, the Threads button of the sidebar or Open threads in the palette): the agent conversations of the last 14 days as a chat, like on the phone; a list by board with a filter, the messages with their Markdown, Show on board and Open on each message, and a reply box (Enter sends, Shift+Enter adds a line) that creates a follow-up card; the view updates when a send or an agent state changes
- Threads view: full-width chat, foldable board groups with Collapse all / Expand all, a Show archived threads toggle, unread threads (dot, bold title, New line) with a right-click menu (Mark as read or unread, Show on board, Archive or Restore thread) and Mark all as read, the agent controls in the header (Show output, Queue, Show in Herdr, Agent actions), the agent avatar on its messages, images in a reply (paste or Add image) and in the messages, and Reply side by side with the rich editor (Ctrl+Enter sends)
- Threads view: a click on a message image opens it full screen, and Copy under a message copies its Markdown text
- Threads view: Toko saves the reply as a card while you type (Draft: in the thread list, a Not sent chip on the board card, the card goes away when you remove all the text and the images); Send opens the send dialog of the board (agent, templates, Context, Send later)
- Threads view: Fork on a message starts a new thread with a new card below it, joined by a red thread and starting with a quote of the message; the + button of a board group starts a new thread on this board with an agent picker
- Threads view: Export as Markdown or Org (More actions in the header or the right-click menu of a thread), with the images in a `<name>_images` folder next to the file; under a message, a chip for each linked card that is not in the conversation, a click shows it on its board
- The phone hides the archived threads
- Quick note (Ctrl+Shift+N or the note button right of the search field of the top bar): an empty card in the Inbox, open in a floating editor on any page; Toko deletes a quick note that is still empty when you close its editor
- Start conversation in the card menu of the board: the Threads view opens on the thread of the card, or on a new thread form with the text and the images of the card; Send sends this card, and Add image adds the image to it
- Reply in a file: while the agent still works (for example a sub-agent that never ends), Toko reads reply.md every 15 s (30 s over SSH or on a remote hc machine) and ends the send when two reads in a row get the same text; Use reply.md on the send strip, in the running tasks list and on the status line of the Threads view uses the file at once
- Threads view: a click on a send in the running tasks list, on an agent notification of the bell or on the finish toast opens its thread in the view (when the list has it) instead of the board; the conversation scrolls to the card and shows it with a ring for 2 s
- Threads view: a prompt navigator at the left edge of the conversation, one dash per prompt; the pointed dash and its neighbors stretch, and the preview shows at once; point to a dash to see the start of the prompt and of the agent reply, click it to go to the prompt
- Mods: a folder in the mods folder with a `mod.json` and web files, in five kinds: `view` (a page in place of the board, with Dev, Reload and Exit in its bar), `overlay` (a transparent page over the board page, under the dialogs and the toasts), `skin` (a CSS file for the Toko window), `window` (a small transparent window on top of the other apps, with a drag bar and a Close button that turns the mod off) and `card` (a page in place of the text of each collapsed card with the tag of its `cardTag`, at most 12 per board, with clicks when the card is selected); one view and one overlay at a time, any number of the others; Ctrl+Shift+M or Show or hide mods in the palette hides or shows all the mods except the windows for the session; Toko reloads a mod of any kind when one of its files changes, and stops a mod that does not answer for 5 s
- The Toko SDK for mods (`<script src="/_sdk/toko.js">`): `toko.ready`, `toko.query`, `toko.do`, `toko.on`, `toko.log`, `toko.uuid` and the theme colors as CSS variables; the actions of the phone page plus `card`, with the `read`, `write` and `network` permissions (a confirm dialog for write and network); live events `agents`, `agent.state`, `agent.done`, `card.created`, `card.updated`, `card.deleted`, `board.opened`, `theme`, and palette commands from the `commands` of the manifest; Ctrl+Z deletes the cards of a capture from a mod
- Dev panel of a view mod: the log of the requests, events, errors and `toko.log` lines, Clear, and Send test event
- Settings > Mods: Your mods (kind, description, permissions, switch, Ask an agent, Send to host), Examples with Install (Hello, Keep the fire on, Aquarium, Confetti, Neon, Radar, Chart), New mod from the template, and Build a mod with an agent (Name, Kind, What should the mod do?): Toko creates the mod, turns it on, puts a card with the task in the Inbox, opens the Inbox board and the send dialog of the card; Ask an agent does the same to change a mod; each mod gets the guide `docs/mods.md` as `AGENTS.md`
- Send to host sends a mod to the Toko of an SSH host, which adds it off and shows a toast; a view mod with `"phone": true` also shows in a Mods tab of the phone page
- Mods: the `open` action (read permission, desktop only) opens the Threads view on the thread of a card, for example the reply card of an agent
- A view mod keeps its page and its state when you open another page: the page stays hidden and still gets the events, and shows again as it was on the board
- Mods can show their page in full screen (Fullscreen API) after a click or a key press
- The Threads view opens the last thread of the session again when you come back to it
- Toko reads the question of a blocked Herdr agent from the screen of its pane (the question text, the numbered options with their descriptions, the tabs of a question in several parts) and answers it with an option key or a text, so you do not go to the terminal
- Answer a blocked agent inside Toko: a question panel above the reply box of the Threads view, and an Answer button on a blocked agent in the Herdr sidebar. Click an option, press its digit, or type a custom answer
- Mods: the `question` (read) and `answer` (write) actions, desktop only, read the question of a blocked agent and answer it
- Mods: the `data` and `data.save` actions (no permission, desktop only) keep data of the mod across restarts, at most 64 KB per mod
- Mods: the `queue` (read), `queue.edit`, `queue.now` and `queue.cancel` (write) actions, desktop only, read and change the queue of an agent: Clear context first, When idle or At a time, Send now and Cancel
- Mods: the `agent.close` action (write, desktop only) closes the pane of an agent, as Close in the Herdr sidebar
- Mods and phone: `reply` and `capture` (with a target) accept `clearFirst` and `at` (an ISO date for At a time)
- Build a mod with an agent and Ask an agent: when the default agent has a conversation, the card is a follow-up of it on its board, with a follow-up arrow; else the card goes in the Inbox
- Mods and phone: the `message` action (write) writes to an agent: a follow-up of its newest conversation, else a new card in the Inbox queued on the agent
- Mods: `ready` gives `actions` (the actions that the mod can run on this platform) and `version` (the Toko version)
- Mods and phone: `agents` gives `colorHex` (the agent color as hex, or a stable color from the name) and `project` (the last folder of the working folder)
- Mods: the `threads` event (read) sends the conversations with `unread` after `agents`, then when a conversation is read, a send starts or an agent replies, at most once a second
- Mods: the `chat.open` and `chat.close` actions (read, desktop only) open and close the chat panel of Toko on an agent for the mod, with the events `chat.opened`, `chat.resized`, `chat.closed` and `chat.sent`
- Build a mod with an agent: Start from (for a view) chooses the Blank template or the Agent view template: a card for each agent with its color, kind, project, state and unread conversations, the chat panel at a click or Enter, a right-click or Menu key menu (Open chat, Terminate agent), a Group by project setting saved with `toko.store`, and a `mock.json`; the card tells the agent to start from it
- Mods guide: a Recipes section (talk to an agent, unread conversations, settings, a drawing loop, a right-click menu, check a mod outside Toko in mock mode), and two rules for AI agents: use the SDK helpers and the chat panel first, and check the mod in mock mode when you cannot see Toko
- Mod examples: Keep the fire on, Aquarium, Confetti and Radar use `toko.canvas`; Aquarium and Radar use `toko.agents.watch`, and Aquarium uses `colorHex` for the fish colors and opens the chat panel of the agent at a click on a fish; the New mod template uses `toko.agents.watch`
- Send cards to another computer: Send to computer in the card menu sends the card to the Toko of an SSH host; the other Toko puts it on its Inbox board with a bell notification; an unreachable host keeps the card in an outbox and Toko tries again every 60 s; Export cards writes cards to a file
- Edit a queued send from the agent queue in the send dialog fields: Clear context first, the moment, forced start, and on the phone
- Threads view: Enter and Send send at once with the defaults of the send dialog; Send with options opens the dialog
- Threads view without its header bar: Refresh is in the bar of the list, and Back in the title bar goes back to the board
- Ctrl+M and a Board / mod switch in the top bar show the board or the view mod; the page of the mod stays alive and hidden
- Immersive view mod: `"immersive": true` in `mod.json` puts the window in full screen without the Toko bars while the mod shows; the bar of the mod with the Board / mod switch shows at the top edge, and Ctrl+M goes back to the board
- Mods: the `hosts` action lists the hosts of New agent, `agent.start` starts an agent without a card (next to a near agent) and `agent.rename` renames an agent; the mock SDK answers them

### Fixed

- A card queued When idle (phone, widget fire, Threads reply) sends its images to the agent
- A reply from the phone or a mod no longer clears the context of the agent: a follow-up keeps Clear context first off, as in the send dialog
- Threads view: Ctrl+V of a copied image (a screenshot, for example) adds the image to the reply, as on the board: in the reply box, in Reply side by side, and anywhere on the page outside a text box; the desktop webview of Linux gives no image (and sometimes no paste event), so Toko reads the clipboard image; a tile with a spinner shows in the images of the reply while Toko reads it
- Threads view: a pasted or added image shows at once in the reply, with a small spinner until the draft card has it, and a removed image goes away at once; before, both waited 2 to 3 s for the save and the reload of the thread
- Threads view and phone threads load faster: Toko reads the cards of the thread list in one query instead of one query per card (about 1500 for 14 days of sends)
- Threads view: a removed image of the reply no longer comes back after the reload
- Threads view: a pasted or removed image of the reply reloads only the open conversation (the thread list too only when the draft card comes or goes), and updates the image ids of the card in the store without a reload of the board
- A paste of a copied image (board, card editor, Threads view) is faster: Toko makes the PNG in Rust (Windows, macOS and Linux) and no longer sends all the pixels of the image to the page
- Toko shows the Markdown tables of agent replies again, and repairs once the card documents that lost them
- A reused agent shows Working only on the thread of its newest send, not on its older threads
- `toko.canvas` gives a dt of 1 / fps to the first frame, never 0: the Aquarium no longer stops with a black or empty tank at the start of Toko
- The mod action `agent.start` runs the remembered command of the kind with its arguments, as the New agent dialog does

## 0.7.0 (2026-11-02)

### Added

- Shift planner (Ctrl+Shift+S or the Shift button of the sidebar bottom group): a full-screen page like Day or Library, with a back button to the boards; the sidebar top switch is Boards / Herdr again
- Shift lanes: one group per project (the board of the card, its name and stable color, « Sans projet » without board) with sub-rows created as needed, a block takes the first sub-row free on its range and the deposit time is never pushed, or one group per agent kind (« Lignes : Projet / Agent »); two blocks of the same agent that overlap show a double-booking marker and a banner entry
- Shift quick task creation: « Nouvelle tâche » (N) opens a composer (text, agent, optional hour) that creates the card in the default board « Shift » and the planned send, placed at once when an hour is given, without any board selection; the compose plan lives in the sends, so a planned send starts like a send at a time, and a held send never starts
- Shift palette in two zones: the cards of the board and the library, and a pile of prepared chips "card · agent" (the prepare row picks the agent, or plans a new agent for its first send); a chip drops into any project band of the timeline
- Shift placement rules: a block lands at the drop point, snapped to 5 minutes (Alt for a free placement), on the first sub-row of its project free on its range; Renvoyer à la pile unplaces a block without losing the preparation
- Shift blocks read at every zoom: a standard width (two hours at the current scale, clamped to 64–208 px, never over the next block of the sub-row), name alone ≥ 64 px, with hours ≥ 96 px, with duration and agent ≥ 144 px, state glyph only when squeezed
- Shift dependencies: drag the dot of a block onto another for a hard (solid, the downstream waits for the upstream reply) or soft (dashed, an order preference) arrow; a double click toggles the kind, and a conflict draws red rings on both blocks
- Shift hold with cascade: Mettre en attente grays and hatches a block and holds its dependents ("retenu"); Reprendre wakes the chain
- Shift rétrospection Plan / Réel / Les deux: Réel shows every send that went through Toko at its real hours (manual sends included), Les deux overlays the plan ghost under the real block; period, project and agent filters, a project-colored legend that isolates a project with a click, and Générer le rapport de cette période (the night-report robot)
- Shift folds: every project group folds with its chevron, and « Tout replier / Tout déplier » folds them all at once (the fold state lives in the store, the canvas and the header derive from the same visible groups)
- Shift block details: a portal hover card follows the hover (project, agent, state, planned and real hours, « retenu par »), and a click opens a 280 px inspector on the right with the named upstream and downstream (dure/souple) and the Mettre en attente / Reprendre action; the ✕, a click on the lanes or Escape close it
- Shift timeline range: the gantt spans from 30 min before the first block to 2 h after the last end (or now), without snapping to the night; the now line clamps to the edge when out of the range
- Widget mode (W1): Ctrl+Shift+W or the Widget mode button (flame icon) of the top bar turns the window into a small transparent widget that stays on top of the other windows; a click on the fire, Escape or Open Toko in its context menu opens Toko again; it opens at the bottom left of the screen and keeps its place after a drag; a right-click opens a native menu: Open Toko, the item of the badge, Feed from clipboard, Quiet fire, Move to bottom left, Quit Toko
- Widget fire and badge (W2, W3): the fire of the Toko stones burns while Herdr agents work (one to three flames by the number of working agents), dies for 3 min after the last stops, then shows an ember; a badge on the front stone shows a failed send (X), a blocked agent (!) or a ready reply (check), and a click opens the item
- Widget woodpile and feeding (W4, W5): one log for each queued send (up to 5, then +n) at the left of the fire, and the top log rolls into the fire when a queued send starts; drop text, a link or files on the fire, or use Feed from clipboard in its context menu, to create a card in the Inbox and queue it When idle on the default agent; the fire flares on a drop and throws sparks when a reply is ready
- Widget fuel, fire time and Quiet fire (W6 to W8): the tooltip shows the counts, About n min of fuel and Fire time today; the last log pulses softly under 10 min of fuel; Quiet fire in the context menu stops the flares, pulses, sparks and rolling logs; reduced motion is respected
- Mobile access (M1): Settings > Mobile access turns on an HTTPS server for the phone, off by default, on an address that you set (the WireGuard address or the network address; Detect fills the default one) and a port (default 8765); the status line shows the address or a readable error, and the server starts with Toko when it is on
- Phone pairing (M2, M3): Pair a phone shows a QR code with a one-time code (2 minutes), the address, a countdown and the setup steps (install the CA of Toko from /ca.crt once); each paired phone gets its own token; the paired phones show their name, paired date and last seen time, and Revoke (with a confirmation) stops a phone at once
- Phone capture and send (M4, M5): cards written on the phone, also offline, go to the Inbox with their phone id and date (a second push creates nothing); a card sent to an agent from the phone is queued When idle with the remembered templates and the reply footer, as a drop on the widget fire
- Phone conversations (M6): the phone lists the conversations of the sends of the last 14 days (at most 50) in sections by board, and shows each one up to its newest card; a row and an open conversation show when the agent works ("Working") or needs you; a reply from the phone is a follow-up card with its arrow, queued When idle on the agent of the conversation
- Phone boards (M7): a Boards tab lists the boards in the order of the sidebar with their card count; a search field searches all the cards (the library search), a board shows its cards with a search, and Add card puts a card on that board (the Inbox when the board is gone or archived), queued on an agent when you pick one

### Changed

- Shift planner : le label projet s'aligne en haut de son groupe ; l'axe gagne les graduations minutes (10 min dès ~204 px/h, 5 min à 320 px/h, labels « hh:mm » discrets) ; les groupes repliés montrent des losanges d'occupation colorés par « Colorier par » (title = noms des tâches) ; les filtres projets/agents deviennent des multi-selects avec recherche (chips dans le trigger, vide = tous) ; un bouton « Recentrer sur maintenant » ré-arme l'auto-centrage ; le trait maintenant passe au rouge (aiguille de la Day view) et la colonne du jour courant est teintée ; les cartes de réponses d'agents (agent-reply) rejoignent la palette (même hors board courant) avec pastille projet et tooltip de contenu au survol des lignes et des chips
- Shift planner : l'alerte « occupent le même agent en même temps » quitte le bandeau (les marqueurs ambre sur les blocs restent) ; le sélecteur Plan/Réel/Les deux devient une case « Exécutions passées » (décochée par défaut) ; les blocs portent la couleur projet en teinte lisible (fond teinté, liseré 1,5 px, strip solide) ; la palette gagne les puces-filtres « Envoyées / Archivées » ; Ctrl+molette zoome le timeline en continu (10–320 px/h) ancré sous le curseur, les boutons Heures/Jour/Semaine devenant des préréglages ; la hover card affiche les titres longs sans les couper
- Linux: Toko runs on X11 (XWayland) unless GDK_BACKEND is set, because Wayland ignores the always-on-top and the position of the widget window
- Herdr reply cards no longer get a place tag: the provenance (agent, place, host, send time, reply time, templates) is an Agent comment; a one-time pass changes the old place tags into comments
- The Include previous exchange checkbox of the send dialog is now the Context choice
- The Herdr alert and finish notification settings move to Settings > Notifications; your values are kept

- Boards sidebar: the New card button is now New, a menu with Card (N) and Board
- Herdr sidebar: the filter is at the top, under Agents / Terminals / All, as in the Boards sidebar; it no longer shows the Ctrl Shift H hint (this shortcut opens the Herdr mode, it does not search)

- Reply in a file starts checked at each send, for every agent (also a claude without the skip-permissions argument), and a direct send has the footer too; Toko no longer keeps the last choice

- Day: each agent send at a time has a pin on the axis in the agent color and shows its time; near midnight the capsule stays in the day, its right edge at the send time

- Herdr: an ended send no longer keeps the pane text read before the send (about 40 KB for each send, used only to read the reply); migration 0039 trims the older sends

- Board: the board reads the images of a card only when the card is shown (before, each board load read every image of every card, about 25 MB for 150 images)

- Editor: the bubble menu shows only in an editor without the fixed toolbar (the floating editor); before, it covered the fixed toolbar on a selection at the top of the card
- Editor: the fixed toolbar has a Link button; on a link it becomes Remove link, and the Link button of the bubble menu does the same

### Added

- Herdr: Duplicate agent (H57) in the menu of an agent pane (sidebar and terminal preview): the New agent dialog opens with the kind, the command line with its arguments, the folder and a free name (-2, -3...), and the place preset to a split of the same tab
- Herdr: the phone push of each send (H58): a Phone choice (Default, Always, Mute) in the Send to agent dialog, a bell on each running send in the tasks indicator and each queued send; a muted send that fails still pushes; migration 0043
- Settings > Notifications: a Push template for the finish push, with {{agent}} {{status}} {{card}} {{duration}} {{error}} and {{reply}} (the first words of the reply)

- Herdr: a failed or stopped send offers its next step in the card strip and the finish toast: Reply (the agent got the text; the new card starts with the reason), Retry, or Send when idle (the agent is busy); More actions has the two others; migration 0042

- Board: the menu of the empty canvas has Go to last selected: it selects the last selected card again and centers it (or its collapsed stack)
- Inspector: the More menu has Center on board: the board centers the open card (or its collapsed stack)

- Card stacks: Collapse chain groups the cards linked by arrows into one stacked card that shows its last card (default), its first card or none; the list of the stack opens any card without expanding; Archive all; a new reply to the shown card joins the stack; migration 0041
- Send to agent: a Context choice (None, Last exchange, Whole conversation) for every card with an incoming arrow, with the card count and a token estimate; Hand off conversation... from the menu of a stack

- Settings > Notifications: the channels (In app, Desktop, Phone) of each event: reminder due, agent finished, agent failed, agent needs you, agent done; card reminders can now show on the desktop
- Phone notifications with ntfy: ntfy.sh or a self-hosted server, a random topic, an optional access token, the card title only on demand, Send test
- Card time: writing sessions recorded automatically, a manual timer in the inspector with a chip in the top bar, Adjust to add or remove minutes, the agent time of the card, and a Time panel in Stats; migration 0040
- Hand off: pass a reply card to another agent from the reply row or the card menu; the send dialog opens on another agent with Include previous exchange checked

- Task list in the editor: a Task list button in the toolbar, a Task list entry in the `/` menu and the `[ ] ` shortcut at the start of a line; a click on the checkbox checks the item, stored as `- [x]` in Markdown

- Clear context first (H49) in the Send to agent dialog: Toko sends `/clear` (claude) or `/new` (pi, codex) before the prompt; the preview shows the command, a queued send shows a Clear badge, and a Now send to a busy agent waits in the queue; migration 0038
- Settings > Herdr: Clear context for a new topic (on by default) checks Clear context first, except for a follow-up to the same agent
- Agent group (H50) in the agent menu of the Herdr sidebar and behind the "..." button of the terminal preview: Clear context, Compact, Model and Interrupt (Esc); a toast after each send
- Model (H51): the recent models and the default names of the kind, and Custom... opens the Switch model dialog; Toko answers the claude "Switch model?" question
- command field (H52) under the live output of the terminal preview: Enter sends the text to the agent as it is (as keys and Enter for a blocked agent), or runs it as a command in a plain terminal; Arrow Up recalls the last text

### Fixed

- Shift planner: an empty agent, planned time or real time shows Aucun, Non prévu or Pas encore instead of a dash

- Card stacks: Open from a notification, from the agent history or from a new agent reply now goes to the card where the board draws it: the shown card at the right of its stack, or the stack face for a hidden card (before, the view went to the stored place of the card, an empty part of the canvas)

- Editor: text no longer becomes a link by itself, typed or pasted; `src/app.ts` was sent to the agent as `[src/app.ts](http://app.ts)`. The links already in the cards stay: Remove link takes them off

- Day: the timeline shows no horizontal scrollbar at the smallest zoom; a marker past 24:00 no longer widens it

## 0.6.0 (2026-10-21)

### Changed

- Reply in a file (H44): when the agent ends its turn without `reply.md` (for example its background agents still run), the send keeps waiting and the strip shows "Waiting for reply.md"; Toko reads the file after each next turn of the agent, and the agent queue waits too; after a restart, such a send waits for the file again
- the Reply in a file footer also asks the agent to write `reply.md` only after its background agents or tasks end
- reply cards (H46): the title is the `# ` title line of `reply.md`, else the first line of the reply (60 characters at most), and a Reply icon shows before it on the canvas and in the floating editor; the Reply in a file footer asks the agent for a short title line
- Settings > Tags: a wider tag list (a tooltip gives the full name of a truncated tag), a sort control that shows its full label, and no line of text under the title
- finish toasts (H48): a finish while a finish toast is on screen updates it ("2 agents finished", "3 agents finished, 1 failed") with the list of the agents and their cards, and Open shows the notifications; the bell keeps one line per send

### Added

- Use screen reply on the send strip of a send that waits for `reply.md`: after a short confirmation (the reply can be incomplete, no undo), the send ends at once with the screen text
- late reply (H45): when the agent writes a new `reply.md` after the end of the send, Toko updates the send and its reply card (a second reply card when the user changed or deleted the first one), then notifies
- the running tasks indicator and the Running row of the Queue tab show "waiting for reply.md" for these sends
- Settings > Tags: search the tags by name (Escape clears the search) and sort the list by Manual, Name, Count or Star; the sort changes only the list and Toko keeps the choice; drag to reorder works in Manual order without a search
- Settings > Tags: the tag list and the style editor scroll each on their own, so a scroll in the editor does not move the list
- Settings > Tags: the style editor shows no help text next to the slots and the halo switch; the preview shows the effect
- tag styles: a Robot icon for the marks; the agent-reply and bot-answer tags now show a robot badge by default (a style changed by the user stays)
- the reply row of a reply card shows the time from the send to the reply ("impl-invoice · 4 min 12 s", H47)
- card tags: drag a tag chip in the card editor, or press Alt+Left or Alt+Right on it, to change the order of the tags on the card; the canvas, the library and the previews show the tags in this order (a card on the canvas shows its first 3 tags in this order); migration 0037 keeps the name order for the existing cards, a new tag goes last; undoable
- tag styles: a Question mark icon ("?") for the marks
- the Markdown export of the library writes the tags of a card in the card order

### Fixed

- the running tasks indicator of the top bar is a progress ring: an amber quarter turns while tasks run, a green arc fills with the finished results, and a full green ring (red after a failure) counts the results to open, instead of a loader with "0"
- a long toast title or description shows 2 lines at most, so two toasts no longer fill the height of the screen
- a send scheduled before an update of the Reply in a file footer still gets its reply file

## 0.5.0 (2026-10-20)

### Added

- agent queue: the Send later sends of an agent go in one queue, in a fixed order; Toko sends the first item when the agent is idle or done
- Queue tab in the terminal preview of an agent: the running task first, then the queued sends with their time or "When idle" and "Waits for"; a drag or Alt+Up / Alt+Down changes the order; Open, Send now and Cancel on each row
- Forced start, on by default for a send later: when the agent is gone at send time (pane closed, agent closed, Herdr restarted), Toko starts it again with the same kind, name, arguments and folder, then sends
- Day view: the sends at a time show as capsules in the agent color under the axis; a drag changes the time, a click opens the agent queue
- reply cards start with the status Ready and get the tags `agent-reply` and `<workspace>/<tab>/<agent kind>` (the host first for an SSH host)
- the agent name on the reply row of a reply card opens the agent in the Herdr sidebar; a gone agent shows a toast
- Herdr sidebar: a Terminals scope next to Agents and All, a count on each scope, and a queue badge on each agent with queued sends (a click opens its Queue tab)
- template cards (tags prompt-header and prompt-footer) show a striped band: "Header template" at the top, "Footer template" at the bottom
- the floating editor shows the card images as thumbnails at the bottom (3 at most, then +N); a click opens a larger view with the arrows, Copy image and Escape
- finish notification of an agent send (H37): a toast "<agent> finished: <card title>" or "<agent> failed: <card title>" with the error, and the button Open reply card or Open card; an unread agent line in the bell and on the notifications page, which opens the result; a desktop notification when Toko is in the background
- Settings > Herdr: Notify when an agent finishes a card (on by default) and Also notify on the desktop when Toko is in the background (on by default)
- History tab in the terminal preview of an agent (H38): the sends to this agent by day, newest first, with their status, time, duration, templates, reply card and error; a summary, a filter All / Replied / Failed and Load more; Open card, Open reply card, Show reply and Send again on each row
- running tasks indicator of the top bar (H39): it also counts the Herdr sends that wait for their reply, and lists the sends that ended in this session until they are opened (done, or failed in red); Stop waiting asks first
- run a robot with a Herdr agent (H40): "Run with: Model (OpenRouter) | Herdr agent" in the run dialog, with Host, Agent, Command (the skip-permissions arguments of the kind) and Folder (empty: an isolated run folder; a set folder shows a warning); Toko starts a new agent in the workspace "Toko robots", closes its tab at the end, keeps it open after a failure (toast with Close agent), and the run has no token cost
- answer in a file for an agent run (H41): the task goes to `task.md`, the agent writes `result.md` (text robot) or `result.json` (plan robot, one repair prompt when the JSON is missing or not valid); a plan from an agent always opens the plan preview, also with auto apply
- Reply in a file in the send dialog (H42, on at first, last value kept): Toko asks the agent to write its answer to `reply.md` and reads it before the screen; the reply card gets it as Markdown; without the file, Toko reads the screen as before
- cleaning of the Herdr cache (H43): at the first live snapshot of each host in a session, Toko removes the folders of `~/.cache/toko/herdr/` older than 7 days (images, tasks, replies)
- tag styles (O10): a tag changes the look of its cards on the canvas in five slots: silhouette, outline (with a halo), mark (with an icon), surface and presence; the tag color colors the slots that the tag fills
- 10 style presets: note, reply, mail, todo, ref, done, blocked, waiting, urgent and idea; a preset sets the style, never the color
- order rule: when two tags of a card fill the same slot, the tag higher in the Settings > Tags list wins; a faded card has no halo
- tag styles at far zoom: silhouette, outline, halo and mark stay, the mark gets bigger (a stamp becomes a round seal), textures and watermark go away; a stamp falls on the card when its tag comes to the card (no motion with reduced motion)
- Settings > Tags: the tags in order (drag, or Alt+Up / Alt+Down), the active card count, a favorite star and a mini preview; the editor of the selected tag has a near and far preview, the name, Reset style, the color, Start from a preset and the five slots
- favorite tags (O11): a star in the Settings > Tags list, Add to favorites in the sidebar tag menu, and a star on each tag picker row; the tag picker shows the favorites first, under Favorites, then All tags
- board legend: a small panel at the bottom left of the board lists the styled tags of its cards with the card count; hover or focus on a row shows the cards of this tag and dims the others; the collapsed state is kept
- the tags `agent-reply` and `bot-answer` get the bubble on the left by default (migration 0035 adds the style, favorite and position of each tag)

### Changed

- card menu, Move or copy: one list of destinations (New frame, then frames and boards, with a search); a click opens the Move or copy? dialog (Cancel, Copy, Move)
- card menu: the submenus with a list that can grow (Tags, Move or copy, Run in terminal, Feed to bot, Highlight) have a search and a limited height; the create items come first (Create tag..., New frame, New agent from card..., Morph into bot)
- card menu: a row of icons (Edit, Focus, Duplicate, Copy), Status with its value, Tags with their count, Remind me, Highlight, Move or copy (frames and boards in sections), Send to agent..., Herdr and Robots groups, Archive and Delete side by side; items that do not apply are hidden, and no menu goes deeper than two levels
- Send to agent... in the card menu is one item: it opens the send dialog at once, on the last agent of the card, else the last agent used, else the first agent; it is disabled when no agent is available
- one compact send dialog: a rich agent select on two lines (state, kind, name, queue size; then host, workspace / tab and folder) with a search, Header and Footer side by side, the text folded to 3 lines, one Now / At a time / When idle choice, Reply card as a checkbox
- the At a time choices (In 5 min, In 1 h, Tomorrow 9:00) are in the popover of the date and time picker
- a send at a time also waits for the agent to be idle, so it holds the sends after it in the queue
- the Herdr sidebar filter is at the bottom of the sidebar, with a placeholder for each scope
- a rename of a workspace, a tab or an agent loses no send; the strip shows the current place of a live agent; after a Herdr restart a scheduled send follows its agent session to the new pane

### Fixed

- a highlight from the card menu (or any other place) no longer empties the screen (the highlight object changed at each render and the canvas updated without end)

## 0.4.0 (2026-10-19)

### Added

- Herdr mode in the left sidebar (Boards / Herdr switch, Ctrl+Shift+H): the agents and terminals of each Herdr host by workspace and tab, with their live state, a filter, Show output and Show in Herdr
- send a card to a Herdr agent from the card menu (Send to agent) or by a drag of an agent onto the card; a working agent asks first, a blocked agent cannot receive a card
- run a card in a plain Herdr terminal (Run in terminal), after a confirmation that shows the exact text
- Toko waits for the reply of the agent and saves it in the source card; the Reply card switch also creates a reply card, linked to the source card, and changes at any time
- send strip on the card: agent, pane and time, Stop waiting, Open reply and Turn into card; a click opens the terminal preview
- floating, read-only terminal preview with Lines (50, 200, 1000), Source (Screen, History), Copy, Show in Herdr and Save as card
- New agent from card: Toko opens a tab, a split or a workspace in Herdr, starts pi or claude in a folder and sends the card
- alerts when an agent is blocked (on by default) or done (off by default), with Show in Herdr
- Herdr host states: Herdr not found with Install guide, Herdr is not running with Start Herdr, unreachable SSH host with Retry
- each Herdr agent has its own color, from the card palette of the color theme: it is the background of the sidebar row, the terminal preview and the linked cards without a color of their own; a right click on the agent row or the color button of the preview changes it, and the color stays until the agent pane closes
- Herdr mode: each host folds like a workspace or a tab, and Collapse all / Expand all folds or opens every group
- the floating editor and the terminal preview resize by their edges and corners, Maximize (or a double click on the header) fills the Toko window and restores it, and Toko keeps the last size of each window type
- send the card images to Herdr agents: Toko copies them to the agent host and adds their paths to the text ("Attach images" in the confirmation)
- prompt templates: cards tagged prompt-header or prompt-footer, Header and Footer pickers in the send confirmation, remembered per agent, 12 default templates on the board "Prompt templates"
- app zoom: Ctrl+=, Ctrl+-, Ctrl+0 and Settings > Appearance > Zoom
- one date and time picker (calendar and editable hour and minute) for reminders, Send later and the Day view
- a drop of an agent on a card asks for a confirmation (card text, Reply card switch); a double click on a Herdr row opens its terminal preview
- Settings Herdr: Mark card as sent after send, on by default
- Send to agent and Run in terminal submenus with search, a scroll list and a Recent group
- New agent from card: every Herdr agent kind, an editable command line with arguments, the last command kept per kind, Browse for the folder on this computer
- a card sent to several agents shows the other agents as chips under its strip
- Send later: at a time or when the agent is idle, with Cancel on the strip and a list of the missed sends at start
- card origin (mine, robot, Herdr) and a Generated filter in the library and the palette
- Reply on a reply card: a follow-up card side by side with the reply, Send to the same agent, or to another agent with the previous exchange
- Herdr management from the sidebar: create, rename and close workspaces, tabs and panes, with a confirmation before a close
- Settings Herdr tab: Enabled switch, this computer and SSH hosts (Add host, Edit, Retry, Remove), the Herdr program, the start value of the Reply card switch and the alerts; Herdr off hides the Herdr interface and keeps the send strips and the replies

### Fixed

- card text was not saved while a list item was empty (Enter then Tab in a list, a deleted list item); body writes run in order, and the desktop window waits for the last saves before it closes
- the window no longer shows scrollbars on small screens: the top bar shrinks, minimum window 800 x 500
- Show in Herdr on a plain terminal no longer fails; the agent drag no longer selects text

## 0.3.0 (2026-10-01)

### Added

- pin a board from its menu to keep it at the top of the sidebar, the pin icon of the row unpins it
- @ mention links a note as board/title, in the card body and in comments; a card link in a comment opens the card in a floating editor
- inspector Mentions tab lists the cards that link to the open card in their body or comments, with a toggle for archived cards
- library rows become Notes-style blocks: bold title with date and rating, two-line excerpt, one quiet meta line, active bar, discreet checkbox; a board or tag click filters the list, a tooltip gives the exact date, reminders show in italics
- in the library, the top search filters the list; the sidebar search is removed
- transparent splash window at start: the logo opens on TOOK, the eyes look at the fire, the wink holds, the letters swap to TOKO, and the settled logo stays 0.8 s
- the Toko logo reacts on hover: an ember between the stones grows into a fire with glow and sparks and dies slowly, the two O blink and look left and right, the K and the last O swap places
- About section in Settings: logo (a click replays the splash), version, the two meanings and the Malagasy pronunciation of toko, a line on cooking prompts, the data location, and the author website (copied on click)
- library robots: a whole-library input with the `{{library}}` placeholder (runs without a selection), a scope in the Bot tab, their own dock zone and four built-in library robots
- library robot answers open expanded with the bot-answer tag, stay out of the library export, show card titles instead of [#id] citations, preview the cited cards on hover and open them in a floating editor on click
- model written card labels in robot answers, clearer weekly review, upgrade of unedited library recipes
- custom robot faces
- per-board cleanup and move rules in a tab of the board settings, applied live, with frames as targets
- share a board as a file, import it as an independent copy
- background images on the board canvas, ratio-locked resize, quarter turns and pin
- ephemeral TokoTany board, daily sweep of the inbox and reserved name
- similar prompts tab in the inspector, scored across the library
- board highlight lenses with saved filters, live dim, fit view and minimap dots
- board labels with text and background colors, live font scaling, pin and search
- search and open reference prompts beside the focus editor
- day timeline view with time blocks, editable block types, a palette and a top bar LED
- card reminders and notifications
- stats view with a dashboard that fits one screen without scrolling
- expanded canvas cards
- open a board centered on the last edited card at 100% zoom
- board groups, tidy options, board delete, star rating, frame to board
- robot dock with a mock AI provider
- bots on OpenRouter, background AI runs, AI merge, bot plans
- revision history compaction
- settings page with tabs and color themes
- links between two cards on a board, with the detective string by default, a label and a color
- confirm before sending linked cards to another board
- the app is renamed Toko, with a brand mark, a wordmark and app icons
- Send to board and Copy to board in the card menu
- images on cards with copy and preview buttons, and an image viewer with zoom, navigation and copy
- tidy up free cards from the canvas menu
- fixed board order with drag and drop
- several floating editors at once, in the color of their card; each one keeps its card while you visit other pages
- show when a note is shared by several boards
- delete asks to remove from this board or delete the card everywhere
- library panel with editor, comments and history; row context menu; back and forward navigation
- undoable tag delete; soft gray focus on inputs

### Fixed

- a card opened from the library is centered in the canvas beside the inspector, not under it
- an editor that follows an outside change no longer writes it back, so deleting a card open in the floating editor shows no error
- Enter works in the slash menu
- the card link preview stays open under the pointer and has an Open button
- library robot fixes: the answer stays in view, typed export, run dialog state, plan bot check, SVG faces
- robot import works on SQLite
- the canvas status dot follows card changes in real time
- the expanded card shows the whole body, wrapped at the card width
- show the plain characters instead of the markdown escapes in copies, search and prompts
- wrap label text in the editor so the full text stays visible
- point the duplication arrow from the source to the copy
- wrap long lines in canvas card code blocks
- keep long card titles inside dialogs such as Merge
- make icon-dev refreshes the KDE icon cache
- tags, images and links stay in view under a long text
- detective string above a selected card, links in the inspector, split history
- grid rows follow the real card heights
- no blur of the cards when the pointer enters a card
- the image viewer shows a sharp zoomed image, with no stripes behind it
- image paste on the desktop, Add image button, copy on each image
- shared badge and comment count at the bottom right of the card
- plain & < > in copies and previews; bring from library adds the card to the empty board

### Other

- one card view from 40 percent zoom up
- finish the rename to Toko and clean up technical debt; remove an unused import in the close card
- README with the horizontal Toko logo at the top
- PRD v0.5 describes the delivered app
- PRD settings page and color themes (C24), known bugs file
- openspec proposal for library robots and custom robot faces
- e2e specs count only their own rows and cards (library, copy-export), and copy-export closes settings with settings-back
- known bugs: remaining stale e2e specs and recipe cards duplicated on import
