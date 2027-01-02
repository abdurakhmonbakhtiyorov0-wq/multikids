import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "../test-support/api.js";

let t, chess;
before(async () => {
  t = await boot();
  chess = await import("../src/chess.js"); // bazaga bog‘liq modul: faqat boot() dan keyin
});
after(async () => {
  await t?.stop();
});

const G = { grade: 2, subject: "mathematics", mascot: "kitobdost", gender: "boy" };
async function player(name, level = 800) {
  const p = await t.signup(name, G);
  const call = async (method, path, body) => (await t.call(method, `/api/chess${path}`, { token: p.token, body }));
  if (level) assert.equal((await call("PUT", "/level", { level })).body.player.rating, level);
  return { ...p, call };
}
const age = (id, sec) => t.db.pool.query("UPDATE chess_games SET last_move_at = last_move_at - make_interval(secs => $2), turn_seen_at = turn_seen_at - make_interval(secs => $2) WHERE id = $1", [id, sec]);
/** Ikki o‘yinchini juftlab, { w, b, id } qaytaradi. */
async function pair(a, b, timeSec = 300) {
  const w = (await a.call("POST", "/find", { timeSec })).body;
  assert.equal(w.status, "waiting");
  const m = (await b.call("POST", "/find", { timeSec })).body;
  assert.equal(m.id, w.id);
  assert.equal(m.status, "active");
  return m.me.color === "w" ? { id: m.id, w: b, b: a } : { id: m.id, w: a, b };
}
async function play(g, moves, from = 0) {
  let r;
  for (const [i, move] of moves.entries()) {
    r = await ((from + i) % 2 ? g.b : g.w).call("POST", `/${g.id}/move`, { move, ply: from + i });
    assert.equal(r.status, 200, `${move}: ${JSON.stringify(r.body)}`);
  }
  return r.body;
}
const LONG = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3", "d7d6", "b1d2", "a7a6"];

test("Elo va robot kuchi; taxta natijalari", () => {
  assert.equal(chess.eloDelta(800, 800, 1, 0), 20);
  assert.equal(chess.eloDelta(800, 800, 0, 20), -12);
  assert.ok(chess.eloDelta(400, 1200, 1, 20) > chess.eloDelta(1200, 400, 1, 20));
  assert.deepEqual([120, 812, 9999].map(chess.botEloFor), [300, 800, 2400]);
  assert.deepEqual(chess.boardResult(chess.replayMoves(["f2f3", "e7e5", "g2g4", "d8h4"])), { winner: "b", reason: "checkmate" });
  const rep = ["g1f3", "g8f6", "f3g1", "f6g8"];
  assert.equal(chess.boardResult(chess.replayMoves([...rep, ...rep])).reason, "repetition");
});

test("daraja tanlanmaguncha o‘ynab bo‘lmaydi; noto‘g‘ri daraja va vaqt rad etiladi", async () => {
  const a = await player("cha", null);
  assert.equal((await a.call("GET", "")).body.player, null);
  assert.equal((await a.call("POST", "/find", { timeSec: 300 })).body.code, "chess-level");
  assert.equal((await a.call("PUT", "/level", { level: 999 })).status, 400);
  await a.call("PUT", "/level", { level: 400 });
  assert.equal((await a.call("POST", "/find", { timeSec: 77 })).status, 400);
});

test("onlayn o‘yin: navbat, yurish qoidalari, mot, reyting va ball", async () => {
  const a = await player("chb");
  const b = await player("chc");
  const far = await player("chfar", 2000);
  const g = await pair(a, b);
  const f = (await far.call("POST", "/find", { timeSec: 300 })).body;
  assert.notEqual(f.id, g.id);

  assert.equal((await g.b.call("POST", `/${g.id}/move`, { move: "e7e5", ply: 0 })).status, 409, "navbat oqlarda");
  assert.equal((await g.w.call("POST", `/${g.id}/move`, { move: "e2e5", ply: 0 })).body.code, "illegal");
  assert.equal((await far.call("POST", `/${g.id}/move`, { move: "e2e4", ply: 0 })).status, 404, "begona aralasha olmaydi");
  assert.equal((await g.w.call("POST", `/${g.id}/move`, { move: "e2e4", ply: 0, bot: true })).status, 409, "odam o‘rniga robot yura olmaydi");

  await play(g, LONG.slice(0, 1));
  const again = await g.w.call("POST", `/${g.id}/move`, { move: "e2e4", ply: 0 });
  assert.deepEqual([again.status, again.body.moves], [200, ["e2e4"]], "qayta yuborilgan yurish ikki marta qo‘llanmaydi");
  await play(g, ["e7e5", "f1c4", "b8c6", "d1h5", "a7a6", "a2a3", "h7h6", "h2h3", "b7b6"], 1);
  const end = await play(g, ["h5f7"], 10);
  assert.deepEqual([end.status, end.result, end.reason, end.me.ratingDelta, end.me.points], ["finished", "win", "checkmate", 20, 30]);
  const lost = (await g.b.call("GET", `/${g.id}`)).body;
  assert.deepEqual([lost.result, lost.me.ratingDelta, lost.me.points], ["loss", -20, 10]);
  const lobby = (await g.w.call("GET", "")).body;
  assert.deepEqual([lobby.player.rating, lobby.player.wins, lobby.active, lobby.history[0].id, lobby.history[0].moves], [820, 1, null, g.id, 6]);
  assert.equal((await g.w.call("GET", `/${g.id}`)).body.me.points, 30);
  assert.equal((await t.call("GET", "/api/me", { token: g.w.token })).body.user.child.balance, 30);
});

test("ikki o‘yinchi bir vaqtda navbatga tursa — birlashtiriladi", async () => {
  const a = await player("chd", 1200);
  const b = await player("che", 1200);
  const x = (await a.call("POST", "/find", { timeSec: 180 })).body;
  // b ning o‘yini "parallel" ochilgandek: a ning o‘yini vaqtincha ko‘rinmay turadi
  await t.db.pool.query("UPDATE chess_games SET status = 'cancelled' WHERE id = $1", [x.id]);
  const y = (await b.call("POST", "/find", { timeSec: 180 })).body;
  await t.db.pool.query("UPDATE chess_games SET status = 'waiting' WHERE id = $1", [x.id]);
  const merged = (await b.call("GET", `/${y.id}`)).body;
  assert.deepEqual([merged.id, merged.status], [x.id, "active"]);
  assert.equal((await b.call("GET", `/${y.id}`)).body.id, x.id, "eski havola yangi o‘yinga olib boradi");
});

test("soat: birinchi yurishlargacha yurmaydi, keyin vaqt tugasa yutqaziladi; ketib qolgan raqib", async () => {
  const g = await pair(await player("chf"), await player("chg"), 60);
  await play(g, LONG.slice(0, 1));
  await age(g.id, 20);
  await play(g, LONG.slice(1, 2), 1);
  let v = (await g.w.call("GET", `/${g.id}`)).body;
  assert.deepEqual(v.clocks.b, 60_000, "birinchi yurish vaqti hisoblanmaydi");
  await age(g.id, 30);
  await play(g, LONG.slice(2, 3), 2);
  v = (await g.b.call("GET", `/${g.id}`)).body;
  assert.ok(v.clocks.w > 28_000 && v.clocks.w <= 30_500, `oqlar soati: ${v.clocks.w}`);
  await age(g.id, 61);
  v = (await g.b.call("GET", `/${g.id}`)).body;
  assert.deepEqual([v.result, v.reason], ["loss", "timeout"]);

  const h = await pair(g.w, g.b, 600);
  await play(h, LONG.slice(0, 2));
  await t.db.pool.query("UPDATE chess_seats SET seen_at = now() - interval '50 seconds' WHERE game_id = $1 AND color = 'w'", [h.id]);
  v = (await h.b.call("GET", `/${h.id}`)).body;
  assert.deepEqual([v.result, v.reason, v.me.points], ["win", "abandoned", 0]);
});

test("durang taklifi, taslim bo‘lish, yurishsiz bekor qilish", async () => {
  const a = await player("chh");
  const b = await player("chi");
  let g = await pair(a, b);
  assert.equal((await g.w.call("POST", `/${g.id}/resign`)).body.status, "cancelled");
  g = await pair(a, b);
  await play(g, LONG);
  assert.equal((await g.w.call("POST", `/${g.id}/draw`, { action: "offer" })).status, 409, "erta taklif");
  await play(g, ["a2a3", "c5a7", "h2h3", "h7h6", "b2b3", "c8d7", "c1b2", "d8e7"], 12);
  await g.w.call("POST", `/${g.id}/draw`, { action: "offer" });
  assert.equal((await g.b.call("GET", `/${g.id}`)).body.drawOffer, "opponent");
  assert.equal((await g.b.call("POST", `/${g.id}/draw`, { action: "decline" })).body.drawOffer, null);
  await g.w.call("POST", `/${g.id}/draw`, { action: "offer" });
  const d = (await g.b.call("POST", `/${g.id}/draw`, { action: "accept" })).body;
  assert.deepEqual([d.result, d.reason, d.me.ratingDelta, d.me.points], ["draw", "agreed", 0, 15]);
  g = await pair(a, b);
  await play(g, LONG.slice(0, 2));
  assert.equal((await g.b.call("POST", `/${g.id}/resign`)).body.result, "loss");
});

test("robot: kuchi reytingga teng, yordam olinsa mashq bo‘ladi, vaqtini kutib yutib bo‘lmaydi", async () => {
  const a = await player("chj", 1600);
  const w = (await a.call("POST", "/find", { timeSec: 600 })).body;
  const g = (await a.call("POST", "/find", { timeSec: 600, bot: true })).body;
  assert.equal(g.id, w.id, "kutayotgan o‘yinning o‘ziga robot qo‘shiladi");
  assert.deepEqual([g.kind, g.opponent.bot, g.opponent.rating], ["bot", true, 1600]);
  assert.equal((await a.call("POST", "/find", { timeSec: 60 })).body.id, g.id, "davom etayotgan o‘yinga qaytadi");
  const mine = g.me.color === "w" ? 0 : 1;
  const step = (move, ply) => a.call("POST", `/${g.id}/move`, { move, ply, bot: ply % 2 !== mine });
  for (const [i, m] of LONG.slice(0, 2 + mine + 1).entries()) assert.equal((await step(m, i)).status, 200);
  let n = 3 + mine;
  await age(g.id, 3000);
  const idle = (await a.call("GET", `/${g.id}`)).body;
  assert.equal(idle.status, "active", "robot navbatida o‘yin muzlab turadi");
  assert.equal((await step(LONG[n], n)).status, 200);
  n++;
  const undo = (await a.call("POST", `/${g.id}/assist`, { action: "undo" })).body;
  assert.deepEqual([undo.moves.length, undo.assisted], [n - 2, true]);
  const end = (await a.call("POST", `/${g.id}/resign`)).body;
  assert.deepEqual([end.result, end.me.ratingDelta, end.me.points], ["loss", 0, 0]);
  assert.equal((await a.call("GET", "")).body.player.losses, 0);
});

test("do‘st xonasi kodi; kunlik limit; profil o‘chsa reyting ham o‘chadi", async () => {
  const a = await player("chk", 400);
  const b = await player("chl", 2000);
  const room = (await a.call("POST", "/room", { timeSec: 300 })).body;
  assert.match(room.code, /^\d{5}$/);
  assert.equal((await b.call("POST", "/join", { code: "1" })).status, 400);
  const g = (await b.call("POST", "/join", { code: room.code })).body;
  assert.deepEqual([g.id, g.status, g.kind, g.code], [room.id, "active", "friend", null], "do‘st bilan reyting farqi to‘sqinlik qilmaydi");
  await a.call("POST", `/${g.id}/resign`);
  const { rows } = await t.db.pool.query("UPDATE children SET paused_until = now() + interval '1 hour' WHERE parent_id = $1 RETURNING person_id", [a.user.id]);
  assert.equal((await a.call("POST", "/find", { timeSec: 300 })).status, 423);
  await t.call("DELETE", "/api/parent/account", { token: a.token, parent: await t.parentToken(a.token), body: { password: "secret123", confirm: a.email } });
  assert.equal((await t.db.pool.query("SELECT 1 FROM chess_players WHERE person_id = $1", [rows[0].person_id])).rowCount, 0);
});
