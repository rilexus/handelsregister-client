# handelsregister-client

Searches the [Handelsregister](https://www.handelsregister.de), the common register portal of the German states, in a Chrome window, and downloads register extracts.

It uses [`@rilexus/browser`](https://github.com/rilexus/browser) to control Chrome. This is an unofficial client. It isn't affiliated with the operator of the portal.

## Before you automate searches

The portal's terms of use reportedly allow at most 60 retrievals per hour, and prohibit systematic retrieval to build a copy of the register. The client doesn't enforce a limit, so space out your searches. Check the current terms on the portal before you automate anything.

## Install

The package installs from GitHub and builds itself during the installation. It needs Node.js 22.12 or later, and Google Chrome.

With npm:

```sh
npm install github:rilexus/handelsregister-client#v0.1.1
```

With pnpm, first allow the package and `@rilexus/browser` to run their builds in your project's `package.json`:

```json
{
  "pnpm": {
    "onlyBuiltDependencies": ["@rilexus/browser", "handelsregister-client"]
  }
}
```

Then install it:

```sh
pnpm add github:rilexus/handelsregister-client#v0.1.1
```

## Usage

```ts
import { openBrowser, search } from "handelsregister-client";

const browser = await openBrowser();
const page = await browser.newTab();

const { total, companies } = await search(page, { keywords: "GASAG AG" });
for (const { name, registration, seat } of companies) console.log(name, registration, seat);

await browser.close(); // Disconnects. Chrome and the tab stay open.
```

From the command line, clone this repository, and pass the same input as JSON. This needs pnpm:

```sh
git clone https://github.com/rilexus/handelsregister-client.git
cd handelsregister-client
pnpm install
pnpm run search '{"keywords":"GASAG AG","registerType":"HRB"}'
pnpm run download '{"court":"Berlin (Charlottenburg)","registerType":"HRB","registerNumber":"44343","directory":"downloads"}'
```

Include `run`, because `pnpm search` searches the npm registry instead. The results go to stdout as JSON, and the progress goes to stderr. To run without a window, set `HEADLESS=1`. Run one headless command at a time, because the first one to finish quits Chrome for the others.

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

## Filed documents (DK)

The document view (DK) holds what was filed for an entry, such as articles of association, shareholder lists, and applications. `listFiledDocuments` lists the documents, and `downloadFiledDocuments` downloads the ones that you pick:

```ts
const entry = {
  court: "Berlin (Charlottenburg)",
  registerType: "HRB",
  registerNumber: "108908",
} as const;

const { documents, closedFolders } = await listFiledDocuments(page, {
  ...entry,
  folder: ["Dokumente zur Registernummer", "Liste der Gesellschafter"],
});
const { files } = await downloadFiledDocuments(page, {
  ...entry,
  documents: documents.slice(0, 1),
  directory: "downloads",
});
```

From the command line, use `pnpm run list:dk` and `pnpm run download:dk` with the same input as JSON.

- **`folder` limits the list.** The portal loads each folder with a separate request, so a full list can take half a minute or more. The default is `["Dokumente zur Registernummer"]`, with all folders in it. An empty list also opens the folders with documents from other registers.
- **`closedFolders` holds the paths of the folders that the flow didn't open.** It skips **Anzeige nach Eintragung** and **Anzeige nach Eingang**, which show the same documents in another order. To list one of them, pass its path as `folder`.
- **`occurrence` tells apart documents with the same title in the same folder.** It depends on their order on the portal, so list the documents again if your list is old.
- **Files keep their original format**, such as PDF. If the portal offers only a ZIP file, you get that.

## Errors

A flow that fails throws a `FlowError`. If the portal rejects the search, its `cause` is a `SearchError` with the portal's message. If the portal shows an error instead of a file, it's a `DownloadError`.

## Develop

`pnpm check` runs lint, the type check, and the tests. The tests don't open the portal.

## Release a new version

Versions follow [semantic versioning](https://semver.org). Choose the part of the version to increase by what changed for people who use the package:

| Part    | Use it for                                                                                 |
| ------- | ------------------------------------------------------------------------------------------ |
| `patch` | Fixes that don't change the input or the output, such as after the portal changes a page.  |
| `minor` | New flows, options, or output fields. Before version 1.0.0, also breaking changes.         |
| `major` | Breaking changes, such as a renamed or removed field. From 0.x, it releases version 1.0.0. |

Commit your changes on `main`, then run the command with that part:

```sh
pnpm release patch # Or minor, or major.
```

The command stops if you have uncommitted changes, if `origin/main` has commits that you don't have, or if `pnpm check` fails. Otherwise, it updates the version in `package.json` and in the install instructions of this README, commits the changes, adds a tag such as `v0.1.1`, and pushes the commit and the tag to GitHub.

Projects that pin a version keep it until you change the tag in their `package.json`.

## License

[MIT](LICENSE)
