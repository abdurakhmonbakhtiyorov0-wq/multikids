"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, RotateCcw, Star, X } from "lucide-react";
import { REWARDS, rewardLook, type RewardId } from "@/lib/data";
import { Ico } from "@/components/ui";
import { MascotView } from "@/components/MascotView";
import type { Mood, Reaction } from "@/components/three/Mascot";
import { api, type Bi, type BookAnswer, type BookGame, type BookResult, type User } from "@/lib/api";
import { useI18n, useT } from "@/lib/i18n";
import { confetti, playSound } from "@/lib/effects";
import { speak } from "@/lib/voice";
import { GameIcon, gameIcon } from "@/lib/game-icons";
import type { VoiceKind } from "@/lib/voice-lines";

/** Javob tugmalari ranglari: har biri aniq ajralib turadi (yumshoq, ixcham soyali). */
const COLORS = [
  "bg-sky-400 shadow-[0_5px_0_#0284c7] text-white",
  "bg-amber-400 shadow-[0_5px_0_#d97706] text-amber-950",
  "bg-pink-400 shadow-[0_5px_0_#db2777] text-white",
];
const YES_NO = ["bg-emerald-500 shadow-[0_5px_0_#047857] text-white", "bg-rose-500 shadow-[0_5px_0_#be123c] text-white"];

/** Mukofotlar tartibi (backend REWARD_POOL bilan bir xil). Sport mashina — qat’iy tartibda, boshqalar — tasodifiy. */
const REWARD_ORDER = Object.keys(REWARDS) as RewardId[];
const ORDERED = new Set(["sportcar", "muzmalika"]);
const hashOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export type KidQuizProps = {
  user: User;
  quizId: string;
  title: string;
  games: BookGame[];
  /** Ikki tilli matnni joriy tilga o‘giradi. */
  tx: (v: Bi | null | undefined) => string;
  busy: boolean;
  onRestart: () => void;
  onBack: () => void;
  /** Natija ekranidagi «Keyingisi»: darslikdagi keyingi darsni ochadi (bo‘lmasa tugma ko‘rinmaydi). */
  onNext?: () => void;
  /** Oxirgi javobdan keyin: serverda saqlangan natija (ball, yulduzlar). */
  onResult?: (result: BookResult) => void;
};

/**
 * 1-sinf (6–7 yosh) uchun o‘yin ekrani — uch qism:
 *   1) tepada: «Ortga» tugmasi va raund hisoblagichi;
 *   2) markazda: 3D qahramon va bitta qisqa savol (rasm bilan);
 *   3) pastda: 2–3 ta katta, rangli javob tugmasi.
 */
export function KidQuiz({ user, quizId, title, games, tx, busy, onRestart, onBack, onNext, onResult }: KidQuizProps) {
  const t = useT();
  const { locale } = useI18n();
  const sound = user.child?.soundEnabled ?? true;
  const mascot = user.profile.mascot ?? "kitobdost";
  // Har bir darslik testi qahramonning boshlang‘ich holatidan boshlanadi: to‘g‘ri javob — yangi mukofot (kuchayadi),
  // xato javob — oxirgi mukofot yechiladi (asosiy testlardagi kabi).
  const [equipped, setEquipped] = useState<RewardId[]>([]);
  const [gain, setGain] = useState<{ item: RewardId; lost: boolean; id: number } | null>(null);
  const gainTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const gainSeq = useRef(0);
  const total = games.length;
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [answer, setAnswer] = useState<BookAnswer | null>(null);
  const [score, setScore] = useState(0);
  const [result, setResult] = useState<BookResult | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mood, setMood] = useState<Mood>("thinking");
  const [reaction, setReaction] = useState<Reaction>({ kind: "none", nonce: 0 });
  const [speech, setSpeech] = useState<{ text: string; sad: boolean; id: number } | null>(null);
  const speechTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const done = index >= total;
  const g = games[index];
  const stars = score >= Math.ceil(total * 0.9) ? 3 : score >= Math.ceil(total * 0.6) ? 2 : score > 0 ? 1 : 0;

  useEffect(
    () => () => {
      clearTimeout(speechTimer.current);
      clearTimeout(gainTimer.current);
    },
    [],
  );

  function showGain(item: RewardId, lost: boolean) {
    clearTimeout(gainTimer.current);
    gainSeq.current += 1;
    setGain({ item, lost, id: gainSeq.current });
    gainTimer.current = setTimeout(() => setGain(null), 2600);
  }

  const say = useCallback(
    (kind: VoiceKind, delay = 300) => {
      clearTimeout(speechTimer.current);
      speechTimer.current = setTimeout(() => {
        setSpeech({ text: speak(kind, locale, sound), sad: kind === "wrong" || kind === "finishTry", id: Date.now() });
        speechTimer.current = setTimeout(() => setSpeech(null), 3200);
      }, delay);
    },
    [locale, sound],
  );

  async function pick(i: number) {
    if (answer || sending) return;
    setSending(true);
    setChosen(i);
    setError(null);
    try {
      const r = await api<BookAnswer>("/api/books/answer", { method: "POST", body: { quizId, questionId: g.id, answer: i } });
      setAnswer(r);
      if (r.result) {
        setResult(r.result);
        onResult?.(r.result);
      }
      if (r.correct) {
        setScore((s) => s + 1);
        playSound("correct", sound);
        setMood("happy");
        say("correct");
        const free = REWARD_ORDER.filter((x) => !equipped.includes(x));
        // Sport mashina — qat’iy tartib; boshqalar — test va savolga bog‘liq, lekin xilma-xil tanlov
        const item = ORDERED.has(mascot) ? free[0] : free[hashOf(`${quizId}:${index}`) % free.length];
        if (item) {
          setEquipped([...equipped, item]);
          setReaction((p) => ({ kind: "equip", item, nonce: p.nonce + 1 }));
          showGain(item, false);
        }
      } else {
        playSound("wrong", sound);
        setMood("sad");
        say("wrong");
        const item = equipped[equipped.length - 1];
        if (item) {
          setEquipped(equipped.slice(0, -1));
          setReaction((p) => ({ kind: "remove", item, nonce: p.nonce + 1 }));
          showGain(item, true);
        }
      }
    } catch (e) {
      setChosen(null);
      setError(e instanceof Error ? e.message : t("Javobni yuborib bo‘lmadi"));
    } finally {
      setSending(false);
    }
  }

  function next() {
    setIndex(index + 1);
    setChosen(null);
    setAnswer(null);
    if (index + 1 < total) {
      setMood("thinking");
      return;
    }
    const good = score >= Math.ceil(total * 0.6);
    setMood(good ? "celebrating" : equipped.length ? "wearing_rewards" : "idle");
    setReaction((p) => ({ kind: "celebrate", nonce: p.nonce + 1 }));
    say(good ? "finishGood" : "finishTry", 500);
    if (good) {
      playSound("win", sound);
      confetti(score === total ? 1.5 : 1);
    }
  }

  const colors = g?.kind === "yesno" ? YES_NO : COLORS;
  const pictureIcon = gameIcon(g?.picture);
  const longText = g?.options.some((o) => !gameIcon(o.emoji) && tx(o).length > 14);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-4 py-3">
      {/* 1) Tepa: Ortga + raund hisoblagichi */}
      <header className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-4 text-base font-black text-blue-800 shadow-[0_4px_0_var(--color-blue-100)] ring-2 ring-blue-100 active:translate-y-1 active:shadow-none"
        >
          <ArrowLeft aria-hidden className="size-5" strokeWidth={3} /> {t("Ortga")}
        </button>
        <div className="flex flex-col items-end gap-1.5" aria-label={t("{i}-raund, jami {n}", { i: Math.min(index + 1, total), n: total })}>
          <span className="rounded-full bg-blue-600 px-3.5 py-1 text-base font-black text-white">
            {t("Raund")} {Math.min(index + 1, total)}/{total}
          </span>
          <span className="flex gap-1.5" aria-hidden>
            {games.map((x, i) => (
              <span key={x.id} className={`size-2.5 rounded-full ${i < index ? "bg-emerald-500" : i === index && !done ? "bg-blue-600 ring-4 ring-blue-200" : "bg-blue-100"}`} />
            ))}
          </span>
        </div>
      </header>

      {/* 2) Markaz: 3D qahramon + bitta savol + ovoz tugmasi */}
      <section className="flex flex-1 flex-col items-center gap-2.5">
        <div className="relative w-full max-w-xl">
          <MascotView id={mascot} mood={mood} equipped={equipped} reaction={reaction} className="h-72 sm:h-[26rem]" />
          {/* Qahramon kuchaydi / mukofot yechildi */}
          <AnimatePresence>
            {gain && (
              <motion.div
                key={gain.id}
                role="status"
                initial={{ opacity: 0, y: 12, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ type: "spring", stiffness: 420, damping: 22 }}
                className={`pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-black shadow-md ring-1 ${gain.lost ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-emerald-500 text-white ring-emerald-600"}`}
              >
                {gain.lost ? "−" : "+"} <Ico icon={rewardLook(mascot, gain.item).icon} /> {t(rewardLook(mascot, gain.item).title)}
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {speech && (
              <motion.div
                key={speech.id}
                role="status"
                aria-live="polite"
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.95 }}
                className={`pointer-events-none absolute left-1/2 top-0 z-10 w-[min(92%,18rem)] -translate-x-1/2 rounded-2xl px-3.5 py-1.5 text-center text-sm font-extrabold shadow-md ring-1 ${speech.sad ? "bg-amber-50 text-amber-900 ring-amber-200" : "bg-emerald-50 text-emerald-900 ring-emerald-200"}`}
              >
                {speech.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {done ? (
          <div className="w-full rounded-3xl bg-white p-5 text-center shadow-[0_4px_0_var(--color-blue-100)] ring-1 ring-blue-100">
            <div className="flex justify-center gap-2" aria-label={`${stars}/3`}>
              {[0, 1, 2].map((i) => (
                <Star key={i} aria-hidden className={`size-11 ${i < stars ? "fill-amber-400 text-amber-500" : "text-slate-200"}`} />
              ))}
            </div>
            <p className="mt-2 text-3xl font-black text-blue-950">
              {score} / {total}
            </p>
            {result && (result.points > 0 || score > 0) && (
              <p className={`mx-auto mt-2 w-fit rounded-full px-4 py-1.5 text-base font-black ${result.points > 0 ? "bg-amber-100 text-amber-900" : "bg-blue-50 text-blue-800"}`}>
                {result.points > 0 ? t("+{n} ball", { n: result.points }) : t("Bu savollar uchun ballni oldin olgansan")}
              </p>
            )}
            {result?.newAchievements.map((a) => (
              <p key={a.id} className="mt-2 text-base font-black text-emerald-800">
                {t("Yangi yutuq:")} {t(a.title)}
              </p>
            ))}
            <p className="mt-1 text-base font-bold text-slate-600">{stars === 3 ? t("Ajoyib! Sen bu mavzuni yaxshi bilasan!") : stars >= 2 ? t("Yaxshi natija! Yana bir bor urinib ko‘r.") : t("Darslikni qayta o‘qib, yana urinib ko‘r!")}</p>
          </div>
        ) : (
          <motion.div
            key={g.id}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="w-full rounded-3xl bg-white px-4 py-4 text-center shadow-[0_4px_0_var(--color-blue-100)] ring-1 ring-blue-100"
          >
            <p className="text-xs font-black uppercase tracking-wide text-blue-400">{title}</p>
            {g.counts && g.counts.length > 0 && <CountGroups counts={g.counts} op={g.op ?? null} />}
            {(pictureIcon || g.display) && (
              <div className="mt-2 flex items-center justify-center gap-4">
                {pictureIcon && (
                  <span aria-hidden className="grid size-20 place-items-center rounded-full sm:size-24" style={{ background: `${pictureIcon[1]}1f` }}>
                    <GameIcon emoji={g.picture} className="size-12 sm:size-14" />
                  </span>
                )}
                {g.display && <span className="rounded-2xl bg-blue-50 px-4 py-1.5 font-mono text-3xl font-black tracking-[0.2em] text-blue-900 sm:text-4xl">{g.display}</span>}
              </div>
            )}
            <h1 className="mt-2 text-xl font-black leading-snug text-slate-800 sm:text-2xl">{tx(g.prompt)}</h1>
          </motion.div>
        )}
        {error && (
          <p role="alert" className="font-bold text-red-700">
            {error}
          </p>
        )}
      </section>

      {/* 3) Past: 2–3 ta katta, rangli javob tugmasi (yoki keyingi qadam) */}
      <section className="pb-2">
        {done ? (
          <div className={`grid gap-3 ${onNext ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <BigButton className="bg-emerald-500 text-white shadow-[0_5px_0_#047857]" onClick={onRestart} disabled={busy}>
              <RotateCcw aria-hidden className="size-5" strokeWidth={3} /> {t("Yana o‘ynash")}
            </BigButton>
            <BigButton className="bg-white text-blue-800 shadow-[0_5px_0_var(--color-blue-100)] ring-2 ring-blue-100" onClick={onBack}>
              {t("Boshqa mavzu")}
            </BigButton>
            {onNext && (
              <BigButton className="bg-sky-500 text-white shadow-[0_5px_0_#0369a1]" onClick={onNext} disabled={busy}>
                {t("Keyingisi")} <ArrowRight aria-hidden className="size-5" strokeWidth={3} />
              </BigButton>
            )}
          </div>
        ) : (
          <>
            <div className={`grid gap-3 ${longText ? "grid-cols-1 sm:grid-cols-3" : g.options.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
              {g.options.map((o, i) => {
                const isRight = answer && i === answer.correctIndex;
                const isWrong = answer && i === chosen && !answer.correct;
                const faded = answer && !isRight && !isWrong;
                return (
                  <motion.button
                    key={`${g.id}-${i}`}
                    type="button"
                    disabled={!!answer || sending}
                    onClick={() => pick(i)}
                    whileTap={{ scale: 0.95 }}
                    animate={isWrong ? { x: [0, -10, 10, -6, 6, 0] } : isRight ? { scale: [1, 1.06, 1] } : {}}
                    className={`relative flex min-h-[6.5rem] flex-col items-center justify-center gap-1 rounded-2xl px-3 py-2.5 text-center font-black transition ${colors[i % colors.length]} ${
                      isRight ? "ring-4 ring-emerald-300" : ""
                    } ${isWrong ? "ring-4 ring-red-300" : ""} ${faded ? "opacity-40" : ""}`}
                  >
                    {gameIcon(o.emoji) && (
                      <span aria-hidden className="grid size-14 place-items-center rounded-full bg-white sm:size-16">
                        <GameIcon emoji={o.emoji} className="size-9 sm:size-10" />
                      </span>
                    )}
                    <span className={gameIcon(o.emoji) ? "text-base sm:text-lg" : "text-lg sm:text-xl"}>{tx(o)}</span>
                    {isRight && <Check aria-hidden className="absolute right-2 top-2 size-6 rounded-full bg-white p-1 text-emerald-600" strokeWidth={4} />}
                    {isWrong && <X aria-hidden className="absolute right-2 top-2 size-6 rounded-full bg-white p-1 text-red-600" strokeWidth={4} />}
                  </motion.button>
                );
              })}
            </div>
            {answer && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-4 space-y-3">
                {tx(answer.explanation) && <p className={`rounded-2xl px-4 py-2.5 text-center text-base font-bold ${answer.correct ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>{tx(answer.explanation)}</p>}
                <BigButton className="w-full bg-blue-600 text-white shadow-[0_5px_0_#1e40af]" onClick={next}>
                  {index + 1 >= total ? t("Natijani ko‘rish") : t("Keyingisi")} →
                </BigButton>
              </motion.div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function BigButton({ className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-5 text-lg font-black active:translate-y-1 active:shadow-none disabled:opacity-60 ${className ?? ""}`}>
      {children}
    </button>
  );
}

/** Sanash uchun rasmlar: har guruh alohida quti ichida, orasida amal belgisi yoki ajratgich. */
function CountGroups({ counts, op }: { counts: { emoji: string; n: number }[]; op: string | null }) {
  return (
    <div aria-hidden className="mt-3 flex flex-wrap items-center justify-center gap-3">
      {counts.map((c, i) => (
        <div key={i} className="contents">
          {i > 0 && (op ? <span className="text-3xl font-black text-blue-800">{op}</span> : <span className="h-16 w-px bg-blue-100" />)}
          <div className={`grid gap-1.5 rounded-2xl bg-blue-50/70 p-2.5 ${c.n > 6 ? "grid-cols-5" : c.n === 4 ? "grid-cols-2" : c.n > 3 ? "grid-cols-3" : "grid-flow-col"}`}>
            {Array.from({ length: c.n }, (_, k) => (
              <GameIcon key={k} emoji={c.emoji} className={c.n > 6 ? "size-7 sm:size-8" : "size-9 sm:size-10"} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
