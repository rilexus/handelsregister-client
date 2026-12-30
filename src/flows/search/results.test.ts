import { describe, expect, it } from "vitest";
import { parseResults, type ResultRow, type ResultsPage, SearchError } from "./results.js";

const row: ResultRow = {
  state: "Berlin",
  registration: "Amtsgericht Berlin (Charlottenburg) HRB 108908",
  cells: ["GASAG Solution Plus GmbH", "Berlin", "aktuell"],
  documents: ["AD", "CD"],
  history: [["1.) Geo-En Energy Technologies GmbH", "1.) Berlin"]],
  branches: [["GASAG Solution Plus GmbH", "Essen", "aktuell"]],
};
const page = (content: Partial<ResultsPage>): ResultsPage => ({
  errors: [],
  count: "1-1 von 1 Treffer",
  rows: [row],
  ...content,
});

describe("parseResults", () => {
  it("reads entries", () => {
    expect(parseResults(page({}))).toEqual({
      total: 1,
      companies: [
        {
          name: "GASAG Solution Plus GmbH",
          seat: "Berlin",
          state: "Berlin",
          registration: "Amtsgericht Berlin (Charlottenburg) HRB 108908",
          court: "Berlin (Charlottenburg)",
          registerType: "HRB",
          registerNumber: "108908",
          status: "aktuell",
          documents: ["AD", "CD"],
          history: [{ name: "Geo-En Energy Technologies GmbH", seat: "Berlin" }],
          branches: [{ name: "GASAG Solution Plus GmbH", seat: "Essen", status: "aktuell" }],
        },
      ],
    });
  });

  it("keeps an entry whose registration has an unknown format", () => {
    const [company] = parseResults(page({ rows: [{ ...row, registration: "Other 1" }] })).companies;
    expect(company).toMatchObject({ registration: "Other 1", court: null, registerNumber: null });
  });

  it("returns an empty list when nothing matches", () => {
    expect(parseResults(page({ count: "0-0 von 0 Treffer", rows: [] }))).toEqual({
      total: 0,
      companies: [],
    });
  });

  it("throws the site's message for a rejected search", () => {
    expect(() => parseResults(page({ errors: ["Fehler"], count: null, rows: [] }))).toThrow(
      SearchError,
    );
  });

  it("throws for an unknown page", () => {
    expect(() => parseResults(page({ count: null }))).toThrow("unknown format");
    expect(() => parseResults(page({ rows: [] }))).toThrow("unknown format");
  });
});
