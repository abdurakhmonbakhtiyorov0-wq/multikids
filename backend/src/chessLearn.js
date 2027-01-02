// Shaxmat: kunlik masala va noldan o‘rgatuvchi darslar.
// Masalalar — Lichess ochiq bazasidan (CC0), har darajaga 300–400 tadan: [id, FEN, yurishlar (UCI), reyting, mavzu].
// Birinchi yurish — raqibniki; qolganlarini o‘quvchi topadi. Yechim serverda tekshiriladi va oldindan yuborilmaydi.
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { pool, tx } from "./db.js";
import { ApiError } from "./errors.js";
import { dayInZone } from "./quizEngine.js";
import { grantPoints } from "./rewards.js";
import { LEVELS } from "./chess.js";

export const PUZZLES = JSON.parse(readFileSync(new URL("./chessPuzzles.json", import.meta.url), "utf8"));
const BY_ID = new Map(Object.values(PUZZLES).flat().map((p) => [p[0], p]));
const today = (child) => dayInZone(new Date(), child.timezone ?? "Asia/Tashkent");
const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
const apply = (c, m) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });

/** O‘quvchi reytingiga eng yaqin daraja. */
export const puzzleLevel = (rating) => LEVELS.reduce((best, l) => (Math.abs(l - rating) < Math.abs(best - rating) ? l : best));
/** Shu kun va daraja uchun masala: bir darajadagi hamma bolaga bir xil, kamida 300 kun takrorlanmaydi. */
export const puzzleFor = (day, level) => PUZZLES[level][dayNumber(day) % PUZZLES[level].length];
export const puzzlePoints = ({ mistakes, hints }) => (hints ? 10 : mistakes === 0 ? 30 : mistakes <= 2 ? 20 : 10);

/** Bugungi masala qatori (bo‘lmasa yaratiladi). */
async function rowFor(c, child, { lock = false } = {}) {
  const day = today(child);
  const get = async () => (await c.query(`SELECT * FROM chess_puzzles WHERE person_id = $1 AND day = $2${lock ? " FOR UPDATE" : ""}`, [child.person_id, day])).rows[0];
  let row = await get();
  if (!row) {
    const p = (await c.query("SELECT rating FROM chess_players WHERE person_id = $1", [child.person_id])).rows[0];
    if (!p) throw new ApiError(409, "Avval shaxmat darajangizni tanlang", "chess-level");
    const level = puzzleLevel(p.rating);
    await c.query("INSERT INTO chess_puzzles (person_id, parent_id, day, level, puzzle) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING", [child.person_id, child.parent_id, day, level, puzzleFor(day, level)[0]]);
    row = await get();
  }
  return { ...row, day };
}

async function view(c, child, row) {
  const [, fen, line, rating, theme] = BY_ID.get(row.puzzle);
  const moves = line.split(" ");
  const done = row.status !== "open";
  const played = row.final_move
    ? [...moves.slice(0, row.progress * 2 - 1), row.final_move]
    : moves.slice(0, row.status === "revealed" ? undefined : 1 + row.progress * 2);
  const { rows } = await c.query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, status FROM chess_puzzles WHERE person_id = $1 AND day > $2::date - 400 AND day <= $2::date ORDER BY day DESC`,
    [child.person_id, row.day],
  );
  const solved = new Set(rows.filter((r) => r.status === "solved").map((r) => r.day));
  const minus = (n) => new Date(Date.parse(`${row.day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  let streak = 0;
  for (let i = solved.has(row.day) ? 0 : 1; solved.has(minus(i)); i++) streak++;
  const crowd = (await c.query("SELECT count(*)::int AS n FROM chess_puzzles WHERE day = $1 AND puzzle = $2 AND status = 'solved'", [row.day, row.puzzle])).rows[0].n;
  return {
    day: row.day,
    level: row.level,
    rating,
    fen,
    played,
    step: row.progress,
    steps: moves.length / 2,
    // Mavzu (vilka, mot...) — ishora bo‘lib qolmasin uchun faqat yechilgach
    theme: done ? theme : null,
    status: row.status,
    mistakes: row.mistakes,
    hints: row.hints,
    points: row.points,
    streak,
    crowd,
    week: Array.from({ length: 7 }, (_, i) => ({ day: minus(6 - i), solved: solved.has(minus(6 - i)) })),
  };
}

export const getPuzzle = (child) => tx(async (c) => view(c, child, await rowFor(c, child)));

/** Yurishni tekshirish. Javob: { correct, ...holat }. Yechimdagidan boshqa mot ham to‘g‘ri. */
export async function playPuzzle(child, { move, step }) {
  return tx(async (c) => {
    const row = await rowFor(c, child, { lock: true });
    if (row.status !== "open" || step !== row.progress) return { correct: null, ...(await view(c, child, row)) };
    const moves = BY_ID.get(row.puzzle)[2].split(" ");
    const at = 1 + row.progress * 2;
    const board = new Chess(BY_ID.get(row.puzzle)[1]);
    for (const m of moves.slice(0, at)) apply(board, m);
    try {
      apply(board, move);
    } catch {
      throw new ApiError(400, "Bunday yurib bo‘lmaydi", "illegal");
    }
    const mate = board.isCheckmate();
    if (move !== moves[at] && !mate) {
      row.mistakes = (await c.query("UPDATE chess_puzzles SET mistakes = mistakes + 1 WHERE person_id = $1 AND day = $2 RETURNING mistakes", [child.person_id, row.day])).rows[0].mistakes;
      return { correct: false, ...(await view(c, child, row)) };
    }
    row.progress++;
    const solved = mate || at + 1 >= moves.length;
    if (solved) {
      row.status = "solved";
      row.points = puzzlePoints(row);
      if (!(await grantPoints(c, child.id, { points: row.points, xp: row.points, reason: "chess_puzzle", refId: `${child.person_id}:${row.day}` })).granted) row.points = 0;
      // Boshqa yo‘l bilan mot: oxirgi yurish sifatida o‘quvchining o‘z yurishi ko‘rsatiladi
      if (move !== moves[at]) row.final_move = move;
    }
    await c.query("UPDATE chess_puzzles SET progress = $3, status = $4, points = $5, final_move = $6, done_at = CASE WHEN $4 = 'solved' THEN now() END WHERE person_id = $1 AND day = $2", [
      child.person_id, row.day, row.progress, row.status, row.points, row.final_move,
    ]);
    return { correct: true, ...(await view(c, child, row)) };
  });
}

/** Maslahat: qaysi dona yuradi; `full` bo‘lsa — qayerga. */
export async function hintPuzzle(child, { full = false } = {}) {
  return tx(async (c) => {
    const row = await rowFor(c, child, { lock: true });
    if (row.status !== "open") return view(c, child, row);
    const move = BY_ID.get(row.puzzle)[2].split(" ")[1 + row.progress * 2];
    row.hints = (await c.query("UPDATE chess_puzzles SET hints = hints + 1 WHERE person_id = $1 AND day = $2 RETURNING hints", [child.person_id, row.day])).rows[0].hints;
    return { ...(await view(c, child, row)), hint: { from: move.slice(0, 2), to: full ? move.slice(2, 4) : null } };
  });
}

/** Yechimni ko‘rsatish: ball berilmaydi, ketma-ket kunlar uziladi. */
export async function revealPuzzle(child) {
  return tx(async (c) => {
    const row = await rowFor(c, child, { lock: true });
    if (row.status === "open") {
      row.status = "revealed";
      await c.query("UPDATE chess_puzzles SET status = 'revealed', done_at = now() WHERE person_id = $1 AND day = $2", [child.person_id, row.day]);
    }
    return view(c, child, row);
  });
}

// ---------- Darslar ----------

/** Darslar tartibi; mazmuni — frontend/lib/chess/lessons.ts da (nomlar mosligi testda tekshiriladi). */
export const LESSONS = [
  "board", "rook", "bishop", "queen", "king", "knight", "pawn", "setup",
  "capture", "check", "escape", "mate", "stalemate", "castling", "promotion", "enpassant",
  "value", "opening", "mate1", "backrank",
  "fork", "pin", "skewer", "discovered",
  "tworooks", "queenmate", "final",
];
export const LESSON_POINTS = 15;

export async function lessonProgress(child) {
  const { rows } = await pool.query("SELECT lesson, stars FROM chess_lessons WHERE person_id = $1", [child.person_id]);
  return { done: Object.fromEntries(rows.map((r) => [r.lesson, r.stars])) };
}

/** Dars tugadi: birinchi marta — ball, qayta o‘tilsa yulduz faqat ko‘payadi. */
export async function finishLesson(child, lesson, stars) {
  if (!LESSONS.includes(lesson)) throw new ApiError(404, "Dars topilmadi");
  const points = await tx(async (c) => {
    const ins = await c.query("INSERT INTO chess_lessons (person_id, parent_id, lesson, stars) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [child.person_id, child.parent_id, lesson, stars]);
    if (!ins.rowCount) {
      await c.query("UPDATE chess_lessons SET stars = greatest(stars, $3::int) WHERE person_id = $1 AND lesson = $2", [child.person_id, lesson, stars]);
      return 0;
    }
    return (await grantPoints(c, child.id, { points: LESSON_POINTS, xp: LESSON_POINTS, reason: "chess_lesson", refId: `${child.person_id}:${lesson}` })).granted ? LESSON_POINTS : 0;
  });
  return { points, ...(await lessonProgress(child)) };
}

/** Bo‘limning bosh sahifasidagi qisqa holat. */
export async function learnSummary(child) {
  const [p, l] = await Promise.all([
    pool.query("SELECT status FROM chess_puzzles WHERE person_id = $1 AND day = $2", [child.person_id, today(child)]),
    pool.query("SELECT count(*)::int AS n FROM chess_lessons WHERE person_id = $1", [child.person_id]),
  ]);
  return { puzzle: p.rows[0]?.status ?? "new", lessons: { done: l.rows[0].n, total: LESSONS.length } };
}
