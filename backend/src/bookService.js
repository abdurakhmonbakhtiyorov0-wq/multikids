import { pool, tx } from "./db.js";
import { ApiError } from "./errors.js";
import { COMPLETION_XP, dayInZone, nextStreak } from "./quizEngine.js";
import { awardAchievement, grantPoints } from "./rewards.js";
import { checkBookAnswer, topicInfo, lessonCounts } from "./books/index.js";

// Darslik mashqlarining natijasi: javoblar bazada, yakun (ball, yulduz, seriya) oxirgi javob bilan bitta tranzaksiyada.

/** Har bir savol uchun ball faqat birinchi marta to‘g‘ri topilganda beriladi — bitta darsni takrorlab ball yig‘ib bo‘lmaydi. */
export const BOOK_POINTS = 5;
/** Ochiq qolgan sahifa "soatlab o‘qidi" bo‘lib hisoblanmasin: har savolga ko‘pi bilan shuncha soniya. */
const MAX_SEC_PER_QUESTION = 90;
/** Oxirgi urinishda shundan past bo‘lsa — dars takrorlashni talab qiladi. */
const WEAK_BELOW = 60;

/** Yulduzlar: 90% — 3, 60% — 2, kamida bitta to‘g‘ri — 1. */
export function starsFor(correct, total) {
  if (correct >= Math.ceil(total * 0.9)) return 3;
  if (correct >= Math.ceil(total * 0.6)) return 2;
  return correct > 0 ? 1 : 0;
}

export async function startBookSession(child, quiz) {
  await pool.query("DELETE FROM book_sessions WHERE child_id = $1 AND finished_at IS NULL AND started_at < now() - interval '2 days'", [child.id]);
  await pool.query(
    "INSERT INTO book_sessions (id, child_id, book_id, topic_id, subject, grade, focused, question_ids, total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [quiz.quizId, child.id, quiz.book.id, quiz.topic.id, quiz.book.subject, quiz.book.grade, Boolean(quiz.focus), quiz.questions.map((q) => q.id), quiz.questions.length],
  );
  return quiz;
}

const resultOf = (s) => ({ correct: s.correct, total: s.total, stars: s.stars, points: s.points, focused: s.focused });

/** Birinchi javob hisoblanadi; takroriy so‘rov (tarmoq uzilgandan keyin) saqlangan natijani qaytaradi. */
export async function answerBook(child, { quizId, questionId, answer }) {
  return tx(async (c) => {
    const s = (await c.query("SELECT * FROM book_sessions WHERE id = $1 AND child_id = $2 FOR UPDATE", [quizId, child.id])).rows[0];
    if (!s || !s.question_ids.includes(questionId)) throw new ApiError(404, "Mashq topilmadi. Darsni qaytadan oching.");
    const saved = (await c.query("SELECT question_id, chosen_index FROM book_answers WHERE session_id = $1", [s.id])).rows;
    const before = saved.find((a) => a.question_id === questionId);
    if (before) return { ...checkBookAnswer({ quizId, questionId, answer: before.chosen_index }), result: s.finished_at ? { ...resultOf(s), newAchievements: [] } : null };

    const checked = checkBookAnswer({ quizId, questionId, answer });
    await c.query("INSERT INTO book_answers (session_id, question_id, child_id, chosen_index, is_correct) VALUES ($1,$2,$3,$4,$5)", [s.id, questionId, child.id, answer, checked.correct]);
    return { ...checked, result: saved.length + 1 >= s.total ? await finishSession(c, s, child) : null };
  });
}

async function finishSession(c, s, child) {
  // Bola qatori bloklanadi: parallel mashqlar bitta savol uchun ikki marta ball bermaydi.
  const cur = (await c.query("SELECT * FROM children WHERE id = $1 FOR UPDATE", [child.id])).rows[0];
  const { rows } = await c.query(
    `SELECT count(*)::int AS correct,
            count(*) FILTER (WHERE NOT EXISTS (
              SELECT 1 FROM book_answers p JOIN book_sessions ps ON ps.id = p.session_id
               WHERE p.child_id = a.child_id AND p.question_id = a.question_id AND p.is_correct AND p.session_id <> a.session_id AND ps.finished_at IS NOT NULL
            ))::int AS fresh
       FROM book_answers a WHERE a.session_id = $1 AND a.is_correct`,
    [s.id],
  );
  const { correct, fresh } = rows[0];
  const points = fresh * BOOK_POINTS;
  const seconds = Math.round((Date.now() - new Date(s.started_at).getTime()) / 1000);
  const durationSec = Math.min(Math.max(0, seconds), s.total * MAX_SEC_PER_QUESTION);
  const done = (
    await c.query("UPDATE book_sessions SET correct = $2, accuracy = $3, stars = $4, points = $5, duration_sec = $6, finished_at = now() WHERE id = $1 RETURNING *", [
      s.id, correct, Math.round((correct / s.total) * 100), starsFor(correct, s.total), points, durationSec,
    ])
  ).rows[0];

  const today = dayInZone(new Date(), cur.timezone);
  const streak = nextStreak({ lastDay: cur.last_active_day ?? null, current: cur.current_streak, best: cur.best_streak }, today);
  await c.query("UPDATE children SET current_streak = $2, best_streak = $3, last_active_day = $4, updated_at = now() WHERE id = $1", [child.id, streak.current, streak.best, today]);
  await c.query(
    `INSERT INTO daily_activity (child_id, day, quizzes, lessons, correct, duration_sec) VALUES ($1,$2,0,1,$3,$4)
     ON CONFLICT (child_id, day) DO UPDATE SET lessons = daily_activity.lessons + 1, correct = daily_activity.correct + $3, duration_sec = daily_activity.duration_sec + $4`,
    [child.id, today, correct, durationSec],
  );

  const earned = [];
  let level = cur.level;
  if (points) level = (await grantPoints(c, child.id, { points, xp: points + COMPLETION_XP, reason: "book", refId: s.id })).level;
  if (streak.current >= 7) earned.push(await awardAchievement(c, child.id, "week", cur.locale));
  if (level >= 5) earned.push(await awardAchievement(c, child.id, "level5", cur.locale));
  return { ...resultOf(done), newAchievements: earned.filter(Boolean) };
}

/** Tugatilgan darslar: { topicId: eng yaxshi yulduz }. */
export async function bookProgress(child) {
  const { rows } = await pool.query(
    "SELECT topic_id, max(stars)::int AS stars FROM book_sessions WHERE child_id = $1 AND finished_at IS NOT NULL AND NOT focused GROUP BY topic_id",
    [child.id],
  );
  return Object.fromEntries(rows.map((r) => [r.topic_id, r.stars]));
}

const titlesOf = (topicId) => {
  const info = topicInfo(topicId);
  return { topic: info?.topic ?? { uz: "Dars", ru: "Урок" }, book: info?.book ?? null, part: info?.part ?? null };
};

/** Ota-ona hisoboti: o‘quvchining barcha sinf profillari bo‘yicha darslik natijalari. */
export async function bookReport(ids) {
  const [totals, bySubject, weak, history] = await Promise.all([
    pool.query(
      `SELECT count(DISTINCT topic_id) FILTER (WHERE NOT focused)::int AS lessons, coalesce(sum(points), 0)::int AS points, coalesce(sum(duration_sec), 0)::int AS seconds,
              coalesce(sum(correct), 0)::int AS correct, coalesce(sum(total), 0)::int AS answered
         FROM book_sessions WHERE child_id = ANY($1::uuid[]) AND finished_at IS NOT NULL`,
      [ids],
    ),
    pool.query(
      `SELECT subject, grade, array_agg(DISTINCT topic_id) FILTER (WHERE NOT focused) AS topics, round(100.0 * sum(correct) / sum(total))::int AS accuracy, sum(duration_sec)::int AS seconds
         FROM book_sessions WHERE child_id = ANY($1::uuid[]) AND finished_at IS NOT NULL GROUP BY subject, grade ORDER BY grade, subject`,
      [ids],
    ),
    pool.query(
      `SELECT * FROM (
         SELECT DISTINCT ON (topic_id) topic_id, subject, grade, correct, total, accuracy, finished_at
           FROM book_sessions WHERE child_id = ANY($1::uuid[]) AND finished_at IS NOT NULL AND NOT focused ORDER BY topic_id, finished_at DESC
       ) last WHERE accuracy < $2 ORDER BY finished_at DESC LIMIT 6`,
      [ids, WEAK_BELOW],
    ),
    pool.query(
      `SELECT id, topic_id, subject, grade, correct, total, accuracy, points, duration_sec, finished_at
         FROM book_sessions WHERE child_id = ANY($1::uuid[]) AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 15`,
      [ids],
    ),
  ]);
  const t = totals.rows[0];
  return {
    lessons: t.lessons,
    points: t.points,
    seconds: t.seconds,
    accuracy: t.answered ? Math.round((t.correct / t.answered) * 100) : null,
    bySubject: bySubject.rows.map((r) => ({
      subject: r.subject,
      grade: r.grade,
      // "12 / 74 dars": takrorlash darslari hisobga kirmaydi
      done: (r.topics ?? []).filter((id) => topicInfo(id)?.review === false).length,
      total: lessonCounts(r.grade, r.subject),
      accuracy: r.accuracy,
      minutes: Math.max(1, Math.round(r.seconds / 60)),
    })),
    weak: weak.rows.map((r) => ({ topicId: r.topic_id, subject: r.subject, grade: r.grade, correct: r.correct, total: r.total, accuracy: r.accuracy, ...titlesOf(r.topic_id) })),
    history: history.rows.map((r) => ({
      id: r.id, date: r.finished_at.toISOString(), subject: r.subject, grade: r.grade, correct: r.correct, total: r.total, accuracy: r.accuracy, points: r.points,
      minutes: Math.max(1, Math.round(r.duration_sec / 60)), ...titlesOf(r.topic_id),
    })),
  };
}
