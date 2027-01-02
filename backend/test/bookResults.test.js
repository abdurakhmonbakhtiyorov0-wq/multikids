import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "../test-support/api.js";
import { checkBookAnswer } from "../src/books/index.js";

const BOOK_POINTS = 5;
let t;
let starsFor;
before(async () => {
  t = await boot();
  ({ starsFor } = await import("../src/bookService.js")); // bazaga bog‘liq modul: faqat boot() dan keyin
});
after(async () => {
  await t?.stop();
});

const TOPIC = "matematika-2-1.q31-9"; // 6 ta savol
const G2 = { grade: 2, subject: "mathematics", mascot: "kitobdost" };
const open = async (token, topic = TOPIC, q = "") => (await t.call("GET", `/api/books/topics/${topic}/quiz${q ? `?q=${encodeURIComponent(q)}` : ""}`, { token })).body;
const right = (quiz, q) => checkBookAnswer({ quizId: quiz.quizId, questionId: q.id, answer: 0 }).correctIndex;
const send = (token, quiz, q, answer) => t.call("POST", "/api/books/answer", { token, body: { quizId: quiz.quizId, questionId: q.id, answer } });
async function play(token, quiz, wrong = 0) {
  let last;
  for (const [i, q] of quiz.questions.entries()) {
    const ok = right(quiz, q);
    last = await send(token, quiz, q, i < wrong ? (ok + 1) % q.options.length : ok);
    assert.equal(last.status, 200, JSON.stringify(last.body));
    if (i < quiz.questions.length - 1) assert.equal(last.body.result, null, "oxirgi javobgacha yakun yo‘q");
  }
  return last.body.result;
}
const me = async (token) => (await t.call("GET", "/api/me", { token })).body.user.child;

test("yulduzlar: 90% — 3, 60% — 2, kamida bitta — 1", () => {
  assert.deepEqual([10, 9, 8, 6, 5, 1, 0].map((n) => starsFor(n, 10)), [3, 3, 2, 2, 1, 1, 0]);
});

test("darslik mashqi: ball har savolga bir marta, yulduz va seriya saqlanadi, takroriy so‘rov hech narsani o‘zgartirmaydi", async () => {
  const { token } = await t.signup("bookpoints", G2);
  const one = await open(token);
  const r1 = await play(token, one, 2);
  assert.deepEqual([r1.correct, r1.total, r1.stars, r1.points], [4, 6, 2, 4 * BOOK_POINTS]);
  let c = await me(token);
  assert.equal(c.balance, 20);
  assert.equal(c.xp, 30);
  assert.equal(c.streak, 1);

  const q = one.questions.at(-1);
  const replay = await send(token, one, q, right(one, q));
  assert.equal(replay.body.result.points, 20, "takroriy so‘rovda o‘sha natija");
  assert.equal((await me(token)).balance, 20, "ball ikki marta qo‘shilmaydi");

  // Ikkinchi urinish: faqat oldin topilmagan 2 ta savol uchun
  assert.equal((await play(token, await open(token))).points, 2 * BOOK_POINTS);
  const r3 = await play(token, await open(token));
  assert.deepEqual([r3.points, r3.stars], [0, 3]);
  c = await me(token);
  assert.deepEqual([c.balance, c.xp], [30, 50]);

  // Yomonroq urinish eng yaxshi yulduzni tushirmaydi
  await play(token, await open(token), 6);
  assert.deepEqual((await t.call("GET", "/api/books/progress", { token })).body.done, { [TOPIC]: 3 });
});

test("parallel yuborilgan oxirgi javob va ikki oynadagi bir xil dars ballni ikki marta bermaydi", async () => {
  const { token } = await t.signup("bookrace", G2);
  const quizzes = [await open(token), await open(token)];
  for (const quiz of quizzes) for (const q of quiz.questions.slice(0, -1)) await send(token, quiz, q, right(quiz, q));
  const out = await Promise.all([...quizzes, ...quizzes].map((quiz) => send(token, quiz, quiz.questions.at(-1), right(quiz, quiz.questions.at(-1)))));
  assert.ok(out.every((r) => r.status === 200));
  assert.equal((await me(token)).balance, 6 * BOOK_POINTS);
});

test("boshqa bolaning mashqiga javob berib bo‘lmaydi; so‘z bo‘yicha qisman mashq darsni tugatmaydi", async () => {
  const a = await t.signup("booka", G2);
  const b = await t.signup("bookb", { grade: 1, subject: "reading", mascot: "kitobdost" });
  const quiz = await open(a.token);
  assert.equal((await send(b.token, quiz, quiz.questions[0], 0)).status, 404);

  const focused = await open(b.token, "oqish-1-1.jonajon-yurtim", "Samarqand");
  assert.equal(focused.focus, "Samarqand");
  assert.ok((await play(b.token, focused)).points > 0);
  assert.deepEqual((await t.call("GET", "/api/books/progress", { token: b.token })).body.done, {});
});

test("ota-ona bo‘limi: darslar, aniqlik, vaqt, qiyin darslar; kunlik limitga darslik vaqti ham kiradi", async () => {
  const { token } = await t.signup("bookparent", G2);
  const parent = await t.parentToken(token);
  const child = (await me(token)).id;
  const empty = (await t.call("GET", `/api/parent/overview?child=${child}`, { token, parent })).body;
  assert.deepEqual([empty.books.lessons, empty.books.accuracy, empty.books.history], [0, null, []]);

  const quiz = await open(token);
  await t.db.pool.query("UPDATE book_sessions SET started_at = now() - interval '5 hours' WHERE id = $1", [quiz.quizId]);
  await play(token, quiz, 4);
  const o = (await t.call("GET", `/api/parent/overview?child=${child}`, { token, parent })).body;
  assert.equal(o.books.lessons, 1);
  assert.equal(o.books.points, 2 * BOOK_POINTS);
  assert.equal(o.books.accuracy, 33);
  assert.equal(o.totals.minutes, 9, "ochiq qolgan sahifa: 6 savol × 90 soniyadan ko‘p emas");
  assert.equal(o.totals.activeDaysLast30, 1);
  assert.equal(o.totals.tests, 0);
  assert.equal(o.books.bySubject[0].done, 1);
  assert.ok(o.books.bySubject[0].total > 50);
  assert.equal(o.books.weak[0].topicId, TOPIC);
  assert.ok(o.books.history[0].topic.uz && o.books.history[0].topic.ru && o.books.history[0].book.uz);

  const w = (await t.call("GET", `/api/parent/insights?child=${child}`, { token, parent })).body.weekly;
  assert.deepEqual([w.current.tests, w.current.lessons, w.current.minutes, w.current.accuracy], [0, 1, 9, 33]);
  assert.equal(w.bestSubject.subject, "mathematics");

  await t.db.pool.query("UPDATE children SET daily_limit_min = 5 WHERE id = $1", [child]);
  const blocked = await t.call("GET", `/api/books/topics/${TOPIC}/quiz`, { token });
  assert.deepEqual([blocked.status, blocked.body.code], [423, "daily-limit"]);
});
