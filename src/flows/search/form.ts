/** Opening and filling in the search form. */
import type { Page } from "@rilexus/browser";
import { clickWhenStill, PAGE_TIMEOUT, waitUntilIdle } from "../../helpers/page.js";

const HOME_URL = "https://www.handelsregister.de/rp_web/welcome.xhtml";

/**
 * Opens the form through the site's menu. The form's own address,
 * `/rp_web/normalesuche/welcome.xhtml?cid=1`, belongs to a session: without one, the site
 * redirects it to a page that says that the session has expired.
 */
export async function openForm(page: Page): Promise<void> {
  // The site follows the browser's language, and translates even the values in the results.
  await page.send("Network.enable");
  await page.send("Network.setExtraHTTPHeaders", { headers: { "Accept-Language": "de" } });
  await page.navigate(HOME_URL);
  await page.waitFor(
    async () => {
      if (!(await page.isAt(HOME_URL))) throw new Error("The start page didn't load.");
    },
    { timeout: PAGE_TIMEOUT },
  );
  await waitUntilIdle(page);
  // In a narrow window, the site hides this link behind a menu button, where the mouse can't reach it.
  const link = await page.findById("naviForm:normaleSucheLink");
  await page.evaluateOn(link, "function () { this.click(); }");
  await page.findById("form:btnSuche", { timeout: PAGE_TIMEOUT });
  await waitUntilIdle(page);
}

/** Replaces a text field's value and checks that the page kept it. */
export async function fillText(page: Page, id: string, value: string): Promise<void> {
  const field = await page.findById(id);
  await page.type(field, value, { replace: true });
  // Leaving the field sends its value to the site.
  await page.evaluateOn(field, "function () { this.blur(); }");
  await waitUntilIdle(page);
  const actual = await page.evaluateOn(
    await page.findById(id),
    "function () { return this.value; }",
  );
  if (actual !== value) {
    throw new Error(`The field "${id}" contains "${actual}", not "${value}".`);
  }
}

/** Selects a radio button or a checkbox by its input's ID. */
export async function check(page: Page, id: string): Promise<void> {
  // The site hides the input, and draws a box next to it that takes the clicks.
  const box = await page.elementFrom(
    await page.findById(id),
    `function () {
      return this.closest(".ui-radiobutton, .ui-chkbox")
        .querySelector(".ui-radiobutton-box, .ui-chkbox-box");
    }`,
  );
  if (!box) throw new Error(`The option "${id}" has no box to click.`);
  await clickWhenStill(page, box);
  await waitUntilIdle(page);
  if (!(await page.evaluateOn(await page.findById(id), "function () { return this.checked; }"))) {
    throw new Error(`The click didn't select "${id}".`);
  }
}

/** Picks the option with this text in one of the site's lists, by the list's ID. */
export async function pickOption(page: Page, id: string, option: string): Promise<void> {
  const list = await page.findById(`${id}_input`);
  const result: { picked: boolean; available: string[] } = await page.evaluateOn(
    list,
    `function (id, text) {
      const options = [...this.options];
      const match = options.find((option) => option.text.trim() === text);
      if (match) {
        // The site's own list, which also updates the text that the form shows.
        const widget = Object.values(PrimeFaces.widgets).find((widget) => widget.id === id);
        widget.selectValue(match.value);
      }
      return {
        picked: Boolean(match) && this.value === match.value,
        available: options.map((option) => option.text.trim()),
      };
    }`,
    id,
    option,
  );
  if (!result.available.includes(option)) {
    throw new Error(
      `The list "${id}" has no option "${option}". It shows: ${result.available.join(", ")}.`,
    );
  }
  if (!result.picked) throw new Error(`The list "${id}" didn't accept "${option}".`);
  await waitUntilIdle(page);
}

export async function submit(page: Page): Promise<void> {
  await clickWhenStill(page, await page.findByRole("button", { name: "Suchen" }));
}
