"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CircleCheck, LockKeyhole, X } from "lucide-react";
import { AppHeader, PageLoader, btnClass } from "./ui";
import { rememberNext, useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";

/** Ro‘yxatdan o‘tgach nimalar ochilishi — mehmonga qisqacha. */
const PERKS = [
  "Testlar va darsliklar bo‘yicha mashqlar — har bir to‘g‘ri javob uchun ball",
  "Boshqa bolalar bilan duel, shaxmat va sinf reytingi",
  "Qahramon, mukofotlar va kunlik seriya",
  "Ota-ona kabineti: natijalar, vaqt chegarasi, Telegram hisobot",
];

function AuthButtons({ next, onNavigate }: { next: string; onNavigate?: () => void }) {
  const t = useT();
  const go = () => {
    rememberNext(next);
    onNavigate?.();
  };
  return (
    <div className="flex flex-wrap gap-3">
      <Link href="/register" onClick={go} className={btnClass("primary")}>
        {t("Bepul ro‘yxatdan o‘tish")}
      </Link>
      <Link href="/login" onClick={go} className={btnClass("secondary")}>
        {t("Kirish")}
      </Link>
    </div>
  );
}

function Perks() {
  const t = useT();
  return (
    <ul className="space-y-2 text-left">
      {PERKS.map((p) => (
        <li key={p} className="flex items-start gap-2 font-semibold text-slate-700">
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          {t(p)}
        </li>
      ))}
    </ul>
  );
}

/**
 * Shaxsiy sahifa mehmonga ochilganda: yuklanayotganda — aylana, mehmonga — ro‘yxatdan o‘tish taklifi
 * (sahifadan haydab chiqarilmaydi, menyu orqali saytni ko‘rishda davom etadi).
 */
export function AuthWall({ title, text }: { title?: string; text?: string }) {
  const t = useT();
  const { user, loading } = useAuth();
  const path = usePathname();
  if (loading || user) return <PageLoader />;
  return (
    <>
      <AppHeader />
      <main className="mx-auto grid w-full max-w-3xl flex-1 place-items-center px-4 py-10">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full rounded-3xl bg-white p-6 ring-2 ring-blue-100 sm:p-8">
          <span className="grid size-16 place-items-center rounded-2xl bg-blue-100 text-blue-700">
            <LockKeyhole aria-hidden className="size-8" />
          </span>
          <h1 className="mt-4 text-2xl font-black text-blue-950 sm:text-3xl">{t(title ?? "Bu bo‘lim uchun ro‘yxatdan o‘ting")}</h1>
          <p className="mt-2 font-semibold text-slate-600">{t(text ?? "Bola natijalari va yutuqlari saqlanishi uchun hisob kerak. Ro‘yxatdan o‘tish bepul va bir daqiqa oladi.")}</p>
          <div className="my-6">
            <Perks />
          </div>
          <AuthButtons next={path} />
          <p className="mt-5 text-sm font-semibold text-slate-500">
            {t("Hozircha faqat ko‘rib chiqmoqchimisiz?")}{" "}
            <Link href="/darsliklar" className="text-blue-700 underline">
              {t("Darsliklarni ko‘ring")}
            </Link>{" "}
            {t("yoki")}{" "}
            <Link href="/" className="text-blue-700 underline">
              {t("namunaviy savollarni yeching")}
            </Link>
            .
          </p>
        </motion.div>
      </main>
    </>
  );
}

/** Mehmon biror amal (mashq, duel...) boshlamoqchi bo‘lganda chiqadigan oyna. */
export function SignupPrompt({ open, onClose, reason }: { open: boolean; onClose: () => void; reason?: string }) {
  const t = useT();
  const path = usePathname();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="signup-title">
          <motion.button type="button" aria-label={t("Yopish")} onClick={onClose} className="absolute inset-0 bg-blue-950/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
          >
            <button type="button" onClick={onClose} aria-label={t("Yopish")} className="absolute right-3 top-3 grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-blue-50">
              <X aria-hidden className="size-5" />
            </button>
            <h2 id="signup-title" className="pr-10 text-2xl font-black text-blue-950">
              {t("Davom etish uchun ro‘yxatdan o‘ting")}
            </h2>
            <p className="mt-2 font-semibold text-slate-600">{t(reason ?? "Natijalar, ball va yutuqlar saqlanishi uchun hisob kerak. Bu bepul.")}</p>
            <div className="my-5">
              <Perks />
            </div>
            <AuthButtons next={path} onNavigate={onClose} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
