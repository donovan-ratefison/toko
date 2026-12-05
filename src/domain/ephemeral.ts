// The ephemeral daily board: the system inbox board, named Default (change ephemeral-board).
// At the first start of the day its cards are detached; they stay in the library.
import { ValidationError } from "@/domain/errors";

export const EPHEMERAL_BOARD_NAME = "Default";

export const EPHEMERAL_NAME_TAKEN = `"${EPHEMERAL_BOARD_NAME}" is reserved`;

/** The name of the ephemeral board cannot be taken by another board, whatever the casing. */
export function assertEphemeralNameFree(name: string): void {
  if (name.trim().toLowerCase() === EPHEMERAL_BOARD_NAME.toLowerCase()) throw new ValidationError(EPHEMERAL_NAME_TAKEN);
}
