# Agent view

A view mod: one card per agent of Toko, live. It is a start point: change it to make your own agent view.

- Each card shows the color, the name, the kind, the project and the state of the agent, and a badge with the count of its unread conversations.
- Click a card, or press Enter on it, to open the chat panel of Toko on this agent.
- Right-click a card, or press the Menu key, for the menu: **Open chat** and **Terminate agent**.
- **Group by project** in the header puts the cards under the name of their project. The mod saves this setting.
- Needs: `read` (agents, conversations, chat panel), `write` (Terminate agent).

Where to change what:

- `main.js`, function `card`: the content of one card.
- `main.js`, function `showMenu`: the items of the menu.
- `style.css`: the size of the cards and the look of each state.
- `mock.json`: the sample data of the mock mode (open the mod outside Toko, see "Mock mode" in `AGENTS.md`).

The guide is `AGENTS.md` in this folder. Its section "Recipes" has more short examples.
