"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Eye, Radio } from "lucide-react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { ChessAvatar } from "./GameScreen";
import { MiniBoard } from "./MiniBoard";
import { replay, type Seat } from "./useChessGame";

type LiveSeat = Pick<Seat, "name" | "mascot" | "bot" | "rating"> & { color: "w" | "b" };
export type LiveGame = { id: string; status: "active" | "finished"; timeSec: number; moves: string[]; clocks: { w: number; b: number }; white: LiveSeat; black: LiveSeat; winner: "w" | "b" | "draw" | null; reason: string | null };

export const LiveBadge = () => {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-black text-white">
      <span className="relative flex size-2">
        <span className="absolute inset-0 animate-ping rounded-full bg-white/80" />
        <span className="relative size-2 rounded-full bg-white" />
      </span>
      {t("Jonli")}
    </span>
  );
};

/** Jonli o‘yinlar: sahifa ochiq va ko‘rinib turganda har 5 soniyada yangilanadi. */
export function useLiveGames(skip?: string) {
  const [games, setGames] = useState<LiveGame[] | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => {
      if (document.hidden) return;
      api<{ games: LiveGame[] }>("/api/chess/live").then(
        (r) => on && setGames(r.games),
        () => on && setGames((g) => g ?? []),
      );
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, []);
  return useMemo(() => games?.filter((g) => g.id !== skip) ?? null, [games, skip]);
}

function Side({ s }: { s: LiveSeat }) {
  const t = useT();
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm">
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ring-1 ring-slate-500 ${s.color === "w" ? "bg-[#fff]" : "bg-[#1c1917]"}`} />
      <span className="truncate font-extrabold text-blue-950">{s.bot ? t("Robot") : s.name}</span>
      <span className="text-xs font-bold text-slate-500">{s.rating}</span>
    </span>
  );
}

function Card({ g, big }: { g: LiveGame; big: boolean }) {
  const t = useT();
  const fen = useMemo(() => replay(g.moves).chess.fen(), [g.moves]);
  const href = `/shaxmat/jonli?id=${g.id}`;
  const watch = (
    <span className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-sm font-black text-white transition group-hover:bg-blue-500">
      <Eye aria-hidden className="size-4" /> {t("Ko‘rish")}
    </span>
  );
  const names = `${g.white.bot ? t("Robot") : g.white.name} – ${g.black.bot ? t("Robot") : g.black.name}`;
  if (big)
    return (
      <Link href={href} data-testid="live-game" aria-label={`${t("Ko‘rish")}: ${names}`} className="group block rounded-3xl bg-white p-3 ring-2 ring-blue-100 transition hover:ring-blue-400">
        <div className="flex items-center justify-between gap-2 pb-2">
          <Side s={g.black} />
          <ChessAvatar mascot={g.black.mascot} bot={g.black.bot} size={30} />
        </div>
        <MiniBoard fen={fen} last={g.moves.at(-1)} className="w-full" />
        <div className="flex items-center justify-between gap-2 pt-2">
          <Side s={g.white} />
          <ChessAvatar mascot={g.white.mascot} bot={g.white.bot} size={30} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-500">
            {t("{n} daqiqa", { n: g.timeSec / 60 })} · {t("{n} yurish", { n: Math.ceil(g.moves.length / 2) })}
          </span>
          {watch}
        </div>
      </Link>
    );
  return (
    <Link href={href} data-testid="live-game" aria-label={`${t("Ko‘rish")}: ${names}`} className="group flex items-center gap-3 rounded-2xl bg-white p-2 ring-2 ring-blue-100 transition hover:ring-blue-400">
      <MiniBoard fen={fen} className="w-[4.5rem] shrink-0" />
      <span className="min-w-0 flex-1 space-y-1">
        <Side s={g.white} />
        <Side s={g.black} />
      </span>
      {watch}
    </Link>
  );
}

export function LiveGames({ skip, compact }: { skip?: string; compact?: boolean }) {
  const t = useT();
  const games = useLiveGames(skip);
  return (
    <section aria-label={t("Jonli o‘yinlar")} className={compact ? "min-h-0" : "rounded-3xl bg-blue-50/80 p-4 ring-2 ring-blue-100"}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className={`font-black text-blue-950 ${compact ? "text-base" : "text-xl"}`}>{t("Jonli o‘yinlar")}</h2>
        {!!games?.length && <LiveBadge />}
      </div>
      {!games ? (
        <div className="aspect-square w-full animate-pulse rounded-3xl bg-blue-100/70" />
      ) : games.length ? (
        <div className="space-y-2.5">
          {games.map((g, i) => (
            <Card key={g.id} g={g} big={i === 0 && !compact} />
          ))}
        </div>
      ) : (
        <div className="grid place-items-center rounded-3xl bg-white px-4 py-8 text-center ring-1 ring-blue-100">
          <span className="grid size-16 place-items-center rounded-full bg-blue-100 text-blue-600">
            <Radio aria-hidden className="size-8" />
          </span>
          <p className="mt-3 font-extrabold text-blue-950">{t("Hozir hech kim o‘ynamayapti")}</p>
          <p className="mt-1 text-sm font-semibold text-slate-500">{t("Kimdir o‘yin boshlasa, shu yerda chiqadi va uni tomosha qilishing mumkin.")}</p>
        </div>
      )}
    </section>
  );
}
