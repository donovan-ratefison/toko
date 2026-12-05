// Prompt templates (change herdr-round-3, R10): composition, variables, remembered choice.
import { describe, expect, it } from "vitest";
import type { HerdrPane, PromptTemplate } from "@/domain/herdr";
import { applyTemplates, composePrompt, liveChoice, sentMessage, templateChoiceKey, templateVars } from "./templates";

const VARS = { agent: "impl-ui", folder: "/home/me/dev/toko", date: "2026-10-19" };

const PANE: HerdrPane = { id: "w1:p2", workspaceId: "w1", tabId: "w1:t1", agent: "pi", label: "impl-ui", status: "idle", cwd: "/home/me/dev/toko", title: "", stateChangeSeq: 1, session: null };

const TEMPLATES: PromptTemplate[] = [
  { id: "h1", kind: "header", name: "Plan only", text: "Make a plan for {{agent}}." },
  { id: "f1", kind: "footer", name: "Report", text: "End with a report." },
];

describe("prompt templates", () => {
  it("composePrompt: header, blank line, text, blank line, footer; a missing or empty part is left out", () => {
    expect(composePrompt({ header: "Plan first.", text: "Fix the total", footer: "Run the tests.", vars: VARS })).toBe(
      "Plan first.\n\nFix the total\n\nRun the tests.",
    );
    expect(composePrompt({ text: "Fix the total", vars: VARS })).toBe("Fix the total");
    expect(composePrompt({ header: "Plan first.", text: "Fix the total", footer: null, vars: VARS })).toBe("Plan first.\n\nFix the total");
    expect(composePrompt({ header: "  ", text: "Fix the total", footer: "Run the tests.", vars: VARS })).toBe("Fix the total\n\nRun the tests.");
  });

  it("composePrompt: replaces the variables in the templates only; an unknown variable stays as typed", () => {
    const text = composePrompt({
      header: "Work in {{folder}} as {{ agent }}, today {{date}}.",
      text: "Keep {{agent}} here",
      footer: "Ask {{owner}} with $& in {{folder}}.",
      vars: VARS,
    });
    expect(text).toBe(
      "Work in /home/me/dev/toko as impl-ui, today 2026-10-19.\n\nKeep {{agent}} here\n\nAsk {{owner}} with $& in /home/me/dev/toko.",
    );
  });

  it("templateVars and templateChoiceKey use the pane name and folder", () => {
    expect(templateVars(PANE, new Date(2026, 9, 19, 23, 30))).toEqual(VARS);
    expect(templateChoiceKey("local", PANE)).toBe("local|impl-ui");
  });

  it("liveChoice: a template that no longer exists, or of the other kind, is None", () => {
    expect(liveChoice({ header: "h1", footer: "gone" }, TEMPLATES)).toEqual({ header: "h1", footer: null });
    expect(liveChoice({ header: "f1", footer: "h1" }, TEMPLATES)).toEqual({ header: null, footer: null });
    expect(liveChoice(undefined, TEMPLATES)).toEqual({ header: null, footer: null });
  });

  it("applyTemplates gives the text and the names; sentMessage names them", () => {
    const both = applyTemplates(TEMPLATES, { header: "h1", footer: "f1" }, "Fix the total", VARS);
    expect(both).toEqual({ text: "Make a plan for impl-ui.\n\nFix the total\n\nEnd with a report.", names: ["Plan only", "Report"] });
    expect(sentMessage("impl-ui", both.names)).toBe("Sent to impl-ui with Plan only and Report.");
    const footer = applyTemplates(TEMPLATES, { header: null, footer: "f1" }, "Fix the total", VARS);
    expect(sentMessage("impl-ui", footer.names)).toBe("Sent to impl-ui with Report.");
    expect(sentMessage("impl-ui", [])).toBe("Sent to impl-ui.");
  });
});
