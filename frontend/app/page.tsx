"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, ChartColumn, ChessKnight, CircleCheck, CircleX, ClipboardList, RotateCcw, ShieldCheck, Sparkles, Swords, Trophy, type LucideIcon } from "lucide-react";
import { AppHeader, Ico, PageLoader, btnClass } from "@/components/ui";
import { nextStepFor, rememberNext, useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { SUBJECT_BY_ID, type Subject } from "@/lib/data";
import { useI18n, useT } from "@/lib/i18n";

type Sample = { id: string; subject: Subject; prompt: string; options: string[]; correctIndex: number; explanation: string | null };

const FEATURES: { icon: LucideIcon; title: string; text: string; href: string; tint: string }[] = [
  { icon: BookOpen, title: "Maktab darsliklari", text: "1–4-sinf darsliklarining har bir darsi bo‘yicha mashqlar. Ro‘yxatdan o‘tmasdan ko‘rib chiqing.", href: "/darsliklar", tint: "bg-sky-100 text-sky-700" },
  { icon: ClipboardList, title: "5 bosqichli testlar", text: "6 ta fan, osondan qiyinga. Har bir to‘g‘ri javob uchun ball va qahramonga mukofot.", href: "/tests", tint: "bg-violet-100 text-violet-700" },
  { icon: Swords, title: "Duel", text: "Boshqa bola bilan 60 soniyalik bellashuv: kim ko‘proq to‘g‘ri javob bersa — g‘olib. Reyting va unvonlar.", href: "/duel", tint: "bg-rose-100 text-rose-700" },
  { icon: ChessKnight, title: "Shaxmat", text: "Onlayn raqib yoki robot bilan o‘ynang, kun masalasini yeching, shaxmatni noldan o‘rganing.", href: "/shaxmat", tint: "bg-amber-100 text-amber-800" },
  { icon: ShieldCheck, title: "Ota-ona nazorati", text: "Natijalar, kuchsiz mavzular, kunlik vaqt chegarasi va Telegram orqali hisobot.", href: "/parent", tint: "bg-emerald-100 text-emerald-700" },
];

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace(nextStepFor(user));
  }, [user, loading, router]);

  if (loading || user) return <PageLoader />;
  return <Landing />;
}

function Landing() {
  const t = useT();
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-8">
        <section className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-extrabold text-amber-900">
              <Ico icon={Sparkles} /> {t("1–4-sinf o‘quvchilari uchun")}
            </p>
            <h1 className="mt-4 text-4xl font-black leading-tight text-blue-950 sm:text-5xl">{t("O‘yin orqali o‘qish: testlar, darsliklar, duel va shaxmat")}</h1>
            <p className="mt-4 max-w-xl text-lg font-semibold text-slate-600">
              {t("Matematika, ona tili, o‘qish, tabiiy fanlar, ingliz va rus tili. Bola savol yechadi, ball to‘playdi va qahramonini kiyintiradi; ota-ona esa natijalarni kuzatadi.")}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/register" className={btnClass("primary")}>
                {t("Bepul ro‘yxatdan o‘tish")}
              </Link>
              <a href="#sinab-koring" className={btnClass("secondary")}>
                {t("Ro‘yxatdan o‘tmasdan sinab ko‘rish")}
              </a>
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-500">
              {t("Hisobingiz bormi?")}{" "}
              <Link href="/login" className="text-blue-700 underline">
                {t("Kirish")}
              </Link>
            </p>
          </motion.div>
          <SampleQuiz />
        </section>

        <section aria-labelledby="features-title">
          <h2 id="features-title" className="text-2xl font-black text-blue-950">
            {t("Saytda nimalar bor")}
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {FEATURES.map((f, i) => (
              <Link key={f.href} href={f.href} className={`group rounded-3xl bg-white p-5 ring-2 ring-blue-100 transition hover:-translate-y-0.5 hover:ring-blue-300 ${i < 3 ? "lg:col-span-2" : "lg:col-span-3"} ${i === FEATURES.length - 1 ? "sm:col-span-2" : ""}`}>
                <span className={`grid size-12 place-items-center rounded-2xl ${f.tint}`}>
                  <f.icon aria-hidden className="size-6" />
                </span>
                <h3 className="mt-3 text-lg font-black text-blue-950">{t(f.title)}</h3>
                <p className="mt-1 text-sm font-semibold text-slate-600">{t(f.text)}</p>
                <span className="mt-3 inline-block text-sm font-extrabold text-blue-700 group-hover:underline">{t("Ko‘rish")} →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="grid gap-4 rounded-3xl bg-blue-600 p-6 text-white sm:grid-cols-[1fr_auto] sm:items-center sm:p-8">
          <div>
            <h2 className="text-2xl font-black">{t("Bir daqiqada boshlang")}</h2>
            <p className="mt-1 font-semibold text-blue-50">{t("Ro‘yxatdan o‘ting → qahramon, sinf va fanni tanlang → birinchi testni yeching. Hammasi bepul.")}</p>
          </div>
          <Link href="/register" className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-white px-6 font-extrabold text-blue-700 shadow-[0_5px_0_rgb(0_0_0/0.15)] hover:bg-blue-50">
            {t("Ro‘yxatdan o‘tish")}
          </Link>
        </section>
      </main>
    </>
  );
}

/** Ro‘yxatdan o‘tmasdan 5 ta savol: ball saqlanmaydi, javob shu yerda tekshiriladi. */
function SampleQuiz() {
  const t = useT();
  const { locale } = useI18n();
  const [grade, setGrade] = useState(1);
  const [items, setItems] = useState<Sample[] | null>(null);
  const [error, setError] = useState("");
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    api<{ questions: Sample[] }>(`/api/public/sample?grade=${grade}&locale=${locale === "ru" ? "ru" : "uz"}&r=${round}`)
      .then((r) => {
        if (!live) return;
        setItems(r.questions);
        setError("");
        setI(0);
        setPicked(null);
        setRight(0);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : t("Yuklab bo‘lmadi")));
    return () => {
      live = false;
    };
  }, [grade, round, locale, t]);
  const reload = (g = grade) => {
    setItems(null);
    setGrade(g);
    setRound((n) => n + 1);
  };

  const q = items?.[i];
  const done = !!items && i >= items.length;
  const choose = (k: number) => {
    if (picked !== null || !q) return;
    setPicked(k);
    if (k === q.correctIndex) setRight((n) => n + 1);
  };

  return (
    <motion.div id="sinab-koring" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="scroll-mt-24 rounded-3xl bg-white p-5 ring-2 ring-blue-100 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-black text-blue-950">{t("Sinab ko‘ring")}</h2>
        <div className="flex gap-1" role="radiogroup" aria-label={t("Sinf")}>
          {[1, 2, 3, 4].map((g) => (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={grade === g}
              onClick={() => reload(g)}
              className={`min-h-10 rounded-xl px-3 text-sm font-extrabold ${grade === g ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-800 hover:bg-blue-100"}`}
            >
              {t("{n}-sinf", { n: g })}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="mt-4 font-semibold text-red-600">{error}</p>}
      {!items && !error && <PageLoader />}
      {q && (
        <div className="mt-4">
          <p className="text-sm font-bold text-slate-500">
            {t("Savol {n} / {total}", { n: i + 1, total: items!.length })} · {t(SUBJECT_BY_ID[q.subject]?.title ?? "")}
          </p>
          <p className="mt-2 text-xl font-black text-blue-950">{q.prompt}</p>
          <div className="mt-4 grid gap-2">
            {q.options.map((o, k) => {
              const state = picked === null ? "idle" : k === q.correctIndex ? "right" : k === picked ? "wrong" : "dim";
              return (
                <button
                  key={k}
                  type="button"
                  disabled={picked !== null}
                  onClick={() => choose(k)}
                  className={`flex min-h-12 items-center gap-3 rounded-2xl px-4 py-2 text-left font-bold ring-2 transition ${
                    state === "right" ? "bg-emerald-50 text-emerald-900 ring-emerald-400" : state === "wrong" ? "bg-red-50 text-red-800 ring-red-300" : state === "dim" ? "bg-white text-slate-400 ring-slate-100" : "bg-white text-blue-950 ring-blue-100 hover:ring-blue-300"
                  }`}
                >
                  {state === "right" ? <CircleCheck aria-hidden className="size-5 shrink-0" /> : state === "wrong" ? <CircleX aria-hidden className="size-5 shrink-0" /> : <span className="grid size-5 shrink-0 place-items-center text-xs font-black text-blue-500">{"ABCD"[k]}</span>}
                  {o}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className={`font-extrabold ${picked === q.correctIndex ? "text-emerald-700" : "text-red-700"}`}>
                {picked === q.correctIndex ? t("To‘g‘ri!") : t("Noto‘g‘ri.")} {q.explanation && <span className="font-semibold text-slate-600">{q.explanation}</span>}
              </p>
              <button type="button" onClick={() => (setI((n) => n + 1), setPicked(null))} className={btnClass("primary")}>
                {i + 1 < items!.length ? t("Keyingi savol") : t("Natija")}
              </button>
            </div>
          )}
        </div>
      )}
      {done && (
        <div className="mt-5 text-center">
          <Trophy aria-hidden className="mx-auto size-12 text-amber-500" />
          <p className="mt-2 text-2xl font-black text-blue-950">{t("{n} / {total} to‘g‘ri!", { n: right, total: items!.length })}</p>
          <p className="mt-1 font-semibold text-slate-600">{t("Ro‘yxatdan o‘tsangiz, ball, mukofot va natijalar saqlanadi, duel va shaxmat ham ochiladi.")}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link href="/register" onClick={() => rememberNext("/tests")} className={btnClass("primary")}>
              <Ico icon={ChartColumn} /> {t("Natijani saqlash uchun ro‘yxatdan o‘tish")}
            </Link>
            <button type="button" onClick={() => reload()} className={btnClass("secondary")}>
              <Ico icon={RotateCcw} /> {t("Yana 5 ta savol")}
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
