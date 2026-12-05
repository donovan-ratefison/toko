# Contributing to Toko

Thank you for your help. This file tells you how to set up the project, test a change and send it.

The project lives on GitHub: https://github.com/donovan-ratefison/toko.

## Set up

Requirements:

- Node.js 22 and pnpm
- Rust (stable) and the [Tauri 2 system dependencies](https://tauri.app/start/prerequisites/). On Debian: `libwebkit2gtk-4.1-dev`.

Commands:

| Command | Action |
| --- | --- |
| `make install` | Install the JavaScript dependencies. |
| `make dev` | Start the browser build with an in-memory database, on http://localhost:1420. |
| `make app` | Start the desktop app in dev mode, with SQLite. |
| `make build` | Build the desktop package (`.deb`). |
| `make check` | Run the type check, ESLint, Vitest and the Rust tests. |
| `pnpm exec playwright test` | Run the end-to-end tests. |
| `make showcase` | Record the videos of the README with mock data, in `docs/showcase` (needs ffmpeg). |

The end-to-end tests use the browser build with the memory adapter, on port 1430. Playwright starts this server itself.

## Tech stack

| Part | Tools |
| --- | --- |
| Desktop shell | Tauri 2 (Rust) |
| Interface | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Board | React Flow (`@xyflow/react`) |
| Editor | TipTap 3 |
| State | Zustand, with a command stack for undo and redo |
| Data | SQLite with FTS5 (`tauri-plugin-sql`) |
| Tests | Vitest, Playwright, Rust integration tests |

## Project layout

| Folder | Content |
| --- | --- |
| `src/domain` | Types and pure rules: layout, search query, revisions, transfer |
| `src/data` | Repositories: SQLite adapter, memory adapter, shared contract tests, migrations |
| `src/app` | Zustand store, actions and keyboard shortcuts |
| `src/ai` | AI providers (OpenRouter and mock), prompt composition, model list |
| `src/features` | Screens: canvas, inspector, library, editor, robots, shift planner, settings, shell and more |
| `src/ui` | shadcn/ui components |
| `src/platform` | Clipboard, files and local storage |
| `src-tauri` | Tauri shell, migrations list and Rust tests |
| `tests/e2e` | Playwright specs |
| `docs` | Product requirements (`PRD.md`), the full feature list (`features.md`), the mods guide (`mods.md`), known bugs, brand files and mockups |
| `mods` | The mod SDK (`sdk`), the template of New mod (`template`) and the example mods (`examples`) |

## Test rules

- `make check` must pass before you send a change.
- The data layer has two adapters: `src/data/sqlite` and `src/data/memory`. Both pass the same contract tests in `src/data/contract`.
- A data change must update both adapters and the contract tests.
- A change to the interface must update the end-to-end specs in `tests/e2e`.

## Migrations

- Migrations are SQL files in `src/data/migrations`. `src-tauri/src/lib.rs` lists them.
- Never edit a released migration. Add a new file with the next number.
- Number 0011 does not exist. That number was never released, so the list skips it. Do not reuse it.

## Product reference

`docs/PRD.md` is the product reference. Update it when a change alters the product.

## Commits

- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`.
- Make one commit per finished change.
- The message tells the result that the user sees, for example `fix: the card link preview stays open under the pointer`.

## Report a bug

1. Look at [docs/known-bugs.md](docs/known-bugs.md) and the open issues first.
2. Open an issue on GitHub: https://github.com/donovan-ratefison/toko/issues/new/choose.
3. Choose the "Bug" template. Give the version, your system, the steps, the expected result and the actual result.

For a security problem, do not open a public issue. Read [SECURITY.md](SECURITY.md).

## Pull request checklist

- [ ] `make check` passes.
- [ ] The end-to-end specs are updated for each interface change.
- [ ] A data change updates both adapters and the contract tests.
- [ ] A schema change adds a new migration. No released migration is edited.
- [ ] Commit messages follow Conventional Commits.
- [ ] `CHANGELOG.md` is not edited. The release step generates it from the commits.

## Style

- User texts and docs are in English, in short and clear sentences.
- Follow the conventions of the files next to your change.
- Keep the change small. Do not add a dependency without a reason.

## License

By contributing, you agree that your contribution is licensed under the GNU Affero General Public License, version 3 or later (AGPL-3.0-or-later). See [LICENSE](LICENSE).
