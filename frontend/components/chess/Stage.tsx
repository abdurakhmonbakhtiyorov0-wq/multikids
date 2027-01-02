"use client";

import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MascotView } from "@/components/MascotView";
import { AppHeader } from "@/components/ui";
import type { Mood } from "@/components/three/Mascot";
import type { RewardId } from "@/lib/data";
import type { MascotId } from "@/lib/data";

/** O‘yin ekrani butun oynani egallaydi: sahifa surilmaydi, yon panel vaqtincha yig‘iladi, telefonda tepa menyu yashiriladi. */
export function PlayShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    const before = root.dataset.sidebar;
    root.dataset.sidebar = "collapsed";
    window.scrollTo({ top: 0 });
    return () => {
      if (before) root.dataset.sidebar = before;
      else delete root.dataset.sidebar;
    };
  }, []);
  return (
    <div className="flex h-dvh flex-col overflow-hidden [&>header]:hidden">
      <AppHeader />
      {children}
    </div>
  );
}

export type StageProps = {
  mascot: MascotId;
  equipped?: RewardId[];
  mood: Mood;
  cheer?: number;
  /** Qahramon gapi; `speechKey` o‘zgarsa pufak yangilanadi. */
  speech: ReactNode;
  speechKey: string;
  top?: ReactNode;
  bottom?: ReactNode;
  board: ReactNode;
  label: string;
  children: ReactNode;
};

/** Doska chapda, qahramon va boshqaruv o‘ngda (telefonda — pastda). Hammasi ekranga sig‘adi, sahifa surilmaydi. */
export function Stage({ mascot, equipped = [], mood, cheer = 0, speech, speechKey, top, bottom, board, label, children }: StageProps) {
  const bars = (top ? 1 : 0) + (bottom ? 1 : 0);
  return (
    <main
      className={`grid min-h-0 flex-1 gap-2 overflow-hidden p-2 wide:grid-cols-[minmax(0,1fr)_clamp(17.5rem,32%,26rem)] wide:grid-rows-1 wide:gap-4 wide:p-4 short:!gap-2 short:!p-2 ${
        bars ? "grid-rows-[minmax(0,min(100vw+5.5rem,72dvh))_minmax(12.5rem,1fr)]" : "grid-rows-[minmax(0,min(100vw-1rem,66dvh))_minmax(13rem,1fr)]"
      }`}
    >
      <section className={`grid min-h-0 min-w-0 place-items-center ${bars ? "[--bars:6rem] short:[--bars:4.5rem]" : "[--bars:0rem]"}`} style={{ containerType: "size" }} aria-label={label}>
        <div className="flex flex-col gap-1" style={{ width: "min(100cqw, 100cqh - var(--bars))" }}>
          {top}
          <div style={{ containerType: "inline-size" }}>{board}</div>
          {bottom}
        </div>
      </section>
      <aside className="flex min-h-0 min-w-0 flex-col gap-2 wide:gap-3 wide:rounded-3xl wide:bg-blue-50/80 wide:p-4 wide:ring-1 wide:ring-blue-100 short:!gap-1.5 short:!p-2">
        <div className="flex min-h-14 flex-1 items-center gap-2 wide:flex-col wide:items-stretch wide:gap-0 short:!flex-row short:!items-center">
          <div className="relative h-full w-20 shrink-0 sm:w-32 wide:min-h-0 wide:w-full wide:flex-1 wide:shrink short:!w-20 short:!flex-none">
            <MascotView id={mascot} mood={mood} equipped={equipped} reaction={cheer ? { kind: "celebrate", nonce: cheer } : { kind: "none", nonce: 0 }} compact hideLabel fps={24} className="absolute inset-0 h-full" />
          </div>
          <div className="min-w-0 flex-1 wide:flex-none short:!flex-1" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={speechKey}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                data-testid="chess-speech"
                className="max-h-full overflow-y-auto rounded-2xl bg-white px-3.5 py-2.5 text-[15px] font-bold leading-snug text-slate-800 shadow-sm ring-1 ring-blue-100 sm:text-lg wide:text-[17px] short:!py-1.5 short:!text-[13px]"
              >
                {speech}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        {children}
      </aside>
    </main>
  );
}
