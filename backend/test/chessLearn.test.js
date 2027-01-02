import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { boot } from "../test-support/api.js";

let t, learn;
before(async () => {
  t = await boot();
  learn = await import("../src/chessLearn.js"); // bazaga bog‘liq modul: faqat boot() dan keyin
});
after(async () => {
  await t?.stop();
});

const G = { grade: 2, subject: "mathematics", mascot: "kitobdost", gender: "boy" };
async function player(name, level = 800) {
  const p = await t.signup(name, G);
  const call = async (method, path, body) => (await t.call(method, `/api/chess${path}`, { token: p.token, body }));
  if (level) await call("PUT", "/level", { level });
  return { ...p, call, points: async () => (await t.call("GET", "/api/me", { token: p.token })).body.user.child.balance };
}
const solution = async (p) => {
  const { rows } = await t.db.pool.query("SELECT puzzle FROM chess_puzzles WHERE parent_id = $1 ORDER BY day DESC LIMIT 1", [p.user.id]);
  return Object.values(learn.PUZZLES).flat().find((x) => x[0] === rows[0].puzzle)[2].split(" ");
};

test("masalalar bazasi: har darajada yetarli, yurishlar qonuniy, o‘quvchi yurishi bilan tugaydi", () => {
  for (const [level, list] of Object.entries(learn.PUZZLES)) {
    assert.ok(list.length >= 300, `${level}: ${list.length}`);
    for (const [id, fen, line, rating] of list) {
      const c = new Chess(fen);
      const moves = line.split(" ");
      assert.equal(moves.length % 2, 0, id);
      for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      assert.ok(Math.abs(rating - level) <= 260, `${id}: ${rating}`);
    }
  }
  assert.deepEqual([100, 590, 610, 1010, 1790, 3000].map(learn.puzzleLevel), [400, 400, 800, 1200, 1600, 2000]);
  assert.notEqual(learn.puzzleFor("2027-01-02", 800)[0], learn.puzzleFor("2027-01-03", 800)[0]);
});

test("kun masalasi: darajaga mos, yechim oldindan berilmaydi, xato va to‘g‘ri yurish, ball bir marta", async () => {
  const none = await player("pza", null);
  assert.equal((await none.call("GET", "/puzzle")).body.code, "chess-level");
  const a = await player("pzb", 1600);
  const p = (await a.call("GET", "/puzzle")).body;
  assert.equal(p.level, 1600);
  assert.equal(p.status, "open");
  assert.equal(p.theme, null);
  assert.equal(p.played.length, 1);
  // Kun davomida daraja almashsa ham masala o‘sha
  await a.call("PUT", "/level", { level: 400 });
  assert.equal((await a.call("GET", "/puzzle")).body.fen, p.fen);

  const sol = await solution(a);
  const c = new Chess(p.fen);
  c.move({ from: sol[0].slice(0, 2), to: sol[0].slice(2, 4), promotion: sol[0][4] });
  const wrong = c.moves({ verbose: true }).find((m) => m.from + m.to + (m.promotion ?? "") !== sol[1] && !m.san.includes("#"));
  const w = (await a.call("POST", "/puzzle/move", { move: wrong.from + wrong.to + (wrong.promotion ?? ""), step: 0 })).body;
  assert.equal(w.correct, false);
  assert.equal(w.mistakes, 1);
  assert.equal((await a.call("POST", "/puzzle/move", { move: "a1a1", step: 0 })).status, 400);

  const before = await a.points();
  let r;
  for (let i = 1; i < sol.length; i += 2) {
    r = (await a.call("POST", "/puzzle/move", { move: sol[i], step: (i - 1) / 2 })).body;
    assert.equal(r.correct, true);
  }
  assert.equal(r.status, "solved");
  assert.equal(r.points, 20, "bitta xato bilan");
  assert.deepEqual(r.played, sol);
  assert.equal(r.streak, 1);
  assert.equal(r.crowd, 1);
  assert.ok(r.week.at(-1).solved && r.theme);
  assert.equal(await a.points(), before + 20);
  assert.equal((await a.call("POST", "/puzzle/move", { move: sol[1], step: 0 })).body.correct, null, "qayta yuborilsa ball qo‘shilmaydi");
  assert.equal(await a.points(), before + 20);
  assert.equal((await a.call("GET", "")).body.puzzle, "solved");

  // Kecha ham yechgan bo‘lsa — ikki kun ketma-ket
  await t.db.pool.query("INSERT INTO chess_puzzles (person_id, parent_id, day, level, puzzle, status) SELECT person_id, parent_id, day - 1, level, puzzle, 'solved' FROM chess_puzzles WHERE parent_id = $1", [a.user.id]);
  assert.equal((await a.call("GET", "/puzzle")).body.streak, 2);
});

test("kun masalasi: maslahat va yechimni ko‘rsatish", async () => {
  const a = await player("pzc", 800);
  await a.call("GET", "/puzzle");
  const sol = await solution(a);
  const h = (await a.call("POST", "/puzzle/hint", {})).body;
  assert.deepEqual(h.hint, { from: sol[1].slice(0, 2), to: null });
  assert.equal((await a.call("POST", "/puzzle/hint", { full: true })).body.hint.to, sol[1].slice(2, 4));
  const r = (await a.call("POST", "/puzzle/reveal")).body;
  assert.equal(r.status, "revealed");
  assert.deepEqual(r.played, sol);
  assert.equal(r.points, 0);
  assert.equal(r.streak, 0);
});

test("darslar: birinchi marta ball, yulduz faqat ko‘payadi, noma’lum dars rad etiladi", async () => {
  const a = await player("lsa", null);
  const before = await a.points();
  assert.deepEqual((await a.call("GET", "/lessons")).body.done, {});
  assert.equal((await a.call("POST", "/lessons/rook", { stars: 2 })).body.points, learn.LESSON_POINTS);
  assert.equal((await a.call("POST", "/lessons/rook", { stars: 3 })).body.points, 0);
  const r = (await a.call("POST", "/lessons/rook", { stars: 1 })).body;
  assert.equal(r.done.rook, 3);
  assert.equal(await a.points(), before + learn.LESSON_POINTS);
  assert.equal((await a.call("POST", "/lessons/nope", { stars: 3 })).status, 404);
  assert.equal((await a.call("POST", "/lessons/rook", { stars: 9 })).status, 400);
  assert.deepEqual((await a.call("GET", "")).body.lessons, { done: 1, total: learn.LESSONS.length });
});

test("jonli o‘yinlar: begona ko‘radi, o‘yinchining o‘zi ro‘yxatda ko‘rmaydi, tomosha o‘yinga ta’sir qilmaydi", async () => {
  const a = await player("lva");
  const b = await player("lvb");
  const eye = await player("lvc", null);
  const first = (await a.call("POST", "/find", { timeSec: 300 })).body;
  assert.equal((await eye.call("GET", `/live/${first.id}`)).status, 404, "kutayotgan o‘yin ko‘rinmaydi");
  const m = (await b.call("POST", "/find", { timeSec: 300 })).body;
  const [w, k] = m.me.color === "w" ? [b, a] : [a, b];
  const ids = async (p) => (await p.call("GET", "/live")).body.games.map((g) => g.id);
  assert.ok(!(await ids(eye)).includes(m.id), "hali yurish yo‘q");
  await w.call("POST", `/${m.id}/move`, { move: "f2f3", ply: 0 });
  assert.ok((await ids(eye)).includes(m.id));
  assert.ok(!(await ids(a)).includes(m.id));
  await k.call("POST", `/${m.id}/move`, { move: "e7e5", ply: 1 });
  const seen = async () => (await t.db.pool.query("SELECT turn_seen_at, (SELECT max(seen_at) FROM chess_seats WHERE game_id = id) AS s FROM chess_games WHERE id = $1", [m.id])).rows[0];
  const was = await seen();
  const v = (await eye.call("GET", `/live/${m.id}`)).body;
  assert.deepEqual(v.moves, ["f2f3", "e7e5"]);
  assert.equal(v.white.color, "w");
  assert.equal(JSON.stringify(v).includes("parent"), false, "shaxsiy ma’lumot chiqmaydi");
  assert.deepEqual(await seen(), was);
  await w.call("POST", `/${m.id}/move`, { move: "g2g4", ply: 2 });
  await k.call("POST", `/${m.id}/move`, { move: "d8h4", ply: 3 });
  const end = (await eye.call("GET", `/live/${m.id}`)).body;
  assert.equal(end.status, "finished");
  assert.equal(end.winner, "b");
  assert.equal(end.reason, "checkmate");
  assert.ok(!(await ids(eye)).includes(m.id));
});
