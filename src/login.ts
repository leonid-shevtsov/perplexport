import { Page } from "puppeteer";

const COOKIE_BANNER_SELECTORS = [
  "button::-p-text('Accept All Cookies')",
  "button::-p-text('Accept All')",
  "button::-p-text('Accept all')",
  "button::-p-text('Allow all')",
  "button::-p-text('Accept')",
  "button::-p-text('I agree')",
  // Czech variants — Perplexity localizes the banner per region
  "button::-p-text('Souhlasím')",
  "button::-p-text('Přijmout vše')",
  "button::-p-text('Přijmout všechny')",
];

const CONTINUE_BUTTON_SELECTORS = [
  "button::-p-text('Continue with email')",
  "button::-p-text('Continue with Email')",
  "button::-p-text('Continue')",
  "button::-p-text('Pokračovat')",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Run the session check from Node so Perplexity redirects do not destroy the
// polling context right after the user submits the 6-digit code.
async function getSessionUserEmail(page: Page): Promise<string | null> {
  try {
    const cookies = await page.cookies("https://www.perplexity.ai/");
    if (cookies.length === 0) {
      return null;
    }

    const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
    const response = await fetch("https://www.perplexity.ai/api/auth/session", {
      headers: {
        Accept: "application/json",
        Cookie: cookieHeader,
      },
    });

    if (!response.ok) {
      return null;
    }

    const session = (await response.json()) as { user?: { email?: string } } | null;
    return session?.user?.email ?? null;
  } catch {
    return null;
  }
}

export async function login(page: Page, email: string): Promise<void> {
  console.log("Navigating to Perplexity...");
  await page.goto("https://www.perplexity.ai/");

  // Cookie banner — best-effort. Perplexity changes banner text/locale; if no
  // selector matches, login still works because the banner doesn't block focus.
  for (const sel of COOKIE_BANNER_SELECTORS) {
    try {
      await page.waitForSelector(sel, { timeout: 2500 });
      await page.click(sel);
      console.log(`Dismissed cookie banner via: ${sel}`);
      break;
    } catch {
      // try next selector
    }
  }

  // Email input
  await page.waitForSelector('input[type="email"]', { timeout: 30000 });
  await page.type('input[type="email"]', email);

  // "Continue with email" button — text varies, try variants
  for (const sel of CONTINUE_BUTTON_SELECTORS) {
    try {
      await page.waitForSelector(sel, { timeout: 5000 });
      await page.click(sel);
      console.log(`Clicked continue via: ${sel}`);
      break;
    } catch {
      // try next selector
    }
  }

  console.log("");
  console.log("==========================================================================");
  console.log("MANUAL STEP: complete login in the Puppeteer-opened Chrome window.");
  console.log("");
  console.log("  Check your email for a Perplexity login email. It contains:");
  console.log("    * a 6-digit CODE   <-- USE THIS");
  console.log("    * a magic-link button ('Sign in')   <-- DO NOT click this");
  console.log("");
  console.log("  TYPE THE CODE into the Perplexity login UI in the Chrome window");
  console.log("  this script just opened. Clicking the magic link in the email would");
  console.log("  log in your *regular* browser, NOT this Puppeteer-controlled one,");
  console.log("  and the script would never see a valid session.");
  console.log("");
  console.log("  Polling /api/auth/session every 5s for up to 5 min...");
  console.log("==========================================================================");
  console.log("");

  // Source-of-truth login check: poll /api/auth/session for a valid user object.
  // DOM-based detection (e.g. waiting for #ask-input) is unreliable because
  // Perplexity renders the search UI to anonymous users too.
  const start = Date.now();
  const timeoutMs = 5 * 60 * 1000;
  let userEmail: string | null = null;
  while (Date.now() - start < timeoutMs) {
    userEmail = await getSessionUserEmail(page);
    if (userEmail) {
      break;
    }
    await sleep(5000);
  }
  if (!userEmail) {
    throw new Error(
      "Login timeout (5 min) — /api/auth/session never returned a user. " +
        "Did you type the CODE into the Puppeteer Chrome window? " +
        "(Clicking the magic link in the email logs in your regular browser instead.)"
    );
  }
  console.log(`Successfully logged in as ${userEmail}`);
}
