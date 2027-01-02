// Robotning kuchi: Elo bo‘yicha dvigatelga qanday savol berish va variantlardan qaysi birini tanlash.
// 1320 va undan yuqori — Stockfish'ning o‘z Elo cheklovi; undan past — bir necha yurishdan "odamdek" xatolar bilan tanlash.

export type Line = { move: string; score: number }; // score — yurayotgan tomon uchun, santipiyoda (mot ±10000 atrofida)
export type BotPlan = { uciElo: number | null; go: string; multiPv: number };

const ENGINE_MIN = 1320;

/** [Elo, harorat (santipiyoda), o‘ylamasdan yurish ehtimoli, chuqurlik] — robotlar o‘zaro o‘yinlarida tekshirilgan. */
const WEAK: [number, number, number, number][] = [
  [300, 340, 0.33, 1],
  [400, 270, 0.26, 1],
  [800, 135, 0.1, 2],
  [1200, 105, 0.05, 3],
  [1320, 90, 0.04, 3],
];

function weakness(elo: number) {
  const i = Math.max(1, WEAK.findIndex((w) => w[0] >= elo));
  const [a, b] = [WEAK[i - 1], WEAK[i]];
  const k = Math.min(1, Math.max(0, (elo - a[0]) / (b[0] - a[0])));
  const mix = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * k;
  return { temperature: mix(1), blunder: mix(2), depth: Math.round(mix(3)) };
}

export function botPlan(elo: number): BotPlan {
  if (elo >= ENGINE_MIN) return { uciElo: Math.min(3190, elo), go: "go movetime 250", multiPv: 1 };
  return { uciElo: null, go: `go depth ${weakness(elo).depth}`, multiPv: 16 };
}

/** Kuchsiz robot yurishi: yaxshi yurishlar ko‘proq, yomonlari kamroq tanlanadi; ba’zan o‘ylamasdan yuradi. */
export function pickWeak(lines: Line[], legal: string[], elo: number, random: () => number = Math.random): string {
  const w = weakness(elo);
  if (!lines.length || random() < w.blunder) return legal[Math.floor(random() * legal.length)];
  const top = Math.max(...lines.map((l) => l.score));
  // Bir yurishda mot — hatto boshlovchi ham ko‘pincha ko‘radi
  const weights = lines.map((l) => Math.exp(-Math.min(2000, top - l.score) / w.temperature));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (const [i, x] of weights.entries()) {
    r -= x;
    if (r <= 0) return lines[i].move;
  }
  return lines[0].move;
}

/** Robot "o‘ylash" vaqti (ms): vaqt turi, qolgan vaqt va o‘yin bosqichiga qarab, odamnikiga o‘xshash. */
export function thinkMs(timeSec: number, leftMs: number, ply: number, random: () => number = Math.random): number {
  const [lo, hi] = timeSec >= 600 ? [1100, 3800] : timeSec >= 300 ? [900, 2800] : timeSec >= 180 ? [600, 1900] : [250, 900];
  const opening = ply < 8 ? 0.55 : 1;
  return Math.min((lo + (hi - lo) * random() ** 1.6) * opening, leftMs / 14);
}

/** `info ... multipv N score cp X ... pv m1 m2` qatorini o‘qiydi. */
export function parseInfo(line: string): { depth: number; multiPv: number; score: number; mate: number | null; pv: string[] } | null {
  const m = /^info depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+) (?!lowerbound|upperbound).*? pv (.+)$/.exec(line);
  if (!m) return null;
  const n = Number(m[4]);
  const mate = m[3] === "mate" ? n : null;
  return { depth: Number(m[1]), multiPv: Number(m[2]), mate, score: mate === null ? n : mate > 0 ? 10000 - mate : -10000 - mate, pv: m[5].trim().split(" ") };
}
