import { readFile } from "node:fs/promises";
import { defineFlow } from "@rilexus/browser";
import { z } from "zod";
import {
  clickToDownload,
  entryFields,
  findDocumentLink,
  searchEntry,
} from "../../helpers/entry.js";
import type { Company } from "../search/index.js";
import { parseStructuredContent, type StructuredContent } from "./structuredContent.js";

const DOCUMENT_TITLES = { AD: "current extract", SI: "structured content" } as const;

export type DocumentCode = keyof typeof DOCUMENT_TITLES;
export const DOCUMENT_CODES = Object.keys(DOCUMENT_TITLES) as DocumentCode[];

export const downloadInput = z.strictObject({
  ...entryFields,
  documents: z
    .array(z.enum(DOCUMENT_CODES))
    .min(1)
    .default(DOCUMENT_CODES)
    .transform((codes) => [...new Set(codes)])
    .describe("AD (current extract, PDF), SI (structured content, XML), or both"),
  directory: z.string().min(1).describe("The folder to save the files in, created if needed"),
});

export type DownloadInput = z.input<typeof downloadInput>;

export interface DownloadResult {
  company: Company;
  /** The saved files, with their absolute paths. */
  files: { code: DocumentCode; path: string }[];
  /** The data from the SI file. Null if you didn't request it. */
  content: StructuredContent | null;
}

/**
 * Searches for one register entry, and downloads its current extract (AD) as a PDF, its structured
 * content (SI) as XML, or both. Checks that the entry offers them before it downloads anything, and
 * returns the data from the SI file.
 */
export const downloadDocuments = defineFlow({
  name: "download_documents",
  description:
    "Downloads the current extract (AD, PDF) and the structured content (SI, XML) of one entry in the German register portal (Handelsregister), and returns the data from the SI file, such as the address, capital, and managing directors.",
  input: downloadInput,
  run: async (page, input, { step }): Promise<DownloadResult> => {
    const { documents, directory, ...entry } = input;
    const { company, position } = await searchEntry(page, entry);
    const missing = documents.filter((code) => !company.documents.includes(code));
    if (missing.length > 0) {
      throw new Error(`The register doesn't offer ${missing.join(" or ")} for ${company.name}.`);
    }

    const files: DownloadResult["files"] = [];
    // One at a time, because Chrome has one download folder for all tabs.
    for (const code of documents) {
      const path = await step(`download the ${DOCUMENT_TITLES[code]} (${code})`, async () =>
        clickToDownload(page, await findDocumentLink(page, position, code), directory),
      );
      files.push({ code, path });
    }

    const structured = files.find(({ code }) => code === "SI");
    const content = structured
      ? await step("read the structured content", () => readStructuredContent(structured.path))
      : null;
    return { company, files, content };
  },
});

/** Reads a saved SI file. The error names the file, because it stays in the folder. */
export async function readStructuredContent(path: string): Promise<StructuredContent> {
  try {
    return parseStructuredContent(await readFile(path, "utf8"));
  } catch (cause) {
    throw new Error(`Couldn't read ${path}: ${(cause as Error).message}`, { cause });
  }
}
