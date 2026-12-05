export class NotFoundError extends Error {
  constructor(entity: "card" | "board" | "board group" | "placement" | "timeblock type" | "card send" | "card time" | "card stack" | "card send dependency", id: string) {
    super(`${entity} not found: ${id}`);
    this.name = "NotFoundError";
  }
}

export class PlacementExistsError extends Error {
  constructor(boardId: string, cardId: string) {
    super(`placement already exists: board ${boardId}, card ${cardId}`);
    this.name = "PlacementExistsError";
  }
}

export class TagExistsError extends Error {
  constructor(name: string) {
    super(`tag already exists: ${name}`);
    this.name = "TagExistsError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
