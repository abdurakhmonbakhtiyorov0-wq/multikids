// «Darsliklar» bo‘limi: maktab darsliklarining har bir darsi (mavzusi) bo‘yicha mashq savollari.
// Tuzilma: darslik → bo‘lim → mavzu (dars) → savollar. Matnlar ikki tilda: { uz, ru } (yoki ikkalasida bir xil satr).
// O‘zbek kirill yozuvi mijozda lotindan avtomatik o‘giriladi.
// Savollar xotirada saqlanadi (bazaga yozilmaydi). To‘g‘ri javob mijozga yuborilmaydi:
// variantlar har bir mashq uchun tasodifiy `quizId` bilan aralashtiriladi va javob serverda tekshiriladi.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { ApiError } from "../errors.js";
import { arrangeOptions } from "../quizEngine.js";
import alifbe from "./alifbe-1.js";
import oqish1 from "./oqish-1-1.js";
import oqish2 from "./oqish-1-2.js";
import onaTili1 from "./ona-tili-1-1.js";
import onaTili2 from "./ona-tili-1-2.js";
import matem1 from "./matematika-1-1.js";
import matem2 from "./matematika-1-2.js";
import tabiiy1 from "./tabiiy-fanlar-1-1.js";
import tabiiy2 from "./tabiiy-fanlar-1-2.js";
import ingliz1 from "./ingliz-tili-1.js";
// 2-sinf
import matem21 from "./matematika-2-1.js";
import matem22 from "./matematika-2-2.js";
import onaTili21 from "./ona-tili-2-1.js";
import onaTili22 from "./ona-tili-2-2.js";
import oqish21 from "./oqish-2-1.js";
import tabiiy21 from "./tabiiy-fanlar-2-1.js";
import rus2 from "./rus-tili-2.js";
import ingliz2 from "./ingliz-tili-2.js";
// 3-sinf
import matem31 from "./matematika-3-1.js";
import matem32 from "./matematika-3-2.js";
import onaTili31 from "./ona-tili-3-1.js";
import onaTili32 from "./ona-tili-3-2.js";
import oqish31 from "./oqish-3-1.js";
import tabiiy31 from "./tabiiy-fanlar-3-1.js";
import rus3 from "./rus-tili-3.js";
import ingliz3 from "./ingliz-tili-3.js";
// 4-sinf
import matem41 from "./matematika-4-1.js";
import matem42 from "./matematika-4-2.js";
import matem43 from "./matematika-4-3.js";
import onaTili41 from "./ona-tili-4-1.js";
import onaTili42 from "./ona-tili-4-2.js";
import onaTili43 from "./ona-tili-4-3.js";
import oqish41 from "./oqish-4-1.js";
import tabiiy41 from "./tabiiy-fanlar-4-1.js";
import rus4 from "./rus-tili-4.js";
import ingliz4 from "./ingliz-tili-4.js";

export const BOOK_QUIZ_LENGTH = 10;
const RAW = [
  alifbe, onaTili1, onaTili2, oqish1, oqish2, matem1, matem2, tabiiy1, tabiiy2, ingliz1,
  onaTili21, onaTili22, oqish21, matem21, matem22, tabiiy21, rus2, ingliz2,
  onaTili31, onaTili32, oqish31, matem31, matem32, tabiiy31, rus3, ingliz3,
  onaTili41, onaTili42, onaTili43, oqish41, matem41, matem42, matem43, tabiiy41, rus4, ingliz4,
];

/** Matnni { uz, ru } ko‘rinishiga keltiradi. */
const bi = (v) => (typeof v === "string" ? { uz: v, ru: v } : { uz: v.uz, ru: v.ru ?? v.uz });

const QUESTION_BY_ID = new Map();

/**
 * 1-sinf mini-o‘yinlari (scripts/generate-book-games.js yaratadi): mavzu ID → o‘yinlar.
 * O‘yini bor darsda matnli savollar o‘rniga shular beriladi (2–3 ta katta javob).
 */
const GAMES = JSON.parse(readFileSync(new URL("./games.json", import.meta.url), "utf8"));
/** Matnli savollarda ham bolaga 3 tadan ortiq variant ko‘rsatilmaydi. */
const MAX_OPTIONS = 3;

/** Ixcham yozuvni to‘liq obyektlarga aylantiradi. To‘g‘ri javob doim options[0] da. */
export const BOOKS = RAW.map((b) => {
  const sections = b.sections.map((sec) => {
    const own = [];
    const topics = sec.topics.map((tp) => {
      const id = `${b.id}.${tp.id}`;
      if (tp.review) return { id, title: bi(tp.title), lesson: tp.lesson ?? null, review: true, questions: [] };
      const games = GAMES[id];
      const questions = games
        ? games.map((g) => ({ ...g, explanation: g.explanation ?? { uz: "", ru: "" } }))
        : tp.questions.map(([prompt, correct, wrong, explanation], i) => {
            const right = bi(correct);
            return {
              id: `${id}.${String(i + 1).padStart(2, "0")}`,
              kind: "choice",
              prompt: bi(prompt),
              options: [right, ...wrong.slice(0, MAX_OPTIONS - 1).map(bi)],
              answer: 0,
              explanation: explanation ? bi(explanation) : { uz: `To‘g‘ri javob: ${right.uz}`, ru: `Правильный ответ: ${right.ru}` },
            };
          });
      for (const q of questions) QUESTION_BY_ID.set(q.id, q);
      own.push(...questions);
      return { id, title: bi(tp.title), lesson: tp.lesson ?? null, review: false, questions };
    });
    // «Takrorlash» darslari — shu bo‘limdagi barcha mavzular savollaridan.
    for (const tp of topics) if (tp.review) tp.questions = own;
    return { id: sec.id, title: bi(sec.title), topics };
  });
  return { id: b.id, title: bi(b.title), part: b.part ? bi(b.part) : null, grade: b.grade, subject: b.subject, authors: b.authors, sections };
});

const TOPIC_BY_ID = new Map(BOOKS.flatMap((b) => b.sections.flatMap((s) => s.topics.map((tp) => [tp.id, { book: b, section: s, topic: tp }]))));

const bookInfo = (b) => ({ id: b.id, title: b.title, part: b.part, grade: b.grade, subject: b.subject, authors: b.authors });
const ownQuestions = (b) => b.sections.flatMap((s) => s.topics.filter((tp) => !tp.review).flatMap((tp) => tp.questions));

/** Dars haqida qisqa ma’lumot (natijalar va ota-ona hisoboti uchun); dars olib tashlangan bo‘lsa — null. */
export function topicInfo(topicId) {
  const f = TOPIC_BY_ID.get(topicId);
  return f ? { topic: f.topic.title, review: f.topic.review, book: f.book.title, part: f.book.part } : null;
}

/** Shu sinf va fan darsliklaridagi darslar soni (takrorlashsiz). */
export const lessonCounts = (grade, subject) =>
  BOOKS.filter((b) => b.grade === grade && b.subject === subject).reduce((n, b) => n + b.sections.reduce((m, s) => m + s.topics.filter((x) => !x.review).length, 0), 0);

export const allBookQuestions = () => [...QUESTION_BY_ID.values()];

export function listBooks(grade) {
  return BOOKS.filter((b) => grade == null || b.grade === grade).map((b) => ({
    ...bookInfo(b),
    total: ownQuestions(b).length,
    topics: b.sections.reduce((n, s) => n + s.topics.length, 0),
  }));
}

/** Qidiruv uchun matnni bir xil ko‘rinishga keltiradi: kichik harf, o‘/g‘ belgilari va tirnoqlar bir xil. */
export function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[‘’ʻʼ`´']/g, "'")
    .replace(/[«»“”"()?!.,:;—–-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const both = (v) => `${v.uz} ${v.ru}`;
const questionText = (q) => normalize(`${both(q.prompt)} ${both(q.options[q.answer])} ${both(q.explanation)}`);

/** Variantlar tartibi: «Ha / Yo‘q» joyida qoladi, qolganlari har mashqda aralashtiriladi. */
const arrange = (quizId, q) => (q.fixed ? { options: q.options, correctIndex: q.answer } : arrangeOptions(quizId, q.id, q.options, q.answer));

/** Har bir so‘rov so‘zi matndagi biror so‘zning boshi bo‘lishi kerak: «qish» → «qishda» topiladi, «o‘qish» emas. */
function hasWords(text, ws) {
  const padded = ` ${text}`;
  return ws.every((w) => padded.includes(` ${w}`));
}

const words = (q) => normalize(q).split(" ").filter(Boolean);
const titleHits = (s, tp, ws) => ws.length > 0 && hasWords(normalize(`${both(tp.title)} ${both(s.title)}`), ws);
const matching = (questions, ws) => (ws.length ? questions.filter((q) => hasWords(questionText(q), ws)) : questions);

/**
 * Fan (va ixtiyoriy darslik) bo‘yicha mavzular. `q` berilsa — nomi yoki savollarida shu so‘zlar (o‘zbekcha yoki ruscha)
 * uchragan mavzular, nomi mos kelganlari birinchi. `matches` — so‘z uchragan savollar soni.
 */
export function searchTopics({ subject, book, grade, q = "" }) {
  const ws = words(q);
  const out = [];
  for (const b of BOOKS) {
    if ((subject && b.subject !== subject) || (book && b.id !== book) || (grade != null && b.grade !== grade)) continue;
    for (const s of b.sections) {
      for (const tp of s.topics) {
        const titleHit = titleHits(s, tp, ws);
        const matches = titleHit || !ws.length ? tp.questions.length : tp.review ? 0 : matching(tp.questions, ws).length;
        if (ws.length && !titleHit && !matches) continue;
        // Darsning o‘z nomi mos kelsa 2, faqat bo‘lim nomi mos kelsa 1.
        const rank = titleHit ? (hasWords(normalize(both(tp.title)), ws) ? 2 : 1) : 0;
        out.push({ rank, topic: { bookId: b.id, section: s.title, topicId: tp.id, title: tp.title, lesson: tp.lesson, review: tp.review, total: tp.questions.length, matches, titleHit } });
      }
    }
  }
  if (ws.length) out.sort((a, b) => b.rank - a.rank || Number(!!a.topic.review) - Number(!!b.topic.review) || (a.rank ? 0 : b.topic.matches - a.topic.matches));
  return out.map((x) => x.topic);
}

/** Mavzudan tasodifiy savollar (javobsiz, ikki tilda). `q` berilsa — faqat shu so‘z uchragan savollar (topilmasa — butun mavzu). */
export function startBookQuiz(topicId, { q = "", grade, length = BOOK_QUIZ_LENGTH } = {}) {
  const found = TOPIC_BY_ID.get(topicId);
  if (!found) throw new ApiError(404, "Darslik mavzusi topilmadi");
  // Boshqa sinf darsligi — bu o‘quvchi uchun yopiq
  if (grade != null && found.book.grade !== grade) throw new ApiError(403, "Bu darslik sizning sinfingiz uchun emas");
  const { book, section, topic } = found;
  const ws = words(q);
  const focused = ws.length && !titleHits(section, topic, ws) && !topic.review ? matching(topic.questions, ws) : [];
  const pool = focused.length ? focused : topic.questions;
  const quizId = randomUUID();
  // Dars o‘yinlari o‘ylangan tartibda (turlari almashib keladi); takrorlash va matnli savollar aralashtiriladi.
  const ordered = !topic.review && !focused.length && pool.every((x) => x.kind !== "choice");
  const picked = (ordered ? pool : [...pool].sort(() => Math.random() - 0.5)).slice(0, length);
  return {
    quizId,
    book: bookInfo(book),
    section: section.title,
    topic: { id: topic.id, title: topic.title, lesson: topic.lesson, review: topic.review },
    focus: focused.length ? q : null,
    questions: picked.map((x) => ({ id: x.id, kind: x.kind, prompt: x.prompt, picture: x.picture ?? null, display: x.display ?? null, counts: x.counts ?? null, op: x.op ?? null, options: arrange(quizId, x).options })),
  };
}

export function checkBookAnswer({ quizId, questionId, answer }) {
  const q = QUESTION_BY_ID.get(String(questionId));
  if (!q) throw new ApiError(404, "Savol topilmadi");
  const { correctIndex, options } = arrange(quizId, q);
  if (answer < 0 || answer >= options.length) throw new ApiError(400, "Noto‘g‘ri javob");
  return { correct: answer === correctIndex, correctIndex, explanation: q.explanation };
}
