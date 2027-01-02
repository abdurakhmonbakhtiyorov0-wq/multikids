"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, Bot, BookOpen, Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Flag, FlipVertical2, Handshake, Lightbulb, Palette, Plus, RotateCcw, ScanSearch, Star, ThumbsUp, Undo2, Volume2, VolumeX, type LucideIcon,
} from "lucide-react";
import { MascotAvatar } from "@/components/MascotAvatar";
import { MascotView } from "@/components/MascotView";
import type { Mood } from "@/components/three/Mascot";
import type { User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CHARACTER_BY_ID, type MascotId } from "@/lib/data";
import { confetti, playChess, playSound } from "@/lib/effects";
import { useBi, useI18n, useT } from "@/lib/i18n";
import { speak } from "@/lib/voice";
import { evaluate } from "@/lib/chess/engine";
import { chessLine } from "@/lib/chess/lines";
import { average, findOpening, reviewMove, winChance, type Eval, type MoveClass, type ReviewedMove } from "@/lib/chess/review";
import { Board, BOARD_THEMES, type Arrow, type BoardTheme, type Color } from "./Board";
import { Piece, type PieceCode } from "./Pieces";
import { leftOf, START_FEN, useChessGame, type Clock, type Game, type Ply, type Seat } from "./useChessGame";

const THEME_KEY = "multikids-chess-board";
export function savedTheme(): BoardTheme {
  const v = typeof window === "undefined" ? null : localStorage.getItem(THEME_KEY);
  return v && v in BOARD_THEMES ? (v as BoardTheme) : "green";
}
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export const REASON: Record<string, string> = {
  checkmate: "Mot", resign: "Taslim bo‘lish", timeout: "Vaqt tugadi", "timeout-material": "Vaqt tugadi, mot uchun dona yetmaydi", abandoned: "Raqib o‘yinni tark etdi",
  stalemate: "Pat", material: "Mot uchun dona yetmaydi", repetition: "Holat uch marta takrorlandi", fifty: "50 yurish qoidasi", agreed: "Kelishuv bo‘yicha",
};
const CLASS: Record<MoveClass, { icon: LucideIcon | string; bg: string; label: string; hex: string }> = {
  book: { icon: BookOpen, bg: "bg-amber-700", label: "Debyut", hex: "#b45309" },
  best: { icon: Star, bg: "bg-emerald-600", label: "Eng yaxshi", hex: "#059669" },
  excellent: { icon: ThumbsUp, bg: "bg-emerald-500", label: "A’lo", hex: "#10b981" },
  good: { icon: Check, bg: "bg-lime-600", label: "Yaxshi", hex: "#65a30d" },
  inaccuracy: { icon: "?!", bg: "bg-amber-500", label: "Noaniqlik", hex: "#f59e0b" },
  mistake: { icon: "?", bg: "bg-orange-500", label: "Xato", hex: "#f97316" },
  blunder: { icon: "??", bg: "bg-red-600", label: "Qo‘pol xato", hex: "#dc2626" },
};
const CLASSES = Object.keys(CLASS) as MoveClass[];
type Review = { status: "running" | "done"; progress: number; evals: Eval[]; moves: ReviewedMove[] };

function ClassIcon({ cls, className = "size-4" }: { cls: MoveClass; className?: string }) {
  const c = CLASS[cls];
  return (
    <span className={`grid shrink-0 place-items-center rounded-full font-black leading-none text-white ${c.bg} ${className}`} style={{ containerType: "size" }}>
      {typeof c.icon === "string" ? <span style={{ fontSize: "60cqh" }}>{c.icon}</span> : <c.icon aria-hidden className="size-[62%]" strokeWidth={3} />}
    </span>
  );
}

/** Yurish yozuvi: harf o‘rniga dona rasmi (♞f3) — har tilda tushunarli. */
function San({ ply }: { ply: Ply }) {
  const m = /^[NBRQK]/.exec(ply.san);
  return (
    <span className="inline-flex items-center">
      {m && <Piece small code={`w${m[0].toLowerCase()}` as PieceCode} className="-ml-0.5 size-[1.35em] shrink-0" />}
      <span className={m ? "sr-only" : "hidden"}>{m?.[0]}</span>
      {m ? ply.san.slice(1) : ply.san}
    </span>
  );
}

export function ChessAvatar({ mascot, bot, size }: { mascot: string | null; bot?: boolean; size: number }) {
  const c = mascot ? CHARACTER_BY_ID[mascot as MascotId] : null;
  if (bot || !c)
    return (
      <span style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-xl bg-slate-700 text-cyan-300">
        <Bot aria-hidden className="size-3/5" />
      </span>
    );
  return <MascotAvatar character={c} size={size} />;
}

function ClockFace({ clock, side, active, sound }: { clock: Clock; side: Color; active: boolean; sound: boolean }) {
  const t = useT();
  const running = active && clock.running === side;
  const [now, setNow] = useState(clock.at);
  const warned = useRef(false);
  const low = useEffectEvent((ms: number) => {
    if (ms > 11_000) warned.current = false;
    else if (ms < 10_000 && !warned.current) {
      warned.current = true;
      playChess("low", sound);
    }
  });
  useEffect(() => {
    if (!running) return;
    let last = -1;
    const id = setInterval(() => {
      const n = performance.now();
      const ms = leftOf(clock, side, n);
      low(ms);
      // Faqat ko‘rinadigan raqam o‘zgarsa chizamiz (oxirgi 20 soniyada — o‘ndan birlari ham)
      const key = ms < 20_000 ? Math.floor(ms / 100) : Math.floor(ms / 1000) * 10;
      if (key === last) return;
      last = key;
      setNow(n);
    }, 100);
    return () => clearInterval(id);
  }, [running, clock, side]);
  const ms = running ? leftOf(clock, side, Math.max(now, clock.at)) : clock[side];
  const s = ms / 1000;
  const text = s < 20 && active ? `0:${(Math.floor(s * 10) / 10).toFixed(1).padStart(4, "0")}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return (
    <span
      role="timer"
      aria-label={t("Qolgan vaqt")}
      className={`min-w-[4.6rem] shrink-0 rounded-lg px-2.5 py-1 text-right text-xl short:py-0.5 short:text-base font-black tabular-nums transition-colors ${
        running ? (s < 10 ? "animate-pulse bg-red-600 text-white" : "bg-[#fff] text-[#0f172a] ring-2 ring-blue-500") : "bg-slate-500/20 text-slate-600"
      }`}
    >
      {text}
    </span>
  );
}

export function PlayerBar({ seat, captured, lead, clock, active, me, sound }: { seat: Seat; captured: PieceCode[]; lead: number; clock: Clock; active: boolean; me?: boolean; sound: boolean }) {
  const t = useT();
  return (
    <div className="flex h-11 items-center gap-2.5 short:h-8" data-testid={me ? "chess-me" : "chess-opponent"}>
      <span className="shrink-0 origin-left short:-mr-2 short:scale-[0.8]">
        <ChessAvatar mascot={seat.mascot} bot={seat.bot} size={38} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-1.5 truncate leading-tight">
          <span className="truncate font-extrabold text-blue-950">{seat.bot ? t("Robot") : seat.name}</span>
          <span className="text-sm font-bold text-slate-500">({seat.rating})</span>
        </p>
        {(captured.length > 0 || lead > 0) && (
          <p className="flex h-5 items-center short:h-4" aria-label={t("Olingan donalar")}>
            {captured.map((p, i) => (
              <Piece small key={i} code={p} className={`size-[1.1rem] [filter:drop-shadow(0_0_1px_rgb(255_255_255/0.9))] ${i && captured[i - 1] === p ? "-ml-2.5" : ""}`} />
            ))}
            {lead > 0 && <span className="ml-1 text-xs font-extrabold text-slate-500">+{lead}</span>}
          </p>
        )}
      </div>
      {seat.color && <ClockFace clock={clock} side={seat.color} active={active} sound={sound} />}
    </div>
  );
}

function ToolButton({ icon: Icon, label, onClick, disabled, pressed }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      title={label}
      className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1.5 text-slate-600 transition hover:bg-blue-100 hover:text-blue-900 active:scale-95 disabled:pointer-events-none disabled:opacity-35"
    >
      <Icon aria-hidden className="size-5 shrink-0" strokeWidth={2.25} />
      <span className="whitespace-nowrap text-[9px] font-extrabold leading-none tracking-tight sm:text-xs sm:tracking-normal wide:text-[11px] short:sr-only">{label}</span>
    </button>
  );
}

export type GameScreenProps = { user: User; initial: Game; onExit: () => void; onNew: () => void; onRematch: (g: Game) => void };

export function GameScreen({ user, initial, onExit, onNew, onRematch }: GameScreenProps) {
  const t = useT();
  const bi = useBi(false);
  const { locale } = useI18n();
  const { refresh, updateProfile } = useAuth();
  const [sound, setSound] = useState(user.child?.soundEnabled ?? true);
  const [error, setError] = useState("");
  const fail = useCallback((e: unknown) => setError(e instanceof Error ? e.message : String(e)), []);
  const g = useChessGame(initial, fail);
  const { game, plies, chess, turn, myColor, active, clock, over } = g;
  const ended = game.status === "finished";
  const [theme, setTheme] = useState<BoardTheme>(savedTheme);
  const [flipped, setFlipped] = useState(false);
  const [view, setView] = useState<number | null>(null); // null — oxirgi holat
  const [premove, setPremove] = useState<{ from: string; to: string } | null>(null);
  const [hint, setHint] = useState<Arrow | null>(null);
  const [busy, setBusy] = useState<"hint" | "draw" | "undo" | null>(null);
  const [ask, setAsk] = useState<"resign" | "exit" | null>(null);
  const [bubble, setBubble] = useState<string>(() => (initial.status === "active" ? chessLine("start", locale) : ""));
  const [mood, setMood] = useState<Mood>("idle");
  const [cheer, setCheer] = useState(0);
  const [review, setReview] = useState<Review | null>(null);
  const mascot = user.profile.mascot ?? "kitobdost";

  const at = view ?? plies.length; // nechta yurishdan keyingi holat ko‘rsatilyapti
  const live = at === plies.length;
  const shown = at ? plies[at - 1] : null;
  const fen = shown?.fen ?? START_FEN;
  const orientation: Color = flipped ? (myColor === "w" ? "b" : "w") : myColor;
  const opening = useMemo(() => findOpening(plies.slice(0, at).map((p) => p.san)), [plies, at]);

  const go = useCallback((n: number) => setView(n >= plies.length ? null : Math.max(0, n)), [plies.length]);

  // ---- Yurishga munosabat: ovoz va qahramon gapi ----
  const react = useEffectEvent((p: Ply, count: number) => {
    playChess(p.check ? "check" : p.castle ? "castle" : p.captured ? "capture" : "move", sound);
    setHint(null);
    setError("");
    setView(null);
    const mine = p.color === myColor;
    if (!active || chess.isGameOver()) return;
    const say = (k: Parameters<typeof chessLine>[0]) => setBubble(chessLine(k, locale));
    setMood(mine ? "idle" : "thinking");
    if (p.promotion && mine) say("promote");
    else if (p.captured === "q") say(mine ? "queen" : "lostQueen");
    else if (p.check) say(mine ? "check" : "checked");
    else if (p.castle && mine) say("castle");
    else if (p.captured && mine && p.captured !== "p") say("capture");
    else if (count <= 12 && opening && opening.plies === count) setBubble(`${t("Debyut")}: ${bi(opening)}`);
  });
  const seen = useRef(initial.moves.length);
  useEffect(() => {
    const count = plies.length;
    if (count > seen.current) {
      const p = plies[count - 1];
      queueMicrotask(() => react(p, count));
    }
    seen.current = count;
  }, [plies]);

  // Oldindan belgilangan yurish: navbat kelishi bilan bajariladi
  const firePremove = useEffectEvent(() => {
    if (!premove) return;
    setPremove(null);
    const hit = g.targets(premove.from).find((x) => x.to === premove.to);
    if (hit) g.play(premove.from, premove.to, hit.promotion ? "q" : undefined);
  });
  useEffect(() => {
    if (active && turn === myColor) queueMicrotask(firePremove);
  }, [active, turn, myColor]);

  // ---- O‘yin boshi va oxiri ----
  const begin = useEffectEvent(() => initial.status === "active" && !initial.moves.length && playChess("start", sound));
  useEffect(() => void begin(), []);
  const finish = useEffectEvent(() => {
    setPremove(null);
    setAsk(null);
    void refresh(); // ball va daraja
    if (game.status === "cancelled") return setBubble(chessLine("aborted", locale));
    if (game.result === "win") {
      setMood("celebrating");
      setCheer((n) => n + 1);
      playSound("win", sound);
      confetti(1.5);
      // Tayyor ovozli ibora ("Ajoyib natija! Sen haqiqiy qahramonsan!"), keyin o‘yinga mos gap
      const said = speak("finishGood", locale, sound, 1);
      setBubble(game.reason === "checkmate" ? `${chessLine("winMate", locale)} ${said}` : said);
    } else if (game.result === "loss") {
      setMood("sad");
      const said = speak("finishTry", locale, sound);
      setBubble(game.reason === "checkmate" ? `${said} ${chessLine("lossMate", locale)}` : said);
    } else {
      setMood("happy");
      setBubble(chessLine("draw", locale));
    }
  });
  const wasActive = useRef(initial.status === "active");
  useEffect(() => {
    if (active || !wasActive.current) return;
    wasActive.current = false;
    queueMicrotask(finish);
  }, [active]);

  // ---- Amallar ----
  const guard = async (kind: "hint" | "draw" | "undo" | null, fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError("");
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const askHint = () =>
    guard("hint", async () => {
      const best = await evaluate(chess.fen(), 500);
      if (!game.assisted) await g.act("assist", { action: "hint" });
      if (best) {
        setHint({ from: best.move.slice(0, 2), to: best.move.slice(2, 4), color: "#2563eb" });
        setBubble(chessLine("hint", locale));
      }
    });
  const undo = () =>
    guard("undo", async () => {
      await g.act("assist", { action: "undo" });
      setBubble(chessLine("undo", locale));
    });
  const offerDraw = () =>
    guard("draw", async () => {
      if (game.kind !== "bot") {
        await g.act("draw", { action: "offer" });
        setBubble(chessLine("drawSent", locale));
        return;
      }
      // Robot teng holatda yoki yomonroq turganda rozi bo‘ladi
      const e = await evaluate(chess.fen(), 400);
      const forBot = (e?.score ?? 0) * (turn === myColor ? -1 : 1);
      const ok = forBot <= 30;
      await g.act("draw", { action: "offer", botAccepts: ok });
      if (!ok) setBubble(chessLine("botNoDraw", locale));
    });

  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  async function analyse() {
    if (review?.status === "running") return;
    setBubble(chessLine("reviewing", locale));
    setMood("thinking");
    setView(0);
    const fens = [START_FEN, ...plies.map((p) => p.fen)];
    const budget = Math.max(70, Math.min(220, Math.round(14_000 / fens.length)));
    const evals: Eval[] = [];
    setReview({ status: "running", progress: 0, evals, moves: [] });
    stop.current = false;
    try {
      for (const [i, f] of fens.entries()) {
        if (i === plies.length && chess.isGameOver()) {
          const mated = chess.isCheckmate();
          evals.push({ score: mated ? (chess.turn() === "w" ? -10_000 : 10_000) : 0, mate: mated ? 0 : null, best: null });
        } else {
          const e = await evaluate(f, budget);
          const s = f.split(" ")[1] === "w" ? 1 : -1;
          evals.push({ score: (e?.score ?? 0) * s, mate: e?.mate == null ? null : e.mate * s, best: e?.move ?? null });
        }
        if (stop.current) return;
        setReview({ status: "running", progress: (i + 1) / fens.length, evals: [...evals], moves: [] });
      }
    } catch {
      setReview(null);
      setView(null);
      setMood("idle");
      setBubble(chessLine("reviewFail", locale));
      return;
    }
    const sans = plies.map((p) => p.san);
    const moves = plies.map((p, i) => reviewMove(evals[i], evals[i + 1], p.color, p.uci, findOpening(sans.slice(0, i + 1))?.plies === i + 1));
    setReview({ status: "done", progress: 1, evals, moves });
    const mine = average(moves.filter((_, i) => plies[i].color === myColor).map((m) => m.accuracy)) ?? 0;
    setMood(mine >= 80 ? "happy" : "idle");
    setBubble(chessLine(mine >= 80 ? "reviewGood" : "reviewOk", locale));
  }

  // Klaviatura: ← → yurishlar bo‘ylab
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if ((e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
    if (e.key === "ArrowLeft") go(at - 1);
    else if (e.key === "ArrowRight") go(at + 1);
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ---- Olingan donalar ----
  const taken = useMemo(() => countTaken(plies.slice(0, at)), [plies, at]);

  const reviewed = review?.status === "done" && at > 0 ? review.moves[at - 1] : null;
  const evalNow = review?.evals[at] ?? null;
  const better: Arrow[] = reviewed?.best && shown && !["best", "book"].includes(reviewed.cls) ? [{ from: reviewed.best.slice(0, 2), to: reviewed.best.slice(2, 4), color: "#16a34a" }] : [];
  const kingInCheck = shown?.check ? findKing(fen) : null;
  const bar = (color: Color) => {
    const seat = game.me.color === color ? game.me : game.opponent;
    if (!seat) return <div className="h-11 short:h-8" />;
    return <PlayerBar seat={seat} me={seat === game.me} captured={taken[color]} lead={color === "w" ? taken.score : -taken.score} clock={clock} active={active} sound={sound} />;
  };
  const top: Color = orientation === "w" ? "b" : "w";
  const bot = game.kind === "bot";
  const speech = reviewed && shown ? null : bubble;

  // ---- Panel bo‘laklari ----
  const question = ask ? (
    <Prompt
      text={ask === "resign" ? (plies.length < 2 ? t("O‘yinni bekor qilamizmi?") : t("Rostdan ham taslim bo‘lasanmi?")) : t("O‘yindan chiqasanmi? Soat yurib turadi, keyin davom ettirish mumkin.")}
      yes={ask === "resign" ? (plies.length < 2 ? t("Ha, bekor") : t("Ha, taslim")) : t("Chiqish")}
      no={t("Yo‘q, o‘ynayman")}
      onYes={() => {
        setAsk(null);
        if (ask === "exit") onExit();
        else void guard(null, () => g.act("resign"));
      }}
      onNo={() => setAsk(null)}
    />
  ) : active && game.drawOffer === "opponent" ? (
    <Prompt text={t("Raqib durang taklif qilyapti")} yes={t("Roziman")} no={t("Davom etamiz")} onYes={() => guard("draw", () => g.act("draw", { action: "accept" }))} onNo={() => guard("draw", () => g.act("draw", { action: "decline" }))} />
  ) : null;

  const resultCard = (ended || game.status === "cancelled") && (
    <div
      data-testid="chess-result"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-3.5 py-2 ${game.result === "win" ? "bg-emerald-600 text-white" : game.result === "loss" ? "bg-slate-700 text-white" : "bg-amber-100 text-amber-950"}`}
    >
      <p className="text-lg font-black leading-tight wide:text-xl">{game.status === "cancelled" ? t("O‘yin bekor qilindi") : game.result === "win" ? t("G‘alaba!") : game.result === "loss" ? t("Mag‘lubiyat") : t("Durang")}</p>
      {game.reason && <p className="text-sm font-bold opacity-85">{t(game.reason === "abandoned" && game.result === "loss" ? "O‘yin tark etildi" : (REASON[game.reason] ?? game.reason))}</p>}
      {ended && (
        <p className="ml-auto flex gap-1.5 text-sm font-black">
          {game.assisted ? (
            <span className="rounded-full bg-black/15 px-2.5 py-0.5">{t("Mashq o‘yini")}</span>
          ) : (
            <>
              <span className="rounded-full bg-black/15 px-2.5 py-0.5">
                {t("Reyting")} {(game.me.ratingDelta ?? 0) >= 0 ? "+" : ""}
                {game.me.ratingDelta ?? 0}
              </span>
              {!!game.me.points && <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-amber-950">{t("+{n} ball", { n: game.me.points })}</span>}
            </>
          )}
        </p>
      )}
    </div>
  );

  const tools = active ? (
    <div className={`flex items-stretch gap-0.5 rounded-2xl bg-white p-1 ring-1 ring-blue-100 wide:grid wide:gap-1 short:!flex ${bot ? "wide:grid-cols-4" : "wide:grid-cols-3"}`} role="toolbar" aria-label={t("O‘yin funksiyalari")}>
      {bot && <ToolButton icon={Undo2} label={t("Qaytarish")} onClick={undo} disabled={plies.length < (turn === myColor ? 2 : 1) || busy !== null} />}
      {bot && <ToolButton icon={Lightbulb} label={t("Maslahat")} onClick={askHint} disabled={turn !== myColor || busy !== null} />}
      <ToolButton icon={FlipVertical2} label={t("Burish")} onClick={() => setFlipped(!flipped)} />
      <ToolButton icon={Handshake} label={t("Durang")} onClick={offerDraw} disabled={plies.length < 20 || busy !== null || game.drawOffer === "me"} />
      <ToolButton icon={Flag} label={plies.length < 2 ? t("Bekor qilish") : t("Taslim")} onClick={() => setAsk("resign")} />
      <ThemeButton theme={theme} setTheme={setTheme} />
      <SoundButton sound={sound} setSound={setSound} save={(v) => void updateProfile({ soundEnabled: v }).catch(() => {})} />
      <ToolButton icon={ArrowLeft} label={t("Chiqish")} onClick={() => setAsk("exit")} />
    </div>
  ) : (
    <div className="flex gap-1.5 wide:flex-col wide:gap-2.5 short:!flex-row short:!gap-1.5">
      {ended && !review && plies.length > 1 && (
        <button type="button" onClick={analyse} className="flex min-h-11 flex-[1.35] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 text-sm font-black leading-tight text-white shadow-[0_3px_0_#065f46] sm:text-lg wide:min-h-12 wide:flex-none wide:gap-2 wide:rounded-2xl wide:text-lg short:!min-h-10 short:!flex-[1.35] short:!text-sm transition hover:bg-emerald-500 active:translate-y-0.5 active:shadow-none">
          <ScanSearch aria-hidden className="size-5 shrink-0 wide:size-6 short:!hidden" /> {t("O‘yinni tahlil qilish")}
        </button>
      )}
      {review?.status === "running" && (
        <div role="progressbar" aria-valuenow={Math.round(review.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t("Tahlil qilinmoqda…")} className="relative grid min-h-11 flex-[1.35] place-items-center overflow-hidden rounded-xl bg-blue-100 text-center text-sm font-black leading-tight text-blue-950 wide:min-h-12 wide:flex-none wide:rounded-2xl wide:text-base short:!flex-[1.35]">
          <span className="absolute inset-y-0 left-0 bg-emerald-400/60 transition-[width]" style={{ width: `${review.progress * 100}%` }} />
          <span className="relative">
            {t("Tahlil qilinmoqda…")} {Math.round(review.progress * 100)}%
          </span>
        </div>
      )}
      <div className="contents wide:flex wide:gap-1.5 short:!contents">
        <button type="button" onClick={onNew} className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-blue-600 px-2 text-sm font-black leading-tight text-white wide:text-base hover:bg-blue-500">
          <Plus aria-hidden className="size-5 shrink-0" /> {t("Yangi o‘yin")}
        </button>
        {bot && (
          <button type="button" onClick={() => onRematch(game)} title={t("Revansh")} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-white px-3 wide:flex-1 font-black text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
            <RotateCcw aria-hidden className="size-4" /> <span className="sr-only wide:not-sr-only short:!sr-only">{t("Revansh")}</span>
          </button>
        )}
        <button type="button" onClick={() => setFlipped(!flipped)} aria-label={t("Doskani aylantirish")} title={t("Doskani aylantirish")} className="hidden size-11 shrink-0 place-items-center sm:grid short:!hidden rounded-xl bg-white text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
          <FlipVertical2 aria-hidden className="size-5" />
        </button>
        <button type="button" onClick={onExit} aria-label={t("Chiqish")} title={t("Chiqish")} className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  );

  return (
    <main className={`grid min-h-0 flex-1 ${active ? "grid-rows-[minmax(0,min(100vw+5.5rem,74dvh))_minmax(9.75rem,1fr)]" : "grid-rows-[minmax(0,min(100vw+5.5rem,74dvh))_minmax(12.75rem,1fr)]"} gap-2 overflow-hidden p-2 wide:grid-cols-[minmax(0,1fr)_clamp(17.5rem,32%,26rem)] wide:grid-rows-1 wide:gap-4 wide:p-4 short:!gap-2 short:!p-2`}>
      {/* Doska: bo‘sh joyga sig‘adigan eng katta kvadrat */}
      <section className="grid min-h-0 min-w-0 place-items-center [--bars:6rem] short:[--bars:4.5rem]" style={{ containerType: "size" }} aria-label={t("Shaxmat doskasi")}>
        <div className="flex flex-col gap-1" style={{ width: `min(100cqw, 100cqh - var(--bars)${review ? " + 1.25rem" : ""})` }}>
          {bar(top)}
          <div className="flex gap-1.5">
            {review && <EvalBar e={evalNow} orientation={orientation} />}
            <div className="min-w-0 flex-1" style={{ containerType: "inline-size" }}>
              <Board
                fen={fen}
                orientation={orientation}
                theme={theme}
                movable={active && live && !over ? myColor : null}
                premoving={turn !== myColor}
                targets={g.targets}
                premove={premove}
                onPremove={setPremove}
                onMove={g.play}
                lastMove={shown}
                check={kingInCheck}
                arrows={hint && live ? [hint] : better}
                badge={reviewed && shown ? { square: shown.to, node: <ClassIcon cls={reviewed.cls} className="size-full ring-2 ring-white" /> } : null}
                label={t("Shaxmat doskasi: strelkalar va Enter bilan ham yurish mumkin")}
              />
            </div>
          </div>
          {bar(orientation)}
        </div>
      </section>

      {/* Panel: qahramon, funksiyalar, yurishlar */}
      <aside className="flex min-h-0 min-w-0 flex-col gap-1.5 wide:gap-2.5 wide:rounded-3xl wide:bg-blue-50/80 wide:p-3 wide:ring-1 wide:ring-blue-100 short:!gap-1.5 short:!p-1.5">
        <div className={`flex min-h-12 flex-1 items-center gap-2 wide:flex-[1.15] wide:flex-col wide:items-stretch wide:gap-0 short:!flex-row short:!items-center ${review?.status === "done" ? "wide:max-h-52 wide:!flex-row wide:!items-center" : ""}`}>
          <div className={`relative h-full w-20 shrink-0 sm:w-32 wide:min-h-0 wide:shrink short:!w-20 short:!flex-none ${review?.status === "done" ? "wide:w-28" : "wide:w-full wide:flex-1"}`}>
            <MascotView id={mascot} mood={mood} equipped={user.child?.equipped ?? []} reaction={cheer ? { kind: "celebrate", nonce: cheer } : { kind: "none", nonce: 0 }} compact hideLabel fps={24} className="absolute inset-0 h-full" />
          </div>
          <div className={`min-w-0 flex-1 short:!flex-1 ${review?.status === "done" ? "" : "wide:flex-none"}`} aria-live="polite">
            {question ?? (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={reviewed ? `r${at}` : bubble}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  data-testid="chess-speech"
                  className="line-clamp-4 rounded-2xl bg-white px-3.5 py-2 text-sm font-bold leading-snug text-slate-800 shadow-sm ring-1 ring-blue-100 sm:text-lg wide:text-base short:!line-clamp-3 short:!text-[13px]"
                >
                  {reviewed && shown ? <ReviewSpeech r={reviewed} ply={shown} prevFen={at > 1 ? plies[at - 2].fen : START_FEN} mine={shown.color === myColor} /> : speech || t("Yurishlarni ko‘rib chiq yoki tahlilni boshla.")}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-1.5 text-sm font-bold text-red-700">
            {error}
          </p>
        )}
        {review?.status !== "done" && resultCard}
        {review?.status === "done" && <Summary review={review} plies={plies} game={game} at={at} go={go} />}
        {tools}
        <MoveList plies={plies} at={at} go={go} review={review?.status === "done" ? review : null} opening={opening ? bi(opening) : null} assisted={active && game.assisted} />
      </aside>
    </main>
  );
}

/** Olingan donalar va dona farqi (oqlar foydasiga musbat). */
export function countTaken(plies: Ply[]) {
  const out: Record<Color, string[]> = { w: [], b: [] };
  let score = 0;
  for (const p of plies) {
    if (p.captured) {
      out[p.color].push(p.captured);
      score += (VALUE[p.captured] ?? 0) * (p.color === "w" ? 1 : -1);
    }
    if (p.promotion) score += (VALUE[p.promotion] - 1) * (p.color === "w" ? 1 : -1);
  }
  const sort = (c: Color) => out[c].sort((a, b) => VALUE[a] - VALUE[b]).map((x) => `${c === "w" ? "b" : "w"}${x}` as PieceCode);
  return { w: sort("w"), b: sort("b"), score };
}

export function findKing(fen: string) {
  const [rows, side] = fen.split(" ");
  const k = side === "w" ? "K" : "k";
  for (const [r, row] of rows.split("/").entries()) {
    let f = 0;
    for (const ch of row) {
      if (ch === k) return `${"abcdefgh"[f]}${8 - r}`;
      f += /\d/.test(ch) ? Number(ch) : 1;
    }
  }
  return null;
}

function Prompt({ text, yes, no, onYes, onNo }: { text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <div role="alertdialog" aria-label={text} className="rounded-2xl bg-amber-50 p-2.5 ring-2 ring-amber-300">
      <p className="text-sm font-extrabold leading-snug text-amber-950">{text}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onYes} className="min-h-10 flex-1 rounded-xl bg-rose-600 px-2 text-sm font-black text-white hover:bg-rose-500">
          {yes}
        </button>
        <button type="button" onClick={onNo} className="min-h-10 flex-1 rounded-xl bg-white px-2 text-sm font-black text-slate-800 ring-1 ring-amber-300 hover:bg-amber-100">
          {no}
        </button>
      </div>
    </div>
  );
}

function ThemeButton({ theme, setTheme }: { theme: BoardTheme; setTheme: (t: BoardTheme) => void }) {
  const t = useT();
  const next = () => {
    const all = Object.keys(BOARD_THEMES) as BoardTheme[];
    const v = all[(all.indexOf(theme) + 1) % all.length];
    setTheme(v);
    try {
      localStorage.setItem(THEME_KEY, v);
    } catch {}
  };
  return <ToolButton icon={Palette} label={t("Rang")} onClick={next} />;
}
function SoundButton({ sound, setSound, save }: { sound: boolean; setSound: (v: boolean) => void; save: (v: boolean) => void }) {
  const t = useT();
  return (
    <ToolButton
      icon={sound ? Volume2 : VolumeX}
      label={t("Ovoz")}
      pressed={sound}
      onClick={() => {
        setSound(!sound);
        save(!sound);
      }}
    />
  );
}

/** Baho chizig‘i: oq qismi katta — oqlar yaxshiroq turibdi. */
function EvalBar({ e, orientation }: { e: Eval | null; orientation: Color }) {
  const t = useT();
  const pct = e ? winChance(e.score) : 50;
  const text = !e ? "" : e.mate !== null ? `M${Math.abs(e.mate)}` : `${(Math.abs(e.score) / 100).toFixed(1)}`;
  const whiteBottom = orientation === "w";
  return (
    <div className="relative w-3.5 shrink-0 overflow-hidden rounded bg-[#3a3835] ring-1 ring-black/20" role="img" aria-label={`${t("Baho")}: ${e && e.score < 0 ? "−" : "+"}${text}`}>
      <div className={`absolute inset-x-0 bg-[#f5f2ea] transition-[height] duration-300 ${whiteBottom ? "bottom-0" : "top-0"}`} style={{ height: `${pct}%` }} />
      <span className={`absolute inset-x-0 text-center text-[8px] font-black leading-4 ${pct >= 50 ? "text-slate-900" : "text-white"} ${pct >= 50 === whiteBottom ? "bottom-0" : "top-0"}`}>{text}</span>
    </div>
  );
}

function ReviewSpeech({ r, ply, prevFen, mine }: { r: ReviewedMove; ply: Ply; prevFen: string; mine: boolean }) {
  const t = useT();
  const c = CLASS[r.cls];
  const showBest = r.best && !["best", "book", "excellent"].includes(r.cls);
  const piece = r.best ? pieceAt(prevFen, r.best.slice(0, 2)) : null;
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <ClassIcon cls={r.cls} className="size-5" />
      <span className="inline-flex text-base font-black">
        <San ply={ply} />
      </span>
      <span className="font-black" style={{ color: c.hex }}>
        {t(c.label)}
      </span>
      {showBest && r.best && (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
          {t("Yaxshirog‘i:")} {piece && <Piece small code={piece} className="size-5" />}
          <b>{r.best.slice(2, 4)}</b>
        </span>
      )}
      {!showBest && <span className="text-slate-500">{mine ? t("Barakalla!") : t("Raqib yaxshi yurdi.")}</span>}
    </span>
  );
}
function pieceAt(fen: string, square: string): PieceCode | null {
  const row = fen.split(" ")[0].split("/")[8 - Number(square[1])];
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) f += Number(ch);
    else {
      if ("abcdefgh"[f] === square[0]) return `${ch === ch.toLowerCase() ? "b" : "w"}${ch.toLowerCase()}` as PieceCode;
      f++;
    }
  }
  return null;
}

/** Tahlil xulosasi: aniqlik, yurishlar sifati va ustunlik grafigi (bosilsa — o‘sha yurishga o‘tadi). */
function Summary({ review, plies, game, at, go }: { review: Review; plies: Ply[]; game: Game; at: number; go: (n: number) => void }) {
  const t = useT();
  const my = game.me.color;
  const acc = (mine: boolean) => average(review.moves.filter((_, i) => (plies[i].color === my) === mine).map((m) => m.accuracy));
  const count = (cls: MoveClass, mine: boolean) => review.moves.filter((m, i) => m.cls === cls && (plies[i].color === my) === mine).length;
  const n = review.evals.length - 1;
  const pts = review.evals.map((e, i) => `${(i / n) * 100},${40 - winChance(e.score) * 0.4}`);
  return (
    <div data-testid="chess-summary" className="shrink-0 space-y-1.5">
      <div className="flex items-center gap-2 text-sm font-extrabold">
        <span className="flex-1 rounded-xl bg-emerald-600 px-3 py-1 text-white">
          {t("Sen")}: {acc(true) ?? "–"}%
        </span>
        <span className="text-xs text-slate-500">{t("aniqlik")}</span>
        <span className="flex-1 rounded-xl bg-slate-600 px-3 py-1 text-right text-white">
          {t("Raqib")}: {acc(false) ?? "–"}%
        </span>
      </div>
      <div className="hidden grid-cols-7 gap-1 text-center wide:grid short:!hidden">
        {CLASSES.map((c) => (
          <span key={c} title={t(CLASS[c].label)} className="rounded-xl bg-white py-1 text-xs font-black text-slate-700 ring-1 ring-blue-100">
            <ClassIcon cls={c} className="mx-auto mb-0.5 size-4" />
            {count(c, true)}
            <span className="font-bold text-slate-400"> · {count(c, false)}</span>
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        role="img"
        aria-label={t("Ustunlik grafigi")}
        className="hidden h-14 w-full cursor-pointer rounded-xl bg-[#3a3835] wide:block short:!hidden"
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          go(Math.round(((e.clientX - b.left) / b.width) * n));
        }}
      >
        <path d={`M0,40 L${pts.join(" L")} L100,40 Z`} fill="#f5f2ea" />
        <path d="M0,20H100" stroke="#9ca3af" strokeWidth={0.4} vectorEffect="non-scaling-stroke" />
        <path d={`M${(at / n) * 100},0V40`} stroke="#2563eb" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

export function MoveList({ plies, at, go, review, opening, assisted }: { plies: Ply[]; at: number; go: (n: number) => void; review: Review | null; opening: string | null; assisted: boolean }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const cur = el?.querySelector<HTMLElement>("[aria-current=true]");
    if (!el) return;
    if (!cur) el.scrollTo({ top: 0, left: 0 });
    // scrollIntoView butun sahifani surib yuborishi mumkin — faqat ro‘yxat ichida suramiz
    else el.scrollTo({ top: cur.offsetTop - el.clientHeight / 2 + cur.clientHeight / 2, left: cur.offsetLeft - el.clientWidth / 2 + cur.clientWidth / 2, behavior: "smooth" });
  }, [at, plies.length]);
  const rows = Array.from({ length: Math.ceil(plies.length / 2) }, (_, i) => i);
  const cell = (i: number): ReactNode => {
    const p = plies[i];
    if (!p) return <span />;
    return (
      <button
        type="button"
        onClick={() => go(i + 1)}
        aria-current={at === i + 1}
        className={`!min-h-0 inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-left text-sm font-extrabold ${at === i + 1 ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-blue-100"}`}
      >
        {review && <ClassIcon cls={review.moves[i].cls} className="size-3.5" />}
        <San ply={p} />
      </button>
    );
  };
  return (
    <div className="flex h-9 shrink-0 items-stretch gap-1 overflow-hidden rounded-xl bg-white wide:h-auto wide:min-h-0 wide:flex-1 wide:flex-col wide:rounded-2xl wide:ring-1 wide:ring-blue-100 short:!min-h-16">
      <p className="hidden items-center justify-between gap-2 border-b border-blue-100 px-3 py-1.5 text-xs font-extrabold text-slate-500 wide:flex short:!hidden">
        <span className="truncate">{opening ?? t("Yurishlar")}</span>
        {assisted && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{t("Mashq o‘yini")}</span>}
      </p>
      <div ref={box} data-testid="chess-moves" className="relative order-2 flex min-w-0 flex-1 items-center overflow-auto px-1 [scrollbar-width:none] wide:order-none wide:block wide:min-h-0 wide:px-2 wide:py-1 wide:[scrollbar-width:thin]">
        {plies.length === 0 && <p className="px-2 text-sm font-semibold text-slate-400 wide:py-3">{t("Yurishlar shu yerda yoziladi")}</p>}
        {rows.map((i) => (
          <div key={i} className="flex items-center wide:grid wide:grid-cols-[2rem_1fr_1fr] wide:rounded-md wide:odd:bg-slate-500/5">
            <span className="px-1 text-xs font-bold tabular-nums text-slate-400">{i + 1}.</span>
            {cell(i * 2)}
            {cell(i * 2 + 1)}
          </div>
        ))}
      </div>
      <div className="contents wide:flex wide:gap-1 wide:border-t wide:border-blue-100 wide:p-1">
        {(
          [
            [ChevronsLeft, "Boshiga", 0, "hidden wide:grid", at === 0],
            [ChevronLeft, "Oldingi yurish", at - 1, "order-1 grid wide:order-none", at === 0],
            [ChevronRight, "Keyingi yurish", at + 1, "order-3 grid wide:order-none", at === plies.length],
            [ChevronsRight, "Oxiriga", plies.length, "hidden wide:grid", at === plies.length],
          ] as const
        ).map(([Icon, label, to, cls, off]) => (
          <button key={label} type="button" aria-label={t(label)} title={t(label)} disabled={off} onClick={() => go(to)} className={`${cls} !min-h-0 w-11 shrink-0 place-items-center rounded-lg bg-blue-100 text-blue-900 hover:bg-blue-200 disabled:opacity-35 wide:h-9 wide:w-auto wide:flex-1`}>
            <Icon aria-hidden className="size-5" />
          </button>
        ))}
      </div>
    </div>
  );
}
