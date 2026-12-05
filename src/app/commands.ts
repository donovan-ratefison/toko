export interface Command {
  label: string;
  run(): Promise<void>;
  undo(): Promise<void>;
}

export interface CommandStack {
  execute(command: Command): Promise<void>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  canUndo(): boolean;
  canRedo(): boolean;
}

export function createCommandStack(limit = 200): CommandStack {
  const undoList: Command[] = [];
  const redoList: Command[] = [];

  const dropOldestAboveLimit = () => {
    while (undoList.length > limit) {
      undoList.shift();
    }
  };

  return {
    async execute(command: Command): Promise<void> {
      await command.run();
      undoList.push(command);
      redoList.length = 0;
      dropOldestAboveLimit();
    },
    async undo(): Promise<void> {
      const command = undoList.pop();
      if (command === undefined) {
        return;
      }
      await command.undo();
      redoList.push(command);
    },
    async redo(): Promise<void> {
      const command = redoList.pop();
      if (command === undefined) {
        return;
      }
      await command.run();
      undoList.push(command);
      dropOldestAboveLimit();
    },
    canUndo: () => undoList.length > 0,
    canRedo: () => redoList.length > 0,
  };
}
