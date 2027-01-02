import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "../test-support/api.js";

let t;
let botState, decide, eloDelta, scoreStep, DUEL_SECONDS;
before(async () => {
  t = await boot();
  ({ botState, decide, eloDelta, scoreStep, DUEL_SECONDS } = await import("../src/duel.js")); // bazaga bog‘liq modul: faqat boot() dan keyin
});
after(async () => {
  await t?.stop();
});

const RUN = Date.now().toString(36);
const profile = { grade: 2, subject: "mathematics", mascot: "kitobdost", gender: "boy" };
const startNow = (id) => t.db.pool.query("UPDATE duels SET starts_at = now() - interval '1 second', ends_at = now() + interval '60 seconds' WHERE id = $1", [id]);
const endNow = (id) => t.db.pool.query("UPDATE duels SET ends_at = now() - interval '10 seconds' WHERE id = $1", [id]);

async function correctFor(duel) {
  const { arrangeOptions } = await import("../src/quizEngine.js");
  const { rows } = await t.db.pool.query("SELECT options, correct_index FROM questions WHERE id = $1", [duel.question.id]);
  return arrangeOptions(duel.id, duel.question.id, rows[0].options.uz, rows[0].correct_index).correctIndex;
}

test("duel: ball, kombo, robot va Elo hisoblari", () => {
  let s = { answered: 0, correct: 0, combo: 0, bestCombo: 0, score: 0 };
  for (const ok of [true, true, true, false, true]) s = scoreStep(s, ok);
  assert.deepEqual(s, { answered: 5, correct: 4, combo: 1, bestCombo: 3, score: 10 + 10 + 15 + 10 });
  assert.deepEqual(decide({ score: 30, correct: 3 }, { score: 30, correct: 2 }), ["win", "loss"]);
  assert.deepEqual(decide({ score: 30, correct: 3 }, { score: 30, correct: 3 }), ["draw", "draw"]);
  assert.equal(eloDelta(1000, 1000, 1), 16);
  assert.equal(eloDelta(1000, 1000, 0), -16);
  // Robot natijasi bir xil urug‘da har doim bir xil, vaqt o‘tishi bilan kamaymaydi, kuchli robot ko‘proq yechadi
  const a = botState("x", 2, 30);
  assert.deepEqual(a, botState("x", 2, 30));
  assert.ok(botState("x", 2, DUEL_SECONDS).answered >= a.answered);
  assert.ok(botState("y", 3, DUEL_SECONDS).answered > botState("y", 1, DUEL_SECONDS).answered);
});

test("duel: ikki begona o‘quvchi navbatda juftlanadi, javob beradi, g‘olib ball va reyting oladi", async () => {
  const a = await t.signup(`duela${RUN}`, profile);
  const b = await t.signup(`duelb${RUN}`, profile);

  const lobby = await t.call("GET", "/api/duel", { token: a.token });
  assert.equal(lobby.status, 200, JSON.stringify(lobby.body));
  assert.equal(lobby.body.stats.rating, 1000);
  assert.equal(lobby.body.stats.rank.id, "bronze");

  const w = await t.call("POST", "/api/duel/find", { token: a.token, body: { subject: "mathematics" } });
  assert.equal(w.status, 200, JSON.stringify(w.body));
  assert.equal(w.body.status, "waiting");
  assert.equal(w.body.opponent, null);
  // Qayta bosilsa — o‘sha duel (ikkinchisi ochilmaydi)
  assert.equal((await t.call("POST", "/api/duel/find", { token: a.token, body: { subject: "mathematics" } })).body.id, w.body.id);

  // Boshqa fan tanlagan o‘quvchi bu duelga tushmaydi
  const other = await t.signup(`duelc${RUN}`, profile);
  const o = await t.call("POST", "/api/duel/find", { token: other.token, body: { subject: "english" } });
  assert.notEqual(o.body.id, w.body.id);
  await t.call("POST", `/api/duel/${o.body.id}/leave`, { token: other.token });

  const m = await t.call("POST", "/api/duel/find", { token: b.token, body: { subject: "mathematics" } });
  assert.equal(m.body.id, w.body.id);
  assert.equal(m.body.status, "active");
  assert.equal(m.body.opponent.name, "Ali");
  assert.equal(m.body.question, null); // 3-2-1 sanog‘i

  // Boshlanmasdan javob berib bo‘lmaydi
  assert.equal((await t.call("POST", `/api/duel/${w.body.id}/answer`, { token: a.token, body: { index: 0, answer: 0 } })).status, 409);
  await startNow(w.body.id);

  // A: 4 ta to‘g‘ri; B: 1 ta to‘g‘ri, 1 ta xato
  let da = (await t.call("GET", `/api/duel/${w.body.id}`, { token: a.token })).body;
  assert.equal(da.question.index, 0);
  for (let i = 0; i < 4; i++) {
    const r = await t.call("POST", `/api/duel/${w.body.id}/answer`, { token: a.token, body: { index: i, answer: await correctFor(da) } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.last.correct, true);
    da = r.body;
  }
  assert.equal(da.me.score, 10 + 10 + 15 + 15);
  // Bir savolga ikki marta javob berib bo‘lmaydi
  assert.equal((await t.call("POST", `/api/duel/${w.body.id}/answer`, { token: a.token, body: { index: 0, answer: 0 } })).status, 409);

  let db = (await t.call("GET", `/api/duel/${w.body.id}`, { token: b.token })).body;
  assert.equal(db.opponent.score, 50); // raqib balli jonli ko‘rinadi
  const right = await correctFor(db);
  db = (await t.call("POST", `/api/duel/${w.body.id}/answer`, { token: b.token, body: { index: 0, answer: right } })).body;
  const wrong = ((await correctFor(db)) + 1) % db.question.options.length;
  db = (await t.call("POST", `/api/duel/${w.body.id}/answer`, { token: b.token, body: { index: 1, answer: wrong } })).body;
  assert.equal(db.last.correct, false);
  assert.equal(db.me.combo, 0);

  // Reaksiya: faqat ro‘yxatdagilar
  assert.equal((await t.call("POST", `/api/duel/${w.body.id}/react`, { token: b.token, body: { emoji: "🔥" } })).body.ok, true);
  assert.equal((await t.call("POST", `/api/duel/${w.body.id}/react`, { token: b.token, body: { emoji: "salom" } })).status, 400);
  assert.equal((await t.call("GET", `/api/duel/${w.body.id}`, { token: a.token })).body.opponent.reaction, "🔥");

  // Vaqt tugadi: natija
  await endNow(w.body.id);
  const fa = (await t.call("GET", `/api/duel/${w.body.id}`, { token: a.token })).body;
  assert.equal(fa.status, "finished");
  assert.equal(fa.me.result, "win");
  assert.equal(fa.me.ratingDelta, 16);
  assert.equal(fa.me.points, 30);
  const fb = (await t.call("GET", `/api/duel/${w.body.id}`, { token: b.token })).body;
  assert.equal(fb.me.result, "loss");
  assert.equal(fb.me.ratingDelta, -16);
  assert.equal(fb.me.points, 10);
  // Qayta so‘ralsa — ikki marta hisoblanmaydi
  await t.call("GET", `/api/duel/${w.body.id}`, { token: a.token });
  const la = (await t.call("GET", "/api/duel", { token: a.token })).body;
  assert.equal(la.stats.rating, 1016);
  assert.equal(la.stats.wins, 1);
  assert.equal(la.stats.streak, 1);
  assert.equal(la.history[0].result, "win");
  assert.equal(la.history[0].opponentScore, 10);
  assert.ok(la.leaderboard[0].rating > 1000 && la.leaderboard.every((r, i, all) => !i || all[i - 1].rating >= r.rating));
  const me = (await t.call("GET", "/api/me", { token: a.token })).body.user;
  assert.equal(me.child.balance, 30);
});

test("duel: bir vaqtda navbatga turgan ikki o‘quvchi keyingi so‘rovda birlashtiriladi", async () => {
  const p = { ...profile, grade: 1 };
  const a = await t.signup(`mergea${RUN}`, p);
  const b = await t.signup(`mergeb${RUN}`, p);
  const da = (await t.call("POST", "/api/duel/find", { token: a.token, body: { subject: null } })).body;
  // Poyga holatini taqlid qilamiz: B ham alohida kutayotgan duel ochgan
  const { rows } = await t.db.pool.query("SELECT id FROM children WHERE parent_id = $1", [b.user.id]);
  const dbuel = await t.db.pool.query(
    "INSERT INTO duels (grade, subject, question_ids, created_by) SELECT grade, subject, question_ids, $2 FROM duels WHERE id = $1 RETURNING id",
    [da.id, rows[0].id],
  );
  await t.db.pool.query("INSERT INTO duel_players (duel_id, seat, child_id, parent_id, name, mascot) VALUES ($1, 0, $2, $3, 'Ali', 'kitobdost')", [dbuel.rows[0].id, rows[0].id, b.user.id]);
  const mr = await t.call("GET", `/api/duel/${dbuel.rows[0].id}`, { token: b.token });
  assert.equal(mr.status, 200, JSON.stringify(mr.body));
  const merged = mr.body;
  assert.equal(merged.id, da.id);
  assert.equal(merged.status, "active");
  assert.equal(merged.me.seat, 1);
  const again = (await t.call("GET", `/api/duel/${da.id}`, { token: a.token })).body;
  assert.equal(again.status, "active");
  assert.equal(again.opponent.seat, 1);
  // Eski id bo‘yicha so‘rov ham yangi duelga olib boradi
  assert.equal((await t.call("GET", `/api/duel/${dbuel.rows[0].id}`, { token: b.token })).body.id, da.id);
});

test("duel: robot bilan va do‘st bilan (kod orqali)", async () => {
  const a = await t.signup(`duelbot${RUN}`, profile);
  const w = await t.call("POST", "/api/duel/find", { token: a.token, body: { subject: null } });
  assert.equal(w.body.status, "waiting");
  // Kutib turgan duel robotli duelga aylanadi
  const r = await t.call("POST", "/api/duel/find", { token: a.token, body: { subject: null, bot: true } });
  assert.equal(r.body.id, w.body.id);
  assert.equal(r.body.kind, "bot");
  assert.equal(r.body.opponent.bot, true);
  await t.db.pool.query("UPDATE duels SET starts_at = now() - interval '30 seconds', ends_at = now() + interval '30 seconds' WHERE id = $1", [r.body.id]);
  const mid = (await t.call("GET", `/api/duel/${r.body.id}`, { token: a.token })).body;
  assert.ok(mid.opponent.answered > 0, "robot javob beryapti");
  await endNow(r.body.id);
  const done = (await t.call("GET", `/api/duel/${r.body.id}`, { token: a.token })).body;
  assert.equal(done.status, "finished");
  assert.equal(done.me.result, "loss");
  assert.equal(done.me.ratingDelta, 0); // robot reytingga ta’sir qilmaydi
  assert.equal(done.me.points, 0); // birorta ham javob bermagan — ball yo‘q

  const host = await t.signup(`duelhost${RUN}`, profile);
  const friend = await t.signup(`duelfriend${RUN}`, { ...profile, grade: 3 });
  const room = await t.call("POST", "/api/duel/room", { token: host.token, body: { subject: "mathematics" } });
  assert.match(room.body.code, /^\d{5}$/);
  // Kodli xona ochiq navbatga tushmaydi
  const stranger = await t.signup(`duelstr${RUN}`, profile);
  const s = await t.call("POST", "/api/duel/find", { token: stranger.token, body: { subject: "mathematics" } });
  assert.notEqual(s.body.id, room.body.id);
  assert.equal((await t.call("POST", "/api/duel/join", { token: friend.token, body: { code: "00000" } })).status, 404);
  const j = await t.call("POST", "/api/duel/join", { token: friend.token, body: { code: room.body.code } });
  assert.equal(j.status, 200, JSON.stringify(j.body));
  assert.equal(j.body.id, room.body.id);
  assert.equal(j.body.kind, "friend");
  assert.equal(j.body.status, "active");

  // Begona odam boshqa duelni ko‘ra olmaydi
  assert.equal((await t.call("GET", `/api/duel/${room.body.id}`, { token: stranger.token })).status, 404);
  // Mehmon duelga kira olmaydi
  assert.equal((await t.call("GET", "/api/duel")).status, 401);
});

test("mehmon: darsliklar ro‘yxati va namunaviy savollar ochiq, mashq uchun kirish kerak", async () => {
  const books = await t.call("GET", "/api/books?grade=4");
  assert.equal(books.status, 200);
  assert.equal(books.body.books.length, 10);
  assert.ok(books.body.books.every((b) => b.grade === 4));
  assert.equal((await t.call("GET", "/api/books?grade=9")).status, 400);
  const search = await t.call("GET", "/api/books/search?subject=mathematics&q=kasr&grade=4");
  assert.ok(search.body.topics.length > 0);
  assert.equal((await t.call("GET", `/api/books/topics/${search.body.topics[0].topicId}/quiz`)).status, 401);
  const sample = await t.call("GET", "/api/public/sample?grade=2");
  assert.equal(sample.status, 200);
  assert.equal(sample.body.questions.length, 5);
  assert.ok(sample.body.questions.every((q) => q.options.length >= 2 && q.correctIndex < q.options.length));
});
