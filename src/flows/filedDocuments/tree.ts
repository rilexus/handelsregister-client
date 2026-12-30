/** The document view (DK): a tree of folders that loads a folder's content when it opens. */
import type { Page } from "@rilexus/browser";
import { clickWhenStill, PAGE_TIMEOUT, waitUntilIdle } from "../../helpers/page.js";

const TREE_ID = "dk_form:dktree";
const ROOT_KEY = "0";

/** Folders that show the documents of the other folders again, in another order. */
const VIEWS = ["Anzeige nach Eintragung", "Anzeige nach Eingang"];

export interface TreeNode {
  /** The position in the tree, such as `0_0_2`. A folder's key starts the keys of its content. */
  key: string;
  title: string;
  isDocument: boolean;
  /** Whether it's a folder with content that the page hasn't shown yet. */
  isClosed: boolean;
}

export interface FiledDocument {
  /** Such as `Liste der Gesellschafter - Aufnahme in den Registerordner am 28.09.2022`. */
  title: string;
  /** The folders that lead to the document, from the outermost to the innermost. */
  folders: string[];
  /** Tells apart documents with the same title in the same folder: 1 for the first one. */
  occurrence: number;
}

// Runs in the page.
const READ_TREE = `[...document.getElementById("${TREE_ID}").querySelectorAll("li[data-rowkey]")]
  .map((node) => {
    const content = node.querySelector(":scope > .ui-treenode-content");
    const isDocument = node.dataset.nodetype === "doc";
    return {
      key: node.dataset.rowkey,
      title: content.querySelector(".ui-treenode-label").textContent.replace(/\\s+/g, " ").trim(),
      isDocument,
      isClosed: !isDocument && content.querySelector(".ui-tree-toggler.ui-icon-triangle-1-e") !== null,
    };
  })`;

export async function waitForTree(page: Page): Promise<void> {
  await page.findById(TREE_ID, { timeout: PAGE_TIMEOUT });
  await waitUntilIdle(page);
}

export function readTree(page: Page): Promise<TreeNode[]> {
  return page.evaluate<TreeNode[]>(READ_TREE);
}

/** Finds a part of a node on the page, such as its label. */
export async function findInNode(page: Page, key: string, selector: string): Promise<string> {
  const element = await page.evaluateElement(
    `document.getElementById("${TREE_ID}:${key}")
      ?.querySelector(":scope > .ui-treenode-content ${selector}") ?? null`,
  );
  if (!element) throw new Error(`The document view has no node ${key}.`);
  return element;
}

/** The key of the folder around a node. Empty for the root. */
export const parentOf = (key: string) => key.slice(0, Math.max(0, key.lastIndexOf("_")));
const isInside = (key: string, folder: string) => key.startsWith(`${folder}_`);

/** Opens the folders in `path` one after the other, and returns the key of the last one. */
export async function openPath(page: Page, path: string[]): Promise<string> {
  let key = ROOT_KEY;
  await openFolder(page, key);
  for (const title of path) {
    const folders = (await readTree(page)).filter(
      (node) => !node.isDocument && parentOf(node.key) === key,
    );
    const folder = folders.find((node) => node.title === title);
    if (!folder) {
      const available = folders.map((node) => `"${node.title}"`).join(", ") || "none";
      throw new Error(`The document view has no folder "${title}" there. Folders: ${available}.`);
    }
    key = folder.key;
    await openFolder(page, key);
  }
  return key;
}

/** Opens all folders inside the one with this key, except the views that repeat documents. */
export async function openAllInside(
  page: Page,
  folder: string,
  signal: AbortSignal | undefined,
): Promise<void> {
  for (;;) {
    signal?.throwIfAborted();
    const next = (await readTree(page)).find(
      (node) => node.isClosed && isInside(node.key, folder) && !VIEWS.includes(node.title),
    );
    if (!next) return;
    await openFolder(page, next.key);
  }
}

async function openFolder(page: Page, key: string): Promise<void> {
  const isClosed = async () => (await readTree(page)).find((node) => node.key === key)?.isClosed;
  if (!(await isClosed())) return;
  await clickWhenStill(page, await findInNode(page, key, ".ui-tree-toggler"));
  await page.waitFor(async () => {
    if (await isClosed()) throw new Error(`The folder ${key} in the document view didn't open.`);
  });
  await waitUntilIdle(page);
}

/** The titles of the folders around a node, without the root, which all documents share. */
function foldersOf(nodes: TreeNode[], key: string): string[] {
  const folders: string[] = [];
  for (let parent = parentOf(key); parent && parent !== ROOT_KEY; parent = parentOf(parent)) {
    const folder = nodes.find((node) => node.key === parent);
    if (!folder) throw new Error("The document view has an unknown format.");
    folders.unshift(folder.title);
  }
  return folders;
}

/** Returns the documents inside a folder, with their keys. */
export function documentsInside(
  nodes: TreeNode[],
  folder: string,
): (FiledDocument & { key: string })[] {
  const counts = new Map<string, number>();
  return nodes
    .filter((node) => node.isDocument && isInside(node.key, folder))
    .map(({ key, title }) => {
      const place = `${parentOf(key)} ${title}`;
      const occurrence = (counts.get(place) ?? 0) + 1;
      counts.set(place, occurrence);
      return { key, title, folders: foldersOf(nodes, key), occurrence };
    });
}

/** Returns the paths of the folders that are still closed. */
export function closedFolders(nodes: TreeNode[]): string[][] {
  return nodes
    .filter((node) => node.isClosed)
    .map((node) => [...foldersOf(nodes, node.key), node.title]);
}
