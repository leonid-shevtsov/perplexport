import { Page } from "puppeteer";
import { ConversationResponse } from "./types/conversation";

interface ThreadData {
  id: string;
  conversation: ConversationResponse;
}

export class ConversationSaver {
  private page: Page;
  private pendingThreads = new Map<string, ThreadData>();
  private resolvers = new Map<string, (data: ThreadData) => void>();

  constructor(page: Page) {
    this.page = page;
  }

  async initialize(): Promise<void> {
    this.page.on("response", async (response) => {
      const url = response.url();
      if (
        response.request().method() === "GET" &&
        url.includes("/rest/thread/")
      ) {
        const threadId = url.split("/rest/thread/")[1].split("?")[0];
        if (
          threadId === "list_recent" ||
          threadId === "list" ||
          threadId.includes("list_")
        ) {
          return;
        }
        try {
          const data = (await response.json()) as ConversationResponse;
          const threadData: ThreadData = { id: threadId, conversation: data };

          // If someone is waiting for this thread, resolve their promise
          const resolver = this.resolvers.get(threadId);
          if (resolver) {
            resolver(threadData);
            this.resolvers.delete(threadId);
          } else {
            // Store it in case someone asks for it later
            this.pendingThreads.set(threadId, threadData);
          }
        } catch (error) {
          // Not JSON or parsing failed - ignore
        }
      }
    });
  }

  /**
   * Wait for a specific thread's data to be captured from a network response.
   * If it was already captured, returns immediately.
   */
  async waitForCurrentThread(uuid: string, timeout = 30000): Promise<ThreadData> {
    // Check if we already have it
    const existing = this.pendingThreads.get(uuid);
    if (existing) {
      this.pendingThreads.delete(uuid);
      return existing;
    }

    // Wait for it to come in
    return new Promise<ThreadData>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.resolvers.delete(uuid);
        reject(new Error(`Timeout waiting for thread ${uuid}`));
      }, timeout);

      this.resolvers.set(uuid, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  }

  // Legacy method for backward compatibility
  async loadThreadFromURL(url: string): Promise<ThreadData> {
    const match = url.match(/\/search\/([a-f0-9-]+)/);
    const uuid = match ? match[1] : "";

    const pagePromise = this.waitForCurrentThread(uuid, 60000);

    try {
      await this.page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
    } catch {
      // Navigation might fail for SPA, but we still get the response
    }

    return await pagePromise;
  }
}
