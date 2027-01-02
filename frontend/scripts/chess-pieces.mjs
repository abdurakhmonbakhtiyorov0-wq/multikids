// Shaxmat donalari (tekis, 2D) — MultiKids uchun o‘zimiz chizgan shakllar. Ishga tushirish: node scripts/chess-pieces.mjs
// Natija: public/chess/pieces-2d.webp va pieces-2d-s.webp — 6 ta ustun (p n b r q k), 2 ta qator (oq, qora).
import sharp from "sharp";

const CELL = 256;
const base = `<rect x="20" y="79" width="60" height="12.5" rx="5"/>`;
const foot = `<path d="M39 64C39 72 35 77 27 80.5H73C65 77 61 72 61 64z"/>`;

/** shape — siluet, line — ichki chiziqlar, dot — to‘ldirilgan mayda qismlar. */
const PIECES = {
  p: {
    shape: `<circle cx="50" cy="33" r="15.5"/><rect x="34" y="45.5" width="32" height="8" rx="4"/><path d="M41 51C41 64 36 72 28 80H72C64 72 59 64 59 51z"/><rect x="23.5" y="77.5" width="53" height="14" rx="5.5"/>`,
    line: "",
  },
  n: {
    shape: `<path d="M41 10.5C43 15 46 17.5 50 18.5C71 23 80 44 77 81H29C28 65 44 59 47 46.5C42 50 37.5 50 34 53.5C30.5 58.5 26.5 62.5 21 59.5C15 56.5 13.5 51 17.5 45C22 38.5 24 34 26 28C27.5 23 31 20 35.5 18C37 15.5 38.5 12.5 41 10.5z"/>${base}`,
    line: `<path d="M57 27C67.5 34.5 70 49 69 70"/>`,
    dot: `<ellipse cx="36.5" cy="30.5" rx="3.1" ry="3.5"/><ellipse cx="21.5" cy="51.5" rx="1.7" ry="2.2" transform="rotate(25 21.5 51.5)"/>`,
  },
  b: {
    shape: `<circle cx="50" cy="14.5" r="6"/><path d="M50 18C37 27 30 38 30 47.5C30 57 38 61 50 61S70 57 70 47.5C70 38 63 27 50 18z"/><rect x="33.5" y="58.5" width="33" height="8" rx="4"/>${foot}${base}`,
    line: `<path d="M50 32V49M41.5 40.5H58.5"/>`,
  },
  r: {
    shape: `<path d="M24 17.5Q24 15 26.5 15H35Q37.5 15 37.5 17.5V23H43.5V17.5Q43.5 15 46 15H54Q56.5 15 56.5 17.5V23H62.5V17.5Q62.5 15 65 15H73.5Q76 15 76 17.5V34Q76 36 74.5 37.5L67 44H33L25.5 37.5Q24 36 24 34z"/><path d="M34.5 42H65.5L69 74H31z"/><rect x="26" y="70.5" width="48" height="10" rx="4"/><rect x="19" y="79" width="62" height="12.5" rx="5"/>`,
    line: `<path d="M35 44H65"/>`,
  },
  q: {
    shape: `<circle cx="13.5" cy="31" r="5.5"/><circle cx="31" cy="20" r="5.5"/><circle cx="50" cy="15.5" r="5.8"/><circle cx="69" cy="20" r="5.5"/><circle cx="86.5" cy="31" r="5.5"/><path d="M13.5 32L29 65H71L86.5 32L70 45L69 21L57.5 42L50 16L42.5 42L31 21L30 45z"/><rect x="26.5" y="61" width="47" height="9" rx="4.5"/><path d="M33 68C34 74 31 78 26 81H74C69 78 66 74 67 68z"/>${base}`,
    line: "",
  },
  k: {
    shape: `<path d="M46.3 6.5H53.7V12H59.5V19H53.7V29H46.3V19H40.5V12H46.3z"/><path d="M50 32C43 21.5 15.5 22 15.5 42C15.5 53 27 57.5 30 66H70C73 57.5 84.5 53 84.5 42C84.5 22 57 21.5 50 32z"/><rect x="26.5" y="61.5" width="47" height="9" rx="4.5"/><path d="M33 68C34 74 31 78 26 81H74C69 78 66 74 67 68z"/>${base}`,
    line: `<path d="M50 34V59"/>`,
  },
};

const COLORS = {
  w: { edge: "#4b4842", main: "#fbfaf6", shade: "#d3cfc4", line: "#aaa598", dot: "#4b4842" },
  b: { edge: "#1f1d1b", main: "#5d5955", shade: "#3f3b38", line: "#2b2826", dot: "#f1eee8" },
};

export function pieceSvg(color, kind) {
  const c = COLORS[color];
  const { shape, line, dot = "" } = PIECES[kind];
  const id = `${color}${kind}`;
  return `<clipPath id="c${id}">${shape}</clipPath>
    <g fill="${c.edge}" stroke="${c.edge}" stroke-width="5" stroke-linejoin="round">${shape}</g>
    <g fill="${c.shade}">${shape}</g>
    <g clip-path="url(#c${id})"><g transform="translate(-4.5 -1.5)" fill="${c.main}" stroke="${c.main}" stroke-width="1">${shape}</g></g>
    <g fill="none" stroke="${c.line}" stroke-width="3.2" stroke-linecap="round">${line}</g>
    <g fill="${c.dot}">${dot}</g>`;
}

const cells = ["w", "b"].flatMap((c, y) => [..."pnbrqk"].map((k, x) => `<svg x="${x * 100}" y="${y * 100}" width="100" height="100" viewBox="0 0 100 100">${pieceSvg(c, k)}</svg>`));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CELL * 6}" height="${CELL * 2}" viewBox="0 0 600 200">${cells.join("")}</svg>`;
const { fileURLToPath } = await import("node:url");
// Katta — doska uchun, kichik — yurishlar ro‘yxati va olingan donalar uchun (kichraytirilganda qirrali bo‘lmasin)
for (const [name, cell] of [["pieces-2d", 192], ["pieces-2d-s", 64]]) {
  const info = await sharp(Buffer.from(svg), { density: 144 }).resize(cell * 6, cell * 2).webp({ quality: 92, alphaQuality: 100, effort: 6 }).toFile(fileURLToPath(new URL(`../public/chess/${name}.webp`, import.meta.url)));
  console.log(`${name}.webp: ${Math.round(info.size / 1024)} KB`);
}
