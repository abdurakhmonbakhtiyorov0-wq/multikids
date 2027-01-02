import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";
import { ApiError } from "./errors.js";
import { dayInZone } from "./quizEngine.js";
import { accessState, weeklyReport, weakAreas, listGoals, createGoal, sendMessage, settingsOf, updateSettings } from "./parentTools.js";

// MultiKids Telegram boti — ota-ona yordamchisi.
// • Ulash: saytdagi Ota-ona kabineti → "Telegram'ni ulash" → t.me/<bot>?start=<bir martalik token>
// • Menyu: bugun, hafta, zaif tomonlar, vaqt va limit, bugunga to‘xtatish, mukofotlar, maqtov, bolalar, xabarnomalar, xavfsizlik
// • Tasdiqlash: cheklovni yumshatuvchi o‘zgarishlar (limitni o‘chirish, fanni ochish, PIN almashtirish) ✅/❌ tugmasi bilan
// • Xabarnomalar: noto‘g‘ri PIN, kunlik maqsad bajarildi, limitga yetdi, mukofot maqsadi bajarildi, haftalik hisobot
// Token bo‘lmasa (sinov va mahalliy ishlab chiqish) — xabarlar Telegram'ga yuborilmaydi, ichki ro‘yxatga yoziladi.

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "telegram");
const MEMORY = () => process.env.TELEGRAM_TRANSPORT === "memory"; // sinov: xabarlar faqat xotiraga yoziladi
const TOKEN = () => (MEMORY() ? "" : process.env.TELEGRAM_BOT_TOKEN || "");
const outbox = [];
export const telegramOutbox = () => outbox;
export const telegramConfigured = () => Boolean(TOKEN()) || MEMORY();

/** Webhook so‘rovlarini tekshirish uchun maxfiy kalit (tokendan hosil qilinadi, alohida sozlash shart emas). */
export const webhookSecret = () => crypto.createHash("sha256").update(`multikids-tg:${TOKEN() || "test"}`).digest("hex").slice(0, 48);

const SUBJECT = {
  mathematics: "🔢 Matematika",
  "native-language": "✏️ Ona tili",
  reading: "📖 O‘qish",
  "natural-science": "🌿 Tabiiy fanlar",
  english: "🇬🇧 Ingliz tili",
  russian: "🇷🇺 Rus tili",
};
const PRAISE = ["⭐ Barakalla! Sendan faxrlanaman!", "💪 Zo‘r ishlading, davom et!", "❤️ Bugun ham o‘qiganing uchun rahmat!", "🚀 Sen eng aqllisan!", "🌸 Har kuni yaxshilanyapsan!", "🏆 Sen haqiqiy chempionsan!"];
const PRAISE_STICKER = ["star", "thumbs", "heart", "rocket", "flower", "trophy"];
const NOTIFY = { goal: "🎯 Maqsad bajarilganda", limit: "⏱ Limitga yetganda", pin: "🔐 Noto‘g‘ri PIN kiritilganda", weekly: "📅 Haftalik hisobot (yakshanba)" };

// ---------- Telegram Bot API ----------

async function call(method, payload, file) {
  if (!TOKEN()) {
    outbox.push({ method, ...payload });
    return { message_id: outbox.length, chat: { id: payload.chat_id }, photo: [{ file_id: "test-photo" }], username: "multikids_test_bot" };
  }
  const url = `https://api.telegram.org/bot${TOKEN()}/${method}`;
  let res;
  if (file) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(payload)) fd.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    fd.append(file.field, new Blob([file.data], { type: "image/png" }), file.name);
    res = await fetch(url, { method: "POST", body: fd });
  } else {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  }
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    if (/message is not modified/i.test(data.description ?? "")) return null;
    throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
  }
  return data.result;
}

let botUser = null;
export async function botUsername() {
  botUser ??= await call("getMe", {});
  return botUser.username;
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const bar = (v, max, n = 10) => {
  const k = max > 0 ? Math.max(0, Math.min(n, Math.round((v / max) * n))) : 0;
  return "▰".repeat(k) + "▱".repeat(n - k);
};
const SPARK = "▁▂▃▄▅▆▇█";
const UZ_DAYS = ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"];
const btn = (text, data) => ({ text, callback_data: data });
const back = [btn("⬅️ Menyu", "m")];

function siteUrl() {
  const u = (process.env.APP_URL || "").replace(/\/$/, "");
  return /^https:\/\//.test(u) && !/localhost|127\.0\.0\.1/.test(u) ? u : null;
}

async function send(chatId, text, keyboard) {
  return call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
}

async function edit(chatId, messageId, text, keyboard) {
  return call("editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: keyboard ?? [] } });
}

let welcomeFileId = null;
async function sendWelcome(chatId, caption) {
  const payload = { chat_id: chatId, caption, parse_mode: "HTML" };
  if (welcomeFileId) return call("sendPhoto", { ...payload, photo: welcomeFileId });
  const data = await fs.readFile(path.join(ASSETS, "welcome.png"));
  const r = await call("sendPhoto", payload, { field: "photo", data, name: "welcome.png" });
  welcomeFileId = r?.photo?.at(-1)?.file_id ?? null;
  return r;
}

// ---------- Ulash ----------

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

export async function createLinkUrl(userId) {
  const token = crypto.randomBytes(16).toString("hex");
  await pool.query("DELETE FROM telegram_links WHERE user_id = $1 OR expires_at < now()", [userId]);
  await pool.query("INSERT INTO telegram_links (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '15 minutes')", [sha(token), userId]);
  return { url: `https://t.me/${await botUsername()}?start=${token}`, botUsername: await botUsername() };
}

export async function telegramStatus(userId) {
  const { rows } = await pool.query("SELECT telegram_chat_id, telegram_name, telegram_linked_at, telegram_notify FROM users WHERE id = $1", [userId]);
  const u = rows[0];
  return {
    configured: telegramConfigured(),
    linked: Boolean(u?.telegram_chat_id),
    name: u?.telegram_name ?? null,
    linkedAt: u?.telegram_linked_at?.toISOString() ?? null,
    notify: u?.telegram_notify ?? {},
    botUsername: telegramConfigured() ? await botUsername().catch(() => null) : null,
  };
}

export async function unlinkTelegram(userId) {
  const { rows } = await pool.query("SELECT telegram_chat_id FROM users WHERE id = $1", [userId]);
  await pool.query("UPDATE users SET telegram_chat_id = NULL, telegram_name = NULL, telegram_linked_at = NULL, telegram_state = NULL WHERE id = $1", [userId]);
  if (rows[0]?.telegram_chat_id) await send(rows[0].telegram_chat_id, "🔌 <b>Telegram MultiKids akkauntidan uzildi.</b>\nQayta ulash uchun saytdagi Ota-ona kabinetidan foydalaning.").catch(() => {});
}

async function linkChat(token, chat, from) {
  const { rows } = await pool.query("DELETE FROM telegram_links WHERE token_hash = $1 AND expires_at > now() RETURNING user_id", [sha(token)]);
  const userId = rows[0]?.user_id;
  if (!userId) return null;
  await pool.query("UPDATE users SET telegram_chat_id = NULL WHERE telegram_chat_id = $1 AND id <> $2", [chat.id, userId]);
  const name = from?.username ? `@${from.username}` : [from?.first_name, from?.last_name].filter(Boolean).join(" ") || "Telegram";
  const firstPerson = (await pool.query("SELECT person_id FROM children WHERE parent_id = $1 ORDER BY created_at LIMIT 1", [userId])).rows[0]?.person_id ?? null;
  await pool.query(
    "UPDATE users SET telegram_chat_id = $2, telegram_name = $3, telegram_linked_at = now(), telegram_state = NULL, telegram_child = COALESCE(telegram_child, $4) WHERE id = $1",
    [userId, chat.id, name, firstPerson],
  );
  return userId;
}

// ---------- Ma’lumotlar ----------

async function userByChat(chatId) {
  return (await pool.query("SELECT * FROM users WHERE telegram_chat_id = $1", [chatId])).rows[0] ?? null;
}

/** Botda tanlangan bola: o‘quvchining eng oxirgi faol sinf profili. */
async function currentChild(user) {
  const q = async (personId) =>
    (await pool.query("SELECT * FROM children WHERE parent_id = $1 AND ($2::uuid IS NULL OR person_id = $2) ORDER BY updated_at DESC LIMIT 1", [user.id, personId])).rows[0];
  const child = (user.telegram_child && (await q(user.telegram_child))) || (await q(null));
  if (!child) return null;
  const ids = (await pool.query("SELECT id FROM children WHERE person_id = $1", [child.person_id])).rows.map((r) => r.id);
  return { child, ids };
}

async function setState(userId, state) {
  await pool.query("UPDATE users SET telegram_state = $2 WHERE id = $1", [userId, state ? JSON.stringify(state) : null]);
}

async function todayStats(child, ids) {
  const day = dayInZone(new Date(), child.timezone);
  const [act, res] = await Promise.all([
    pool.query("SELECT coalesce(sum(quizzes),0)::int AS q, coalesce(sum(lessons),0)::int AS l, coalesce(sum(duration_sec),0)::int AS s FROM daily_activity WHERE child_id = ANY($1::uuid[]) AND day = $2", [ids, day]),
    pool.query(
      "SELECT round(avg(accuracy))::int AS acc FROM results WHERE child_id = ANY($1::uuid[]) AND (created_at AT TIME ZONE $2)::date = $3::date",
      [ids, child.timezone, day],
    ),
  ]);
  return { tests: act.rows[0].q, lessons: act.rows[0].l, minutes: Math.round(act.rows[0].s / 60), accuracy: res.rows[0].acc };
}

// ---------- Ekranlar ----------

const MAIN_KB = () => [
  [btn("📊 Bugun", "today"), btn("📅 Haftalik hisobot", "week")],
  [btn("🎯 Zaif tomonlar", "weak"), btn("⏱ Vaqt va limit", "time")],
  [btn("🎁 Mukofotlar", "goals"), btn("💌 Maqtov yuborish", "praise")],
  [btn("👶 Bolalar", "kids"), btn("🔔 Xabarnomalar", "notify")],
  [btn("🔐 Xavfsizlik", "sec"), ...(siteUrl() ? [{ text: "🌐 Saytni ochish", url: `${siteUrl()}/parent` }] : [btn("🔄 Yangilash", "m")])],
];

async function mainScreen(user) {
  const cur = await currentChild(user);
  if (!cur) return { text: "👋 <b>MultiKids · Ota-ona paneli</b>\n\nHali bola profili yo‘q. Saytda profil yarating.", kb: MAIN_KB() };
  const { child, ids } = cur;
  const [t, a] = await Promise.all([todayStats(child, ids), accessState(child)]);
  const goal = child.daily_goal_min;
  const status = a.blocked === "paused" ? "⏸ Bugunga to‘xtatilgan" : a.blocked === "daily-limit" ? "⛔ Limitga yetdi" : a.blocked === "quiet-hours" ? "🌙 Dam olish vaqti" : "✅ O‘qishi mumkin";
  const text = [
    "🏠 <b>MultiKids · Ota-ona paneli</b>",
    "",
    `👶 <b>${esc(child.name)}</b> · ${child.grade ?? "–"}-sinf · ⭐ ${child.level}-daraja · 🔥 ${child.current_streak} kun`,
    "",
    `⏱ Bugun: <b>${t.minutes} daq</b>${goal ? ` / ${goal} daq` : ""}`,
    goal ? `${bar(t.minutes, goal)} ${Math.min(100, Math.round((t.minutes / goal) * 100))}%` : null,
    `📖 Darslik mashqlari: <b>${t.lessons}</b>`,
    `📝 Testlar: <b>${t.tests}</b>${t.accuracy != null ? ` · 🎯 Aniqlik: <b>${t.accuracy}%</b>` : ""}`,
    `🚦 Holat: ${status}`,
    "",
    "👇 <i>Kerakli bo‘limni tanlang</i>",
  ]
    .filter((x) => x !== null)
    .join("\n");
  return { text, kb: MAIN_KB() };
}

async function todayScreen(user) {
  const cur = await currentChild(user);
  if (!cur) return mainScreen(user);
  const { child, ids } = cur;
  const [t, a] = await Promise.all([todayStats(child, ids), accessState(child)]);
  const lines = [
    `📊 <b>Bugun · ${esc(child.name)}</b>`,
    "",
    `⏱ Mashg‘ulot: <b>${t.minutes} daqiqa</b>`,
    a.goalMinutes ? `🎯 Maqsad: ${a.goalMinutes} daq\n${bar(t.minutes, a.goalMinutes)} ${t.minutes >= a.goalMinutes ? "✅ bajarildi!" : `yana ${a.goalMinutes - t.minutes} daq`}` : "🎯 Kunlik maqsad: belgilanmagan",
    a.limitMinutes ? `⛔ Limit: ${a.limitMinutes} daq${a.blocked === "daily-limit" ? " — <b>yetdi</b>" : ""}` : "⛔ Limit: cheklanmagan",
    a.allowedFrom != null ? `🕒 Ruxsat: ${String(a.allowedFrom).padStart(2, "0")}:00–${String(a.allowedTo).padStart(2, "0")}:00` : null,
    "",
    `📖 Darslik mashqlari: <b>${t.lessons}</b>`,
    `📝 Testlar: <b>${t.tests}</b>`,
    t.accuracy != null ? `🎯 O‘rtacha aniqlik: <b>${t.accuracy}%</b> ${bar(t.accuracy, 100)}` : "🎯 Bugun hali test yo‘q",
    `🔥 Seriya: <b>${child.current_streak} kun</b> (eng uzun: ${child.best_streak})`,
  ].filter((x) => x !== null);
  return { text: lines.join("\n"), kb: [[btn("⏸ Bugunga to‘xtatish", "pause"), btn("💌 Maqtov", "praise")], [btn("🔄 Yangilash", "today"), ...back]] };
}

async function weekScreen(user) {
  const cur = await currentChild(user);
  if (!cur) return mainScreen(user);
  const { child, ids } = cur;
  const w = await weeklyReport(ids, child.timezone);
  const d = (a, b, unit = "") => (a == null || b == null ? "" : a === b ? " ➖" : a > b ? ` 🔼 +${a - b}${unit}` : ` 🔽 ${a - b}${unit}`);
  const max = Math.max(1, ...w.daily.map((x) => x.minutes));
  const spark = w.daily.map((x) => SPARK[Math.min(7, Math.round((x.minutes / max) * 7))]).join("");
  const days = w.daily.map((x) => UZ_DAYS[new Date(x.day + "T12:00:00").getDay()]).join(" ");
  const lines = [
    `📅 <b>Haftalik hisobot · ${esc(child.name)}</b>`,
    "<i>Oxirgi 7 kun, o‘tgan hafta bilan</i>",
    "",
    `⏱ Vaqt: <b>${w.current.minutes} daq</b>${d(w.current.minutes, w.previous.minutes)}`,
    `📝 Testlar: <b>${w.current.tests}</b>${d(w.current.tests, w.previous.tests)}`,
    `📖 Darslik mashqlari: <b>${w.current.lessons}</b>${d(w.current.lessons, w.previous.lessons)}`,
    `🎯 Aniqlik: <b>${w.current.accuracy ?? "–"}${w.current.accuracy != null ? "%" : ""}</b>${d(w.current.accuracy, w.previous.accuracy, "%")}`,
    "",
    `<code>${spark}</code>`,
    `<code>${days}</code>`,
    "",
    w.bestSubject ? `🏆 Eng yaxshi: ${SUBJECT[w.bestSubject.subject] ?? w.bestSubject.subject} — ${w.bestSubject.accuracy}%` : null,
    w.hardestSubject ? `🧩 E’tibor kerak: ${SUBJECT[w.hardestSubject.subject] ?? w.hardestSubject.subject} — ${w.hardestSubject.accuracy}%` : null,
  ].filter((x) => x !== null);
  return { text: lines.join("\n"), kb: [[btn("🎯 Zaif tomonlar", "weak"), btn("🎁 Mukofot qo‘yish", "gn")], back] };
}

async function weakScreen(user) {
  const cur = await currentChild(user);
  if (!cur) return mainScreen(user);
  const weak = await weakAreas(cur.ids);
  const lines = [`🎯 <b>Zaif tomonlar · ${esc(cur.child.name)}</b>`, ""];
  if (!weak.length) lines.push("🌟 Ajoyib! Oxirgi 60 kunda 70% dan past natijali yo‘nalish yo‘q.");
  for (const w of weak) {
    lines.push(`${SUBJECT[w.subject] ?? w.subject} · <b>${esc(w.testTitle)}</b>`);
    lines.push(`${bar(w.accuracy, 100)} <b>${w.accuracy}%</b> · ${w.attempts} urinish${w.mistakes ? ` · ${w.mistakes} xato savol` : ""}`);
    lines.push("");
  }
  if (weak.length) lines.push("💡 <i>Tavsiya: saytda «Xatolar ustida ishlash» rejimini yoqing — xato savollar qayta beriladi.</i>");
  return { text: lines.join("\n"), kb: [[btn("💌 Rag‘batlantirish", "praise")], back] };
}

async function timeScreen(user, note = "") {
  const cur = await currentChild(user);
  if (!cur) return mainScreen(user);
  const { child } = cur;
  const a = await accessState(child);
  const lim = child.daily_limit_min;
  const goal = child.daily_goal_min;
  const mark = (v, cur) => (v === cur ? "✅ " : "");
  const lines = [
    `⏱ <b>Vaqt va limit · ${esc(child.name)}</b>`,
    "",
    `Bugun: <b>${a.todayMinutes} daq</b>`,
    `🎯 Kunlik maqsad: <b>${goal ? `${goal} daq` : "yo‘q"}</b>`,
    `⛔ Kunlik limit: <b>${lim ? `${lim} daq` : "cheklanmagan"}</b>`,
    a.allowedFrom != null ? `🕒 Ruxsat etilgan soatlar: <b>${String(a.allowedFrom).padStart(2, "0")}:00–${String(a.allowedTo).padStart(2, "0")}:00</b>` : "🕒 Ruxsat etilgan soatlar: <b>har doim</b>",
    a.blocked === "paused" ? "\n⏸ <b>Bugungi mashg‘ulot to‘xtatilgan</b>" : null,
    note ? `\n${note}` : null,
    "",
    "<i>Limitni tanlang:</i>",
  ].filter((x) => x !== null);
  return {
    text: lines.join("\n"),
    kb: [
      [15, 30, 45, 60].map((m) => btn(`${mark(m, lim)}${m} daq`, `lim:${m}`)),
      [btn(`${mark(null, lim)}♾ Cheklovsiz`, "lim:0"), btn("🕒 Soatlar", "hours")],
      [10, 20, 30].map((m) => btn(`${mark(m, goal)}🎯 ${m}`, `dg:${m}`)),
      [a.blocked === "paused" ? btn("▶️ Davom ettirish", "resume") : btn("⏸ Bugunga to‘xtatish", "pause")],
      back,
    ],
  };
}

function hoursScreen() {
  return {
    text: "🕒 <b>Ruxsat etilgan soatlar</b>\n\nFarzandingiz faqat shu oraliqda o‘qiy oladi. Boshqa paytda unga «Dam olish vaqti» ekrani chiqadi.",
    kb: [
      [btn("🌤 08:00–20:00", "hr:8:20"), btn("🏫 14:00–20:00", "hr:14:20")],
      [btn("🌆 15:00–21:00", "hr:15:21"), btn("🌙 16:00–21:00", "hr:16:21")],
      [btn("♾ Har doim", "hr:off")],
      [btn("⬅️ Orqaga", "time")],
    ],
  };
}

async function goalsScreen(user) {
  const cur = await currentChild(user);
  if (!cur) return mainScreen(user);
  const goals = await listGoals(cur.child);
  const lines = [`🎁 <b>Mukofotlar · ${esc(cur.child.name)}</b>`, ""];
  if (!goals.length) lines.push("Hali maqsad yo‘q. Masalan: <i>«10 ta testni 80% dan yuqori ishla → parkka boramiz»</i>");
  for (const g of goals) {
    const st = g.done ? "🏆 <b>Bajarildi!</b>" : g.expired ? "⌛ Muddati tugadi" : `⏳ ${new Date(g.endsAt).toLocaleDateString("ru-RU")} gacha`;
    lines.push(`🎁 <b>${esc(g.reward)}</b>`);
    lines.push(`${bar(g.progress, g.targetTests)} ${g.progress}/${g.targetTests} test${g.minAccuracy ? ` · ${g.minAccuracy}%+` : ""}`);
    lines.push(st, "");
  }
  return { text: lines.join("\n"), kb: [[btn("➕ Yangi mukofot maqsadi", "gn")], ...goals.slice(0, 3).map((g) => [btn(`🗑 ${g.reward.slice(0, 28)}`, `gdel:${g.id}`)]), back] };
}

function praiseScreen(name) {
  return {
    text: `💌 <b>Maqtov yuborish · ${esc(name)}</b>\n\nTayyor so‘zni tanlang yoki o‘zingiz yozing. Farzandingiz saytga kirganda qahramoni orqali ko‘radi.`,
    kb: [...PRAISE.map((p, i) => [btn(p, `pr:${i}`)]), [btn("✍️ O‘zim yozaman", "prw")], back],
  };
}

async function kidsScreen(user) {
  const { rows } = await pool.query("SELECT DISTINCT ON (person_id) person_id, name, grade, level FROM children WHERE parent_id = $1 ORDER BY person_id, updated_at DESC", [user.id]);
  const cur = await currentChild(user);
  return {
    text: "👶 <b>Bolalar</b>\n\nQaysi farzandingiz bo‘yicha ma’lumot ko‘rmoqchisiz?",
    kb: [...rows.map((r) => [btn(`${cur?.child.person_id === r.person_id ? "✅ " : ""}${r.name}${r.grade ? ` · ${r.grade}-sinf` : ""} · ⭐ ${r.level}`, `kid:${r.person_id}`)]), back],
  };
}

function notifyScreen(user) {
  const n = user.telegram_notify ?? {};
  return {
    text: "🔔 <b>Xabarnomalar</b>\n\nQaysi holatlarda sizga xabar yuboraylik?",
    kb: [...Object.entries(NOTIFY).map(([k, label]) => [btn(`${n[k] !== false ? "✅" : "⬜️"} ${label}`, `nt:${k}`)]), back],
  };
}

function securityScreen(user) {
  return {
    text: [
      "🔐 <b>Xavfsizlik</b>",
      "",
      `✅ Telegram ulangan: <b>${esc(user.telegram_name ?? "")}</b>`,
      "",
      "🛡 Farzandingiz ota-ona PIN-kodini bilib olsa ham:",
      "• limitni o‘chirish yoki oshirish,",
      "• yopilgan fanni ochish,",
      "• PIN-kodni almashtirish",
      "faqat shu yerdagi <b>✅ Ruxsat</b> tugmasi bilan amalga oshadi.",
      "",
      "⚠️ Noto‘g‘ri PIN kiritilsa, darhol xabar olasiz.",
    ].join("\n"),
    kb: [[btn("🔌 Telegram'ni uzish", "unlink")], back],
  };
}

// ---------- Amallar ----------

async function applySettings(user, patch) {
  const cur = await currentChild(user);
  if (!cur) return;
  await updateSettings(user.id, cur.child.id, { ...settingsOf(cur.child), ...patch });
}

async function setPaused(user, on) {
  const cur = await currentChild(user);
  if (!cur) return;
  // Bola vaqt mintaqasida yarim tungacha
  await pool.query(
    `UPDATE children SET paused_until = ${on ? "((now() AT TIME ZONE timezone)::date + 1) AT TIME ZONE timezone" : "NULL"} WHERE person_id = $1 AND parent_id = $2`,
    [cur.child.person_id, user.id],
  );
}

const SCREENS = { m: mainScreen, today: todayScreen, week: weekScreen, weak: weakScreen, time: (u) => timeScreen(u), goals: goalsScreen, kids: kidsScreen };

async function render(user, name) {
  if (SCREENS[name]) return SCREENS[name](user);
  if (name === "notify") return notifyScreen(user);
  if (name === "sec") return securityScreen(user);
  if (name === "hours") return hoursScreen();
  if (name === "praise") return praiseScreen((await currentChild(user))?.child.name ?? "");
  return mainScreen(user);
}

async function onCallback(q) {
  const chatId = q.message?.chat?.id;
  const msgId = q.message?.message_id;
  const data = String(q.data ?? "");
  const user = await userByChat(chatId);
  if (!user) {
    await call("answerCallbackQuery", { callback_query_id: q.id, text: "Avval saytdagi Ota-ona kabinetidan Telegram'ni ulang", show_alert: true });
    return;
  }
  let toast = "";
  let screen = null;
  const [cmd, a1, a2] = data.split(":");

  if (cmd === "ap") {
    const r = await decideApproval(user, a1, a2 === "y");
    await call("answerCallbackQuery", { callback_query_id: q.id, text: r.toast });
    await edit(chatId, msgId, r.text, []);
    return;
  }
  if (cmd === "lim") {
    await applySettings(user, { dailyLimitMin: Number(a1) || null });
    toast = Number(a1) ? `⛔ Limit: ${a1} daqiqa` : "♾ Limit olib tashlandi";
    screen = await timeScreen(user, `✅ <b>${toast}</b>`);
  } else if (cmd === "dg") {
    const cur = await currentChild(user);
    const lim = cur?.child.daily_limit_min;
    await applySettings(user, { dailyGoalMin: Number(a1), ...(lim && lim < Number(a1) ? { dailyLimitMin: null } : {}) });
    toast = `🎯 Kunlik maqsad: ${a1} daqiqa`;
    screen = await timeScreen(user, `✅ <b>${toast}</b>`);
  } else if (cmd === "hr") {
    await applySettings(user, a1 === "off" ? { allowedFrom: null, allowedTo: null } : { allowedFrom: Number(a1), allowedTo: Number(a2) });
    toast = a1 === "off" ? "♾ Har doim o‘qish mumkin" : `🕒 ${a1}:00–${a2}:00`;
    screen = await timeScreen(user, `✅ <b>${toast}</b>`);
  } else if (cmd === "pause" || cmd === "resume") {
    await setPaused(user, cmd === "pause");
    toast = cmd === "pause" ? "⏸ Bugungi mashg‘ulot to‘xtatildi" : "▶️ Davom ettirildi";
    screen = await timeScreen(user, `✅ <b>${toast}</b>`);
  } else if (cmd === "kid") {
    await pool.query("UPDATE users SET telegram_child = $2 WHERE id = $1 AND EXISTS (SELECT 1 FROM children WHERE parent_id = $1 AND person_id = $2)", [user.id, a1]);
    toast = "👶 Bola tanlandi";
    screen = await mainScreen({ ...user, telegram_child: a1 });
  } else if (cmd === "nt") {
    const n = { ...(user.telegram_notify ?? {}) };
    n[a1] = n[a1] === false;
    await pool.query("UPDATE users SET telegram_notify = $2 WHERE id = $1", [user.id, JSON.stringify(n)]);
    screen = notifyScreen({ ...user, telegram_notify: n });
  } else if (cmd === "pr") {
    const cur = await currentChild(user);
    if (cur) await sendMessage(user.id, cur.child.id, { text: PRAISE[Number(a1)] ?? PRAISE[0], sticker: PRAISE_STICKER[Number(a1)] ?? "star" });
    toast = "💌 Yuborildi!";
    screen = { text: `💌 <b>Maqtov yuborildi!</b>\n\n«${esc(PRAISE[Number(a1)] ?? PRAISE[0])}»\n\nFarzandingiz saytga kirganda ko‘radi.`, kb: [[btn("💌 Yana yuborish", "praise")], back] };
  } else if (cmd === "prw") {
    await setState(user.id, { awaiting: "praise" });
    screen = { text: "✍️ <b>Maqtov matnini yozing</b> (140 belgigacha).\nKeyingi xabaringiz farzandingizga yuboriladi.", kb: [[btn("✖️ Bekor qilish", "m")]] };
  } else if (cmd === "gn") {
    await setState(user.id, { goal: {} });
    screen = { text: "🎁 <b>Yangi mukofot maqsadi</b>\n\n1️⃣ Nechta test topshirsin?", kb: [[5, 10, 15, 20].map((n) => btn(`📝 ${n}`, `gt:${n}`)), [btn("✖️ Bekor qilish", "goals")]] };
  } else if (cmd === "gt") {
    await setState(user.id, { goal: { tests: Number(a1) } });
    screen = { text: `🎁 <b>Yangi mukofot maqsadi</b>\n\n📝 ${a1} ta test\n\n2️⃣ Har birida kamida qancha aniqlik?`, kb: [[btn("Farqi yo‘q", "ga:0"), btn("70%", "ga:70")], [btn("80%", "ga:80"), btn("90%", "ga:90")], [btn("✖️ Bekor qilish", "goals")]] };
  } else if (cmd === "ga") {
    const st = user.telegram_state?.goal ?? {};
    await setState(user.id, { goal: { ...st, acc: Number(a1) } });
    screen = { text: `🎁 <b>Yangi mukofot maqsadi</b>\n\n📝 ${st.tests ?? 10} ta test · 🎯 ${Number(a1) ? `${a1}%+` : "aniqlik farqi yo‘q"}\n\n3️⃣ Muddat?`, kb: [[btn("3 kun", "gd:3"), btn("1 hafta", "gd:7")], [btn("2 hafta", "gd:14"), btn("1 oy", "gd:30")], [btn("✖️ Bekor qilish", "goals")]] };
  } else if (cmd === "gd") {
    const st = user.telegram_state?.goal ?? {};
    await setState(user.id, { awaiting: "goal_reward", goal: { ...st, days: Number(a1) } });
    screen = { text: "🎁 <b>Yangi mukofot maqsadi</b>\n\n4️⃣ Va’dangizni yozing — masalan: <i>Parkka boramiz</i>, <i>Yangi kitob</i>, <i>Velosipedda sayr</i>", kb: [[btn("✖️ Bekor qilish", "goals")]] };
  } else if (cmd === "gdel") {
    await pool.query("DELETE FROM parent_goals WHERE id = $1 AND parent_id = $2", [a1, user.id]);
    toast = "🗑 O‘chirildi";
    screen = await goalsScreen(user);
  } else if (cmd === "unlink") {
    await call("answerCallbackQuery", { callback_query_id: q.id });
    await unlinkTelegram(user.id);
    await edit(chatId, msgId, "🔌 <b>Telegram uzildi.</b>", []);
    return;
  } else {
    if (["m", "today", "praise"].includes(cmd)) await setState(user.id, null);
    screen = await render(user, cmd);
  }
  await call("answerCallbackQuery", { callback_query_id: q.id, ...(toast ? { text: toast } : {}) });
  if (screen) await edit(chatId, msgId, screen.text, screen.kb);
}

async function onMessage(msg) {
  const chatId = msg.chat?.id;
  const text = String(msg.text ?? "").trim();
  if (!chatId || msg.chat?.type !== "private") return;

  if (text.startsWith("/start")) {
    const token = text.split(/\s+/)[1];
    if (token) {
      const userId = await linkChat(token, msg.chat, msg.from);
      if (!userId) {
        await send(chatId, "⌛ <b>Havola eskirgan yoki allaqachon ishlatilgan.</b>\nSaytdagi Ota-ona kabinetidan yangi havola oling.");
        return;
      }
      await sendWelcome(chatId, "🎉 <b>Telegram muvaffaqiyatli ulandi!</b>\n\nEndi farzandingizning o‘qishi haqida xabarlar shu yerga keladi, muhim o‘zgarishlar esa faqat sizning ruxsatingiz bilan amalga oshadi.");
      const user = await userByChat(chatId);
      const s = await mainScreen(user);
      await send(chatId, s.text, s.kb);
      return;
    }
  }
  const user = await userByChat(chatId);
  if (!user) {
    await sendWelcome(
      chatId,
      "👋 <b>Assalomu alaykum! Men MultiKids ota-ona yordamchisiman.</b>\n\nFarzandingizning o‘qishini kuzatish, vaqtini cheklash va uni rag‘batlantirish uchun:\n\n1️⃣ Saytga kiring\n2️⃣ <b>Ota-onalar</b> bo‘limi → <b>Telegram'ni ulash</b>\n3️⃣ Chiqqan havolani bosing",
    );
    return;
  }
  const st = user.telegram_state;
  if (st?.awaiting === "praise" && text && !text.startsWith("/")) {
    const cur = await currentChild(user);
    await setState(user.id, null);
    if (cur) await sendMessage(user.id, cur.child.id, { text: text.slice(0, 140), sticker: "heart" });
    await send(chatId, `💌 <b>Yuborildi!</b>\n\n«${esc(text.slice(0, 140))}»`, [[btn("💌 Yana yuborish", "praise")], back]);
    return;
  }
  if (st?.awaiting === "goal_reward" && text && !text.startsWith("/")) {
    const cur = await currentChild(user);
    await setState(user.id, null);
    const g = st.goal ?? {};
    try {
      if (cur) await createGoal(user.id, cur.child.id, { reward: text.slice(0, 80), targetTests: g.tests ?? 10, minAccuracy: g.acc ?? 0, days: g.days ?? 7 });
      const s = await goalsScreen(user);
      await send(chatId, `✅ <b>Maqsad qo‘yildi!</b> Farzandingiz uni saytda ko‘radi.\n\n${s.text}`, s.kb);
    } catch (e) {
      await send(chatId, `⚠️ ${esc(e.message)}`, [back]);
    }
    return;
  }
  const map = { "/hisobot": "week", "/bugun": "today", "/limit": "time", "/maqtov": "praise" };
  const s = await render(user, map[text] ?? "m");
  await send(chatId, s.text, s.kb);
}

export async function handleUpdate(update) {
  if (update.callback_query) return onCallback(update.callback_query);
  if (update.message) return onMessage(update.message);
}

// ---------- Tasdiqlash (cheklovni yumshatish faqat ota-onaning Telegram'idagi ruxsat bilan) ----------

const hoursSet = (from, to) => {
  if (from == null) return null;
  const s = new Set();
  for (let h = from; h !== to % 24; h = (h + 1) % 24) s.add(h);
  return s;
};

/** Yangi sozlama bolaga ko‘proq erkinlik beradimi (limit oshdi/olib tashlandi, fan ochildi, soatlar kengaydi)? */
export function isRelaxing(old, next) {
  if (old.dailyLimitMin && (!next.dailyLimitMin || next.dailyLimitMin > old.dailyLimitMin)) return true;
  if ((old.hiddenSubjects ?? []).some((x) => !(next.hiddenSubjects ?? []).includes(x))) return true;
  const o = hoursSet(old.allowedFrom, old.allowedTo);
  const n = hoursSet(next.allowedFrom, next.allowedTo);
  if (o && (!n || [...n].some((h) => !o.has(h)))) return true;
  return false;
}

export function describeChange(old, next) {
  const parts = [];
  const m = (v) => (v ? `${v} daq` : "cheklanmagan");
  if (old.dailyLimitMin !== next.dailyLimitMin) parts.push(`⛔ Kunlik limit: ${m(old.dailyLimitMin)} → <b>${m(next.dailyLimitMin)}</b>`);
  const opened = (old.hiddenSubjects ?? []).filter((x) => !(next.hiddenSubjects ?? []).includes(x));
  if (opened.length) parts.push(`📚 Ochiladigan fanlar: <b>${opened.map((x) => SUBJECT[x] ?? x).join(", ")}</b>`);
  const h = (f, t) => (f == null ? "har doim" : `${String(f).padStart(2, "0")}:00–${String(t).padStart(2, "0")}:00`);
  if (old.allowedFrom !== next.allowedFrom || old.allowedTo !== next.allowedTo) parts.push(`🕒 Soatlar: ${h(old.allowedFrom, old.allowedTo)} → <b>${h(next.allowedFrom, next.allowedTo)}</b>`);
  return parts.join("\n") || "Sozlamalar o‘zgarishi";
}

export async function linkedChat(userId) {
  return (await pool.query("SELECT telegram_chat_id FROM users WHERE id = $1", [userId])).rows[0]?.telegram_chat_id ?? null;
}

export async function requestApproval(userId, { childId, kind, payload, summary, childName }) {
  const chatId = await linkedChat(userId);
  if (!chatId) throw new ApiError(409, "Telegram ulanmagan");
  const { rows } = await pool.query(
    "INSERT INTO parent_approvals (user_id, child_id, kind, payload, summary) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [userId, childId ?? null, kind, JSON.stringify(payload), summary],
  );
  const id = rows[0].id;
  const text = [
    "🔐 <b>Tasdiqlash so‘raldi</b>",
    childName ? `👶 ${esc(childName)}` : null,
    "",
    summary,
    "",
    `🕒 ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" })} · 15 daqiqa amal qiladi`,
    "<i>Agar buni siz qilmagan bo‘lsangiz — «Rad etish»ni bosing.</i>",
  ]
    .filter((x) => x !== null)
    .join("\n");
  const msg = await send(chatId, text, [[btn("✅ Ruxsat berish", `ap:${id}:y`), btn("❌ Rad etish", `ap:${id}:n`)]]);
  await pool.query("UPDATE parent_approvals SET tg_message_id = $2 WHERE id = $1", [id, msg?.message_id ?? null]);
  return id;
}

async function decideApproval(user, id, yes) {
  const { rows } = await pool.query("SELECT * FROM parent_approvals WHERE id = $1 AND user_id = $2", [id, user.id]);
  const a = rows[0];
  if (!a) return { toast: "Topilmadi", text: "⚠️ So‘rov topilmadi." };
  if (a.status !== "pending") return { toast: "Allaqachon hal qilingan", text: `${a.summary}\n\n<i>Bu so‘rov allaqachon hal qilingan.</i>` };
  if (a.expires_at < new Date()) {
    await pool.query("UPDATE parent_approvals SET status = 'expired', decided_at = now() WHERE id = $1", [id]);
    return { toast: "⌛ Muddati tugagan", text: `${a.summary}\n\n⌛ <b>Muddati tugagan.</b> Kerak bo‘lsa, saytda qayta urinib ko‘ring.` };
  }
  if (yes) {
    if (a.kind === "settings") await updateSettings(user.id, a.child_id, a.payload);
    if (a.kind === "pin") await pool.query("UPDATE users SET parent_pin_hash = $2, updated_at = now() WHERE id = $1", [user.id, a.payload.pinHash]);
  }
  await pool.query("UPDATE parent_approvals SET status = $2, decided_at = now() WHERE id = $1", [id, yes ? "approved" : "denied"]);
  return yes
    ? { toast: "✅ Ruxsat berildi", text: `${a.summary}\n\n✅ <b>Ruxsat berildi</b>` }
    : { toast: "❌ Rad etildi", text: `${a.summary}\n\n❌ <b>Rad etildi.</b> Hech narsa o‘zgarmadi.` };
}

export async function approvalStatus(userId, id) {
  const { rows } = await pool.query("SELECT status, expires_at FROM parent_approvals WHERE id = $1 AND user_id = $2", [String(id), userId]);
  const a = rows[0];
  if (!a) throw new ApiError(404, "So‘rov topilmadi");
  return { status: a.status === "pending" && a.expires_at < new Date() ? "expired" : a.status };
}

/** PIN almashtirish (Telegram ulangan bo‘lsa) — tasdiq bilan. */
export async function requestPinChange(user, pin) {
  return requestApproval(user.id, { kind: "pin", payload: { pinHash: await bcrypt.hash(pin, 10) }, summary: "🔑 <b>Ota-ona PIN-kodini almashtirish</b>" });
}

// ---------- Xabarnomalar ----------

async function notify(userId, kind, text, kb) {
  const { rows } = await pool.query("SELECT telegram_chat_id, telegram_notify FROM users WHERE id = $1", [userId]);
  const u = rows[0];
  if (!u?.telegram_chat_id || (u.telegram_notify ?? {})[kind] === false) return;
  await send(u.telegram_chat_id, text, kb).catch((e) => console.error("Telegram xabari yuborilmadi:", e.message));
}

async function once(child, kind) {
  const { rowCount } = await pool.query("INSERT INTO telegram_events (person_id, kind, day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [child.person_id, kind, dayInZone(new Date(), child.timezone)]);
  return rowCount > 0;
}

export async function notifyPinFail(user) {
  await notify(user.id, "pin", `⚠️ <b>Ota-ona bo‘limiga noto‘g‘ri PIN kiritildi</b>\n🕒 ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" })}\n\nAgar bu siz bo‘lmasangiz, PIN-kodni almashtiring.`, [[btn("🔐 Xavfsizlik", "sec")]]);
}

/** Test yakunidan keyin: kunlik maqsad, limit va mukofot maqsadi haqida (har biri kuniga bir marta). */
export async function afterStudy(child) {
  if (!(await linkedChat(child.parent_id))) return;
  const a = await accessState(child);
  const name = esc(child.name);
  if (a.goalMinutes && a.todayMinutes >= a.goalMinutes && (await once(child, "goal")))
    await notify(child.parent_id, "goal", `🎉 <b>${name} bugungi maqsadni bajardi!</b>\n⏱ ${a.todayMinutes} daqiqa ${bar(1, 1)}\n\nBir og‘iz maqtov yuborasizmi?`, [[btn("💌 Maqtov yuborish", "praise")]]);
  if (a.limitMinutes && a.todayMinutes >= a.limitMinutes && (await once(child, "limit")))
    await notify(child.parent_id, "limit", `⛔ <b>${name} bugungi limitga yetdi</b> (${a.limitMinutes} daq).\nSayt unga «Bugun yetarli, dam ol!» ekranini ko‘rsatmoqda.`, [[btn("⏱ Vaqt va limit", "time")]]);
  for (const g of await listGoals(child))
    if (g.done && (await once(child, `pgoal:${g.id}`)))
      await notify(child.parent_id, "goal", `🏆 <b>${name} mukofot maqsadini bajardi!</b>\n🎁 ${esc(g.reward)}\n${bar(1, 1)} ${g.targetTests}/${g.targetTests}\n\nVa’dangizni bajarish vaqti keldi! 😊`, [[btn("💌 Tabriklash", "praise")]]);
}

/** Yakshanba kechqurun: ulangan barcha ota-onalarga haftalik hisobot (cron). */
export async function weeklyDigest() {
  const { rows: users } = await pool.query("SELECT * FROM users WHERE telegram_chat_id IS NOT NULL AND coalesce((telegram_notify->>'weekly')::boolean, true)");
  let sent = 0;
  for (const u of users) {
    const { rows: kids } = await pool.query("SELECT DISTINCT ON (person_id) person_id FROM children WHERE parent_id = $1 ORDER BY person_id, updated_at DESC", [u.id]);
    for (const k of kids) {
      const s = await weekScreen({ ...u, telegram_child: k.person_id });
      await send(u.telegram_chat_id, s.text, s.kb).catch((e) => console.error("Haftalik hisobot yuborilmadi:", e.message));
      sent++;
    }
  }
  return { sent };
}

// ---------- Bot sozlamasi (bir marta: npm run bot:setup -- https://backend-manzil) ----------

export async function setupBot(backendUrl) {
  await call("setWebhook", { url: `${backendUrl.replace(/\/$/, "")}/api/telegram/webhook`, secret_token: webhookSecret(), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
  await call("setMyCommands", {
    commands: [
      { command: "menu", description: "🏠 Bosh menyu" },
      { command: "bugun", description: "📊 Bugungi holat" },
      { command: "hisobot", description: "📅 Haftalik hisobot" },
      { command: "limit", description: "⏱ Vaqt va limit" },
      { command: "maqtov", description: "💌 Maqtov yuborish" },
    ],
  });
  await call("setMyDescription", {
    description:
      "MultiKids — ota-ona yordamchisi 👨‍👩‍👧\n\n📊 Farzandingizning kunlik va haftalik natijalari\n⏱ Vaqt limiti va dam olish soatlari\n🎁 Mukofot maqsadlari\n💌 Maqtov xabarlari\n🔐 Muhim o‘zgarishlar faqat sizning ruxsatingiz bilan",
  });
  await call("setMyShortDescription", { short_description: "Farzandingiz o‘qishi — doim ko‘z oldingizda. MultiKids ota-ona yordamchisi." });
  return { ok: true, username: await botUsername() };
}
