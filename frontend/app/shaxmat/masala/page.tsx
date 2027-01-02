"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Eye, Flame, Lightbulb, Users, X } from "lucide-react";
import { AuthWall } from "@/components/AuthWall";
import { REST_CODES, RestScreen } from "@/components/ChildExtras";
import { Board, type Color } from "@/components/chess/Board";
import { findKing, savedTheme } from "@/components/chess/GameScreen";
import { PlayShell, Stage } from "@/components/chess/Stage";
import type { Mood } from "@/components/three/Mascot";
import { Alert, PageLoader } from "@/components/ui";
import { api, ApiError, type User } from "@/lib/api";
import { useAuth, useRequireUser } from "@/lib/auth";
import { confetti, playChess, playSound } from "@/lib/effects";
import { dayMonth, useI18n, useT } from "@/lib/i18n";
import { speak } from "@/lib/voice";

type Puzzle = {
  day: string; level: number; rating: number; fen: string; played: string[]; step: number; steps: number; theme: string | null;
  status: "open" | "solved" | "revealed"; mistakes: number; hints: number; points: number; streak: number; crowd: number;
  week: { day: string; solved: boolean }[]; hint?: { from: string; to: string | null }; correct?: boolean | null;
};
const THEMES: Record<string, string> = {
  mateIn1: "Bir yurishda mot", mateIn2: "Ikki yurishda mot", mateIn3: "Uch yurishda mot", fork: "Vilka", pin: "Bog‘lash", skewer: "Teskari bog‘lash", discoveredAttack: "Ochiq hujum", doubleCheck: "Qo‘shaloq shoh",
  hangingPiece: "Himoyasiz dona", backRankMate: "Oxirgi qatorda mot", promotion: "Piyodaning aylanishi", deflection: "Chalg‘itish", attraction: "Tuzoqqa chorlash", trappedPiece: "Qamalgan dona", smotheredMate: "Bo‘g‘iq mot", sacrifice: "Qurbon",
  advancedPawn: "Ilgarilagan piyoda", exposedKing: "Ochiq qolgan shoh", defensiveMove: "Himoya yurishi", quietMove: "Sokin yurish", interference: "Yo‘lni to‘sish", intermezzo: "Oraliq yurish", xRayAttack: "Rentgen hujum",
  capturingDefender: "Himoyachini olish", mate: "Mot", endgame: "Endshpil", crushing: "Hal qiluvchi zarba", advantage: "Ustunlikka erishish",
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const step = (c: Chess, m: string) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });

export default function PuzzlePage() {
  const user = useRequireUser();
  const { loading, user: any } = useAuth();
  if (!user) return loading || any ? <PageLoader /> : <AuthWall />;
  return <PuzzleScreen user={user} />;
}

function PuzzleScreen({ user }: { user: User }) {
  const t = useT();
  const { locale } = useI18n();
  const { refresh } = useAuth();
  const router = useRouter();
  const sound = user.child?.soundEnabled ?? true;
  const [data, setData] = useState<Puzzle | null>(null);
  const [line, setLine] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [verdict, setVerdict] = useState<"right" | "wrong" | null>(null);
  const [hint, setHint] = useState<{ from: string; to: string | null } | null>(null);
  const [error, setError] = useState("");
  const [rest, setRest] = useState<{ code: string; message: string } | null>(null);
  const [cheer, setCheer] = useState(0);
  const [said, setSaid] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.code === "chess-level") router.replace("/shaxmat");
      else if (e instanceof ApiError && e.code && REST_CODES.has(e.code)) setRest({ code: e.code, message: e.message });
      else setError(e instanceof Error ? e.message : t("Xatolik yuz berdi"));
    },
    [router, t],
  );
  // Ochilganda: avval holat, keyin raqibning oxirgi yurishi jonli ko‘rsatiladi
  useEffect(() => {
    api<Puzzle>("/api/chess/puzzle")
      .then(async (p) => {
        setData(p);
        setLine(p.status === "open" ? p.played.slice(0, -1) : p.played);
        if (p.status === "open") {
          await sleep(900);
          if (!alive.current) return;
          setLine(p.played);
          playChess("move", sound);
        }
        setBusy(false);
      })
      .catch(fail);
  }, [fail, sound]);

  const chess = useMemo(() => {
    const c = new Chess(data?.fen);
    for (const m of line) step(c, m);
    return c;
  }, [data?.fen, line]);
  const last = line.at(-1);

  if (rest) return <RestScreen code={rest.code} message={rest.message} />;
  if (!data) return error ? <div className="p-6"><Alert>{error}</Alert></div> : <PageLoader />;

  const mine: Color = data.fen.split(" ")[1] === "w" ? "b" : "w";
  const open = data.status === "open";

  const play = async (from: string, to: string, promotion?: string) => {
    const before = line;
    const move = from + to + (promotion ?? "");
    setBusy(true);
    setHint(null);
    setError("");
    setVerdict(null);
    setLine([...before, move]);
    playChess("move", sound);
    try {
      const r = await api<Puzzle>("/api/chess/puzzle/move", { method: "POST", body: { move, step: data.step } });
      if (!alive.current) return;
      if (r.correct === false) {
        setVerdict("wrong");
        playSound("wrong", sound);
        setData({ ...data, mistakes: r.mistakes });
        await sleep(800);
        if (alive.current) setLine(before);
      } else if (r.correct) {
        setVerdict("right");
        setData(r);
        if (r.status === "solved") {
          playSound("win", sound);
          confetti(1.3);
          setCheer((n) => n + 1);
          setSaid(speak("finishGood", locale, sound, 1));
          void refresh();
        } else {
          playSound("correct", sound);
          await sleep(650);
          if (!alive.current) return;
          setLine(r.played);
          playChess("move", sound);
        }
      } else {
        setData(r);
        setLine(r.played);
      }
    } catch (e) {
      setLine(before);
      fail(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const ask = async (path: "hint" | "reveal") => {
    setBusy(true);
    setError("");
    try {
      const r = await api<Puzzle>(`/api/chess/puzzle/${path}`, { method: "POST", body: { full: !!hint } });
      setData(r);
      setVerdict(null);
      if (r.hint) setHint(r.hint);
      if (path === "reveal") setLine(r.played);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const side = mine === "w" ? t("Oqlar") : t("Qoralar");
  const mood: Mood = data.status === "solved" ? "celebrating" : verdict === "wrong" ? "sad" : verdict === "right" ? "happy" : "thinking";
  const speech =
    data.status === "solved"
      ? said || t("Bugungi masala yechildi. Ertaga yangisi bo‘ladi!")
      : data.status === "revealed"
        ? t("Mana yechim. Strelkalar bilan yurishlarni qayta ko‘rib chiq, ertaga albatta topasan!")
        : verdict === "wrong"
          ? t("Bu emas. Raqib nima deb javob berishini o‘ylab ko‘r.")
          : hint?.to
            ? t("Mana shu yurishni qil.")
            : hint
              ? t("Yoritilgan donaga qara: u nima qila oladi?")
              : verdict === "right"
                ? t("To‘g‘ri! Endi davomini top.")
                : t("{side} yuradi. Eng kuchli yurishni top!", { side });

  return (
    <PlayShell>
      <Stage
        mascot={user.profile.mascot ?? "kitobdost"}
        equipped={user.child?.equipped}
        mood={mood}
        cheer={cheer}
        speech={speech}
        speechKey={speech + data.mistakes}
        label={t("Kun masalasi")}
        board={
          <Board
            fen={chess.fen()}
            orientation={mine}
            theme={savedTheme()}
            movable={open && !busy ? mine : null}
            targets={(s) => {
              const seen = new Set<string>();
              return chess.moves({ verbose: true }).filter((m) => m.from === s && !seen.has(m.to) && seen.add(m.to)).map((m) => ({ to: m.to, capture: !!m.captured, promotion: !!m.promotion }));
            }}
            premoving={false}
            premove={null}
            onPremove={() => {}}
            onMove={play}
            lastMove={last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null}
            check={chess.inCheck() ? findKing(chess.fen()) : null}
            marks={hint && !hint.to ? [hint.from] : []}
            arrows={hint?.to ? [{ from: hint.from, to: hint.to, color: "#2563eb" }] : []}
            badge={
              verdict && last && (verdict === "wrong" || data.status === "solved" || busy)
                ? { square: last.slice(2, 4), node: <span className={`grid size-full place-items-center rounded-full text-white ring-2 ring-white ${verdict === "wrong" ? "bg-red-600" : "bg-emerald-600"}`}>{verdict === "wrong" ? <X className="size-3/4" strokeWidth={4} /> : <Check className="size-3/4" strokeWidth={4} />}</span> }
                : null
            }
            label={t("Shaxmat doskasi: strelkalar va Enter bilan ham yurish mumkin")}
          />
        }
      >
        {error && <Alert>{error}</Alert>}
        <div className="rounded-2xl bg-white p-3 ring-1 ring-blue-100 short:!p-2">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-black text-blue-950">{t("Kun masalasi")}</h1>
            <span className="text-sm font-bold text-slate-500">
              {dayMonth(data.day, locale)} · {data.rating}
            </span>
          </div>
          {open ? (
            <div className="mt-2 flex gap-1.5" role="img" aria-label={`${data.step} / ${data.steps}`}>
              {Array.from({ length: data.steps }, (_, i) => (
                <span key={i} className={`h-2 flex-1 rounded-full ${i < data.step ? "bg-emerald-500" : "bg-blue-100"}`} />
              ))}
            </div>
          ) : (
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm font-extrabold" data-testid="puzzle-result">
              <span className={`rounded-full px-2.5 py-0.5 text-white ${data.status === "solved" ? "bg-emerald-600" : "bg-slate-500"}`}>{data.status === "solved" ? t("Yechildi") : t("Yechim ko‘rsatildi")}</span>
              {data.points > 0 && <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-amber-950">{t("+{n} ball", { n: data.points })}</span>}
              {data.theme && <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-blue-900">{t(THEMES[data.theme] ?? "")}</span>}
            </p>
          )}
          <div className="mt-3 hidden items-end justify-between gap-3 wide:flex short:!hidden">
            <div className="flex gap-1.5">
              {data.week.map((d) => (
                <span key={d.day} className="text-center text-[11px] font-bold text-slate-500">
                  <span className={`mb-0.5 grid size-7 place-items-center rounded-full ${d.solved ? "bg-emerald-500 text-white" : d.day === data.day ? "bg-white ring-2 ring-blue-500" : "bg-blue-100/80"}`}>{d.solved && <Check aria-hidden className="size-4" strokeWidth={3.5} />}</span>
                  {Number(d.day.slice(8))}
                </span>
              ))}
            </div>
            <span className="text-right text-xs font-bold text-slate-500">
              <span className="flex items-center justify-end gap-1 text-base font-black text-orange-600">
                <Flame aria-hidden className="size-5 fill-orange-400" /> {data.streak}
              </span>
              {t("kun ketma-ket")}
            </span>
          </div>
          {data.crowd > 0 && (
            <p className="mt-2 hidden items-center gap-1.5 text-xs font-bold text-slate-500 wide:flex short:!hidden">
              <Users aria-hidden className="size-4" /> {t("Bu masalani bugun {n} kishi yechdi", { n: data.crowd })}
            </p>
          )}
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => router.push("/shaxmat")} aria-label={t("Chiqish")} title={t("Chiqish")} className="grid size-12 shrink-0 place-items-center rounded-xl bg-white text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
            <ArrowLeft aria-hidden className="size-5" />
          </button>
          {open ? (
            <>
              <button type="button" disabled={busy || !!hint?.to} onClick={() => ask("hint")} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-2 font-black text-amber-950 hover:bg-amber-300 disabled:opacity-50">
                <Lightbulb aria-hidden className="size-5" /> {t("Maslahat")}
              </button>
              {(data.mistakes >= 3 || data.hints >= 2) && (
                <button type="button" disabled={busy} onClick={() => ask("reveal")} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-2 font-black text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400 disabled:opacity-50">
                  <Eye aria-hidden className="size-5" /> {t("Yechim")}
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" disabled={!line.length} onClick={() => setLine(line.slice(0, -1))} aria-label={t("Oldingi yurish")} className="grid min-h-12 flex-1 place-items-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-35">
                <ChevronLeft aria-hidden className="size-6" />
              </button>
              <button type="button" disabled={line.length >= data.played.length} onClick={() => setLine(data.played.slice(0, line.length + 1))} aria-label={t("Keyingi yurish")} className="grid min-h-12 flex-1 place-items-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-35">
                <ChevronRight aria-hidden className="size-6" />
              </button>
            </>
          )}
        </div>
      </Stage>
    </PlayShell>
  );
}
