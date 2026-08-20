import { Page } from "puppeteer";
import { Conversation, DoneFile } from "./types";
import { sleep } from "./utils";

const ROW_SELECTOR = 'div[class*="group/data-table-row"]';

/**
 * Instead of collecting all URLs first, this now works incrementally:
 * - Loads the library page
 * - Returns conversations one batch at a time
 * - Each "conversation" is discovered by clicking a row
 */
export async function getConversations(
  page: Page,
  doneFile: DoneFile
): Promise<Conversation[]> {
  // This function is no longer used in the traditional sense.
  // See the new exportLibrary.ts for the incremental approach.
  return [];
}

export async function getContainerCenter(page: Page): Promise<{ x: number; y: number } | null> {
  return await page.evaluate(() => {
    const all = document.querySelectorAll("*");
    for (let i = 0; i < all.length; i++) {
      const el = all[i] as HTMLElement;
      const style = window.getComputedStyle(el);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight + 50
      ) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 400) {
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        }
      }
    }
    return null;
  });
}

export async function getRowCount(page: Page): Promise<number> {
  return await page.evaluate(
    (sel) => document.querySelectorAll(sel).length,
    ROW_SELECTOR
  );
}

export async function scrollToLoadMore(
  page: Page,
  containerCenter: { x: number; y: number }
): Promise<void> {
  await page.mouse.move(containerCenter.x, containerCenter.y);
  for (let i = 0; i < 5; i++) {
    await page.mouse.wheel({ deltaY: 800 });
    await sleep(300);
  }
  await sleep(2000);
}

export async function clickRowAndGetUrl(
  page: Page,
  index: number
): Promise<string | null> {
  // Scroll the row into view
  await page.evaluate(
    (sel, idx) => {
      const rows = document.querySelectorAll(sel);
      if (idx < rows.length) {
        (rows[idx] as HTMLElement).scrollIntoView({ block: "center" });
      }
    },
    ROW_SELECTOR,
    index
  );
  await sleep(300);

  // Click the row
  await page.evaluate(
    (sel, idx) => {
      const rows = document.querySelectorAll(sel);
      if (idx < rows.length) {
        (rows[idx] as HTMLElement).click();
      }
    },
    ROW_SELECTOR,
    index
  );

  // Wait for URL to change
  await sleep(2000);

  const currentUrl = page.url();
  const match = currentUrl.match(/\/search\/([a-f0-9-]+)/);
  if (match) {
    return `https://www.perplexity.ai/search/${match[1]}`;
  }
  return null;
}
