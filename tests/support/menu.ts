import type { Page } from "@playwright/test";

/** Opens a section of the grouped side menu (src/lib/navSections.ts) if it is closed. */
export async function openMenuSection(page: Page, name: string) {
  const button = page.locator("aside nav").getByRole("button", { name: new RegExp(`^${name}`) });
  if ((await button.getAttribute("aria-expanded")) === "false") await button.click();
}
