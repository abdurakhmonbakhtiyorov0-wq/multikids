"use client";

import { botPlan, parseInfo, pickWeak } from "./bot";

// Stockfish (WebAssembly, ~1,8 MB) alohida Worker'da ishlaydi: sayt qotib qolmaydi. So‘rovlar navbat bilan bajariladi.
const ENGINE_URL = "/engine/stockfish-19-lite-single.js";
const TIMEOUT_MS = 20_000;

export type Info = { move: string; score: number; mate: number | null; pv: string[]; depth: number };

let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();
let onLine: ((line: string) => void) | null = null;

function boot(): Worker {
  if (worker) return worker;
  const w = new Worker(ENGINE_URL);
  w.onmessage = (e) => onLine?.(String(e.data));
  w.postMessage("uci");
  worker = w;
  return w;
}

/** Dvigatelni oldindan yuklab qo‘yadi (raqib qidirilayotganda) — birinchi yurish kutdirmaydi. */
export function warmUp() {
  try {
    boot();
  } catch {
    /* eski brauzer: robot oddiy yurishlar bilan o‘ynaydi */
  }
}

function ask(fen: string, go: string, options: Record<string, string | number | boolean>): Promise<{ best: string; lines: Info[] }> {
  const run = () =>
    new Promise<{ best: string; lines: Info[] }>((resolve, reject) => {
      let w: Worker;
      try {
        w = boot();
      } catch (e) {
        reject(e);
        return;
      }
      const lines = new Map<number, Info>();
      const fail = (e: unknown) => {
        clearTimeout(timer);
        onLine = null;
        w.terminate();
        worker = null;
        reject(e instanceof Error ? e : new Error("engine"));
      };
      const timer = setTimeout(() => fail(new Error("engine-timeout")), TIMEOUT_MS);
      w.onerror = () => fail(new Error("engine-load"));
      onLine = (line) => {
        if (line.startsWith("bestmove")) {
          clearTimeout(timer);
          onLine = null;
          resolve({ best: line.split(" ")[1], lines: [...lines.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]) });
          return;
        }
        const i = parseInfo(line);
        if (i) lines.set(i.multiPv, { move: i.pv[0], score: i.score, mate: i.mate, pv: i.pv, depth: i.depth });
      };
      for (const [k, v] of Object.entries(options)) w.postMessage(`setoption name ${k} value ${v}`);
      w.postMessage(`position fen ${fen}`);
      w.postMessage(go);
    });
  const out = queue.then(run, run);
  queue = out.catch(() => {});
  return out;
}

const FULL = { UCI_LimitStrength: false, MultiPV: 1 };

/** Robot yurishi (UCI). Dvigatel ishlamasa ham o‘yin to‘xtamaydi — qonuniy yurishlardan biri tanlanadi. */
export async function botMove(fen: string, legal: string[], elo: number): Promise<string> {
  const plan = botPlan(elo);
  try {
    const r = await ask(fen, plan.go, { UCI_LimitStrength: plan.uciElo !== null, ...(plan.uciElo ? { UCI_Elo: plan.uciElo } : {}), MultiPV: plan.multiPv });
    const move = plan.uciElo ? r.best : pickWeak(r.lines, legal, elo);
    return legal.includes(move) ? move : legal[0];
  } catch {
    return legal[Math.floor(Math.random() * legal.length)];
  }
}

/** Eng yaxshi yurish va baho (yurayotgan tomon uchun). */
export async function evaluate(fen: string, movetime: number): Promise<Info | null> {
  const r = await ask(fen, `go movetime ${movetime}`, FULL);
  return r.lines[0] ?? null;
}
