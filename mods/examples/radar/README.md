# Radar

A window mod: a round sonar of 300 by 300 pixels, on top of your other apps.

- Each agent is a dot. Its angle comes from its name, so it keeps its place.
- The distance from the center shows the state: `working` (green) near the center, `blocked` (red), `done` (teal), `idle` (gray) at the edge.
- Each state change (`agent.state`) sends a ping from the dot.
- Needs: `read` (the action `agents` and the events).
- Uses `toko.agents.watch` for the live agents, and `toko.canvas` of `/_sdk/ui.js` for the canvas size and the drawing loop.
