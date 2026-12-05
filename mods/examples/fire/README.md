# Keep the fire on

A view mod. A fire burns in place of the board.

- Each finished agent (`agent.done`) and each new card on the open board (`card.created`) adds a log. The fire grows and sparks fly.
- With no activity, the fire goes down slowly, to embers in about 4 minutes.
- The count of logs shows at the top left.
- Palette command: **Keep the fire on: Add a log**.
- Needs: `read` (for the events).
- Uses `toko.canvas` of `/_sdk/ui.js` for the canvas size and the drawing loop.
