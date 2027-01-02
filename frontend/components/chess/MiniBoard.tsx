import { memo } from "react";
import { boardImage } from "./Board";
import { Piece, type PieceCode } from "./Pieces";

const SQUARES = boardImage("green");
/** Kichik, faqat ko‘rish uchun doska (jonli o‘yinlar ro‘yxati). */
export const MiniBoard = memo(function MiniBoard({ fen, last, flip = false, className = "" }: { fen: string; last?: string; flip?: boolean; className?: string }) {
  const pieces: { code: PieceCode; x: number; y: number }[] = [];
  for (const [y, row] of fen.split(" ")[0].split("/").entries()) {
    let x = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) x += Number(ch);
      else pieces.push({ code: `${ch === ch.toLowerCase() ? "b" : "w"}${ch.toLowerCase()}` as PieceCode, x: x++, y });
    }
  }
  const pos = (x: number, y: number) => ({ left: `${(flip ? 7 - x : x) * 12.5}%`, top: `${(flip ? 7 - y : y) * 12.5}%` });
  const mark = (s: string) => pos("abcdefgh".indexOf(s[0]), 8 - Number(s[1]));
  return (
    <span aria-hidden className={`relative block aspect-square overflow-hidden rounded-[3%] bg-[#739552] ${className}`} style={{ backgroundImage: SQUARES, backgroundSize: "100% 100%" }}>
      {last && [last.slice(0, 2), last.slice(2, 4)].map((s) => <span key={s} className="absolute size-[12.5%] bg-[#ffff33]/50" style={mark(s)} />)}
      {pieces.map((p) => (
        <span key={`${p.x}${p.y}`} className="absolute size-[12.5%]" style={pos(p.x, p.y)}>
          <Piece code={p.code} className="size-full" />
        </span>
      ))}
    </span>
  );
});

/** Bitta dona rangli katak ustida — darslar belgisi. */
export function PieceTile({ code, className = "", dim }: { code: string; className?: string; dim?: boolean }) {
  return (
    <span aria-hidden className={`relative block shrink-0 overflow-hidden rounded-2xl ${dim ? "opacity-60 grayscale-[0.55]" : ""} ${code[0] === "w" ? "bg-[#739552]" : "bg-[#dfe2bd]"} ${className}`}>
      <Piece code={code as PieceCode} className="absolute inset-[7%]" />
    </span>
  );
}
