import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { loginAs } from "./support/accounts";

/** Name Necklace fonts, "Many customers": a list of names, a design for each, all printed together on A4. */
const SHOTS = process.env.SHOTS_DIR;
const NAMES = ["Basith", "Ayesha", "Nimal", "Dilini", "Fathima", "Kasun", "Jo", "Christopher", "Sanduni", "Zara", "Amal", "Ruwan", "Hiruni", "Maya", "Ishara", "Tharindu", "Nadeesha", "Omar", "Priya", "Lakshmi"];
const MM = 96 / 25.4;
const customer = (page: Page, place: number, name: string) => page.getByRole("listitem", { name: `${place}. ${name}`, exact: true });
const pagesIn = async (pdf: Buffer) => (await PDFDocument.load(pdf)).getPageCount();

test("twenty names, a design for each, one A4 page at real size", async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await loginAs(page, "SALES");
  await page.goto("/name-necklaces");
  await page.getByRole("link", { name: "Many customers" }).click();
  await expect(page).toHaveURL(/\/name-necklaces\/list$/);

  // One name in letters the designs do not have stays in the box; the rest are added.
  await page.getByLabel("One name on each line").fill([...NAMES.map((n, i) => `${i + 1}. ${n}`), "සිතුමි"].join("\n"));
  await page.getByRole("button", { name: "Add to the list" }).click();
  await expect(page.getByText("Not added: සිතුමි.")).toBeVisible();
  await expect(page.getByLabel("One name on each line")).toHaveValue("සිතුමි");
  await expect(page.getByRole("heading", { name: "2. 20 customers" })).toBeVisible();
  await expect(page.getByText("20 still to choose a design.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print at exact size" })).toBeDisabled();

  const [picture] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download the 12 designs for Ayesha" }).click()]);
  expect(picture.suggestedFilename()).toBe("Ayesha-necklace-designs.png");
  expect(readFileSync(await picture.path()).readUInt32BE(16)).toBe(1440);

  // Customer 1 says design 2, customer 2 says design 5, and so on.
  const chosen = NAMES.map((_, i) => (i === 0 ? 2 : i === 1 ? 5 : (i % 12) + 1));
  for (const [i, name] of NAMES.entries()) await customer(page, i + 1, name).getByLabel("Design chosen").selectOption(String(chosen[i]));
  await customer(page, 1, "Basith").getByLabel("Customer or note").fill("18K yellow gold, Mrs Perera");
  await expect(page.getByText("Every customer has a design.")).toBeVisible();
  await expect(page.getByText("20 necklaces on 1 A4 page, each at its exact size.")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Design \d+ for / })).toHaveCount(20);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/list.png`, fullPage: true });

  // It is still there after leaving the page.
  await page.reload();
  await expect(page.getByText("20 necklaces on 1 A4 page, each at its exact size.")).toBeVisible();

  const save = async (name: string) => {
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name }).click()]);
    if (SHOTS) await d.saveAs(`${SHOTS}/${d.suggestedFilename()}`);
    return readFileSync(await d.path());
  };
  expect(await pagesIn(await save("Printable (PDF)"))).toBe(1);
  expect((await save("Editable (SVG)")).toString().match(/<path /g)).toHaveLength(20);

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("aside")).toBeHidden();
  const cells = page.locator("[data-print-job] [data-necklace]");
  await expect(cells).toHaveCount(20);
  await expect(cells.nth(0)).toContainText("1. BasithDesign 2, 40 x");
  await expect(cells.nth(0)).toContainText("18K yellow gold, Mrs Perera");
  await expect(cells.nth(1)).toContainText("2. AyeshaDesign 5, 40 x");
  expect((await cells.nth(1).locator("svg").boundingBox())!.width / MM).toBeCloseTo(40, 1);
  expect((await page.locator("[data-print-job] [data-ruler]").boundingBox())!.width / MM).toBeCloseTo(50, 1);
  // Nothing is cut off at the side of its own space.
  expect(await cells.locator("p").evaluateAll((ps) => ps.filter((p) => p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 2).map((p) => p.textContent))).toEqual([]);
  expect(await pagesIn(await page.pdf({ preferCSSPageSize: true, ...(SHOTS ? { path: `${SHOTS}/list-printed.pdf` } : {}) }))).toBe(1);
  await page.emulateMedia({ media: "screen" });

  // One width for all, one left out, and wider ones need more paper.
  await page.getByLabel("Same width for all, mm").fill("70");
  await page.getByRole("button", { name: "Use for all" }).click();
  await customer(page, 3, "Nimal").getByLabel("Print this one").uncheck();
  await expect(page.getByText(/^19 necklaces on [2-4] A4 pages, each at its exact size\./)).toBeVisible();
  await page.emulateMedia({ media: "print" });
  expect((await cells.nth(0).locator("svg").boundingBox())!.width / MM).toBeCloseTo(70, 1);
  const sheets = await page.locator("[data-print-job] .label-print-page").count();
  expect(await pagesIn(await page.pdf({ preferCSSPageSize: true }))).toBe(sheets);
  await page.emulateMedia({ media: "screen" });

  // Printed ones leave the list, and can come back.
  await page.getByRole("button", { name: "Printed, take these 19 off the list" }).click();
  await expect(page.getByRole("heading", { name: "2. 1 customer" })).toBeVisible();
  await page.getByText("Printed (19)").click();
  await page.getByRole("button", { name: "Put Zara back on the list" }).click();
  await expect(customer(page, 2, "Zara").getByLabel("Design chosen")).toHaveValue("10");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove Nimal" }).click();
  await expect(page.getByRole("heading", { name: "2. 1 customer" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("roles that neither sell nor make necklaces are refused, and so is the drawing itself", async ({ page, browser }) => {
  // What an allowed person's browser sends, sent again by someone who is not allowed.
  await loginAs(page, "CRAFTSMAN");
  await page.goto("/name-necklaces/list");
  await page.getByLabel("One name on each line").fill("Basith");
  const [sent] = await Promise.all([page.waitForRequest((r) => Boolean(r.headers()["next-action"])), page.getByRole("button", { name: "Add to the list" }).click()]);
  const answer = async (p: Page) =>
    (await p.request.post("/name-necklaces/list", { headers: { "next-action": sent.headers()["next-action"], "content-type": "text/plain;charset=UTF-8" }, data: sent.postData()! })).text();
  expect(await answer(page)).toContain("[true]");

  const other = await (await browser.newContext()).newPage();
  await loginAs(other, "ACCOUNTANT");
  await other.goto("/name-necklaces/list");
  await expect(other.getByText("You don't have access to this page.")).toBeVisible();
  await expect(other.getByLabel("One name on each line")).toHaveCount(0);
  expect(await answer(other)).not.toContain("[true]");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("each customer's picture and the sheet go to the share window", async ({ page }) => {
    await page.addInitScript(() => {
      const shared: string[] = [];
      Object.assign(window, { shared });
      Object.assign(Navigator.prototype, { canShare: () => true, share: async ({ files }: { files: File[] }) => void files.forEach((f) => shared.push(`${f.name} ${f.size > 1000}`)) });
    });
    await loginAs(page, "OWNER");
    await page.goto("/name-necklaces/list");
    await page.getByLabel("One name on each line").fill("Basith\nAyesha\nNimal");
    await page.getByRole("button", { name: "Add to the list" }).click();
    await page.getByRole("button", { name: "Share the 12 designs for Ayesha" }).click();
    const shared = () => page.evaluate(() => (window as unknown as { shared: string[] }).shared);
    await expect.poll(shared).toEqual(["Ayesha-necklace-designs.png true"]);
    await customer(page, 2, "Ayesha").getByLabel("Design chosen").selectOption("5");
    await page.getByRole("button", { name: "Share PDF" }).click();
    await expect.poll(async () => (await shared())[1]).toBe("name-necklaces-1.pdf true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/list-phone.png`, fullPage: true });
  });
});
