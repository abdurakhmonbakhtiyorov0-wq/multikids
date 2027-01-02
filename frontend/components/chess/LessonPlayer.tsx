"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Lightbulb, List, Play, RotateCcw, Star, X } from "lucide-react";
import { Board, type Color } from "./Board";
import { findKing, savedTheme } from "./GameScreen";
import { Stage } from "./Stage";
import type { Mood } from "@/components/three/Mascot";
import type { RewardId } from "@/lib/data";
import type { Bi, Lesson } from "@/lib/chess/lessons";
import type { MascotId } from "@/lib/data";
import { confetti, playChess, playSound } from "@/lib/effects";
import { useBi, useI18n, useT } from "@/lib/i18n";
import { speak } from "@/lib/voice";

const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";
const load = (fen: string) => new Chess(fen, { skipValidation: true });
const PRAISE: Bi[] = [
  { uz: "Zo‘r! Xuddi shunday.", ru: "Отлично! Именно так." },
  { uz: "Barakalla! To‘g‘ri topding.", ru: "Молодец! Верно." },
  { uz: "Ajoyib! Davom etamiz.", ru: "Великолепно! Идём дальше." },
  { uz: "Qoyil! Bo‘ldi.", ru: "Супер! Получилось." },
];

export type LessonPlayerProps = {
  lesson: Lesson;
  number: number;
  mascot: MascotId;
  equipped?: RewardId[];
  sound: boolean;
  /** Natijani saqlash; qo‘shilgan ballni qaytaradi (mehmonda null). */
  onFinish: (stars: number) => Promise<number | null>;
  onNext: (() => void) | null;
  onExit: () => void;
  onPlay: () => void;
};

export function LessonPlayer({ lesson, number, mascot, equipped, sound, onFinish, onNext, onExit, onPlay }: LessonPlayerProps) {
  const t = useT();
  const bi = useBi(false);
  const { locale } = useI18n();
  const [i, setI] = useState(0);
  const step = lesson.steps[i];
  const [fen, setFen] = useState(step.fen ?? EMPTY);
  const [left, setLeft] = useState<string[]>(step.kind === "stars" ? step.stars : []);
  const [at, setAt] = useState(0); // "move" qadamida navbatdagi yurish
  const [last, setLast] = useState<{ from: string; to: string } | null>(null);
  const [status, setStatus] = useState<"wait" | "busy" | "wrong" | "right">(step.kind === "say" ? "right" : "wait");
  const [picked, setPicked] = useState<number[]>([]);
  const [tapped, setTapped] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [result, setResult] = useState<{ stars: number; points: number | null; said: string } | null>(null);
  const [cheer, setCheer] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const open = (n: number) => {
    const s = lesson.steps[n];
    setI(n);
    setFen(s.fen ?? EMPTY);
    setLeft(s.kind === "stars" ? s.stars : []);
    setAt(0);
    setLast(null);
    setStatus(s.kind === "say" ? "right" : "wait");
    setPicked([]);
    setTapped(null);
    setHint(false);
  };
  const right = () => {
    setStatus("right");
    setHint(false);
    playSound("correct", sound);
  };
  const wrong = () => {
    setMistakes((n) => n + 1);
    setStatus("wrong");
    playSound("wrong", sound);
  };
  const next = () => {
    if (i + 1 < lesson.steps.length) return open(i + 1);
    const stars = mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
    const said = speak("finishGood", locale, sound, 1);
    setResult({ stars, points: null, said });
    setCheer((n) => n + 1);
    playSound("win", sound);
    confetti(1.2);
    void onFinish(stars).then((points) => alive.current && setResult({ stars, points, said }));
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    // Tugma yoki doska fokusda bo‘lsa, Enter o‘sha yerda ishlaydi
    if (e.key !== "Enter" || result || status !== "right" || (e.target as HTMLElement | null)?.closest("button, a, [role=application]")) return;
    next();
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const chess = useMemo(() => load(fen), [fen]);
  const side: Color = (step.fen ?? EMPTY).split(" ")[1] === "b" ? "b" : "w";
  const playing = !result && (step.kind === "stars" || step.kind === "move") && (status === "wait" || status === "wrong");

  const targets = (square: string) => {
    const seen = new Set<string>();
    return chess
      .moves({ verbose: true })
      .filter((m) => m.from === square && (step.kind !== "stars" || m.piece === step.actor) && !seen.has(m.to) && seen.add(m.to))
      .map((m) => ({ to: m.to, capture: !!m.captured, promotion: !!m.promotion }));
  };
  const sfx = (c: Chess, captured: boolean) => playChess(c.inCheck() ? "check" : captured ? "capture" : "move", sound);

  const onMove = (from: string, to: string, promotion?: string) => {
    const c = load(fen);
    const m = c.move({ from, to, promotion });
    setLast({ from, to });
    sfx(c, !!m.captured);
    if (step.kind === "stars") {
      // Raqib yurmaydi: navbat yana bizda
      const f = c.fen().split(" ");
      f[1] = "w";
      f[3] = "-";
      setFen(f.join(" "));
      const rest = left.filter((s) => s !== to);
      if (rest.length < left.length && rest.length) playSound("coin", sound);
      setLeft(rest);
      if (!rest.length) right();
      return;
    }
    if (step.kind !== "move") return;
    const good = step.line[at].includes(from + to + (promotion ?? "")) || (step.mate && c.isCheckmate());
    setFen(c.fen());
    if (!good) {
      wrong();
      setHint(true);
      setStatus("busy");
      setTimeout(() => {
        if (!alive.current) return;
        setFen(fen);
        setLast(null);
        setStatus("wrong");
      }, 850);
      return;
    }
    const reply = step.line[at + 1]?.[0];
    if (!reply) return right();
    setStatus("busy");
    setTimeout(() => {
      if (!alive.current) return;
      const r = c.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      setFen(c.fen());
      setLast({ from: r.from, to: r.to });
      setAt(at + 2);
      setStatus("wait");
      setHint(false);
      sfx(c, !!r.captured);
    }, 700);
  };

  const onSquare =
    step.kind === "tap" && !result && status !== "right"
      ? (s: string) => {
          setTapped(s);
          if (step.squares.includes(s)) right();
          else wrong();
        }
      : undefined;
  const pick = (n: number) => {
    if (step.kind !== "quiz" || status === "right") return;
    setPicked([...picked, n]);
    if (n === step.right) right();
    else wrong();
  };

  const praise = bi(PRAISE[(i + number) % PRAISE.length]);
  const speech = result
    ? result.said
    : step.kind === "say"
      ? bi(step.text)
      : status === "right"
        ? bi((step.kind === "quiz" && step.why) || (step.kind === "move" && step.done) || null) || praise
        : status === "wrong" && step.kind === "tap"
          ? `${t("Bu {s} katagi.", { s: tapped ?? "" })} ${bi(step.text)}`
          : hint && step.kind === "move"
            ? bi(step.hint)
            : bi(step.text);
  const mood: Mood = result ? "celebrating" : status === "right" && step.kind !== "say" ? "happy" : status === "wrong" ? "thinking" : "idle";
  const marks = step.marks && (status !== "wrong" || step.kind === "say") ? step.marks : [];

  return (
    <Stage
      mascot={mascot}
      equipped={equipped}
      mood={mood}
      cheer={cheer}
      speech={speech}
      speechKey={`${i}${status === "busy" ? "" : status}${speech}`}
      label={bi(lesson.title)}
      board={
        <Board
          fen={fen}
          orientation={side === "b" && step.kind !== "say" && step.kind !== "quiz" ? "b" : "w"}
          theme={savedTheme()}
          movable={playing ? side : null}
          targets={targets}
          premoving={false}
          premove={null}
          onPremove={() => {}}
          onMove={onMove}
          lastMove={last}
          check={fen !== EMPTY && chess.inCheck() ? findKing(fen) : null}
          arrows={(status === "right" && step.kind !== "say" ? [] : (step.arrows ?? [])).map((a) => ({ from: a.slice(0, 2), to: a.slice(2, 4), color: "#2563eb" }))}
          marks={marks}
          stars={left}
          onSquare={onSquare}
          badge={
            tapped && step.kind === "tap"
              ? { square: tapped, node: <span className={`grid size-full place-items-center rounded-full text-white ring-2 ring-white ${status === "right" ? "bg-emerald-600" : "bg-red-600"}`}>{status === "right" ? <Check className="size-3/4" strokeWidth={4} /> : <X className="size-3/4" strokeWidth={4} />}</span> }
              : null
          }
          label={t("Shaxmat doskasi: strelkalar va Enter bilan ham yurish mumkin")}
        />
      }
    >
      <div className="flex items-center gap-2">
        <button type="button" onClick={onExit} aria-label={t("Darslar ro‘yxati")} title={t("Darslar ro‘yxati")} className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-black text-blue-950 wide:text-base">
            {number}. {bi(lesson.title)}
          </h1>
          <div className="mt-1 flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={lesson.steps.length} aria-valuenow={result ? lesson.steps.length : i} aria-label={t("Dars qadami")}>
            {lesson.steps.map((_, n) => (
              <span key={n} className={`h-2 flex-1 rounded-full transition-colors ${result || n < i || (n === i && status === "right") ? "bg-emerald-500" : n === i ? "bg-blue-400" : "bg-blue-200/70"}`} />
            ))}
          </div>
        </div>
      </div>

      {result ? (
        <div data-testid="lesson-result" className="space-y-2.5 rounded-2xl bg-white p-3 text-center ring-2 ring-amber-300">
          <div className="flex items-center justify-center gap-1.5" role="img" aria-label={t("{n} yulduz", { n: result.stars })}>
            {[1, 2, 3].map((n) => (
              <motion.span key={n} initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.15 * n, type: "spring", stiffness: 260, damping: 14 }}>
                <Star aria-hidden className={`${n === 2 ? "size-12" : "size-9"} ${n <= result.stars ? "fill-amber-400 text-amber-600" : "fill-slate-200 text-slate-300"}`} strokeWidth={1.5} />
              </motion.span>
            ))}
            {!!result.points && <span className="ml-2 rounded-full bg-amber-300 px-3 py-1 font-black text-amber-950">{t("+{n} ball", { n: result.points })}</span>}
          </div>
          <div className="flex gap-1.5">
            <button type="button" onClick={onExit} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-2 font-black text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
              <List aria-hidden className="size-5" /> {t("Darslar")}
            </button>
            <button type="button" onClick={onNext ?? onPlay} className="flex min-h-12 flex-[1.4] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 font-black text-white shadow-[0_3px_0_#065f46] hover:bg-emerald-500">
              {onNext ? t("Keyingi dars") : t("O‘ynash")} {onNext ? <ArrowRight aria-hidden className="size-5" /> : <Play aria-hidden className="size-5" />}
            </button>
          </div>
        </div>
      ) : step.kind === "quiz" && status !== "right" ? (
        <div className="flex gap-1.5 wide:flex-col short:!flex-row">
          {step.options.map((o, n) => (
            <button
              key={n}
              type="button"
              disabled={picked.includes(n)}
              onClick={() => pick(n)}
              className="min-h-12 flex-1 rounded-xl bg-white px-3 text-base font-black text-blue-950 shadow-[0_3px_0_var(--color-blue-200)] ring-2 ring-blue-200 transition hover:ring-blue-500 active:translate-y-0.5 disabled:bg-red-50 disabled:text-red-700 disabled:line-through disabled:shadow-none disabled:ring-red-200 wide:flex-none wide:py-2"
            >
              {bi(o)}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex gap-1.5">
          {step.kind === "stars" && status !== "right" && (
            <button type="button" onClick={() => open(i)} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-2 font-black text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
              <RotateCcw aria-hidden className="size-5" /> {t("Qaytadan")}
            </button>
          )}
          {step.kind === "move" && status !== "right" && (
            <button type="button" disabled={hint} onClick={() => setHint(true)} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-2 font-black text-amber-950 hover:bg-amber-300 disabled:opacity-50">
              <Lightbulb aria-hidden className="size-5" /> {t("Maslahat")}
            </button>
          )}
          {step.kind === "tap" && status !== "right" && <p className="grid min-h-12 flex-1 place-items-center rounded-xl bg-blue-100 px-3 text-center font-extrabold text-blue-900">{t("Doskadagi katakni bos")}</p>}
          {status === "right" && (
            <button type="button" onClick={next} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-lg font-black text-white shadow-[0_4px_0_#065f46] transition hover:bg-emerald-500 active:translate-y-0.5 active:shadow-none">
              {i + 1 < lesson.steps.length ? t("Davom etish") : t("Darsni tugatish")} <ArrowRight aria-hidden className="size-5" />
            </button>
          )}
        </div>
      )}
    </Stage>
  );
}
