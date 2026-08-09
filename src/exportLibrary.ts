import { promises as fs } from "fs";
import puppeteer from "puppeteer-extra";
import { Browser, Page } from "puppeteer";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { ConversationSaver } from "./ConversationSaver";
import { login } from "./login";
import renderConversation from "./renderConversation";
import { loadDoneFile, saveDoneFile, sleep } from "./utils";
import {
  getContainerCenter,
  getRowCount,
  scrollToLoadMore,
} from "./listConversations";

export interface ExportLibraryOptions {
  outputDir: string;
  doneFilePath: string;
  email: string;
}

const ROW_SELECTOR = 'div[class*="group/data-table-row"]';

async function scrollToRow(
  page: Page,
  targetIndex: number,
  containerCenter: { x: number; y: number }
): Promise<void> {
  let currentRows = await getRowCount(page);
  if (currentRows > targetIndex) return;

  let noNew = 0;
  while (currentRows <= targetIndex && noNew < 12) {
    await page.mouse.move(containerCenter.x, containerCenter.y);
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel({ deltaY: 800 });
      await sleep(200);
    }
    await sleep(2000);

    const newRows = await getRowCount(page);
    if (newRows > currentRows) {
      currentRows = newRows;
      noNew = 0;
    } else {
      noNew++;
    }
  }
}

export default async function exportLibrary(options: ExportLibraryOptions) {
  puppeteer.use(StealthPlugin());

  await fs.mkdir(options.outputDir, { recursive: true });

  const doneFile = await loadDoneFile(options.doneFilePath);
  console.log(
    `Loaded ${doneFile.processedUrls.length} processed URLs from done file`
  );

  const browser: Browser = await puppeteer.launch({
    headless: false,
    protocolTimeout: 60000,
  });

  try {
    const page = await browser.newPage();

    await login(page, options.email);

    console.log("Navigating to library...");
    await page.goto("https://www.perplexity.ai/library", {
      waitUntil: "networkidle2",
    });
    await sleep(3000);

    const containerCenter = await getContainerCenter(page);
    if (!containerCenter) {
      console.error("ERROR: Could not find main scrollable container");
      return;
    }

    let processedIndex = 0;
    let totalRows = await getRowCount(page);
    let downloaded = 0;
    let skipped = 0;
    let errors = 0;

    console.log(`  Initial rows visible: ${totalRows}`);
    console.log("  Starting incremental download (new tab mode)...\n");

    while (true) {
      // Scroll to load enough rows for current index
      await scrollToRow(page, processedIndex, containerCenter);
      totalRows = await getRowCount(page);

      if (processedIndex >= totalRows) {
        console.log(`  Reached end of list at row ${totalRows}`);
        break;
      }

      // Scroll the target row into view
      await page.evaluate(
        (sel: string, idx: number) => {
          const rows = document.querySelectorAll(sel);
          if (idx < rows.length) {
            (rows[idx] as HTMLElement).scrollIntoView({ block: "center" });
          }
        },
        ROW_SELECTOR,
        processedIndex
      );
      await sleep(300);

      // Get URL by simulating ctrl+click (open in new tab) or
      // better: intercept the navigation target from the click
      // We'll use a trick: add a one-time popstate/pushstate listener
      const targetUrl = await page.evaluate(
        (sel: string, idx: number) => {
          return new Promise<string>((resolve) => {
            const origPush = history.pushState;
            history.pushState = function (...args: any[]) {
              history.pushState = origPush;
              resolve(args[2] as string || "");
            };
            const rows = document.querySelectorAll(sel);
            if (idx < rows.length) {
              (rows[idx] as HTMLElement).click();
            }
            // If nothing happens within 100ms, resolve with empty
            setTimeout(() => {
              history.pushState = origPush;
              resolve("");
            }, 500);
          });
        },
        ROW_SELECTOR,
        processedIndex
      );

      // Restore the library URL in history (undo the SPA navigation)
      await page.evaluate(() => {
        history.replaceState(null, "", "/library");
      });

      if (!targetUrl) {
        skipped++;
        processedIndex++;
        continue;
      }

      const searchMatch = targetUrl.match(/\/search\/([a-f0-9-]+)/);

      if (searchMatch) {
        const uuid = searchMatch[1];
        const url = `https://www.perplexity.ai/search/${uuid}`;

        if (doneFile.processedUrls.includes(url)) {
          skipped++;
          if (skipped % 20 === 0) {
            console.log(`  Skipping... (${skipped} already done, at row ${processedIndex + 1}/${totalRows})`);
          }
          processedIndex++;
          continue;
        }

        // Open in new tab, capture thread data, close tab
        try {
          const newTab = await browser.newPage();
          const tabSaver = new ConversationSaver(newTab);
          await tabSaver.initialize();

          await newTab.goto(url, {
            waitUntil: "domcontentloaded",
            timeout: 90000,
          });

          const threadData = await tabSaver.waitForCurrentThread(uuid, 90000);

          // Save JSON
          await fs.writeFile(
            `${options.outputDir}/${uuid}.json`,
            JSON.stringify(threadData.conversation, null, 2)
          );

          // Render and save Markdown
          const markdown = renderConversation(threadData.conversation);
          await fs.writeFile(`${options.outputDir}/${uuid}.md`, markdown);

          // Mark as done
          doneFile.processedUrls.push(url);
          await saveDoneFile(doneFile, options.doneFilePath);

          downloaded++;
          console.log(
            `  [${downloaded}] Downloaded: ${uuid} (row ${processedIndex + 1}/${totalRows})`
          );

          // Close the tab
          await newTab.close();
        } catch (error) {
          errors++;
          console.error(
            `  Error at row ${processedIndex + 1}: ${(error as Error).message}`
          );
          // Try to close any extra tabs
          const pages = await browser.pages();
          if (pages.length > 1) {
            await pages[pages.length - 1].close();
          }
        }
      } else if (targetUrl.includes("/computer/tasks/")) {
        skipped++;
      } else {
        skipped++;
      }

      processedIndex++;
    }

    console.log(
      `\nDone! Downloaded: ${downloaded}, Skipped: ${skipped}, Errors: ${errors}, Total rows: ${totalRows}`
    );
  } catch (error) {
    console.error("An error occurred:", error);
  } finally {
    await browser.close();
  }
}
