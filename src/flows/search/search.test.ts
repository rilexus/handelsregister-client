import { describe, expect, it } from "vitest";
import { searchInput } from "./search.js";

const messages = (input: unknown) =>
  searchInput.safeParse(input).error?.issues.map(({ message }) => message);

describe("searchInput", () => {
  it("trims text and fills in the defaults", () => {
    expect(searchInput.parse({ keywords: " GASAG AG " })).toEqual({
      keywords: "GASAG AG",
      keywordMatch: "all",
      similarKeywords: false,
      includeDeleted: false,
      branchesOnly: false,
    });
  });

  it.each([{}, { keywordMatch: "exactName" }, { includeDeleted: true }])(
    "rejects %j without a criterion",
    (input) => {
      expect(messages(input)).toEqual([
        "Set keywords, seat, registerType, registerNumber, or court.",
      ]);
    },
  );

  it("needs a register field to match any keyword", () => {
    const base = { keywords: "Sparkasse", keywordMatch: "any" };
    expect(messages(base)).toEqual([
      'With keywordMatch "any", set registerType, registerNumber, or court too.',
    ]);
    expect(messages({ ...base, registerType: "HRB" })).toBeUndefined();
  });

  it("rejects unknown fields and register types", () => {
    expect(searchInput.safeParse({ company: "GASAG AG" }).success).toBe(false);
    expect(searchInput.safeParse({ registerType: "XYZ" }).success).toBe(false);
  });
});
