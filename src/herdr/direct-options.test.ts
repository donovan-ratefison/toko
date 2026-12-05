// Tests of the run options of a direct send (change toko-el-parity lot I).
import { describe, expect, it } from "vitest";
import { checkExtra, dangerOf, joinOptions, parseExtra, splitOptions, validModel } from "@/herdr/direct-options";

describe("direct run options", () => {
  it("joins the model, the presets in their order and the extra arguments, and splits them back", () => {
    const options = { model: "opus", presets: ["High effort", "Plan"], extra: ["--add-dir", "~/x"] };
    const args = joinOptions("claude", options);
    expect(args).toEqual(["--model", "opus", "--permission-mode", "plan", "--effort", "high", "--add-dir", "~/x"]);
    expect(splitOptions("claude", args)).toEqual({ model: "opus", presets: ["Plan", "High effort"], extra: ["--add-dir", "~/x"] });
    const pi = { model: null, presets: ["Read-only tools", "No context files"], extra: [] };
    expect(splitOptions("pi", joinOptions("pi", pi))).toEqual(pi);
    expect(joinOptions("pi", { model: null, presets: ["Plan"], extra: [] })).toEqual([]);
  });

  it("reads one Permissions preset only: Plan and Accept edits have the same option", () => {
    expect(splitOptions("claude", ["--permission-mode", "acceptEdits"]).presets).toEqual(["Accept edits"]);
    expect(splitOptions("claude", ["--permission-mode", "plan"]).presets).toEqual(["Plan"]);
    expect(splitOptions("claude", []).presets).toEqual([]);
  });

  it("refuses the options of Toko, also as OPTION=VALUE, an empty argument and a newline", () => {
    expect(checkExtra("claude", ["--add-dir", "~/x"])).toBeNull();
    expect(checkExtra("claude", ["--model", "opus"])).toBe("Toko sets --model itself: use the Model choice.");
    expect(checkExtra("pi", ["--resume=x"])).toBe("Toko sets --resume itself.");
    expect(checkExtra("claude", ["-p"])).toBe("Toko sets -p itself.");
    expect(checkExtra("claude", [""])).toBe("An extra argument is empty.");
    expect(checkExtra("claude", ["a\nb"])).toBe("An extra argument contains a newline.");
    expect(parseExtra("  --add-dir   ~/x ")).toEqual(["--add-dir", "~/x"]);
  });

  it("checks a model name", () => {
    expect(validModel("claude-opus-4.5")).toBe(true);
    expect(validModel("openai/gpt-5:high")).toBe(true);
    expect(validModel("--model")).toBe(false);
    expect(validModel("two words")).toBe(false);
    expect(validModel("")).toBe(false);
  });

  it("finds the danger preset in the run options", () => {
    expect(dangerOf("claude", ["--model", "opus", "--dangerously-skip-permissions"])?.label).toBe("Skip all");
    expect(dangerOf("claude", ["--permission-mode", "plan"])).toBeNull();
    expect(dangerOf("pi", ["--dangerously-skip-permissions"])).toBeNull();
  });
});
