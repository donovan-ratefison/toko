# Toko features

The full list of the features of Toko. The [README](../README.md) gives the short version.

## Features

### Turn features on and off

- **Settings > Features** has one switch for each of these features: Robots, Planner, Mods, Widget, Day and Stats. A feature that is off has no button, shortcut or palette command. Its data stays.
- **Settings > Features** also has one switch for each integration: Direct agents, Herdr, Herdr 2 and Mobile access. It is the only place that turns them on or off, except the start guide, which can turn on Direct agents and Herdr 2. An integration that is off has no settings tab, no menu and no command. Its data stays. The AI integration tab shows only when Robots is on.
- A new install starts with these six features off: capture a card, send it to an agent, read the reply and answer in Threads. An install from before this setting keeps all of them on.

### Boards and cards

- Create a card with a double-click. Edit it with a rich text editor (Markdown in and out).
- Quick note (`Ctrl+Shift+N`, or the note button right of the search field of the top bar): Toko adds an empty card to the Inbox and opens it in a floating editor, on the page you are on. When you close the editor of a quick note with no text and no image, Toko deletes the card.
- When the card changed since the floating editor opened, the editor shows **Cancel** at the bottom. After you confirm **Undo changes**, the card gets back its title and text from the open of the editor, and the editor closes. Undo on the board gets the changes back.
- Click the empty board background to close the floating editors and the terminal previews. A double-click there (a new card) keeps them open. A toast tells how many windows closed. The text of the editors stays saved. The inspector, the dialogs and the chat of a mod stay open. Turn it off in **Settings > General > Board**.
- Group cards in frames with an automatic grid. Tidy up the free cards in one click.
- Keep the same note on several boards, send a card to another board, or copy it.
- Zoom out to see only the titles.
- Give a tag a style: the cards with this tag change their look on the canvas (shape, outline, mark, surface, presence). Start from a preset (note, reply, todo, done, urgent and more) in **Settings > Tags**. When two tags set the same part of the look, the tag higher in the list wins.
- The board legend lists the styled tags of the board. Point at a row to see their cards.
- Star your favorite tags. The tag picker shows them first.

### Links and images

- Link two cards with a detective string (red string with pins) or an arrow.
- Give a link a label and a color.
- Click a link to select it: a dot shows at each end. Drag a dot to another card to move this end of the link. The label and the color stay, and an agent thread follows the link. Undo puts the end back.
- Paste an image in a card or on the board. Zoom in on it in the image viewer.

### Library and history

- Find any prompt with full text search (SQLite FTS5), on every board.
- See the revision history of a card as a tree. Compare and restore a revision. One edit gives one revision: from the open of the editor to its close, all saves update the same revision. The first save of an edit also keeps the text from before the edit in the history.
- Undo and redo every change on the board.
- Export all data to a JSON file, and import it again.

### Robots (optional AI)

- A robot is a prompt card with a face, in a dock at the bottom of the board. Drop cards on a robot to run it.
- The run dialog shows the exact prompt, streams the answer and creates a new card linked to its sources.
- Turn any prompt card into a robot. Set its model, its input (selection or whole board) and its group.
- Library robots read the whole library, for example for a weekly review or a free question.
- With Herdr, a robot can run on a coding agent instead of OpenRouter, with no token cost: pick **Run with: Herdr agent** in the run dialog. Toko starts a new agent for the run, without permission checks, in an isolated run folder or in the folder that you set. The agent writes its answer to a file. Toko closes the agent at the end and keeps it open after a failure. A plan robot on an agent always shows the plan preview.

### Start guide

- On a new install, a dialog of 3 steps opens once. Step 1 shows if Toko found claude or pi on this computer and adds a direct agent in the folder that you choose. When no program is found, it gives the install command of each, with Copy and Check again. Step 2 shows Herdr 2, with a switch when hc is installed, else with Install Herdr 2. Step 3 puts a first card on the board **Start here** and sends it to the agent of step 1. The reply comes in a reply card. Close the guide with Esc or **Skip guide**: it does not open again. The palette command **Open start guide** opens it again at step 1.

### Direct agents (no Herdr)

- Send a card to claude or pi with no other tool. In the Agents tab, the direct host comes first (the **Direct** section when another integration is on). Its New agent saves an agent: its kind (the programs that Toko finds on this computer), its folder, its name and its arguments. Each send runs the program once in that folder, in its non-interactive mode (`claude -p --output-format stream-json`, `pi -p --mode json`), with the card text on its standard input. The result text of the run is the reply, and the reply card gets it as Markdown. While the run works, the Threads view and Show output show the answer as it comes, with one dim line for each tool use (`› Read reply.ts`, `› Ran make test`), and the send strip shows the run time (Running 0:42). At the end, the reply card and the answer in Threads show the statistics of the run (`opus · 38 s · 12k tokens · $0.04`). The send dialog has Options for a direct agent: Model (Default, the models of the kind, Custom), the presets of the kind (claude: Permissions Ask, Plan, Accept edits or Skip all, and High effort; pi: Read-only tools, Trust project files, No context files) and Extra arguments. The send keeps its options for Run again, the queue and Send later, and the next send to the agent starts with them. Skip all asks at each send. The next send continues the same conversation (`--resume` for claude, `--session-id` for pi). Clear context first starts a new conversation. The send dialog, the queue, Send later, the reply cards, Threads, the notifications, the widget and the phone work the same. Show output shows the output of the last run. Interrupt (Esc) or Stop waiting ends the run. Rename and Remove change the saved agent. Open in terminal (on the reply card menu, the send strip and the agent messages of Threads) opens a system terminal that resumes the conversation of the reply in the interactive mode of the agent (`claude --resume`, `pi --session-id`). The agent is busy while the terminal is open: a new send waits in its queue. When you close the terminal, each new exchange of the conversation comes back to the thread as a prompt card (tags `reply` and `terminal`) and a reply card. Turn them on or off in **Settings > Features**. They do not need Herdr. **Settings > Direct agents** shows the programs that Toko found, the agents and the Terminal of Open in terminal (Automatic, or ghostty, kitty, alacritty, foot, wezterm, konsole, gnome-terminal, xfce4-terminal, xterm). Limits: no reply file, no robots, no Herdr window, no workspaces, no Model menu (use the Model option of the send dialog), Clear context or Compact actions.

### Herdr (optional)

- Send a card to a coding agent in [Herdr](https://herdr.dev), on this computer or on an SSH host: drag the agent onto the card, or use Send to agent... in the card menu. Start conversation in the card menu opens the card in the Threads view: its thread when the card is in one, else a new thread form with the text and the images of the card. Duplicate agent in the menu of an agent opens the New agent dialog with its command, folder and a free name.
- One send dialog: pick the agent, a header and a footer template, then send now, at a time or when the agent is idle. The Phone choice (Default, Always, Mute) decides whether this send pushes to your phone when it ends; a muted send that fails still pushes.
- Context: for a card at the end of a chain of arrows, send only the card, the last exchange, or the whole conversation, with each card and its author.
- Stacks: collapse a chain of linked cards into one stacked card that shows its last card. New replies join the stack. Archive the whole chain in one step.
- Each agent has a queue. Toko sends the next card when the agent is idle. Reorder the queue in the Queue tab of the terminal preview, or send an item now.
- Forced start: when the agent is gone at send time, Toko starts it again in the same folder, then sends.
- The sends at a time show on the Day view. Drag them to change the time.
- Toko waits for the reply, saves it in the card, and can create a reply card linked to it. A reply card is Ready, has the tag `agent-reply`, and an Agent comment tells which agent replied, where, and how long it took. Hand off passes a reply to another agent, with the previous exchange.
- Reply format: each send asks the agent to start its reply with a front matter, the same as toko.el:

  ```
  ---
  title: Toast fixed, tests green
  status: done
  choices:
    - Push now
    - Add a test first
  ---
  The answer in Markdown...
  ```

  The title (6 words or less) is the title of the reply card. The status `needs-input` (the agent needs an answer) shows Needs input in amber, and `failed` (the agent cannot do the task) shows Failed (agent) in red, on the send strip, in the agent history, in the Threads list and on the arrow to the reply card. The notification then says that the agent needs your answer or could not do the task. The choices (2 to 5, only when you must choose) end the reply card, and show as buttons on the reply card and under the last answer in Threads: a click sends the choice to the same agent. Toko also reads a JSON object with the keys `title`, `status`, `choices` and `body`, and the older format (a first line `# TITLE`, and a `toko-choices` block at the end).
- Reply in a file (on at first): Toko asks the agent to write its answer to a file, and reads that file before the screen. The reply card then gets the Markdown of the agent, without the terminal lines. Some agents keep working after they write the file (for example a sub-agent that never ends). While the agent works, Toko reads the file every 15 seconds (30 seconds over SSH or on a remote machine of Herdr 2). When two reads in a row get the same text, Toko uses it as the reply. The agent goes on in Herdr. Use reply.md (on the send strip of the card, in the running tasks list or in the Threads view) uses the file at once. When claude or pi on this computer stays idle for 2 minutes and writes no file, Toko takes the last answer of its session file, and a toast says so.
- Toko keeps the files of the sends and of the robot runs in `~/.cache/toko/herdr/` on each host, and removes the folders older than 7 days once per session.
- The Agents tab of the sidebar lists the agents and the terminals of each host, with their state and their queue. The agent name on a reply card shows its row.
- When an agent finishes a card or fails, Toko shows a toast and adds a line to the notifications. When Toko is in the background, a desktop notification also shows. Choose the channels of each event in **Settings > Notifications**, where you can also turn on phone notifications with ntfy and set the Push template of the finish (with the reply excerpt).
- The History tab of the terminal preview lists the previous sends to the agent, with their result. Filter them, open the cards or the reply, or send a card again.
- The running tasks indicator of the top bar counts the sends that wait for their reply. Stop waiting from there. The ended sends stay in the list until you open them.
- Widget mode (`Ctrl+Shift+W` or the flame button of the top bar): the window becomes a small widget that stays on top of your other apps. The fire of the Toko stones burns while agents work, and a badge shows a failed send, a blocked agent or a ready reply. A woodpile shows the queued sends. Drop text, a link or files on the fire to create a card in the Inbox and queue it When idle on the default agent. The tooltip shows the fuel left and the fire time today. Click the fire or press Escape to open Toko again. Right-click the fire for Feed from clipboard, Quiet fire, Move to bottom left and Quit Toko.
- Send cards to another computer: card menu > **Send to computer** > an SSH host of **Settings > Herdr**. Toko writes the cards over SSH, and the other Toko shows them on its Inbox board and in the bell, with no restart. When the host is not reachable, Toko sends the cards when it is back. **Export cards...** saves the cards to a file, and **Import data** reads it. A card with another text arrives as a copy: nothing is overwritten.
- Mobile access (off by default, turn it on in **Settings > Features**, settings in **Settings > Mobile access**): Toko serves a phone page over HTTPS, on your VPN address (WireGuard) or your network address. Pair a phone with a QR code. On the phone, write cards offline (they go to the Inbox when the phone reaches Toko), send a card to an agent (queued When idle), and read the sends and replies as conversations. Reply from the phone: the reply is a follow-up card for the same agent. Tunnel mode: Toko listens on 127.0.0.1 only, behind a tunnel with a public HTTPS address (for example `tailscale funnel --bg 8765`). The phone then needs no VPN and no certificate: scan the QR code.
- Threads (`Ctrl+T` or the Threads button of the sidebar): a full-screen page that shows the agent conversations of the last 14 days as a chat, grouped by board, with the Working and Needs you states. Fold a board group, or all groups at once. A new reply makes its thread unread (a dot and a bold title) until you open it, and a New line shows where the new messages start. Right-click a thread to mark it as read or unread, show it on its board, or archive it (Show archived threads in the filter bar shows the archived threads again). Each agent message has the avatar of its agent, in the agent color. The header has the agent controls: Show output, Queue, Show in Herdr and the Agent actions. Click an image of a message to open it full screen. Copy under a message copies its Markdown text. Reply to the agent with text and images (Ctrl+V anywhere on the page, or Add image). Toko saves the reply as a follow-up card on the same board while you type: the card has a Not sent chip on the board, and the thread shows Draft: and the text in the list. When you remove all the text and the images, Toko deletes the card. Send (or Enter) opens the send dialog of the board, with the same choices: the agent, the templates, the Context and Send later. Reply side by side opens a rich editor next to the conversation for a long reply (Ctrl+Enter sends). Fork on a message starts a new thread: a new card below the message on the board, joined to it by a red thread (not an arrow). The text starts with a quote of the message, and you write after it. After the send, the card is a new thread. The **+** next to the name of a board group starts a new thread on this board. Start conversation in the card menu of the board starts a new thread with this card: Add image adds the image to the card, and Send sends the card. Pick the agent in the form: the default is the agent of the newest thread of the group. Export a thread as Markdown or Org from **More actions** in the header, or from the right-click menu of a thread. Toko puts the images in a `<name>_images` folder next to the file, and the text links to them. Under a message, a chip shows each card that has a link to the card of this message on the board and is not in the conversation. Click the chip to show this card on its board. Show on board opens a card of the conversation on its board, and Open shows it in a floating editor. In the Threads view, a click on a finished agent in the running tasks list, in the notifications or on the finish toast opens its thread in the view, when the list has it. The conversation scrolls to the card and shows it with a ring for 2 seconds. A column of short dashes at the left edge of the conversation shows your prompts: point to a dash to see the start of the prompt and of the agent reply, and click it to go to the prompt.
- Herdr 2 (`hc`, optional): a second integration beside Herdr. The sidebar switch has two tabs, Boards and Agents: the Agents tab shows the agents of the two integrations, the hosts of Herdr first, then the hosts of Herdr 2, with one filter. When several integrations are on, each one is a section with its color (Direct gray, Herdr violet, Herdr 2 teal), a header that stays at the top while you scroll, and the number of visible agents. A section with one host uses its header for that host. A section with several hosts folds. Turn it on in **Settings > Features**. Herdr 2 has its own settings in **Settings > Herdr 2**. Herdr 1 does not change, and the two can be on together. The hosts of Herdr 2 are this computer and each machine of `hc machine ls`: hc reaches them, Toko runs no SSH for them. Add a machine in **Settings > Herdr 2** or with Add a machine... in the send dialog. In the send dialog, the group Recent shows the last 3 terminals of Herdr 2 that got a send, and the ready agents (idle, done) come first in each group. The sends, the queue, Send later, Shift, the reply cards, the notifications, the widget and the phone work the same for an agent of Herdr 2. Limits: no robots on Herdr 2, no Rename and no layout actions (New workspace, New tab, Split, Show in Herdr), because the Herdr app owns the layout. Toko reads the state of Herdr 2 every second.

### Shift planner (optional, with Herdr)

- Compose a plan of agent sends on a timeline: full-screen page (nav button Shift or Ctrl+Shift+S), lanes grouped per project with sub-rows created as needed (or per agent), quick task creation (« Nouvelle tâche », N). Open it with the Shift button of the sidebar or Ctrl+Shift+S.
- The palette has two zones: the cards of the board and the library, and a pile of prepared chips ("card · agent"). Pick an agent for a card to add a chip to the pile; the agents live in the lanes, not in the palette. The agent replies (the cards tagged agent-reply) always join the list, even when they sit on another board. Hovering a row or a chip previews the content of the card, and each row wears the color of its project.
- Drag a card or a chip onto a project band: the block lands at the drop point, snapped to 5 minutes (hold Alt for a free placement), and takes the first sub-row free on its range: the deposit time is never pushed, a busy project opens a new sub-row. Two blocks of the same agent that overlap show an amber marker on the blocks (a dependency conflict raises the banner). Drag a block to move it, or send it back to the pile.
- Dependencies: drag the dot at the right edge of a block onto another block. A solid arrow is a hard dependency (the downstream send waits for the upstream reply), a dashed arrow is a soft one; a double click toggles the kind. A conflict draws red rings on both blocks.
- Hold a block from its hover menu: it goes gray and hatched and does not run; its dependents show as held by it. Resuming the upstream wakes the chain.
- Rétrospection: the « Exécutions passées » checkbox (off by default) adds the real layer: every send that went through Toko at its real hours, manual sends included, with the plan ghost under each real block that had a planned window.
- Standard-width blocks (the duration reads in the text), project groups that fold with their chevron or all at once (« Tout replier »), a hover card with the details on hover, and a block inspector on click: project, agent, state, planned and real hours, named dependencies and a hold/resume button.
- The color of a block is its project (the board of the card), tinted on the body with a solid edge and strip, and the interactive legend at the bottom of the timeline isolates a project with a click.
- A free zoom of the timeline: Ctrl+molette (10–320 px/h, anchored under the cursor), with Heures/Jour/Semaine as presets, a now line (red, like the Day view needle) on a subtly tinted current-day column, minute graduations under strong zoom (10 min then 5 min, with discreet « hh:mm » labels), and a « Recentrer sur maintenant » button that re-arms the auto-centering. Folded groups keep their occupation: one colored diamond per task range on the header band. Past blocks dim, and a button runs the night-report robot on the visible period. The palette keeps the sent and archived cards out of the list until the « Envoyées / Archivées » chips turn them back on; the project and agent filters are multi-selects with search (empty: everything).

### Mods (optional)

- A mod is a folder of web files that changes Toko, with no build step. Five kinds: a `view` replaces the board, an `overlay` shows over it, a `skin` changes the look with CSS, a `window` is a small window on top of your apps, and a `card` mod draws inside the cards with its tag.
- Turn mods on in **Settings > Mods**. One view and one overlay at a time, any number of skins, windows and card mods. A mod with the `write` or `network` permission asks you to confirm. `Ctrl+Shift+M` (or **Show or hide mods** in the palette) hides or shows all the mods for the session, except the mod windows.
- A mod runs in a sandbox. It reads and writes cards, boards and agent conversations with the Toko SDK, gets live events (agent states, new cards, theme), and adds its own palette commands, with the permissions of its manifest. Toko reloads the mod when you save a file. The **Dev** panel of a view mod shows its log and sends test events. `Ctrl+Z` deletes the cards that a mod just created.
- **Get mods** in Settings > Mods: the examples that come with Toko (Hello, Keep the fire on, Aquarium, Confetti, Neon, Radar and Chart) and the mods of the online catalog of the Toko website. **Install** copies one into your mods folder; a catalog mod is downloaded and checked with its SHA-256. **Update to** replaces an installed mod with a newer version, and moves the old files to the folder `.old` of the mods folder. Offline, the list shows only the examples that come with Toko.
- **Open in Toko** on the Mods page of the website (`toko://mod/install?id=<id>` link) opens Toko on Settings > Mods with the install dialog of the mod. **Import...** in Settings > Mods installs a `.tokomod` file (the **Download** button of the website). The dialog shows the kind, the description and the permissions, and installs nothing before a click on **Install** or **Replace**.
- **Build a mod with an agent**: give a name, a kind and what the mod should do. Toko creates the mod, turns it on, puts a card with the task in the Inbox and opens the send dialog for your agent. You see the mod change at each save. **Ask an agent** changes a mod the same way, and **Send to host** sends a mod to the Toko of an SSH host.
- A view mod with `"phone": true` also shows on the phone page, in a **Mods** tab.
- See [docs/mods.md](mods.md) to write a mod. Toko copies this guide as `AGENTS.md` into each mod. The template is in [mods/template](../mods/template) and the examples are in [mods/examples](../mods/examples).

## Data

The desktop app keeps its database in `~/.config/mg.toko/toko.db`.

Once a day, the desktop app copies the database to `~/.config/mg.toko/backups/toko-YYYY-MM-DD.db` and keeps the 7 most recent copies. **Settings > Data** shows the date of the last copy and the folder, and has a **Back up now** button. A copy holds the same data as `toko.db`, so keep it as private as `toko.db`. To restore a copy: close Toko, remove `toko.db-wal` and `toko.db-shm`, then replace `toko.db` with the copy, renamed to `toko.db`.

The mods are in `~/.local/share/mg.toko/mods` on Linux. **Settings > Mods** shows the folder on each system.

Use **Settings > Export all data** to save all boards and cards to a JSON file.

Note for users of the old Prompt Forger builds: at the first launch, Toko copies the Prompt Forger data and keeps the old folders as a backup.

## Privacy and security

- Robots are optional. Without an API key, a local mock answers. The only network call is then the download of the public model list from OpenRouter, when you open the AI settings, a robot tab or the run dialog.
- With a key, a robot sends the selected cards (or a library export, for a library robot) to [OpenRouter](https://openrouter.ai). The app allows HTTP requests only to `https://openrouter.ai`.
- You set your own OpenRouter API key in **Settings > AI integration**. The desktop app stores it in the system keyring (Secret Service on Linux, for example GNOME Keyring or KWallet; Credential Manager on Windows), under the service `mg.toko`. A key that an older Toko stored in the database moves to the keyring at the next start. "Export all data" never includes it.
- With no system keyring, Toko stores the key in plain text in the local database, and **Settings > AI integration** says so. Then anyone who can read your files can read the key. In all cases, use a key with a spend limit.
- Direct agents: Toko runs the program of the agent (claude or pi, nothing else) on this computer, in the folder and with the arguments that you set, and sends the card text on its standard input. The program then has the access that these arguments give it. Toko runs no shell for it. Turn the direct agents off in **Settings > Features**.
- Herdr is optional. Turn it off in **Settings > Features** to hide the Herdr interface. On an SSH host, Toko runs the Herdr commands with `ssh`, your SSH config and your keys (no password prompt). The text of a sent card goes to that host.
- Mobile access is off by default. When you turn it on, Toko runs an HTTPS server on the address and port that you set, and only there. The certificate comes from a certificate authority (CA) that Toko makes on your computer; you install it on the phone once. In tunnel mode, Toko runs a plain HTTP server on 127.0.0.1 only, makes no certificate, and the tunnel does the TLS. The page is then reachable from the Internet: the token and the attempt limits protect it.
- Each paired phone has its own token (32 random bytes), stored in the local database and never in exports. Revoke a lost phone in **Settings > Mobile access**. A paired phone can create cards, send cards to your agents and read the conversations of the last 14 days. It cannot run SQL or shell commands. A phone not seen for 30 days is removed. After 5 wrong pairing codes or 20 wrong tokens in one minute, the server refuses these requests for one minute.
- Mods are off by default. A mod page runs in a sandboxed frame, with no access to Tauri, the database or the settings. It can only use the bridge actions of its permissions (`read`, `write`), and Toko asks you to confirm `write` and `network`. Only a mod with the `network` permission can load files from `https:` addresses. A skin is CSS only. A mod received from another computer is off. Turn on only the mods that you trust.

See [SECURITY.md](../SECURITY.md) for the security model and how to report a vulnerability.
