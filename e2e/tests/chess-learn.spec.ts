import { test, expect, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { API, loginViaApi } from "./helpers";

const { Chess } = createRequire(`${process.cwd()}/../backend/package.json`)("chess.js") as typeof import("../../backend/node_modules/chess.js");
const PUZZLES = Object.values(JSON.parse(readFileSync("../backend/src/chessPuzzles.json", "utf8")) as Record<string, string[][]>).flat();

const board = (p: Page) => p.getByTestId("chess-board");
const speech = (p: Page) => p.getByTestId("chess-speech");
async function tapSquare(p: Page, s: string, flip = false) {
  const b = (await board(p).boundingBox())!;
  const f = "abcdefgh".indexOf(s[0]);
  const r = Number(s[1]) - 1;
  await p.mouse.click(b.x + ((flip ? 7 - f : f) + 0.5) * (b.width / 8), b.y + ((flip ? r : 7 - r) + 0.5) * (b.height / 8));
}
async function move(p: Page, m: string, flip = false) {
  await tapSquare(p, m.slice(0, 2), flip);
  await tapSquare(p, m.slice(2, 4), flip);
  if (m[4]) await p.getByRole("button", { name: { q: "Farzin", r: "Ruh", b: "Fil", n: "Ot" }[m[4]]! }).click();
}
const SCREENS: [string, number, number][] = [["desktop", 1440, 900], ["laptop", 1280, 640], ["tablet", 820, 1180], ["phone", 390, 780], ["phone-small", 360, 640], ["phone-land", 780, 360]];
/** Har ekranda: sahifa surilmaydi, doska va hamma tugmalar oyna ichida, tugmalar bir-birini va doskani yopmaydi. */
async function everyScreen(page: Page, stage: string) {
  for (const [name, width, height] of SCREENS) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `shots/chess-${stage}-${name}.png` });
    const r = await page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const b = box(document.querySelector('[data-testid="chess-board"]')!);
      const s = box(document.querySelector('[data-testid="chess-speech"]')!);
      const inside = (x: DOMRect) => x.top >= -1 && x.left >= -1 && x.bottom <= innerHeight + 1 && x.right <= innerWidth + 1;
      const btns = [...document.querySelectorAll("main aside button")].filter((e) => !e.closest('[data-testid="chess-moves"]') && box(e).width);
      const hit = (x: DOMRect, y: DOMRect) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
      return {
        scroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
        board: [b.width, b.height], boardIn: inside(b), speechIn: inside(s),
        out: btns.filter((e) => !inside(box(e))).map((e) => e.textContent || e.getAttribute("aria-label")),
        over: btns.filter((e) => hit(box(e), b) || hit(box(e), s)).map((e) => e.textContent || e.getAttribute("aria-label")),
      };
    });
    const at = `${stage} ${name}`;
    expect(Math.max(...r.scroll), `${at}: skroll`).toBeLessThanOrEqual(0);
    expect(r.boardIn && r.speechIn, `${at}: doska va gap ekranda`).toBe(true);
    expect(Math.abs(r.board[0] - r.board[1]), at).toBeLessThan(2);
    expect(r.board[0], at).toBeGreaterThan(Math.min(width, height) * 0.55);
    expect(r.out, `${at}: ekrandan chiqqan`).toEqual([]);
    expect(r.over, `${at}: ustma-ust`).toEqual([]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
const setLevel = (request: import("@playwright/test").APIRequestContext, token: string, level: number) => request.put(`${API}/api/chess/level`, { data: { level }, headers: { Authorization: `Bearer ${token}` } });

test("shaxmat darslari: ro‘yxat, katak topish, yulduz yig‘ish, savol, xato va maslahat, ball", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await loginViaApi(page, request);
  await page.goto("/shaxmat");
  await page.getByRole("link", { name: /Shaxmatni o‘rganish/ }).click();
  await expect(page.getByRole("heading", { name: "Shaxmatni noldan o‘rganamiz" })).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: "shots/chess-lessons.png", fullPage: true });
  await expect(page.getByRole("button", { name: /^2\. Ruh/ })).toBeDisabled();

  const next = page.getByRole("button", { name: /Davom etish|Darsni tugatish/ });
  await page.getByRole("button", { name: "Birinchi darsni boshlash" }).click();
  for (let i = 0; i < 4; i++) await next.click();
  await expect(speech(page)).toContainText("d5 katagini bos");
  await tapSquare(page, "e5");
  await expect(speech(page)).toContainText("Bu e5 katagi");
  for (const s of ["d5", "c3", "g7"]) {
    await tapSquare(page, s);
    await next.click();
  }
  await expect(page.getByTestId("lesson-result")).toContainText("+15 ball");
  await expect(page.getByRole("img", { name: "2 yulduz" })).toBeVisible();
  await everyScreen(page, "lesson-done");

  // Ruh: yulduzlar
  await page.getByRole("button", { name: /Keyingi dars/ }).click();
  await everyScreen(page, "lesson-say");
  await next.click();
  await expect(page.locator("[data-star]")).toHaveCount(2);
  await everyScreen(page, "lesson-stars");
  for (const m of ["a1a6", "a6f6"]) await move(page, m);
  await next.click();
  for (const m of ["c2e2", "e2e7", "e7c7"]) await move(page, m);
  await next.click();
  for (const m of ["a1a5", "a5e5", "e5e2"]) await move(page, m);
  await next.click();
  await expect(page.getByTestId("lesson-result")).toBeVisible();
  await expect(page.getByRole("img", { name: "3 yulduz" })).toBeVisible();

  // Qolgan darslarni API orqali o‘tib, yurishli va savolli darsni tekshiramiz
  const token = await page.evaluate(() => localStorage.getItem("bilimdon-token"));
  for (const id of ["bishop", "queen", "king", "knight", "pawn", "setup", "capture", "check", "escape"]) expect((await request.post(`${API}/api/chess/lessons/${id}`, { data: { stars: 3 }, headers: { Authorization: `Bearer ${token}` } })).ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("button", { name: /^12\. Mot/ }).click();
  await next.click();
  await move(page, "a1a7");
  await expect(speech(page)).toContainText("oxirgi qatorga chiqsin");
  await expect(page.locator('[data-piece="wr"]')).toHaveAttribute("data-square", "a1");
  await move(page, "a1a8");
  await next.click();
  await move(page, "a7g7");
  await next.click();
  await expect(page.getByTestId("lesson-result")).toBeVisible();
  await page.getByRole("button", { name: /Keyingi dars/ }).click();
  await next.click();
  await everyScreen(page, "lesson-quiz");
  await page.getByRole("button", { name: "Oqlar", exact: true }).click();
  await page.getByRole("button", { name: "Hech kim, durang" }).click();
  await expect(speech(page)).toContainText("patdan ehtiyot");
  expect(errors).toEqual([]);
});

test("mehmon ham birinchi darsni o‘ta oladi, keyingi bo‘lim uchun hisob so‘raladi", async ({ page }) => {
  await page.goto("/shaxmat/organish");
  await page.getByRole("button", { name: /9\. Olish va himoya/ }).click();
  await expect(page.getByText("Keyingi darslar ochilishi", { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Birinchi darsni boshlash" }).click();
  await expect(speech(page)).toContainText("Salom!");
});

test("kun masalasi: xato yurish qaytadi, maslahat, yechish va ball", async ({ page, request }) => {
  const { token } = await loginViaApi(page, request);
  await setLevel(request, token, 800);
  const p = await (await request.get(`${API}/api/chess/puzzle`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const sol = PUZZLES.find((x) => x[1] === p.fen)![2].split(" ");
  const flip = p.fen.split(" ")[1] === "w";
  await page.goto("/shaxmat");
  await page.getByRole("link", { name: /Kun masalasi/ }).click();
  const c = new Chess(p.fen);
  const play = (m: string) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  play(sol[0]);
  await expect(board(page)).toHaveAttribute("data-fen", c.fen());
  await expect(speech(page)).toContainText("Eng kuchli yurishni top");
  await page.waitForTimeout(300);
  await everyScreen(page, "puzzle");
  const bad = c.moves({ verbose: true }).find((m) => m.from + m.to !== sol[1].slice(0, 4) && !m.promotion && !m.san.includes("#"))!;
  await move(page, bad.from + bad.to, flip);
  await expect(speech(page)).toContainText("Bu emas");
  await expect(board(page)).toHaveAttribute("data-fen", c.fen());
  await page.getByRole("button", { name: "Maslahat" }).click();
  await expect(page.locator(`[data-mark="${sol[1].slice(0, 2)}"]`)).toBeVisible();
  for (let i = 1; i < sol.length; i += 2) {
    await move(page, sol[i], flip);
    play(sol[i]);
    if (sol[i + 1]) play(sol[i + 1]);
    await expect(board(page)).toHaveAttribute("data-fen", c.fen());
    await page.waitForTimeout(250);
  }
  await expect(page.getByTestId("puzzle-result")).toContainText("Yechildi");
  await expect(page.getByTestId("puzzle-result")).toContainText("+10 ball");
  await everyScreen(page, "puzzle-done");
});

test("jonli o‘yinlar: ro‘yxatda chiqadi, tomoshabin yurishlarni va natijani ko‘radi", async ({ page, request }) => {
  const players = [];
  for (let i = 0; i < 2; i++) {
    const { token } = await loginViaApi(page, request);
    await setLevel(request, token, 1200);
    players.push((path: string, data?: unknown) => request.fetch(`${API}/api/chess${path}`, { method: data ? "POST" : "GET", data, headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()));
  }
  await players[0]("/find", { timeSec: 180 });
  const g = await players[1]("/find", { timeSec: 180 });
  const [w, b] = g.me.color === "w" ? [players[1], players[0]] : players;
  await w(`/${g.id}/move`, { move: "f2f3", ply: 0 });
  await b(`/${g.id}/move`, { move: "e7e5", ply: 1 });

  const { token } = await loginViaApi(page, request);
  await setLevel(request, token, 800);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/shaxmat");
  const card = page.locator(`[data-testid="live-game"][href*="${g.id}"]`);
  await expect(card).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "shots/chess-home.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: "shots/chess-home-phone.png", fullPage: true });
  await card.click();
  await expect(page.getByTestId("chess-moves").getByRole("button")).toHaveCount(2);
  await everyScreen(page, "watch");
  await w(`/${g.id}/move`, { move: "g2g4", ply: 2 });
  await expect(page.getByTestId("chess-moves").getByRole("button")).toHaveCount(3);
  await b(`/${g.id}/move`, { move: "d8h4", ply: 3 });
  await expect(speech(page)).toContainText("yutdi!");
  await expect(page.getByText("Tugadi", { exact: true })).toBeVisible();
});
