import { defineFlow, type FlowRunContext, type Page } from "@rilexus/browser";
import { z } from "zod";
import {
  clickToDownload,
  type EntryInput,
  entryFields,
  findDocumentLink,
  searchEntry,
} from "../../helpers/entry.js";
import { clickWhenStill, waitUntilIdle } from "../../helpers/page.js";
import type { Company } from "../search/index.js";
import {
  closedFolders,
  documentsInside,
  type FiledDocument,
  findInNode,
  openAllInside,
  openPath,
  parentOf,
  readTree,
  waitForTree,
} from "./tree.js";

const folderPath = z.array(z.string().trim().min(1));

/** The folder for the entry itself, next to those for documents from other registers. */
const OWN_FOLDER = "Dokumente zur Registernummer";

export const listInput = z.strictObject({
  ...entryFields,
  folder: folderPath
    .default([OWN_FOLDER])
    .describe("The folder to list, as a path of titles from the outermost to the innermost"),
});

export type ListFiledDocumentsInput = z.input<typeof listInput>;

export interface FiledDocumentList {
  company: Company;
  documents: FiledDocument[];
  /** The paths of the folders that the flow didn't open. Pass one as `folder` to list it. */
  closedFolders: string[][];
}

/**
 * Lists the documents that are filed for a register entry, such as its articles of association and
 * its lists of shareholders. Doesn't download them.
 *
 * The site loads each folder with a request of its own, so the flow opens only `folder` and the
 * folders in it. It skips the views "Anzeige nach Eintragung" and "Anzeige nach Eingang" unless
 * `folder` leads to them, because they show the same documents again.
 */
export const listFiledDocuments = defineFlow({
  name: "list_filed_documents",
  description:
    "Lists the documents filed for one entry in the German register portal (DK, Dokumentenansicht), such as articles of association and shareholder lists, with their folders. Doesn't download them.",
  input: listInput,
  run: async (page, { folder, ...entry }, { step, signal }): Promise<FiledDocumentList> => {
    const company = await openDocumentView(page, entry, step);
    const key = await step("open the folders", async () => {
      const key = await openPath(page, folder);
      await openAllInside(page, key, signal);
      return key;
    });
    const nodes = await readTree(page);
    return {
      company,
      documents: documentsInside(nodes, key).map(({ key: _, ...document }) => document),
      closedFolders: closedFolders(nodes),
    };
  },
});

export const downloadFiledInput = z.strictObject({
  ...entryFields,
  documents: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1),
        folders: folderPath.min(1),
        occurrence: z.int().min(1).default(1),
      }),
    )
    .min(1)
    .describe("The documents to download, as list_filed_documents returns them"),
  directory: z.string().min(1).describe("The folder to save the files in, created if needed"),
});

export type DownloadFiledDocumentsInput = z.input<typeof downloadFiledInput>;

export interface FiledDocumentDownload {
  company: Company;
  /** The documents, with the absolute paths of their files. */
  files: (FiledDocument & { path: string })[];
}

/**
 * Downloads filed documents that `listFiledDocuments` returned. Finds all of them before it downloads
 * the first one. Saves the original file, or a ZIP file if the site offers nothing else.
 */
export const downloadFiledDocuments = defineFlow({
  name: "download_filed_documents",
  description:
    "Downloads documents filed for one entry in the German register portal, such as shareholder lists. Takes the documents that list_filed_documents returns.",
  input: downloadFiledInput,
  run: async (page, input, { step, signal }): Promise<FiledDocumentDownload> => {
    const { documents, directory, ...entry } = input;
    const company = await openDocumentView(page, entry, step);
    const keys = await step("find the documents", async () => {
      const keys: string[] = [];
      for (const document of documents) keys.push(await findDocument(page, document));
      return keys;
    });

    const files: FiledDocumentDownload["files"] = [];
    // One at a time, because Chrome has one download folder for all tabs.
    for (const [index, document] of documents.entries()) {
      signal?.throwIfAborted();
      const path = await step(`download "${document.title}"`, () =>
        downloadDocument(page, keys[index] as string, directory),
      );
      files.push({ ...document, path });
    }
    return { company, files };
  },
});

async function openDocumentView(
  page: Page,
  entry: EntryInput,
  step: FlowRunContext["step"],
): Promise<Company> {
  const { company, position } = await searchEntry(page, entry);
  if (!company.documents.includes("DK")) {
    throw new Error(`The register doesn't offer DK for ${company.name}.`);
  }
  await step("open the document view (DK)", async () => {
    await clickWhenStill(page, await findDocumentLink(page, position, "DK"));
    await waitForTree(page);
  });
  return company;
}

async function findDocument(
  page: Page,
  { title, folders, occurrence }: FiledDocument,
): Promise<string> {
  const folder = await openPath(page, folders);
  const match = documentsInside(await readTree(page), folder).find(
    (document) =>
      parentOf(document.key) === folder &&
      document.title === title &&
      document.occurrence === occurrence,
  );
  if (!match) {
    throw new Error(`The folder "${folders.join(" > ")}" has no document "${title}".`);
  }
  return match.key;
}

const FIND_BUTTON = `[...document.querySelectorAll('[id="dk_form:detailsNodePanelGrid"] button')]
  .find((button) => button.textContent.trim() === "Download") ?? null`;

/** Selects a document, which loads its details, and downloads it from there. */
async function downloadDocument(page: Page, key: string, directory: string): Promise<string> {
  const previous = await page.evaluateElement(FIND_BUTTON);
  await clickWhenStill(page, await findInNode(page, key, ".ui-treenode-label"));
  await page.waitFor(async () => {
    // Until the site replaces the details, the button still belongs to the last document.
    const isOld =
      previous !== null &&
      (await page.evaluateOn(previous, "function () { return this.isConnected; }"));
    if (isOld || !(await page.evaluateElement(FIND_BUTTON))) {
      throw new Error("The document's details didn't load.");
    }
  });
  await waitUntilIdle(page);

  // The other choice is a ZIP file, which is the default.
  const original = await page.evaluateElement(
    `document.querySelector('input[name="dk_form:radio_dkbuttons"][value="false"]:enabled')`,
  );
  if (original) await clickWhenStill(page, original);
  await waitUntilIdle(page);
  const button = await page.evaluateElement(FIND_BUTTON);
  if (!button) throw new Error("The document's download button isn't on the page.");
  return clickToDownload(page, button, directory);
}
