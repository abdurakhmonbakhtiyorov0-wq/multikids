"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { motion } from "framer-motion";
import { Bot, ChessBishop, ChessKing, ChessKnight, ChessPawn, ChessQueen, Check, ChevronRight, Copy, Flame, Hash, History, Pencil, Play, Rocket, Timer, Trophy, Users, X, Zap, type LucideIcon } from "lucide-react";
import { AppHeader, Alert, Card, Ico, PageLoader, btnClass } from "@/components/ui";
import { SignupPrompt } from "@/components/AuthWall";
import { REST_CODES, RestScreen } from "@/components/ChildExtras";
import { MascotView } from "@/components/MascotView";
import { preloadBoard } from "@/components/chess/Board";
import { ChessAvatar, GameScreen } from "@/components/chess/GameScreen";
import { LiveGames } from "@/components/chess/LiveGames";
import { PieceTile } from "@/components/chess/MiniBoard";
import { PlayShell } from "@/components/chess/Stage";
import type { Game } from "@/components/chess/useChessGame";
import { api, ApiError, type User } from "@/lib/api";
import { useAuth, useRequireUser } from "@/lib/auth";
import { warmUp } from "@/lib/chess/engine";
import { useT } from "@/lib/i18n";

type Lobby = {
  player: { level: number; rating: number; bestRating: number; wins: number; losses: number; draws: number; streak: number; bestStreak: number } | null;
  active: string | null;
  online: number;
  puzzle: "new" | "open" | "solved" | "revealed";
  lessons: { done: number; total: number };
  rewards: { human: Record<string, number>; bot: Record<string, number>; left: number };
  history: { id: string; kind: Game["kind"]; timeSec: number; color: "w" | "b"; result: "win" | "loss" | "draw"; assisted: boolean; moves: number; ratingDelta: number; points: number; at: string; opponent: { name: string; mascot: string | null; rating: number } }[];
};

const LEVELS: { elo: number; title: string; note: string; icon: LucideIcon; cls: string }[] = [
  { elo: 400, title: "Boshlang‘ich", note: "Donalar qanday yurishini bilaman", icon: ChessPawn, cls: "from-lime-400 to-emerald-500" },
  { elo: 800, title: "O‘rta", note: "Oddiy tuzoqlarni ko‘raman", icon: ChessKnight, cls: "from-sky-400 to-blue-500" },
  { elo: 1200, title: "Kuchli", note: "Reja tuzib o‘ynayman", icon: ChessBishop, cls: "from-violet-400 to-purple-600" },
  { elo: 1600, title: "Professional", note: "Turnirlarda o‘ynaganman", icon: ChessQueen, cls: "from-amber-400 to-orange-600" },
  { elo: 2000, title: "Ultra", note: "Menga eng kuchli raqib kerak", icon: ChessKing, cls: "from-rose-500 to-red-700" },
];
const TIMES: { sec: number; title: string; note: string; icon: LucideIcon; cls: string }[] = [
  { sec: 600, title: "10 daqiqa", note: "Bemalol o‘ylab o‘ynash", icon: Timer, cls: "bg-emerald-500" },
  { sec: 300, title: "5 daqiqa", note: "Tezkor o‘yin", icon: Zap, cls: "bg-sky-500" },
  { sec: 180, title: "3 daqiqa", note: "Juda tez", icon: Flame, cls: "bg-amber-500" },
  { sec: 60, title: "1 daqiqa", note: "Chaqmoqdek", icon: Rocket, cls: "bg-rose-500" },
];
/** Shuncha soniyada haqiqiy raqib topilmasa — robot bilan boshlanadi. */
const SEARCH_SEC = 12;

export default function ChessPage() {
  const user = useRequireUser();
  const { loading } = useAuth();
  const guest = !loading && !user;
  if (!user && !guest) return <PageLoader />;
  return user ? <ChessHome key={user.child?.id} user={user} /> : <GuestIntro />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </>
  );
}
function Title() {
  const t = useT();
  return (
    <div>
      <h1 className="text-3xl font-black text-blue-950">
        <Ico icon={ChessKnight} className="text-blue-600" /> {t("Shaxmat")}
      </h1>
      <p className="mt-1 font-semibold text-slate-600">{t("Onlayn raqib yoki o‘z kuchingdagi robot bilan o‘yna, keyin o‘yinni tahlil qil.")}</p>
    </div>
  );
}

function GuestIntro() {
  const [open, setOpen] = useState(false);
  return (
    <Shell>
      <div className="space-y-6">
        <Title />
        <LevelPicker current={null} onPick={() => setOpen(true)} />
        <LearnCard done={0} total={LESSON_COUNT} />
      </div>
      <SignupPrompt open={open} onClose={() => setOpen(false)} reason="Shaxmat o‘ynash, reyting va o‘yinlar tarixi uchun hisob kerak. Bu bepul." />
    </Shell>
  );
}

const LESSON_COUNT = 27;
/** Noldan o‘rganish darslariga kirish. */
function LearnCard({ done, total }: { done: number; total: number }) {
  const t = useT();
  return (
    <Link href="/shaxmat/organish" className="group flex items-center gap-4 rounded-3xl bg-white p-4 ring-2 ring-blue-100 transition hover:-translate-y-0.5 hover:ring-blue-400">
      <PieceTile code="wn" className="size-20" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-black leading-tight text-blue-950">{t("Shaxmatni o‘rganish")}</span>
        <span className="mt-1 block text-sm font-semibold leading-snug text-slate-500">{done ? t("{a} / {b} dars o‘tildi", { a: done, b: total }) : t("Qahramoning noldan o‘rgatadi")}</span>
        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-blue-100">
          <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(done / total) * 100}%` }} />
        </span>
      </span>
      <ChevronRight aria-hidden className="size-6 shrink-0 text-blue-400 transition group-hover:translate-x-1" />
    </Link>
  );
}
function PuzzleCard({ status }: { status: Lobby["puzzle"] }) {
  const t = useT();
  const done = status === "solved";
  return (
    <Link href="/shaxmat/masala" className={`group flex items-center gap-4 rounded-3xl bg-white p-4 ring-2 transition hover:-translate-y-0.5 ${done ? "ring-emerald-300 hover:ring-emerald-500" : "ring-amber-300 hover:ring-amber-500"}`}>
      <PieceTile code="bq" className="size-20" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-black leading-tight text-blue-950">{t("Kun masalasi")}</span>
        <span className="mt-1 block text-sm font-semibold leading-snug text-slate-500">{done ? t("Bugungisi yechildi. Ertaga yangisi!") : status === "revealed" ? t("Yechimini ko‘rding. Ertaga yangisi!") : t("Darajangga mos, har kuni yangi")}</span>
        <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-black ${done ? "bg-emerald-100 text-emerald-800" : "bg-amber-300 text-amber-950"}`}>{done ? t("Yechildi") : status === "revealed" ? t("Yechim ko‘rsatildi") : t("+30 ballgacha")}</span>
      </span>
      <ChevronRight aria-hidden className="size-6 shrink-0 text-blue-400 transition group-hover:translate-x-1" />
    </Link>
  );
}

function LevelPicker({ current, busy, onPick, onCancel }: { current: number | null; busy?: boolean; onPick: (elo: number) => void; onCancel?: () => void }) {
  const t = useT();
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-blue-950">{t("Shaxmatni qanday o‘ynaysan?")}</h2>
          <p className="mt-1 font-semibold text-slate-600">{t("Darajangni tanla: raqiblar shu kuchda bo‘ladi. Yutgan sari reyting o‘sadi.")}</p>
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} aria-label={t("Yopish")} className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-blue-50">
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {LEVELS.map((l, i) => (
          <motion.button
            key={l.elo}
            type="button"
            disabled={busy}
            onClick={() => onPick(l.elo)}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.97 }}
            className={`flex items-center gap-4 rounded-3xl bg-gradient-to-br p-4 text-left text-white shadow-lg lg:flex-col lg:py-6 lg:text-center ${l.cls} ${current === l.elo ? "ring-4 ring-blue-950/50" : ""}`}
          >
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-black/15">
              <l.icon aria-hidden className="size-10" strokeWidth={1.9} />
            </span>
            <span className="min-w-0 [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]">
              <span className="block text-3xl font-black leading-none tabular-nums">{l.elo}</span>
              <span className="mt-1 block text-lg font-black leading-tight">{t(l.title)}</span>
              <span className="mt-1 block text-sm font-bold leading-snug">{t(l.note)}</span>
            </span>
          </motion.button>
        ))}
      </div>
    </Card>
  );
}

function ChessHome({ user }: { user: User }) {
  const t = useT();
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [choosing, setChoosing] = useState<"level" | "time" | "room" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rest, setRest] = useState<{ code: string; message: string } | null>(null);
  const [code, setCode] = useState("");

  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.code && REST_CODES.has(e.code)) setRest({ code: e.code, message: e.message });
      else setError(e instanceof Error ? e.message : t("Xatolik yuz berdi"));
    },
    [t],
  );
  useEffect(() => preloadBoard(), []);
  const load = useCallback(() => api<Lobby>("/api/chess").then(setLobby).catch(fail), [fail]);
  // Birinchi ochilishda davom etayotgan o‘yinga qaytamiz (sahifa yangilangan bo‘lishi mumkin)
  useEffect(() => {
    api<Lobby>("/api/chess")
      .then(async (l) => {
        if (l.active) setGame(await api<Game>(`/api/chess/${l.active}`));
        setLobby(l);
      })
      .catch(fail);
  }, [fail]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const start = (timeSec: number, bot = false) =>
    run(async () => {
      warmUp();
      setGame(await api<Game>("/api/chess/find", { method: "POST", body: { timeSec, bot } }));
      setChoosing(null);
    });
  const open = (id: string) => run(async () => setGame(await api<Game>(`/api/chess/${id}`)));
  const leave = (next: "time" | null) => {
    setGame(null);
    setChoosing(next);
    void load();
  };

  if (rest)
    return (
      <Shell>
        <RestScreen code={rest.code} message={rest.message} />
      </Shell>
    );
  if (game && game.status !== "waiting")
    return (
      <PlayShell>
        {error && <div className="p-2"><Alert>{error}</Alert></div>}
        <GameScreen key={game.id} user={user} initial={game} onExit={() => leave(null)} onNew={() => leave("time")} onRematch={(g) => start(g.timeSec, true)} />
      </PlayShell>
    );
  if (!lobby)
    return <Shell>{error ? <Alert>{error}</Alert> : <PageLoader />}</Shell>;

  const p = lobby.player;
  const level = p && [...LEVELS].reverse().find((l) => p.rating >= l.elo - 100);
  const LevelIcon = level?.icon ?? ChessPawn;
  if (game)
    return (
      <Shell>
        <Searching user={user} rating={p?.rating ?? 0} game={game} onGame={setGame} onCancel={() => { void api(`/api/chess/${game.id}/resign`, { method: "POST" }).catch(() => {}); leave(null); }} onBot={() => start(game.timeSec, true)} onLost={() => leave("time")} />
      </Shell>
    );

  return (
    <Shell>
      <div className="space-y-5">
        <Title />
        {error && <Alert>{error}</Alert>}
        {!p || choosing === "level" ? (
          <LevelPicker
            current={p?.level ?? null}
            busy={busy}
            onCancel={p ? () => setChoosing(null) : undefined}
            onPick={(elo) => run(async () => { setLobby(await api<Lobby>("/api/chess/level", { method: "PUT", body: { level: elo } })); setChoosing(null); })}
          />
        ) : choosing ? (
          <TimePicker room={choosing === "room"} busy={busy} onClose={() => setChoosing(null)} onPick={(sec) => (choosing === "room" ? run(async () => { warmUp(); setGame(await api<Game>("/api/chess/room", { method: "POST", body: { timeSec: sec } })); setChoosing(null); }) : start(sec))} />
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-5">
            <Card className="overflow-hidden !p-0">
              <div className="grid sm:grid-cols-[1fr_15rem]">
                <div className="p-5 sm:p-7">
                  <div className="flex items-center gap-4">
                    <span className={`grid size-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white ${level?.cls ?? LEVELS[0].cls}`}>
                      <LevelIcon aria-hidden className="size-10" strokeWidth={1.9} />
                    </span>
                    <div>
                      <p className="text-sm font-extrabold text-slate-500">{t("Reytingim (Elo)")}</p>
                      <p className="text-4xl font-black leading-none tabular-nums text-blue-950">{p.rating}</p>
                    </div>
                    <button type="button" onClick={() => setChoosing("level")} className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-extrabold text-blue-700 hover:bg-blue-50">
                      <Pencil aria-hidden className="size-4" /> {t("Darajani almashtirish")}
                    </button>
                  </div>
                  <dl className="mt-5 grid grid-cols-4 gap-2 text-center">
                    {[
                      [t("G‘alaba"), p.wins, "text-emerald-700"],
                      [t("Durang"), p.draws, "text-slate-600"],
                      [t("Mag‘lubiyat"), p.losses, "text-rose-700"],
                      [t("Eng yuqori"), p.bestRating, "text-amber-700"],
                    ].map(([label, v, cls]) => (
                      <div key={label} className="flex flex-col-reverse rounded-2xl bg-blue-50 px-1 py-2">
                        <dt className="text-[11px] font-bold text-slate-500 sm:text-xs">{label}</dt>
                        <dd className={`text-xl font-black tabular-nums ${cls}`}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => (lobby.active ? open(lobby.active) : setChoosing("time"))}
                    className="mt-5 flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-emerald-600 text-2xl font-black text-white shadow-[0_6px_0_#065f46] transition hover:bg-emerald-500 active:translate-y-1 active:shadow-[0_2px_0_#065f46] disabled:opacity-60"
                  >
                    <Play aria-hidden className="size-7 fill-current" /> {lobby.active ? t("O‘yinni davom ettirish") : t("O‘ynash")}
                  </button>
                  <p className="mt-3 text-center text-sm font-bold text-slate-500">
                    {lobby.online > 1 ? t("Hozir {n} kishi o‘ynayapti", { n: lobby.online }) : t("Raqib topilmasa, robot bilan o‘ynaysan")} · {t("G‘alaba: +{a} ball, robotni yutsang +{b}", { a: lobby.rewards.human.win, b: lobby.rewards.bot.win })}
                  </p>
                </div>
                <div className="relative hidden bg-gradient-to-b from-blue-100 to-blue-50 sm:block">
                  <div className="absolute inset-0">
                    <MascotView id={user.profile.mascot ?? "kitobdost"} mood="idle" equipped={user.child?.equipped ?? []} reaction={{ kind: "none", nonce: 0 }} hideLabel className="h-full" />
                  </div>
                </div>
              </div>
            </Card>

            <div className="grid gap-4 sm:grid-cols-2">
              <PuzzleCard status={lobby.puzzle} />
              <LearnCard {...lobby.lessons} />
            </div>

            <Card>
              <h2 className="text-xl font-black text-blue-950">
                <Ico icon={Users} className="text-blue-600" /> {t("Do‘st bilan")}
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => setChoosing("room")} className={btnClass("soft")}>
                  {t("Xona ochib, kod olish")}
                </button>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => { warmUp(); setGame(await api<Game>("/api/chess/join", { method: "POST", body: { code } })); });
                  }}
                >
                  <label className="relative min-w-0 flex-1">
                    <span className="sr-only">{t("Do‘st kodi")}</span>
                    <Hash aria-hidden className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-blue-400" />
                    <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" placeholder={t("Do‘st kodi")} className="h-12 w-full rounded-2xl border-2 border-blue-100 bg-blue-50/40 pl-10 pr-2 text-lg font-black tracking-widest outline-none placeholder:text-base placeholder:font-bold placeholder:tracking-normal focus:border-blue-500" />
                  </label>
                  <button type="submit" disabled={code.length !== 5 || busy} className={btnClass("primary")}>
                    {t("Kirish")}
                  </button>
                </form>
              </div>
            </Card>

            <Card>
              <h2 className="text-xl font-black text-blue-950">
                <Ico icon={History} className="text-blue-600" /> {t("Oxirgi o‘yinlar")}
              </h2>
              {lobby.history.length === 0 ? (
                <p className="mt-2 font-semibold text-slate-500">{t("Hali o‘yin yo‘q. Birinchi yurishni qil!")}</p>
              ) : (
                <ul className="mt-3 divide-y divide-blue-50 p-0">
                  {lobby.history.map((h) => (
                    <li key={h.id} className="list-none">
                      <button type="button" onClick={() => open(h.id)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-blue-50">
                        <span className={`grid size-8 shrink-0 place-items-center rounded-lg text-white ${h.result === "win" ? "bg-emerald-600" : h.result === "loss" ? "bg-rose-600" : "bg-slate-500"}`} aria-label={h.result === "win" ? t("G‘alaba") : h.result === "loss" ? t("Mag‘lubiyat") : t("Durang")}>
                          {h.result === "win" ? <Trophy aria-hidden className="size-4" /> : h.result === "loss" ? <X aria-hidden className="size-4" strokeWidth={3} /> : "="}
                        </span>
                        <ChessAvatar mascot={h.opponent.mascot} bot={h.kind === "bot"} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-extrabold text-blue-950">
                            {h.kind === "bot" ? t("Robot") : h.opponent.name} ({h.opponent.rating})
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            {t("{n} daqiqa", { n: h.timeSec / 60 })} · {t("{n} yurish", { n: h.moves })}
                          </span>
                        </span>
                        <span className={`font-black tabular-nums ${h.assisted ? "text-xs text-slate-400" : h.ratingDelta >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{h.assisted ? t("Mashq") : `${h.ratingDelta >= 0 ? "+" : ""}${h.ratingDelta}`}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <LiveGames />
          </div>
        )}
        {!p && <LearnCard {...lobby.lessons} />}
      </div>
    </Shell>
  );
}

function TimePicker({ room, busy, onPick, onClose }: { room: boolean; busy: boolean; onPick: (sec: number) => void; onClose: () => void }) {
  const t = useT();
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-blue-950">{t("Necha daqiqa o‘ynaymiz?")}</h2>
          <p className="mt-1 font-semibold text-slate-600">{room ? t("Tanlagach, do‘stingga aytadigan kod chiqadi.") : t("Har bir o‘yinchiga shuncha vaqt beriladi.")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("Yopish")} className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-blue-50">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TIMES.map((x) => (
          <motion.button
            key={x.sec}
            type="button"
            disabled={busy}
            onClick={() => onPick(x.sec)}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.97 }}
            className="flex flex-col items-center gap-2 rounded-3xl bg-white p-5 text-center shadow-[0_5px_0_var(--color-blue-100)] ring-2 ring-blue-100 hover:ring-blue-400 disabled:opacity-60"
          >
            <span className={`grid size-14 place-items-center rounded-full text-white ${x.cls}`}>
              <x.icon aria-hidden className="size-7" />
            </span>
            <span className="text-xl font-black text-blue-950">{t(x.title)}</span>
            <span className="text-sm font-bold text-slate-500">{t(x.note)}</span>
          </motion.button>
        ))}
      </div>
    </Card>
  );
}

function Searching({ user, rating, game, onGame, onCancel, onBot, onLost }: { user: User; rating: number; game: Game; onGame: (g: Game) => void; onCancel: () => void; onBot: () => void; onLost: () => void }) {
  const t = useT();
  const room = !!game.code;
  const [sec, setSec] = useState(0);
  const [copied, setCopied] = useState(false);
  const tick = useEffectEvent(async (n: number) => {
    setSec(n);
    if (!room && n === SEARCH_SEC) return onBot();
    if (!room && n > SEARCH_SEC) return;
    const g = await api<Game>(`/api/chess/${game.id}`).catch(() => null);
    if (g?.status === "cancelled") onLost();
    else if (g && g.status !== "waiting") onGame(g);
  });
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => void tick(++n), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <Card className="mx-auto max-w-xl text-center">
      <div className="flex items-center justify-center gap-5 py-4">
        <div>
          <ChessAvatar mascot={user.profile.mascot} size={84} />
          <p className="mt-2 font-extrabold text-blue-950">{user.name.split(" ")[0]}</p>
          <p className="text-sm font-bold text-slate-500">{rating}</p>
        </div>
        <span className="text-2xl font-black text-rose-500">VS</span>
        <div>
          <span className="relative grid size-[84px] place-items-center">
            <motion.span aria-hidden animate={{ scale: [1, 1.5], opacity: [0.5, 0] }} transition={{ repeat: Infinity, duration: 1.4 }} className="absolute inset-0 rounded-full bg-blue-300" />
            <motion.span aria-hidden animate={{ rotate: [-12, 12, -12] }} transition={{ repeat: Infinity, duration: 1.6 }} className="relative grid size-full place-items-center rounded-full bg-blue-600 text-white">
              <ChessKnight className="size-11" strokeWidth={1.9} />
            </motion.span>
          </span>
          <p className="mt-2 font-extrabold text-blue-950">?</p>
          <p className="text-sm font-bold text-slate-500">{t("{n} daqiqa", { n: game.timeSec / 60 })}</p>
        </div>
      </div>
      {room ? (
        <>
          <h2 className="text-xl font-black text-blue-950">{t("Do‘stingga shu kodni ayt")}</h2>
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(game.code ?? "").then(() => setCopied(true))}
            aria-label={t("Kodni nusxalash")}
            className="mx-auto mt-3 flex items-center gap-3 rounded-2xl bg-blue-50 px-6 py-3 text-4xl font-black tracking-[0.25em] text-blue-950 ring-2 ring-blue-200"
          >
            {game.code} {copied ? <Check aria-hidden className="size-6 text-emerald-600" /> : <Copy aria-hidden className="size-6 text-blue-500" />}
          </button>
          <p className="mt-3 font-semibold text-slate-600">{t("U «Shaxmat» bo‘limida kodni yozsa, o‘yin o‘zi boshlanadi.")}</p>
        </>
      ) : (
        <>
          <h2 role="status" className="text-xl font-black text-blue-950">
            {t("Raqib qidirilmoqda…")}
          </h2>
          <p className="mt-1 font-semibold text-slate-600">{t("Hech kim topilmasa, {n} soniyadan keyin robot bilan boshlaymiz.", { n: Math.max(0, SEARCH_SEC - sec) })}</p>
          <div className="mx-auto mt-4 h-2 max-w-xs overflow-hidden rounded-full bg-blue-100">
            <div className="h-full rounded-full bg-blue-600 transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, (sec / SEARCH_SEC) * 100)}%` }} />
          </div>
        </>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {!room && (
          <button type="button" onClick={onBot} className={btnClass("primary")}>
            <Ico icon={Bot} /> {t("Robot bilan hoziroq")}
          </button>
        )}
        <button type="button" onClick={onCancel} className={btnClass("secondary")}>
          {t("Bekor qilish")}
        </button>
      </div>
    </Card>
  );
}
