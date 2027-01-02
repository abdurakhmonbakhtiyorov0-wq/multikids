import type { Grade, MascotId, RewardId, Subject } from "./data";
import { tr } from "./i18n";

// Ishlab chiqarishda NEXT_PUBLIC_API_URL majburiy (Vercel loyihasi sozlamalarida).
// `next dev` da u bo‘sh qoldiriladi: so‘rovlar shu saytga ketadi va next.config.ts dagi proxy ularni lokal backend'ga uzatadi
// (localhost ham, tunnel ham bir xil ishlaydi).
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" || (typeof window !== "undefined" && window.location.hostname !== "localhost") ? "" : "http://localhost:4000");
const TOKEN_KEY = "bilimdon-token";

export type Gender = "boy" | "girl";
export type Profile = { mascot: MascotId | null; gender: Gender | null; design: string | null; grade: Grade | null; subject: Subject | null };
export type ChildInfo = {
  id: string;
  locale: "uz" | "ru";
  soundEnabled: boolean;
  voiceAutoplay: boolean;
  timezone: string;
  balance: number;
  xp: number;
  level: number;
  levelTitle: string;
  equipped: RewardId[];
  levelFloorXp: number;
  levelCeilXp: number;
  streak: number;
  bestStreak: number;
  /** Ota-ona yopgan fanlar va ustuvor fan */
  hiddenSubjects?: Subject[];
  focusSubject?: Subject | null;
};
export type User = { id: string; name: string; email: string; profile: Profile; createdAt: string; child?: ChildInfo; needsConsent?: boolean; features?: { hints: boolean } };

export type QuizQuestion = { id: string; prompt: string; options: string[]; difficulty: string; topic?: string; image?: { src: string; alt: string } | null };
export type QuizMode = "quiz" | "mistakes" | "exam";
export type TestId = "level-1" | "level-2" | "level-3" | "level-4" | "level-5" | "mixed" | "exam";
export type TestInfo = {
  id: TestId;
  kind: "level" | "mixed" | "exam";
  order: number;
  title: string;
  label: string;
  note: string;
  total: number;
  pointsPerCorrect: number;
  timeLimitSec: number | null;
  available: boolean;
  unlocked: boolean;
  lockedReason: string | null;
  attempts: number;
  bestAccuracy: number | null;
  bestScore: number | null;
  bestMark: number | null;
  inProgress: { answered: number; total: number } | null;
};
export type QuizSession = { sessionId: string; mode: QuizMode; testId: TestId | "mistakes"; testTitle: string; pointsPerCorrect: number; deadlineAt: string | null; serverNow: string; total: number; index: number; question: QuizQuestion | null; state: QuizState; resumed: boolean };
export type QuizState = { answered: number; correct: number; incorrect: number; score: number; streak: number; equipped: RewardId[]; earned: RewardId[] };
export type RewardEvent = { type: "equip"; item: RewardId } | { type: "remove"; item: RewardId | null } | { type: "celebrate" };
export type AnswerResult = { correct: boolean; correctIndex: number; explanation: string; event: RewardEvent; state: QuizState; next: QuizQuestion | null; total?: number };
export type ReviewAnswer = { questionId: string; prompt: string; options: string[]; chosen: number; correctIndex: number; explanation: string };
export type QuizResult = {
  id: string;
  mode?: QuizMode;
  testId?: string;
  testTitle?: string;
  mark?: number | null;
  xp?: number;
  grade: Grade;
  subject: Subject;
  total: number;
  correct: number;
  incorrect: number;
  score: number;
  maxScore: number;
  accuracy: number;
  bestStreak: number;
  equipped: RewardId[];
  earned: RewardId[];
  durationSec: number;
  createdAt: string;
  answers?: ReviewAnswer[];
};
export type ShopItem = { id: RewardId; category: string; name: string; price: number; minLevel: number; owned: boolean; equipped: boolean; levelLocked: boolean; affordable: boolean };
export type ShopData = { balance: number; level: number; items: ShopItem[] };
export type NewAchievement = { id: string; title: string; description: string; rewardPoints?: number };
export type DailyData = {
  day: string;
  points: number;
  question: QuizQuestion;
  answered: boolean;
  result: { correct: boolean; chosen: number; correctIndex: number; explanation: string; earned: number } | null;
  newAchievements?: NewAchievement[];
};
export type WeeklyTask = { id: string; title: string; target: number; progress: number; reward: number; complete: boolean; claimed: boolean };
export type WeeklyData = { weekStart: string; tasks: WeeklyTask[]; allClaimed: boolean; earned?: number; newAchievements?: NewAchievement[] };
export type HeroInfo = { id: MascotId; unlocked: boolean; requirement: string | null };
export type Settings = { name?: string; locale?: "uz" | "ru"; soundEnabled?: boolean; voiceAutoplay?: boolean; timezone?: string };

export type Progress = {
  grade?: number | null;
  totalPoints: number;
  quizzes: number;
  totalCorrect: number;
  bySubject: Record<Subject, { attempts: number; bestScore: number; avgAccuracy: number; mistakesToReview?: number }>;
  rewards: RewardId[];
  achievements: { id: string; title: string; description: string; unlocked: boolean }[];
  balance?: number;
  xp?: number;
  level?: number;
  streak?: number;
  bestStreak?: number;
  dailyGoal?: { goal: number; done: number; met: boolean };
  recent: QuizResult[];
};

export class ApiError extends Error {
  /** code — maxsus holat: "daily-limit", "quiet-hours", "subject-hidden" (bola uchun alohida ekran) */
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  },
};

const CHILD_KEY = "multikids-child";
const PARENT_KEY = "multikids-parent";

/** Faol bola profili (qurilmada saqlanadi, server har so‘rovda ota-onaga tegishliligini tekshiradi). */
export const childStore = {
  get: () => {
    try {
      return localStorage.getItem(CHILD_KEY);
    } catch {
      return null;
    }
  },
  set: (id: string | null) => {
    try {
      if (id) localStorage.setItem(CHILD_KEY, id);
      else localStorage.removeItem(CHILD_KEY);
    } catch {}
  },
};

/** Ota-ona PIN sessiyasi: faqat shu brauzer oynasi uchun (sessionStorage), 15 daqiqa. */
export const parentStore = {
  get: () => {
    try {
      const raw = sessionStorage.getItem(PARENT_KEY);
      if (!raw) return null;
      const { token, exp } = JSON.parse(raw) as { token: string; exp: number };
      if (Date.now() > exp) {
        sessionStorage.removeItem(PARENT_KEY);
        return null;
      }
      return token;
    } catch {
      return null;
    }
  },
  set: (token: string | null, expiresInSec = 900) => {
    try {
      if (token) sessionStorage.setItem(PARENT_KEY, JSON.stringify({ token, exp: Date.now() + expiresInSec * 1000 - 5000 }));
      else sessionStorage.removeItem(PARENT_KEY);
    } catch {}
  },
};

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  // Bo‘sh manzil faqat ishlab chiqishda (proxy) mumkin; production'da NEXT_PUBLIC_API_URL siz so‘rov yuboradigan joy yo‘q.
  if (!API_URL && process.env.NODE_ENV !== "development") throw new ApiError(tr("Backend manzili sozlanmagan (NEXT_PUBLIC_API_URL)."), 0);
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(childStore.get() ? { "X-Child-Id": childStore.get()! } : {}),
        ...(parentStore.get() ? { "X-Parent-Token": parentStore.get()! } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(tr("Server bilan bog‘lanib bo‘lmadi. Backend ishga tushirilganini tekshiring."), 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(tr(data.error || "Kutilmagan xatolik yuz berdi"), res.status, data.code);
  return data as T;
}

// --- Ota-ona vositalari ---
/** Telegram'da tasdiqlash kutilayotgan javob (202). */
export type Pending = { pending: true; approvalId: string };
export const isPending = (r: unknown): r is Pending => typeof r === "object" && r !== null && (r as Pending).pending === true;

/** Ota-ona Telegram'da ✅/❌ bosguncha kutadi (15 daqiqagacha). */
export async function waitApproval(id: string, signal?: { cancelled: boolean }): Promise<"approved" | "denied" | "expired"> {
  for (let i = 0; i < 450; i++) {
    if (signal?.cancelled) return "expired";
    const r = await api<{ status: string }>(`/api/parent/approvals/${id}`).catch(() => ({ status: "pending" }));
    if (r.status !== "pending") return r.status as "approved" | "denied" | "expired";
    await new Promise((res) => setTimeout(res, 2000));
  }
  return "expired";
}
export type TelegramStatus = { configured: boolean; linked: boolean; name: string | null; linkedAt: string | null; botUsername: string | null };
export type ParentSettings = { dailyGoalMin: number | null; dailyLimitMin: number | null; allowedFrom: number | null; allowedTo: number | null; hiddenSubjects: Subject[]; focusSubject: Subject | null };
export type ParentGoal = { id: string; reward: string; targetTests: number; minAccuracy: number; progress: number; done: boolean; endsAt: string; expired: boolean };
export type ParentMessage = { id: string; text: string; sticker: string | null; createdAt: string; seenAt?: string | null };
export type WeekStats = { tests: number; lessons: number; minutes: number; accuracy: number | null };
export type ParentInsights = {
  weekly: { current: WeekStats; previous: WeekStats; bestSubject: { subject: Subject; accuracy: number } | null; hardestSubject: { subject: Subject; accuracy: number } | null; daily: { day: string; minutes: number; tests: number }[] };
  weak: { subject: Subject; grade: number; testId: string; testTitle: string; accuracy: number; attempts: number; mistakes: number; suggestion: string; lastAt: string }[];
  visits: { day: string; device: "phone" | "tablet" | "desktop"; firstAt: string; lastAt: string; hits: number }[];
  goals: ParentGoal[];
  messages: ParentMessage[];
  compare: { id: string; name: string; grade: number | null; level: number; streak: number; tests: number; lessons: number; minutes: number; accuracy: number | null }[];
  settings: ParentSettings;
  stickers: string[];
};
export type ChildExtras = {
  access: { blocked: "daily-limit" | "quiet-hours" | "paused" | null; todayMinutes: number; goalMinutes: number | null; limitMinutes: number | null; allowedFrom: number | null; allowedTo: number | null };
  focusSubject: Subject | null;
  messages: ParentMessage[];
  goals: ParentGoal[];
};
// --- Darsliklar --- (matnlar ikki tilda keladi: { uz, ru })
export type Bi = { uz: string; ru: string };
export type Book = { id: string; title: Bi; part: Bi | null; grade: number; subject: Subject; authors: string; total: number; topics: number };
export type BookTopic = { bookId: string; section: Bi; topicId: string; title: Bi; lesson?: number; review?: boolean; total: number; matches: number; titleHit: boolean };
export type BookQuiz = {
  quizId: string;
  focus: string | null;
  book: { id: string; title: Bi; part: Bi | null; subject: Subject };
  section: Bi;
  topic: { id: string; title: Bi; lesson?: number; review?: boolean };
  questions: BookGame[];
};
/** 1-sinf mini-o‘yini: tovush, harf, bo‘g‘in, «Ha / Yo‘q», topishmoq, so‘z ma’nosi yoki oddiy savol. */
export type BookGameKind = "sound" | "case" | "missing" | "syllables" | "yesno" | "riddle" | "meaning" | "choice" | "count" | "number" | "add" | "sub" | "compare" | "shape";
export type BookGame = {
  id: string;
  kind: BookGameKind;
  prompt: Bi;
  picture: string | null;
  display: string | null;
  /** Sanash uchun rasmlar guruhlari (matematika): har guruhda `n` ta bir xil rasm. */
  counts?: { emoji: string; n: number }[] | null;
  /** Guruhlar orasidagi amal belgisi («+»), bo‘lmasa guruhlar yonma-yon solishtiriladi. */
  op?: string | null;
  options: (Bi & { emoji?: string })[];
};
/** Mashq yakuni — oxirgi javob bilan birga keladi. `focused`: qidirilgan so‘z bo‘yicha qisman mashq (dars tugatilgan hisoblanmaydi). */
export type BookResult = { correct: number; total: number; stars: number; points: number; focused: boolean; newAchievements: NewAchievement[] };
export type BookAnswer = { correct: boolean; correctIndex: number; explanation: Bi; result: BookResult | null };
type BookLessonRef = { topic: Bi; book: Bi | null; part: Bi | null; subject: Subject; grade: number; correct: number; total: number; accuracy: number };
export type ParentBookReport = {
  lessons: number;
  points: number;
  accuracy: number | null;
  bySubject: { subject: Subject; grade: number; done: number; total: number; accuracy: number; minutes: number }[];
  weak: (BookLessonRef & { topicId: string })[];
  history: (BookLessonRef & { id: string; date: string; points: number; minutes: number })[];
};
