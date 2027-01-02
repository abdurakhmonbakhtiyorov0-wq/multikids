// Shaxmat darslarini tekshiradi: node scripts/check-lessons.mjs (Node 22+ .ts ni o‘zi o‘qiydi)
import { Chess } from "chess.js";
import { readFileSync } from "node:fs";
import { LESSONS } from "../lib/chess/lessons.ts";

const errors = [];
const u = (m) => m.from + m.to + (m.promotion ?? "");
const load = (fen) => new Chess(fen, { skipValidation: true });
for (const l of LESSONS)
  for (const [i, s] of l.steps.entries()) {
    const bad = (x) => errors.push(`${l.id}[${i}] ${x}`);
    for (const t of [s.text, s.hint, s.why, s.done]) if (t && (!t.uz || !t.ru)) bad("tarjima");
    if (s.kind === "quiz" && !s.options[s.right]) bad("javob");
    if (s.kind === "move") {
      const c = load(s.fen);
      if (/k/.test(s.fen) && /K/.test(s.fen)) try { new Chess(s.fen); } catch (e) { bad(e.message); }
      if (s.mate) {
        const mates = c.moves({ verbose: true }).filter((m) => m.san.endsWith("#")).map(u).sort();
        if (mates.join() !== [...s.line[0]].sort().join()) bad(`motlar: ${mates} / kutilgan: ${s.line[0]}`);
      }
      for (const [k, alts] of s.line.entries()) {
        const legal = c.moves({ verbose: true }).map(u);
        const ok = alts.filter((m) => legal.includes(m));
        if (k === 0 ? ok.length !== alts.length : !ok.length) bad(`qonuniy emas: ${alts} (${c.fen()})`);
        if (!ok.length) break;
        c.move({ from: ok[0].slice(0, 2), to: ok[0].slice(2, 4), promotion: ok[0][4] });
      }
      if (l.id === "tworooks" && !c.isCheckmate()) bad("mot emas");
    }
    if (s.kind === "stars") {
      // Eng qisqa yo‘l bor-yo‘qligi (kenglik bo‘yicha qidiruv)
      let level = [{ fen: s.fen, left: s.stars }];
      const seen = new Set();
      let n = 0, done = false;
      while (level.length && n < 9 && !done) {
        const next = [];
        for (const q of level) {
          if (!q.left.length) { done = true; break; }
          for (const m of load(q.fen.replace(/ [wb] /, " w ")).moves({ verbose: true }).filter((m) => m.piece === s.actor)) {
            const c = load(q.fen.replace(/ [wb] /, " w ")); c.move(u(m));
            const left = q.left.filter((x) => x !== m.to); const key = m.to + left + c.fen().split(" ")[0];
            if (seen.has(key)) continue; seen.add(key); next.push({ fen: c.fen(), left });
          }
        }
        if (!done) { level = next; n++; }
      }
      if (!done) bad("yulduzlarga yetib bo‘lmaydi");
    }
  }
const server = /LESSONS = \[([\s\S]*?)\]/.exec(readFileSync(new URL("../../backend/src/chessLearn.js", import.meta.url), "utf8"))[1].match(/"(\w+)"/g).map((x) => x.slice(1, -1));
if (server.join() !== LESSONS.map((l) => l.id).join()) errors.push("server ro‘yxati bilan mos emas");
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`OK: ${LESSONS.length} ta dars, ${LESSONS.reduce((a, l) => a + l.steps.length, 0)} ta qadam.`);
