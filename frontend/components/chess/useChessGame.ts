"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Chess, type Move, type Square } from "chess.js";
import { api, ApiError } from "@/lib/api";
import { botMove } from "@/lib/chess/engine";
import { thinkMs } from "@/lib/chess/bot";
import type { Color } from "./Board";

export type Seat = { name: string; mascot: string | null; color: Color | null; bot: boolean; rating: number; ratingDelta: number | null; points: number | null };
export type Game = {
  id: string;
  status: "waiting" | "active" | "finished" | "cancelled";
  kind: "random" | "friend" | "bot";
  code: string | null;
  timeSec: number;
  moves: string[];
  clocks: { w: number; b: number };
  assisted: boolean;
  drawOffer: "me" | "opponent" | null;
  result: "win" | "loss" | "draw" | null;
  reason: string | null;
  me: Seat;
  opponent: Seat | null;
  createdAt: string;
  finishedAt: string | null;
};
export type Ply = { uci: string; san: string; from: string; to: string; color: Color; piece: string; captured?: string; promotion?: string; fen: string; check: boolean; castle: boolean };
export type Clock = { w: number; b: number; at: number; running: Color | null };

export const START_FEN = new Chess().fen();
const toPly = (m: Move, after: Chess): Ply => ({
  uci: m.from + m.to + (m.promotion ?? ""),
  san: m.san,
  from: m.from,
  to: m.to,
  color: m.color,
  piece: m.piece,
  captured: m.captured,
  promotion: m.promotion,
  fen: after.fen(),
  check: after.inCheck(),
  castle: m.san.startsWith("O-O"),
});

/** UCI yurishlardan to‘liq ro‘yxat (SAN, har bir holat FEN i) va oxirgi holat. */
export function replay(moves: string[]) {
  const chess = new Chess();
  const plies = moves.map((u) => toPly(chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }), chess));
  return { chess, plies };
}
const turnAfter = (n: number): Color => (n % 2 === 0 ? "w" : "b");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clockOf = (g: Game): Clock => ({ ...g.clocks, at: performance.now(), running: g.status === "active" && g.moves.length >= 2 ? turnAfter(g.moves.length) : null });
/** Shu lahzadagi qolgan vaqt (ms). */
export const leftOf = (c: Clock, side: Color, now: number) => Math.max(0, c[side] - (c.running === side ? now - c.at : 0));

/**
 * O‘yin holati: o‘z yurishi darhol ko‘rinadi, server keyin tasdiqlaydi; raqib yurishi so‘rab turiladi;
 * robot yurishini shu brauzerdagi dvigatel topadi.
 */
export function useChessGame(initial: Game, onError: (e: unknown) => void) {
  const [game, setGame] = useState(initial);
  const [moves, setMoves] = useState(initial.moves);
  const [clock, setClock] = useState<Clock>({ ...initial.clocks, at: 0, running: null });
  const pending = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const apply = useCallback((g: Game) => {
    if (!alive.current) return;
    setGame(g);
    // Yuborilayotgan yurish bor: server hali uni ko‘rmagan eski javobi doskani orqaga qaytarmasin
    if (pending.current > 0 && g.status === "active") return;
    setMoves((cur) => (cur.length === g.moves.length && cur.every((m, i) => m === g.moves[i]) ? cur : g.moves));
    setClock(clockOf(g));
  }, []);
  useEffect(() => {
    queueMicrotask(() => setClock(clockOf(initial)));
  }, [initial]);

  const refetch = useCallback(() => api<Game>(`/api/chess/${initial.id}`).then(apply), [apply, initial.id]);

  const { plies, chess } = useMemo(() => replay(moves), [moves]);
  const turn = turnAfter(moves.length);
  const active = game.status === "active";
  const over = useMemo(() => chess.isGameOver(), [chess]);
  const myColor = game.me.color ?? "w";

  const send = useEffectEvent((move: string, bot: boolean) => {
    const ply = moves.length;
    const side = turnAfter(ply);
    pending.current++;
    setMoves([...moves, move]);
    setClock((c) => {
      const now = performance.now();
      return { ...c, [side]: leftOf(c, side, now), at: now, running: ply + 1 >= 2 ? turnAfter(ply + 1) : null };
    });
    chain.current = chain.current.then(async () => {
      let last: Game | null = null;
      for (let attempt = 0; alive.current && attempt < 40; attempt++) {
        try {
          last = await api<Game>(`/api/chess/${game.id}/move`, { method: "POST", body: { move, ply, bot } });
          break;
        } catch (e) {
          // Internet uzildi: aloqa tiklanguncha qayta yuboramiz (server takroriy yurishni ikki marta qo‘llamaydi)
          if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) {
            if (attempt === 1) onError(e);
            await sleep(1500);
            continue;
          }
          break;
        }
      }
      pending.current--;
      if (last) apply(last);
      else await refetch().catch(onError);
    });
  });
  const sendRef = useRef<(m: string) => void>(() => {});
  useEffect(() => {
    sendRef.current = (m) => send(m, false);
  }, []);
  const play = useCallback((from: string, to: string, promotion?: string) => sendRef.current(from + to + (promotion ?? "")), []);

  // Raqib yurishini kutish. Robot bilan — faqat vaqt tugashini tekshirish uchun siyrak.
  const poll = useEffectEvent(() => {
    if (pending.current === 0) void refetch().catch(() => {});
  });
  const every = !active ? null : game.kind === "bot" ? 15_000 : turn !== myColor ? 700 : 2_500;
  useEffect(() => {
    if (!every) return;
    const id = setInterval(poll, every);
    return () => clearInterval(id);
  }, [every]);

  // Soat nolga yetdi — natijani server aytadi
  useEffect(() => {
    if (!active || !clock.running) return;
    const id = setTimeout(poll, leftOf(clock, clock.running, performance.now()) + 650);
    return () => clearTimeout(id);
  }, [active, clock]);

  // Robot yurishi
  const botTurn = active && game.kind === "bot" && turn !== myColor && !over;
  const think = useEffectEvent(async (ok: () => boolean) => {
    const t0 = performance.now();
    const legal = chess.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ""));
    const move = await botMove(chess.fen(), legal, game.opponent?.rating ?? 800);
    const wait = legal.length === 1 ? 350 : thinkMs(game.timeSec, leftOf(clock, turn, performance.now()), moves.length);
    await sleep(Math.max(0, wait - (performance.now() - t0)));
    if (ok()) send(move, true);
  });
  useEffect(() => {
    if (!botTurn) return;
    let ok = true;
    queueMicrotask(() => void think(() => ok));
    return () => {
      ok = false;
    };
  }, [botTurn, moves.length]);

  /** Server amali (taslim, durang, yordam): navbatdagi yurishlar yetib borgach bajariladi. */
  const act = useCallback(
    async (path: string, body?: unknown) => {
      await chain.current;
      const g = await api<Game>(`/api/chess/${initial.id}/${path}`, { method: "POST", body: body ?? {} });
      apply(g);
      return g;
    },
    [apply, initial.id],
  );

  const targets = useCallback(
    (square: string) =>
      chess.moves({ square: square as Square, verbose: true }).reduce<{ to: string; capture: boolean; promotion: boolean }[]>((list, m) => {
        if (!list.some((x) => x.to === m.to)) list.push({ to: m.to, capture: !!m.captured, promotion: !!m.promotion });
        return list;
      }, []),
    [chess],
  );

  return { game, moves, plies, chess, turn, myColor, active, over, clock, play, act, targets };
}
