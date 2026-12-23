import { Page } from "puppeteer";
import { Conversation, DoneFile } from "./types";
import { sleep } from "./utils";

async function setSortOrder(
  page: Page,
  sortOrder: "newest" | "oldest",
): Promise<void> {
  console.log(`Setting sort order to: ${sortOrder}`);

  try {
    // Find the sort button by looking for text containing either "Sort: Newest" or "Sort: Oldest"
    await page.waitForFunction(
      () => {
        const buttons = Array.from(document.querySelectorAll("button"));
        return buttons.some((button) => {
          const text = button.textContent || "";
          return text.includes("Sort: Newest") || text.includes("Sort: Oldest");
        });
      },
      { timeout: 10000 },
    );

    // Click the sort button
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll("button"));
      const sortButton = buttons.find((button) => {
        const text = button.textContent || "";
        return text.includes("Sort: Newest") || text.includes("Sort: Oldest");
      });
      if (sortButton) {
        (sortButton as HTMLElement).click();
      } else {
        throw new Error("Could not find sort button");
      }
    });

    // Wait for dropdown menu to appear
    await sleep(1000);

    // Find and click the appropriate sort option
    const targetText = sortOrder === "newest" ? "Newest First" : "Oldest First";

    // Wait for the dropdown menu and find the option by text
    await page.waitForFunction(
      (text) => {
        const elements = Array.from(
          document.querySelectorAll('[role="menuitem"]'),
        );
        return elements.some((el) => el.textContent?.includes(text));
      },
      { timeout: 5000 },
      targetText,
    );

    // Click the option containing the target text
    await page.evaluate((text) => {
      const elements = Array.from(
        document.querySelectorAll('[role="menuitem"]'),
      );
      const target = elements.find((el) => el.textContent?.includes(text));
      if (target) {
        (target as HTMLElement).click();
      } else {
        throw new Error(`Could not find menu item with text: ${text}`);
      }
    }, targetText);


    // Wait for UI to update
    await sleep(2000);

  } catch (error) {
    console.error(`Failed to set sort order: ${error}`);
    throw error;
  }
}

export async function scrollToBottomOfConversations(
  page: Page,
  doneFile: DoneFile,
): Promise<void> {
  // Scroll to bottom and wait for more items until no new items load
  let previousHeight = 0;
  let currentHeight = await page.evaluate(() => {
    const container = document.querySelector("div.scrollable-container");
    return container?.scrollHeight || 0;
  });

  while (previousHeight !== currentHeight) {
    // Check if we've hit any processed URLs
    const foundProcessed = await page.evaluate((processedUrls) => {
      const items = Array.from(
        document.querySelectorAll('div[data-testid="thread-title"]'),
      ).map((div: Element) => div.closest("a") as HTMLAnchorElement);
      return items.some((item) => processedUrls.includes(item.href));
    }, doneFile.processedUrls);

    if (foundProcessed) {
      console.log("Found already processed conversation, stopping scroll");
      break;
    }

    // Scroll to bottom
    await page.evaluate(() => {
      const container = document.querySelector("div.scrollable-container");
      if (container) {
        container.scrollTo(0, container.scrollHeight);
      }
    });

    // Wait a bit for content to load
    await sleep(2000);

    previousHeight = currentHeight;
    currentHeight = await page.evaluate(() => {
      const container = document.querySelector("div.scrollable-container");
      return container?.scrollHeight || 0;
    });
  }
}

export async function getConversations(
  page: Page,
  doneFile: DoneFile,
  sortOrder: "newest" | "oldest" = "newest",
): Promise<Conversation[]> {
  console.log("Navigating to library...");
  await page.goto("https://www.perplexity.ai/library");

  await page.waitForSelector('div[data-testid^="thread-title-"]');

  // Set the sort order before scrolling
  await setSortOrder(page, sortOrder);

  await scrollToBottomOfConversations(page, doneFile);

  // Get all conversation links
  const conversations = await page.evaluate(() => {
    const items = Array.from(
      document.querySelectorAll('div[data-testid^="thread-title-"]'),
    ).map((div: Element) => div.closest("a") as HTMLAnchorElement);
    return items.map((item) => ({
      title: item.textContent?.trim() || "Untitled",
      url: item.href,
    }));
  });

  // Filter out already processed conversations
  const filtered = conversations.filter(
    (conv) => !doneFile.processedUrls.includes(conv.url),
  );

  // For "newest" sort order, reverse to process oldest first (as original behavior)
  // For "oldest" sort order, keep the order as-is since we want to process oldest first
  return sortOrder === "newest" ? filtered.reverse() : filtered;
}
