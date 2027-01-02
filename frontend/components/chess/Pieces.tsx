// Tekis (2D) donalar: shakllari MultiKids uchun chizilgan — scripts/chess-pieces.mjs.
export type PieceCode = `${"w" | "b"}${"p" | "n" | "b" | "r" | "q" | "k"}`;

const ORDER = "pnbrqk";
export const PIECES_SRC = "/chess/pieces-2d.webp";
/** Hamma dona bitta kichik rasmda: brauzer uni faqat suradi, qayta chizmaydi — eski telefonda ham silliq. */
export function Piece({ code, className = "", small }: { code: PieceCode; className?: string; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={`block ${className}`}
      style={{ backgroundImage: `url(${small ? "/chess/pieces-2d-s.webp" : PIECES_SRC})`, backgroundSize: "600% 200%", backgroundPosition: `${ORDER.indexOf(code[1]) * 20}% ${code[0] === "w" ? 0 : 100}%` }}
    />
  );
}
