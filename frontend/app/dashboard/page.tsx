"use client";

import { useT } from "@/lib/i18n";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChessKnight, CircleCheckBig, Flame, Hand, Lock, Medal, NotebookPen, Paintbrush, Play, Rocket, Star, Swords, Target, Zap, type LucideIcon } from "lucide-react";
import { AppHeader, Alert, Card, Ico, btnClass } from "@/components/ui";
import { MascotView } from "@/components/MascotView";
import { SubjectBadge } from "@/components/SubjectBadge";
import { CHARACTER_BY_ID, rewardLook, SUBJECT_BY_ID, gradeLabel } from "@/lib/data";
import { api, type Progress } from "@/lib/api";
import { ParentCorner, ParentMessageModal, useChildExtras } from "@/components/ChildExtras";
import { useRequireUser } from "@/lib/auth";
import { AuthWall } from "@/components/AuthWall";

export default function Dashboard() {
  const t = useT();
  const user = useRequireUser();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const extras = useChildExtras();

  useEffect(() => {
    if (!user) return;
    api<Progress>("/api/progress")
      .then(setProgress)
      .catch((e) => setError(e.message));
  }, [user]);

  if (!user) return <AuthWall title="Bolangiz uchun shaxsiy sahifa" text="Ro‘yxatdan o‘tgach bu yerda qahramon, ball, kunlik seriya va oxirgi natijalar ko‘rinadi." />;
  const { mascot, grade, subject } = user.profile as { [K in keyof typeof user.profile]: NonNullable<(typeof user.profile)[K]> };
  const subj = SUBJECT_BY_ID[subject];
  const worn = user.child?.equipped ?? [];
  const child = user.child;
  const xpSpan = child ? child.levelCeilXp - child.levelFloorXp : 1;
  const xpPct = child ? Math.min(100, Math.round(((child.xp - child.levelFloorXp) / xpSpan) * 100)) : 0;
  const subjectStats = progress?.bySubject[subject];
  const statCards: { label: string; value: string | number; icon: LucideIcon; ink: string }[] = [
    { label: t("Jami ball"), value: progress?.totalPoints ?? "–", icon: Star, ink: "text-amber-500" },
    { label: t("To‘g‘ri javoblar"), value: progress?.totalCorrect ?? "–", icon: CircleCheckBig, ink: "text-emerald-600" },
    { label: t("Testlar"), value: progress?.quizzes ?? "–", icon: NotebookPen, ink: "text-violet-600" },
  ];

  return (
    <>
      <AppHeader />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_420px]">
        <div className="order-2 min-w-0 space-y-5 lg:order-1">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className="text-3xl font-black text-blue-950 sm:text-4xl">
              {t("Salom, {name}!", { name: user.name })} <Ico icon={Hand} className="text-amber-500" />
            </h1>
            <p className="mt-1 text-lg text-slate-600">{t("Bugun nimalarni o‘rganamiz?")}</p>
          </motion.div>
          {error && <Alert>{error}</Alert>}
          {extras.data && <ParentCorner data={extras.data} currentSubject={subject} />}
          {extras.data && extras.data.messages.length > 0 && <ParentMessageModal data={extras.data} onSeen={extras.reload} />}

          {child && (
            <Card className="p-4!">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold uppercase tracking-wide text-blue-600">{t("{n}-daraja", { n: child.level })}</p>
                  <p className="text-xl font-black text-blue-950">{t(child.levelTitle)}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-sm font-black">
                  <span className="rounded-full bg-amber-300 px-3 py-1 text-amber-950">
                    <Ico icon={Star} /> {t("{n} ball", { n: child.balance })}
                  </span>
                  <span className="rounded-full bg-orange-300 px-3 py-1 text-orange-950" title={t("Eng uzun seriya: {n} kun", { n: child.bestStreak })}>
                    <Ico icon={Flame} /> {t("{n} kunlik seriya", { n: child.streak })}
                  </span>
                  {progress?.dailyGoal && (
                    <span className={`rounded-full px-3 py-1 ${progress.dailyGoal.met ? "bg-emerald-100 text-emerald-800" : "bg-rose-200 text-rose-900"}`}>
                      <Ico icon={Target} /> {t("Bugun: {done}/{goal} test", { done: Math.min(progress.dailyGoal.done, progress.dailyGoal.goal), goal: progress.dailyGoal.goal })}
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-label={t("Keyingi darajagacha")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={xpPct}>
                  <motion.div className="h-full rounded-full bg-linear-to-r/oklch from-blue-500 to-(--accent-500)" initial={{ width: 0 }} animate={{ width: `${xpPct}%` }} />
                </div>
                <span className="text-sm font-bold text-slate-600">
                  {child.xp} / {child.levelCeilXp} XP
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/tasks" className={btnClass("soft")}>
                  <Ico icon={Zap} className="text-orange-500" /> {t("Kun savoli")}
                </Link>
              </div>
            </Card>
          )}

          <section className="rounded-3xl bg-linear-to-br/oklch from-blue-700 to-(--accent-700) p-5 text-white shadow-[0_12px_30px_-14px_rgb(19_41_29/0.6)] sm:p-6">
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
              <span className="rounded-full bg-white/20 px-3 py-1">{gradeLabel(t, grade)}</span>
              <span className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1">
                <SubjectBadge subject={subj.id} />
                {t(subj.title)}
              </span>
            </div>
            <h2 className="mt-3 text-2xl font-black text-amber-200 sm:text-3xl">{t("Bilimingni sinab ko‘r!")}</h2>
            <p className="mt-1 text-white/90">{t("5 bosqichli testlar, aralash test va sinov imtihoni — har bir to‘g‘ri javob uchun ball va mukofot")}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/tests"
                className="inline-flex min-h-12 items-center rounded-2xl bg-orange-600 px-6 text-lg font-extrabold text-white shadow-[0_5px_0_#9a3412] transition hover:bg-orange-500 active:translate-y-0.75 active:shadow-[0_2px_0_#9a3412]"
              >
                {subjectStats?.attempts ? t("Testlarni tanlash") : t("Testlarni ko‘rish")} <Ico icon={Play} className="ml-1.5 fill-current" />
              </Link>
              {!!subjectStats?.mistakesToReview && (
                <Link href="/quiz?mode=mistakes" className="inline-flex min-h-12 items-center rounded-2xl px-5 font-bold text-white ring-2 ring-white/50 hover:bg-white/10">
                  {t("Xatolar ustida ishlash")} ({subjectStats.mistakesToReview})
                </Link>
              )}
              <Link href="/onboarding?step=subject" className="inline-flex min-h-12 items-center rounded-2xl px-5 font-bold text-white ring-2 ring-white/50 hover:bg-white/10">
                {t("Boshqa fan tanlash")}
              </Link>
            </div>
          </section>

          {!user.profile.design && (
            <Link href="/onboarding?step=design" className="flex items-center gap-4 rounded-3xl bg-white p-4 ring-2 ring-violet-100 transition hover:ring-violet-300">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-violet-100 text-violet-800">
                <Paintbrush aria-hidden className="size-7" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-black text-blue-950">{t("Yangi: sayt rangini o‘zing tanla!")}</span>
                <span className="block text-sm font-semibold text-slate-600">{t("Sariq va qora, pushti va binafsha yoki o‘zing yasagan dizayn")}</span>
              </span>
            </Link>
          )}

          <Link href="/duel" className="flex items-center gap-4 rounded-3xl bg-white p-4 ring-2 ring-rose-100 transition hover:ring-rose-300">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-rose-100 text-rose-600">
              <Swords aria-hidden className="size-7" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-black text-blue-950">{t("Duel: boshqa bola bilan bellash!")}</span>
              <span className="block text-sm font-semibold text-slate-600">{t("60 soniya, bir xil savollar — kim ko‘proq to‘g‘ri javob beradi?")}</span>
            </span>
            <span className="hidden rounded-xl bg-rose-600 px-4 py-2 font-extrabold text-white sm:block">{t("O‘ynash")}</span>
          </Link>

          <Link href="/shaxmat" className="flex items-center gap-4 rounded-3xl bg-white p-4 ring-2 ring-amber-200 transition hover:ring-amber-400">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800">
              <ChessKnight aria-hidden className="size-7" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-black text-blue-950">{t("Shaxmat: o‘yna, o‘rgan, yut!")}</span>
              <span className="block text-sm font-semibold text-slate-600">{t("Onlayn raqib yoki robot, kun masalasi va noldan darslar")}</span>
            </span>
            <span className="hidden rounded-xl bg-amber-700 px-4 py-2 font-extrabold text-white sm:block">{t("O‘ynash")}</span>
          </Link>

          <div className="grid grid-cols-3 gap-3">
            {statCards.map((s, i) => (
              <div key={s.label} className={`rounded-3xl p-4 text-center shadow-[0_6px_0_var(--color-blue-100)] ring-2 ring-blue-100 ${i === 1 ? "bg-blue-50" : "bg-white"}`}>
                <s.icon aria-hidden strokeWidth={2.25} className={`mx-auto size-8 ${s.ink}`} />
                <div className="mt-1 text-3xl font-black text-blue-950">{s.value}</div>
                <div className="text-sm font-bold text-slate-600">{s.label}</div>
              </div>
            ))}
          </div>

          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xl font-black text-blue-950">{t("Oxirgi natijalar")}</h2>
              <Link href="/progress" className="text-sm font-bold text-blue-700 hover:underline">
                {t("Mening natijalarim →")}
              </Link>
            </div>
            {!progress ? (
              <p className="text-slate-400">{t("Yuklanmoqda…")}</p>
            ) : progress.recent.length === 0 ? (
              <div className="rounded-2xl bg-blue-50 p-5 text-center">
                <Rocket aria-hidden className="mx-auto size-9 text-blue-600" />
                <p className="font-bold text-blue-900">{t("Hali birorta test topshirmading.")}</p>
                <p className="text-sm text-slate-600">{t("Birinchi testni boshlab, {name}ga birinchi mukofotni yutib ber!", { name: t(CHARACTER_BY_ID[mascot].name) })}</p>
              </div>
            ) : (
              <ul className="divide-y divide-blue-50">
                {progress.recent.slice(0, 4).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                    <span className="flex items-center gap-2 font-bold text-slate-700">
                      <SubjectBadge subject={r.subject} />
                      {t(SUBJECT_BY_ID[r.subject].title)} · {gradeLabel(t, r.grade)}
                    </span>
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-black text-blue-700">
                      {r.score}/{r.maxScore}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 text-xl font-black text-blue-950">{t("Yangi yutuqlar")}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(progress?.achievements ?? []).map((a) => (
                <div key={a.id} className={`rounded-2xl p-3 ring-1 ${a.unlocked ? "bg-blue-50 ring-blue-200" : "bg-slate-50 ring-slate-100 opacity-60"}`}>
                  <div className="font-extrabold text-blue-900">
                    <Ico icon={a.unlocked ? Medal : Lock} className={a.unlocked ? "text-amber-500" : "text-slate-400"} /> {t(a.title)}
                  </div>
                  <div className="text-xs text-slate-500">{t(a.description)}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <aside className="order-1 min-w-0 lg:order-2">
          <div className="sticky top-24 rounded-4xl lg:top-6 bg-blue-50/90 p-4 shadow-[0_8px_0_var(--color-blue-100)] ring-2 ring-blue-100">
            <p className="sr-only">{t("Mening qahramonim")}</p>
            <MascotView id={mascot} mood={worn.length ? "wearing_rewards" : "idle"} equipped={worn} reaction={{ kind: "none", nonce: 0 }} className="h-72 sm:h-96" />
            <p className="mt-2 text-center text-2xl font-black text-blue-950">{t(CHARACTER_BY_ID[mascot].name)}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2 pb-2">
              {(progress?.rewards ?? []).length === 0 ? (
                <span className="text-sm text-slate-500">{t("Mukofotlar shu yerda to‘planadi")}</span>
              ) : (
                progress!.rewards.map((r) => (
                  <span key={r} className="rounded-full bg-white px-3 py-1 text-sm font-bold text-slate-700 ring-1 ring-blue-100">
                    <Ico icon={rewardLook(mascot, r).icon} className="text-blue-600" /> {t(rewardLook(mascot, r).title)}
                  </span>
                ))
              )}
            </div>
            <Link href="/profile" className={`${btnClass("ghost")} w-full`}>
              {t("Qahramonni almashtirish")}
            </Link>
          </div>
        </aside>
      </main>
    </>
  );
}
