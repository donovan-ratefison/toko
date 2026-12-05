# Toko: Product Requirements Document

Toko was named Prompt Forger before 2026-09-14.

- Version: 0.14 (draft)
- Date: 2026-11-10
- Owner: Donovan
- Sources: `prompt-forger-2026-09-13.html` (text and hand sketch "Prompt Buffer Whiteboard"), owner review of v0.1 and v0.2, owner feedback on the MVP builds, and the delivered code (app 0.2.1)
- Mockups: `docs/mockups/index.html` (reference for the MVP screens), `docs/mockups/herdr.html` (Herdr integration, version 4), `docs/mockups/herdr-queue.html` (Herdr round 4)

### Changes in v0.14 (2026-11-10, card transfer, in build)

- Card transfer (T1 to T4): the card menu sends cards over SSH to the Toko of an SSH host of Settings > Herdr. The other Toko shows them on its Inbox board and in the bell, with no restart. An unreachable host keeps the send in the outbox. Export cards... saves a cards file that Import data reads. Section 7.14.

### Changes in v0.13 (2026-10-27, mobile access, in build)

- Mobile access (M1 to M7): Toko serves a phone page over HTTPS on an address that the owner sets (the WireGuard address or the network address). The owner pairs a phone with a QR code. The phone writes cards offline, sends cards to the Herdr agents (queued When idle), reads the send and reply chains as conversations grouped by board with the live agent status, and searches and adds cards board by board. Section 7.13.

### Changes in v0.12 (2026-10-25, Shift planner, en build)

- Shift view (SH1): a new view in Herdr mode (`Ctrl+Shift+S`), a timeline with one swimlane per agent, grouped by host, scales Heures / Jour / Semaine, a now line and dimmed past blocks. Section 7.11.
- Palette in two zones (SH2): CARTES (search, Board / Bibliothèque tabs, "2×" badge) and PRÊTES À PLACER (chips "card · agent"); a click on a card opens an inline prepare row with an agent select ("Nouvel agent…" included) and an optional time.
- Placement (SH3): a drop magnetizes to the first free slot of the lane with a 5-minute snap (Alt for free); two blocks of a lane never overlap; a drag moves a placed block; "Renvoyer à la pile" unplaces without losing the preparation; a "Nouvel agent" chip creates a ghost lane and the real agent at the first send, with forced start (H30).
- Projects and coloring (SH4): a chip drops only in its own agent's lane; block color = project (the card's board); a "Colorier par: Projet / État / Agent" selector and an interactive legend at the bottom of the timeline (a click isolates a project).
- Blocks (SH5): two lines by default (name + state icon, hours mono + duration), a third contextual line when there is something to say ("retenu par X", "2e essai"); lane height 44-52 px.
- Dependencies (SH6): drag the dot at the right edge of a block onto another block — solid arrow = hard (the downstream waits for the upstream reply), dashed = soft; double-click toggles; a conflict (downstream before the upstream end, planned or real) draws red rings on both blocks.
- Hold with cascade (SH7): "Mettre en attente / Reprendre" in the block menu; a held block is gray, hatched, with a pause icon, and does not run; its dependents become "retenu" (link icon, tooltip "attend X, en attente"); resuming wakes the chain. Migration 0044 (`planned_start`, `planned_end`, `held`, table `card_send_dependency`).
- Rétrospection Plan / Réel / Les deux (SH8): "Les deux" by default; Réel shows every send that went through Toko at its real hours from `card_send`, manual sends included; "Les deux" overlays the plan ghost under the real block; period, project and agent filters apply to both layers; a "Générer le rapport de cette période" button runs the night-report robot on the visible period.
- Cost windows layer (SH9): built-in peak windows (DeepSeek 01:00-04:00 and 06:00-10:00 UTC weekdays, weekend off-peak; GLM 06:00-10:00 UTC every day) as discreet background bands; while dragging, the ghost tints green off-peak and orange in a peak; an advice banner names one problem at a time with a "Déplacer hors pic" action.

### Changes in v0.11 (2026-10-23, notifications, card time, reply provenance, in build)

- Settings > Notifications (C26): one grid of events (Reminder due, Agent finished, Agent failed, Agent needs you, Agent done) and channels (In app, Desktop, Phone). The Herdr alert settings move there.
- Phone push with ntfy (C26): ntfy.sh or a self-hosted server, a random topic, an optional access token. The card title is not sent by default. N5 allows this network call.
- Card time (C27): writing sessions recorded automatically, a manual timer, adjustments, a Time row in the inspector, a timer chip in the top bar and a Time panel in Stats. Migration 0040 (`card_time`).
- Reply provenance (H53): a reply card has the tag `agent-reply` and an Agent comment with its provenance, no place tag. A one-time pass changes the old place tags into comments.
- Hand off (H54): pass a reply card to another agent, with the previous exchange or the whole conversation.
- Card stacks (C28): collapse a chain of cards linked by arrows into one stacked card that shows its last card, its first card or none. Migration 0041 (`card_stack`, `card_stack_member`). Mockup: `docs/mockups/stacks.html`.
- Send context (H55): the Send to agent dialog offers Context: None, Last exchange or Whole conversation.
- Failed send rebound (H56): a failed or stopped send offers Reply, Retry or Send when idle, by cause.
- Duplicate agent (H57): Duplicate agent in the menu of an agent pane (Herdr sidebar, terminal preview) opens the New agent dialog with the kind, the command line with its arguments (`herdr pane process-info`, else the saved command of the kind), the folder and a free name (-2, -3...); the place is preset to a split of the same tab.
- Phone push per send (H58): a Phone choice (Default, Always, Mute) in the Send to agent dialog and a bell on each running or queued send; the choice is stored on the send (migration 0043, `notify_ntfy`) and wins over the channels of the event, but a muted send that fails still pushes. A Push template in Settings > Notifications sets the text of the finish push with {{agent}} {{status}} {{card}} {{duration}} {{error}} and {{reply}} (the first words of the reply).

### Changes in v0.10 (2026-10-20, Herdr round 4, in build)

- Agent queue (H29): the Send later sends of an agent form one queue in a fixed order. The user reorders it in the Queue tab of the terminal preview. A send at a time also waits for the agent to be idle.
- Forced start (H30): when the agent of a Send later send is gone, Toko starts it again with the same command line in the same folder, then sends.
- Day view (H31): the sends at a time show on the timeline as colored capsules. A drag changes their time.
- Reply cards (H32): status Ready, a place tag and the tag `agent-reply`, and a link to the agent in the Herdr sidebar.
- One send dialog (H33): Send to agent in the card menu opens the dialog at once. Rich agent and template selects, and a compact layout.
- Herdr sidebar (H34): Agents / Terminals / All, the filter at the bottom, a queue badge on each agent.
- Cards (H35): template cards have a striped band; the floating editor shows the card images as thumbnails.
- Renames (H36): a rename of a workspace or a tab loses nothing. The strip shows the current place. A scheduled send follows its agent session after a Herdr restart.
- Herdr robots (H40 to H43): a robot runs on a new Herdr agent with no token cost, the agent answers in a file, Reply in a file for the sends, and the Herdr cache folder is cleaned.
- Wait for reply.md (H44, H45): an agent that ends its turn before its background tasks end does not end the send. Toko waits for `reply.md`, and a later `reply.md` updates the reply card.
- Herdr round 5 (H37 to H39): a notification when an agent finishes a card (toast, bell, desktop), a History tab in the agent output window, and the running agent sends in the running tasks indicator of the top bar.

### Changes in v0.9 (2026-10-19, Herdr integration, in build)

- Herdr (section 7.10, H1 to H43): Toko sends cards to the agents and terminals of Herdr, on this computer and on SSH hosts. Toko is the input, Herdr runs the agents, and the replies come back to the cards. The integration is optional.
- Herdr mode in the left sidebar (H2): a Boards / Herdr switch and `Ctrl+Shift+H`. The mode lists the agents and terminals of each Herdr host by workspace and tab, with their live state.
- Send a card (H3 to H6): drag an agent onto a card, or use Send to agent in the card menu. A working agent asks first (Cancel or Continue). A blocked agent cannot receive a card. Run in terminal shows the exact text each time before it runs.
- Replies (H7, H8): Toko always waits for the reply and saves it in the source card. The Reply card switch on the card also creates a reply card, linked to the source card. The switch changes at any time.
- Send strip, terminal preview, New agent from card, alerts, host states and the Settings Herdr tab (H9 to H14).
- Herdr round 3 (H26 to H28): images to agents, prompt templates, Herdr adjustments. Also: card text saves with an empty list item, the window never scrolls, app zoom (Ctrl+=, Ctrl+-, Ctrl+0), one date and time picker for reminders and Send later.
- Herdr round 2 (H17 to H25): drag confirmation, Mark as sent, menu search, editable agent command, several agents per card, Send later, card origin filter, reply thread, Herdr management from the sidebar.
- Agent colors (H15) and folding of hosts, workspaces and tabs with Collapse all (H16). The floating editor and the terminal preview resize and maximize (C23, H10).
- Send log per card (T6) is delivered for Herdr sends, in the new table `card_send`. T4 is replaced by section 7.10.

### Changes in v0.8 (2026-09-27, library robots and robot faces, in build)

- Library robots (R16, R17): the new input policy "Whole library" gives the robot the whole library as one Markdown export, with the metadata. The export replaces the `{{library}}` placeholder. A selection is optional: selected cards fill `{{input}}`. Each library robot has a scope (since 7 days, 30 days or all, and include archived cards). A too large export keeps the newest bodies and drops the oldest first.
- Distinct library robots (R18): their own dock zone after a divider, a library badge, a shelf section, and a run dialog that always confirms with the card count, the scope and the token estimate. Text output only.
- Four built-in library robots on the shelf (R19): Weekly review, Pattern scan, Organization review, Ask the library. They are seeded once, for new and existing installs, and are not docked by default.
- Robot faces (R20): an emoji, a Lucide icon from a searchable grid, or an uploaded image. One face component renders the three kinds everywhere, and exports carry the faces.

### Changes in v0.7 (2026-09-15, bots and OpenRouter, in build)

- System prompts (R9): one global in the Settings AI tab and one per board (pane menu). Both stack on top of the bot instruction, global first. In the run dialog, two checkboxes include or exclude them for this run.
- Bot groups (R10): a bot carries an optional group name (Bot tab). The dock clusters the bots of one group under a label.
- Morph into bot (R11): right-click a prompt card, choose Morph into bot, and pick whether to keep a copy of the original prompt card. The card becomes the bot body. The inspector gains a Bot tab: face, description, model (Default, Cheap, or a model id), input policy, group, and Remove bot.
- Runtime tweaks (R12): in the run dialog, the prompt text is editable, the model can be changed, and temperature and max tokens can be set. Nothing persists.
- Bot tooltip (R13): hovering a dock bot shows the face, name, description, model, policy and group.
- Model list (R14): the AI integration tab holds a model list; when set, the bot model picker and the run dialog only offer those ids. Empty: every OpenRouter model.
- Board settings (R15): the board menu in the sidebar opens a dialog with the system prompt and the background of the board. The system prompt editors (global and per board) use the rich text editor with the format toolbar, stored as Markdown.
- OpenRouter (A9, A10, A11): the real client with streaming and runtime parameters. The API key and base URL live in the `app_setting` table of the local database (provider prefixed, so other providers fit later), edited in the Settings AI tab. The model list and prices come from the OpenRouter models endpoint; the run log gets the real tokens and cost. Without a key, the mock answers.

### Changes in v0.6 (2026-09-14, robot dock, in build)

- Robots (section 7.8): a dock of robot faces at the bottom of the canvas. A robot is a recipe card pinned to a board dock. The user drags cards onto a robot, or runs it from the dock menu or the palette. Four built-ins at first start: The Cleaner, The Simplifier, Ackshually-guy, Roast me.
- The provider layer is a mock: prompt composition, estimates, streaming, cancel and the run log work without an API key. The OpenRouter client comes later behind the same interface.

### Changes in v0.5 (2026-09-14, delivered after the v0.2 build)

- The app is named Toko: window title, brand mark and wordmark in the top bar, binary `toko`, app id `mg.toko`, database `toko.db`. Old exports and old storage keys still work (N6, N8, D2).
- At the first launch, the app copies the data of Prompt Forger once: the database with its `-wal` and `-shm` files, and the webview data folder. It never moves or deletes: the old folders stay as a backup (N8).
- Links between two cards on one board (C19): drag from the dot at the right of a card, or select two cards and use Link cards. A link is an arrow or a red detective string, with an optional label and color. A right-click opens the link menu. All undoable. Links belong to one board.
- Images on cards (C20): paste an image in the editor, paste an image on the canvas (new image card with no text), or use Add image. Each image has Copy and Remove buttons. The first image shows on the card, with Copy image and Preview image buttons on hover.
- Image viewer (C21): a click on an image opens it full screen. The wheel zooms at the pointer, a drag pans, a double-click fits again. The arrow buttons and the Left and Right keys go to the other images of the card. Copy image next to Close.
- Delete asks first (C5): `Delete` still archives, `Shift+Delete` opens a dialog: Remove from this board, or Delete everywhere. Both are undoable. The same dialog opens from the context menu and the bulk bar.
- Send to board and Copy to board in the card menu (O9). Both are one undoable step, with a toast that names the board. When the sent cards have links on this board, a dialog asks first: Cancel, or Remove links and send.
- Boards keep a fixed order in the sidebar (O4): drag a row, or use Move up and Move down in the board menu. The recent-use order (one day in v0.4 feedback) is removed.
- A board can be pinned from its menu (O4): it stands at the top of the Boards section, out of its group, with a pin icon that unpins it on click.
- Tidy up (O5): the menu of the empty canvas arranges the cards outside frames into a grid in reading order, right of the frames. It replaces the "tidy board" of v0.4 (removal of `sent` and `archived` placements), which is postponed.
- Semantic zoom has two levels (C9): title only below 40 %, one full card view from 40 % up. The read-only full body above 100 % (v0.4) is dropped.
- Grid rows follow the real card heights (C7): the canvas measures each card, and the frame slots, drop marker, Tidy up and Arrange use these heights. A short card no longer leaves an empty band.
- A card on two or more boards shows a shared badge at the bottom right of the card, next to the comment count (C22). The inspector lists the board names.
- Floating editors (C23): a card typed in during the last 30 s moves to a small window when the user leaves the page. Several floating editors stay open at once, in the color of their card.
- Library panel (S3): the side panel edits the card, shows its comments and its history, and copies it. A right-click on a row opens a menu with the card actions.
- Back and Forward (S6): top bar buttons, `Alt+Left` and `Alt+Right`, and the mouse side buttons. The pages are boards, the library and focus mode.
- Settings page (section 8) and color themes (C24): the settings move from a dialog to a full page with the tabs General, Appearance and Data. Five color themes (Default, Ayu, Gruvbox, Bamboo, Dracula), each with a light and a dark variant chosen by the mode. The entry sits in the sidebar under Library, `Ctrl+,` opens and closes the page, and the page is a Back and Forward page.
- Reminders and notifications (C25): a bell in the inspector or Remind me in the card context menu (canvas and library) sets a reminder on one or more cards. A due reminder becomes a notification: a toast, a red count on the bell at the top right, a short menu, and a Notifications page (Back and Forward page, filters Unread and All). A notification is marked read or unread from the menu or the page, and marked read when its card opens from it. A card with a due, unread reminder has a red breathing ring on the canvas; the ring goes away when the notification is read.
- Sidebar (section 8): folding sections, Show all after 8 items, tags ordered by card count, a filter field from 10 boards or tags.
- Tag delete with Undo (O1). Comment delete with Undo (O2).
- The History tab shows the revision tree above and the diff below, each with its own scroll (O6).
- Tags, images and links sit in a fixed section under the editor: a long text scrolls on its own and never pushes them out of view (section 8).
- Postponed: status `sent` renamed "Done" (already postponed in v0.4).

### Changes in v0.4 (2026-09-13, owner feedback on the MVP build)

- Delete a card for real, with Undo (C5). `Delete` still archives, `Shift+Delete` deletes. The merge dialog keeps, archives or deletes the source cards (A1).
- Frames always use an automatic grid: the column count follows the frame width, a drop inserts the card at the pointed position, a resize reflows the cards and cannot make the frame smaller than its cards (C7).
- Hover actions: color and copy. The "more" button is removed: the context menu opens with a right-click, `Shift+F10` or the Menu key (C11).
- History is a vertical revision tree: first click shows the changes, second click restores (O6).
- New MVP items: card and frame colors (C15), archived cards hidden on the board by default with a show switch (C16), board background dots, blueprint or notebook (C17), editor toolbar (C18), save status (O8), resizable sidebar and inspector (section 8).
- Postponed: status `sent` renamed "Done".

### Changes in v0.3

- The MVP matches the mockups. These items move into the MVP: library view (S3), revisions (O6), semantic zoom (C9).
- New MVP items from the mockups: search preview and commands (S1), bulk actions (S5), detailed merge dialog (A1), multi-selection toolbar (C12), hover actions (C11), empty board (C13), toasts with undo (O7), word count, shortcuts `Ctrl D` and `Ctrl L`.
- A link to another card inside the text is shown in `focus.html`, but stays out of the MVP (C14, P2).
- MVP effort: 4 to 5 weeks.

### Changes in v0.2

- Editor: TipTap replaces CodeMirror.
- AI, voice and mobile are out of the MVP.
- A web SaaS version is a possible later target. The architecture must keep this path open (section 10.4).
- AI provider: OpenRouter by default.

## 1. Summary

Toko is a local desktop app to write, refine and reuse prompts before you send them to an LLM or an agentic tool (Claude Code, pi, chat bots).
It is a buffer between the user and the agent.
The main surface is an infinite whiteboard. One prompt is one card.
The user captures prompts, arranges them, merges them, and sends them. Later releases add AI transforms and voice capture.
All prompts stay in a searchable library, so the user can find any prompt and bring it back to the current board.

## 2. Problem

- The user writes prompts directly in the agent input. The text is lost after the session.
- Good prompts are not reused. The same instructions are typed again and again.
- Combining ideas from several notes into one clear prompt is manual and slow.
- A plain notes app has no spatial view, no AI transforms and no "send to agent" action.

## 3. Goals and non-goals

### Goals

1. Capture a prompt in less than 2 seconds (double-click or hotkey).
2. See many prompts at once without screen clutter.
3. Find any prompt from any board and any date in less than 5 seconds.
4. Send a prompt, or an ordered group of prompts, to a target in one action.
5. Keep all data local in the desktop app. The app works offline, except AI calls.
6. After the MVP: merge and transform prompts with AI, with a preview before any change.

### Non-goals (MVP)

- AI operations, except merge by concatenation (no AI).
- Voice capture.
- Mobile app.
- Web SaaS version, multi-user collaboration, real-time sync, cloud account.
- Free drawing (pen, shapes, arrows as drawings). This is not Excalidraw.

The editor supports rich text (headings, lists, bold, code blocks). The text sent to an agent is always Markdown or plain text.

## 4. User

One power user: a developer who drives several coding agents every day, in French and English.
The user is keyboard-first, but uses the mouse on the canvas.

## 5. Key concepts (glossary)

Use one term for one concept, in the code and in the UI.

| Term | Definition |
|---|---|
| Card | One prompt. It has a title, a body (Markdown), optional images and metadata. A card exists once in the library. |
| Library | The set of all cards, on all boards, at all dates. |
| Board | A whiteboard. It shows placements of cards. Example: one board per project or per task. |
| Placement | The position and size of a card on a board. One card can have placements on several boards. |
| Frame | A named rectangle on a board that contains cards. It is the visual group. |
| Board link | A line drawn between two cards on one board: an arrow or a red detective string, with an optional label and color. A link belongs to one board. |
| Tag | A label on a card. Tags are global to the library. |
| Recipe | A special card that contains an instruction. You drop it on other cards to apply it with AI. The draft calls it a "specially tagged card". Not delivered yet (AI release). |
| Run | One AI operation (merge, apply recipe, variants, explain intent). It is logged. Not delivered yet (AI release). |
| Target | A destination for a prompt: clipboard, Herdr agent, Herdr terminal, Claude Code, chat URL. The clipboard, the Herdr agents and the Herdr terminals are delivered. |
| Herdr host | A computer where Herdr runs: this computer, or a remote host that Toko reaches over SSH. The Settings Herdr tab lists the hosts. |
| Reply card | A normal card that holds the reply of a Herdr agent. A board link labeled "reply" joins the source card to it. |
| Inbox | The default board. New captures go here when no board is open. |

## 6. Answers to the open questions of the draft

### 6.1 How to show cards without full text (screen space)

Recommendation: compact cards on the canvas, full editing in a side panel, and semantic zoom.

- Card on canvas: fixed width (240 px). From 40 % zoom up it shows the title, the first image, 3 lines of preview, tags as chips, and at the bottom right the shared badge and the comment count. Hover buttons at the top right: color and copy. Hover buttons on the image: Copy image and Preview image.
- Title: the first line of the body by default. The user can edit it. AI can suggest it (optional).
- Semantic zoom has two levels:
  - zoom < 40 %: title only, colored by status;
  - zoom >= 40 %: one card view with the same content at every zoom. The read-only full body above 100 % (v0.4) is dropped: a card with an image showed almost no text there.
- Inspector (right side panel): tabs Editor, Comments and History. The Editor tab has the TipTap editor, then a fixed section under the editor with tags, images and the board links of the card, then a footer with the word count and Copy. The Comments tab lists the comments. The History tab shows the revision tree above and the diff of the selected revision below, each with its own scroll.
- Editor toolbar: a fixed toolbar above the editor, a `/` slash menu (heading, list, task list, code block, quote) and, only in an editor without the fixed toolbar (floating editor), a bubble menu on text selection. Markdown shortcuts work while you type (`# `, `- `, `[ ] `, ```` ``` ````). Text never becomes a link by itself, typed or pasted (`src/app.ts` stays text): a link comes only from the Link button.
- Focus mode: `F` opens the selected card in a large centered editor. The footer shows the word count.
- Floating editors: a card typed in during the last 30 s moves to a small window when the user leaves the page (board switch, library, back or forward). Several floating editors stay open at once, in the color of their card.

### 6.2 How to structure the data over time (clutter)

Recommendation: separate the library (all cards, over time) from boards (spatial work views). Do not group the canvas by day.

- A board is a work context, not a date. Time is a filter in the library, not a layout.
- Card status gives a lifecycle: `draft`, `ready`, `sent`, `archived`.
- "Tidy up" action (menu of the empty canvas): it arranges the cards outside frames into a grid in reading order, from the top left of their box. The grid moves right of a frame it would cover. Frames stay in place. Undo restores the positions. The removal of `sent` and `archived` placements (v0.4 "tidy board") is postponed.
- Boards can be archived. An archived board is hidden from the board list; the Archived boards popover lists them with Restore.
- Library view (full-screen list): filters (board with Unplaced, tag, status, updated today, 7 or 30 days), "Show archived" switch. Group by day or board.
- Frames group cards inside a board. A frame can collapse to one row.

### 6.3 How to search and bring a prompt back

Recommendation: a command palette (`Ctrl+K`) with full-text search over the library, and two actions on each result.

- Search matches title, body, tags and comments. It uses SQLite FTS5.
- Filters in the query: `tag:refactor`, `board:api`, `status:ready`, `after:2026-09-01`. (The `kind:recipe` filter of the draft is not implemented.)
- Each result shows the title, a highlighted excerpt, the board names and the date.
- Actions on a result:
  - `Enter`: open. The app switches to the board of the card and centers the card.
  - `Ctrl+Enter`: bring here. The app adds a placement of the same card on the current board, at the viewport center.
  - `Alt+Enter`: bring a copy. The app creates a new card with lineage `copied_from`.
- Later: semantic search with embeddings, for "find prompts similar to this one".

### 6.4 How to structure the data

See section 9 (data model).
Main rule: a card is the unit of content. A placement is the unit of layout. AI results create new cards or new revisions, and never overwrite text without a trace.

## 7. Functional requirements

Priority: P0 = MVP, P1 = next release, P2 = later.

### 7.1 Canvas and cards

| ID | Requirement | Priority |
|---|---|---|
| C1 | Double-click on empty canvas creates a card at the cursor and opens the editor. | P0 |
| C2 | `N` creates a card at the viewport center. A global hotkey creates a card in the Inbox when the app is in the background (desktop only). | P0 / P1 |
| C3 | Pan, zoom, fit to selection, minimap. | P0 |
| C4 | Drag and drop cards. Multi-select with a box or `Shift+click`. | P0 |
| C5 | Edit, duplicate (`Ctrl D`), archive (`Delete` or `Backspace`), restore, delete with a confirmation dialog (`Shift+Delete`, context menu, bulk bar, inspector menu): Remove from this board, or Delete everywhere. Both are undoable and restore the tags, comments, revisions, links and images. | P0 |
| C6 | Frames: create from selection (`G`), rename, move with contents, collapse. | P0 |
| C7 | Sort the cards of a frame or selection: by title, date, status, manual order. The cards of a frame always sit on an automatic grid: the column count follows the frame width. A drop inserts the card at the pointed gap (marker shown while dragging). A resize reflows the cards live and stops at the smallest size that holds them. Each grid row is as tall as its tallest card: the canvas measures the real card heights and the grid uses them. | P0 |
| C8 | Swap two cards (exchange positions and order). From the sketch. | P1 |
| C9 | Semantic zoom (see 6.1): title only below 40 %, one full card view from 40 % up. | P0 |
| C10 | Undo and redo for all board and card actions. | P0 |
| C11 | Hover actions on a card: color and copy. Copy does not select the card and keeps the focus in the editor. The card menu opens with a right-click, `Shift+F10` or the Menu key. The selected or dragged card is drawn above the others. | P0 |
| C12 | Multi-selection toolbar: when 2 or more cards are selected, a floating bar shows the count and the actions Merge (`M`), Frame (`G`), Tag, Archive. | P0 |
| C13 | Empty board state: a short message ("Double-click anywhere to create a card, or press N") and two buttons: New card, Bring from library (opens the palette). | P0 |
| C14 | Link to another card inside the text (the link opens the card). | P2 |
| C15 | Card and frame colors: a soft palette of 8 colors that fits the light and dark themes, or no color. | P0 |
| C16 | Archived cards are hidden on the board by default. An eye button in the canvas controls shows them (one setting for all boards). | P0 |
| C17 | Board background setting: dots, blueprint or notebook. The setting sits in the Settings page, Appearance tab. | P0 |
| C18 | Editor toolbar: bold, italic, strikethrough, inline code, headings 1 to 3, bullet list, numbered list, task list (checkboxes, Markdown `- [ ]` and `- [x]`), quote, code block, link (Remove link when the cursor is on a link). | P0 |
| C19 | Board links: a line between two cards of one board. Drag from the dot at the right of a card, or select two cards and use Link cards. A new link is a detective string. The link menu (right-click) chooses Arrow or Detective string, adds a label (double-click on the label edits it, an empty label removes it) and a color, or deletes the link. All undoable. A link belongs to one board. The string draws above the cards, but a click on a card under it selects the card. | P0 |
| C20 | Images on cards: paste an image in the editor (the card gets it, listed under the tags), paste an image on the canvas (a new image card with no text), or use Add image and pick files. Each image has its own Copy and Remove buttons. The first image shows on the card, with Copy image and Preview image buttons on hover. All undoable. | P0 |
| C21 | Image viewer: a click on a card image or an inspector image opens it full screen. The wheel zooms at the pointer, a drag pans, a double-click fits again. With several images, the arrow buttons and the Left and Right keys go to the other images. Escape or a click around the image closes it; Copy image copies the image shown. | P0 |
| C22 | Shared badge: a card placed on two or more boards shows a badge with the board count at the bottom right of the card, next to the comment count. | P0 |
| C23 | Floating editors: a card typed in during the last 30 s moves to a small draggable window when the user leaves the page. Several floating editors stay open at once, in the color of their card. Opening the card in the inspector or focus mode closes its floating window. The user resizes the window by its edges and corners, and Maximize (or a double click on the header) fills the Toko window; the same button restores it. Toko keeps the last size of each window type. | P0 |
| C24 | Color themes: Default, Ayu, Gruvbox, Bamboo and Dracula. Each theme has a light and a dark variant; the mode (System, Light, Dark) selects the variant. The choice applies at once and is kept after a reload. | P0 |
| C25 | Reminders and notifications: a card reminder (presets or a custom date and time, from the inspector or Remind me in the card context menu) creates a notification when it is due, checked every 30 s. The top right bell shows the unread count and the latest 8 notifications, with Mark as read or Mark as unread per row, Mark all as read and View all notifications. The Notifications page lists all of them. On the canvas, a card with a due, unread reminder has an animated red ring (static with reduced motion). Marking a notification read does not clear the reminder of the card. | P1 |
| C26 | Notifications settings: a Notifications section in Settings. A grid gives the channels of each event: Reminder due, Agent finished, Agent failed, Agent needs you (blocked agent), Agent done; channels In app (toast, and the bell line for the agent finish), Desktop (only when Toko is in the background) and Phone. The bell always lists a due reminder. Phone uses ntfy: Enable, Server (default `https://ntfy.sh`, or `http://localhost` and `127.0.0.1`), Topic (random `toko-` and 16 characters, Regenerate, Copy, subscribe address), Access token (optional, in `app_setting`), Include the card title (off: a generic text), Only when Toko is in the background (on), Send test. A push error is logged and shows one toast per session. The old Herdr settings (alert blocked, alert done, notify finished, notify desktop) are kept as the new channels. | P1 |
| C27 | Card time: Toko records the writing time of a card: a keystroke opens a session, a gap of more than 5 min ends it. A manual timer (one for the whole app; Start stops the timer of another card) runs from the inspector and survives a restart; a top bar chip shows it, opens its card and stops it. Adjust adds or removes minutes. The inspector Time row shows the total and the parts: writing, timer, adjusted, agents (from the send to the reply). No writing session while the timer of the card runs. Stats: a Time panel for 30 days (totals, per day, top cards, boards and tags). Table `card_time` (migration 0040). | P2 |
| C28 | Card stacks: Collapse chain (hover button and card menu of a card with an arrow) groups the cards linked by arrows, both ways, from this card; red strings are left out. A card is in one stack; stacks that touch merge. The collapsed stack takes the place of the first card: two sheets behind, the title of the first card, "N cards", the agent dots and the time of the newest card. Show, per stack: Last (default, the newest leaf, shown to the right of the stack), First (the first card at its place, the stack to its right) or None. In Last mode, a new card linked from the shown card joins the stack and becomes the shown card; in First and None it stays outside. An agent reply card and a follow-up from the Threads view collapse their chain by default (Last) when no stack has a card of it; an expanded stack stays expanded. Links from hidden cards start at the stack. Click: the list of the cards in chain order (branches indented, the shown card marked), a row opens the card in a floating editor without expanding. Double-click: Expand. Menu: Expand, Show, Hand off conversation..., Archive all (one undoable command). The stack and its shown card move as one block; cards in a frame stay. A hidden card opened from search opens in a floating editor, marked In stack, and the stack pulses. Tables `card_stack` and `card_stack_member` (migration 0041). | P1 |

### 7.2 Organization

| ID | Requirement | Priority |
|---|---|---|
| O1 | Tags: add, remove, rename, color, delete (with Undo). Autocomplete. | P0 |
| O2 | Comments on a card, with date. Comments are not part of the prompt body. Delete a comment (with Undo). | P0 |
| O3 | Card status (`draft`, `ready`, `sent`, `archived`). | P0 |
| O4 | Boards: create, rename, archive. Inbox board exists by default and cannot be archived. Boards keep a fixed order in the sidebar: drag and drop a row, or Move up and Move down in the board menu. Undo restores the order. Pin and Unpin in the board menu put the board at the top of the section; the pin icon of the row unpins it. Archived boards are listed in a popover, with Restore. | P0 |
| O5 | Tidy up (menu of the empty canvas): the cards outside frames go into a square grid in reading order, right of the frames. Frames stay in place. Undo restores the positions. The removal of `sent` and `archived` placements (former "tidy board") is postponed. | P0 |
| O6 | Revisions: each save after an idle time of 2 s creates a revision. A save within 5 minutes of the newest manual revision updates that revision in place, so rapid saves stay one node. A restore or an AI revision always starts a new node. At startup the app merges existing revisions with the same 5 minute rule. The History tab shows them as a vertical tree: a restore starts a new branch. A first click on a revision shows the diff in a second pane below the tree, a second click restores it. | P0 |
| O7 | Toasts confirm actions: copy, archive (with Undo), delete (with Undo), merge (with Show), tidy up (with Undo), send to board (with Undo), board archived (with Undo), tag deleted (with Undo). A toast closes after 5 s. | P0 |
| O8 | Save status in the top bar: "Unsaved changes" while an edit is not written, "Saving...", "Saved" in green, "Not saved" with a retry. | P0 |
| O9 | Send to board: the selected cards leave this board and appear on the target board (a card already there only leaves this board). Copy to board: an independent copy of each card on the target board. Both are one undoable step, with a toast that names the board. Links belong to the board: when the sent cards have links, a dialog asks first: Cancel, or Remove links and send. | P0 |
| O10 | Tag styles: a tag can change the look of its cards on the canvas. Five slots: silhouette (note, bubble, letter, ticket, tab), outline (rail, dashed, double, and a static halo), mark (stamp, watermark, sticker, badge, with an icon), surface (tint, lined, grid, hatched, striped), presence (faded, struck, raised, flat). Colors come from the tag color. Two tags on one card that fill the same slot: the tag higher in the Tags settings list wins. Far zoom keeps the silhouette, the outline and the mark. Settings > Tags: ordered list, editor with live preview and 10 presets. A board legend lists the styled tags of the board; hover highlights their cards. Mockup `docs/mockups/tag-styles.html`. | P1 |
| O11 | Favorite tags: a star in Settings > Tags, in the sidebar tag menu and in the tag picker. The tag picker shows the favorites first, under a Favorites heading. | P1 |

### 7.3 Search and library

| ID | Requirement | Priority |
|---|---|---|
| S1 | Command palette with full-text search and filters (see 6.3). A filter shows as a removable chip. A preview column shows the active result in full. A "Commands" group lists app actions that match the query: New card, Go to board, Open library, Open settings, Toggle theme, Export all data, Import data. | P0 |
| S2 | Open, bring here and bring a copy actions. On an empty board, Bring from library adds the card to that board. | P0 |
| S3 | Library view (`Ctrl L`): filters (board with Unplaced, tag, status, updated today, 7 or 30 days), grouping by day or board, "Show archived" switch. The side panel shows any card: title, editor, tags, images, comments, history, word count, Copy. A right-click on a row opens a menu: Open on board, Bring to current board, Bring a copy, Copy, Status, Tag, Archive or Restore, Delete. | P0 |
| S4 | Semantic search (embeddings). | P2 |
| S5 | Bulk actions in the library: select rows, then Add tag, Set status, Merge, Archive, Delete. | P0 |
| S6 | Back and Forward between the pages (boards, library, focus mode): top bar buttons, `Alt+Left` and `Alt+Right`, and the mouse side buttons. | P0 |

### 7.4 Capture by voice (from the sketch: "1 voice = 1 card")

Not in the MVP. Keep for a later release.

| ID | Requirement | Priority |
|---|---|---|
| V1 | Push-to-talk button and hotkey. One recording creates one card with the transcript. | P2 |
| V2 | Transcription in French and English, auto-detect. Engine to choose at that release: local whisper.cpp (desktop) or a speech-to-text API (works on web too). | P2 |
| V3 | Optional "clean up" run: remove filler words, keep the meaning. The result shows as a preview. | P2 |

### 7.5 AI operations

Not delivered yet. The MVP has only merge by concatenation (A1). Planned for a later release (see section 12).
Default provider when it comes: OpenRouter. One API key gives access to many models (Anthropic, OpenAI, Google, open models).
These operations run through robots (section 7.8). The provider is OpenRouter; without an API key a mock with the same mechanics answers.

All AI operations follow the same flow:

1. The user selects the input cards and the operation.
2. The app shows the final prompt sent to the model (expandable).
3. The result shows in a preview panel with a diff when relevant.
4. The user chooses: create a new card (default), replace as a new revision, or discard.
5. The app logs the run and the lineage.

| ID | Requirement | Priority |
|---|---|---|
| A1 | Merge: select 2 or more cards, then merge. Modes: concatenate (no AI), AI merge with the default instruction, AI merge with a recipe. The result card links to its sources. The merge dialog lets the user reorder the source cards, remove one, choose the separator (blank line, horizontal rule, heading per card), see a preview of the result and keep, archive or delete the source cards. | P0 (concatenate), P1 (AI) |
| A2 | Recipes: a card with kind `recipe`. Its body is an instruction with placeholders `{{input}}` (one card) or `{{inputs}}` (several cards). | P1 |
| A3 | Apply recipe by drag and drop: drag a recipe card over a card or a selection. The target highlights. On drop, the run starts. | P1 |
| A4 | Apply recipe from the palette: select cards, `Ctrl+K`, type the recipe name. | P1 |
| A5 | Variants: generate N alternative versions of a card (default 3). Each variant is a new card next to the source. | P1 |
| A6 | Explain intent: AI writes a short summary of what the prompt asks, as a comment. From the sketch. | P1 |
| A7 | Built-in recipes at first start: "Make it more precise", "Shorten", "Translate FR/EN", "Add acceptance criteria", "Split into steps". The user can edit them. | P1 |
| A8 | Pattern detection: AI reads a set of cards and suggests reusable recipes or a skill file (`SKILL.md`). | P2 |
| A9 | Streaming output in the preview. Cancel button. | P1 |
| A10 | Token count and cost estimate before the run (from the OpenRouter model prices when known), real cost after the run (from the OpenRouter usage data). | P1 (delivered, 2026-09-15) |
| A11 | Settings: OpenRouter API key, default model, cheap model for small tasks (titles, explain intent). Custom base URL for any OpenAI-compatible API (for example Ollama local). | P1 (delivered, 2026-09-15) |

### 7.6 Send to targets

| ID | Requirement | Priority |
|---|---|---|
| T1 | Copy the card body to the clipboard (`Ctrl+Shift+C`), one card or a selection in reading order. A setting in the Settings page (General tab) selects Markdown or plain text; a Markdown copy carries HTML too, so a paste keeps bold and lists. A setting marks the cards as `sent` after a copy. | P0 |
| T2 | Copy an ordered group: a selection, joined with a blank line, in reading order. A separator choice (horizontal rule, heading per card) is planned. | P0 (copy), P1 (separator) |
| T3 | Send to Claude Code: run `claude -p` in a chosen folder, or copy with a launch command. | P2 |
| T4 | Send to a Herdr agent or a Herdr terminal: see section 7.10 (H1 to H56). | P1 (in build, 2026-10-19) |
| T5 | MCP server: agents can list and read `ready` prompts and recipes from Toko. | P2 |
| T6 | Send log per card: target, date. Delivered for Herdr sends: the send strip of the card (H9) and the table `card_send`. | P1 (Herdr sends, in build) |

### 7.7 Data safety

| ID | Requirement | Priority |
|---|---|---|
| D1 | Autosave. No "save" button. | P0 |
| D2 | Export all data to JSON (`app: toko`; exports carry the board links and the images), and one board to Markdown. Import JSON (still accepts the `app: prompt-forger` marker of old exports). | P0 |
| D3 | Daily automatic backup of the database file (keep the last 14). | P1 (not delivered yet) |

### 7.8 Robots

Delivered in app 0.3 (change `robot-dock`, extended by `bots-openrouter` and `library-robots`). A robot ("bot") is a recipe card with a face, pinned to the dock of one board. The dock sits at the bottom of the canvas, above the zoom levels.

| ID | Requirement | Priority |
|---|---|---|
| R1 | Robot dock: one rounded face per robot of the board, plus an add button that opens the shelf. The shelf lists every robot, adds or removes them on the current board, and creates a robot. The dock menu edits the recipe, moves, removes or deletes the robot. | P0 |
| R2 | Run by drag and drop: drop one or several cards on a dock robot to run it. The dropped cards are the input, in selection order. Selection robots without a selection ask for cards first. `Ctrl+K` gets a Run command per dock robot. | P0 |
| R3 | Run dialog: the composed prompt stays visible and editable before the run, with a token and cost estimate. The answer streams and can be cancelled. The answer card appears as an empty placeholder at run start, placed at a spot that keeps the arrows readable (candidates around the source, clear of the other cards), with dashed animated arrows from the sources; when the answer fills it, the animation stops. The outcome is keep the card (default), a new revision of one input, or discard. | P0 |
| R4 | Result card: a normal prompt card with the robot badge, one `derived_by_recipe` card link per source, and one named board link per source (label = robot name). The robot links stay dashed after the run: light green on success, light red on failure, so AI work is distinguishable from manual work. | P0 |
| R5 | Board robots: input policy `board` takes all prompt cards of the board, behind an explicit confirm that shows the count and the estimate. | P1 |
| R6 | The Cleaner: a deterministic robot with no model call. It archives duplicate and empty cards and writes a report card. | P0 |
| R7 | Mock provider: without an API key, every mechanic works on a mock (composition, estimates, streaming, cancel, run log). The composed prompt is the payload the real provider receives. | P0 |
| R8 | Run log: every run records the robot, the inputs, the provider, the model, the token counts, the cost when known, and the status (ok, error, cancelled). | P1 |
| R9 | System prompts: a global one (Settings AI tab) and one per board (pane menu). They stack on top of the bot instruction, global first. The run dialog has one checkbox per prompt, for this run only. | P0 |
| R10 | Dock groups: a bot carries an optional group name (Bot tab). The dock clusters the bots of one group under a label. | P1 |
| R11 | Morph into bot: right-click a prompt card, choose whether to keep a copy of the original prompt card, and the card becomes the bot body, docked on the current board. The inspector shows a Bot tab first, with the Editor tab relabelled to Prompt (bots only): face, description, model (Default, Cheap, or a model id), input policy, group, Remove bot. | P0 |
| R12 | Runtime tweaks: in the run dialog, edit the final prompt, change the model, set temperature and max tokens, and toggle auto-create (create the answer card without asking; also a Bot tab option). With auto-create, the dialog closes at once and the run continues in the background. Runs survive page and board changes: a spinner with the running count sits next to the save status, the board shows its own spinner, and the sidebar marks boards with unseen finished answers. Right-click on the animated link aborts the run (with confirm): the answer card and its links are deleted. Nothing persists in the dialog. | P0 |
| R13 | Bot tooltip: hovering a dock bot shows the face, name, description, model, policy and group. | P1 |
| R14 | Model list: the AI integration tab holds a list of model ids. When set, the bot model picker and the run dialog only offer those ids. Empty: every OpenRouter model. | P1 |
| R15 | Board settings: the board menu in the sidebar opens a dialog with the system prompt and the background of the board (`Board.background`, null follows the global setting). The system prompt editors use the rich text editor with the format toolbar, stored as Markdown. | P1 |
| R16 | Library input policy: the robot reads every prompt card of the library as one Markdown export (board, frame, status, tags, dates, revision and comment counts, card links; no robot recipe). The export replaces `{{library}}`, or is appended when the recipe has no placeholder. The selection is optional: selected or dropped cards fill `{{input}}`, else it is empty. | P1 |
| R17 | Library scope per robot: since 7 days, 30 days or all (on the update date), and include archived cards (off by default). Size fallback: over a budget of 100,000 estimated tokens, the newest cards keep their body and the oldest bodies are dropped first. | P1 |
| R18 | Distinct library robots: their own dock zone at the end, after a divider, a library badge on each face, a "Library robots" section in the shelf, and a summary line (Whole library, card count, scope, token estimate) with a confirm in the run dialog. Text output only. | P1 |
| R19 | Built-in library robots: Weekly review, Pattern scan, Organization review and Ask the library, seeded once to the shelf (not docked), for new and existing installs. A deleted one does not come back. | P1 |
| R20 | Robot faces: an emoji (quick picks or any typed emoji), a Lucide icon picked from a search, or an uploaded image cropped to a 96 px PNG (5 MB max). The face renders the same way everywhere (dock, tooltip, shelf, run dialog, inspector). Faces travel with the exports. | P1 |

### 7.9 Board rules

Delivered in app 0.3 (change `board-rules`). Each board carries its own cleanup and move rules, edited in a Cleanup tab of the board settings dialog (extends R15). No rule exists outside a board.

| ID | Requirement | Priority |
|---|---|---|
| R1 | Cleanup rules: a rule matches the cards placed on the board by statuses and/or tags (empty means all) and applies one action: archive, detach from the board, or delete. Delete goes through the undoable delete with full snapshots. An archived card only matches rules that list "archived". The first matching rule in list order wins. | P1 |
| R2 | Cleanup triggers: "on status change" applies at once, in the same undoable step as the status change. "By date" runs at the first start of the local day, on matching cards untouched for N days (updatedAt). The pass runs once per day, for every board with rules, after the daily sweep. | P1 |
| R3 | Rule preview: the Cleanup tab shows, per enabled rule, how many cards match now, and an Apply now button applies the saved rules of the board. | P1 |
| R4 | Move rules: a rule matches cards by statuses and/or tags and parks the free cards in a grid under a label of the board, in reading order. The target is chosen in the settings: a label (existing labels of the board, the current date `{date}`, resolved at each run, or a custom text, created when missing) or a frame (existing frame picked by id, or a named frame created below the content at the first run; the cards join the frame grid after its members, the frame grows; a deleted frame with no name parks nothing). Framed cards stay in their frame. Trigger: daily (first start of the day and manual passes) or on change (also at once, when a status change or a tag update makes a card match, in the same undoable step). | P1 |
| R5 | Reports: every pass shows one toast with the counts and Undo, and one undo reverts the whole pass. A pass without effect shows nothing and marks the day as done. The Tidy up dialog has an Apply board rules row when the board has rules. A live move shows a temporary "Card moved: view" button at the top center of the board: click centers the canvas on the moved card; the button drops itself after a few seconds. Manual tidying stays available at all times. | P1 |

### 7.10 Herdr

In build (change `herdr-integration`, mockup `docs/mockups/herdr.html` version 4, owner decisions of 2026-10-19). Herdr is a terminal manager for coding agents. Toko is the input, Herdr runs the agents, and the replies come back to the cards. The integration is optional: Toko works the same without Herdr.

A Herdr host shows its panes. A pane holds an agent (pi or claude) or a plain terminal. An agent pane has a state: `idle`, `working`, `blocked` or `done`. A plain terminal has the state `terminal`. One color per state, everywhere: idle gray, working blue (the dot pulses), blocked amber, done green, terminal muted.

| ID | Requirement | Priority |
|---|---|---|
| H1 | Settings, Herdr tab: an Enabled switch, the Hosts list and the Herdr options. This computer shows the program path and the Herdr version, or "Herdr not found", or "Herdr is not running" with Start Herdr. Toko finds the program in `PATH` and in the usual install folders; the row "Herdr program on this computer" overrides it. Add host opens a dialog: Name, SSH target, Herdr program (default `herdr`). Each SSH host has Edit, Retry and Remove. Switches: Reply card (start value of the switch on each sent card, on by default), Alert when an agent is blocked (on by default), Alert when an agent is done (off by default). | P1 |
| H2 | Herdr mode in the left sidebar: a Boards / Herdr switch at the top of the sidebar, and `Ctrl+Shift+H` (it also works in text fields). The mode replaces the boards and tags lists; the editor stays on the right. One group per Herdr host, then one label per workspace and tab, then one row per pane: state dot, agent kind, pane name, state chip, and the folder of the pane. A filter field matches the name, the kind, the workspace, the tab and the folder. The row actions are Show output and Show in Herdr; a blocked row always shows them. Toko reads the state every second on this computer and every 5 seconds on an SSH host. | P1 |
| H3 | Send by the card menu: Send to agent lists the agent panes of each live host, by workspace and tab. A blocked agent is disabled. A host that is not live shows one disabled row "<host> · not reachable". No agent: "No agents running". The entries show for one card on the canvas, when Herdr is enabled. | P1 |
| H4 | Send by drag and drop, in one direction only: drag an agent row from the sidebar onto a card. A ghost chip follows the pointer, and the card under the pointer shows a blue ring and the text "Release to send to <kind> · <name>". Escape, or a release outside a card, cancels. The canvas does not pan or select during the drag. A plain terminal is draggable too: the run confirmation follows (H6). | P1 |
| H5 | Agent state at the send: an idle or done agent receives the card at once, with the toast "Sent to <name>.". A working agent opens the dialog "<kind> is working" ("Your card steers or interrupts this task."): Cancel, or Continue (Enter). A blocked agent cannot receive a card: the toast says "<name> is blocked. Answer it in Herdr first." Toko sends the Markdown body of the card, or the title when the body is empty. An empty card is not sent. | P1 |
| H6 | Run in terminal (card menu, or drag a plain terminal onto a card): the dialog "Run in terminal?" shows the exact plain text of the card each time, with "Each line of the card runs as its own command.". Run (Enter) types the text in the terminal; Cancel stops. Toko does not wait for a reply from a terminal. | P1 |
| H7 | Reply tracking: Toko always waits for the reply of an agent and saves it in the source card. The reply keeps only the lines that the terminal printed after the send, without the frame lines of the agent screen. When the agent asks for an approval in the middle of the task, Toko waits until it continues. Stop waiting ends the wait. A wait survives a restart of Toko: at the next read, a finished agent gives its reply, and a closed pane marks the send as failed. | P1 |
| H8 | Reply card: a switch on the card decides if Toko also creates a reply card. The switch changes at any time, also while the agent works. The reply card has the title "Reply from <name>", the reply in a code block, and a board link "reply" from the source card. Toko places it next to the source card on the board of the send; when the source card is not on that board, the reply card stays in the library ("Reply saved as a card in the library."). Without a reply card, Open reply shows the saved reply and Turn into card creates the reply card later (undoable). | P1 |
| H9 | Send strip: one line at the bottom of the card for its last send: agent kind, pane name and time. Waiting: "Waiting for", the Reply card switch and Stop waiting. Replied: "Reply card" (opens the reply card) or "Reply saved" with Open reply and Turn into card. Run: "Ran in". Also "Stopped" and "Failed" (the error is in the tooltip). The tooltip gives the host and the place. A click opens the terminal preview of the pane. | P1 |
| H10 | Terminal preview: a floating, read-only window with the recent output of a pane (up to 4 windows). It reads the pane every second on this computer, every 5 seconds on an SSH host. Lines (50, 200, 1000) and Source (Screen, History) are set in the window; Toko keeps the last choice. A scroll up pauses the auto-scroll ("Paused"). Buttons: Copy, Show in Herdr, Save as card (a new card "Output of <name>" next to the source card, with a board link "output"). From Open reply, the window shows the saved reply and offers Turn into card. The user resizes the window by its edges and corners, and Maximize (or a double click on the header) fills the Toko window; the same button restores it. Toko keeps the last size of each window type. | P1 |
| H11 | New agent from card (card menu): a dialog with the host, the agent (pi or claude), the folder (with up to 5 recent folders per host), the name (from the card title), the place (new tab in a workspace, split of a tab, or new workspace) and the Reply card switch. Start agent creates the place in Herdr, starts the agent in the folder and sends the card. A folder that starts with `~` becomes the home folder of the host. An error shows in the dialog, and the dialog stays open. | P1 |
| H12 | Alerts: a toast when an agent becomes blocked ("<name> is blocked. It waits for your approval.", on by default) or done ("<name> is done.", off by default), with Show in Herdr. Show in Herdr asks Herdr to show the pane. | P1 |
| H13 | Host states, in the sidebar instead of the list: "Herdr not found" with Install guide (opens https://herdr.dev); "Herdr is not running" with Start Herdr (Toko starts the Herdr server in the background, on this computer only); "Can't reach <host>" with the error, the last seen time and Retry. | P1 |
| H14 | SSH hosts and Herdr off: Toko runs the Herdr commands on an SSH host with the SSH config and keys of the user (no password prompt). The card text is one quoted argument of the command, never shell code. When Herdr is disabled, Toko hides the Herdr mode, the menu entries, the terminal preview and the alerts. When Toko does not find Herdr, the Herdr mode shows "Herdr not found" (H13). The send strips, the saved replies and the reply cards stay visible; the strip is then not clickable. | P1 |
| H15 | Agent colors: each agent gets a color of the card palette (it follows the color theme and the dark mode), the first color that no other agent uses. The color is the background of the sidebar row, of the terminal preview, and of the cards linked to the agent (source card and reply card) and their floating editor. A card color chosen by the user always wins. A right click on the agent row, or the color button of the preview, changes the color. The color stays until the pane of the agent closes; then the cards become neutral. A plain terminal has no color. | P1 |
| H16 | Folding in the Herdr mode: each host, workspace and tab folds with its chevron; a folded group shows the summary chips (blocked, working, done). Collapse all / Expand all, next to the Agents / All switch, folds or opens every group. Toko keeps the folded groups. | P1 |
| H17 | Drag confirmation: a drop of an agent on a card opens a confirmation with the target, the card title and the start of the text, and the Reply card switch. Enter sends, Escape cancels. For a working agent the same dialog shows the warning. The card menu send stays direct. A double click on a sidebar row opens the terminal preview. | P1 |
| H18 | Setting "Mark card as sent after send" (Settings > Herdr, on by default): a send that Herdr accepted (agent or plain terminal) marks the card as sent. | P1 |
| H19 | Send to agent and Run in terminal submenus: a search field (kind, name, folder, workspace), a scroll list by host and workspace, and a Recent group with the last 3 agents used. A clock button on an agent row opens the confirmation with Send later. | P1 |
| H20 | New agent from card: all the agent kinds of Herdr, an editable Command field (first word: the agent; the other words: arguments after `--`), the last command of each kind is kept, and a Browse button opens the folder picker on this computer. | P1 |
| H21 | Several agents on one card: under the strip of the latest send, one chip per other agent (name, reply state, agent color), at most 3 and then "+N" with the full list. A click opens the reply or the terminal preview. | P1 |
| H22 | Send later, in the confirmation: "At a time" (date and time to the minute, quick choices In 5 min, In 1 h, Tomorrow 9:00) or "When idle" (Toko sends when the agent finished its task). The strip shows "Scheduled 14:30" or "Queued for <name>" with Cancel. Sends run only while Toko is open; at start Toko lists the missed sends with Send now and Cancel. | P1 |
| H23 | Card origin and Generated filter: each card has an origin (mine, robot, Herdr). The library and the palette (Ctrl+K) have a Generated filter (Mine, Robots, Herdr), shared, all included by default. | P1 |
| H24 | Reply to a reply card: a Reply button creates a follow-up card linked to the reply card and opens both side by side in floating windows. "Send to <name>" (strip, floating window, Ctrl+Enter) opens the confirmation. When the agent is gone, the confirmation offers the agent list and the Context choice (H55). | P1 |
| H25 | Manage Herdr from the sidebar: a right click menu and hover buttons at each level: New workspace (host); New tab, Rename, Close workspace (workspace); New agent, Rename, Close tab (tab); Rename, Color, Show output, Show in Herdr, Close (pane). Rename is inline. Close asks first and says which agents stop. | P1 |
| H26 | Images to agents: at the send, Toko writes the card images to `~/.cache/toko/herdr/<send>/` on the host of the agent (over SSH for an SSH host) and adds their paths to the sent text. The confirmation has an "Attach <n> images" checkbox, on by default. Run in terminal never attaches images. | P1 |
| H27 | Prompt templates: cards tagged `prompt-header` or `prompt-footer` are templates (title: name, text: template). The confirmation has Header and Footer pickers with search; the preview shows the exact text. Toko keeps the last choice per agent and uses it for direct sends too. Variables `{{agent}}`, `{{folder}}`, `{{date}}`. A board "Prompt templates" with 12 defaults is created once. | P1 |
| H28 | Herdr adjustments: Show in Herdr also focuses a plain terminal; the agent drag selects no text, shows a grabbing cursor and keeps the ghost under the pointer; New agent lists have a search; folded tabs show their summary; reply and follow-up cards go right of their source, and the canvas shows them. | P1 |
| H29 | Agent queue: the Send later sends of an agent (at a time or when idle) form one queue in a fixed order. A new send goes to the end. Toko sends the first item when the agent is idle or done and no reply is pending. A send at a time also waits for its time, so it holds the items after it. The terminal preview of an agent has the tabs Output and Queue (n). The Queue tab shows the current task first (fixed), then the queued sends with a drag handle, the time or "When idle", and the actions Open (floating editor of the card), Send now and Cancel. Send now sends at once when the agent is idle, else it puts the send first. | P1 |
| H30 | Forced start: the Send later choices have a "Forced start" checkbox, on by default. At schedule time Toko reads the command line and the folder of the agent (`herdr pane process-info`). When the agent is gone at send time (pane closed, Herdr restarted), Toko opens a tab with the same name in the same workspace (or a new workspace with the same name), starts the agent with the same kind, name, arguments and folder, then sends. The other queued sends of this agent move to the new agent. Off: the send fails as before. | P1 |
| H31 | Day view: the Send later sends at a time show on the timeline of their day as capsules with the agent color as background, white text and a bot icon: "<agent> · <card title>". A drag changes the time (same snap and drag tip as the card schedules). A click opens the agent queue. Sends "When idle" have no time and are not on the timeline. | P1 |
| H32 | Reply cards: a reply card starts with the status Ready. It gets the tag `agent-reply` and its provenance as an Agent comment (H53). The agent name on the reply row of the strip is a link: it opens the Herdr sidebar, unfolds the tree and highlights the agent. A gone agent shows the toast "This agent is no longer available." | P1 |
| H33 | One send dialog: Send to agent in the card menu opens the confirmation at once, preset to the last agent of the card, else the last agent used, else the first agent. The dialog has a rich agent select (two lines: state, kind, name, queue count and state chip; then host, workspace / tab and folder; search on all of them; groups by host), Header and Footer side by side as two-line selects (name, then the start of the text), a preview folded to 3 lines, one Now / At a time / When idle choice, and one line of options (Attach images, Reply card, Forced start). The main button says Send or Schedule. Run in terminal keeps its submenu. | P1 |
| H34 | Herdr sidebar: the scope choice has three options with their counts: Agents, Terminals (plain terminals only) and All. The filter field is at the bottom of the sidebar. An agent with queued sends shows a queue badge with their number; a click opens its Queue tab. | P1 |
| H35 | Cards: a card tagged `prompt-header` has a band with fine diagonal stripes at the top ("Header template"), a card tagged `prompt-footer` the same band at the bottom ("Footer template"). The floating editor shows the card images as 48 px thumbnails at the bottom (at most 3, then "+N"); a click opens a larger view (Escape closes it). | P1 |
| H36 | Renames: Toko finds an agent by its host and pane id, so a rename of a workspace, a tab or an agent loses no send. The strip shows the current place of a live agent. Toko keeps the agent session id of each send; when a scheduled send finds no pane with its id, it uses the pane that has the same agent session (Herdr restart), before a forced start. | P1 |
| H37 | Finish notification: when a card that Toko sent to an agent gets its reply or fails, Toko shows a toast ("<agent> finished: <card title>", or "<agent> failed: <card title>" with the error) with the button Open reply card or Open card, and adds an unread notification of kind agent to the bell. A click opens the reply card when it exists, else the sent card, and marks the notification read. When the Toko window is not focused, Toko also shows a desktop notification. The channels of the finish follow Settings > Notifications (C26): Agent finished and Agent failed. | P1 |
| H38 | History tab: the terminal preview of an agent has the tabs Output, Queue and History. History lists the sends to this agent (same pane, or same agent session after a forced start or a Herdr restart), newest first, by day, 20 then Load more: status (Replied, Failed with its error, Stopped), card title, send time and duration, template names, and the reply card. A summary (sends, replied, failed, stopped) and a filter All / Replied / Failed. Row actions: Open card, Open reply card, Show reply, Send again (the send dialog on this card and this agent). A send stores its template names and its end time (sends made before H38 have none). Plain terminals have no History tab. | P1 |
| H39 | Running tasks indicator: the spinner of the top bar also counts the Herdr sends that wait for their reply. Its menu lists them ("<agent> · <card title>", running), then the sends that ended in this session and are not opened yet (done, or failed in red). A click opens the sent card (running) or the result (reply card, else the sent card). The stop button of a running send is Stop waiting, after a confirmation that says that the agent keeps working in Herdr. Scheduled sends are not in the indicator. | P1 |
| H40 | Run a robot with a Herdr agent: the robot run dialog has "Run with: Model (OpenRouter) | Herdr agent" (last choice kept; hidden without Herdr and for a cleaner bot). Herdr agent: Host, Agent kind, Command (last command per kind, else the skip-permissions arguments of the kind) and Folder (empty: the isolated run folder; a set folder shows "The agent runs without permission checks in this folder."). Toko starts a new agent in a tab of the workspace "Toko robots", closes the tab on success and on cancel, keeps it open on a failure (toast with Close agent). The run log has provider herdr, model <kind>, no cost. | P1 |
| H41 | Answer in a file: Toko writes the task to `~/.cache/toko/herdr/<run>/task.md`; the agent writes `result.md` (text robot) or `result.json` (plan robot). A missing or invalid `result.json` gets one repair prompt. A text robot without `result.md` uses the screen text. A plan from an agent always opens the plan preview (auto apply is off). | P1 |
| H42 | Reply in a file: the send dialog has a "Reply in a file" checkbox for an agent, checked at each send for every agent (no last value kept; owner, 2026-10-21). A direct send without the dialog has the footer too. Toko adds a footer that asks for `reply.md` in the send folder and reads it before the screen; without the file, see H44. Scheduled sends and forced starts do the same at their real send. | P1 |
| H43 | Cache cleaning: at the first live snapshot of each host in an app session, Toko removes the folders of `~/.cache/toko/herdr/` older than 7 days (images, tasks, replies). An error is logged only. | P1 |
| H44 | Wait for reply.md: the footer of H42 also asks the agent to write `reply.md` only after its background agents or tasks end. A send with the footer whose agent is idle or done without `reply.md` (missing or blank) stays waiting: the send strip shows "Waiting for reply.md", and Toko reads the file again after each next turn of the agent (working, then idle or done). The queue of the agent waits too. "Use screen reply" on the strip asks first (the reply can be incomplete; no undo), then ends the send at once with the screen text; Stop waiting stops it. After a restart, a waiting send whose folder has `prompt.md` waits for the file in the same way. A send without the footer reads the screen at once. | P1 |
| H45 | Late reply: after the end of a send with the footer, Toko reads its `reply.md` again when the agent ends a later turn (seen between two snapshots). A new text updates the send and its reply card: an unchanged reply card gets the new body; a reply card that the user changed or deleted stays, and a second reply card comes when the Reply card switch is on. Then the finish notification (H37). The watch ends with the next Toko send to the agent, 6 hours after the end of the send, or when Toko closes. | P1 |
| H46 | Reply card title: the footer of H42 asks the agent to start `reply.md` with a `# ` title line of 6 words at most. The reply card takes this line as its title and the rest as its body (the title line stays when nothing else is left). Without it, the title is the first line of the reply without Markdown markers and TUI symbols. The title has 60 characters at most, cut at a word with "…", else "Reply from <agent>". A late reply (H45) updates the title and the body of an unchanged reply card. A Reply icon shows before the title of a card with the agent-reply tag, on the canvas and in the floating editor. | P1 |
| H47 | Reply time: the reply row of a reply card shows the time from the send to the reply after the agent name ("42 s", "4 min 12 s", "1 h 05 min"), also in its tooltip. No time when the send has no reply time. | P2 |
| H48 | Grouped finish toast: while a finish toast (H37) is on screen, the next finish updates it instead of adding a toast: "2 agents finished", "3 agents finished, 1 failed" or "2 agents failed", the list "<agent>: <card title>", a red bot when one failed, and Open shows the notifications. Its time starts again at each update. A single finish keeps its toast (Open reply card or Open card). The bell keeps one line per send; the desktop notification stays one per send. All toasts show 2 lines of title and of description at most. | P1 |
| H49 | Clear context first: a checkbox, first on the options line of the Send to agent dialog. When it is checked, Toko sends the clear command of the agent kind (claude `/clear`, pi and codex `/new`), waits 1.5 s and until the agent is not working, then reads the screen and sends the prompt. With At a time or When idle, the clear goes at the real send. A Now send with a clear to a working or blocked agent waits in the queue (When idle). The preview shows the command in a small chip before the text, and a queued send shows a Clear badge in the Queue tab. The box is checked by default when the setting Clear context for a new topic (Settings > Herdr, on by default) is on, except for a follow-up card to the same agent. It does not show for an agent without a clear command. | P1 |
| H50 | Agent group: the agent menu of the Herdr sidebar (right click and More actions) and the Agent actions button ("...") of the terminal preview header have Clear context, Compact, Model and Interrupt (Esc). Clear context, Compact and Model are disabled while the agent is working or blocked, with the line "The agent is working." or "The agent waits for an answer.". Interrupt sends the Escape key and is enabled only while the agent is working or blocked. Only claude, pi and codex have the group (codex has no Model). No confirmation: a toast after the send ("Context cleared · impl-ui"). | P1 |
| H51 | Model submenu: the recent models of the agent kind first (newest first, 5 at most, the first one checked: the last model that Toko sent, not a model read from the agent), then the default names of the kind (claude: opus, sonnet, haiku), then the item Custom... It opens the Switch model dialog with a Model name field; Switch is disabled while the field is empty, and Enter confirms. Toko sends `/model <name>`, waits 1.5 s, and for claude sends Enter when the screen shows "Switch model?". The name goes first in the recent list. Toast "Model switched to <name> · <agent>". | P1 |
| H52 | Command field: a one-line field under the live output of the terminal preview (Output tab). Enter sends the text as it is: no template, no send record, no reply card, no History line. The field clears after the send, and Arrow Up recalls the last text sent from this window. A blocked agent gets the text as keys, then Enter (placeholder "Answer <agent>"); another agent gets it as a prompt without wait. A plain terminal runs the text as a command with `herdr pane run`, as Run in terminal (placeholder "Run in <name>: git status, pnpm test"). The footer no longer says "read only". | P1 |
| H53 | Reply provenance: a reply card gets one comment of source `ai`, shown with a bot icon and the author Agent: `Reply from <agent> · <workspace / tab> · <host or local> · sent <date time> · replied in <time> · templates: <names> · context cleared · [Source card]`. A late reply (H45) that updates the card adds `Reply updated by <agent> · replied in <time>`. A one-time pass at start moves the old place tags of the reply cards into this comment and deletes the place tags that no card has any more. | P1 |
| H54 | Hand off: on a reply card, the button Hand off of the reply row and Hand off to another agent... in the card menu. Toko creates a card to the right, linked by the arrow `handoff`, and opens both cards side by side (as Reply). The button Hand off... of the new card (and `Ctrl+Enter`) opens the Send to agent dialog on another live agent that is not blocked (recent agents first; none: the dialog asks to pick one), with the Context choice of H55. Hand off conversation... in the menu of a stack (C28) creates the hand-off card after the shown card and preselects Whole conversation. A card with an incoming `handoff` arrow shows Hand off... also when its source is not an agent reply. | P2 |
| H55 | Send context: the Send to agent dialog of a card with an incoming arrow offers Context: None (the card text), Last exchange (the two cards before it) or Whole conversation (the cards of the path to this card, in order; for several incoming arrows, the oldest link; side branches and red strings left out). The text starts with "Conversation so far (N messages):", one `### <n>. <role>` heading per card (You, the agent of a reply card, Robot) and its quoted text, then `---` and the card text. The dialog shows the card count and a token estimate. The last choice is kept; a follow-up to the same agent starts on None. Replaces Include previous exchange. | P1 |
| H56 | Failed send rebound: a send to an agent that failed or stopped shows a main action next to Failed or Stopped in the card strip, and the same action in the finish toast. Reply when Herdr accepted the prompt (the agent got the text, field `delivered`, migration 0042): as Reply on a reply card (H24), from the sent card; the text of the follow-up card starts with "The previous send failed: <error>." or "The previous send was stopped.". Send when idle when the prompt was not accepted and the agent is blocked or working: the Send to agent dialog on the same agent, on When idle. Else Retry: the dialog on the same agent; a failed queued send whose agent is gone goes again in the queue with a forced start (H30); without a way to start the agent, the dialog on the default agent. A More actions menu offers the two other actions. Toko never sends again without a confirmation. | P1 |

Non-goals of this release:

- Typing into a terminal from Toko. The preview is read only; Show in Herdr is the path.
- Herdr named sessions other than the default session.
- Starting Herdr on a remote host.
- Windows: Toko does not find Herdr there, so the Herdr mode shows "Herdr not found".

### 7.11 Shift (SH1 à SH9)

In build (change `shift-planner`, mockup `docs/mockups/shift-e-planner.html` version 2, owner decisions of 2026-10-25). The Shift planner composes and shows a night or weekend plan: several agents, several machines, dependencies, and the gap between the plan and what really ran. It reuses the Herdr queue (H29/H30); it adds no new engine. The reference for the runs is `docs/runs-de-nuit.md`.

| ID | Requirement | Priority |
|---|---|---|
| SH1 | Shift view: a new view in Herdr mode (`Ctrl+Shift+S` or the sidebar entry under Herdr). Layout: a palette panel (280 px, collapsible) at the left, the timeline frame on the right. One swimlane per agent, grouped by host with collapsible headers. Time flows left to right and stretches without limit; scales Heures (96 px/h), Jour (40 px/h) and Semaine (12 px/h), with re-layout and compact one-line blocks at Semaine. A now line and dimmed past blocks. | P1 |
| SH2 | Palette in two zones, no agent list. CARTES: search, Board / Bibliothèque tabs, a "2×" badge on cards already planned. PRÊTES À PLACER: chips "card · agent". A click on a card opens an inline prepare row: an agent select (existing agents plus "Nouvel agent…") and an optional time; Prepare adds a chip to the pile. | P1 |
| SH3 | Placement: drag a card or a chip onto a lane; the block lands at the drop point, magnetized to the first free slot (5-minute snap, Alt for free). Two blocks of one lane never overlap. A drag moves a placed block. "Renvoyer à la pile" unplaces and restores the chip. A "Nouvel agent" chip shows a ghost lane with a dashed header; Toko creates the real agent at the first send, with forced start (H30). | P1 |
| SH4 | Projects and coloring: a chip drops only into its own agent's lane (the lane highlights during the drag, the others refuse). Block color = project = the card's board, a stable color from the surface palette. "Colorier par: Projet / État / Agent" switches the colors and the legend. The legend is a slim overlay at the bottom of the frame; a click on a project isolates it, a second click restores. | P1 |
| SH5 | Blocks: two lines by default (name + state icon, hours mono + duration), a third contextual line when there is something to say ("retenu par X", "2e essai"). Lane height 44-52 px. | P1 |
| SH6 | Dependencies: drag the dot at the right edge of a block onto another block. Solid arrow = hard (the downstream send waits for the upstream reply before starting), dashed = soft (order preference). Double-click toggles hard/soft. A conflict (downstream start before the upstream end, planned or real when `sentAt` and the duration are known) draws red rings on both blocks; conflicts do not block, they only show red. Arrows route through offset corridors with staggered anchors; hovering a block lights its arrows and fades the others. | P1 |
| SH7 | Hold with cascade: the block hover menu offers "Mettre en attente" and "Reprendre". Held = gray, hatched, pause icon; a held send does not enter the queue. Its dependents become "retenu" (link icon, tooltip "attend <X>, en attente"). Resuming the upstream wakes the chain. Hold is a human decision without a date, distinct from the parked-quota state of a later change. | P1 |
| SH8 | Rétrospection Plan / Réel / Les deux ("Les deux" by default): Réel shows every send that went through Toko at its real hours from `card_send` (waiting shows as running, manual "send now" included, no plan ghost for a manual execution). "Les deux" overlays the plan ghost under the real block. Period (hier, 7 jours), project and agent filters apply to both layers. A "Générer le rapport de cette période" button runs the night-report library robot on the visible period (hidden when robots are off). | P1 |
| SH9 | Cost windows layer: a built-in table of provider peak windows — DeepSeek 01:00-04:00 and 06:00-10:00 UTC on weekdays, the whole weekend off-peak; GLM 06:00-10:00 UTC every day — edited in code like the model list. When the layer is on, the peaks render as discreet background bands; while dragging, the ghost tints green off-peak and orange in a peak. An advice banner names one problem at a time (peak overlap first, then conflict) with a "Déplacer hors pic" action that moves the block to the next off-peak free slot of its lane. | P1 |

Scheduler behaviour: a planned send is a normal `card_send` row with `scheduleMode "planned"` and a planned window instead of a fixed time. When it reaches its planned start and its hard upstreams have replied, it behaves exactly like an "At a time" send (idle wait, forced start). Held sends do not enter the queue. The pile of the palette is the set of prepared sends with `scheduleMode "planned"` and `plannedStart NULL`.

Non-goals of this release:

- The quota ledger (park & wake at reset, account pooling).
- "Placer au mieux" auto-scheduling of the whole pile.
- A lane for OpenRouter model robots.
- Executions that never went through Toko.
- A headless pilot (`toko-watch` daemon) and RTC wake: the planner needs the app running.

### 7.12 Desktop widget (W1 to W8)

In build (change `desktop-widget`, owner sketch "Toko: Keep the fire on" of 2026-10-27). The owner sends cards to agents and works in other apps. The widget shows at a glance whether the agents work, whether an agent needs the owner, and how much work is left in the queues. An idle agent is lost capacity, so the widget invites the owner to feed it. The widget rewards the feeding and never punishes idle time.

| ID | Requirement | Priority |
|---|---|---|
| W1 | Widget mode: the main window becomes a small transparent window (240 x 150 px) that stays on top of the other windows. It shows the Toko stone mark and its fire. There is no second window: the Herdr poll and the notifications go on. Entry: the Widget mode button (flame icon) of the top bar, desktop only, or `Ctrl+Shift+W`. Exit: a click on the fire (not a drag), Escape, or Open Toko in the context menu. A right-click opens a context menu: Open Toko, the item of the badge, Feed from clipboard, Quiet fire, Move to bottom left, Quit Toko. Toko also exits the widget when a dialog must show (send request, missed sends, new agent request). The first time, the widget opens at the bottom left of the screen, above the taskbar. A drag moves the widget; Toko keeps this place, also after Toko opens again. On Linux, Toko runs on X11 (XWayland) unless `GDK_BACKEND` is set, because Wayland ignores the always-on-top and the window position. | P1 |
| W2 | Fire states: lit while at least one Herdr agent works; dying for 3 min after the last agent stops; out (an ember) after that. The fire is lit again at once when an agent starts. One flame for one working agent, two for two, three for three or more. | P1 |
| W3 | Badge on the front stone when an item needs the owner, with a glyph per kind so that color is not the only signal: failed send (X on red), blocked agent (! on amber), reply ready (check on green). Priority: failed, then blocked, then reply. A click on the badge opens Toko on the item: the send result, the card, or the blocked agent. | P1 |
| W4 | Feed the fire: drop text, a link or files on the widget, or Feed from clipboard in the context menu. Toko creates a card in the Inbox with this text (several files give one card with one path per line), and queues it When idle on the default agent, without a dialog. While a drag is over the widget, a label shows "Feed <agent> (n queued)", or "No agent available"; with no agent, the card stays in the Inbox. On drop, the fire flares. When a reply is ready, the fire throws a burst of sparks. | P1 |
| W5 | Woodpile at the left of the stones: one log for each queued send, up to 5 logs, then "+n". When a queued send starts, the top log rolls into the fire. | P1 |
| W6 | Fuel left: the time until the last queue is done, from the median run time of each agent kind over its last replied sends (10 min when there is no history). When less than 10 min of fuel is left, the last log pulses softly. | P1 |
| W7 | Tooltip of the widget: the counts ("2 working, 1 waiting for you, 3 queued"), the fuel left ("About 40 min of fuel", only when there is fuel), and the fire time today ("Fire time today: 5 h 20 min", the time when at least one agent worked). The fire time shows only in this tooltip. | P1 |
| W8 | Quiet fire and healthy engagement: Quiet fire (a checkbox in the context menu, kept after a restart) stops the flares, the pulses, the sparks and the rolling logs. The fire state and the badge still change. With reduced motion, the fire does not flicker, flare or roll a log. The last log has a dotted outline instead of the pulse. The state changes still show. No sound, no streak, no score. | P1 |

Non-goals of this release:

- The night fire and the morning note (they wait for the Shift planner).
- A second window or a tray icon.
- A choice of the target agent at drop time (the default agent only).
- The fire time outside the widget tooltip.
- An automatic entry into the widget when the window is minimized.

### 7.13 Mobile access (M1 to M7)

In build (change `mobile-access`, owner decisions of 2026-10-27). The owner uses Toko from the phone: in bed, or outdoors over the WireGuard VPN. The desktop Toko serves the phone page itself. There is no cloud service and no second app to install.

| ID | Requirement | Priority |
|---|---|---|
| M1 | Server: Settings > Mobile access has a switch (off by default), an address and a port (default 8765). The server listens on that address only. Empty address: the detected address of the default route; a Detect button fills it. A change of the address or the port starts the server again. The status line shows "Running at https://<address>:<port>", "Off" or a readable error: "This address is not on this computer. Is the VPN on?", "Port <n> is in use. Choose another port.", "This is not an IP address.". The server starts when Toko starts if the switch is on. | P1 |
| M2 | HTTPS: the server uses a certificate signed by a certificate authority (CA) of this Toko. The owner installs the CA on the phone once, from `https://<address>:<port>/ca.crt`. Then the phone trusts the page: offline use and Add to home screen work. A changed address is a new app on the phone, with its own cards that wait. | P1 |
| M3 | Pairing: Pair a phone shows a QR code with a one-time code that is valid for 2 minutes, the address as text, a countdown and the setup steps. The phone that scans it gets a device token (32 random bytes). The dialog closes when the phone is paired, and a toast says "Phone paired: <name>". Settings lists the paired phones with their name (editable), paired date and last seen time. Revoke (with a confirmation) removes the token at once. | P1 |
| M4 | Capture: the phone writes cards offline and pushes them when it can reach Toko. Each card keeps the id and the date of the phone, so a second push creates nothing. A card goes to the Inbox, or to its board when the phone adds it in the Boards tab (a board that is gone or archived: the Inbox). The card takes the next free place of the board. A card with an agent is also queued When idle on it, with that board. | P1 |
| M5 | Send: the phone lists the Herdr agents (name, kind, status, host and place, color, queued sends). A card sent from the phone is queued When idle on the agent, with the remembered templates of the agent and the reply footer: the same send as a drop on the widget fire. It shows in the Queue tab and can be cancelled on the desktop. | P1 |
| M6 | Conversations: the phone lists the conversations of the sends of the last 14 days (at most 50), in sections by board (the board of the newest send, "No board" last). Sections and conversations are newest first. The time of a conversation is the newest of its reply, its send and the last edit of its newest card. A conversation is the chain of cards linked by arrows on a board, from its first card to its newest card. A row shows "Working" while the agent of the newest send works, and "Needs you" when it is blocked. The phone shows the messages as bubbles, "Waiting for the reply" while a send waits, "<agent> is working" while the agent works, and "<agent> needs you. Answer it in Herdr." when it is blocked. A reply from the phone is a new card after the newest card, with a "follow-up" arrow, queued When idle on the agent of the conversation. | P1 |
| M7 | Boards: a Boards tab on the phone lists the boards that are not archived, in the order of the desktop sidebar, with the count of their cards that are not archived. A search field searches all the boards (the library search, archived cards excluded). A board shows its cards (title, excerpt, tags, status, time), with a search in the board and "Add card" (text and an optional agent, kept offline until the push). A tap on a card opens its conversation, with "Send to agent". The board list and the last boards stay readable offline. | P1 |

Security: the Rust server forwards only 9 actions (pair, capture, agents, send, threads, thread, reply, boards, cards) and checks the device token of each request. There is no SQL and no shell over the network. The tokens are in the local database, never in exports.

Non-goals of this release:

- Edit a desktop card on the phone.
- Images, voice notes or files from the phone.
- Push notifications in the phone page (ntfy already does it).
- Discovery on the network, more than one address at a time.
- The Context choice for a reply from the phone.

### 7.14 Card transfer (T1 to T4)

In build (change `card-transfer`, 2026-11-10). The owner runs Toko on two computers. A card written on one computer must go to the Toko of the other computer, with no restart and no cloud service.

| ID | Requirement | Priority |
|---|---|---|
| T1 | Send: the card menu has a Send to computer submenu with one row per SSH host of Settings > Herdr. No SSH host: one disabled row "Add an SSH host in Settings > Herdr". The menu acts on the selected cards when the menu card is in the selection, else on the menu card. Toko writes a cards file (the cards, their tags, comments, revisions, images, and the links between them) over SSH to `~/.cache/toko/herdr/inbox/` of the host. No live Herdr server is needed. A toast says "Card sent to <host>" or "<n> cards sent to <host>". | P1 |
| T2 | Outbox: when the host is not reachable, the send waits in the outbox and a toast says "<host> is not reachable. Toko sends the cards when it is back.". Toko tries again at start and every minute, with the current cards. A removed host or no card left drops the send. | P1 |
| T3 | Receive: each Toko reads its inbox at start, every 10 seconds and when the window gets focus. New cards go on the Inbox board, with a "Received from <computer>" line in the bell and the Cards received event of Settings > Notifications. A card with the same id and the same text is skipped. A card with the same id and another text arrives as a copy. Nothing local is overwritten or deleted. | P1 |
| T4 | File: Export cards... in the card menu saves a cards file (`toko-cards-<date>.json`). Import data reads it as a received file: new cards go on the Inbox board. | P2 |

Non-goals of this release:

- Discovery of the other computers on the network.
- A sync of the edits after the send.

## 8. UX layout

```
+----------------------------------------------------------------------------------+
| [<][>] [mark] TOKO  Board: api-refactor v  [search Ctrl+K]   [Saved] [Sun]       |
+------------+---------------------------------------------------+-----------------+
| + New card |                                                   | Inspector       |
| Boards  v  |   +-----------+    +-----------+                  | [Editor][Comm..]|
|  Inbox     |   | Card      |    | Card      |                  |  (TipTap)       |
|  api-ref   |   | 3 lines   |    | image     |                  |  Tags           |
|  ...       |   +-----------+    +-----------+                  |  Images  Links  |
| [filter]   |   +- Frame: Steps ----------------+               |  word n | Copy  |
| Tags    v  |   | [1] [2] [3]                   |               | [Comments]      |
|  refactor  |   +-------------------------------+               | [History]       |
|  review    |   +-------------------------------+   [minimap]     | [History]       |
| [filter]   |                                                     |  tree / diff    |
+------------+---------------------------------------------------+-----------------+
| Floating editors (small windows). Dialogs: Delete, Send to board, Link label.    |
| Image viewer full screen.                                                        |
+----------------------------------------------------------------------------------+
```

- Top bar: brand mark and TOKO wordmark, Back and Forward buttons, board switcher, search (`Ctrl+K`), save status, theme. The top bar has no Settings button: the Settings entry sits in the sidebar.
- Left sidebar: New card button, boards in their fixed order (drag and drop, or Move up and Move down in the board menu), an Archived boards popover with Restore, tags ordered by card count. Sections fold and stay folded after a reload. Show all appears after 8 items. A filter field appears from 10 boards or tags. The width changes with a drag or the arrow keys on its edge (180 to 360 px). Library and Settings buttons sit at the bottom of the sidebar. When Herdr is enabled, a Boards / Herdr switch sits at the top: the Herdr mode replaces the boards and tags lists with the Herdr hosts and their panes (7.10, H2).
- Library: a full page in the main area. While it shows, it replaces the app sidebar entirely: the sections sidebar of the same width holds the search (with a clear link), active-filter chips with Reset all, and foldable filter sections with distinct icons: Board, Tag and Status are multi-select (any of the selected values matches), Updated and Group by are single-choice. The fold state and the selected counts are shown per section. Rows are compact. A Back button in the header exits to the board.
- Center: canvas. Empty board state (C13). Right-click on the empty canvas: New card here, Tidy up.
- Settings: a full page in the main area. While it shows, it replaces the app sidebar entirely: the sections (General, Appearance, AI integration, Herdr, Data) sit in a sidebar of the same width (same drag handle), and a Back button in the header exits to the board. The AI integration section holds the OpenRouter key, base URL, default and cheap models, model list, global system prompt.
- Right: inspector, tabs Editor, Comments and History (see 6.1). The same panel serves the library view. Its width changes with a drag or the arrow keys on its edge (320 to 720 px).
- Floating editors above the canvas (C23). Dialogs above them: Delete, Send to board, Link label. The image viewer covers the screen.
- Context menu of a card: Edit, Focus mode, Duplicate, Copy, Status, Tag, Frame, Send to board, Copy to board, Merge, Morph into bot, Link cards (exactly two cards), Archive or Restore, Delete. When Herdr is enabled and one card is targeted: Send to agent, Run in terminal, New agent from card (after Send to board, before Merge).
- Board menu in the sidebar: Board settings, Rename, Move up, Move down, Archive.
- Context menu of a link: Arrow, Detective string, Add or Edit label, Color, Delete link.
- UI style: sober, professional (shadcn/ui). Light and dark themes. No emoji, no decoration.

### Keyboard shortcuts (P0 set)

| Key | Action |
|---|---|
| Double-click / `N` | New card |
| `Enter` | Edit selected card (opens the inspector) |
| `Esc` | Close editor, clear selection |
| `Ctrl+K` | Command palette and search |
| `Ctrl+L` | Library |
| `Ctrl+Shift+H` | Herdr mode of the sidebar (opens and closes) |
| `Ctrl+Shift+W` | Widget mode (desktop app; Escape or a click on the fire opens Toko again) |
| `Ctrl+,` | Settings page (opens and closes) |
| `F` | Focus mode |
| `Ctrl+D` | Duplicate |
| `G` | Frame from selection |
| `M` | Merge selection |
| `Ctrl+Shift+C` | Copy prompt |
| `Delete` / `Backspace` | Archive |
| `Shift+Delete` | Delete (asks: this board or everywhere) |
| `Shift+F10` / Menu key | Card menu of the selection |
| `Alt+Left` / `Alt+Right` | Back / Forward (mouse side buttons work too) |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / redo |

## 9. Data model

SQLite, one file per user. IDs are UUIDv7 (sortable by time). Dates are ISO 8601 UTC.

```
card
  id, kind (prompt | recipe), title, title_is_auto (bool),
  body_doc (json: TipTap document, source of truth),
  body_md (text: Markdown derived from body_doc, used for search, copy and send),
  status (draft | ready | sent | archived), color,
  created_at, updated_at, archived_at

card_image
  id, card_id, data_url, created_at

card_revision
  id, card_id, body_doc, body_md, title, source (manual | ai | restore),
  parent_id (nullable: the revision this one was based on), run_id (nullable), created_at

board
  id, name, is_inbox (bool), created_at, archived_at, viewport_x, viewport_y, zoom,
  sort_index (position in the sidebar)

placement
  id, board_id, card_id, frame_id (nullable), x, y, w, h (nullable), sort_index, collapsed
  unique (board_id, card_id)
  h null: the row height follows the measured heights of the cards.

frame
  id, board_id, title, x, y, w, h, color, collapsed, sort_mode, created_at

board_link
  id, board_id, from_card_id, to_card_id,
  style (arrow | detective), label, color (nullable: the color of the style), created_at

tag            id, name (unique), color, created_at, style (JSON), favorite, position
card_tag       card_id, tag_id

comment
  id, card_id, body, source (manual | ai), created_at

card_link
  id, from_card_id, to_card_id,
  relation (merged_from | derived_by_recipe | variant_of | copied_from), run_id, created_at

card_fts       FTS5 virtual table on card.title, card.body_md, tag names, comment bodies

card_send
  id, card_id, board_id (nullable: the board of the send), host_id, host_label,
  pane_id, agent (nullable: a plain terminal), pane_label, place_label (workspace / tab),
  sent_at, status (waiting | replied | stopped | failed | ran), create_reply_card (bool),
  before_text, reply_text, reply_card_id, replied_at, error
  No foreign key on card_id: the send log stays after a card delete, and an undo brings the card back with its sends.
```

Planned table, not in the schema yet: `run` (AI operations, with provider, model, tokens and cost). It comes with the AI release. The planned `send_log` table is delivered as `card_send` (migration 0029, Herdr sends, T6).

Rules:

- The app writes `body_doc` and `body_md` in the same transaction. `body_md` is never edited directly.
- Deleting a board removes its placements, frames and board links, never cards.
- A card with no placement stays in the library. The library filter "Unplaced" lists it.
- Deleting a card removes it everywhere and deletes its images, revisions, comments, links and placements. Undo restores all of them (the app keeps a snapshot of the card).
- Images are data URLs in the database. They follow the card delete and undo, Bring a copy, and the export and import.
- Schema changes use numbered SQL migrations from the first release: 0001 init, 0002 mvp, 0003 revision tree, 0004 board order, 0005 board links, 0006 card images, 0007 link label and color.
- The schema uses only SQL that is easy to port to PostgreSQL (UUID text keys, ISO dates, JSON columns). Only `card_fts` is SQLite-specific. See 10.4.

## 10. Recommended stack

### 10.1 Decision

| Layer | Choice | Reason |
|---|---|---|
| Desktop shell | Tauri 2 | Small binary (about 10 MB), low memory, native OS keychain, SQLite and global hotkeys through plugins. The frontend is a normal web app, so the same code can run in a browser for a later SaaS version. Tauri 2 also builds iOS and Android if mobile comes back. Delivered: app id `mg.toko`, binary `toko`, deb target. |
| UI | React 19, TypeScript, Vite | Largest ecosystem for canvas and editor components. You already use React and Next.js. No SSR is needed in the desktop app, so Vite, not Next.js. |
| Components | shadcn/ui, Tailwind CSS, cmdk (palette) | Sober look. cmdk gives the command palette. |
| Canvas | React Flow (`@xyflow/react`, MIT) | Cards are nodes with custom React content. Built-in pan, zoom, minimap, selection, parent nodes (frames), render of visible nodes only. |
| Editor | TipTap 3 (core and free extensions, MIT), `@tiptap/markdown` for Markdown export and import | Elegant rich text, bubble and slash menus, easy custom nodes later (for example a `{{input}}` placeholder chip in recipes, mentions of other cards). Collaboration is possible later through Yjs, which fits a SaaS version. |
| State | Zustand, plus a command stack for undo and redo | Small and explicit. TipTap keeps its own undo inside the editor. |
| Storage | SQLite through `tauri-plugin-sql`, FTS5 for search, behind a repository interface (10.4) | One local file (`~/.config/mg.toko/toko.db` on Linux), fast full-text search, easy backup. Delivered. |
| Secrets | `app_setting` table of the local database (owner decision, 2026-09-15; replaces the keychain plan) | Keys are provider prefixed (`openrouter.api_key`), never exported, and edited in the Settings AI tab. More providers add their own rows. |
| AI | One OpenAI-compatible client. Default base URL: OpenRouter (`https://openrouter.ai/api/v1`). Calls go through `tauri-plugin-http` (plain `fetch` in the browser build). Delivered: the client with streaming, the mock stays as the no-key fallback. | One key, many models, real cost per call. The same client works with OpenAI or Ollama by changing the base URL. No second adapter needed. |
| Tests | Vitest (logic and store actions), Playwright (e2e on the browser build with the in-memory repository) | Standard for this stack. The browser build makes e2e tests simple. Delivered: both are in place. |

### 10.2 Alternatives considered

| Option | Why not first choice |
|---|---|
| Electron | All TypeScript, mature. But 150 MB+ binary, high RAM, no mobile path. Good fallback if Rust blocks you. |
| Web app first | No global hotkey, no process launch for "send to agent", needs a backend and auth from day one. The architecture keeps this path open for later (10.4). |
| CodeMirror 6 | Fast plain-text editor with a good diff view. Replaced by TipTap for a more elegant look and richer features later. |
| Lexical, BlockNote | Lexical: good, but a smaller extension ecosystem. BlockNote: built on TipTap, more opinionated block UI, less control. |
| tldraw SDK | Excellent whiteboard. But a production license key is required, and it targets drawing, not structured cards. |
| Flutter | Good for mobile. But weak text editor and canvas ecosystem compared to React. |
| Excalidraw | Drawing tool. Cards with rich behavior are hard to add. |

### 10.3 Rust surface (keep it small)

The Rust side contains only: plugin setup, the one-time copy of the Prompt Forger data at the first launch (N8), keychain get and set (when the AI release needs it), launch of external commands (T3, T4), and later the MCP server.

Herdr commands (7.10):

- `herdr_exec(target, args, timeout_ms, job_id)`: runs one Herdr command on this computer (no shell) or on an SSH host (`ssh -o BatchMode=yes`, each argument quoted for a POSIX shell). It returns the exit code, stdout and stderr. A job id makes the run cancellable.
- `herdr_cancel(job_id)`: stops a running job, for example Stop waiting.
- `herdr_locate()`: finds the Herdr program in `PATH`, then in the usual install folders.
- `herdr_start_server(program)`: starts the Herdr server in the background on this computer (unix only).
All product logic stays in TypeScript.

### 10.4 Keep the SaaS path open

A web SaaS version is not planned, but it is possible. Three rules from the MVP keep the cost of this change low:

1. **Repository interface.** The UI and the domain logic call a TypeScript interface (`CardRepository`, `BoardRepository`, `SearchService`). The MVP has two implementations: SQLite through Tauri (the app) and in-memory (tests and browser dev mode). A SaaS version adds an HTTP implementation. No component calls `tauri-plugin-sql` directly.
2. **Platform interface.** Clipboard, keychain, global hotkey and external commands go through a small `platform` module. Each function has a Tauri implementation and a browser implementation (or "not available").
3. **Portable data.** UUIDv7 keys, ISO dates, JSON columns, numbered migrations (section 9). Search is behind `SearchService`: FTS5 on desktop, PostgreSQL full-text search on a server.

What a SaaS version adds later (not in scope now):

- A backend (for example Node with Hono or Fastify, PostgreSQL) and authentication.
- An `owner_id` (or `workspace_id`) column on `board`, `card` and `tag`, added by a migration.
- AI calls through the backend, so the API key stays on the server.
- Sync between desktop and web, if both versions stay.

Suggested folder structure:

```
src/
  domain/      types, rules (merge, tidy, links, lineage, revisions), no UI and no platform code
  data/        repository interfaces, sqlite adapter, memory adapter, migrations
  platform/    tauri and browser implementations (clipboard, files, storage)
  app/         store, actions, shortcuts, navigation
  features/    canvas, inspector, palette, library, shell, editor, focus, floating, merge, common
  ui/          shadcn components
src-tauri/     Rust shell, minimal
```

## 11. Non-functional requirements

| ID | Requirement |
|---|---|
| N1 | Cold start in less than 2 s on the dev machine. |
| N2 | Canvas stays at 60 fps with 500 cards on one board. |
| N3 | Search returns in less than 100 ms with 50,000 cards. |
| N4 | No data loss on crash: each change is written in less than 1 s. |
| N5 | No telemetry. Network calls only to the AI provider chosen by the user, to the SSH hosts that the user adds for Herdr, and to the ntfy server when the user turns on phone notifications (C26). |
| N6 | Linux first (Debian), then Windows and macOS. The frontend also runs in Chromium and Firefox (browser dev mode). |
| N7 | Accessibility: all actions have a keyboard path. Visible focus. Contrast AA. |
| N8 | All data stays in one folder: `~/.config/mg.toko/toko.db` on Linux, with the webview data in `~/.local/share/mg.toko`. At the first launch, the app copies the data of Prompt Forger once: `prompt-forger.db` with its `-wal` and `-shm` files, and the old webview data folder. It never moves or deletes: the old folders stay as a backup. A Rust integration test covers the copy. |

## 12. Release plan

| Release | Content | Status and rough effort |
|---|---|---|
| Spike (2 days) | Tauri 2 + React Flow + TipTap + SQLite FTS5 on Debian. Check: FTS5 is available in `tauri-plugin-sql`, 500 nodes at 60 fps, TipTap inside the inspector, Markdown round trip with `@tiptap/markdown`, same app runs in a browser with the memory adapter. | Done |
| v0.1 MVP (no AI) | All P0 items of v0.1, as shown in `docs/mockups/`: boards, cards, frames, tags, comments, status, TipTap editor, focus mode, semantic zoom, multi-selection toolbar, palette search with preview, library view with bulk actions, merge dialog (concatenation), revisions, toasts, copy as Markdown, undo and redo, export and import, autosave. | Done (2026-09-13) |
| Feedback round (app 0.2.x) | The changes in v0.5: board links, card images and image viewer, delete dialog, send and copy to board, fixed board order, tidy up, two-level semantic zoom, real card heights in the grid, shared badge, floating editors, library panel with editor, back and forward, sidebar sections and filter, rename to Toko with the data copy. | Done (2026-09-14) |
| AI | Robot dock, system prompts, groups, morph, runtime tweaks and the OpenRouter client (delivered: section 7.8). Next: AI merge, variants, explain intent, preview with diff, runs view. | Mock and OpenRouter delivered (2026-09-15) |
| Organize and send | Global hotkey, removal of `sent` and `archived` placements, send log, backups. | Not started (1 to 2 weeks) |
| Agents and insight | Send to Herdr agents and terminals (section 7.10). Next: send to Claude Code, MCP server, semantic search, pattern detection and skill suggestion. | Herdr in build (2026-10-19), the rest not started |
| Later (to decide) | Voice capture, web SaaS version, mobile app. | TBD |

## 13. Success metrics (personal use)

- More than 80 % of prompts sent to agents go through Toko after 1 month.
- At least 10 recipes in regular use after 2 months.
- Median time to find an old prompt: less than 5 s.

## 14. Risks

| Risk | Mitigation |
|---|---|
| FTS5 not compiled in the SQLite of the plugin. | Check in the spike. Fallback: `rusqlite` with the `bundled` feature and a small custom command. |
| Canvas performance with many cards. | Render visible nodes only, semantic zoom, Tidy up. |
| AI changes a prompt in an unwanted way. | Preview, diff, new card by default, revisions. |
| AI cost grows. | Cost estimate before the run, cheap model for small tasks, local model option. |
| Scope creep toward a full whiteboard. | Non-goals in section 3. No drawing tools. |
| Markdown export from TipTap loses some content (custom nodes, colors). | Allow only nodes with a Markdown form in v0.1. Test the round trip in the spike. Each future custom node defines its Markdown output. |
| TipTap Pro extensions are paid. | Use only MIT extensions. Check the license before adding an extension. |
| Many TipTap editors on the canvas are slow. | Cards on the canvas show a static preview (HTML rendered from `body_doc`). Only the inspector mounts an editor. |
| Direct Tauri calls spread in the UI and block a web version. | Repository and platform interfaces (10.4). A lint rule forbids `@tauri-apps/*` imports outside `src/platform` and `src/data`. |

## 15. Open questions

1. Recipes: plain placeholders only, or also variables asked at run time (for example `{{language}}`)? Decided (2026-09-13): only `{{input}}` and `{{inputs}}` in the AI release. Free variables can come later without breaking existing recipes.
2. Send to Claude Code: start a new session, or send to an open terminal session through Herdr only? Decision postponed (2026-09-13): send to agents is not in the MVP. The MVP keeps only copy to clipboard (T1).
3. SaaS: would the desktop app stay next to the web version (sync needed), or would the web version replace it? Decision postponed (2026-09-13): no choice before the agents and insight release. Section 10.4 keeps the "replace" and "sync" options open.
