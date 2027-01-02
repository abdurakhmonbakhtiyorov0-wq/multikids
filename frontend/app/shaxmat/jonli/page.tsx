"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ArrowLeft, FlipVertical2 } from "lucide-react";
import { AuthWall } from "@/components/AuthWall";
import { Board } from "@/components/chess/Board";
import { countTaken, findKing, MoveList, PlayerBar, REASON, savedTheme } from "@/components/chess/GameScreen";
import { LiveBadge, LiveGames, type LiveGame } from "@/components/chess/LiveGames";
import { PlayShell, Stage } from "@/components/chess/Stage";
import { replay, START_FEN, type Clock, type Seat } from "@/components/chess/useChessGame";
import { Alert, PageLoader, btnClass } from "@/components/ui";
import { api, ApiError, type User } from "@/lib/api";
import { useAuth, useRequireUser } from "@/lib/auth";
import { findOpening } from "@/lib/chess/review";
import { playChess } from "@/lib/effects";
import { useBi, useT } from "@/lib/i18n";

export default function WatchPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Gate />
    </Suspense>
  );
}

function Gate() {
  const user = useRequireUser();
  const { loading, user: any } = useAuth();
  const id = useSearchParams().get("id") ?? "";
  if (!user) return loading || any ? <PageLoader /> : <AuthWall />;
  return <Watch key={id} id={id} user={user} />;
}

const none = () => [];

function Watch({ id, user }: { id: string; user: User }) {
  const t = useT();
  const bi = useBi(false);
  const router = useRouter();
  const [game, setGame] = useState<LiveGame | null>(null);
  const [clock, setClock] = useState<Clock>({ w: 0, b: 0, at: 0, running: null });
  const [gone, setGone] = useState("");
  const [flip, setFlip] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const sound = user.child?.soundEnabled ?? true;
  const seen = useRef(-1);

  const load = useEffectEvent(async () => {
    if (document.hidden) return;
    try {
      const g = await api<LiveGame>(`/api/chess/live/${id}`);
      const n = g.moves.length;
      if (seen.current >= 0 && n > seen.current) {
        const p = replay(g.moves).plies[n - 1];
        playChess(p.check ? "check" : p.castle ? "castle" : p.captured ? "capture" : "move", sound);
      }
      seen.current = n;
      setGame((old) => (old && old.moves.length === n && old.status === g.status ? old : g));
      setClock({ ...g.clocks, at: performance.now(), running: g.status === "active" && n >= 2 ? (n % 2 ? "b" : "w") : null });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setGone(e.message);
    }
  });
  const live = !gone && game?.status !== "finished";
  useEffect(() => {
    if (!live) return;
    queueMicrotask(() => void load());
    const timer = setInterval(() => void load(), 1200);
    return () => clearInterval(timer);
  }, [live]);

  const plies = useMemo(() => replay(game?.moves ?? []).plies, [game]);
  const at = view ?? plies.length;
  const go = (n: number) => setView(n >= plies.length ? null : Math.max(0, n));
  const shown = at ? plies[at - 1] : null;
  const fen = shown?.fen ?? START_FEN;
  const taken = countTaken(plies.slice(0, at));
  const opening = findOpening(plies.map((p) => p.san));
  const exit = () => router.push("/shaxmat");

  if (gone && !game)
    return (
      <PlayShell>
        <main className="mx-auto w-full max-w-md space-y-4 overflow-y-auto p-4">
          <Alert>{t(gone)}</Alert>
          <LiveGames />
          <button type="button" onClick={exit} className={btnClass("secondary")}>
            {t("Shaxmat bo‘limiga qaytish")}
          </button>
        </main>
      </PlayShell>
    );
  if (!game) return <PageLoader />;

  const name = (s: LiveGame["white"]) => (s.bot ? t("Robot") : s.name);
  const ended = game.status === "finished" || !!gone;
  const turn = plies.length % 2 ? game.black : game.white;
  const last = plies.at(-1);
  const speech = ended
    ? `${game.winner === "draw" ? t("Durang!") : game.winner ? t("{name} yutdi!", { name: name(game.winner === "w" ? game.white : game.black) }) : t("O‘yin tugadi")} ${game.reason ? t(REASON[game.reason] ?? "") : ""}`
    : last?.check
      ? t("Shoh! {name} qanday qutuladi?", { name: name(turn) })
      : last?.captured === "q"
        ? t("Voy, farzin ketdi! O‘yin keskinlashdi.")
        : last?.castle
          ? t("Rokirovka: shoh xavfsiz joyga yashirindi.")
          : opening && plies.length <= 12
            ? `${t("Debyut")}: ${bi(opening)}`
            : t("{name} o‘ylayapti. Sen bu yerda qanday yurarding?", { name: name(turn) });
  const bar = (c: "w" | "b") => {
    const s = c === "w" ? game.white : game.black;
    const seat: Seat = { ...s, ratingDelta: null, points: null };
    return <PlayerBar seat={seat} captured={taken[c]} lead={c === "w" ? taken.score : -taken.score} clock={clock} active={!ended} sound={false} />;
  };

  return (
    <PlayShell>
      <Stage
        mascot={user.profile.mascot ?? "kitobdost"}
        equipped={user.child?.equipped}
        mood={ended ? "happy" : "thinking"}
        speech={speech}
        speechKey={speech}
        label={t("Shaxmat doskasi")}
        top={bar(flip ? "w" : "b")}
        bottom={bar(flip ? "b" : "w")}
        board={
          <Board fen={fen} orientation={flip ? "b" : "w"} theme={savedTheme()} movable={null} targets={none} premoving={false} premove={null} onPremove={() => {}} onMove={() => {}} lastMove={shown} check={shown?.check ? findKing(fen) : null} label={t("Shaxmat doskasi")} />
        }
      >
        <div className="flex items-center gap-1.5">
          {ended ? <span className="rounded-full bg-slate-600 px-2.5 py-0.5 text-xs font-black text-white">{t("Tugadi")}</span> : <LiveBadge />}
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-500">{t("Tomosha qilyapsan")}</span>
          <button type="button" onClick={() => setFlip(!flip)} aria-label={t("Doskani aylantirish")} title={t("Doskani aylantirish")} className="grid size-11 place-items-center rounded-xl bg-white text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
            <FlipVertical2 aria-hidden className="size-5" />
          </button>
          <button type="button" onClick={exit} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 font-black text-blue-800 ring-2 ring-blue-200 hover:ring-blue-400">
            <ArrowLeft aria-hidden className="size-5" /> {t("Chiqish")}
          </button>
        </div>
        <MoveList plies={plies} at={at} go={go} review={null} opening={opening ? bi(opening) : null} assisted={false} />
        {ended && (
          <div className="hidden max-h-56 shrink-0 overflow-y-auto wide:block short:!hidden">
            <LiveGames skip={id} compact />
          </div>
        )}
      </Stage>
    </PlayShell>
  );
}
