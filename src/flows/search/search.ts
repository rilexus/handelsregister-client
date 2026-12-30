import { defineFlow } from "@rilexus/browser";
import { z } from "zod";
import { check, fillText, openForm, pickOption, submit } from "./form.js";
import { readResults } from "./results.js";

export const REGISTER_TYPES = ["HRA", "HRB", "GnR", "PR", "VR", "GsR"] as const;

/** The radio button for each way to match the keywords. */
const KEYWORD_MATCH_IDS = {
  all: "form:schlagwortOptionen:0",
  any: "form:schlagwortOptionen:1",
  exactName: "form:schlagwortOptionen:2",
} as const;

export const KEYWORD_MATCHES = Object.keys(KEYWORD_MATCH_IDS) as (keyof typeof KEYWORD_MATCH_IDS)[];

const text = z.string().trim().min(1);

export const searchInput = z
  .strictObject({
    keywords: text.optional().describe("Firma oder Schlagwörter: a company name or keywords"),
    keywordMatch: z
      .enum(KEYWORD_MATCHES)
      .default("all")
      .describe("Find entries with all keywords, any keyword, or exactly this company name"),
    similarKeywords: z.boolean().default(false).describe("Also find keywords that sound similar"),
    seat: text.max(30).optional().describe("Niederlassung / Sitz, such as Berlin"),
    includeDeleted: z
      .boolean()
      .default(false)
      .describe("Also find closed register sheets and deleted branches"),
    branchesOnly: z
      .boolean()
      .default(false)
      .describe("Find only branches under the new law (Zweigniederlassungen neuen Rechts)"),
    registerType: z.enum(REGISTER_TYPES).optional().describe("Registerart"),
    registerNumber: text.max(10).optional().describe("Registernummer, such as 44343"),
    court: text
      .optional()
      .describe("Registergericht, exactly as the form lists it, such as Berlin (Charlottenburg)"),
  })
  .refine(
    ({ keywords, seat, registerType, registerNumber, court }) =>
      [keywords, seat, registerType, registerNumber, court].some((value) => value !== undefined),
    { message: "Set keywords, seat, registerType, registerNumber, or court." },
  )
  // The site's own rule. It also accepts fields that only the advanced search has.
  .refine(
    ({ keywordMatch, registerType, registerNumber, court }) =>
      keywordMatch !== "any" || registerType || registerNumber || court,
    { message: 'With keywordMatch "any", set registerType, registerNumber, or court too.' },
  );

export type SearchInput = z.input<typeof searchInput>;

/**
 * Fills in the "Normale Suche" form, clicks "Suchen", and reads the first page of the results. It
 * leaves the tab open on the results.
 */
export const search = defineFlow({
  name: "search",
  description:
    "Searches the German register portal (Handelsregister) and returns the matching companies, cooperatives, partnerships, and associations.",
  input: searchInput,
  run: async (page, input, { step }) => {
    await step("open the search form", () => openForm(page));

    const { keywords, keywordMatch, seat, registerType, registerNumber, court } = input;
    if (keywords) {
      await step("enter Schlagwörter", () => fillText(page, "form:schlagwoerter", keywords));
    }
    // The form starts with "all".
    if (keywordMatch !== "all") {
      await step("pick how to match", () => check(page, KEYWORD_MATCH_IDS[keywordMatch]));
    }
    if (input.similarKeywords) {
      await step("include similar keywords", () =>
        check(page, "form:aenlichLautendeSchlagwoerterBoolChkbox_input"),
      );
    }
    if (seat) await step("enter Sitz", () => fillText(page, "form:NiederlassungSitz", seat));
    if (input.includeDeleted) {
      await step("include deleted entries", () => check(page, "form:auchGeloeschte_input"));
    }
    if (input.branchesOnly) {
      await step("find only branches", () =>
        check(page, "form:nurZweigniederlassungenBoolChkbox_input"),
      );
    }
    if (registerType) {
      await step("pick Registerart", () => pickOption(page, "form:registerArt", registerType));
    }
    if (registerNumber) {
      await step("enter Registernummer", () =>
        fillText(page, "form:registerNummer", registerNumber),
      );
    }
    if (court) {
      await step("pick Registergericht", () => pickOption(page, "form:registergericht", court));
    }
    await step("show 100 results per page", () =>
      pickOption(page, "form:ergebnisseProSeite", "100"),
    );

    await step('click "Suchen"', () => submit(page));
    return step("read the results", () => readResults(page));
  },
});
