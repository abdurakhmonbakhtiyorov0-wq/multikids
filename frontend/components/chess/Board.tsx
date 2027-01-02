"use client";

import { memo, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Star, X } from "lucide-react";
import { Piece, PIECES_SRC, type PieceCode } from "./Pieces";
import { useT } from "@/lib/i18n";
import { holdStill, release } from "@/lib/quiet";

export type Color = "w" | "b";
export type Arrow = { from: string; to: string; color?: string };
type Placed = { id: number; code: PieceCode; square: string };

/** Doskalar: tekis, ikki rangli. `mark` — oxirgi yurish. */
export const BOARD_THEMES = {
  green: { light: "#ebecd0", dark: "#739552", mark: "#ffff33" },
  brown: { light: "#f0d9b5", dark: "#b58863", mark: "#ffe23d" },
  blue: { light: "#e8eef4", dark: "#5f8fb8", mark: "#5ce0ff" },
  purple: { light: "#efe9f7", dark: "#8d74b8", mark: "#ff9df5" },
  candy: { light: "#fdeef2", dark: "#e08aa8", mark: "#ffe45c" },
} as const;
/** Kataklar — bitta kichik SVG: rasm yuklanmaydi, har qanday ekranda chetlari aniq. */
export const boardImage = (theme: BoardTheme) => {
  const { light, dark } = BOARD_THEMES[theme];
  const squares = Array.from({ length: 8 }, (_, y) => Array.from({ length: 4 }, (_, i) => `M${i * 2 + 1 - (y % 2)} ${y}h1v1h-1z`).join("")).join("");
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><path fill="${light}" d="M0 0h8v8H0z"/><path fill="${dark}" d="${squares}"/></svg>`)}")`;
};
/** Donalar rasmini oldindan yuklash: o‘yin ochilganda doska darhol tayyor bo‘ladi. */
export function preloadBoard() {
  new Image().src = PIECES_SRC;
}
export type BoardTheme = keyof typeof BOARD_THEMES;

const FILES = "abcdefgh";
const PROMO = ["q", "n", "r", "b"] as const;

/** FEN → donalar; o‘tgan holatdagi donalar o‘z ID sini saqlaydi — yurish silliq siljib ko‘rinadi. */
function place(fen: string, prev: Placed[]): Placed[] {
  const want: { code: PieceCode; square: string }[] = [];
  fen
    .split(" ")[0]
    .split("/")
    .forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch);
        else want.push({ code: `${ch === ch.toLowerCase() ? "b" : "w"}${ch.toLowerCase()}` as PieceCode, square: `${FILES[f++]}${8 - r}` });
      }
    });
  const pool = new Set(prev);
  const out: Placed[] = [];
  const moved: typeof want = [];
  for (const w of want) {
    const same = [...pool].find((p) => p.square === w.square && p.code === w.code);
    if (same) {
      pool.delete(same);
      out.push(same);
    } else moved.push(w);
  }
  let id = Math.max(0, ...prev.map((p) => p.id));
  for (const w of moved) {
    const from = [...pool].find((p) => p.code === w.code);
    if (from) pool.delete(from);
    out.push({ id: from?.id ?? ++id, ...w });
  }
  return out.sort((a, b) => a.id - b.id);
}

const PieceView = memo(function PieceView({ code, square, x, y, grab }: { code: PieceCode; square: string; x: number; y: number; grab: boolean }) {
  return (
    <span
      data-piece={code}
      data-square={square}
      className={`absolute left-0 top-0 size-[12.5%] transition-transform duration-200 ease-out ${grab ? "cursor-grab" : ""}`}
      style={{ transform: `translate(${x * 100}%, ${y * 100}%)`, zIndex: 2 + y }}
    >
      <Piece code={code} className="size-full" />
    </span>
  );
});

/** Sudralayotgan dona: React holatida emas, to‘g‘ridan-to‘g‘ri DOM da suriladi (kadrga bitta transform). */
type Drag = { from: string; el: HTMLElement; rect: DOMRect; x: number; y: number; home: string; z: string; moved: boolean; wasSelected: boolean; frame: number };

export type BoardProps = {
  fen: string;
  orientation: Color;
  theme: BoardTheme;
  /** Qaysi rangdagi donalarni yurgizish mumkin (null — faqat tomosha). */
  movable: Color | null;
  /** Shu katakdan qonuniy yurishlar (navbat mening rangimda bo‘lsa). */
  targets: (square: string) => { to: string; capture: boolean; promotion: boolean }[];
  /** Hozir navbat boshqa tomonda: yurish oldindan belgilab qo‘yiladi. */
  premoving: boolean;
  premove: { from: string; to: string } | null;
  onPremove: (m: { from: string; to: string } | null) => void;
  onMove: (from: string, to: string, promotion?: string) => void;
  lastMove: { from: string; to: string } | null;
  check: string | null;
  arrows?: Arrow[];
  /** Tahlil: oxirgi yurish katagidagi belgi (a’lo, xato...). */
  badge?: { square: string; node: ReactNode } | null;
  /** Darslar: yoritilgan kataklar, yig‘iladigan yulduzlar, istalgan katakni bosish. */
  marks?: string[];
  stars?: string[];
  onSquare?: (square: string) => void;
  label: string;
};

export function Board({ fen, orientation, theme, movable, targets, premoving, premove, onPremove, onMove, lastMove, check, arrows = [], badge, marks = [], stars = [], onSquare, label }: BoardProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const [state, setState] = useState(() => ({ fen, pieces: place(fen, []) }));
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const overRef = useRef<HTMLSpanElement>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<Arrow[]>([]);
  const [draft, setDraft] = useState<string | null>(null);
  if (state.fen !== fen) {
    setState({ fen, pieces: place(fen, state.pieces) });
    setSelected(null);
    setPromo(null);
    setDrawn([]);
  }
  const c = BOARD_THEMES[theme];
  const flip = orientation === "b";
  const at = (square: string) => state.pieces.find((p) => p.square === square);
  const xy = (square: string) => {
    const f = FILES.indexOf(square[0]);
    const r = Number(square[1]) - 1;
    return flip ? { x: 7 - f, y: r } : { x: f, y: 7 - r };
  };
  const squareAt = (e: { clientX: number; clientY: number }) => {
    const b = root.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - b.left) / b.width) * 8);
    const y = Math.floor(((e.clientY - b.top) / b.height) * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return flip ? `${FILES[7 - x]}${y + 1}` : `${FILES[x]}${8 - y}`;
  };
  const mine = (square: string) => movable !== null && at(square)?.code[0] === movable;
  const active = selected;
  const hints = useMemo(() => (active && !premoving ? targets(active) : []), [active, premoving, targets]);

  /** true — dona yangi katakka o‘tdi (joyiga qaytarish shart emas). */
  function attempt(from: string, to: string): boolean {
    if (from === to) return false;
    setSelected(null);
    if (premoving) {
      onPremove({ from, to });
      return false;
    }
    const hit = targets(from).find((x) => x.to === to);
    if (!hit) return false;
    if (hit.promotion) {
      setPromo({ from, to });
      return false;
    }
    onMove(from, to);
    return true;
  }

  function tap(square: string) {
    if (onSquare) return onSquare(square);
    if (selected && selected !== square && !mine(square)) attempt(selected, square);
    else if (selected === square) setSelected(null);
    else if (mine(square)) setSelected(square);
    else {
      setSelected(null);
      if (premove) onPremove(null);
    }
  }

  const down = (e: PointerEvent) => {
    const square = squareAt(e);
    if (!square || promo) return;
    if (e.button === 2) {
      setDraft(square);
      return;
    }
    if (e.button !== 0) return;
    setDrawn([]);
    if (onSquare) return onSquare(square);
    if (!mine(square)) return tap(square);
    const el = root.current!.querySelector<HTMLElement>(`[data-square="${square}"]`);
    if (!el) return;
    root.current!.setPointerCapture(e.pointerId);
    drag.current = { from: square, el, rect: root.current!.getBoundingClientRect(), x: e.clientX, y: e.clientY, home: el.style.transform, z: el.style.zIndex, moved: false, wasSelected: selected === square, frame: 0 };
    holdStill();
    setSelected(square);
  };
  const paint = () => {
    const d = drag.current;
    if (!d) return;
    d.frame = 0;
    d.el.style.transform = `translate(${((d.x - d.rect.left) / d.rect.width) * 800 - 50}%, ${((d.y - d.rect.top) / d.rect.height) * 800 - 62}%) scale(1.18)`;
    const s = squareAt({ clientX: d.x, clientY: d.y });
    const o = overRef.current;
    if (!o) return;
    o.style.opacity = s ? "1" : "0";
    if (s) o.style.transform = `translate(${xy(s).x * 100}%, ${xy(s).y * 100}%)`;
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.moved) {
      if (squareAt(e) === d.from) return;
      d.moved = true;
      d.el.style.transition = "none";
      d.el.style.zIndex = "40";
      // Alohida qatlam: faqat shu dona suriladi, doska qayta bo‘yalmaydi
      d.el.style.willChange = "transform";
      if (overRef.current) overRef.current.style.willChange = "transform";
    }
    if (!d.frame) d.frame = requestAnimationFrame(paint);
  };
  /** Sudrash tugadi: dona yo yangi katakka o‘tirdi (kept), yo joyiga silliq qaytadi. */
  const settle = (kept: boolean) => {
    const d = drag.current;
    drag.current = null;
    release();
    if (!d) return;
    cancelAnimationFrame(d.frame);
    d.el.style.transition = "";
    d.el.style.zIndex = d.z;
    d.el.style.willChange = "";
    if (!kept && d.moved) d.el.style.transform = d.home;
    if (overRef.current) {
      overRef.current.style.opacity = "0";
      overRef.current.style.willChange = "";
    }
  };
  const up = (e: PointerEvent) => {
    const square = squareAt(e);
    if (e.button === 2 && draft) {
      // O‘ng tugma: o‘zi uchun strelka yoki katakni belgilash
      if (square) {
        const same = drawn.findIndex((a) => a.from === draft && a.to === square);
        setDrawn(same >= 0 ? drawn.filter((_, i) => i !== same) : [...drawn, { from: draft, to: square, color: "#f59e0b" }]);
      }
      setDraft(null);
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.moved) settle(!!square && attempt(d.from, square));
    else {
      settle(false);
      if (d.wasSelected) setSelected(null);
    }
  };

  const keys = (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (d && cursor) {
      e.preventDefault();
      e.stopPropagation();
      const s = flip ? -1 : 1;
      const f = Math.min(7, Math.max(0, FILES.indexOf(cursor[0]) + d[0] * s));
      const r = Math.min(8, Math.max(1, Number(cursor[1]) + d[1] * s));
      setCursor(`${FILES[f]}${r}`);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (cursor) tap(cursor);
      else setCursor(orientation === "w" ? "e2" : "e7");
    } else if (e.key === "Escape") {
      setSelected(null);
      onPremove(null);
      setCursor(null);
    }
  };

  const cell = (square: string): CSSProperties => {
    const { x, y } = xy(square);
    return { left: `${x * 12.5}%`, top: `${y * 12.5}%`, width: "12.5%", height: "12.5%" };
  };

  return (
    <div
      ref={root}
      role="application"
      aria-label={label}
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => settle(false)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={keys}
      onBlur={() => setCursor(null)}
      data-testid="chess-board"
      data-fen={fen}
      className="relative aspect-square w-full touch-none select-none overflow-hidden rounded-[0.8%] shadow-[0_6px_18px_-8px_rgb(0_0_0/0.5)] outline-none"
      style={{ backgroundColor: c.dark, backgroundImage: boardImage(theme), backgroundSize: "100% 100%" }}
    >
      {/* Kataklar belgilari */}
      {lastMove && [lastMove.from, lastMove.to].map((s) => <span key={s} aria-hidden className="absolute" style={{ ...cell(s), background: c.mark, opacity: 0.5 }} />)}
      {premove && [premove.from, premove.to].map((s) => <span key={`p${s}`} aria-hidden className="absolute bg-rose-500/55" style={cell(s)} />)}
      {active && <span aria-hidden className="absolute" style={{ ...cell(active), background: c.mark, opacity: 0.55 }} />}
      {check && <span aria-hidden className="absolute" style={{ ...cell(check), background: "radial-gradient(circle, #ff1f1f 0%, #e7000099 45%, transparent 78%)" }} />}
      <span ref={overRef} aria-hidden className="absolute left-0 top-0 size-[12.5%] opacity-0 shadow-[inset_0_0_0_4px_rgb(255_255_255/0.8)]" />
      {cursor && <span aria-hidden className="absolute z-20 shadow-[inset_0_0_0_4px_#2563eb]" style={cell(cursor)} />}

      {marks.map((s) => (
        <span key={`m${s}`} aria-hidden data-mark={s} className="absolute animate-pulse bg-sky-400/60 shadow-[inset_0_0_0_3px_rgb(255_255_255/0.75)]" style={cell(s)} />
      ))}
      {stars.map((s) => (
        <span key={`s${s}`} aria-hidden data-star={s} className="pointer-events-none absolute z-[12] grid place-items-center" style={cell(s)}>
          <Star className={`${at(s) ? "absolute right-[2%] top-[2%] size-[38%]" : "size-[62%]"} animate-[pulse_1.6s_ease-in-out_infinite] fill-amber-300 text-amber-600 [filter:drop-shadow(0_2px_2px_rgb(0_0_0/0.45))]`} strokeWidth={1.5} />
        </span>
      ))}

      {/* Koordinatalar — katak burchagida */}
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} aria-hidden className="pointer-events-none text-[clamp(7px,1.9cqw,15px)] font-extrabold leading-none">
          <span className="absolute left-[0.45%]" style={{ top: `${i * 12.5 + 0.7}%`, color: i % 2 ? c.light : c.dark }}>
            {flip ? i + 1 : 8 - i}
          </span>
          <span className="absolute bottom-[0.35%]" style={{ right: `${(7 - i) * 12.5 + 0.4}%`, color: i % 2 ? c.dark : c.light }}>
            {FILES[flip ? 7 - i : i]}
          </span>
        </span>
      ))}

      {/* Yurish mumkin bo‘lgan kataklar */}
      {hints.map((h) => (
        <span key={h.to} aria-hidden data-target={h.to} className="pointer-events-none absolute z-[1] grid place-items-center" style={cell(h.to)}>
          <span className={h.capture ? "size-full rounded-full bg-[radial-gradient(closest-side,transparent_79%,rgb(0_0_0/0.22)_81%)]" : "size-[33%] rounded-full bg-black/20"} />
        </span>
      ))}

      {state.pieces.map((p) => (
        <PieceView key={p.id} code={p.code} square={p.square} {...xy(p.square)} grab={p.code[0] === movable} />
      ))}

      {badge && (
        <span aria-hidden className="pointer-events-none absolute z-[20]" style={cell(badge.square)}>
          <span className="absolute -right-[12%] -top-[12%] grid size-[46%] place-items-center">{badge.node}</span>
        </span>
      )}

      <svg aria-hidden viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 z-[15] size-full">
        {[...arrows, ...drawn].map((a) => {
          const p = xy(a.from);
          const q = xy(a.to);
          const color = a.color ?? "#16a34a";
          if (a.from === a.to) return <circle key={`o${a.from}`} cx={p.x + 0.5} cy={p.y + 0.5} r={0.44} fill="none" stroke={color} strokeWidth={0.08} opacity={0.85} />;
          const ang = Math.atan2(q.y - p.y, q.x - p.x);
          const len = Math.hypot(q.y - p.y, q.x - p.x);
          return (
            <path
              key={`${a.from}${a.to}${color}`}
              transform={`translate(${p.x + 0.5} ${p.y + 0.5}) rotate(${(ang * 180) / Math.PI})`}
              d={`M0.28 -0.1H${len - 0.38}V-0.28L${len} 0L${len - 0.38} 0.28V0.1H0.28z`}
              fill={color}
              opacity={0.82}
            />
          );
        })}
      </svg>

      {promo && (
        <div className="absolute inset-0 z-50 bg-black/35" onPointerDown={(e) => e.stopPropagation()}>
          <div role="dialog" aria-label={t("Piyodani nimaga aylantiramiz?")} className={`absolute flex w-[12.5%] overflow-hidden rounded-lg bg-white shadow-2xl ${xy(promo.to).y === 0 ? "top-0 flex-col" : "bottom-0 flex-col-reverse"}`} style={{ left: `${xy(promo.to).x * 12.5}%` }}>
            {PROMO.map((k) => (
              <button
                key={k}
                type="button"
                aria-label={t({ q: "Farzin", n: "Ot", r: "Ruh", b: "Fil" }[k])}
                onClick={() => {
                  setPromo(null);
                  onMove(promo.from, promo.to, k);
                }}
                className="!min-h-0 aspect-square w-full p-[6%] hover:bg-amber-100"
              >
                <Piece code={`${movable ?? "w"}${k}` as PieceCode} className="size-full" />
              </button>
            ))}
            <button type="button" aria-label={t("Bekor qilish")} onClick={() => setPromo(null)} className="!min-h-0 grid w-full place-items-center bg-slate-100 py-1 text-slate-600">
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
