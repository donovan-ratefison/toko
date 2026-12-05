import { expect, it } from "vitest";
import { toFtsQuery } from "./fts";

it("toFtsQuery builds a prefix query, doubles inner quotes and is null for an empty query", () => {
  const cases: [string, string | null][] = [
    ["  invoice   login  ", `"invoice"* "login"*`],
    [`a"b`, `"a""b"*`],
    [`say "hi"`, `"say"* """hi"""*`],
    ["   ", null],
  ];
  expect(cases.map(([query]) => [query, toFtsQuery(query)])).toEqual(cases);
});
