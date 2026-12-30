import { readFile } from "node:fs/promises";
import { defineFlow, type Page } from "@rilexus/browser";
import { z } from "zod";
import { clickWhenStill, waitUntilIdle } from "../../helpers/page.js";
import { type Company, REGISTER_TYPES, search } from "../search/index.js";
import { digitsOf, findEntry } from "./findEntry.js";
import { parseStructuredContent, type StructuredContent } from "./structuredContent.js";

const DOCUMENT_TITLES = { AD: "current extract", SI: "structured content" } as const;

export type DocumentCode = keyof typeof DOCUMENT_TITLES;
export const DOCUMENT_CODES = Object.keys(DOCUMENT_TITLES) as DocumentCode[];

/** The site showed an error instead of starting a download. */
export class DownloadError extends Error {
  override name = "DownloadError";
}

export const downloadInput = z.strictObject({
  court: z.string().trim().min(1).describe("Registergericht, such as Berlin (Charlottenburg)"),
  registerType: z.enum(REGISTER_TYPES).describe("Registerart"),
  registerNumber: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\s?[A-Za-z]+)?$/)
    .describe("Registernummer, such as 44343, or with a suffix, such as 1234 B"),
  documents: z
    .array(z.enum(DOCUMENT_CODES))
    .min(1)
    .default(DOCUMENT_CODES)
    .transform((codes) => [...new Set(codes)])
    .describe("AD (current extract, PDF), SI (structured content, XML), or both"),
  directory: z.string().min(1).describe("The folder to save the files in, created if needed"),
  includeDeleted: z.boolean().default(false).describe("Also find closed register sheets"),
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
    const { court, registerType, registerNumber, documents, directory, includeDeleted } = input;
    const { companies } = await search(page, {
      court,
      registerType,
      registerNumber: digitsOf(registerNumber),
      includeDeleted,
    });

    const position = findEntry(companies, input);
    const company = companies[position] as Company;
    const missing = documents.filter((code) => !company.documents.includes(code));
    if (missing.length > 0) {
      throw new Error(`The register doesn't offer ${missing.join(" or ")} for ${company.name}.`);
    }

    const files: DownloadResult["files"] = [];
    // One at a time, because Chrome has one download folder for all tabs.
    for (const code of documents) {
      const path = await step(`download the ${DOCUMENT_TITLES[code]} (${code})`, () =>
        download(page, position, code, directory),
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

/** Clicks the link to a document in the result at `position`, and returns the saved file's path. */
async function download(
  page: Page,
  position: number,
  code: DocumentCode,
  directory: string,
): Promise<string> {
  await waitUntilIdle(page);
  const link = await page.evaluateElement(
    `[...document.querySelectorAll('tr[data-ri="${position}"] a.dokumentList')]
      .find((link) => link.textContent.trim() === "${code}") ?? null`,
  );
  if (!link) throw new Error(`The link to ${code} isn't on the page anymore.`);
  return page.download(directory, () => clickWhenStill(page, link), {
    check: async () => {
      // The page can't be read while it changes.
      const problem = await page.evaluate<string | null>(FIND_ERROR).catch(() => null);
      if (problem) throw new DownloadError(problem);
    },
  });
}

// Runs in the page. A download leaves the results open, so any other page is an error.
const FIND_ERROR = `(() => {
  if (document.readyState !== "complete") return null;
  const message = document.querySelector(".ui-messages-error-detail, .ui-messages-fatal-detail");
  if (message) return message.textContent.trim();
  return location.pathname.includes("/sucheErgebnisse/")
    ? null
    : "The site showed another page instead of the file: " + document.title.trim();
})()`;
