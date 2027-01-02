"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, LockKeyhole, Play, Star } from "lucide-react";
import { SignupPrompt } from "@/components/AuthWall";
import { REST_CODES, RestScreen } from "@/components/ChildExtras";
import { boardImage, preloadBoard } from "@/components/chess/Board";
import { LessonPlayer } from "@/components/chess/LessonPlayer";
import { PieceTile } from "@/components/chess/MiniBoard";
import { PlayShell } from "@/components/chess/Stage";
import { MascotView } from "@/components/MascotView";
import { AppHeader, Alert, PageLoader } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth, useRequireUser } from "@/lib/auth";
import { LESSONS, UNITS } from "@/lib/chess/lessons";
import { useBi, useT } from "@/lib/i18n";

type Progress = { done: Record<string, number> };

export default function LearnPage() {
  const user = useRequireUser();
  const { loading, user: any } = useAuth();
  if (!user && (loading || any)) return <PageLoader />;
  return <Learn key={user?.child?.id ?? "guest"} />;
}

/** Mehmon ham o‘rganishi mumkin: birinchi bo‘lim ochiq, natija saqlanishi uchun ro‘yxatdan o‘tish taklif qilinadi. */
function Learn() {
  const t = useT();
  const bi = useBi(false);
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [done, setDone] = useState<Record<string, number> | null>(user ? null : {});
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [rest, setRest] = useState<{ code: string; message: string } | null>(null);
  const [signup, setSignup] = useState(false);
  const signedIn = !!user;

  useEffect(() => {
    preloadBoard();
    if (!signedIn) return;
    api<Progress>("/api/chess/lessons")
      .then((r) => setDone(r.done))
      .catch((e) => {
        setDone({});
        setError(e instanceof Error ? e.message : "");
      });
  }, [signedIn]);

  if (rest)
    return (
      <>
        <AppHeader />
        <RestScreen code={rest.code} message={rest.message} />
      </>
    );
  if (!done) return <PageLoader />;

  const count = Object.keys(done).length;
  const current = LESSONS.find((l) => !done[l.id]) ?? null;
  const mascot = user?.profile.mascot ?? "kitobdost";
  const index = LESSONS.findIndex((l) => l.id === open);

  if (index >= 0)
    return (
      <PlayShell>
        <LessonPlayer
          key={open}
          lesson={LESSONS[index]}
          number={index + 1}
          mascot={mascot}
          equipped={user?.child?.equipped}
          sound={user?.child?.soundEnabled ?? true}
          onFinish={async (stars) => {
            const id = LESSONS[index].id;
            setDone({ ...done, [id]: Math.max(stars, done[id] ?? 0) });
            if (!user) return null;
            try {
              const r = await api<Progress & { points: number }>(`/api/chess/lessons/${id}`, { method: "POST", body: { stars } });
              setDone(r.done);
              if (r.points) void refresh();
              return r.points;
            } catch (e) {
              if (e instanceof ApiError && e.code && REST_CODES.has(e.code)) setRest({ code: e.code, message: e.message });
              else setError(e instanceof Error ? e.message : "");
              return null;
            }
          }}
          onNext={index + 1 < LESSONS.length ? () => (!user && index + 1 >= UNITS[0].lessons.length ? (setOpen(null), setSignup(true)) : setOpen(LESSONS[index + 1].id)) : null}
          onExit={() => setOpen(null)}
          onPlay={() => router.push("/shaxmat")}
        />
      </PlayShell>
    );

  let n = 0;
  const pct = Math.round((count / LESSONS.length) * 100);
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-7 px-4 py-6">
        <Link href="/shaxmat" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl pr-3 font-extrabold text-blue-700 hover:underline">
          <ArrowLeft aria-hidden className="size-5" /> {t("Shaxmat")}
        </Link>
        {error && <Alert>{error}</Alert>}
        <section className="relative grid overflow-hidden rounded-[2rem] bg-[#2f4a20] text-[#fff] shadow-[0_18px_40px_-18px_rgb(0_0_0/0.7)] sm:grid-cols-[1fr_16rem]">
          <span aria-hidden className="absolute inset-0 opacity-30" style={{ backgroundImage: boardImage("green"), backgroundSize: "640px" }} />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-[#22381a] via-[#22381a]/85 to-transparent" />
          <div className="relative p-6 sm:p-8">
            <h1 className="text-3xl font-black sm:text-4xl">{t("Shaxmatni noldan o‘rganamiz")}</h1>
            <p className="mt-2 max-w-md text-lg font-semibold text-[#e9f2dc]">{t("Qisqa darslar: tushuntiraman, ko‘rsataman, keyin o‘zing bajarasan.")}</p>
            <div className="mt-5 flex items-center gap-3">
              <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-black/40 ring-1 ring-white/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("O‘tilgan darslar")}>
                <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" />
              </div>
              <span className="font-black tabular-nums">
                {count} / {LESSONS.length}
              </span>
            </div>
            <button type="button" onClick={() => setOpen((current ?? LESSONS[0]).id)} className="mt-6 inline-flex min-h-14 items-center gap-2.5 rounded-2xl bg-amber-400 px-6 text-xl font-black text-[#3a1d0f] shadow-[0_5px_0_#92600a] transition hover:bg-amber-300 active:translate-y-1 active:shadow-none">
              <Play aria-hidden className="size-6 fill-current" /> {count === 0 ? t("Birinchi darsni boshlash") : current ? t("Davom etish") : t("Boshidan takrorlash")}
            </button>
          </div>
          <div className="relative h-52 sm:h-auto">
            <div className="absolute inset-0">
              <MascotView id={mascot} mood="happy" equipped={user?.child?.equipped ?? []} reaction={{ kind: "none", nonce: 0 }} hideLabel fps={30} className="h-full" />
            </div>
          </div>
        </section>

        {UNITS.map((u, ui) => {
          const got = u.lessons.filter((l) => done[l.id]).length;
          return (
            <section key={u.title.uz} aria-labelledby={`unit-${ui}`}>
              <div className={`flex items-center gap-4 rounded-2xl bg-gradient-to-r px-5 py-3.5 text-[#fff] ${u.color}`}>
                <span className="text-4xl font-black leading-none opacity-80">{ui + 1}</span>
                <div className="min-w-0 flex-1 [text-shadow:0_1px_2px_rgb(0_0_0/0.3)]">
                  <h2 id={`unit-${ui}`} className="text-xl font-black leading-tight">
                    {bi(u.title)}
                  </h2>
                  <p className="text-sm font-bold">{bi(u.about)}</p>
                </div>
                <span className="rounded-full bg-black/25 px-3 py-1 text-sm font-black tabular-nums">
                  {got} / {u.lessons.length}
                </span>
              </div>
              <ol className="mt-3 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-4">
                {u.lessons.map((l) => {
                  n++;
                  const stars = done[l.id] ?? 0;
                  const now = l.id === current?.id;
                  const needAccount = !user && ui > 0;
                  const locked = !stars && !now && !needAccount;
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => (needAccount ? setSignup(true) : setOpen(l.id))}
                        aria-label={`${n}. ${bi(l.title)}${locked ? ` (${t("Yopiq")})` : ""}`}
                        className={`relative flex h-full w-full items-center gap-3.5 rounded-3xl bg-white p-3.5 text-left ring-2 transition lg:flex-col lg:items-start ${now ? "ring-4 ring-amber-400 shadow-[0_10px_24px_-12px_rgb(217_119_6/0.8)]" : stars ? "ring-emerald-300 hover:ring-emerald-500" : "ring-blue-100"} ${locked ? "" : "hover:-translate-y-0.5"}`}
                      >
                        <PieceTile code={l.piece} dim={locked || needAccount} className="size-16 lg:size-20" />
                        <span className="min-w-0 flex-1">
                          <span className={`block text-base font-black leading-tight ${locked ? "text-slate-500" : "text-blue-950"}`}>
                            {n}. {bi(l.title)}
                          </span>
                          <span className="mt-0.5 block text-sm font-semibold leading-snug text-slate-500">{bi(l.about)}</span>
                        </span>
                        <span className="shrink-0 lg:absolute lg:right-3.5 lg:top-3.5">
                          {stars ? (
                            <span className="flex" role="img" aria-label={t("{n} yulduz", { n: stars })}>
                              {[1, 2, 3].map((k) => (
                                <Star key={k} aria-hidden className={`size-5 ${k <= stars ? "fill-amber-400 text-amber-500" : "fill-slate-200 text-slate-300"}`} />
                              ))}
                            </span>
                          ) : now ? (
                            <span className="rounded-full bg-amber-400 px-2.5 py-1 text-xs font-black text-amber-950">{t("Shu yerdasan")}</span>
                          ) : (
                            <LockKeyhole aria-hidden className="size-5 text-slate-400" />
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </main>
      <SignupPrompt open={signup} onClose={() => setSignup(false)} reason="Keyingi darslar ochilishi va natijang saqlanishi uchun hisob kerak. Bu bepul." />
    </>
  );
}
