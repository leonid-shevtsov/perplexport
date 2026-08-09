import { Page } from "puppeteer";

export async function login(page: Page, email: string): Promise<void> {
  console.log("Navigating to Perplexity...");
  await page.goto("https://www.perplexity.ai/", {
    waitUntil: "networkidle2",
  });

  // Cookie consent - try multiple possible button texts
  try {
    const cookieBtn = await page.waitForSelector(
      'button::-p-text("Allow all"), button::-p-text("Accept All Cookies"), button::-p-text("Allow All")',
      { timeout: 5000 }
    );
    if (cookieBtn) {
      await cookieBtn.click();
      console.log("Accepted cookies");
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch {
    console.log("No cookie consent banner found, continuing...");
  }

  // Close Google One Tap popup if it appears
  try {
    const closeBtn = await page.waitForSelector(
      '#credential_picker_container iframe',
      { timeout: 3000 }
    );
    if (closeBtn) {
      // Try to dismiss the Google One Tap by clicking elsewhere or closing it
      await page.evaluate(() => {
        const container = document.getElementById('credential_picker_container');
        if (container) container.remove();
      });
      console.log("Dismissed Google One Tap popup");
    }
  } catch {
    console.log("No Google One Tap popup found, continuing...");
  }

  // Click "Sign In" button/link in the sidebar
  try {
    const signInBtn = await page.waitForSelector(
      'button::-p-text("Sign In"), a::-p-text("Sign In"), span::-p-text("Sign In")',
      { timeout: 10000 }
    );
    if (signInBtn) {
      await signInBtn.click();
      console.log("Clicked Sign In");
      await new Promise((r) => setTimeout(r, 2000));
    }
  } catch {
    console.log("Could not find Sign In button, looking for email input directly...");
  }

  // Wait for email input and enter credentials
  await page.waitForSelector('input[type="email"]', { timeout: 30000 });
  await page.type('input[type="email"]', email);

  // Click the login submit button - try multiple possible texts
  try {
    const submitBtn = await page.waitForSelector(
      'button::-p-text("Continue with email"), button::-p-text("Submit"), button[type="submit"]',
      { timeout: 10000 }
    );
    if (submitBtn) {
      await submitBtn.click();
    }
  } catch {
    // Try pressing Enter as fallback
    await page.keyboard.press("Enter");
  }

  // Wait for code input to appear
  await page.waitForSelector(
    'input[placeholder="Enter Code"], input[type="text"], input[name="code"]',
    { timeout: 30000 }
  );

  console.log(
    "Check your email and enter code in the window.\nWaiting for you to enter the email code and login to succeed..."
  );

  // Wait for successful login - user enters code and page navigates
  await page.waitForNavigation({ timeout: 120000 });

  // Wait for the main page to be ready after login
  try {
    await page.waitForSelector('textarea, #ask-input, [placeholder*="Ask"]', {
      timeout: 30000,
    });
  } catch {
    // If we can't find the input, wait a bit and check if we're logged in by URL
    await new Promise((r) => setTimeout(r, 5000));
  }

  console.log("Successfully logged in");
}
