"use client";

import { BookOpen, RotateCcw } from "lucide-react";
import { Card, Ico } from "@/components/ui";
import type { ParentBookReport } from "@/lib/api";
import { SUBJECT_BY_ID, gradeLabel } from "@/lib/data";
import { dateLocale, useBi, useI18n, useT } from "@/lib/i18n";

/** Ota-ona bo‘limi: maktab darsliklari bo‘yicha nechta dars o‘tildi, qaysi darslar qiyin bo‘ldi va oxirgi mashqlar. */
export function ParentBooks({ data }: { data: ParentBookReport }) {
  const t = useT();
  const bi = useBi(false);
  const { locale } = useI18n();
  const day = (iso: string) => new Date(iso).toLocaleDateString(dateLocale(locale), { day: "2-digit", month: "2-digit", year: "numeric" });
  const book = (x: { book: ParentBookReport["history"][number]["book"]; part: ParentBookReport["history"][number]["part"] }) => [bi(x.book), bi(x.part)].filter(Boolean).join(" · ");

  return (
    <Card className="print-block">
      <h2 className="mb-3 text-xl font-black text-blue-950">
        <Ico icon={BookOpen} className="text-blue-600" /> {t("Darsliklar bo‘yicha")}
      </h2>
      {data.history.length === 0 ? (
        <p className="text-slate-500">{t("Bola hali darslik mashqlarini yechmagan.")}</p>
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-3 gap-3 text-center">
            {[
              [t("O‘tilgan darslar"), data.lessons],
              [t("O‘rtacha aniqlik"), data.accuracy == null ? "–" : `${data.accuracy}%`],
              [t("Yig‘ilgan ball"), data.points],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse justify-end rounded-2xl bg-blue-50/60 p-3">
                <dt className="text-xs font-bold text-slate-500">{label}</dt>
                <dd className="text-2xl font-black text-blue-950">{value}</dd>
              </div>
            ))}
          </dl>

          <ul className="space-y-3 p-0">
            {data.bySubject.map((s) => (
              <li key={`${s.subject}-${s.grade}`} className="list-none">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="font-extrabold text-slate-800">
                    <Ico icon={SUBJECT_BY_ID[s.subject].icon} /> {t(SUBJECT_BY_ID[s.subject].title)} · {gradeLabel(t, s.grade)}
                  </span>
                  <span className="font-bold text-slate-600">
                    {t("{done} / {total} dars", { done: s.done, total: s.total })} · {t("aniqlik {n}%", { n: s.accuracy })} · {t("{n} daq", { n: s.minutes })}
                  </span>
                </div>
                <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-blue-100">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${s.total ? Math.min(100, (s.done / s.total) * 100) : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>

          {data.weak.length > 0 && (
            <div>
              <h3 className="mb-2 font-extrabold text-blue-900">
                <Ico icon={RotateCcw} className="text-amber-600" /> {t("Takrorlash kerak bo‘lgan darslar")}
              </h3>
              <ul className="space-y-2 p-0">
                {data.weak.map((w) => (
                  <li key={w.topicId} className="flex list-none items-center justify-between gap-3 rounded-2xl bg-amber-50 p-3">
                    <span className="min-w-0">
                      <span className="block font-bold text-amber-900">{bi(w.topic)}</span>
                      <span className="text-xs text-slate-600">{book(w)}</span>
                    </span>
                    <span className="shrink-0 font-black text-amber-900">
                      {w.correct}/{w.total}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="mb-1 font-extrabold text-blue-900">{t("Oxirgi mashqlar")}</h3>
            <ul className="divide-y divide-blue-50 p-0">
              {data.history.map((h) => (
                <li key={h.id} className="flex list-none items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-bold text-slate-800">{bi(h.topic)}</span>
                    <span className="text-xs text-slate-500">
                      {day(h.date)} · {book(h)} · {t("{n} daq", { n: h.minutes })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-black text-slate-800">
                    {h.correct}/{h.total}
                    {h.points > 0 && <span className="block text-xs font-bold text-emerald-700">{t("+{n} ball", { n: h.points })}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Card>
  );
}
