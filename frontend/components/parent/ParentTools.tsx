"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowDownRight, BellRing, ExternalLink, Send, ShieldCheck, Unplug, ArrowUpRight, CalendarClock, Check, Clock, FileDown, Gift, History, Laptop, Mail, MessageCircleHeart, Minus,
  Monitor, Smartphone, Sparkles, Tablet, Target, Trash2, TrendingDown, Trophy, Users,
} from "lucide-react";
import { Alert, Button, Card, Ico } from "@/components/ui";
import { api, ApiError, childStore, isPending, waitApproval, type ParentGoal, type ParentInsights, type ParentMessage, type ParentSettings, type TelegramStatus } from "@/lib/api";
import { SUBJECTS, SUBJECT_BY_ID, gradeLabel, type Subject } from "@/lib/data";
import { dateLocale, useI18n, useT } from "@/lib/i18n";
import { STICKER_ICONS } from "./stickers";

// Ota-ona kabinetining kengaytirilgan bo‘limlari: haftalik hisobot, zaif tomonlar, kunlik vaqt va cheklovlar,
// ota-ona mukofoti, maqtov xabarlari, kirish tarixi va bolalarni solishtirish.

const h2 = "mb-3 flex items-center gap-2 text-xl font-black text-blue-950";

// Brauzerlarda o‘zbekcha sana formati ko‘pincha yo‘q — hafta kuni va oy nomlarini o‘zimiz yozamiz
const UZ_DAYS = ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"];
const UZ_MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];
function dayShort(day: string, locale: string) {
  const d = new Date(day + "T12:00:00");
  return locale === "ru" ? d.toLocaleDateString("ru-RU", { weekday: "short" }) : UZ_DAYS[d.getDay()];
}
function dayLong(day: string, locale: string) {
  const d = new Date(day + "T12:00:00");
  return locale === "ru" ? d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" }) : `${UZ_DAYS[d.getDay()]}, ${d.getDate()}-${UZ_MONTHS[d.getMonth()]}`;
}
function dateShort(iso: string, locale: string) {
  const d = new Date(iso);
  return locale === "ru" ? d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}`;
}
const select = "h-11 w-full rounded-2xl border-2 border-blue-100 bg-blue-50/40 px-3 font-bold text-slate-800 outline-none focus:border-blue-500";

export function ParentTools({ childId, childName, onLocked }: { childId: string; childName: string; onLocked: () => void }) {
  const t = useT();
  const [data, setData] = useState<ParentInsights | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api<ParentInsights>(`/api/parent/insights?child=${childId}`));
      setError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) onLocked();
      else setError(e instanceof Error ? e.message : t("Xatolik yuz berdi"));
    }
  }, [childId, onLocked, t]);

  useEffect(() => {
    queueMicrotask(() => {
      setData(null);
      void load();
    });
  }, [load]);

  if (error) return <Alert>{error}</Alert>;
  if (!data) return null;
  return (
    <>
      <TelegramCard />
      <WeeklyReport data={data} childId={childId} childName={childName} />
      <WeakAreas weak={data.weak} childId={childId} />
      <div className="grid gap-5 lg:grid-cols-2">
        <TimeSettings settings={data.settings} childId={childId} daily={data.weekly.daily} onSaved={load} />
        <SubjectSettings settings={data.settings} childId={childId} onSaved={load} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Goals goals={data.goals} childId={childId} onChanged={load} />
        <Praise messages={data.messages} stickers={data.stickers} childId={childId} onSent={load} />
      </div>
      {data.compare.length > 1 && <Compare rows={data.compare} selected={childId} />}
      <Visits visits={data.visits} />
    </>
  );
}

// ---------- 2. Haftalik hisobot (+ PDF va email) ----------

function Delta({ cur, prev, unit = "" }: { cur: number | null; prev: number | null; unit?: string }) {
  if (cur == null || prev == null) return null;
  const d = cur - prev;
  if (d === 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-500">
        <Ico icon={Minus} /> 0{unit}
      </span>
    );
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-bold ${d > 0 ? "text-emerald-600" : "text-rose-600"}`}>
      <Ico icon={d > 0 ? ArrowUpRight : ArrowDownRight} /> {d > 0 ? "+" : ""}
      {d}
      {unit}
    </span>
  );
}

function WeeklyReport({ data, childId, childName }: { data: ParentInsights; childId: string; childName: string }) {
  const t = useT();
  const { locale } = useI18n();
  const w = data.weekly;
  const [mail, setMail] = useState<{ busy: boolean; msg: string; ok: boolean }>({ busy: false, msg: "", ok: false });
  const goal = data.settings.dailyGoalMin;
  const max = Math.max(goal ?? 0, ...w.daily.map((d) => d.minutes), 10);

  async function email() {
    setMail({ busy: true, msg: "", ok: false });
    try {
      await api("/api/parent/report/email", { method: "POST", body: { child: childId } });
      setMail({ busy: false, msg: t("Hisobot emailingizga yuborildi"), ok: true });
    } catch (e) {
      setMail({ busy: false, msg: e instanceof Error ? e.message : t("Xatolik yuz berdi"), ok: false });
    }
  }

  const stat = (label: string, value: string, cur: number | null, prev: number | null, unit = "") => (
    <div className="rounded-2xl bg-blue-50/60 p-3 text-center">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className="text-2xl font-black text-blue-950">{value}</p>
      <Delta cur={cur} prev={prev} unit={unit} />
    </div>
  );

  return (
    <Card className="print-block">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className={`${h2} !mb-0`}>
          <Ico icon={CalendarClock} className="text-blue-600" /> {t("Haftalik hisobot")}
          <span className="hidden text-base font-bold text-slate-500 print:inline">— {childName}</span>
        </h2>
        <div className="no-print flex flex-wrap gap-2">
          <Button variant="soft" className="!min-h-10 !px-4 text-sm" onClick={() => window.print()}>
            <Ico icon={FileDown} /> {t("PDF yuklab olish")}
          </Button>
          <Button variant="soft" className="!min-h-10 !px-4 text-sm" loading={mail.busy} onClick={email}>
            <Ico icon={Mail} /> {t("Email'ga yuborish")}
          </Button>
        </div>
      </div>
      {mail.msg && <p className={`mb-3 text-sm font-bold ${mail.ok ? "text-emerald-700" : "text-rose-700"}`}>{mail.msg}</p>}
      <p className="mb-3 text-sm text-slate-500">{t("Oxirgi 7 kun, o‘tgan hafta bilan solishtirganda")}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stat(t("Mashg‘ulot vaqti"), `${w.current.minutes} ${t("daq")}`, w.current.minutes, w.previous.minutes)}
        {stat(t("Testlar"), String(w.current.tests), w.current.tests, w.previous.tests)}
        {stat(t("Darslik mashqlari"), String(w.current.lessons), w.current.lessons, w.previous.lessons)}
        {stat(t("O‘rtacha aniqlik"), w.current.accuracy == null ? "–" : `${w.current.accuracy}%`, w.current.accuracy, w.previous.accuracy, "%")}
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
        {w.bestSubject && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800">
            <Ico icon={Trophy} /> {t("Eng yaxshi fan")}: {t(SUBJECT_BY_ID[w.bestSubject.subject]?.title ?? w.bestSubject.subject)} · {w.bestSubject.accuracy}%
          </span>
        )}
        {w.hardestSubject && (
          <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">
            <Ico icon={TrendingDown} /> {t("Ko‘proq e’tibor kerak")}: {t(SUBJECT_BY_ID[w.hardestSubject.subject]?.title ?? w.hardestSubject.subject)} · {w.hardestSubject.accuracy}%
          </span>
        )}
      </div>
      {/* Kunma-kun daqiqalar va kunlik maqsad chizig‘i */}
      <div className="relative mt-4 flex h-36 items-end gap-2" aria-label={t("Kunlik mashg‘ulot vaqti")}>
        {goal ? (
          <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-emerald-400" style={{ bottom: `${(goal / max) * 100 * 0.78 + 14}%` }}>
            <span className="absolute -top-5 right-0 rounded bg-white px-1 text-[10px] font-black text-emerald-700">
              {t("maqsad")} {goal} {t("daq")}
            </span>
          </div>
        ) : null}
        {w.daily.map((d) => {
          const met = goal ? d.minutes >= goal : d.minutes > 0;
          return (
            <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[11px] font-black text-slate-600">{d.minutes}</span>
              <div className={`w-full rounded-t-lg ${met ? "bg-emerald-400" : d.minutes ? "bg-blue-300" : "bg-slate-100"}`} style={{ height: `${Math.max(4, (d.minutes / max) * 78)}%` }} />
              <span className="text-[11px] font-bold text-slate-500">{dayShort(d.day, locale)}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ---------- 1. Zaif tomonlar va tavsiya ----------

function WeakAreas({ weak, childId }: { weak: ParentInsights["weak"]; childId: string }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function practice(w: ParentInsights["weak"][number]) {
    setBusy(w.subject + w.testId);
    try {
      // Mashq o‘sha bola profilida va o‘sha fanda boshlanadi
      childStore.set(childId);
      await api("/api/me", { method: "PATCH", body: { subject: w.subject } });
      router.push(w.suggestion === "mistakes" ? "/quiz?mode=mistakes" : `/quiz?test=${w.suggestion}`);
    } catch {
      setBusy(null);
    }
  }

  return (
    <Card className="print-block">
      <h2 className={h2}>
        <Ico icon={AlertTriangle} className="text-amber-500" /> {t("Zaif tomonlar")}
      </h2>
      {weak.length === 0 ? (
        <p className="text-slate-500">{t("Zo‘r! Oxirgi 60 kunda 70% dan past natijali yo‘nalish yo‘q.")}</p>
      ) : (
        <ul className="space-y-2 p-0">
          {weak.map((w) => (
            <li key={w.subject + w.grade + w.testId} className="flex list-none flex-wrap items-center gap-3 rounded-2xl bg-amber-50/60 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-black text-slate-800">
                  {t(SUBJECT_BY_ID[w.subject]?.title ?? w.subject)} · {t(w.testTitle)}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-2 w-32 overflow-hidden rounded-full bg-white">
                    <div className={`h-full rounded-full ${w.accuracy < 50 ? "bg-rose-400" : "bg-amber-400"}`} style={{ width: `${w.accuracy}%` }} />
                  </div>
                  <span className="text-sm font-black text-slate-700">{w.accuracy}%</span>
                  <span className="text-xs text-slate-500">
                    · {t("{n} ta urinish", { n: w.attempts })}
                    {w.mistakes ? ` · ${t("{n} ta xato savol", { n: w.mistakes })}` : ""}
                  </span>
                </div>
              </div>
              <Button className="no-print !min-h-10 !px-4 text-sm" loading={busy === w.subject + w.testId} onClick={() => practice(w)}>
                <Ico icon={Target} /> {w.suggestion === "mistakes" ? t("Xatolar ustida mashq") : t("Shu bosqichni takrorlash")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------- 3, 8. Kunlik vaqt maqsadi, limit va ruxsat etilgan soatlar ----------

async function saveSettings(childId: string, s: ParentSettings) {
  return api<{ settings: ParentSettings } | { pending: true; approvalId: string }>("/api/parent/settings", { method: "PUT", body: { child: childId, ...s } });
}

function SaveLine({ busy, msg, ok, onSave }: { busy: boolean; msg: string; ok: boolean; onSave: () => void }) {
  const t = useT();
  return (
    <div className="no-print mt-4 flex flex-wrap items-center gap-3">
      <Button loading={busy} onClick={onSave} className="!min-h-11">
        <Ico icon={Check} /> {t("Saqlash")}
      </Button>
      {msg && <span className={`text-sm font-bold ${ok ? "text-emerald-700" : "text-rose-700"}`}>{msg}</span>}
    </div>
  );
}

function useSaver(childId: string, onSaved: () => void) {
  const t = useT();
  const [state, setState] = useState({ busy: false, msg: "", ok: false });
  const save = async (s: ParentSettings) => {
    setState({ busy: true, msg: "", ok: false });
    try {
      const r = await saveSettings(childId, s);
      // Cheklovni yumshatish (limitni olib tashlash, fanni ochish...) Telegram'dagi ✅ bilan tasdiqlanadi
      if (isPending(r)) {
        setState({ busy: true, msg: t("Telegram'da tasdiqlang: «✅ Ruxsat berish»…"), ok: true });
        const st = await waitApproval(r.approvalId);
        setState({ busy: false, msg: st === "approved" ? t("Telegram'da tasdiqlandi va saqlandi") : st === "denied" ? t("Telegram'da rad etildi — o‘zgarmadi") : t("Tasdiqlash muddati tugadi"), ok: st === "approved" });
        if (st === "approved") onSaved();
        return;
      }
      setState({ busy: false, msg: t("Saqlandi"), ok: true });
      onSaved();
    } catch (e) {
      setState({ busy: false, msg: e instanceof Error ? e.message : t("Xatolik yuz berdi"), ok: false });
    }
  };
  return { ...state, save };
}

const hourLabel = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;

function TimeSettings({ settings, childId, daily, onSaved }: { settings: ParentSettings; childId: string; daily: ParentInsights["weekly"]["daily"]; onSaved: () => void }) {
  const t = useT();
  const [goal, setGoal] = useState(settings.dailyGoalMin);
  const [lim, setLim] = useState(settings.dailyLimitMin);
  const [hours, setHours] = useState(settings.allowedFrom != null);
  const [from, setFrom] = useState(settings.allowedFrom ?? 15);
  const [to, setTo] = useState(settings.allowedTo ?? 20);
  const s = useSaver(childId, onSaved);
  const today = daily[daily.length - 1]?.minutes ?? 0;

  return (
    <Card>
      <h2 className={h2}>
        <Ico icon={Clock} className="text-blue-600" /> {t("Kunlik vaqt va cheklovlar")}
      </h2>
      <p className="mb-3 text-sm text-slate-600">
        {t("Bugun")}: <b>{today} {t("daq")}</b>
        {goal ? ` / ${t("maqsad")} ${goal} ${t("daq")}` : ""}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold text-slate-700">
          {t("Kunlik maqsad")}
          <select className={select} value={goal ?? ""} onChange={(e) => setGoal(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t("Belgilanmagan")}</option>
            {[10, 15, 20, 30, 45, 60].map((m) => (
              <option key={m} value={m}>
                {m} {t("daqiqa")}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold text-slate-700">
          {t("Kunlik limit")}
          <select className={select} value={lim ?? ""} onChange={(e) => setLim(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t("Cheklanmagan")}</option>
            {[15, 20, 30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>
                {m} {t("daqiqa")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1 text-xs text-slate-500">{t("Limitga yetganda bolaga «Bugun yetarli, dam ol!» ekrani chiqadi.")}</p>

      <label className="mt-4 flex items-center gap-2 text-sm font-bold text-slate-700">
        <input type="checkbox" className="size-5 accent-blue-600" checked={hours} onChange={(e) => setHours(e.target.checked)} />
        {t("Faqat belgilangan soatlarda o‘qish mumkin")}
      </label>
      {hours && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="text-sm font-bold text-slate-700">
            {t("Boshlanishi")}
            <select className={select} value={from} onChange={(e) => setFrom(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-bold text-slate-700">
            {t("Tugashi")}
            <select className={select} value={to} onChange={(e) => setTo(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {hours && <p className="mt-1 text-xs text-slate-500">{t("Boshqa paytda bolaga «Dam olish vaqti» ekrani chiqadi.")}</p>}
      <SaveLine
        {...s}
        onSave={() => s.save({ ...settings, dailyGoalMin: goal, dailyLimitMin: lim, allowedFrom: hours ? from : null, allowedTo: hours ? to : null })}
      />
    </Card>
  );
}

// ---------- 7. Fanlarni boshqarish ----------

function SubjectSettings({ settings, childId, onSaved }: { settings: ParentSettings; childId: string; onSaved: () => void }) {
  const t = useT();
  const [hidden, setHidden] = useState<Subject[]>(settings.hiddenSubjects);
  const [focus, setFocus] = useState<Subject | null>(settings.focusSubject);
  const s = useSaver(childId, onSaved);
  const toggle = (id: Subject) => {
    setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));
    if (focus === id) setFocus(null);
  };

  return (
    <Card>
      <h2 className={h2}>
        <Ico icon={Sparkles} className="text-violet-600" /> {t("Fanlarni boshqarish")}
      </h2>
      <p className="mb-3 text-sm text-slate-600">{t("Belgisi olingan fanlar bolaga ko‘rinmaydi.")}</p>
      <div className="grid grid-cols-2 gap-2">
        {SUBJECTS.map((x) => (
          <label key={x.id} className={`flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold ring-2 ${hidden.includes(x.id) ? "bg-slate-50 text-slate-400 ring-slate-100" : "bg-white text-slate-800 ring-blue-100"}`}>
            <input type="checkbox" className="size-5 accent-blue-600" checked={!hidden.includes(x.id)} onChange={() => toggle(x.id)} />
            <Ico icon={x.icon} /> {t(x.title)}
          </label>
        ))}
      </div>
      <label className="mt-4 block text-sm font-bold text-slate-700">
        {t("Ustuvor fan (bolaga «Ota-onang tavsiyasi» bo‘lib ko‘rinadi)")}
        <select className={select} value={focus ?? ""} onChange={(e) => setFocus((e.target.value || null) as Subject | null)}>
          <option value="">{t("Tanlanmagan")}</option>
          {SUBJECTS.filter((x) => !hidden.includes(x.id)).map((x) => (
            <option key={x.id} value={x.id}>
              {t(x.title)}
            </option>
          ))}
        </select>
      </label>
      <SaveLine {...s} onSave={() => s.save({ ...settings, hiddenSubjects: hidden, focusSubject: focus })} />
    </Card>
  );
}

// ---------- 4. Ota-ona mukofoti ----------

function Goals({ goals, childId, onChanged }: { goals: ParentGoal[]; childId: string; onChanged: () => void }) {
  const t = useT();
  const { locale } = useI18n();
  const [reward, setReward] = useState("");
  const [tests, setTests] = useState(10);
  const [acc, setAcc] = useState(80);
  const [days, setDays] = useState(7);
  const [state, setState] = useState({ busy: false, msg: "" });

  async function create() {
    setState({ busy: true, msg: "" });
    try {
      await api("/api/parent/goals", { method: "POST", body: { child: childId, reward, targetTests: tests, minAccuracy: acc, days } });
      setReward("");
      setState({ busy: false, msg: "" });
      onChanged();
    } catch (e) {
      setState({ busy: false, msg: e instanceof Error ? e.message : t("Xatolik yuz berdi") });
    }
  }

  return (
    <Card>
      <h2 className={h2}>
        <Ico icon={Gift} className="text-rose-500" /> {t("Ota-ona mukofoti")}
      </h2>
      {goals.length > 0 && (
        <ul className="mb-4 space-y-2 p-0">
          {goals.map((g) => (
            <li key={g.id} className={`list-none rounded-2xl p-3 ${g.done ? "bg-emerald-50" : g.expired ? "bg-slate-50" : "bg-rose-50/60"}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-black text-slate-800">
                  {g.done && <Ico icon={Trophy} className="text-emerald-600" />} {g.reward}
                </p>
                <button type="button" className="no-print rounded-lg p-1 text-slate-400 hover:bg-white hover:text-rose-600" aria-label={t("O‘chirish")} onClick={() => api(`/api/parent/goals/${g.id}`, { method: "DELETE" }).then(onChanged)}>
                  <Ico icon={Trash2} />
                </button>
              </div>
              <p className="text-xs text-slate-500">
                {t("{n} ta test", { n: g.targetTests })}
                {g.minAccuracy ? ` · ${g.minAccuracy}%+` : ""} · {g.done ? t("Bajarildi!") : g.expired ? t("Muddati tugadi") : `${t("muddat")}: ${dateShort(g.endsAt, locale)}`}
              </p>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white">
                <div className={`h-full rounded-full ${g.done ? "bg-emerald-500" : "bg-rose-400"}`} style={{ width: `${(g.progress / g.targetTests) * 100}%` }} />
              </div>
              <p className="mt-1 text-right text-xs font-black text-slate-600">
                {g.progress}/{g.targetTests}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="no-print space-y-3">
        <label className="block text-sm font-bold text-slate-700">
          {t("Va’da (masalan, «Parkka boramiz»)")}
          <input className={select} maxLength={80} value={reward} onChange={(e) => setReward(e.target.value)} placeholder={t("Parkka boramiz")} />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs font-bold text-slate-700">
            {t("Testlar soni")}
            <select className={select} value={tests} onChange={(e) => setTests(Number(e.target.value))}>
              {[3, 5, 7, 10, 15, 20, 30].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-700">
            {t("Kamida")}
            <select className={select} value={acc} onChange={(e) => setAcc(Number(e.target.value))}>
              {[0, 60, 70, 80, 90].map((n) => (
                <option key={n} value={n}>
                  {n ? `${n}%` : t("Farqi yo‘q")}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-700">
            {t("Muddat")}
            <select className={select} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[3, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {t("{n} kun", { n })}
                </option>
              ))}
            </select>
          </label>
        </div>
        {state.msg && <p className="text-sm font-bold text-rose-700">{state.msg}</p>}
        <Button className="w-full" loading={state.busy} disabled={reward.trim().length < 2} onClick={create}>
          <Ico icon={Gift} /> {t("Maqsad qo‘yish")}
        </Button>
      </div>
    </Card>
  );
}

// ---------- 5. Maqtov xabari ----------

const TEMPLATES = ["Barakalla! Sendan faxrlanaman!", "Zo‘r ishlading, davom et!", "Bugun ham o‘qiganing uchun rahmat!", "Sen eng aqllisan!"];

function Praise({ messages, stickers, childId, onSent }: { messages: ParentMessage[]; stickers: string[]; childId: string; onSent: () => void }) {
  const t = useT();
  const { locale } = useI18n();
  const [text, setText] = useState("");
  const [sticker, setSticker] = useState<string>("star");
  const [state, setState] = useState({ busy: false, msg: "", ok: false });

  async function send() {
    setState({ busy: true, msg: "", ok: false });
    try {
      await api("/api/parent/messages", { method: "POST", body: { child: childId, text, sticker } });
      setText("");
      setState({ busy: false, msg: t("Yuborildi! Bola keyingi kirishda ko‘radi."), ok: true });
      onSent();
    } catch (e) {
      setState({ busy: false, msg: e instanceof Error ? e.message : t("Xatolik yuz berdi"), ok: false });
    }
  }

  return (
    <Card>
      <h2 className={h2}>
        <Ico icon={MessageCircleHeart} className="text-pink-500" /> {t("Maqtov xabari")}
      </h2>
      <div className="no-print">
        <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("Stiker")}>
          {stickers.map((id) => {
            const s = STICKER_ICONS[id];
            if (!s) return null;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={sticker === id}
                onClick={() => setSticker(id)}
                className={`grid size-11 place-items-center rounded-2xl ${s.bg} ring-2 transition ${sticker === id ? "scale-110 ring-blue-500" : "ring-transparent"}`}
              >
                <s.icon aria-hidden className={`size-6 ${s.color}`} />
              </button>
            );
          })}
        </div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {TEMPLATES.map((x) => (
            <button key={x} type="button" onClick={() => setText(t(x))} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800 hover:bg-blue-100">
              {t(x)}
            </button>
          ))}
        </div>
        <textarea className={`${select} !h-20 py-2`} maxLength={140} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Bolangizga iliq so‘z yozing…")} />
        {state.msg && <p className={`mt-1 text-sm font-bold ${state.ok ? "text-emerald-700" : "text-rose-700"}`}>{state.msg}</p>}
        <Button className="mt-2 w-full" loading={state.busy} disabled={!text.trim()} onClick={send}>
          <Ico icon={MessageCircleHeart} /> {t("Yuborish")}
        </Button>
      </div>
      {messages.length > 0 && (
        <ul className="mt-4 max-h-56 space-y-2 overflow-auto p-0">
          {messages.map((m) => {
            const s = m.sticker ? STICKER_ICONS[m.sticker] : null;
            return (
              <li key={m.id} className="flex list-none items-start gap-2 rounded-2xl bg-pink-50/50 p-2.5">
                {s && (
                  <span className={`grid size-8 shrink-0 place-items-center rounded-xl ${s.bg}`}>
                    <s.icon aria-hidden className={`size-4 ${s.color}`} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800">{m.text}</p>
                  <p className="text-[11px] text-slate-500">
                    {dateShort(m.createdAt, locale)}, {new Date(m.createdAt).toLocaleTimeString(dateLocale(locale), { hour: "2-digit", minute: "2-digit" })} ·{" "}
                    {m.seenAt ? <b className="text-emerald-700">{t("Ko‘rdi")}</b> : t("Hali ko‘rmadi")}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- 10. Bolalarni solishtirish ----------

function Compare({ rows, selected }: { rows: ParentInsights["compare"]; selected: string }) {
  const t = useT();
  return (
    <Card className="print-block">
      <h2 className={h2}>
        <Ico icon={Users} className="text-blue-600" /> {t("Bolalar yonma-yon (7 kun)")}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2">{t("Ism")}</th>
              <th>{t("Testlar")}</th>
              <th>{t("Darslik mashqlari")}</th>
              <th>{t("Vaqt")}</th>
              <th>{t("Aniqlik")}</th>
              <th>{t("Daraja")}</th>
              <th>{t("Seriya")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-t border-blue-50 font-bold ${r.id === selected ? "text-blue-800" : "text-slate-700"}`}>
                <td className="py-2">
                  {r.name}
                  {r.grade ? <span className="ml-1 text-xs font-normal text-slate-500">{gradeLabel(t, r.grade)}</span> : null}
                </td>
                <td>{r.tests}</td>
                <td>{r.lessons}</td>
                <td>
                  {r.minutes} {t("daq")}
                </td>
                <td>{r.accuracy == null ? "–" : `${r.accuracy}%`}</td>
                <td>{r.level}</td>
                <td>{r.streak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("Bu raqobat uchun emas — har bir bolaning o‘z sur’ati bor.")}</p>
    </Card>
  );
}

// ---------- 9. Kirish tarixi ----------

const DEVICE = { phone: { icon: Smartphone, label: "Telefon" }, tablet: { icon: Tablet, label: "Planshet" }, desktop: { icon: Monitor, label: "Kompyuter" } } as const;

function Visits({ visits }: { visits: ParentInsights["visits"] }) {
  const t = useT();
  const { locale } = useI18n();
  const time = (iso: string) => new Date(iso).toLocaleTimeString(dateLocale(locale), { hour: "2-digit", minute: "2-digit" });
  return (
    <Card className="print-block">
      <h2 className={h2}>
        <Ico icon={History} className="text-blue-600" /> {t("Kirish tarixi")}
      </h2>
      {visits.length === 0 ? (
        <p className="text-slate-500">{t("Hali ma’lumot yo‘q.")}</p>
      ) : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-white text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">{t("Sana")}</th>
                <th>{t("Qurilma")}</th>
                <th>{t("Vaqt oralig‘i")}</th>
              </tr>
            </thead>
            <tbody>
              {visits.map((v) => {
                const d = DEVICE[v.device] ?? { icon: Laptop, label: v.device };
                return (
                  <tr key={v.day + v.device} className="border-t border-blue-50 font-bold text-slate-700">
                    <td className="py-2">{dayLong(v.day, locale)}</td>
                    <td>
                      <Ico icon={d.icon} className="text-blue-600" /> {t(d.label)}
                    </td>
                    <td>
                      {time(v.firstAt)} – {time(v.lastAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">{t("Faqat MultiKids ichidagi faollik ko‘rsatiladi.")}</p>
    </Card>
  );
}

// ---------- Telegram bot ----------

function TelegramCard() {
  const t = useT();
  const [st, setSt] = useState<TelegramStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => api<TelegramStatus>("/api/parent/telegram").then(setSt).catch(() => {}), []);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  // Ulash havolasi ochilgach — bot /start ni qabul qilguncha holatni tekshirib turamiz (3 daqiqagacha)
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const id = setInterval(async () => {
      n++;
      const s = await api<TelegramStatus>("/api/parent/telegram").catch(() => null);
      if (s) setSt(s);
      if (s?.linked || n > 90) {
        clearInterval(id);
        setWaiting(false);
      }
    }, 2000);
    return () => clearInterval(id);
  }, [waiting]);

  if (!st?.configured) return null;

  async function link() {
    setBusy(true);
    setErr("");
    // Oyna foydalanuvchi bosgan zahoti ochiladi (brauzer bloklamasligi uchun), manzil keyin beriladi
    const win = window.open("about:blank", "_blank");
    try {
      const r = await api<{ url: string }>("/api/parent/telegram/link", { method: "POST" });
      if (win) win.location.href = r.url;
      else window.location.href = r.url;
      setWaiting(true);
    } catch (e) {
      win?.close();
      setErr(e instanceof Error ? e.message : t("Xatolik yuz berdi"));
    } finally {
      setBusy(false);
    }
  }

  const features = [
    { icon: BellRing, text: t("Maqsad, limit va xavfsizlik xabarlari") },
    { icon: ShieldCheck, text: t("Muhim o‘zgarishlar faqat sizning ✅ ruxsatingiz bilan") },
    { icon: CalendarClock, text: t("Har yakshanba haftalik hisobot") },
    { icon: MessageCircleHeart, text: t("Bot orqali maqtov va mukofot") },
  ];

  return (
    <div className="no-print overflow-hidden rounded-3xl bg-linear-to-br from-[#2aabee] to-[#1d84c6] p-5 text-white shadow-[0_10px_30px_-12px_rgb(29_132_198/0.7)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/20 ring-2 ring-white/30">
            <Send aria-hidden className="size-7 -translate-x-0.5" />
          </span>
          <div>
            <h2 className="text-xl font-black">{t("Telegram bot")}</h2>
            <p className="text-sm font-semibold text-white/85">{st.botUsername ? `@${st.botUsername}` : t("Ota-ona yordamchisi")}</p>
          </div>
        </div>
        {st.linked ? (
          <div className="flex flex-wrap gap-2">
            {st.botUsername && (
              <a href={`https://t.me/${st.botUsername}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-white px-4 font-extrabold text-[#1d84c6] shadow-[0_4px_0_rgb(0_0_0/0.15)]">
                <Ico icon={ExternalLink} /> {t("Botni ochish")}
              </a>
            )}
            <button
              type="button"
              onClick={() => api("/api/parent/telegram", { method: "DELETE" }).then(load)}
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl px-4 font-bold text-white ring-2 ring-white/50 hover:bg-white/10"
            >
              <Ico icon={Unplug} /> {t("Uzish")}
            </button>
          </div>
        ) : (
          <button type="button" disabled={busy || waiting} onClick={link} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-5 text-lg font-black text-[#1d84c6] shadow-[0_5px_0_rgb(0_0_0/0.15)] transition active:translate-y-0.5 disabled:opacity-70">
            <Ico icon={Send} /> {waiting ? t("Telegram'da «Start»ni bosing…") : t("Telegram'ni ulash")}
          </button>
        )}
      </div>
      {st.linked && (
        <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-sm font-bold">
          <Ico icon={Check} /> {t("Ulangan")}: {st.name}
        </p>
      )}
      <ul className="mt-4 grid gap-2 p-0 sm:grid-cols-2">
        {features.map((f) => (
          <li key={f.text} className="flex list-none items-center gap-2 text-sm font-semibold text-white/95">
            <Ico icon={f.icon} className="text-white" /> {f.text}
          </li>
        ))}
      </ul>
      {err && <p className="mt-3 rounded-xl bg-white/20 px-3 py-2 text-sm font-bold">{err}</p>}
    </div>
  );
}
