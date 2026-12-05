export interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}

// Beyond this cell count the LCS table gets too big: fall back to replace-all.
const MAX_LCS_CELLS = 250_000;

function lcsTable(before: string[], after: string[]): number[][] {
  const table: number[][] = [];
  for (let i = 0; i <= before.length; i += 1) {
    table.push(new Array<number>(after.length + 1).fill(0));
  }
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      table[i][j] = before[i] === after[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  return table;
}

export function diffLines(before: string, after: string): DiffLine[] {
  const beforeLines = before.split("\n");
  const afterLines = after.split("\n");
  if (beforeLines.length * afterLines.length > MAX_LCS_CELLS) {
    return [
      ...beforeLines.map((text) => ({ kind: "removed" as const, text })),
      ...afterLines.map((text) => ({ kind: "added" as const, text })),
    ];
  }
  const table = lcsTable(beforeLines, afterLines);
  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < beforeLines.length || j < afterLines.length) {
    if (i < beforeLines.length && j < afterLines.length && beforeLines[i] === afterLines[j]) {
      diff.push({ kind: "same", text: beforeLines[i] });
      i += 1;
      j += 1;
    } else if (j >= afterLines.length || (i < beforeLines.length && table[i + 1][j] >= table[i][j + 1])) {
      diff.push({ kind: "removed", text: beforeLines[i] });
      i += 1;
    } else {
      diff.push({ kind: "added", text: afterLines[j] });
      j += 1;
    }
  }
  return diff;
}
