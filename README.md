# handelsregister-client

Searches the [Handelsregister](https://www.handelsregister.de), the common register portal of the German states, in a Chrome window, and downloads register extracts.

It uses [`@rilexus/browser`](https://github.com/rilexus/browser) to control Chrome. This is an unofficial client. It isn't affiliated with the operator of the portal.

## Before you automate searches

The portal's terms of use reportedly allow at most 60 retrievals per hour, and prohibit systematic retrieval to build a copy of the register. The client doesn't enforce a limit, so space out your searches. Check the current terms on the portal before you automate anything.

## Usage

You need Node.js 22.12 or later, pnpm, and Google Chrome.

```sh
pnpm install
pnpm run search '{"keywords":"GASAG AG","registerType":"HRB"}'
pnpm run download '{"court":"Berlin (Charlottenburg)","registerType":"HRB","registerNumber":"44343","directory":"downloads"}'
```

Include `run`, because `pnpm search` searches the npm registry instead. The results go to stdout as JSON, and the progress goes to stderr. To run without a window, set `HEADLESS=1`. Run one headless command at a time, because the first one to finish quits Chrome for the others.

In code:

```ts
import { openBrowser, search } from "handelsregister-client";

const browser = await openBrowser();
const page = await browser.newTab();

const { total, companies } = await search(page, { keywords: "GASAG AG" });
for (const { name, registration, seat } of companies) console.log(name, registration, seat);

await browser.close(); // Disconnects. Chrome and the tab stay open.
```

## Search

`search` fills in the **Normale Suche** form. Set at least one of `keywords`, `seat`, `registerType`, `registerNumber`, and `court`.

| Field             | Form field                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `keywords`        | Firma oder Schlagwörter                                                                                |
| `keywordMatch`    | `all` (default), `any`, or `exactName`. `any` also needs `registerType`, `registerNumber`, or `court`. |
| `similarKeywords` | Ähnlich lautende Schlagwörter                                                                          |
| `seat`            | Niederlassung / Sitz                                                                                   |
| `includeDeleted`  | Auch geschlossene Registerblätter oder gelöschte Zweigniederlassungen finden                           |
| `branchesOnly`    | Nur nach Zweigniederlassungen neuen Rechts suchen                                                      |
| `registerType`    | Registerart: `HRA`, `HRB`, `GnR`, `PR`, `VR`, or `GsR`                                                 |
| `registerNumber`  | Registernummer                                                                                         |
| `court`           | Registergericht, exactly as the form lists it, such as `Berlin (Charlottenburg)`                       |

The flow returns `total`, the number of matches that the portal reports, and `companies`, with up to 100 of them. The portal seems to stop at 100 matches, so if `total` is 100, narrow your search. For the fields of a company, see `Company` in [`results.ts`](src/flows/search/results.ts).

## Download documents

`downloadDocuments` searches for one register entry, and downloads its documents. In code, you can pass a company from `search`:

```ts
const [company] = companies;
if (company?.court && company.registerType && company.registerNumber) {
  const { court, registerType, registerNumber } = company;
  const { files } = await downloadDocuments(page, {
    court,
    registerType,
    registerNumber,
    directory: "downloads",
  });
  for (const { code, path } of files) console.log(code, path);
}
```

| Field            | Description                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `court`          | The register court, such as `Berlin (Charlottenburg)`.                                     |
| `registerType`   | Such as `HRB`.                                                                             |
| `registerNumber` | Such as `44343`, or with a suffix, such as `1234 B`.                                       |
| `documents`      | `AD` (current extract, PDF), `SI` (structured content, XML), or both. The default is both. |
| `directory`      | The folder to save the files in, created if needed.                                        |
| `includeDeleted` | Whether to also look for closed register sheets. The default is `false`.                   |

The flow returns the `company`, its `files`, each with `code` and `path`, and `content`, the data from the `SI` file. It fails before it downloads anything if no single entry matches, or if the entry doesn't offer one of the documents. If a download itself fails, files that are already complete stay in the folder.

Chrome has one download folder for each profile, so run one download at a time.

### Structured content

The `SI` file is XML in the XJustiz format, the data standard of the German courts. `content` holds its data, such as the address, purpose, capital, representation rules, participants, and register entries. It's null if you don't request `SI`. A field is null if the file doesn't contain it. For all fields, see [`structuredContent.ts`](src/flows/downloadDocuments/structuredContent.ts).

Roles and legal forms have a `code` and a `label`. Register entries have a `type`, and the rules for representation and self-dealing (§ 181 BGB) are text. Each participant has a list of `rules`, which is empty if only the general rule applies. Files from some courts, such as Berlin, contain only the codes. The client then adds the text from the official code lists, so the wording can differ slightly between courts.

To read a file that you already have, call `readStructuredContent(path)`, or `parseStructuredContent(xml)` for its text. The data includes names and birth dates, so follow data protection law when you store or share it.

## Errors

A flow that fails throws a `FlowError`. If the portal rejects the search, its `cause` is a `SearchError` with the portal's message. If the portal shows an error instead of a file, it's a `DownloadError`.

## Develop

`pnpm check` runs lint, the type check, and the tests. The tests don't open the portal.

## License

[MIT](LICENSE)
