// @vitest-environment jsdom
// Tests for the search highlight component (React 19 act + createRoot).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import { Highlight } from "./highlight";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

function renderHighlight(text: string, words: string[]): void {
  act(() => {
    root.render(<Highlight text={text} words={words} />);
  });
}

describe("Highlight", () => {
  it("returns the text unchanged when no word matches", () => {
    renderHighlight("Refactor invoice service", ["board"]);
    expect(container.textContent).toBe("Refactor invoice service");
    expect(container.querySelectorAll("mark")).toHaveLength(0);
  });

  it("supports several words", () => {
    renderHighlight("Refactor invoice service", ["refactor", "service"]);
    expect(container.querySelectorAll("mark")).toHaveLength(2);
  });

  it("escapes regular expression characters", () => {
    renderHighlight("price (USD) is 1+1", ["(USD)", "1+1"]);
    const marks = Array.from(container.querySelectorAll("mark"));
    expect(marks).toHaveLength(2);
    expect(marks[0].textContent).toBe("(USD)");
    expect(marks[1].textContent).toBe("1+1");
  });
});
