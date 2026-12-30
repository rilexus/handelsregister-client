import type { Company } from "../flows/search/index.js";

export interface RegisterEntry {
  court: string;
  registerType: string;
  registerNumber: string;
}

const normalize = (number: string) => number.replace(/\s+/g, "").toUpperCase();
/** The number without its suffix, which the search form doesn't need. */
export const digitsOf = (number: string) => /^\d*/.exec(number)?.[0] ?? "";

/**
 * Returns the position of the one company with this register entry. A number without a suffix also
 * finds an entry with one, unless there are several.
 *
 * @throws If no company matches, or more than one.
 */
export function findEntry(companies: Company[], entry: RegisterEntry): number {
  const { court, registerType, registerNumber } = entry;
  const wanted = normalize(registerNumber);
  const candidates = [...companies.entries()].filter(
    ([, company]) => company.court === court && company.registerType === registerType,
  );
  const numbered = (matches: (number: string) => boolean) =>
    candidates.filter(([, { registerNumber }]) => matches(normalize(registerNumber ?? "")));

  let found = numbered((number) => number === wanted);
  if (found.length === 0) found = numbered((number) => digitsOf(number) === wanted);

  const label = `${court} ${registerType} ${registerNumber}`;
  const [match, ...others] = found;
  if (!match) throw new Error(`The register has no entry ${label}.`);
  if (others.length > 0) {
    const names = found.map(([, { registration, name }]) => `${registration} (${name})`);
    throw new Error(`Several entries match ${label}: ${names.join(", ")}.`);
  }
  return match[0];
}
