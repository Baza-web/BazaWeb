import { expect, test, type Download, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loginAs } from "./support/accounts";
import { openMenuSection } from "./support/menu";

/** Name Necklace fonts: type a name, send the client one picture, print the number they answer with. */
const SHOTS = process.env.SHOTS_DIR;

async function saved(page: Page, button: string | RegExp): Promise<{ download: Download; data: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  return { download, data: readFileSync(await download.path()) };
}
const pngSize = (data: Buffer) => [data.readUInt32BE(16), data.readUInt32BE(20)];

test("a name becomes 12 numbered designs, one picture for the client, and a real-size print of the chosen one", async ({ page }) => {
  test.setTimeout(90_000);
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(`${m.text()} ${m.location().url}`));

  await loginAs(page, "SALES");
  await openMenuSection(page, "Orders & workshop");
  await page.getByRole("link", { name: "Name Necklace fonts", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Name Necklace fonts" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download for client" })).toHaveCount(0);

  await page.getByLabel("Name on the necklace").fill("Basith");
  await expect(page.getByRole("heading", { name: "The designs for Basith" })).toBeVisible();
  await expect(page).toHaveURL(/name=Basith/);
  const cards = page.getByRole("button", { name: /^Design \d+, / });
  await expect(cards).toHaveCount(12);

  const sheet = await saved(page, "Download for client");
  expect(sheet.download.suggestedFilename()).toBe("Basith-necklace-designs.png");
  expect(pngSize(sheet.data)).toEqual([1440, 2450]);
  if (SHOTS) await sheet.download.saveAs(`${SHOTS}/client-picture.png`);

  // The same picture is on the page, and tapping it saves it too.
  const shown = page.getByRole("img", { name: "All 12 numbered designs for Basith" });
  await expect(shown).toBeVisible();
  expect(await shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1440, 2450]);
  expect((await saved(page, "Save this picture")).data.equals(sheet.data)).toBe(true);

  // The client answers "5".
  await page.getByRole("button", { name: "5", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Design 5 for Basith" })).toBeVisible();
  await page.getByLabel("Width in mm").fill("45");
  await page.getByLabel("Note for the workshop").fill("18K yellow gold, 18 inch chain");
  await expect(page.getByLabel("Height in mm")).toHaveValue(/^1\d(\.\d)?$/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/page.png`, fullPage: true });

  const cut = (await saved(page, "Download SVG")).data.toString();
  expect(cut).toMatch(/<svg [^>]*width="45mm" height="[\d.]+mm"/);
  expect(cut.match(/ d="([^"]+)"/)![1]).toBe(await cards.nth(4).locator("path").getAttribute("d"));
  const one = await saved(page, "Download PNG");
  expect(one.download.suggestedFilename()).toBe("Basith-design-5.png");
  expect(pngSize(one.data)[0]).toBe(1600);

  const paper = await saved(page, "Download PDF");
  expect(paper.download.suggestedFilename()).toBe("Basith-design-5-crafting-45mm.pdf");
  expect(paper.data.subarray(0, 5).toString()).toBe("%PDF-");
  if (SHOTS) await paper.download.saveAs(`${SHOTS}/printable.pdf`);

  // Printed: only the workshop sheet, one page, and the necklace measures 45 mm on paper.
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("aside")).toBeHidden();
  const job = page.locator("[data-print-job]");
  await expect(job).toContainText("Name necklace: Basith");
  await expect(job).toContainText("Design 5 (Pacifico), 45 mm wide");
  await expect(job).toContainText("Crafting: cut the name out of metal");
  await expect(job).toContainText("18K yellow gold, 18 inch chain");
  const box = (await job.locator("[data-real-size] svg").boundingBox())!;
  expect(box.width / (96 / 25.4)).toBeCloseTo(45, 1);
  const pdf = await page.pdf({ preferCSSPageSize: true, ...(SHOTS ? { path: `${SHOTS}/workshop.pdf` } : {}) });
  expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "screen" });

  // Or by height: the width follows, and paper shows the height that was typed.
  await page.getByLabel("Height in mm").fill("12.5");
  await page.getByLabel("Note for the workshop").focus();
  await expect(page.getByLabel("Height in mm")).toHaveValue("12.5");
  await page.getByRole("radio", { name: /^Engraving/ }).check();
  await page.emulateMedia({ media: "print" });
  await expect(job).toContainText("12.5 mm high");
  await expect(job).toContainText("Engraving: engrave the name into the plate");
  await expect(job).not.toContainText("separate parts");
  const byHeight = (await job.locator("[data-real-size] svg").boundingBox())!;
  expect(byHeight.height / (96 / 25.4)).toBeCloseTo(12.5, 1);
  await page.emulateMedia({ media: "screen" });

  // The largest necklace with the longest note still leaves the 50 mm check line on the page, below the note.
  await page.getByLabel("Note for the workshop").fill("Rose gold plated ".repeat(20).slice(0, 300));
  await page.getByLabel("Name on the necklace").fill("Jo");
  await expect(page.getByRole("heading", { name: "Design 5 for Jo" })).toBeVisible();
  await page.getByLabel("Height in mm").fill("999");
  await page.getByLabel("Height in mm").blur();
  await expect(page.getByLabel("Height in mm")).toHaveValue(/^1\d\d(\.\d)?$/);
  await page.emulateMedia({ media: "print" });
  const noteBox = (await job.getByText("Rose gold plated").boundingBox())!;
  const ruler = (await job.locator("[data-ruler]").boundingBox())!;
  expect(ruler.width / (96 / 25.4)).toBeCloseTo(50, 1);
  expect(noteBox.y + noteBox.height).toBeLessThan(ruler.y);
  expect((await page.pdf({ preferCSSPageSize: true, ...(SHOTS ? { path: `${SHOTS}/largest.pdf` } : {}) })).toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "screen" });

  // Another name keeps the chosen number; a design card can be tapped too.
  await page.getByLabel("Name on the necklace").fill("Dil");
  await expect(page.getByRole("heading", { name: "Design 5 for Dil" })).toBeVisible();
  await expect(page.getByRole("img", { name: "All 12 numbered designs for Dil" })).toBeVisible();
  await cards.nth(1).click();
  await expect(page.getByRole("heading", { name: "Design 2 for Dil" })).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Design 2 for Dil" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("letters the designs do not have are explained, and typed code stays plain text", async ({ page }) => {
  await loginAs(page, "CRAFTSMAN");
  await page.goto("/name-necklaces");
  await page.getByLabel("Name on the necklace").fill("සිතුමි");
  await expect(page.getByText("These designs have English letters only.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download for client" })).toHaveCount(0);

  await page.goto(`/name-necklaces?name=${encodeURIComponent("<b>Al</b>")}&design=999&name=x`);
  await expect(page.getByRole("heading", { name: "The designs for <b>Al</b>" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Which number did the client choose?" })).toBeVisible();
});

test("roles that neither sell nor make necklaces are refused at the address itself", async ({ page }) => {
  await loginAs(page, "ACCOUNTANT");
  await expect(page.getByRole("link", { name: "Name Necklace fonts", includeHidden: true })).toHaveCount(0);
  await page.goto("/name-necklaces?name=Basith&design=5");
  await expect(page.getByText("You don't have access to this page.")).toBeVisible();
  await expect(page.getByLabel("Name on the necklace")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("the files go to the phone's own share window", async ({ page }) => {
    // The test browser has no share window, so note down what would be handed to it.
    await page.addInitScript(() => {
      const shared: string[] = [];
      Object.assign(window, { shared });
      Object.assign(Navigator.prototype, {
        canShare: () => true,
        share: async ({ files }: { files: File[] }) => void files.forEach((f) => shared.push(`${f.name} ${f.type} ${f.size > 1000}`)),
      });
    });
    await loginAs(page, "OWNER");
    await page.goto("/name-necklaces?name=Basith&design=5", { waitUntil: "networkidle" });
    const shared = () => page.evaluate(() => (window as unknown as { shared: string[] }).shared);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect.poll(shared).toEqual(["Basith-necklace-designs.png image/png true"]);
    for (const kind of ["PDF", "SVG"]) await page.getByRole("button", { name: `Share ${kind}` }).click();
    await expect.poll(async () => (await shared()).slice(1)).toEqual([
      "Basith-design-5-crafting-40mm.pdf application/pdf true",
      "Basith-design-5-crafting-40mm.svg image/svg+xml true",
    ]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone.png`, fullPage: true });
  });
});
