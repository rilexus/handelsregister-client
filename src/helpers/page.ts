/** Waiting for the site's pages, and clicking in them. */
import { setTimeout } from "node:timers/promises";
import type { Page } from "@rilexus/browser";

export const PAGE_TIMEOUT = 30_000;

/**
 * Waits until the page has loaded and has no request running. The search form sends a request after each
 * change, and covers the page with a dialog if the answer takes long.
 */
export async function waitUntilIdle(page: Page): Promise<void> {
  await page.waitFor(
    async () => {
      const isIdle = await page.evaluate<boolean>(
        `document.readyState === "complete" &&
          typeof PrimeFaces !== "undefined" &&
          PrimeFaces.ajax.Queue.isEmpty() &&
          ![...document.querySelectorAll(".ui-dialog-mask, .ui-widget-overlay")]
            .some((element) => element.getClientRects().length > 0)`,
      );
      if (!isIdle) throw new Error("The page is still busy.");
    },
    { timeout: PAGE_TIMEOUT },
  );
}

/**
 * Scrolls to an element, waits until it stops moving, and clicks it. The page shifts its content
 * shortly after it scrolls, so a click right away can miss.
 */
export async function clickWhenStill(page: Page, element: string): Promise<void> {
  // In the middle of the window, the cookie banner at the bottom doesn't cover it.
  await page.evaluateOn(element, 'function () { this.scrollIntoView({ block: "center" }); }');
  let last: number | undefined;
  await page.waitFor(async () => {
    // Gives the page time to react to the scrolling between two measurements.
    await setTimeout(100);
    const top: number = await page.evaluateOn(
      element,
      "function () { return this.getBoundingClientRect().top; }",
    );
    const isStill = top === last;
    last = top;
    if (!isStill) throw new Error("The element is still moving.");
  });
  await page.click(element);
}
