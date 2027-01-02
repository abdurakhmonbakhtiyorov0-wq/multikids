import { pool } from "./db.js";
import { ApiError } from "./errors.js";
import { dayInZone } from "./quizEngine.js";
import { TEST_BY_ID } from "./tests.js";
import { mailerConfigured, sendMail } from "./mailer.js";

// Ota-ona vositalari: zaif tomonlar, haftalik hisobot, kunlik vaqt maqsadi va limiti, ruxsat etilgan soatlar,
// fanlarni boshqarish, ota-ona mukofotlari, maqtov xabarlari, kirish tarixi va bolalarni solishtirish.
// Barcha sozlamalar o‘quvchiga (person_id) tegishli — uning barcha sinf profillarida bir xil.

export const STICKERS = ["star", "heart", "trophy", "thumbs", "rocket", "flower"];
const SUBJECT_TITLES = {
  mathematics: "Matematika",
  "native-language": "Ona tili",
  reading: "O‘qish",
  "natural-science": "Tabiiy fanlar",
  english: "Ingliz tili",
  russian: "Rus tili",
};
const WEAK_BELOW = 70;

// ---------- Yordamchilar ----------

/** Ota-onaning bolasi (tekshiruv bilan) va o‘sha o‘quvchining barcha sinf profillari. */
export async function personOf(userId, childId) {
  const { rows } = await pool.query("SELECT * FROM children WHERE id = $1 AND parent_id = $2", [String(childId), userId]);
  const child = rows[0];
  if (!child) throw new ApiError(404, "Bola profili topilmadi");
  const ids = (await pool.query("SELECT id FROM children WHERE person_id = $1 AND parent_id = $2", [child.person_id, userId])).rows.map((r) => r.id);
  return { child, ids };
}

async function idsOfPerson(personId) {
  return (await pool.query("SELECT id FROM children WHERE person_id = $1", [personId])).rows.map((r) => r.id);
}

function hourInZone(date, timeZone) {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(date));
  } catch {
    return date.getUTCHours();
  }
}

export function deviceOf(userAgent = "") {
  const ua = String(userAgent);
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|Android/i.test(ua)) return "phone";
  return "desktop";
}

// ---------- Kirish tarixi ----------

/** Har bir so‘rovda emas — bir daqiqada ko‘pi bilan bir marta yoziladi (bazaga yuk bermaydi). */
export async function recordVisit(child, userAgent) {
  if (!child?.person_id) return;
  await pool.query(
    `INSERT INTO child_visits (parent_id, person_id, day, device) VALUES ($1, $2, $3, $4)
     ON CONFLICT (person_id, day, device) DO UPDATE SET last_at = now(), hits = child_visits.hits + 1
     WHERE child_visits.last_at < now() - interval '60 seconds'`,
    [child.parent_id, child.person_id, dayInZone(new Date(), child.timezone), deviceOf(userAgent)],
  );
}

// ---------- Kirish cheklovlari (kunlik limit, ruxsat etilgan soatlar, yopilgan fanlar) ----------

export async function todayMinutes(child) {
  const ids = await idsOfPerson(child.person_id);
  const { rows } = await pool.query("SELECT coalesce(sum(duration_sec), 0)::int AS s FROM daily_activity WHERE child_id = ANY($1::uuid[]) AND day = $2", [
    ids,
    dayInZone(new Date(), child.timezone),
  ]);
  return Math.round(rows[0].s / 60);
}

/** Bola hozir mashg‘ulot qila oladimi: yo‘q bo‘lsa — sabab va bola uchun xabar. */
export async function accessState(child) {
  const minutes = await todayMinutes(child);
  const hour = hourInZone(new Date(), child.timezone);
  const from = child.allowed_from;
  const to = child.allowed_to;
  const inHours = from == null || to == null ? true : from < to ? hour >= from && hour < to : hour >= from || hour < to;
  let blocked = null;
  // Ota-ona Telegram'dan "Bugunga to‘xtatish"ni bosgan bo‘lsa — yarim tungacha
  if (child.paused_until && new Date(child.paused_until) > new Date()) blocked = "paused";
  else if (!inHours) blocked = "quiet-hours";
  else if (child.daily_limit_min && minutes >= child.daily_limit_min) blocked = "daily-limit";
  return {
    blocked,
    todayMinutes: minutes,
    goalMinutes: child.daily_goal_min ?? null,
    limitMinutes: child.daily_limit_min ?? null,
    allowedFrom: from ?? null,
    allowedTo: to ?? null,
  };
}

export async function assertCanStudy(child, subject) {
  if (subject && (child.hidden_subjects ?? []).includes(subject)) throw new ApiError(403, "Bu fan hozircha ota-ona tomonidan yopilgan", "subject-hidden");
  const a = await accessState(child);
  if (a.blocked === "paused") throw new ApiError(423, "Ota-onang bugungi mashg‘ulotni to‘xtatdi. Dam ol — ertaga yana davom etamiz!", "paused");
  if (a.blocked === "quiet-hours") throw new ApiError(423, `Hozir dam olish vaqti. Mashg‘ulotlar soat ${a.allowedFrom}:00 dan ${a.allowedTo}:00 gacha.`, "quiet-hours");
  if (a.blocked === "daily-limit") throw new ApiError(423, `Bugun yetarli o‘qiding (${a.limitMinutes} daqiqa)! Ertaga yana davom etamiz.`, "daily-limit");
}

// ---------- Sozlamalar ----------

export function settingsOf(child) {
  return {
    dailyGoalMin: child.daily_goal_min ?? null,
    dailyLimitMin: child.daily_limit_min ?? null,
    allowedFrom: child.allowed_from ?? null,
    allowedTo: child.allowed_to ?? null,
    hiddenSubjects: child.hidden_subjects ?? [],
    focusSubject: child.focus_subject ?? null,
  };
}

export async function updateSettings(userId, childId, s) {
  const { child } = await personOf(userId, childId);
  await pool.query(
    `UPDATE children SET daily_goal_min = $2, daily_limit_min = $3, allowed_from = $4, allowed_to = $5,
       hidden_subjects = $6, focus_subject = $7, updated_at = now()
     WHERE person_id = $1 AND parent_id = $8`,
    [child.person_id, s.dailyGoalMin, s.dailyLimitMin, s.allowedFrom, s.allowedTo, s.hiddenSubjects, s.focusSubject, userId],
  );
  const { rows } = await pool.query("SELECT * FROM children WHERE id = $1", [child.id]);
  return settingsOf(rows[0]);
}

// ---------- Hisobotlar ----------

/** Testlar va darslik mashqlari bitta ro‘yxatda: vaqt, aniqlik va fanlar hisoboti ikkalasidan olinadi. */
const STUDY = `(SELECT child_id, subject, accuracy, correct, total, duration_sec, created_at, false AS lesson FROM results
   UNION ALL SELECT child_id, subject, accuracy, correct, total, duration_sec, finished_at, true FROM book_sessions WHERE finished_at IS NOT NULL) study`;

async function windowStats(ids, fromDays, toDays) {
  const { rows } = await pool.query(
    `SELECT count(*) FILTER (WHERE NOT lesson)::int AS tests, count(*) FILTER (WHERE lesson)::int AS lessons, coalesce(sum(duration_sec), 0)::int AS seconds,
            coalesce(sum(correct), 0)::int AS correct, coalesce(sum(total), 0)::int AS answered
       FROM ${STUDY} WHERE child_id = ANY($1::uuid[])
        AND created_at >= now() - make_interval(days => $2::int) AND created_at < now() - make_interval(days => $3::int)`,
    [ids, fromDays, toDays],
  );
  const r = rows[0];
  return { tests: r.tests, lessons: r.lessons, minutes: Math.round(r.seconds / 60), accuracy: r.answered ? Math.round((r.correct / r.answered) * 100) : null };
}

/** Oxirgi 7 kun va undan oldingi 7 kun; eng yaxshi va eng qiyin fan; kunma-kun daqiqalar. */
export async function weeklyReport(ids, timezone) {
  const [cur, prev, subj, days] = await Promise.all([
    windowStats(ids, 7, 0),
    windowStats(ids, 14, 7),
    pool.query(
      `SELECT subject, round(avg(accuracy))::int AS acc, count(*)::int AS n FROM ${STUDY}
        WHERE child_id = ANY($1::uuid[]) AND created_at >= now() - interval '7 days' GROUP BY subject ORDER BY acc DESC`,
      [ids],
    ),
    pool.query(
      `SELECT day, sum(duration_sec)::int AS s, sum(quizzes)::int AS q FROM daily_activity
        WHERE child_id = ANY($1::uuid[]) AND day > (now() AT TIME ZONE $2)::date - 7 GROUP BY day`,
      [ids, timezone],
    ),
  ]);
  const byDay = new Map(days.rows.map((d) => [String(d.day), d])); // DATE matn ko‘rinishida (db.js)
  const today = new Date();
  const daily = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * 86_400_000);
    const key = dayInZone(d, timezone);
    const row = byDay.get(key);
    return { day: key, minutes: row ? Math.round(row.s / 60) : 0, tests: row?.q ?? 0 };
  });
  const s = subj.rows;
  return {
    current: cur,
    previous: prev,
    bestSubject: s.length ? { subject: s[0].subject, accuracy: s[0].acc } : null,
    hardestSubject: s.length > 1 ? { subject: s[s.length - 1].subject, accuracy: s[s.length - 1].acc } : null,
    daily,
  };
}

/** Zaif tomonlar: oxirgi 60 kunda fan va bosqich bo‘yicha o‘rtacha aniqlik 70% dan past bo‘lganlar. */
export async function weakAreas(ids) {
  const { rows } = await pool.query(
    `SELECT subject, grade, test_id, round(avg(accuracy))::int AS acc, count(*)::int AS n, max(created_at) AS last_at
       FROM results WHERE child_id = ANY($1::uuid[]) AND mode IN ('quiz', 'exam') AND created_at >= now() - interval '60 days'
      GROUP BY subject, grade, test_id HAVING avg(accuracy) < $2 ORDER BY avg(accuracy), count(*) DESC LIMIT 6`,
    [ids, WEAK_BELOW],
  );
  const missed = await pool.query(
    `SELECT q.subject, count(*)::int AS n FROM question_stats s JOIN questions q ON q.id = s.question_id
      WHERE s.child_id = ANY($1::uuid[]) AND s.wrong_count >= 1 AND NOT s.mastered GROUP BY q.subject`,
    [ids],
  );
  const missedBy = new Map(missed.rows.map((r) => [r.subject, r.n]));
  return rows.map((r) => ({
    subject: r.subject,
    grade: r.grade,
    testId: r.test_id,
    testTitle: TEST_BY_ID[r.test_id]?.title ?? "Test",
    accuracy: r.acc,
    attempts: r.n,
    mistakes: missedBy.get(r.subject) ?? 0,
    // Xato savollari bo‘lsa — "Xatolar ustida ishlash", bo‘lmasa o‘sha bosqichni qayta ishlash
    suggestion: (missedBy.get(r.subject) ?? 0) > 0 ? "mistakes" : r.test_id,
    lastAt: r.last_at.toISOString(),
  }));
}

export async function visits(child) {
  const { rows } = await pool.query(
    "SELECT day, device, first_at, last_at, hits FROM child_visits WHERE person_id = $1 ORDER BY day DESC, first_at DESC LIMIT 40",
    [child.person_id],
  );
  return rows.map((r) => ({ day: String(r.day), device: r.device, firstAt: r.first_at.toISOString(), lastAt: r.last_at.toISOString(), hits: r.hits }));
}

/** Barcha bolalar yonma-yon: oxirgi 7 kun ko‘rsatkichlari. */
export async function compareChildren(userId) {
  const { rows } = await pool.query("SELECT * FROM children WHERE parent_id = $1 ORDER BY updated_at DESC", [userId]);
  const persons = new Map();
  for (const c of rows) if (!persons.has(c.person_id)) persons.set(c.person_id, { main: c, ids: [] });
  for (const c of rows) persons.get(c.person_id).ids.push(c.id);
  return Promise.all(
    [...persons.values()].map(async ({ main, ids }) => {
      const w = await windowStats(ids, 7, 0);
      return { id: main.id, name: main.name, grade: main.grade, level: main.level, streak: main.current_streak, ...w };
    }),
  );
}

// ---------- Ota-ona mukofoti ----------

async function goalProgress(goal) {
  const ids = await idsOfPerson(goal.person_id);
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM results WHERE child_id = ANY($1::uuid[]) AND created_at >= $2 AND created_at <= $3 AND accuracy >= $4",
    [ids, goal.starts_at, goal.ends_at, goal.min_accuracy],
  );
  const done = rows[0].n >= goal.target_tests;
  if (done && !goal.done_at) {
    await pool.query("UPDATE parent_goals SET done_at = now() WHERE id = $1", [goal.id]);
    goal.done_at = new Date();
  }
  return {
    id: goal.id,
    reward: goal.reward,
    targetTests: goal.target_tests,
    minAccuracy: goal.min_accuracy,
    progress: Math.min(rows[0].n, goal.target_tests),
    done,
    endsAt: goal.ends_at.toISOString(),
    expired: !done && goal.ends_at < new Date(),
  };
}

export async function listGoals(child) {
  const { rows } = await pool.query("SELECT * FROM parent_goals WHERE person_id = $1 ORDER BY created_at DESC LIMIT 10", [child.person_id]);
  return Promise.all(rows.map(goalProgress));
}

export async function createGoal(userId, childId, { reward, targetTests, minAccuracy, days }) {
  const { child } = await personOf(userId, childId);
  const { rowCount } = await pool.query("SELECT 1 FROM parent_goals WHERE person_id = $1 AND done_at IS NULL AND ends_at > now()", [child.person_id]);
  if (rowCount >= 3) throw new ApiError(409, "Bir vaqtda ko‘pi bilan 3 ta faol maqsad bo‘lishi mumkin");
  await pool.query(
    "INSERT INTO parent_goals (parent_id, person_id, reward, target_tests, min_accuracy, ends_at) VALUES ($1,$2,$3,$4,$5, now() + make_interval(days => $6::int))",
    [userId, child.person_id, reward, targetTests, minAccuracy, days],
  );
  return listGoals(child);
}

export async function deleteGoal(userId, goalId) {
  await pool.query("DELETE FROM parent_goals WHERE id = $1 AND parent_id = $2", [String(goalId), userId]);
}

// ---------- Maqtov xabarlari ----------

export async function sendMessage(userId, childId, { text, sticker }) {
  const { child } = await personOf(userId, childId);
  await pool.query("INSERT INTO parent_messages (parent_id, person_id, text, sticker) VALUES ($1,$2,$3,$4)", [userId, child.person_id, text, sticker ?? null]);
  return listMessages(child);
}

export async function listMessages(child) {
  const { rows } = await pool.query("SELECT * FROM parent_messages WHERE person_id = $1 ORDER BY created_at DESC LIMIT 20", [child.person_id]);
  return rows.map((m) => ({ id: m.id, text: m.text, sticker: m.sticker, createdAt: m.created_at.toISOString(), seenAt: m.seen_at?.toISOString() ?? null }));
}

export async function markMessageSeen(child, id) {
  await pool.query("UPDATE parent_messages SET seen_at = now() WHERE id = $1 AND person_id = $2 AND seen_at IS NULL", [String(id), child.person_id]);
}

// ---------- Bola uchun: bugungi holat, yangi xabarlar, faol mukofot ----------

export async function childExtras(child) {
  const [access, msgs, goals] = await Promise.all([
    accessState(child),
    pool.query("SELECT * FROM parent_messages WHERE person_id = $1 AND seen_at IS NULL ORDER BY created_at LIMIT 5", [child.person_id]),
    pool.query("SELECT * FROM parent_goals WHERE person_id = $1 AND (done_at IS NULL OR done_at > now() - interval '3 days') ORDER BY created_at DESC LIMIT 3", [child.person_id]),
  ]);
  const goalList = (await Promise.all(goals.rows.map(goalProgress))).filter((g) => !g.expired);
  return {
    access,
    focusSubject: child.focus_subject ?? null,
    messages: msgs.rows.map((m) => ({ id: m.id, text: m.text, sticker: m.sticker, createdAt: m.created_at.toISOString() })),
    goals: goalList,
  };
}

// ---------- Email hisobot ----------

export async function emailWeeklyReport(user, childId) {
  if (!mailerConfigured()) throw new ApiError(503, "Email xizmati hozircha sozlanmagan");
  const { child, ids } = await personOf(user.id, childId);
  const w = await weeklyReport(ids, child.timezone);
  const weak = await weakAreas(ids);
  const delta = (a, b) => (a == null || b == null ? "" : a >= b ? ` (+${a - b})` : ` (${a - b})`);
  const lines = [
    `${child.name} — haftalik hisobot (MultiKids)`,
    "",
    `Mashg‘ulot vaqti: ${w.current.minutes} daqiqa${delta(w.current.minutes, w.previous.minutes)}`,
    `Testlar: ${w.current.tests} ta${delta(w.current.tests, w.previous.tests)}`,
    `Darslik mashqlari: ${w.current.lessons} ta${delta(w.current.lessons, w.previous.lessons)}`,
    `O‘rtacha aniqlik: ${w.current.accuracy ?? "—"}%`,
    w.bestSubject ? `Eng yaxshi fan: ${SUBJECT_TITLES[w.bestSubject.subject] ?? w.bestSubject.subject} (${w.bestSubject.accuracy}%)` : "",
    w.hardestSubject ? `Ko‘proq e’tibor kerak: ${SUBJECT_TITLES[w.hardestSubject.subject] ?? w.hardestSubject.subject} (${w.hardestSubject.accuracy}%)` : "",
    weak.length ? `\nZaif tomonlar:\n${weak.map((x) => `• ${SUBJECT_TITLES[x.subject] ?? x.subject} · ${x.testTitle} — ${x.accuracy}%`).join("\n")}` : "",
  ].filter(Boolean);
  await sendMail({ to: user.email, subject: `MultiKids: ${child.name} — haftalik hisobot`, text: lines.join("\n") });
  return { ok: true };
}
