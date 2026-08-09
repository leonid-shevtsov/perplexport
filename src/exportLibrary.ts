import { promises as fs } from "fs";
import puppeteer from "puppeteer-extra";
import { Browser, Page } from "puppeteer";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import { ConversationSaver } from "./ConversationSaver";
import { login } from "./login";
import renderConversation from "./renderConversation";
import { loadDoneFile, saveDoneFile, sleep } from "./utils";
import { getContainerCenter, getRowCount } from "./listConversations";

export interface ExportLibraryOptions {
  outputDir: string;
  doneFilePath: string;
  email: string;
}

const ROW_SELECTOR = 'div[class*="group/data-table-row"]';

function progress(
  downloaded: number,
  skipped: number,
  errors: number,
  row: number,
  totalRows: number
): void {
  const pct = totalRows > 0 ? ((row / totalRows) * 100).toFixed(1) : "?";
  process.stdout.write(
    `\r  Progress: ${downloaded} downloaded, ${skipped} skipped, ${errors} errors | Row ${row}/${totalRows} (${pct}%)   `
  );
}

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
    protocolTimeout: 120000,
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
    console.log("  Starting download...\n");

    while (true) {
      // Scroll to load enough rows for current index
      await scrollToRow(page, processedIndex, containerCenter);
      totalRows = await getRowCount(page);

      if (processedIndex >= totalRows) {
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

      // Intercept pushState to get the target URL without actually navigating
      const targetUrl = await page.evaluate(
        (sel: string, idx: number) => {
          return new Promise<string>((resolve) => {
            const origPush = history.pushState;
            history.pushState = function (...args: any[]) {
              history.pushState = origPush;
              resolve((args[2] as string) || "");
            };
            const rows = document.querySelectorAll(sel);
            if (idx < rows.length) {
              (rows[idx] as HTMLElement).click();
            }
            setTimeout(() => {
              history.pushState = origPush;
              resolve("");
            }, 500);
          });
        },
        ROW_SELECTOR,
        processedIndex
      );

      // Restore the library URL (undo SPA navigation)
      await page.evaluate(() => {
        history.replaceState(null, "", "/library");
      });

      if (!targetUrl) {
        skipped++;
        processedIndex++;
        progress(downloaded, skipped, errors, processedIndex, totalRows);
        continue;
      }

      // Match both /search/ and /computer/tasks/ URLs
      const searchMatch = targetUrl.match(/\/search\/([a-f0-9-]+)/);
      const computerMatch = targetUrl.match(/\/computer\/tasks\/([a-f0-9-]+)/);
      const uuid = searchMatch?.[1] || computerMatch?.[1];
      const urlPrefix = searchMatch
        ? "https://www.perplexity.ai/search/"
        : computerMatch
        ? "https://www.perplexity.ai/computer/tasks/"
        : null;

      if (uuid && urlPrefix) {
        const url = `${urlPrefix}${uuid}`;

        if (doneFile.processedUrls.includes(url)) {
          skipped++;
          processedIndex++;
          progress(downloaded, skipped, errors, processedIndex, totalRows);
          continue;
        }

        // Open in a new tab, capture thread data, close tab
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
          // New line for downloads so they're visible in history
          process.stdout.write(
            `\r  [${downloaded}] ${uuid} (row ${processedIndex + 1}/${totalRows})                    \n`
          );

          await newTab.close();
        } catch (error) {
          errors++;
          process.stdout.write(
            `\r  ERROR row ${processedIndex + 1}: ${(error as Error).message.slice(0, 80)}                    \n`
          );
          // Close any extra tabs
          const pages = await browser.pages();
          if (pages.length > 1) {
            await pages[pages.length - 1].close();
          }
        }
      } else {
        skipped++;
      }

      processedIndex++;
      progress(downloaded, skipped, errors, processedIndex, totalRows);
    }

    console.log(
      `\n\nDone! Downloaded: ${downloaded}, Skipped: ${skipped}, Errors: ${errors}, Total rows: ${totalRows}`
    );
  } catch (error) {
    console.error("\nFatal error:", error);
  } finally {
    await browser.close();
  }
}
