import { test, expect, type Page } from "@playwright/test";
import { loginViaApi } from "./helpers";

const board = (p: Page) => p.getByTestId("chess-board");
const whiteView = async (p: Page) => (await p.locator('[data-square="a1"]').boundingBox())!.y > (await p.locator('[data-square="a8"]').boundingBox())!.y;
/** Bosib yurish: avval dona, keyin katak (o‘yin boshidagi joylashuvda a1 va a8 ruhlari tomonni bildiradi). */
async function move(p: Page, from: string, to: string) {
  const white = await whiteView(p);
  for (const s of [from, to]) {
    const b = (await board(p).boundingBox())!;
    const f = "abcdefgh".indexOf(s[0]);
    const r = Number(s[1]) - 1;
    await p.mouse.click(b.x + ((white ? f : 7 - f) + 0.5) * (b.width / 8), b.y + ((white ? 7 - r : r) + 0.5) * (b.height / 8));
  }
}
const rank = (p: Page) => p.getByTestId("chess-moves");

/** O‘yin ekrani to‘liq sig‘adi: sahifa surilmaydi, doska, panel va tugmalar oyna ichida, bir-birini yopmaydi. */
async function expectFits(page: Page, name: string) {
  const r = await page.evaluate(() => {
    const d = document.documentElement;
    const box = (el: Element | null) => el?.getBoundingClientRect().toJSON() as DOMRect | undefined;
    const main = document.querySelector("main")!;
    return {
      w: innerWidth, h: innerHeight, sx: d.scrollWidth - innerWidth, sy: d.scrollHeight - innerHeight,
      board: box(document.querySelector('[data-testid="chess-board"]')), moves: box(document.querySelector('[data-testid="chess-moves"]')),
      me: box(document.querySelector('[data-testid="chess-me"]')), opp: box(document.querySelector('[data-testid="chess-opponent"]')),
      off: [...main.querySelectorAll("aside button, aside [role=toolbar]")].filter((el) => !el.closest('[data-testid="chess-moves"]')).map((el) => ({ t: (el.textContent || el.getAttribute("aria-label") || "").slice(0, 20), b: el.getBoundingClientRect() }))
        .filter((x) => x.b.width && (x.b.bottom > innerHeight + 1 || x.b.right > innerWidth + 1 || x.b.top < 0)).map((x) => x.t),
    };
  });
  expect(r.sx, `${name}: gorizontal skroll`).toBeLessThanOrEqual(0);
  expect(r.sy, `${name}: vertikal skroll`).toBeLessThanOrEqual(0);
  expect(r.off, `${name}: ekrandan chiqib ketgan tugmalar`).toEqual([]);
  for (const [k, b] of Object.entries({ board: r.board, moves: r.moves, me: r.me, opp: r.opp })) {
    expect(b, `${name}: ${k}`).toBeTruthy();
    expect(b!.top, `${name}: ${k} tepadan`).toBeGreaterThanOrEqual(0);
    expect(b!.bottom, `${name}: ${k} pastdan`).toBeLessThanOrEqual(r.h + 1);
    expect(b!.right, `${name}: ${k} o‘ngdan`).toBeLessThanOrEqual(r.w + 1);
  }
  expect(Math.abs(r.board!.width - r.board!.height), `${name}: doska kvadrat`).toBeLessThan(2);
  expect(r.board!.width, `${name}: doska o‘lchami`).toBeGreaterThan(Math.min(r.w, r.h) * 0.6);
}
const SCREENS: [string, number, number][] = [
  ["desktop", 1440, 900], ["laptop", 1280, 640], ["tablet", 820, 1180], ["tablet-land", 1180, 820], ["phone", 390, 780], ["phone-small", 360, 640], ["phone-land", 780, 360],
];
async function everyScreen(page: Page, stage: string) {
  for (const [name, width, height] of SCREENS) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `shots/chess-${stage}-${name}.png` });
    await expectFits(page, `${stage} ${name}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test("shaxmat: daraja → vaqt → robot bilan o‘yin, maslahat, qaytarish, taslim va tahlil", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await loginViaApi(page, request);
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Shaxmat" }).first().click();
  await expect(page.getByRole("heading", { name: "Shaxmatni qanday o‘ynaysan?" })).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: "shots/chess-levels.png" });
  await page.getByRole("button", { name: /400/ }).click();
  await page.getByRole("button", { name: "O‘ynash" }).click();
  await page.screenshot({ path: "shots/chess-time.png" });
  await page.getByRole("button", { name: /10 daqiqa/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Raqib qidirilmoqda" })).toBeVisible();
  await page.screenshot({ path: "shots/chess-search.png" });
  await page.getByRole("button", { name: /Robot bilan hoziroq/ }).click();
  await expect(board(page)).toBeVisible();
  await expect(page.getByTestId("chess-opponent")).toContainText("Robot");

  // Rang tasodifiy: qora bo‘lsak, robot birinchi yuradi
  const white = await whiteView(page);
  const plies = () => rank(page).getByRole("button").count();
  if (!white) await expect.poll(plies, { timeout: 30_000 }).toBe(1);
  const base = white ? 0 : 1;
  await move(page, white ? "a2" : "a7", white ? "a3" : "a6");
  await expect.poll(plies, { timeout: 30_000 }).toBe(base + 2);
  await everyScreen(page, "play");

  await page.getByRole("button", { name: "Maslahat" }).click();
  await expect(page.getByTestId("chess-speech")).toContainText("Mana bu yurishni ko‘rib chiq", { timeout: 20_000 });
  await page.screenshot({ path: "shots/chess-hint.png" });
  await page.getByRole("button", { name: "Qaytarish" }).click();
  await expect.poll(plies).toBe(base);
  await move(page, white ? "h2" : "h7", white ? "h3" : "h6");
  await expect.poll(plies, { timeout: 30_000 }).toBe(base + 2);

  // Sahifa yangilansa — o‘yin joyidan davom etadi
  await page.reload();
  await expect.poll(plies, { timeout: 30_000 }).toBe(base + 2);

  await page.getByRole("button", { name: "Taslim" }).click();
  await page.getByRole("button", { name: "Ha, taslim" }).click();
  await expect(page.getByTestId("chess-result")).toContainText("Mag‘lubiyat");
  await expect(page.getByTestId("chess-result")).toContainText("Mashq o‘yini");
  await expect(page.getByTestId("chess-speech")).not.toBeEmpty();
  await page.getByRole("button", { name: "O‘yinni tahlil qilish" }).click();
  await expect(page.getByTestId("chess-summary")).toBeVisible({ timeout: 40_000 });
  await page.getByRole("button", { name: "Yangi o‘yin" }).click();
  await expect(page.getByRole("heading", { name: "Necha daqiqa o‘ynaymiz?" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("shaxmat: ikki bola onlayn topishadi, mot, qahramon gapi, reyting va tahlil", async ({ browser, request }) => {
  const pages: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext({ baseURL: "http://localhost:3100", viewport: { width: 1440, height: 900 } })).newPage();
    await loginViaApi(page, request);
    await page.goto("/shaxmat");
    await page.getByRole("button", { name: /800/ }).click();
    await page.getByRole("button", { name: "O‘ynash" }).click();
    pages.push(page);
  }
  await pages[0].getByRole("button", { name: /5 daqiqa/ }).click();
  await expect(pages[0].getByRole("status").filter({ hasText: "Raqib qidirilmoqda" })).toBeVisible();
  await pages[1].getByRole("button", { name: /5 daqiqa/ }).click();
  for (const p of pages) {
    await expect(board(p)).toBeVisible();
    await expect(p.getByTestId("chess-opponent")).not.toContainText("Robot");
  }
  const [w, b] = (await whiteView(pages[0])) ? pages : [pages[1], pages[0]];
  const line: [Page, string, string][] = [[w, "f2", "f3"], [b, "e7", "e5"], [w, "g2", "g4"], [b, "d8", "h4"]];
  for (const [i, [p, from, to]] of line.entries()) {
    await move(p, from, to);
    for (const q of pages) await expect.poll(() => rank(q).getByRole("button").count()).toBe(i + 1);
  }
  await expect(b.getByTestId("chess-result")).toContainText("G‘alaba!");
  await expect(b.getByTestId("chess-speech")).toContainText("Mot!");
  await expect(w.getByTestId("chess-result")).toContainText("Mag‘lubiyat");
  await expect(w.getByTestId("chess-speech")).toContainText(/\S/);
  await expect(b.getByTestId("chess-result")).toContainText("Reyting +");
  await everyScreen(b, "won");
  await w.screenshot({ path: "shots/chess-lost.png" });
  await w.getByLabel("Qorong‘i mavzu").first().click();
  await w.waitForTimeout(400);
  await w.screenshot({ path: "shots/chess-dark.png" });

  await b.getByRole("button", { name: "O‘yinni tahlil qilish" }).click();
  await expect(b.getByTestId("chess-summary")).toBeVisible({ timeout: 40_000 });
  await b.getByTestId("chess-moves").getByRole("button").nth(2).click();
  await expect(b.getByTestId("chess-speech")).toContainText("Qo‘pol xato");
  await everyScreen(b, "review");
  await b.locator("main").getByRole("button", { name: "Chiqish" }).click();
  await expect(b.getByText("Oxirgi o‘yinlar")).toBeVisible();
  await b.screenshot({ path: "shots/chess-home.png", fullPage: true });
  for (const p of pages) await p.context().close();
});

test("shaxmat: do‘st xonasi, sudrab yurish, oldindan yurish, piyodani farzinga aylantirish", async ({ browser, request }) => {
  const pages: Page[] = [];
  for (let i = 0; i < 2; i++) {
    const page = await (await browser.newContext({ baseURL: "http://localhost:3100", viewport: { width: 1280, height: 720 } })).newPage();
    await loginViaApi(page, request);
    await page.goto("/shaxmat");
    await page.getByRole("button", { name: /1200/ }).click();
    pages.push(page);
  }
  const [a, c] = pages;
  await a.getByRole("button", { name: "Xona ochib, kod olish" }).click();
  await a.getByRole("button", { name: /3 daqiqa/ }).click();
  const code = ((await a.getByRole("button", { name: "Kodni nusxalash" }).textContent()) ?? "").trim();
  expect(code).toMatch(/^\d{5}$/);
  await c.getByLabel("Do‘st kodi").fill(code);
  await c.locator("main").getByRole("button", { name: "Kirish" }).click();
  for (const p of pages) await expect(board(p)).toBeVisible();
  const [w, b] = (await whiteView(a)) ? [a, c] : [c, a];
  const count = (n: number) => Promise.all(pages.map((q) => expect.poll(() => rank(q).getByRole("button").count()).toBe(n)));
  // Sudrab yurish: a2 → a4
  const box = (await board(w).boundingBox())!;
  const cell = box.width / 8;
  await w.mouse.move(box.x + cell / 2, box.y + cell * 6.5);
  await w.mouse.down();
  await w.mouse.move(box.x + cell / 2, box.y + cell * 5, { steps: 4 });
  await w.mouse.move(box.x + cell / 2, box.y + cell * 4.5, { steps: 4 });
  await w.mouse.up();
  await count(1);
  // Oqlar navbatni kutmay a4xb5 ni belgilab qo‘yadi; qora b5 yurgach o‘zi bajariladi
  await move(w, "a4", "b5");
  await move(b, "b7", "b5");
  await count(3);
  await move(b, "a7", "a6");
  await count(4);
  const rest: [Page, string, string][] = [[w, "b5", "a6"], [b, "h7", "h6"], [w, "a6", "a7"], [b, "h6", "h5"]];
  for (const [i, [p, from, to]] of rest.entries()) {
    await move(p, from, to);
    await count(5 + i);
  }
  await move(w, "a7", "b8");
  await w.getByRole("button", { name: "Farzin" }).click();
  await count(9);
  await expect(b.locator('[data-piece="wq"]')).toHaveCount(2);
  await b.screenshot({ path: "shots/chess-promoted.png" });
  await b.getByRole("button", { name: "Taslim" }).click();
  await b.getByRole("button", { name: "Ha, taslim" }).click();
  await expect(w.getByTestId("chess-result")).toContainText("G‘alaba!");
  for (const p of pages) await p.context().close();
});
