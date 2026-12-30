/** Reading the page that a search leads to. */
import type { Page } from "@rilexus/browser";

const RESULTS_TIMEOUT = 60_000;

export interface SearchResults {
  /** How many matches the site reports. It seems to stop at 100, so 100 can mean more. */
  total: number;
  /** The first page of the results, with up to 100 entries. */
  companies: Company[];
}

export interface Company {
  name: string;
  /** The registered seat, such as `Berlin`. */
  seat: string | null;
  /** The state that keeps the register, such as `Berlin`. */
  state: string;
  /** The court and the number as the site shows them, such as `Amtsgericht München HRB 42243`. */
  registration: string;
  /** Such as `München`. Null if `registration` has an unknown format, like the next two fields. */
  court: string | null;
  /** Such as `HRB`. */
  registerType: string | null;
  /** Such as `42243`. Can have a suffix, such as `1234 B`. */
  registerNumber: string | null;
  /** Such as `aktuell`. */
  status: string | null;
  /** The codes of the documents that the site offers, such as `AD` or `SI`. */
  documents: string[];
  /** Earlier names and seats. */
  history: FormerName[];
  branches: Branch[];
}

export interface FormerName {
  name: string;
  seat: string | null;
}

export interface Branch extends FormerName {
  status: string | null;
}

/** The site rejected the search. The message is the site's own. */
export class SearchError extends Error {
  override name = "SearchError";
}

/** What `readResults` reads from the page. */
export interface ResultsPage {
  errors: string[];
  /** Such as `1-8 von 8 Treffer`. Null if the page shows no results. */
  count: string | null;
  rows: ResultRow[];
}

/** The texts of one entry. */
export interface ResultRow {
  state: string;
  registration: string;
  /** Name, seat, and status. */
  cells: string[];
  documents: string[];
  /** The cells of each earlier name: name and seat. */
  history: string[][];
  /** The cells of each branch: name, seat, and status. */
  branches: string[][];
}

// Runs in the page. Returns null until the page after the search has loaded.
const READ_PAGE = `(() => {
  const text = (node) => (node?.textContent ?? "").replace(/\\s+/g, " ").trim();
  const texts = (nodes) => [...nodes].map(text);
  if (document.readyState !== "complete") return null;
  const errors = texts(document.querySelectorAll(
    ".ui-messages-error-detail, .ui-messages-fatal-detail",
  )).filter(Boolean);
  if (location.pathname.includes("/error/")) errors.push(document.title.trim());
  const table = document.getElementById("ergebnissForm:selectedSuchErgebnisFormTable");
  if (errors.length === 0 && !table) return null;
  const readRow = (row) => {
    const [heading, main] = row.querySelector("table").tBodies[0].rows;
    const details = [...row.querySelectorAll("tr")].filter((line) =>
      line.querySelector(":scope > td.RegPortErg_HistorieZn"));
    const isBranch = (line) => line.closest("[id$=':zweigNiederlassungsRow']") !== null;
    const cells = (line) => texts(line.cells);
    return {
      state: text(heading.cells[0].firstChild),
      registration: text(heading.querySelector("span")),
      cells: cells(main).slice(0, 3),
      documents: texts(main.querySelectorAll("a.dokumentList")),
      history: details.filter((line) => !isBranch(line)).map(cells),
      branches: details.filter(isBranch).map(cells),
    };
  };
  return {
    errors,
    count: table && text(table.querySelector(".ui-paginator-current")),
    rows: table ? [...table.querySelectorAll("tr[data-ri]")].map(readRow) : [],
  };
})()`;

/** Waits for the page that a click on "Suchen" leads to, and reads it. */
export async function readResults(page: Page): Promise<SearchResults> {
  const content = await page.waitFor(
    async () => {
      const result = await page.evaluate<ResultsPage | null>(READ_PAGE);
      if (!result) throw new Error("The results didn't load.");
      return result;
    },
    { timeout: RESULTS_TIMEOUT },
  );
  return parseResults(content);
}

/** @throws {SearchError} If the site rejected the search. */
export function parseResults({ errors, count, rows }: ResultsPage): SearchResults {
  if (errors.length > 0) throw new SearchError(errors.join(" "));
  const total = /von ([\d.]+) Treffer/.exec(count ?? "")?.[1]?.replaceAll(".", "");
  if (!total || (Number(total) > 0 && rows.length === 0)) {
    throw new Error("The results page has an unknown format.");
  }
  return { total: Number(total), companies: rows.map(parseRow) };
}

function parseRow(row: ResultRow): Company {
  const { state, registration, documents } = row;
  const [name, seat, status] = row.cells;
  if (!name || !registration) {
    throw new Error(`An entry in the results has an unknown format: ${JSON.stringify(row)}`);
  }
  const match = /^Amtsgericht (.+?) (HRA|HRB|GnR|GsR|PR|VR) (\d.*)$/.exec(registration);
  return {
    name,
    seat: seat || null,
    state,
    registration,
    court: match?.[1] ?? null,
    registerType: match?.[2] ?? null,
    registerNumber: match?.[3] ?? null,
    status: status || null,
    documents,
    history: row.history.map(([name = "", seat = ""]) => ({
      name: withoutPosition(name),
      seat: withoutPosition(seat) || null,
    })),
    branches: row.branches.map(([name = "", seat, status]) => ({
      name,
      seat: seat || null,
      status: status || null,
    })),
  };
}

/** Removes the number that the site puts before earlier names, such as `1.) `. */
function withoutPosition(text: string): string {
  return text.replace(/^\d+\.\)\s*/, "");
}
