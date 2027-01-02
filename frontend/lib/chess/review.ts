import type { Color } from "@/components/chess/Board";

// O‘yin tahlili: har bir yurish g‘alaba ehtimolini qanchaga o‘zgartirganiga qarab baholanadi.

export type Eval = { score: number; mate: number | null; best: string | null }; // score — oqlar uchun, santipiyoda
export type MoveClass = "book" | "best" | "excellent" | "good" | "inaccuracy" | "mistake" | "blunder";
export type ReviewedMove = { cls: MoveClass; accuracy: number; best: string | null };

/** Oqlarning g‘alaba ehtimoli, 0–100 (Lichess formulasi). */
export const winChance = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);

export function reviewMove(before: Eval, after: Eval, color: Color, played: string, book: boolean): ReviewedMove {
  const s = color === "w" ? 1 : -1;
  const loss = Math.max(0, (winChance(before.score) - winChance(after.score)) * s);
  const accuracy = Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  const cls: MoveClass = book ? "book" : played === before.best ? "best" : loss < 2 ? "excellent" : loss < 5 ? "good" : loss < 10 ? "inaccuracy" : loss < 20 ? "mistake" : "blunder";
  return { cls, accuracy: cls === "best" || cls === "book" ? 100 : accuracy, best: before.best };
}

export const average = (list: number[]) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null);

/** Mashhur boshlanishlar (debyutlar): yurishlar ketma-ketligi → nomi. Uzunroq mos kelgani tanlanadi. */
const OPENINGS: [string, string, string][] = [
  ["e4", "Shoh piyodasi debyuti", "Дебют королевской пешки"],
  ["e4 e5", "Ochiq o‘yin", "Открытый дебют"],
  ["e4 e5 Nf3", "Shoh oti debyuti", "Дебют королевского коня"],
  ["e4 e5 Nf3 Nc6 Bc4", "Italyan partiyasi", "Итальянская партия"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5", "Italyan partiyasi: sokin o‘yin", "Итальянская партия: тихая игра"],
  ["e4 e5 Nf3 Nc6 Bc4 Nf6", "Ikki ot himoyasi", "Защита двух коней"],
  ["e4 e5 Nf3 Nc6 Bb5", "Ispan partiyasi", "Испанская партия"],
  ["e4 e5 Nf3 Nc6 Bb5 a6", "Ispan partiyasi: Morfi himoyasi", "Испанская партия: защита Морфи"],
  ["e4 e5 Nf3 Nc6 d4", "Shotland partiyasi", "Шотландская партия"],
  ["e4 e5 Nf3 Nc6 Nc3 Nf6", "To‘rt ot debyuti", "Дебют четырёх коней"],
  ["e4 e5 Nf3 Nf6", "Rus partiyasi", "Русская партия"],
  ["e4 e5 Nf3 d6", "Filidor himoyasi", "Защита Филидора"],
  ["e4 e5 Nc3", "Vena partiyasi", "Венская партия"],
  ["e4 e5 f4", "Shoh gambiti", "Королевский гамбит"],
  ["e4 e5 Bc4", "Fil debyuti", "Дебют слона"],
  ["e4 e5 Qh5", "Farzin hujumi", "Атака ферзём"],
  ["e4 e5 d4", "Markaziy debyut", "Центральный дебют"],
  ["e4 c5", "Sitsiliya himoyasi", "Сицилианская защита"],
  ["e4 c5 Nf3", "Sitsiliya himoyasi", "Сицилианская защита"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6", "Sitsiliya himoyasi: Naydorf", "Сицилианская защита: Найдорф"],
  ["e4 e6", "Fransuz himoyasi", "Французская защита"],
  ["e4 e6 d4 d5", "Fransuz himoyasi", "Французская защита"],
  ["e4 c6", "Karo-Kann himoyasi", "Защита Каро-Канн"],
  ["e4 c6 d4 d5", "Karo-Kann himoyasi", "Защита Каро-Канн"],
  ["e4 d5", "Skandinav himoyasi", "Скандинавская защита"],
  ["e4 d5 exd5 Qxd5", "Skandinav himoyasi", "Скандинавская защита"],
  ["e4 Nf6", "Alyoxin himoyasi", "Защита Алехина"],
  ["e4 d6", "Pirts himoyasi", "Защита Пирца"],
  ["e4 g6", "Zamonaviy himoya", "Современная защита"],
  ["d4", "Farzin piyodasi debyuti", "Дебют ферзевой пешки"],
  ["d4 d5", "Yopiq o‘yin", "Закрытый дебют"],
  ["d4 d5 c4", "Farzin gambiti", "Ферзевый гамбит"],
  ["d4 d5 c4 e6", "Farzin gambiti: rad etilgan", "Отказанный ферзевый гамбит"],
  ["d4 d5 c4 dxc4", "Farzin gambiti: qabul qilingan", "Принятый ферзевый гамбит"],
  ["d4 d5 c4 c6", "Slavyan himoyasi", "Славянская защита"],
  ["d4 d5 Bf4", "London sistemasi", "Лондонская система"],
  ["d4 Nf6 Bf4", "London sistemasi", "Лондонская система"],
  ["d4 d5 Nf3 Nf6 Bf4", "London sistemasi", "Лондонская система"],
  ["d4 Nf6", "Hind himoyasi", "Индийская защита"],
  ["d4 Nf6 c4 g6", "Shoh hind himoyasi", "Староиндийская защита"],
  ["d4 Nf6 c4 e6 Nc3 Bb4", "Nimsovich himoyasi", "Защита Нимцовича"],
  ["d4 f5", "Golland himoyasi", "Голландская защита"],
  ["c4", "Ingliz debyuti", "Английское начало"],
  ["Nf3", "Reti debyuti", "Дебют Рети"],
  ["b3", "Larsen debyuti", "Дебют Ларсена"],
  ["f4", "Berd debyuti", "Дебют Бёрда"],
];

export function findOpening(sans: string[]): { uz: string; ru: string; plies: number } | null {
  const line = sans.slice(0, 12).map((s) => s.replace(/[+#]/g, ""));
  let hit: { uz: string; ru: string; plies: number } | null = null;
  for (const [seq, uz, ru] of OPENINGS) {
    const want = seq.split(" ");
    if (want.length <= line.length && want.length > (hit?.plies ?? 0) && want.every((m, i) => m === line[i])) hit = { uz, ru, plies: want.length };
  }
  return hit;
}
