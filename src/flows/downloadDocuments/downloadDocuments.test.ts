import { describe, expect, it } from "vitest";
import { findEntry } from "../../helpers/findEntry.js";
import type { Company } from "../search/index.js";
import { downloadInput, readStructuredContent } from "./downloadDocuments.js";

const entry = { court: "Berlin (Charlottenburg)", registerType: "HRB", registerNumber: "44343" };
const company = (fields: Partial<Company>): Company => ({
  name: "GASAG AG",
  seat: "Berlin",
  state: "Berlin",
  registration: "Amtsgericht Berlin (Charlottenburg) HRB 44343",
  ...entry,
  status: "aktuell",
  documents: ["AD", "SI"],
  history: [],
  branches: [],
  ...fields,
});

describe("downloadInput", () => {
  const input = { ...entry, directory: "downloads" };

  it("downloads both documents by default, and each one once", () => {
    expect(downloadInput.parse(input).documents).toEqual(["AD", "SI"]);
    expect(downloadInput.parse({ ...input, documents: ["SI", "SI"] }).documents).toEqual(["SI"]);
  });

  it("rejects other documents and invalid numbers", () => {
    expect(downloadInput.safeParse({ ...input, documents: ["CD"] }).success).toBe(false);
    expect(downloadInput.safeParse({ ...input, documents: [] }).success).toBe(false);
    expect(downloadInput.safeParse({ ...input, registerNumber: "HRB 1" }).success).toBe(false);
  });
});

describe("findEntry", () => {
  it("skips entries of other courts, types, and numbers", () => {
    const others = [{ court: "Bonn" }, { registerType: "HRA" }, { registerNumber: "443431" }];
    expect(findEntry([...others.map(company), company({})], entry)).toBe(3);
  });

  it("prefers the exact number, and otherwise ignores a suffix", () => {
    const suffixed = company({ registerNumber: "44343 B" });
    expect(findEntry([suffixed, company({})], entry)).toBe(1);
    expect(findEntry([suffixed], entry)).toBe(0);
    expect(findEntry([company({}), suffixed], { ...entry, registerNumber: "44343b" })).toBe(1);
  });

  it("throws unless exactly one entry matches", () => {
    expect(() => findEntry([], entry)).toThrow("has no entry");
    expect(() => findEntry([company({})], { ...entry, registerNumber: "44343 B" })).toThrow(
      "has no entry",
    );
    expect(() => findEntry([company({}), company({})], entry)).toThrow("Several entries");
  });
});

describe("readStructuredContent", () => {
  it("names the file that it can't read", async () => {
    await expect(readStructuredContent("package.json")).rejects.toThrow(
      "Couldn't read package.json",
    );
  });
});
