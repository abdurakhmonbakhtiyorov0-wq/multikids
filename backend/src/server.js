import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { init, pool } from "./db.js";
import { jwtSecret, ConfigError } from "./config.js";
import { ApiError, isDbUnavailable } from "./errors.js";
import { findUserById, findUserByEmail, createAccount, listPeople, resolveChild, createChild, updateChild, switchGrade, publicUser } from "./store.js";
import { startQuiz, activeQuiz, answerQuiz, finishQuiz, getResult, getProgress, listTests } from "./quizService.js";
import { TESTS } from "./tests.js";
import { limit, reset as resetLimit } from "./rateLimit.js";
import { hasConsent, recordConsent, pinStatus, setPin, checkPin, overview, deleteChild, deleteAccount, requestPasswordReset, resetPassword } from "./parent.js";
import { listShop, buyItem, equipItem, getDaily, answerDaily, getWeekly, claimWeekly, listHeroes, assertHeroUnlocked } from "./gamification.js";
import { isDesign } from "./design.js";
import { GRADES, SUBJECTS, subjectsForGrade, isOffered, READY_MIN_QUESTIONS } from "./curriculum.js";
import { getHint, hintsEnabled } from "./hints.js";
import { listBooks, searchTopics, startBookQuiz } from "./books/index.js";
import { startBookSession, answerBook, bookProgress } from "./bookService.js";
import { findDuel, createRoom, joinRoom, getDuel, answerDuel, reactDuel, leaveDuel, duelLobby } from "./duel.js";
import * as chess from "./chess.js";
import * as learn from "./chessLearn.js";
import {
  STICKERS, recordVisit, assertCanStudy, settingsOf, updateSettings, weeklyReport, weakAreas, visits, compareChildren,
  listGoals, createGoal, deleteGoal, sendMessage, listMessages, markMessageSeen, childExtras, emailWeeklyReport, personOf,
} from "./parentTools.js";
import {
  handleUpdate, webhookSecret, createLinkUrl, telegramStatus, unlinkTelegram, isRelaxing, describeChange, linkedChat, requestApproval,
  approvalStatus, requestPinChange, notifyPinFail, afterStudy, weeklyDigest,
} from "./telegram.js";
const PORT = Number(process.env.PORT) || 4000;
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN || "http://localhost:3000,https://multikids-q7zt.vercel.app").split(",").map((s) => s.trim());
const MASCOTS = [
  // o‘g‘il bolalar uchun
  "kosmonavt", "robodino", "futbolayiq", "ekskavator", "ninjamushuk", "minioncha", "sportcar",
  // qiz bolalar uchun
  "bulutcha", "malikacha", "muzmalika", "malikatulki", "qoziqorin", "pegas", "asalari",
  // hamma uchun
  "kitobdost", "boyogli", "samarqandajdar",
];
// Olib tashlangan eski qahramonlar → o‘xshash yangi qahramon (bazadagi eski tanlovlar avtomatik almashadi).
const LEGACY_MASCOTS = {
  ajdarcha: "samarqandajdar", tunajdar: "samarqandajdar", robotcha: "robodino", kubikcha: "robodino", polvon: "futbolayiq",
  pingvin: "kosmonavt", poygachi: "sportcar", yukmashina: "ekskavator", tulkicha: "ninjamushuk", bori: "ninjamushuk",
  mushukcha: "malikatulki", kuchukcha: "malikatulki", labubu: "bulutcha", yulduzcha: "pegas", ayiqcha: "asalari", pandacha: "kitobdost",
};
const BOY_ONLY = new Set(["kosmonavt", "robodino", "futbolayiq", "ekskavator", "ninjamushuk", "minioncha", "sportcar"]);
const GIRL_ONLY = new Set(["bulutcha", "malikacha", "muzmalika", "malikatulki", "qoziqorin", "pegas", "asalari"]);
function replacementMascot(old, gender) {
  const mapped = LEGACY_MASCOTS[old];
  if (mapped && !(BOY_ONLY.has(mapped) && gender !== "boy") && !(GIRL_ONLY.has(mapped) && gender === "boy")) return mapped;
  return gender === "boy" ? "kosmonavt" : gender === "girl" ? "bulutcha" : "kitobdost";
}

/** Eskirgan tanlovlarni tuzatadi: sinfda o‘qitilmaydigan fan va olib tashlangan qahramon. O‘zgarsa bazaga yoziladi. */
async function freshChild(child) {
  if (!child) return child;
  const patch = {};
  // Avval tanlangan fan endi bu sinfda o‘qitilmasa (masalan, 1-sinfda rus tili), sinfning birinchi faniga o‘tadi.
  if (child.subject && !isOffered(child.grade, child.subject)) patch.subject = child.subject = subjectsForGrade(child.grade)[0];
  // Ota-ona yopgan fan tanlangan bo‘lsa — ochiq birinchi fanga o‘tadi
  const hidden = child.hidden_subjects ?? [];
  if (child.subject && hidden.includes(child.subject)) {
    const open = subjectsForGrade(child.grade).find((x) => !hidden.includes(x));
    if (open) patch.subject = child.subject = open;
  }
  if (child.mascot && !MASCOTS.includes(child.mascot)) patch.mascot = child.mascot = replacementMascot(child.mascot, child.gender);
  if (Object.keys(patch).length) await updateChild(child.id, patch);
  return child;
}
const RATE_MAX = Number(process.env.RATE_LIMIT_MAX) || 20;
const VERCEL_ORIGIN = /^https:\/\/multikids[\w-]*\.vercel\.app$/;

const app = express();
app.disable("x-powered-by"); // server turi oshkor qilinmaydi
// Vercel orqasida haqiqiy mijoz IP si X-Forwarded-For dan olinadi (cheklovlar IP bo‘yicha ishlaydi).
app.set("trust proxy", 1);
// Token Authorization sarlavhasida yuboriladi (cookie emas), shuning uchun loyiha domenlarini ruxsat etish xavfsiz.
// maxAge: brauzer preflight (OPTIONS) javobini bir kun eslab qoladi — har so‘rovda qo‘shimcha tarmoq aylanishi bo‘lmaydi.
app.use(cors({ origin: (origin, cb) => cb(null, !origin || CLIENT_ORIGIN.includes(origin) || VERCEL_ORIGIN.test(origin)), maxAge: 86400 }));
app.use(express.json({ limit: "50kb" }));

// Baza tayyorligi (birinchi so‘rovda tekshiriladi; xato bo‘lsa keyingi so‘rovda qayta uriniladi).
app.use(async (_req, _res, next) => {
  try {
    await init();
    next();
  } catch (err) {
    next(err);
  }
});

// --- Yordamchilar ---
const sign = (u) => jwt.sign({ sub: u.id, tv: u.token_version }, jwtSecret(), { expiresIn: "7d" });
const bad = (message) => new ApiError(400, message);

async function auth(req, _res, next) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token) throw new ApiError(401, "Tizimga kiring");
  let payload;
  try {
    payload = jwt.verify(token, jwtSecret(), { algorithms: ["HS256"] });
  } catch (err) {
    if (err instanceof ConfigError) throw err;
    throw new ApiError(401, "Sessiya muddati tugagan, qaytadan kiring");
  }
  const user = await findUserById(payload.sub);
  if (!user || user.token_version !== payload.tv) throw new ApiError(401, "Sessiya yaroqsiz, qaytadan kiring");
  req.user = user;
  req.child = await freshChild(await resolveChild(user.id, req.headers["x-child-id"]));
  // Kirish tarixi (ota-ona bo‘limi so‘rovlari hisoblanmaydi); xato bo‘lsa so‘rov to‘xtamaydi
  if (!req.path.startsWith("/api/parent")) recordVisit(req.child, req.headers["user-agent"]).catch((e) => console.error("Kirish tarixi yozilmadi:", e.message));
  next();
}

/** Mehmon ham ko‘ra oladigan sahifalar uchun: token bo‘lsa — auth, bo‘lmasa req.user = null. */
async function optionalAuth(req, res, next) {
  if (!req.headers.authorization) {
    req.user = null;
    req.child = null;
    return next();
  }
  return auth(req, res, next);
}

// Urinishlar cheklovi bazada saqlanadi (rateLimit.js) — serverless nusxalari orasida umumiy.
const rateLimit = (name, max = RATE_MAX, windowSec = 900) => async (req, _res, next) => {
  await limit(`${name}:ip:${req.ip}`, max, windowSec);
  next();
};

/** Foydalanuvchi + faol bola ma’lumoti; rozilik holati bilan. */
async function userPayload(user, child) {
  return { ...publicUser(user, child), needsConsent: !(await hasConsent(user.id)), features: { hints: hintsEnabled() } };
}

/** Bolalar ma’lumotini qayta ishlashdan oldin ota-ona roziligi shart. */
async function requireConsent(req, _res, next) {
  if (!(await hasConsent(req.user.id))) throw new ApiError(409, "Avval ota-ona roziligini bering (Maxfiylik siyosati).");
  next();
}

/** Ota-ona bo‘limi: PIN orqali olingan qisqa muddatli token (X-Parent-Token). */
function assertParent(req, missingMessage = "Ota-ona PIN-kodi kerak") {
  const token = req.headers["x-parent-token"];
  if (!token) throw new ApiError(403, missingMessage);
  try {
    const p = jwt.verify(String(token), jwtSecret(), { algorithms: ["HS256"] });
    if (p.scope !== "parent" || p.sub !== req.user.id || p.tv !== req.user.token_version) throw new Error("scope");
  } catch (err) {
    if (err instanceof ConfigError) throw err;
    throw new ApiError(403, "Ota-ona sessiyasi tugagan. PIN-kodni qayta kiriting");
  }
}

function parentOnly(req, _res, next) {
  assertParent(req);
  next();
}

// --- Auth ---
const registerSchema = z.object({
  name: z.string().trim().min(2, "Ism kamida 2 harfdan iborat bo‘lsin").max(30, "Ism juda uzun"),
  email: z.string().trim().toLowerCase().email("Email manzil noto‘g‘ri"),
  password: z.string().min(6, "Parol kamida 6 belgidan iborat bo‘lsin").max(100),
  consent: z.literal(true, { error: "Maxfiylik siyosatiga rozilik berish shart" }),
});

app.post("/api/auth/register", rateLimit("register"), async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  const { name, email, password } = parsed.data;
  const user = await createAccount({ name, email, passwordHash: await bcrypt.hash(password, 10) });
  if (!user) throw new ApiError(409, "Bu email bilan hisob allaqachon mavjud");
  await recordConsent(user.id);
  const child = await freshChild(await resolveChild(user.id));
  res.status(201).json({ token: sign(user), user: await userPayload(user, child) });
});

app.post("/api/consent", auth, async (req, res) => {
  if (req.body?.accept !== true) throw bad("Rozilik berilmadi");
  await recordConsent(req.user.id);
  res.json({ user: await userPayload(req.user, req.child) });
});

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email("Email manzil noto‘g‘ri"), password: z.string().min(1, "Parolni kiriting") });

app.post("/api/auth/login", rateLimit("login"), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  // Bitta akkauntni turli IP lardan tanlab ochishga urinishlardan himoya: email bo‘yicha ham cheklanadi.
  const emailKey = `login:email:${parsed.data.email}`;
  await limit(emailKey, 10, 900);
  const user = await findUserByEmail(parsed.data.email);
  if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash))) throw new ApiError(401, "Email yoki parol noto‘g‘ri");
  await resetLimit(emailKey);
  const child = await freshChild(await resolveChild(user.id));
  res.json({ token: sign(user), user: await userPayload(user, child) });
});

// --- Parolni tiklash (email orqali) ---
const appUrl = () => (process.env.APP_URL || CLIENT_ORIGIN.find((o) => o.startsWith("https://")) || CLIENT_ORIGIN[0]).replace(/\/$/, "");

app.post("/api/auth/forgot", rateLimit("forgot", 10, 3600), async (req, res) => {
  const parsed = z.object({ email: z.string().trim().toLowerCase().email("Email manzil noto‘g‘ri") }).safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  await limit(`forgot:email:${parsed.data.email}`, 3, 3600);
  res.json(await requestPasswordReset(parsed.data.email, appUrl()));
});

app.post("/api/auth/reset", rateLimit("reset", 10, 3600), async (req, res) => {
  const parsed = z.object({ token: z.string().min(20).max(200), password: z.string().min(6, "Parol kamida 6 belgidan iborat bo‘lsin").max(100) }).safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  await resetPassword(parsed.data.token, parsed.data.password);
  res.json({ ok: true });
});

// --- Profil ---
app.get("/api/me", auth, async (req, res) => res.json({ user: await userPayload(req.user, req.child) }));

// Sinf: 1–4. Qaysi fan qaysi sinfda bor — curriculum.js.
const gradeSchema = z.number().int().refine((g) => GRADES.includes(g));

const profileSchema = z.object({
  name: z.string().trim().min(2).max(30).optional(),
  mascot: z.enum(MASCOTS).optional(),
  gender: z.enum(["boy", "girl"]).optional(),
  design: z.string().refine(isDesign).optional(),
  grade: gradeSchema.optional(),
  subject: z.enum(SUBJECTS).optional(),
  locale: z.enum(["uz", "ru"]).optional(),
  soundEnabled: z.boolean().optional(),
  voiceAutoplay: z.boolean().optional(),
  timezone: z
    .string()
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    })
    .optional(),
});

app.patch("/api/me", auth, async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) throw bad("Ma’lumotlar noto‘g‘ri");
  await assertHeroUnlocked(req.child, parsed.data.mascot);
  // Bu yerda sinf faqat birinchi marta tanlanadi (ro‘yxatdan o‘tishda). Almashtirish — alohida so‘rov: POST /api/me/grade,
  // chunki har bir sinf alohida profil (ball, yutuq, natijalar o‘sha sinfda qoladi).
  if (parsed.data.grade !== undefined && req.child.grade != null && parsed.data.grade !== req.child.grade) {
    throw new ApiError(409, "Sinfni almashtirish uchun profildagi ‘Sinfni o‘zgartirish’ tugmasidan foydalaning");
  }
  // Fan sinfga mos bo‘lishi kerak. Sinf almashganda eski fan yangi sinfda yo‘q bo‘lsa, birinchi mavjud fan tanlanadi.
  const nextGrade = parsed.data.grade ?? req.child.grade;
  if (nextGrade != null) {
    if (parsed.data.subject && !isOffered(nextGrade, parsed.data.subject)) throw bad("Bu sinfda bunday fan yo‘q");
    const currentSubject = parsed.data.subject ?? req.child.subject;
    if (!parsed.data.subject && currentSubject && !isOffered(nextGrade, currentSubject)) parsed.data.subject = subjectsForGrade(nextGrade)[0];
  }
  await updateChild(req.child.id, parsed.data);
  res.json({ user: await userPayload(req.user, await freshChild(await resolveChild(req.user.id, req.child.id))) });
});

// Sinfni almashtirish: har bir sinf — alohida profil. Eski sinfdagi hamma narsa o‘sha profilda saqlanadi, yangi sinf noldan
// boshlanadi, avvalgisiga qaytsangiz eski yutuqlar qaytadi. O‘zgartirish ota-ona PIN-kodi bilan.
app.post("/api/me/grade", auth, async (req, res) => {
  const parsed = z.object({ grade: gradeSchema }).safeParse(req.body);
  if (!parsed.success) throw bad("Sinf noto‘g‘ri");
  if (req.child.grade != null && parsed.data.grade !== req.child.grade) {
    assertParent(req, "Sinfni o‘zgartirish uchun ota-ona PIN-kodini kiriting.");
  }
  const childId = await switchGrade(req.child, parsed.data.grade);
  res.json({ childId, user: await userPayload(req.user, await freshChild(await resolveChild(req.user.id, childId))) });
});

// --- Bola profillari ---
app.get("/api/children", auth, async (req, res) => {
  const list = await listPeople(req.user.id);
  const active = list.find((c) => c.person_id === req.child.person_id);
  res.json({ children: list.map((c) => ({ id: c.id, name: c.name, grade: c.grade, mascot: c.mascot && !MASCOTS.includes(c.mascot) ? replacementMascot(c.mascot, c.gender) : c.mascot, level: c.level })), activeId: active?.id ?? req.child.id });
});

const childSchema = z.object({
  name: z.string().trim().min(2, "Ism kamida 2 harfdan iborat bo‘lsin").max(30),
  grade: gradeSchema.optional(),
  mascot: z.enum(MASCOTS).optional(),
});

app.post("/api/children", auth, parentOnly, async (req, res) => {
  const parsed = childSchema.safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  const c = await createChild(req.user.id, parsed.data);
  res.status(201).json({ child: { id: c.id, name: c.name, grade: c.grade, mascot: c.mascot, level: c.level } });
});

// --- Test ---
const TEST_IDS = TESTS.map((t) => t.id);
const startSchema = z.object({
  grade: gradeSchema,
  subject: z.enum(SUBJECTS),
  mode: z.enum(["quiz", "mistakes", "exam"]).optional(),
  testId: z.enum(TEST_IDS).optional(),
});

app.post("/api/quiz/start", auth, requireConsent, async (req, res) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) throw bad("Sinf yoki fan noto‘g‘ri");
  await assertCanStudy(req.child, parsed.data.subject); // kunlik limit, dam olish soatlari, yopilgan fan
  res.json(await startQuiz(req.child, parsed.data));
});

app.get("/api/quiz/active", auth, async (req, res) => {
  const parsed = startSchema.safeParse({ grade: Number(req.query.grade), subject: req.query.subject, mode: req.query.mode, testId: req.query.testId });
  if (!parsed.success) throw bad("Sinf yoki fan noto‘g‘ri");
  res.json({ session: await activeQuiz(req.child, parsed.data) });
});

const answerSchema = z.object({ index: z.number().int(), answer: z.number().int() });

app.post("/api/quiz/:id/answer", auth, async (req, res) => {
  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri javob");
  res.json(await answerQuiz(req.child, req.params.id, parsed.data));
});

// AI maslahat: joriy savol uchun yo‘naltiruvchi ishora (to‘g‘ri javobsiz). GEMINI_API_KEY bo‘lmasa — 503.
app.post("/api/quiz/:id/hint", auth, requireConsent, rateLimit("hint", 60, 3600), async (req, res) => {
  const parsed = z.object({ index: z.number().int() }).safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri savol raqami");
  res.json(await getHint(req.child, req.params.id, parsed.data.index));
});

app.post("/api/quiz/:id/finish", auth, async (req, res) => {
  const out = await finishQuiz(req.child, req.params.id);
  // Ota-onaga Telegram xabarnomasi (maqsad bajarildi, limitga yetdi...) — javobni kutdirmaydi
  afterStudy(req.child).catch((e) => console.error("Telegram xabarnomasi yuborilmadi:", e.message));
  res.json(out);
});

// --- Natijalar ---
app.get("/api/results/:id", auth, async (req, res) => res.json({ result: await getResult(req.child, req.params.id) }));
app.get("/api/tests", auth, async (req, res) => {
  const parsed = startSchema.pick({ grade: true, subject: true }).safeParse({ grade: Number(req.query.grade ?? req.child.grade), subject: req.query.subject ?? req.child.subject });
  if (!parsed.success) throw bad("Sinf yoki fan noto‘g‘ri");
  res.json({ tests: await listTests(req.child, parsed.data) });
});
// --- Darsliklar: maktab darsliklarining har bir darsi bo‘yicha mashqlar (matnlar { uz, ru }) ---
const visibleTo = (child) => (x) => !(child.hidden_subjects ?? []).includes(x.subject); // ota-ona yopgan fanlar ko‘rinmaydi
// Mehmon (tizimga kirmagan) darsliklar ro‘yxatini va mavzularni ?grade= bo‘yicha ko‘ra oladi; mashq yechish uchun kirish kerak.
const guestGrade = (req) => {
  const g = Number(req.query.grade ?? 1);
  if (!GRADES.includes(g)) throw bad("Sinf noto‘g‘ri");
  return g;
};
const bookScope = (req) => (req.child ? { grade: req.child.grade, visible: visibleTo(req.child) } : { grade: guestGrade(req), visible: () => true });
app.get("/api/books", optionalAuth, async (req, res) => {
  const { grade, visible } = bookScope(req);
  res.json({ books: listBooks(grade).filter(visible) });
});
app.get("/api/books/search", optionalAuth, async (req, res) => {
  const parsed = z.object({ subject: z.enum(SUBJECTS).optional(), book: z.string().max(40).optional(), q: z.string().max(60).optional() }).safeParse(req.query);
  if (!parsed.success) throw bad("Qidiruv so‘rovi noto‘g‘ri");
  const { grade, visible } = bookScope(req);
  const hiddenBooks = new Set(listBooks(grade).filter((b) => !visible(b)).map((b) => b.id));
  res.json({ topics: searchTopics({ ...parsed.data, grade }).filter((x) => !hiddenBooks.has(x.bookId)) });
});
// Bosh sahifadagi "Sinab ko‘ring": tizimga kirmasdan 5 ta namunaviy savol (ball berilmaydi, javob shu yerda tekshiriladi)
app.get("/api/public/sample", async (req, res) => {
  const grade = guestGrade(req);
  const subject = req.query.subject && isOffered(grade, String(req.query.subject)) ? String(req.query.subject) : null;
  const locale = req.query.locale === "ru" ? "ru" : "uz";
  const { rows } = await pool.query(
    `SELECT id, subject, prompt, options, correct_index, explanation FROM questions
      WHERE active AND grade = $1 AND kind = 'text' AND difficulty <= 2 AND ($2::text IS NULL OR subject = $2) ORDER BY random() LIMIT 5`,
    [grade, subject],
  );
  res.set("Cache-Control", "no-store");
  res.json({
    questions: rows.map((q) => ({
      id: q.id,
      subject: q.subject,
      prompt: q.prompt[locale] ?? q.prompt.uz,
      options: q.options[locale] ?? q.options.uz,
      correctIndex: q.correct_index,
      explanation: q.explanation ? (q.explanation[locale] ?? q.explanation.uz) : null,
    })),
  });
});

// --- Duel: ikki o‘quvchi bir xil savollarni 60 soniyada yechadi ---
const duelSubject = z.object({ subject: z.enum(SUBJECTS).nullable().optional(), bot: z.boolean().optional() });
app.get("/api/duel", auth, async (req, res) => res.json(await duelLobby(req.child)));
app.post("/api/duel/find", auth, requireConsent, rateLimit("duel-find", 60, 600), async (req, res) => {
  const parsed = duelSubject.safeParse(req.body ?? {});
  if (!parsed.success) throw bad("Fan noto‘g‘ri");
  await assertCanStudy(req.child, parsed.data.subject ?? undefined);
  res.json(await findDuel(req.child, { subject: parsed.data.subject ?? null, bot: !!parsed.data.bot }));
});
app.post("/api/duel/room", auth, requireConsent, rateLimit("duel-room", 30, 600), async (req, res) => {
  const parsed = duelSubject.safeParse(req.body ?? {});
  if (!parsed.success) throw bad("Fan noto‘g‘ri");
  await assertCanStudy(req.child, parsed.data.subject ?? undefined);
  res.json(await createRoom(req.child, { subject: parsed.data.subject ?? null }));
});
app.post("/api/duel/join", auth, requireConsent, rateLimit("duel-join", 30, 600), async (req, res) => {
  await assertCanStudy(req.child);
  res.json(await joinRoom(req.child, String(req.body?.code ?? "").trim()));
});
app.get("/api/duel/:id", auth, async (req, res) => res.json(await getDuel(req.child, req.params.id)));
app.post("/api/duel/:id/answer", auth, async (req, res) => {
  const parsed = z.object({ index: z.number().int().min(0), answer: z.number().int().min(0) }).safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri javob");
  res.json(await answerDuel(req.child, req.params.id, parsed.data));
});
app.post("/api/duel/:id/react", auth, async (req, res) => res.json(await reactDuel(req.child, req.params.id, String(req.body?.emoji ?? ""))));
app.post("/api/duel/:id/leave", auth, async (req, res) => res.json(await leaveDuel(req.child, req.params.id)));
// --- Shaxmat: navbatdagi raqib, do‘st yoki robot bilan ---
const chessTime = z.object({ timeSec: z.number().int(), bot: z.boolean().optional() });
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
/** O‘yin shu so‘rov bilan tugagan bo‘lsa — ota-onaga xabarnoma (maqsad, limit) yuborilishi mumkin. */
const sendChess = (req, res, game) => {
  if (game.status === "finished") afterStudy(req.child).catch((e) => console.error("Telegram xabarnomasi yuborilmadi:", e.message));
  res.json(game);
};
const chessHome = async (child) => ({ ...(await chess.chessLobby(child)), ...(await learn.learnSummary(child)) });
app.get("/api/chess", auth, async (req, res) => res.json(await chessHome(req.child)));
app.put("/api/chess/level", auth, requireConsent, async (req, res) => {
  await chess.setLevel(req.child, Number(req.body?.level));
  res.json(await chessHome(req.child));
});
// Jonli o‘yinlar, kunlik masala va darslar ("/:id" dan oldin turishi shart)
app.get("/api/chess/live", auth, async (req, res) => res.json(await chess.liveGames(req.child)));
app.get("/api/chess/live/:id", auth, async (req, res) => res.json(await chess.watchGame(req.params.id)));
app.get("/api/chess/puzzle", auth, requireConsent, async (req, res) => res.json(await learn.getPuzzle(req.child)));
app.post("/api/chess/puzzle/move", auth, requireConsent, rateLimit("chess-puzzle", 120, 600), async (req, res) => {
  const parsed = z.object({ move: z.string().regex(UCI), step: z.number().int().min(0) }).safeParse(req.body);
  if (!parsed.success) throw bad("Bunday yurib bo‘lmaydi");
  await assertCanStudy(req.child);
  res.json(await learn.playPuzzle(req.child, parsed.data));
});
app.post("/api/chess/puzzle/hint", auth, requireConsent, async (req, res) => res.json(await learn.hintPuzzle(req.child, { full: req.body?.full === true })));
app.post("/api/chess/puzzle/reveal", auth, requireConsent, async (req, res) => res.json(await learn.revealPuzzle(req.child)));
app.get("/api/chess/lessons", auth, async (req, res) => res.json(await learn.lessonProgress(req.child)));
app.post("/api/chess/lessons/:lesson", auth, requireConsent, rateLimit("chess-lesson", 60, 600), async (req, res) => {
  const stars = Number(req.body?.stars);
  if (![1, 2, 3].includes(stars)) throw bad("Noto‘g‘ri so‘rov");
  await assertCanStudy(req.child);
  res.json(await learn.finishLesson(req.child, req.params.lesson, stars));
});
app.post("/api/chess/find", auth, requireConsent, rateLimit("chess-find", 90, 600), async (req, res) => {
  const parsed = chessTime.safeParse(req.body);
  if (!parsed.success) throw bad("O‘yin vaqti noto‘g‘ri");
  await assertCanStudy(req.child);
  res.json(await chess.findGame(req.child, parsed.data));
});
app.post("/api/chess/room", auth, requireConsent, rateLimit("chess-room", 30, 600), async (req, res) => {
  const parsed = chessTime.safeParse(req.body);
  if (!parsed.success) throw bad("O‘yin vaqti noto‘g‘ri");
  await assertCanStudy(req.child);
  res.json(await chess.createRoom(req.child, parsed.data));
});
app.post("/api/chess/join", auth, requireConsent, rateLimit("chess-join", 30, 600), async (req, res) => {
  await assertCanStudy(req.child);
  res.json(await chess.joinRoom(req.child, String(req.body?.code ?? "").trim()));
});
app.get("/api/chess/:id", auth, async (req, res) => res.json(await chess.getGame(req.child, req.params.id)));
app.post("/api/chess/:id/move", auth, async (req, res) => {
  const parsed = z.object({ move: z.string().regex(UCI), ply: z.number().int().min(0), bot: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) throw bad("Bunday yurib bo‘lmaydi");
  sendChess(req, res, await chess.playMove(req.child, req.params.id, parsed.data));
});
app.post("/api/chess/:id/resign", auth, async (req, res) => sendChess(req, res, await chess.resignGame(req.child, req.params.id)));
app.post("/api/chess/:id/draw", auth, async (req, res) => {
  const parsed = z.object({ action: z.enum(["offer", "accept", "decline"]), botAccepts: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri so‘rov");
  sendChess(req, res, await chess.drawGame(req.child, req.params.id, parsed.data));
});
app.post("/api/chess/:id/assist", auth, async (req, res) => {
  const parsed = z.object({ action: z.enum(["hint", "undo"]) }).safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri so‘rov");
  res.json(await chess.assistGame(req.child, req.params.id, parsed.data.action));
});
app.get("/api/books/topics/:topic/quiz", auth, requireConsent, async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.slice(0, 60) : "";
  const quiz = startBookQuiz(req.params.topic, { q, grade: req.child.grade });
  await assertCanStudy(req.child, quiz.book?.subject);
  res.json(await startBookSession(req.child, quiz));
});
app.get("/api/books/progress", auth, async (req, res) => res.json({ done: await bookProgress(req.child) }));
const bookAnswerSchema = z.object({ quizId: z.string().uuid(), questionId: z.string().max(80), answer: z.number().int() });
app.post("/api/books/answer", auth, async (req, res) => {
  const parsed = bookAnswerSchema.safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri javob");
  const out = await answerBook(req.child, parsed.data);
  if (out.result) afterStudy(req.child).catch((e) => console.error("Telegram xabarnomasi yuborilmadi:", e.message));
  res.json(out);
});
// --- Do‘kon, kun savoli, haftalik topshiriqlar, albom ---
app.get("/api/shop", auth, async (req, res) => res.json(await listShop(req.child)));
app.post("/api/shop/:id/buy", auth, requireConsent, async (req, res) => res.json(await buyItem(req.child, req.params.id)));
app.post("/api/shop/:id/equip", auth, async (req, res) => {
  const parsed = z.object({ equipped: z.boolean() }).safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri so‘rov");
  res.json(await equipItem(req.child, req.params.id, parsed.data.equipped));
});
app.get("/api/daily", auth, async (req, res) => res.json(await getDaily(req.child)));
app.post("/api/daily/answer", auth, async (req, res) => {
  const parsed = z.object({ answer: z.number().int() }).safeParse(req.body);
  if (!parsed.success) throw bad("Noto‘g‘ri javob");
  res.json(await answerDaily(req.child, parsed.data.answer));
});
app.get("/api/weekly", auth, async (req, res) => res.json(await getWeekly(req.child)));
app.post("/api/weekly/:id/claim", auth, async (req, res) => res.json(await claimWeekly(req.child, req.params.id)));
app.get("/api/heroes", auth, async (req, res) => res.json({ heroes: await listHeroes(req.child), current: req.child.mascot }));
// --- Ota-ona bo‘limi ---
app.get("/api/parent/status", auth, async (req, res) => res.json(await pinStatus(req.user.id)));

const pinSchema = z.string().regex(/^\d{4,6}$/, "PIN-kod 4–6 raqamdan iborat bo‘lsin");

app.post("/api/parent/pin", auth, rateLimit("pin-set", 10, 3600), async (req, res) => {
  const parsed = z.object({ pin: pinSchema, password: z.string().min(1, "Parolni kiriting") }).safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  // PIN allaqachon bor va Telegram ulangan bo‘lsa — almashtirish faqat Telegram'dagi ✅ bilan (bola PIN/parolni bilsa ham)
  if ((await pinStatus(req.user.id)).hasPin && (await linkedChat(req.user.id))) {
    if (!(await bcrypt.compare(parsed.data.password, req.user.password_hash))) throw new ApiError(401, "Parol noto‘g‘ri");
    return res.status(202).json({ pending: true, approvalId: await requestPinChange(req.user, parsed.data.pin) });
  }
  await setPin(req.user, parsed.data);
  res.json({ ok: true });
});

app.post("/api/parent/verify", auth, async (req, res) => {
  const parsed = z.object({ pin: pinSchema }).safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  const key = `pin:${req.user.id}`;
  await limit(key, 5, 900, "PIN-kod juda ko‘p marta noto‘g‘ri kiritildi. 15 daqiqadan keyin urinib ko‘ring.");
  if (!(await checkPin(req.user, parsed.data.pin))) {
    notifyPinFail(req.user).catch((e) => console.error("PIN ogohlantirishi yuborilmadi:", e.message));
    throw new ApiError(401, "PIN-kod noto‘g‘ri");
  }
  await resetLimit(key);
  const expiresIn = 15 * 60;
  res.json({ parentToken: jwt.sign({ sub: req.user.id, scope: "parent", tv: req.user.token_version }, jwtSecret(), { expiresIn }), expiresIn });
});

app.get("/api/parent/overview", auth, parentOnly, async (req, res) => {
  res.json(await overview(req.user.id, req.query.child ?? req.child.id, req.child.locale));
});

// --- Ota-ona vositalari: hisobot, zaif tomonlar, sozlamalar, mukofot, xabarlar, kirish tarixi ---
app.get("/api/parent/insights", auth, parentOnly, async (req, res) => {
  const { child, ids } = await personOf(req.user.id, req.query.child ?? req.child.id);
  const [weekly, weak, visitList, goals, messages, compare] = await Promise.all([
    weeklyReport(ids, child.timezone), weakAreas(ids), visits(child), listGoals(child), listMessages(child), compareChildren(req.user.id),
  ]);
  res.json({ weekly, weak, visits: visitList, goals, messages, compare, settings: settingsOf(child), stickers: STICKERS });
});

const hourSchema = z.number().int().min(0).max(24).nullable();
const settingsSchema = z.object({
  child: z.string().uuid(),
  dailyGoalMin: z.number().int().min(5).max(180).nullable(),
  dailyLimitMin: z.number().int().min(5).max(240).nullable(),
  allowedFrom: hourSchema,
  allowedTo: hourSchema,
  hiddenSubjects: z.array(z.enum(SUBJECTS)).max(SUBJECTS.length),
  focusSubject: z.enum(SUBJECTS).nullable(),
});
app.put("/api/parent/settings", auth, parentOnly, async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) throw bad("Sozlamalar noto‘g‘ri");
  const s = parsed.data;
  if ((s.allowedFrom == null) !== (s.allowedTo == null) || (s.allowedFrom != null && s.allowedFrom === s.allowedTo)) throw bad("Ruxsat etilgan soatlarning boshi va oxirini to‘g‘ri tanlang");
  if (s.allowedFrom === 24) throw bad("Boshlanish soati 0–23 oralig‘ida bo‘lsin");
  if (s.allowedTo === 0) s.allowedTo = 24;
  if (s.dailyGoalMin && s.dailyLimitMin && s.dailyGoalMin > s.dailyLimitMin) throw bad("Kunlik maqsad limitdan katta bo‘lmasin");
  if (s.focusSubject && s.hiddenSubjects.includes(s.focusSubject)) throw bad("Ustuvor fan yopilgan fanlar ichida bo‘lmasin");
  // Telegram ulangan bo‘lsa: bolaga ko‘proq erkinlik beradigan o‘zgarish faqat ota-onaning Telegram'idagi ✅ bilan
  const { child } = await personOf(req.user.id, s.child);
  const old = settingsOf(child);
  if (isRelaxing(old, s) && (await linkedChat(req.user.id))) {
    const { child: _c, ...payload } = s;
    const approvalId = await requestApproval(req.user.id, { childId: child.id, kind: "settings", payload, summary: describeChange(old, payload), childName: child.name });
    return res.status(202).json({ pending: true, approvalId });
  }
  res.json({ settings: await updateSettings(req.user.id, s.child, s) });
});

const goalSchema = z.object({
  child: z.string().uuid(),
  reward: z.string().trim().min(2, "Mukofotni yozing").max(80),
  targetTests: z.number().int().min(1).max(50),
  minAccuracy: z.number().int().min(0).max(100),
  days: z.number().int().min(1).max(60),
});
app.post("/api/parent/goals", auth, parentOnly, async (req, res) => {
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  res.json({ goals: await createGoal(req.user.id, parsed.data.child, parsed.data) });
});
app.delete("/api/parent/goals/:id", auth, parentOnly, async (req, res) => {
  await deleteGoal(req.user.id, req.params.id);
  res.json({ ok: true });
});

const messageSchema = z.object({ child: z.string().uuid(), text: z.string().trim().min(1, "Xabar yozing").max(140), sticker: z.enum(STICKERS).nullable().optional() });
app.post("/api/parent/messages", auth, parentOnly, rateLimit("parent-msg", 30, 3600), async (req, res) => {
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) throw bad(parsed.error.issues[0].message);
  res.json({ messages: await sendMessage(req.user.id, parsed.data.child, parsed.data) });
});

// --- Telegram ---
app.get("/api/parent/telegram", auth, parentOnly, async (req, res) => res.json(await telegramStatus(req.user.id)));
app.post("/api/parent/telegram/link", auth, parentOnly, rateLimit("tg-link", 20, 3600), async (req, res) => res.json(await createLinkUrl(req.user.id)));
app.delete("/api/parent/telegram", auth, parentOnly, async (req, res) => {
  await unlinkTelegram(req.user.id);
  res.json({ ok: true });
});
app.get("/api/parent/approvals/:id", auth, async (req, res) => res.json(await approvalStatus(req.user.id, req.params.id)));

// Telegram webhook: so‘rov Telegram'dan kelganini maxfiy sarlavha orqali tekshiramiz
app.post("/api/telegram/webhook", async (req, res) => {
  if (req.headers["x-telegram-bot-api-secret-token"] !== webhookSecret()) return res.status(403).json({ error: "forbidden" });
  try {
    await handleUpdate(req.body ?? {});
  } catch (err) {
    console.error("Telegram update xatosi:", err.message);
  }
  res.json({ ok: true });
});

// Haftalik hisobot (Vercel Cron: yakshanba 19:00 Toshkent). CRON_SECRET bilan himoyalangan.
app.get("/api/telegram/weekly", async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(403).json({ error: "forbidden" });
  res.json(await weeklyDigest());
});

app.post("/api/parent/report/email", auth, parentOnly, rateLimit("report-mail", 5, 3600), async (req, res) => {
  res.json(await emailWeeklyReport(req.user, String(req.body?.child ?? req.child.id)));
});

// Bola uchun: bugungi vaqt va cheklovlar, ota-ona xabarlari va mukofot maqsadi
app.get("/api/me/extras", auth, async (req, res) => res.json(await childExtras(req.child)));
app.post("/api/me/messages/:id/seen", auth, async (req, res) => {
  await markMessageSeen(req.child, req.params.id);
  res.json({ ok: true });
});

app.delete("/api/parent/children/:id", auth, parentOnly, async (req, res) => {
  await deleteChild(req.user.id, req.params.id, req.body?.confirmName);
  res.json({ ok: true });
});

app.delete("/api/parent/account", auth, parentOnly, rateLimit("delete-account", 5, 3600), async (req, res) => {
  await deleteAccount(req.user, { password: String(req.body?.password ?? ""), confirm: req.body?.confirm });
  res.json({ ok: true });
});

app.get("/api/progress", auth, async (req, res) => res.json(await getProgress(req.child, subjectsForGrade(req.child.grade ?? 1))));

// --- O‘quv dasturi (ochiq): sinflar, fanlar va savollar bazasi holati ---
app.get("/api/curriculum", async (_req, res) => {
  const { rows } = await pool.query("SELECT grade, subject, count(*)::int AS n FROM questions WHERE active GROUP BY grade, subject");
  const count = new Map(rows.map((r) => [`${r.grade}:${r.subject}`, r.n]));
  res.set("Cache-Control", "public, max-age=300");
  res.json({
    grades: GRADES.map((grade) => ({
      grade,
      subjects: subjectsForGrade(grade).map((id) => {
        const questions = count.get(`${grade}:${id}`) ?? 0;
        return { id, questions, ready: questions >= READY_MIN_QUESTIONS };
      }),
    })),
  });
});

// Bazaga ulanish xatosining turi (maxfiy ma’lumotsiz) — Vercel sozlamalaridagi muammoni tez topish uchun
const DB_HINTS = {
  "28P01": "Baza paroli noto‘g‘ri — DATABASE_URL ni tekshiring",
  "28000": "Ulanish rad etildi — ehtimol SSL kerak: DATABASE_SSL=true",
  "3D000": "Bunday baza yo‘q — DATABASE_URL dagi baza nomini tekshiring",
  ECONNREFUSED: "Bazaga ulanib bo‘lmadi — DATABASE_URL o‘rnatilmagan bo‘lishi mumkin",
  ENOTFOUND: "Baza manzili topilmadi — DATABASE_URL dagi host noto‘g‘ri",
  ETIMEDOUT: "Bazaga ulanish vaqti tugadi",
  SELF_SIGNED_CERT_IN_CHAIN: "SSL sertifikati muammosi — DATABASE_SSL=true",
};
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
  } catch (err) {
    const code = err?.code ?? (/ssl|insecure/i.test(err?.message ?? "") ? "28000" : "unknown");
    console.error("Health: bazaga ulanib bo‘lmadi:", code, err?.message);
    return res.status(503).json({
      ok: false,
      db: code,
      hint: DB_HINTS[code] ?? "Bazaga ulanib bo‘lmadi — Vercel loglarini tekshiring",
      config: { databaseUrl: Boolean(process.env.DATABASE_URL), databaseSsl: process.env.DATABASE_SSL ?? null, jwtSecret: Boolean(process.env.JWT_SECRET) },
    });
  }
  res.json({ ok: true, grades: GRADES, subjects: SUBJECTS });
});

app.use((err, req, res, _next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  if (err instanceof ConfigError) {
    console.error(err.message);
    return res.status(500).json({ error: "Server noto‘g‘ri sozlangan. Administrator JWT_SECRET ni tekshirsin." });
  }
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "So‘rov formati noto‘g‘ri" });
  console.error(`${req.method} ${req.path}:`, err.code ?? "", err.message);
  if (isDbUnavailable(err) || /schema|sxema/i.test(err.message)) return res.status(503).json({ error: "Ma’lumotlar bazasi vaqtincha mavjud emas. Birozdan keyin urinib ko‘ring." });
  res.status(500).json({ error: "Serverda xatolik yuz berdi" });
});

if (!process.env.VERCEL && !process.env.MULTIKIDS_NO_LISTEN) {
  try {
    jwtSecret();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  init()
    .then(() => app.listen(PORT, () => console.log(`API http://localhost:${PORT} manzilida ishlamoqda`)))
    .catch((err) => {
      console.error("PostgreSQL'ga ulanib bo‘lmadi:", err.message);
      process.exit(1);
    });
}

export default app;
