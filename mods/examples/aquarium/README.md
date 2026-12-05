# Aquarium

A view mod. Each agent of Toko is a fish, in the color of the agent in Toko.

- `working`: the fish swims fast.
- `idle`, `done`, `unknown`: the fish swims slowly near the bottom.
- `blocked`: the fish glows red.
- Each finished agent (`agent.done`) drops a pearl. The tank keeps the last 40 pearls.
- Click a fish to see its name and state, and to open the chat panel of Toko on its agent.
- Needs: `read` (the action `agents`, the chat panel and the events).
- Uses `toko.agents.watch` and `colorHex` for the live agents and their colors, and `toko.canvas` of `/_sdk/ui.js` for the canvas size and the drawing loop.
