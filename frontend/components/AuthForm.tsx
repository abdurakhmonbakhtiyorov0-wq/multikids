"use client";

import { useT } from "@/lib/i18n";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { z } from "zod";
import { motion } from "framer-motion";
import {
  BookOpen,
  ChartColumn,
  PartyPopper,
  ShieldCheck,
  Swords,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { MascotAvatar } from "./MascotAvatar";
import { CHARACTER_BY_ID, type MascotId } from "@/lib/data";
import { Alert, Button, Card, Field, Ico, Logo } from "./ui";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { afterAuthPath, useAuth } from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().trim().email("Email manzilni to‘g‘ri kiriting"),
  password: z.string().min(1, "Parolni kiriting"),
});
const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Ism kamida 2 harfdan iborat bo‘lsin")
    .max(30, "Ism juda uzun"),
  email: z.string().trim().email("Email manzilni to‘g‘ri kiriting"),
  password: z.string().min(6, "Parol kamida 6 belgidan iborat bo‘lsin"),
  // Bola nomidan ota-ona rozilik beradi; tekshiruv onSubmit ichida.
  consent: z.string().optional(),
});

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const t = useT();
  const { login, register, user, loading } = useAuth();
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!loading && user && !busy) router.replace(afterAuthPath(user));
  }, [user, loading, busy, router]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const parsed = (mode === "login" ? loginSchema : registerSchema).safeParse(
      data,
    );
    const errs: Record<string, string> = {};
    if (!parsed.success)
      for (const i of parsed.error.issues)
        errs[String(i.path[0])] ??= t(i.message);
    if (mode === "register" && data.consent !== "on")
      errs.consent = t("Davom etish uchun ota-ona roziligi kerak");
    if (!parsed.success || Object.keys(errs).length) {
      setErrors(errs);
      return;
    }
    setErrors({});
    setServerError("");
    setBusy(true);
    try {
      const d = parsed.data as {
        name?: string;
        email: string;
        password: string;
      };
      const u =
        mode === "login"
          ? await login(d.email, d.password)
          : await register(d.name!, d.email, d.password, true);
      if (mode === "register") {
        setSuccess(true);
        await new Promise((r) => setTimeout(r, 900));
      }
      router.replace(afterAuthPath(u));
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : t("Xatolik yuz berdi"),
      );
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-8 tablet:max-w-6xl tablet:gap-2 tablet:py-2">
      {/* Yuqori qator: logotip (telefonda), saytni ko‘rish havolasi va til — panel va forma shu qator ostida yonma-yon */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="tablet:hidden">
          <Logo />
        </span>
        <Link
          href="/"
          className="order-last w-full text-sm font-bold text-blue-700 hover:underline tablet:order-none tablet:w-auto"
        >
          ← {t("Saytni ro‘yxatdan o‘tmasdan ko‘rish")}
        </Link>
        <LanguageSwitcher />
      </div>
      <div className="grid gap-8 tablet:grid-cols-[minmax(0,1fr)_min(50vw,32rem)] tablet:items-stretch tablet:gap-8">
        <AuthIntro mode={mode} />
        <div className="flex w-full flex-col">
          <motion.div
            className="flex flex-1 flex-col"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <Card className="flex flex-1 flex-col justify-center shadow-[0_10px_0_var(--color-blue-100),0_24px_48px_-24px_rgb(19_41_29/0.25)]">
              <h1 className="text-2xl font-black text-blue-950">
                {mode === "login"
                  ? t("Qaytganingdan xursandmiz!")
                  : t("Xush kelibsiz!")}
              </h1>
              <p className="mb-5 mt-1 text-slate-500 tablet:mb-3 tablet:mt-0">
                {mode === "login"
                  ? t("Hisobingizga kiring")
                  : t("Yangi hisob yarating — bu bir daqiqa oladi")}
              </p>
              {success ? (
                <Alert tone="info">
                  <Ico icon={PartyPopper} />{" "}
                  {t(
                    "Ro‘yxatdan muvaffaqiyatli o‘tdingiz! Endi qahramon tanlaymiz…",
                  )}
                </Alert>
              ) : (
                <form
                  onSubmit={onSubmit}
                  noValidate
                  className="space-y-4 tablet:space-y-3"
                >
                  {serverError && <Alert>{serverError}</Alert>}
                  {mode === "register" && (
                    <Field
                      label={t("Ismingiz")}
                      name="name"
                      autoComplete="nickname"
                      placeholder={t("Masalan: Aziz")}
                      error={errors.name}
                    />
                  )}
                  <Field
                    label={t("Email manzil")}
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder={t("ota-ona@email.uz")}
                    error={errors.email}
                  />
                  <Field
                    label={t("Parol")}
                    name="password"
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    error={errors.password}
                  />
                  {mode === "register" && (
                    <div>
                      <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          name="consent"
                          className="mt-1 h-5 w-5 shrink-0 accent-blue-600"
                          aria-invalid={!!errors.consent}
                        />
                        <span>
                          {t("Men bolaning ota-onasi (vasiysi)man va")}{" "}
                          <Link
                            href="/privacy"
                            target="_blank"
                            className="text-blue-700 underline"
                          >
                            {t("Maxfiylik siyosati")}
                          </Link>
                          {t("ga roziman.")}
                        </span>
                      </label>
                      {errors.consent && (
                        <p className="mt-1 text-sm font-semibold text-red-600">
                          <Ico icon={TriangleAlert} /> {errors.consent}
                        </p>
                      )}
                    </div>
                  )}
                  <Button type="submit" loading={busy} className="w-full">
                    {mode === "login" ? t("Kirish") : t("Ro‘yxatdan o‘tish")}
                  </Button>
                </form>
              )}
              <div className="mt-5 flex flex-col items-center gap-2 tablet:mt-4 text-sm font-semibold text-slate-600">
                {mode === "login" ? (
                  <>
                    <Link
                      href="/forgot"
                      className="text-blue-700 hover:underline"
                    >
                      {t("Parolni unutdingizmi?")}
                    </Link>
                    <span>
                      {t("Hisobingiz yo‘qmi?")}{" "}
                      <Link
                        href="/register"
                        className="text-blue-700 hover:underline"
                      >
                        {t("Ro‘yxatdan o‘ting")}
                      </Link>
                    </span>
                  </>
                ) : (
                  <span>
                    {t("Hisobingiz bormi?")}{" "}
                    <Link
                      href="/login"
                      className="text-blue-700 hover:underline"
                    >
                      {t("Kirish")}
                    </Link>
                  </span>
                )}
              </div>
            </Card>
          </motion.div>
        </div>
      </div>
    </main>
  );
}

const INTRO_HEROES: MascotId[] = [
  "kosmonavt",
  "bulutcha",
  "samarqandajdar",
  "malikatulki",
  "robodino",
];
const INTRO_POINTS: { icon: LucideIcon; text: string }[] = [
  {
    icon: BookOpen,
    text: "Maktab darsliklari va 5 bosqichli testlar — 6 ta fan",
  },
  { icon: Swords, text: "Boshqa bolalar bilan duel, shaxmat va sinf reytingi" },
  {
    icon: ChartColumn,
    text: "Har bir to‘g‘ri javob uchun ball, qahramonga mukofot",
  },
  {
    icon: ShieldCheck,
    text: "Ota-ona kabineti: natijalar, vaqt chegarasi, Telegram hisobot",
  },
];

/** Forma yonidagi tanishtiruv paneli: kompyuter, noutbuk va planshetda; telefonda ko‘rsatilmaydi. */
function AuthIntro({ mode }: { mode: "login" | "register" }) {
  const t = useT();
  return (
    <motion.section
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      className="relative hidden overflow-hidden rounded-[2rem] bg-gradient-to-br from-blue-600 to-blue-800 p-6 text-white xl:p-8 shadow-[0_24px_60px_-30px_rgb(19_41_29/0.6)] tablet:block"
    >
      <span
        aria-hidden
        className="absolute -right-16 -top-16 size-56 rounded-full bg-white/10"
      />
      <span
        aria-hidden
        className="absolute -bottom-20 -left-10 size-48 rounded-full bg-white/10"
      />
      <div className="relative flex h-full flex-col justify-between gap-4">
        <div className="flex items-center gap-2 text-2xl font-black">
          <span className="grid size-11 place-items-center rounded-2xl bg-[#ffffff] text-[#1f7a43]">
            {t("M")}
          </span>
          {t("MultiKids")}
        </div>
        <div>
          <h2 className="text-2xl font-black leading-tight xl:text-4xl">
            {mode === "login"
              ? t("Yana birga o‘qiymiz!")
              : t("O‘yin orqali o‘qish — bepul")}
          </h2>
          <p className="mt-2 text-lg font-semibold text-[#e3f4e8]">
            {t("1–4-sinf o‘quvchilari uchun")}
          </p>
        </div>
        <ul className="space-y-2 text-sm xl:space-y-3 xl:text-base">
          {INTRO_POINTS.map((p) => (
            <li key={p.text} className="flex items-start gap-3 font-bold">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15">
                <p.icon aria-hidden className="size-5" />
              </span>
              <span className="pt-1.5">{t(p.text)}</span>
            </li>
          ))}
        </ul>
        <div className="flex -space-x-3">
          {INTRO_HEROES.map((id) => (
            <span
              key={id}
              className="rounded-full bg-[#ffffff] p-1 ring-4 ring-[#1d6b3d]"
            >
              <MascotAvatar character={CHARACTER_BY_ID[id]} size={48} />
            </span>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
