"use client";

import { toCyrillic } from "./translit";
import { VOICE_LINES, type VoiceKind, type VoiceLang } from "./voice-lines";

let current: HTMLAudioElement | null = null;
const last: Partial<Record<VoiceKind, number>> = {};

/**
 * Qahramon gapiradi: tasodifiy ibora (ketma-ket bir xil emas) va uning matni (gap pufagi uchun) qaytariladi.
 * Ovoz o‘chiq bo‘lsa ham matn qaytadi. Audio fayl topilmasa yoki brauzer ijro etmasa — jim qoladi.
 */
export function speak(kind: VoiceKind, locale: string, enabled: boolean, index?: number): string {
  const lang: VoiceLang = locale === "ru" ? "ru" : "uz";
  const lines = VOICE_LINES[lang][kind];
  let i = index ?? Math.floor(Math.random() * lines.length);
  if (index === undefined && lines.length > 1 && i === last[kind]) i = (i + 1) % lines.length;
  last[kind] = i;
  if (enabled && typeof window !== "undefined") {
    try {
      current?.pause();
      current = new Audio(`/voice/${lang}/${kind}-${i}.mp3`);
      void current.play().catch(() => {});
    } catch {}
  }
  return locale === "uz-cyrl" ? toCyrillic(lines[i]) : lines[i];
}

export function stopVoice() {
  current?.pause();
  current = null;
}
