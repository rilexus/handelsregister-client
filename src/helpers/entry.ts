/** Finding one register entry, which each download starts with. */
import type { Page } from "@rilexus/browser";
import { z } from "zod";
import { type Company, REGISTER_TYPES, search } from "../flows/search/index.js";
import { digitsOf, findEntry } from "./findEntry.js";
import { clickWhenStill, waitUntilIdle } from "./page.js";

/** The input fields that name a register entry. */
export const entryFields = {
  court: z.string().trim().min(1).describe("Registergericht, such as Berlin (Charlottenburg)"),
  registerType: z.enum(REGISTER_TYPES).describe("Registerart"),
  registerNumber: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\s?[A-Za-z]+)?$/)
    .describe("Registernummer, such as 44343, or with a suffix, such as 1234 B"),
  includeDeleted: z.boolean().default(false).describe("Also find closed register sheets"),
};

export type EntryInput = z.output<z.ZodObject<typeof entryFields>>;

/** Searches for the entry. Returns the company, and its position in the results on the page. */
export async function searchEntry(
  page: Page,
  { court, registerType, registerNumber, includeDeleted }: EntryInput,
): Promise<{ company: Company; position: number }> {
  const { companies } = await search(page, {
    court,
    registerType,
    registerNumber: digitsOf(registerNumber),
    includeDeleted,
  });
  const position = findEntry(companies, { court, registerType, registerNumber });
  return { company: companies[position] as Company, position };
}

/** Finds the link to a document, such as `AD`, in the result at `position`. */
export async function findDocumentLink(
  page: Page,
  position: number,
  code: string,
): Promise<string> {
  await waitUntilIdle(page);
  const link = await page.evaluateElement(
    `[...document.querySelectorAll('tr[data-ri="${position}"] a.dokumentList')]
      .find((link) => link.textContent.trim() === ${JSON.stringify(code)}) ?? null`,
  );
  if (!link) throw new Error(`The link to ${code} isn't on the page.`);
  return link;
}

/** The site showed an error instead of starting a download. */
export class DownloadError extends Error {
  override name = "DownloadError";
}

/** Clicks `element`, saves the file that it downloads, and returns the file's absolute path. */
export async function clickToDownload(
  page: Page,
  element: string,
  directory: string,
): Promise<string> {
  const { pathname } = new URL(await page.url());
  return page.download(directory, () => clickWhenStill(page, element), {
    check: async () => {
      // The page can't be read while it changes.
      const problem = await page.evaluate<string | null>(findError(pathname)).catch(() => null);
      if (problem) throw new DownloadError(problem);
    },
  });
}

/** Code for the page. A download leaves the page at `pathname` open, so any other one is an error. */
const findError = (pathname: string) => `(() => {
  if (document.readyState !== "complete") return null;
  const message = document.querySelector(".ui-messages-error-detail, .ui-messages-fatal-detail");
  if (message) return message.textContent.trim();
  return location.pathname === ${JSON.stringify(pathname)}
    ? null
    : "The site showed another page instead of the file: " + document.title.trim();
})()`;
