# Confetti

An overlay mod. Its page is transparent and shows over the board.

- When an agent is done (`agent.done`), confetti flies from the two bottom corners for about 2 seconds.
- No burst when the system asks for reduced motion.
- Needs: `read` (for the event).
- Uses `toko.canvas` of `/_sdk/ui.js` for the canvas size and the drawing loop. The loop stops after each burst.
