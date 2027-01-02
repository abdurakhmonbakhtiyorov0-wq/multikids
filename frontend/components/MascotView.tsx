"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { CHARACTER_BY_ID, rewardLook } from "@/lib/data";
import { useT } from "@/lib/i18n";
import { useWebGL } from "@/lib/webgl";
import type { MascotProps, Mood } from "./three/Mascot";
import { MascotAvatar } from "./MascotAvatar";
import { Ico } from "./ui";

const MascotScene = dynamic(() => import("./three/MascotScene"), {
  ssr: false,
  loading: () => <SceneLoading />,
});

function SceneLoading() {
  const t = useT();
  return (
    <div className="grid h-full place-items-center" role="status">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
      <span className="sr-only">{t("Qahramon yuklanmoqda…")}</span>
    </div>
  );
}

const MOOD_LABEL: Record<Mood, string> = {
  idle: "Xotirjam",
  thinking: "O‘ylayapti…",
  happy: "Xursand!",
  sad: "Biroz xafa",
  celebrating: "Bayram qilyapti!",
  wearing_rewards: "Mukofotlari bilan",
};

export function MascotView(props: MascotProps & { className?: string; compact?: boolean; hideLabel?: boolean; fps?: number }) {
  const t = useT();
  const webgl = useWebGL();
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    queueMicrotask(on);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Ekrandan chiqib ketganda 3D sahna chizishni to‘xtatadi (protsessor va batareyani tejaydi)
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const c = CHARACTER_BY_ID[props.id];
  return (
    <div ref={box} className={`relative ${props.className ?? ""}`} aria-label={`${t(c.name)}: ${t(MOOD_LABEL[props.mood])}`} role="img">
      {webgl === null ? (
        <SceneLoading />
      ) : webgl ? (
        <MascotScene {...props} reducedMotion={props.reducedMotion ?? reduced} paused={!visible} />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <MascotAvatar character={c} size={140} />
          <p className="text-sm text-slate-500">{t("3D ko‘rinish bu qurilmada ishlamaydi, lekin darslar to‘liq ishlaydi.")}</p>
          <p className="flex gap-2 text-2xl text-blue-700">
            {props.equipped.map((r) => (
              <Ico key={r} icon={rewardLook(props.id, r).icon} />
            ))}
          </p>
        </div>
      )}
      {!props.hideLabel && <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-blue-700 shadow-sm">
        {t(MOOD_LABEL[props.mood])}
      </span>}
    </div>
  );
}
