import { describe, expect, it } from "vitest";
import { downloadFiledInput, listInput } from "./filedDocuments.js";
import { closedFolders, documentsInside, type TreeNode } from "./tree.js";

const node = (key: string, title: string, details: Partial<TreeNode> = {}): TreeNode => ({
  key,
  title,
  isDocument: false,
  isClosed: false,
  ...details,
});
const document = { isDocument: true };
const nodes = [
  node("0", "Dokumente zum Rechtsträger"),
  node("0_0", "Dokumente zur Registernummer"),
  node("0_0_0", "Musterprotokoll"),
  node("0_0_1", "Liste der Gesellschafter"),
  node("0_0_1_0", "Liste 2022", document),
  node("0_0_1_1", "Liste 2022", document),
  node("0_0_1_2", "Liste 2021", document),
  node("0_0_10", "Anzeige nach Eingang", { isClosed: true }),
  node("0_1", "Vom Amtsgericht Essen übernommene Dokumente"),
  node("0_1_0", "Liste 2022", document),
];

describe("documentsInside", () => {
  it("returns the documents with their folders, and counts equal titles", () => {
    const folders = ["Dokumente zur Registernummer", "Liste der Gesellschafter"];
    expect(documentsInside(nodes, "0_0")).toEqual([
      { key: "0_0_1_0", title: "Liste 2022", folders, occurrence: 1 },
      { key: "0_0_1_1", title: "Liste 2022", folders, occurrence: 2 },
      { key: "0_0_1_2", title: "Liste 2021", folders, occurrence: 1 },
    ]);
  });

  it("keeps folders apart whose keys start the same", () => {
    const similar = [...nodes, node("0_0_10_0", "Other", document)];
    expect(documentsInside(similar, "0_0_1")).toHaveLength(3);
    expect(documentsInside(similar, "0")).toHaveLength(5);
  });
});

describe("closedFolders", () => {
  it("returns the paths of closed folders, without empty ones", () => {
    expect(closedFolders(nodes)).toEqual([
      ["Dokumente zur Registernummer", "Anzeige nach Eingang"],
    ]);
  });
});

describe("input", () => {
  const entry = { court: "Berlin (Charlottenburg)", registerType: "HRB", registerNumber: "1" };

  it("lists the entry's own documents by default", () => {
    expect(listInput.parse(entry).folder).toEqual(["Dokumente zur Registernummer"]);
  });

  it("needs a document to download, with its folders", () => {
    const parse = (documents: unknown) =>
      downloadFiledInput.safeParse({ ...entry, directory: "downloads", documents }).success;
    expect(parse([{ title: "Liste 2022", folders: ["A"] }])).toBe(true);
    expect(parse([{ title: "Liste 2022", folders: [] }])).toBe(false);
    expect(parse([])).toBe(false);
  });
});
