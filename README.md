<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/toko-logo-dark.svg">
    <img src="docs/brand/toko-logo-light.svg" alt="Toko: three hearth stones with a fire, and the word TOKO" width="420">
  </picture>
</p>

<p align="center">
  <b>Capture ideas on a board. Send them to your coding agents.</b><br>
  The original Toko, for the desktop. Prefer Emacs? Try <a href="https://github.com/donovan-ratefison/toko.el">toko.el</a>.<br>
  <a href="https://donovan-ratefison.github.io/toko/">Website</a>
</p>

<p align="center">
  <a href="https://github.com/donovan-ratefison/toko/releases/latest"><img src="https://img.shields.io/github/v/release/donovan-ratefison/toko?color=C4602F" alt="Latest release"></a>
  <a href="https://github.com/donovan-ratefison/toko/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/donovan-ratefison/toko/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-C4602F" alt="License: AGPL-3.0-or-later"></a>
  <img src="https://img.shields.io/badge/desktop-Tauri%202-C4602F" alt="Desktop: Tauri 2">
  <img src="https://img.shields.io/badge/agents-any%20CLI%20coding%20agent-C4602F" alt="Agents: any CLI coding agent">
  <a href="https://github.com/donovan-ratefison/toko.el"><img src="https://img.shields.io/badge/Emacs%20port-toko.el-C4602F" alt="Emacs port: toko.el"></a>
</p>

## What Toko is

Toko is a board where you capture ideas, notes and prompts. One note is one card. Capture fast: double-click the board, press `Ctrl+Shift+N` from any page, drop text on the desktop widget, or write from your phone. Then arrange the cards, link them and group them in frames.

When a note is ready to act on, send it to a coding agent. The agent works in its project folder, and its answer comes back as a card linked to your note. The board keeps the whole path of your work: the idea, the prompt, the answer and the next step.

Toko works with the CLI coding agents, not with one vendor:

- **Direct agents**: Toko runs Claude Code or pi itself, with no other tool.
- **[Herdr](https://herdr.dev)**: Toko sends cards to the agents of your terminals, on this computer or on SSH hosts. It works with Herdr 2 (`hc`, herdr-core and the Herdr app) and with Herdr 1. Herdr runs Claude Code, pi, omp, Codex, OpenCode, Gemini, Amp and more.

All data stays on your computer, in a local SQLite database. The app works offline.

## See it

The videos use mock data. Click a video to open it in full size (MP4).

**Send a card to an agent.** Show output streams the tool uses and the answer. The answer comes back as a reply card, with the model, the time, the tokens and the cost.

<p align="center"><a href="docs/showcase/send-to-agent.mp4"><img src="docs/showcase/send-to-agent.gif" alt="A card goes to a coding agent; its answer streams, then shows as a reply card linked to the card" width="900"></a></p>

**Talk with your agents in Threads.** Each agent conversation is a chat. Reply with Enter: the agent continues the same session.

<p align="center"><a href="docs/showcase/threads.mp4"><img src="docs/showcase/threads.gif" alt="The Threads view: a reply to the agent, then its answer streams in" width="900"></a></p>

**Capture on a board.** Double-click to create a card. Select cards and press `g` to group them in a frame.

<p align="center"><a href="docs/showcase/board.mp4"><img src="docs/showcase/board.gif" alt="A new card on the board, then four cards grouped in a frame" width="900"></a></p>

**Find any note.** Full text search on all the boards and the library, with a preview.

<p align="center"><a href="docs/showcase/search.mp4"><img src="docs/showcase/search.gif" alt="The search palette finds the cards with the word review on two boards" width="900"></a></p>

## Features

**Capture**

- Rich text cards (Markdown in and out), images, links with labels, frames with an automatic grid.
- Quick note from any page, a desktop widget that takes dropped text and files, and a phone page that works offline.
- Full text search on every board, a revision history for each card, undo and redo of every change.

**Agents**

- Send a card now, at a time, or when the agent is idle. Each agent has a queue.
- Live output, then a reply card with its status (done, needs input, failed) and the choices of the agent as buttons.
- Threads: each agent conversation as a chat. Reply, fork, or export it as Markdown or Org.
- Notifications on the desktop and on your phone (ntfy) when an agent finishes or needs you.

**Optional**

- Robots: AI prompts with a face that run on selected cards, with your OpenRouter key.
- Mods: change the board, the look or the cards with plain web files. See the gallery: https://donovan-ratefison.github.io/toko/#mods
- Shift planner (with Herdr): plan agent sends on a timeline, with dependencies.

A new install starts with the optional features off. Turn them on in **Settings > Features**. See [docs/features.md](docs/features.md) for the full list.

## Install

Download a package from the [website](https://donovan-ratefison.github.io/toko/#download) or the [releases page](https://github.com/donovan-ratefison/toko/releases). Each release has `SHA256SUMS.txt`.

| System | Packages |
|---|---|
| Linux x64 and arm64 | `.deb`, `.rpm`, AppImage |
| macOS (Apple Silicon and Intel) | `.dmg` (universal) |
| Windows x64 | `.exe` installer, `.msi` |

```sh
sudo apt install ./Toko_<version>_amd64.deb
```

Toko is developed and tested on Linux (Debian, KDE Wayland). The macOS and Windows packages are built but not tested, and not signed: the system shows a warning at the first start.

To build from source, read [CONTRIBUTING.md](CONTRIBUTING.md).

## Data and privacy

- The database is `~/.config/mg.toko/toko.db`. Toko copies it to `backups/` once a day and keeps 7 copies. **Settings > Export all data** saves a JSON file.
- Only the optional parts use the network: the robots call OpenRouter, Herdr uses your SSH hosts, and mobile access serves a page on the address that you set.
- The OpenRouter key goes to the system keyring when there is one, and never into an export.

See [docs/features.md](docs/features.md#privacy-and-security) for the details and [SECURITY.md](SECURITY.md) for the security model.

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

Toko is free software, licensed under the GNU Affero General Public License, version 3 or (at your option) any later version (AGPL-3.0-or-later). See [LICENSE](LICENSE).
