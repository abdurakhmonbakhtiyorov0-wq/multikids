// Shaxmat: begona o‘quvchi (navbat), do‘st (5 xonali kod) yoki robot bilan o‘yin.
// Qoidalar, soat va natija — serverda. Robotning yurishini o‘yinchining brauzeridagi dvigatel topadi, server uning
// qoidaga mosligini tekshiradi. Holat bazada; mijoz raqib yurishini qisqa oraliqda so‘rab turadi.
import crypto from "node:crypto";
import { Chess } from "chess.js";
import { pool, tx } from "./db.js";
import { ApiError } from "./errors.js";
import { dayInZone } from "./quizEngine.js";
import { grantPoints } from "./rewards.js";

export const LEVELS = [400, 800, 1200, 1600, 2000];
export const TIMES = [600, 60, 300, 180];
const QUEUE_TTL_SEC = 60;
const ROOM_TTL_MIN = 10;
const SEEN_FRESH_SEC = 8;
const RATING_RANGE = 300; // navbatda shuncha farqgacha raqib mos keladi
const FIRST_MOVE_SEC = 45; // odam bilan o‘yinda birinchi yurish kutiladigan vaqt
const ABANDON_SEC = 45; // raqib sahifani yopib ketgan bo‘lsa
const LAG_MS = 2000; // raqib yurishini ko‘rguncha soat ko‘pi bilan shuncha kutadi
const GRACE_MS = 500; // vaqt tugash arafasida yuborilgan yurish tarmoqda kechiksa
const BOT_MIN_MS = 1000; // robot vaqtdan yutqazmaydi (uning soatini o‘yinchi sahifani yopib "yutib" bo‘lmaydi)
const STALE_BOT_HOURS = 12;
export const DAILY_REWARDED = 10;
const MIN_PLIES = 10; // bundan qisqa o‘yin uchun ball berilmaydi
const REWARDS = { human: { win: 30, draw: 15, loss: 10 }, bot: { win: 20, draw: 10, loss: 5 } };
const UUID = /^[0-9a-f-]{36}$/i;
const ms = (d) => new Date(d).getTime();
const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0].slice(0, 16) || "?";
const other = (color) => (color === "w" ? "b" : "w");
const turnOf = (g) => (g.moves.length % 2 === 0 ? "w" : "b");

/** Elo: yangi o‘yinchida reyting tezroq o‘z joyini topadi (dastlabki 15 o‘yin). */
export function eloDelta(mine, theirs, outcome, played) {
  const k = played < 15 ? 40 : 24;
  return Math.round(k * (outcome - 1 / (1 + 10 ** ((theirs - mine) / 400))));
}

/** Robot o‘yinchining hozirgi reytingiga teng kuchda o‘ynaydi. */
export const botEloFor = (rating) => Math.min(2400, Math.max(300, Math.round(rating / 50) * 50));

/** UCI yurishlar ro‘yxatidan taxta holati. */
export function replayMoves(moves) {
  const c = new Chess();
  for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  return c;
}

/** Shu holatda o‘yin tugadimi: { winner, reason } yoki null. */
export function boardResult(c) {
  if (c.isCheckmate()) return { winner: other(c.turn()), reason: "checkmate" };
  if (c.isStalemate()) return { winner: "draw", reason: "stalemate" };
  if (c.isInsufficientMaterial()) return { winner: "draw", reason: "material" };
  if (c.isThreefoldRepetition()) return { winner: "draw", reason: "repetition" };
  if (c.isDrawByFiftyMoves()) return { winner: "draw", reason: "fifty" };
  return null;
}

/** Navbatdagi o‘yinchining soati. Ikkala tomon birinchi yurishini qilguncha soat yurmaydi. */
export function clocksAt(g, now = Date.now()) {
  const out = { w: g.white_ms, b: g.black_ms };
  if (g.status !== "active" || g.moves.length < 2) return out;
  const side = turnOf(g);
  const start = g.turn_seen_at ? ms(g.turn_seen_at) : Math.min(now, ms(g.last_move_at) + LAG_MS);
  out[side] -= Math.max(0, now - start);
  if (g.bot_elo && side === g.botColor) out[side] = Math.max(Math.min(BOT_MIN_MS, side === "w" ? g.white_ms : g.black_ms), out[side]);
  return out;
}

// ---------- Baza ----------

async function lockGame(c, id) {
  if (!UUID.test(String(id))) throw new ApiError(404, "O‘yin topilmadi");
  const g = (await c.query("SELECT * FROM chess_games WHERE id = $1 FOR UPDATE", [id])).rows[0];
  if (!g) throw new ApiError(404, "O‘yin topilmadi");
  return hydrate(c, g);
}
async function hydrate(c, g) {
  g.seats = (await c.query("SELECT * FROM chess_seats WHERE game_id = $1 ORDER BY seat", [g.id])).rows;
  g.botColor = g.bot_elo ? (g.seats.find((s) => !s.person_id)?.color ?? null) : null;
  return g;
}
function seatOf(g, child) {
  const s = g.seats.find((x) => x.person_id === child.person_id);
  if (!s) throw new ApiError(404, "O‘yin topilmadi");
  return s;
}
async function playerOf(c, child) {
  const p = (await c.query("SELECT * FROM chess_players WHERE person_id = $1", [child.person_id])).rows[0];
  if (!p) throw new ApiError(409, "Avval shaxmat darajangizni tanlang", "chess-level");
  return p;
}
const addSeat = (c, gameId, seat, child, rating) =>
  c.query("INSERT INTO chess_seats (game_id, seat, child_id, person_id, parent_id, name, mascot, rating) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [
    gameId, seat, child.id, child.person_id, child.parent_id, firstName(child.name), child.mascot, rating,
  ]);

async function createGame(c, child, rating, { timeSec, code = null }) {
  const { rows } = await c.query("INSERT INTO chess_games (time_sec, code, white_ms, black_ms) VALUES ($1,$2,$3::int,$3::int) RETURNING id", [timeSec, code, timeSec * 1000]);
  await addSeat(c, rows[0].id, 0, child, rating);
  return lockGame(c, rows[0].id);
}

/** Ranglar tasodifiy taqsimlanadi va o‘yin boshlanadi. */
async function activate(c, id) {
  const first = crypto.randomInt(2);
  await c.query("UPDATE chess_seats SET color = CASE WHEN seat = $2 THEN 'w' ELSE 'b' END WHERE game_id = $1", [id, first]);
  await c.query("UPDATE chess_games SET status = 'active', started_at = now(), last_move_at = now() WHERE id = $1", [id]);
  return lockGame(c, id);
}

async function addBot(c, g, rating) {
  const elo = botEloFor(rating);
  await c.query("UPDATE chess_games SET bot_elo = $2 WHERE id = $1", [g.id, elo]);
  await c.query("INSERT INTO chess_seats (game_id, seat, name, mascot, rating) VALUES ($1, 1, 'Robot', 'robot', $2::int)", [g.id, elo]);
  return activate(c, g.id);
}

async function cancel(c, g) {
  await c.query("UPDATE chess_games SET status = 'cancelled', finished_at = now() WHERE id = $1", [g.id]);
  g.status = "cancelled";
}

// ---------- Tugatish ----------

async function finalize(c, g, { winner, reason }) {
  const clocks = clocksAt(g);
  await c.query("UPDATE chess_games SET status = 'finished', winner = $2, reason = $3, white_ms = $4, black_ms = $5, draw_offer = NULL, finished_at = now() WHERE id = $1", [
    g.id, winner, reason, Math.max(0, clocks.w), Math.max(0, clocks.b),
  ]);
  const durationSec = Math.min(Math.round((Date.now() - ms(g.started_at)) / 1000), g.time_sec * 2);
  for (const s of g.seats) {
    if (!s.child_id) continue;
    const opp = g.seats.find((x) => x.seat !== s.seat);
    const result = winner === "draw" ? "draw" : winner === s.color ? "win" : "loss";
    let delta = 0;
    let points = 0;
    // Maslahat olingan o‘yin — mashq: reyting, hisob va ball o‘zgarmaydi
    if (!g.assisted) {
      const p = (await c.query("SELECT * FROM chess_players WHERE person_id = $1 FOR UPDATE", [s.person_id])).rows[0];
      if (p) {
        delta = eloDelta(p.rating, opp.rating, result === "win" ? 1 : result === "draw" ? 0.5 : 0, p.wins + p.losses + p.draws);
        const rating = Math.min(3200, Math.max(100, p.rating + delta));
        delta = rating - p.rating;
        const streak = result === "win" ? p.streak + 1 : result === "loss" ? 0 : p.streak;
        await c.query(
          `UPDATE chess_players SET rating = $2::int, best_rating = greatest(best_rating, $2::int), wins = wins + ($3 = 'win')::int, losses = losses + ($3 = 'loss')::int,
             draws = draws + ($3 = 'draw')::int, streak = $4::int, best_streak = greatest(best_streak, $4::int) WHERE person_id = $1`,
          [s.person_id, rating, result, streak],
        );
      }
      await c.query("SELECT id FROM children WHERE id = $1 FOR UPDATE", [s.child_id]);
      const { rows } = await c.query("SELECT count(*)::int AS n FROM point_ledger WHERE child_id = $1 AND reason = 'chess' AND created_at > now() - interval '24 hours'", [s.child_id]);
      if (g.moves.length >= MIN_PLIES && rows[0].n < DAILY_REWARDED) {
        points = REWARDS[g.bot_elo ? "bot" : "human"][result];
        if (!(await grantPoints(c, s.child_id, { points, xp: points, reason: "chess", refId: g.id })).granted) points = 0;
      }
    }
    await c.query("UPDATE chess_seats SET rating_delta = $3, points = $4 WHERE game_id = $1 AND seat = $2", [g.id, s.seat, delta, points]);
    // Ota-ona qo‘ygan kunlik vaqt chegarasi shaxmatni ham hisobga oladi
    const tz = (await c.query("SELECT timezone FROM children WHERE id = $1", [s.child_id])).rows[0]?.timezone ?? "Asia/Tashkent";
    await c.query(
      `INSERT INTO daily_activity (child_id, day, duration_sec) VALUES ($1,$2,$3::int)
       ON CONFLICT (child_id, day) DO UPDATE SET duration_sec = daily_activity.duration_sec + $3::int`,
      [s.child_id, dayInZone(new Date(), tz), durationSec],
    );
  }
  return lockGame(c, g.id);
}

/** Vaqt bilan bog‘liq holatlar: muddati o‘tgan navbat, tugagan soat, ketib qolgan raqib. */
async function settle(c, g) {
  const now = Date.now();
  if (g.status === "waiting") {
    if (now - ms(g.created_at) > (g.code ? ROOM_TTL_MIN * 60_000 : QUEUE_TTL_SEC * 1000)) await cancel(c, g);
    return g;
  }
  if (g.status !== "active") return g;
  const side = turnOf(g);
  const idle = now - ms(g.last_move_at);
  if (g.bot_elo) {
    // Robot navbati va o‘yinchi yo‘q: o‘yin muzlab turadi, juda eskirsa natijasiz yopiladi
    if ((side === g.botColor || g.moves.length < 2) && idle > STALE_BOT_HOURS * 3_600_000) await cancel(c, g);
  } else if (g.moves.length < 2) {
    if (idle > FIRST_MOVE_SEC * 1000) await cancel(c, g);
    return g;
  } else {
    const s = g.seats.find((x) => x.color === side);
    if (now - ms(s.seen_at) > ABANDON_SEC * 1000) return finalize(c, g, { winner: other(side), reason: "abandoned" });
  }
  if (g.status === "active" && g.moves.length >= 2 && clocksAt(g, now)[side] <= -GRACE_MS) {
    // Raqibda mot qo‘yadigan dona qolmagan bo‘lsa — durang
    const rest = replayMoves(g.moves).board().flat().filter((p) => p && p.color === other(side) && p.type !== "k");
    const canMate = rest.some((p) => "qrp".includes(p.type)) || rest.length > 1;
    return finalize(c, g, { winner: canMate ? other(side) : "draw", reason: canMate ? "timeout" : "timeout-material" });
  }
  return g;
}

// ---------- Ko‘rinish ----------

function view(g, child) {
  const me = seatOf(g, child);
  const opp = g.seats.find((s) => s.seat !== me.seat) ?? null;
  const clocks = clocksAt(g);
  const seat = (s) => s && { name: s.name, mascot: s.mascot, color: s.color, bot: !s.person_id, rating: s.rating, ratingDelta: s.rating_delta, points: s.points };
  return {
    id: g.id,
    status: g.status,
    kind: g.bot_elo ? "bot" : g.code ? "friend" : "random",
    code: g.status === "waiting" ? g.code : null,
    timeSec: g.time_sec,
    moves: g.moves,
    clocks: { w: Math.max(0, clocks.w), b: Math.max(0, clocks.b) },
    assisted: g.assisted,
    drawOffer: g.draw_offer ? (g.draw_offer === me.color ? "me" : "opponent") : null,
    result: g.status !== "finished" ? null : g.winner === "draw" ? "draw" : g.winner === me.color ? "win" : "loss",
    reason: g.reason,
    me: seat(me),
    opponent: seat(opp),
    createdAt: new Date(g.created_at).toISOString(),
    finishedAt: g.finished_at ? new Date(g.finished_at).toISOString() : null,
  };
}

// ---------- Amallar ----------

export async function setLevel(child, level) {
  if (!LEVELS.includes(level)) throw new ApiError(400, "Daraja noto‘g‘ri");
  await pool.query(
    `INSERT INTO chess_players (person_id, parent_id, level, rating, best_rating) VALUES ($1,$2,$3::int,$3::int,$3::int)
     ON CONFLICT (person_id) DO UPDATE SET level = $3::int, rating = $3::int, best_rating = greatest(chess_players.best_rating, $3::int)`,
    [child.person_id, child.parent_id, level],
  );
  return chessLobby(child);
}

/** O‘yinchining ochiq o‘yini: davom etayotgan yoki kutayotgan. */
async function openGame(c, child) {
  const { rows } = await c.query(
    `SELECT g.id FROM chess_games g JOIN chess_seats s ON s.game_id = g.id AND s.person_id = $1
      WHERE g.status IN ('waiting', 'active') ORDER BY g.status, g.created_at DESC LIMIT 1`,
    [child.person_id],
  );
  if (!rows[0]) return null;
  const g = await settle(c, await lockGame(c, rows[0].id));
  return g.status === "waiting" || g.status === "active" ? g : null;
}

/** Bitta o‘quvchi bir vaqtda ikki o‘yin ochib qo‘ymasin. */
const lockPerson = (c, child) => c.query("SELECT person_id FROM chess_players WHERE person_id = $1 FOR UPDATE", [child.person_id]);

const WAITING_MATCH = `SELECT g.id FROM chess_games g JOIN chess_seats s ON s.game_id = g.id AND s.seat = 0
  WHERE g.status = 'waiting' AND g.code IS NULL AND g.time_sec = $1 AND s.parent_id IS DISTINCT FROM $2 AND abs(s.rating - $3) <= ${RATING_RANGE}
    AND g.created_at > now() - interval '${QUEUE_TTL_SEC} seconds' AND s.seen_at > now() - interval '${SEEN_FRESH_SEC} seconds'`;

export async function findGame(child, { timeSec, bot = false }) {
  if (!TIMES.includes(timeSec)) throw new ApiError(400, "O‘yin vaqti noto‘g‘ri");
  return tx(async (c) => {
    await lockPerson(c, child);
    const p = await playerOf(c, child);
    const open = await openGame(c, child);
    if (open?.status === "active") return view(open, child);
    if (open && bot && !open.code && open.time_sec === timeSec) return view(await addBot(c, open, p.rating), child);
    if (open) await cancel(c, open);
    if (bot) return view(await addBot(c, await createGame(c, child, p.rating, { timeSec }), p.rating), child);
    const { rows } = await c.query(`${WAITING_MATCH} ORDER BY abs(s.rating - $3), g.created_at LIMIT 1 FOR UPDATE OF g SKIP LOCKED`, [timeSec, child.parent_id, p.rating]);
    if (rows[0]) {
      await addSeat(c, rows[0].id, 1, child, p.rating);
      return view(await activate(c, rows[0].id), child);
    }
    return view(await createGame(c, child, p.rating, { timeSec }), child);
  });
}

export async function createRoom(child, { timeSec }) {
  if (!TIMES.includes(timeSec)) throw new ApiError(400, "O‘yin vaqti noto‘g‘ri");
  return tx(async (c) => {
    await lockPerson(c, child);
    const p = await playerOf(c, child);
    const open = await openGame(c, child);
    if (open?.status === "active") return view(open, child);
    if (open) await cancel(c, open);
    for (let i = 0; i < 5; i++) {
      const code = String(crypto.randomInt(10000, 100000));
      if ((await c.query("SELECT 1 FROM chess_games WHERE code = $1 AND status = 'waiting'", [code])).rowCount) continue;
      return view(await createGame(c, child, p.rating, { timeSec, code }), child);
    }
    throw new ApiError(503, "Xona ochib bo‘lmadi, qayta urinib ko‘ring");
  });
}

export async function joinRoom(child, code) {
  if (!/^\d{5}$/.test(String(code ?? ""))) throw new ApiError(400, "Kod 5 ta raqamdan iborat");
  const missing = () => new ApiError(404, "Bunday xona topilmadi yoki o‘yin boshlanib bo‘lgan");
  return tx(async (c) => {
    await lockPerson(c, child);
    const p = await playerOf(c, child);
    const { rows } = await c.query("SELECT id FROM chess_games WHERE code = $1 AND status = 'waiting'", [code]);
    if (!rows[0]) throw missing();
    const g = await settle(c, await lockGame(c, rows[0].id));
    if (g.status !== "waiting") throw missing();
    if (g.seats.some((s) => s.person_id === child.person_id)) return view(g, child);
    const open = await openGame(c, child);
    if (open?.status === "active") return view(open, child);
    if (open) await cancel(c, open);
    await addSeat(c, g.id, 1, child, p.rating);
    return view(await activate(c, g.id), child);
  });
}

export async function getGame(child, id) {
  return tx(async (c) => {
    let g = await lockGame(c, id);
    if (g.redirect_to) g = await lockGame(c, g.redirect_to);
    const me = seatOf(g, child);
    g = await settle(c, g);
    // Ikki o‘quvchi bir vaqtda navbatga tursa, har biri o‘z o‘yinida kutib qolmasin: yangisi eskisiga qo‘shiladi
    if (g.status === "waiting" && !g.code) {
      const { rows } = await c.query(`${WAITING_MATCH} AND g.id <> $4 AND g.created_at <= $5 ORDER BY g.created_at LIMIT 1 FOR UPDATE OF g SKIP LOCKED`, [
        g.time_sec, child.parent_id, me.rating, g.id, g.created_at,
      ]);
      if (rows[0]) {
        await addSeat(c, rows[0].id, 1, child, me.rating);
        await c.query("UPDATE chess_games SET status = 'cancelled', finished_at = now(), redirect_to = $2 WHERE id = $1", [g.id, rows[0].id]);
        return view(await activate(c, rows[0].id), child);
      }
    }
    if (g.status === "waiting" || g.status === "active") {
      await c.query("UPDATE chess_seats SET seen_at = now() WHERE game_id = $1 AND seat = $2", [g.id, me.seat]);
      if (g.status === "active" && turnOf(g) === me.color && g.moves.length && !g.turn_seen_at) {
        const seen = new Date(Math.min(Date.now(), ms(g.last_move_at) + LAG_MS));
        await c.query("UPDATE chess_games SET turn_seen_at = $2 WHERE id = $1", [g.id, seen]);
        g.turn_seen_at = seen;
      }
    }
    return view(g, child);
  });
}

async function activeOf(c, child, id) {
  const g = await settle(c, await lockGame(c, id));
  const me = seatOf(g, child);
  return { g, me };
}
const over = () => new ApiError(409, "O‘yin tugagan", "game-over");

/** `ply` — yurish raqami (0 dan): tarmoq uzilib qayta yuborilgan yurish ikki marta qo‘llanmaydi. */
export async function playMove(child, id, { move, ply, bot = false }) {
  return tx(async (c) => {
    const { g, me } = await activeOf(c, child, id);
    if (g.status !== "active") {
      if (g.status === "finished" || g.status === "cancelled") return view(g, child);
      throw over();
    }
    if (ply < g.moves.length && g.moves[ply] === move) return view(g, child);
    const side = turnOf(g);
    if (ply !== g.moves.length) throw new ApiError(409, "Yurish eskirgan", "stale");
    if (bot ? side !== g.botColor : side !== me.color) throw new ApiError(409, "Hozir navbat sizda emas", "stale");
    const board = replayMoves(g.moves);
    try {
      board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
    } catch {
      throw new ApiError(400, "Bunday yurib bo‘lmaydi", "illegal");
    }
    const clocks = clocksAt(g);
    const left = Math.max(50, clocks[side]);
    await c.query(
      `UPDATE chess_games SET moves = moves || $2::text, white_ms = $3, black_ms = $4, last_move_at = now(), turn_seen_at = $5,
         draw_offer = CASE WHEN draw_offer = $6 THEN draw_offer ELSE NULL END WHERE id = $1`,
      [
        g.id, move, side === "w" ? left : g.white_ms, side === "b" ? left : g.black_ms,
        // Robot yurishini o‘yinchining o‘zi yuboradi — u yurishni shu zahoti ko‘radi
        g.bot_elo ? new Date() : null, side,
      ],
    );
    await c.query("UPDATE chess_seats SET seen_at = now() WHERE game_id = $1 AND seat = $2", [g.id, me.seat]);
    const next = await lockGame(c, g.id);
    const done = boardResult(board);
    return view(done ? await finalize(c, next, done) : next, child);
  });
}

/** Taslim bo‘lish; hech kim yurmagan bo‘lsa yoki navbatda — o‘yin natijasiz bekor qilinadi. */
export async function resignGame(child, id) {
  return tx(async (c) => {
    const { g, me } = await activeOf(c, child, id);
    if (g.status === "waiting" || (g.status === "active" && g.moves.length < 2)) await cancel(c, g);
    else if (g.status === "active") return view(await finalize(c, g, { winner: other(me.color), reason: "resign" }), child);
    return view(g, child);
  });
}

/** Durang: taklif, qabul yoki rad etish. Robot bilan — javobini dvigatel bahosi bo‘yicha mijoz yuboradi. */
export async function drawGame(child, id, { action, botAccepts = false }) {
  return tx(async (c) => {
    const { g, me } = await activeOf(c, child, id);
    if (g.status !== "active") return view(g, child);
    if (action === "offer") {
      if (g.moves.length < 20) throw new ApiError(409, "Durangni 10-yurishdan keyin taklif qilish mumkin");
      if (g.bot_elo) return view(botAccepts ? await finalize(c, g, { winner: "draw", reason: "agreed" }) : g, child);
      if (g.draw_offer === other(me.color)) return view(await finalize(c, g, { winner: "draw", reason: "agreed" }), child);
      await c.query("UPDATE chess_games SET draw_offer = $2 WHERE id = $1", [g.id, me.color]);
    } else if (g.draw_offer === other(me.color)) {
      if (action === "accept") return view(await finalize(c, g, { winner: "draw", reason: "agreed" }), child);
      await c.query("UPDATE chess_games SET draw_offer = NULL WHERE id = $1", [g.id]);
    }
    return view(await lockGame(c, g.id), child);
  });
}

/** Robot bilan o‘yinda yordam: maslahat ("hint") yoki yurishni qaytarish ("undo"). Shundan keyin o‘yin mashq hisoblanadi. */
export async function assistGame(child, id, action) {
  return tx(async (c) => {
    const { g, me } = await activeOf(c, child, id);
    if (g.status !== "active") return view(g, child);
    if (!g.bot_elo) throw new ApiError(409, "Yordam faqat robot bilan o‘yinda bor");
    if (action === "undo") {
      const drop = turnOf(g) === me.color ? 2 : 1;
      if (g.moves.length < drop) throw new ApiError(409, "Qaytaradigan yurish yo‘q");
      const clocks = clocksAt(g);
      await c.query("UPDATE chess_games SET moves = $2, white_ms = $3, black_ms = $4, last_move_at = now(), turn_seen_at = now(), assisted = true WHERE id = $1", [
        g.id, g.moves.slice(0, -drop), Math.max(50, clocks.w), Math.max(50, clocks.b),
      ]);
    } else await c.query("UPDATE chess_games SET assisted = true WHERE id = $1", [g.id]);
    return view(await lockGame(c, g.id), child);
  });
}

// ---------- Jonli o‘yinlarni tomosha qilish ----------

const LIVE_SEEN_SEC = 30; // o‘yinchi sahifada ekani (robot bilan o‘yinda so‘rov 15 soniyada bir keladi)
const WATCH_AFTER_MIN = 10; // tugagan o‘yin natijasini tomoshabin yana shuncha vaqt ko‘ra oladi
const spectator = (g, now) => {
  const clocks = clocksAt(g, now);
  const side = (color) => {
    const s = g.seats.find((x) => x.color === color);
    return { name: s.name, mascot: s.mascot, color, bot: !s.person_id, rating: s.rating };
  };
  return { id: g.id, status: g.status, timeSec: g.time_sec, moves: g.moves, clocks: { w: Math.max(0, clocks.w), b: Math.max(0, clocks.b) }, white: side("w"), black: side("b"), winner: g.winner, reason: g.reason };
};

/** Hozir o‘ynalayotgan o‘yinlar: avval ikki bola o‘ynayotganlari, keyin robot bilan; kuchlilari tepada. O‘zining o‘yini ko‘rinmaydi. */
export async function liveGames(child) {
  const { rows } = await pool.query(
    `SELECT g.* FROM chess_games g
      WHERE g.status = 'active' AND cardinality(g.moves) > 0
        AND EXISTS (SELECT 1 FROM chess_seats s WHERE s.game_id = g.id AND s.person_id IS NOT NULL AND s.seen_at > now() - interval '${LIVE_SEEN_SEC} seconds')
        AND NOT EXISTS (SELECT 1 FROM chess_seats s WHERE s.game_id = g.id AND s.person_id = $1)
      ORDER BY (g.bot_elo IS NULL) DESC, (SELECT max(s.rating) FROM chess_seats s WHERE s.game_id = g.id) DESC, g.started_at DESC LIMIT 20`,
    [child.person_id],
  );
  if (!rows.length) return { games: [] };
  const seats = (await pool.query("SELECT * FROM chess_seats WHERE game_id = ANY($1::uuid[]) ORDER BY seat", [rows.map((g) => g.id)])).rows;
  const now = Date.now();
  const games = [];
  for (const g of rows) {
    g.seats = seats.filter((s) => s.game_id === g.id);
    g.botColor = g.bot_elo ? (g.seats.find((s) => !s.person_id)?.color ?? null) : null;
    if (clocksAt(g, now)[turnOf(g)] > -GRACE_MS) games.push(spectator(g, now));
  }
  return { games: games.slice(0, 12) };
}

/** Bitta o‘yinni kuzatish. Tomoshabin o‘yinga ta’sir qilmaydi (soatlar, "ko‘rdi" belgisi o‘zgarmaydi). */
export async function watchGame(id) {
  const missing = () => new ApiError(404, "Bu o‘yin tugagan");
  if (!UUID.test(String(id))) throw missing();
  const row = (await pool.query(`SELECT * FROM chess_games WHERE id = $1 AND (status = 'active' OR (status = 'finished' AND finished_at > now() - interval '${WATCH_AFTER_MIN} minutes'))`, [id])).rows[0];
  if (!row) throw missing();
  let g = await hydrate(pool, row);
  // Vaqt tugagan yoki raqib ketib qolgan bo‘lsa, natijani odatdagi qoida bo‘yicha yozib qo‘yamiz
  if (g.status === "active" && clocksAt(g)[turnOf(g)] <= -GRACE_MS) g = await tx(async (c) => settle(c, await lockGame(c, id)));
  if (g.status === "cancelled") throw missing();
  return spectator(g, Date.now());
}

/** Shaxmat bo‘limi: reyting, hisob, davom etayotgan o‘yin va oxirgi o‘yinlar. */
export async function chessLobby(child) {
  const open = await tx((c) => openGame(c, child));
  const [player, history, live, rewarded] = await Promise.all([
    pool.query("SELECT * FROM chess_players WHERE person_id = $1", [child.person_id]),
    pool.query(
      `SELECT g.id, g.bot_elo, g.code, g.time_sec, g.winner, g.reason, g.assisted, g.finished_at, cardinality(g.moves) AS plies, me.color, me.rating_delta, me.points, op.name AS opp_name, op.mascot AS opp_mascot, op.rating AS opp_rating
         FROM chess_seats me JOIN chess_games g ON g.id = me.game_id LEFT JOIN chess_seats op ON op.game_id = g.id AND op.seat <> me.seat
        WHERE me.person_id = $1 AND g.status = 'finished' ORDER BY g.finished_at DESC LIMIT 10`,
      [child.person_id],
    ),
    pool.query("SELECT count(*)::int AS n FROM chess_seats s JOIN chess_games g ON g.id = s.game_id WHERE g.status IN ('waiting', 'active') AND s.person_id IS NOT NULL AND s.seen_at > now() - interval '1 minute'"),
    pool.query("SELECT count(*)::int AS n FROM point_ledger WHERE child_id = $1 AND reason = 'chess' AND created_at > now() - interval '24 hours'", [child.id]),
  ]);
  const p = player.rows[0];
  return {
    player: p ? { level: p.level, rating: p.rating, bestRating: p.best_rating, wins: p.wins, losses: p.losses, draws: p.draws, streak: p.streak, bestStreak: p.best_streak } : null,
    active: open?.status === "active" ? open.id : null,
    online: live.rows[0].n,
    rewards: { ...REWARDS, left: Math.max(0, DAILY_REWARDED - rewarded.rows[0].n) },
    history: history.rows.map((r) => ({
      id: r.id, kind: r.bot_elo ? "bot" : r.code ? "friend" : "random", timeSec: r.time_sec, color: r.color, reason: r.reason, assisted: r.assisted,
      result: r.winner === "draw" ? "draw" : r.winner === r.color ? "win" : "loss",
      moves: Math.ceil(r.plies / 2), ratingDelta: r.rating_delta, points: r.points, at: new Date(r.finished_at).toISOString(),
      opponent: { name: r.opp_name ?? "?", mascot: r.opp_mascot, rating: r.opp_rating },
    })),
  };
}
