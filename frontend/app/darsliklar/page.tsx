"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, BookOpen, Lock, Search, X } from "lucide-react";
import { AppHeader, Alert, Card, Ico, PageLoader } from "@/components/ui";
import { KidQuiz } from "@/components/KidQuiz";
import { ChapterAccordion, LessonCard, ReviewBanner, lessonVisual, reviewTitle, shortTitle, useLessonProgress } from "@/components/LessonList";
import { api, ApiError, type Bi, type Book, type BookQuiz, type BookResult, type BookTopic, type User } from "@/lib/api";
import { REST_CODES, RestScreen } from "@/components/ChildExtras";
import { useAuth, useRequireUser } from "@/lib/auth";
import { SignupPrompt } from "@/components/AuthWall";
import { SUBJECTS, type Subject } from "@/lib/data";
import { useBi, useT } from "@/lib/i18n";

/** Lotin harflari va tovushlarini o‘rgatadigan darsliklar: kirill rejimida ham lotincha qoladi. */
const LATIN_BOOKS = new Set(["alifbe-1", "ona-tili-1-1"]);

/** Darslik matni joriy tilda: rus — ruscha, kirill — o‘girilgan (lotin darsliklardan tashqari). */
function useBookText() {
  const plain = useBi(false);
  const latin = useBi(true);
  return useCallback((bookId: string, v: Bi | null | undefined) => (LATIN_BOOKS.has(bookId) ? latin(v) : plain(v)), [plain, latin]);
}

export default function TextbooksPage() {
  const t = useT();
  const user = useRequireUser();
  const { loading, refresh } = useAuth();
  // Mehmon darsliklar va mavzularni ko‘radi (sinfni o‘zi tanlaydi); mashq boshlash uchun ro‘yxatdan o‘tish taklif qilinadi.
  const guest = !loading && !user;
  // Mehmon sahifasi faqat auth tekshirilgach (brauzerda) chiziladi, shuning uchun localStorage'ni darhol o‘qish xavfsiz.
  const [guestGrade, setGuestGrade] = useState(() => {
    if (typeof window === "undefined") return 1;
    const g = Number(localStorage.getItem(GUEST_GRADE_KEY));
    return [1, 2, 3, 4].includes(g) ? g : 1;
  });
  const [signup, setSignup] = useState(false);
  const [books, setBooks] = useState<Book[] | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [quiz, setQuiz] = useState<BookQuiz | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rest, setRest] = useState<{ code: string; message: string } | null>(null);

  // Faqat o‘quvchining sinfiga mos darsliklar; sinf almashsa — qayta yuklanadi.
  const grade = user ? user.profile.grade : guest ? guestGrade : null;
  const childId = user?.child?.id ?? null;
  const { done, mark } = useLessonProgress(user?.id ?? null, childId);
  const ready = !!user || guest;
  const scope = `${grade}|${childId}`;
  const [seenScope, setSeenScope] = useState(scope);
  if (seenScope !== scope) {
    // Sinf yoki bola almashdi: eski fan/o‘yin yopiladi
    setSeenScope(scope);
    setBooks(null);
    setSubject(null);
    setQuiz(null);
  }
  useEffect(() => {
    if (!ready) return;
    api<{ books: Book[] }>(user ? "/api/books" : `/api/books?grade=${grade}`)
      .then((r) => setBooks(r.books))
      .catch((e) => setError(e instanceof Error ? e.message : t("Yuklab bo‘lmadi")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, scope, t]);

  async function start(topicId: string, q = "") {
    if (!user) {
      setSignup(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setQuiz(await api<BookQuiz>(`/api/books/topics/${encodeURIComponent(topicId)}/quiz${q ? `?q=${encodeURIComponent(q)}` : ""}`));
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && e.code && REST_CODES.has(e.code)) setRest({ code: e.code, message: e.message });
      else setError(e instanceof Error ? e.message : t("Yuklab bo‘lmadi"));
    } finally {
      setBusy(false);
    }
  }

  if (!user && !guest) return <PageLoader />;
  if (rest)
    return (
      <>
        <AppHeader />
        <main className="flex-1 px-4">
          <RestScreen code={rest.code} message={rest.message} />
        </main>
      </>
    );

  if (quiz && user)
    return (
      <>
        <AppHeader />
        <BookGames
          key={quiz.quizId}
          user={user}
          quiz={quiz}
          busy={busy}
          onRestart={() => start(quiz.topic.id, quiz.focus ?? "")}
          onBack={() => setQuiz(null)}
          onStart={(id) => start(id)}
          onResult={(r) => {
            if (!r.focused) mark(quiz.topic.id, r.stars);
            void refresh(); // sarlavhadagi ball va daraja yangilanadi
          }}
        />
      </>
    );

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6">
        {error && <Alert>{error}</Alert>}
        {guest && !subject && (
          <GuestGradePicker
            grade={guestGrade}
            onPick={(g) => {
              setGuestGrade(g);
              localStorage.setItem(GUEST_GRADE_KEY, String(g));
            }}
          />
        )}
        {!books && !error && <PageLoader />}
        {books && books.length === 0 && <GradeLocked grade={grade} />}
        {books && books.length > 0 && !subject && <SubjectModules books={books} grade={grade} hidden={user?.child?.hiddenSubjects ?? []} onPick={setSubject} />}
        {books && subject && <TopicSearch done={done} grade={grade} subject={subject} books={books.filter((b) => b.subject === subject)} busy={busy} onBack={() => setSubject(null)} onStart={start} />}
      </main>
      <SignupPrompt open={signup} onClose={() => setSignup(false)} reason="Darslik bo‘yicha mashqlarni yechish, ball va yulduzlar to‘plash uchun hisob kerak. Bu bepul." />
    </>
  );
}

const GUEST_GRADE_KEY = "multikids-guest-grade";

/** Mehmon uchun: qaysi sinf darsliklarini ko‘rish. */
function GuestGradePicker({ grade, onPick }: { grade: number; onPick: (g: number) => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-50 p-3 ring-1 ring-blue-100">
      <span className="px-1 font-extrabold text-blue-950">{t("Sinfni tanlang:")}</span>
      {[1, 2, 3, 4].map((g) => (
        <button
          key={g}
          type="button"
          aria-pressed={grade === g}
          onClick={() => onPick(g)}
          className={`min-h-10 rounded-xl px-4 font-extrabold transition ${grade === g ? "bg-blue-600 text-white" : "bg-white text-blue-800 ring-1 ring-blue-200 hover:bg-blue-100"}`}
        >
          {t("{n}-sinf", { n: g })}
        </button>
      ))}
    </div>
  );
}

/** Tanlangan sinf uchun hali darslik qo‘shilmagan — bo‘lim yopiq. */
function GradeLocked({ grade }: { grade: number | null }) {
  const t = useT();
  return (
    <div className="grid place-items-center rounded-3xl bg-white px-6 py-14 text-center ring-2 ring-blue-100">
      <span className="grid size-20 place-items-center rounded-full bg-blue-100 text-blue-700">
        <Lock aria-hidden className="size-10" strokeWidth={2.25} />
      </span>
      <h1 className="mt-5 text-2xl font-black text-blue-950">{grade ? t("{n}-sinf darsliklari tez orada", { n: grade }) : t("Darsliklar tez orada")}</h1>
      <p className="mt-2 max-w-md font-semibold text-slate-600">{t("Sinfingiz darsliklari qo‘shilgach, bu bo‘lim o‘zi ochiladi.")}</p>
    </div>
  );
}

/** 1-qadam: har bir fan — alohida modul. Darsligi bor fanlar ochiq, qolganlari "Tez orada". */
/** Sinfda o‘qitilmaydigan fanlar darsliklar ro‘yxatida ko‘rsatilmaydi (1-sinfda rus tili yo‘q). */
const NOT_TAUGHT: Partial<Record<number, Subject[]>> = { 1: ["russian"] };

function SubjectModules({ books, grade, hidden, onPick }: { books: Book[]; grade: number | null; hidden: Subject[]; onPick: (s: Subject) => void }) {
  const t = useT();
  const bt = useBookText();
  return (
    <>
      <div>
        <h1 className="text-3xl font-black text-blue-950">
          <Ico icon={BookOpen} className="text-blue-600" /> {t("Darsliklar")}
        </h1>
        <p className="mt-1 font-semibold text-slate-600">{t("Fanni tanlang, keyin darslikdagi mavzuni qidirib toping va savollarni yeching!")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SUBJECTS.filter((s) => !(grade && NOT_TAUGHT[grade]?.includes(s.id)) && !hidden.includes(s.id)).map((s) => {
          const own = books.filter((b) => b.subject === s.id);
          const total = own.reduce((n, b) => n + b.total, 0);
          const topics = own.reduce((n, b) => n + b.topics, 0);
          const ready = own.length > 0;
          return (
            <motion.button
              key={s.id}
              type="button"
              disabled={!ready}
              onClick={() => onPick(s.id)}
              whileHover={ready ? { y: -4 } : undefined}
              whileTap={ready ? { scale: 0.98 } : undefined}
              className="flex flex-col items-start gap-3 rounded-3xl bg-white p-5 text-left shadow-[0_6px_0_var(--color-blue-100)] ring-2 ring-blue-100 transition hover:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:ring-blue-100"
            >
              <span className="grid size-14 place-items-center rounded-2xl" style={{ background: s.tint, color: s.ink }}>
                <s.icon aria-hidden className="size-7" strokeWidth={2.25} />
              </span>
              <span className="text-xl font-black text-blue-950">{t(s.title)}</span>
              {ready ? (
                <>
                  <span className="text-sm font-semibold text-slate-600">{own.map((b) => (b.part ? `${bt(b.id, b.title)} · ${bt(b.id, b.part)}` : bt(b.id, b.title))).join(", ")}</span>
                  <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-extrabold text-blue-800">
                    {t("{n} ta darslik", { n: own.length })} · {t("{n} ta mavzu", { n: topics })} · {t("{n} ta savol", { n: total })}
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-500">
                  <Ico icon={Lock} /> {t("Tez orada")}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </>
  );
}

/** 2-qadam: fan moduli ichida mavzuni qidirish. Har bir dars — alohida mavzu; nomi va savollar matni (o‘zbekcha va ruscha) bo‘yicha izlanadi. */
function TopicSearch({ done, grade, subject, books, busy, onBack, onStart }: { done: Record<string, number>; grade: number | null; subject: Subject; books: Book[]; busy: boolean; onBack: () => void; onStart: (topicId: string, q?: string) => void }) {
  const t = useT();
  const bt = useBookText();
  const meta = SUBJECTS.find((s) => s.id === subject)!;
  const [query, setQuery] = useState("");
  const [bookId, setBookId] = useState<string | null>(null);
  const [topics, setTopics] = useState<BookTopic[] | null>(null);
  const [searched, setSearched] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [browseOpen, setBrowseOpen] = useState<Set<string> | null>(null);
  const [searchClosed, setSearchClosed] = useState<Set<string>>(new Set());
  const [browseTopics, setBrowseTopics] = useState<BookTopic[]>([]);

  useEffect(() => {
    const q = query.trim();
    const params = new URLSearchParams({ subject, ...(grade ? { grade: String(grade) } : {}) });
    if (bookId) params.set("book", bookId);
    if (q) params.set("q", q);
    const timer = setTimeout(
      () => {
        api<{ topics: BookTopic[] }>(`/api/books/search?${params}`)
          .then((r) => {
            setTopics(r.topics);
            setSearched(q);
            setSearchClosed(new Set());
            if (!q) setBrowseTopics(r.topics);
            setError(null);
          })
          .catch((e) => setError(e instanceof Error ? e.message : t("Yuklab bo‘lmadi")));
      },
      q ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [query, subject, bookId, grade, t]);

  // Darslik → bo‘lim → darslar. Qidiruvda bo‘limlar natijalar tartibida, mos dars bor bo‘limlar ochiq.
  const groups = books
    .map((b) => {
      const items = (topics ?? []).filter((x) => x.bookId === b.id);
      const sections: { key: string; title: Bi; items: BookTopic[] }[] = [];
      for (const x of items) {
        const key = `${b.id}|${x.section.uz}`;
        const last = sections.find((g) => g.key === key);
        if (last) last.items.push(x);
        else sections.push({ key, title: x.section, items: [x] });
      }
      return { book: b, items, sections };
    })
    .filter((g) => g.items.length > 0);

  // Keyingi bajariladigan bitta dars: ko‘rsatilgan darsliklardagi birinchi tugatilmagan dars.
  const activeId = browseTopics.find((x) => !x.review && done[x.topicId] == null)?.topicId ?? null;
  const activeKey = groups.flatMap((g) => g.sections).find((sec) => sec.items.some((x) => x.topicId === activeId))?.key;
  const defaultOpen = activeKey ?? groups[0]?.sections[0]?.key;
  const isOpen = (key: string) => (searched ? !searchClosed.has(key) : browseOpen ? browseOpen.has(key) : key === defaultOpen);
  const toggle = (key: string) => {
    if (searched) {
      setSearchClosed((prev) => {
        const next = new Set(prev);
        if (!next.delete(key)) next.add(key);
        return next;
      });
    } else {
      setBrowseOpen((prev) => {
        const next = new Set(prev ?? (defaultOpen ? [defaultOpen] : []));
        if (!next.delete(key)) next.add(key);
        return next;
      });
    }
  };

  // Bo‘limning darslikdagi haqiqiy tartib raqami (qidiruvda ham o‘zgarmaydi).
  const chapterNo = (book: string, section: string, fallback: number) => {
    const order = [...new Set(browseTopics.filter((x) => x.bookId === book).map((x) => x.section.uz))];
    const i = order.indexOf(section);
    return i >= 0 ? i + 1 : fallback;
  };

  const lessonItem = (x: BookTopic) => {
    const focused = !!searched && !x.titleHit;
    const title = bt(x.bookId, x.title);
    const questions = x.review ? Math.min(x.total, 10) : x.total;
    const open = () => onStart(x.topicId, focused ? searched : "");
    const label = x.titleHit && searched ? <Highlight text={x.review ? reviewTitle(title) : shortTitle(title)} query={searched} /> : undefined;
    if (x.review) return <ReviewBanner key={x.topicId} title={title} label={label} questions={questions} done={done[x.topicId]} disabled={busy} onClick={open} />;
    return (
      <LessonCard
        key={x.topicId}
        lesson={x.lesson}
        title={title}
        label={label}
        visual={lessonVisual(subject, x.title.uz, x.lesson)}
        questions={questions}
        done={done[x.topicId]}
        active={x.topicId === activeId}
        note={focused ? t("«{q}» — {n} ta savolda", { q: searched, n: x.matches }) : undefined}
        disabled={busy}
        onClick={open}
      />
    );
  };

  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 font-extrabold text-blue-700 hover:underline">
        <Ico icon={ArrowLeft} /> {t("Fanlar")}
      </button>
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl" style={{ background: meta.tint, color: meta.ink }}>
          <meta.icon aria-hidden className="size-6" strokeWidth={2.25} />
        </span>
        <div>
          <h1 className="text-3xl font-black text-blue-950">{t(meta.title)}</h1>
          <p className="text-sm font-semibold text-slate-600">{t("Darslikdagi mavzuni qidiring")}</p>
        </div>
      </div>

      {books.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("Darsliklar")}>
          {[null, ...books].map((b) => {
            const active = (b?.id ?? null) === bookId;
            return (
              <button
                key={b?.id ?? "all"}
                type="button"
                aria-pressed={active}
                onClick={() => setBookId(b?.id ?? null)}
                className={`rounded-full px-4 py-2 text-sm font-extrabold ring-2 transition ${active ? "bg-blue-600 text-white ring-blue-600" : "bg-white text-blue-800 ring-blue-100 hover:ring-blue-300"}`}
              >
                {b ? (b.part ? `${bt(b.id, b.title)} · ${bt(b.id, b.part)}` : bt(b.id, b.title)) : t("Hammasi")}
              </button>
            );
          })}
        </div>
      )}

      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-blue-500" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Mavzuni qidiring: masalan, «unli», «bosh harf», «Navro‘z»…")}
          aria-label={t("Mavzuni qidirish")}
          maxLength={60}
          className="min-h-14 w-full appearance-none rounded-2xl bg-white pl-12 pr-12 [&::-webkit-search-cancel-button]:hidden text-lg font-bold text-slate-800 outline-none ring-2 ring-blue-200 placeholder:font-semibold placeholder:text-slate-400 focus:ring-blue-500"
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label={t("Tozalash")} className="absolute right-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-slate-500 hover:bg-blue-50">
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      {!topics && !error && <PageLoader />}
      {topics && searched && (
        <p className="font-bold text-slate-600" role="status">
          {topics.length ? t("«{q}» bo‘yicha {n} ta mavzu topildi", { q: searched, n: topics.length }) : t("«{q}» bo‘yicha hech narsa topilmadi. Boshqa so‘z bilan qidirib ko‘ring.", { q: searched })}
        </p>
      )}

      {groups.map(({ book, sections }) => (
        <Card key={book.id}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-2xl font-black text-blue-950">{bt(book.id, book.title)}</h2>
            {book.part && <span className="rounded-full bg-blue-600 px-3 py-0.5 text-sm font-black text-white">{bt(book.id, book.part)}</span>}
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-500">
            {t("{n}-sinf", { n: book.grade })}, {book.authors}
          </p>
          <div className="mt-4 space-y-2">
            {sections.map((sec) => (
              <ChapterAccordion
                key={sec.key}
                index={chapterNo(book.id, sec.title.uz, sections.indexOf(sec) + 1)}
                title={bt(book.id, sec.title)}
                count={sec.items.filter((x) => !x.review).length}
                doneCount={sec.items.filter((x) => !x.review && done[x.topicId] != null).length}
                open={isOpen(sec.key)}
                onToggle={() => toggle(sec.key)}
              >
                {sec.items.map(lessonItem)}
              </ChapterAccordion>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Qidirilgan so‘zni mavzu nomida ajratib ko‘rsatadi. */
function Highlight({ text, query }: { text: string; query: string }) {
  const norm = (s: string) => s.toLowerCase().replace(/[‘’ʻʼ`´']/g, "'");
  const q = norm(query.trim());
  const i = q ? norm(text).indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-amber-200 px-0.5 text-blue-950">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

/** 3-qadam: 1-sinf uchun mini-o‘yin ekrani (qahramon markazda, katta rangli javoblar). */
function BookGames({ user, quiz, busy, onRestart, onBack, onStart, onResult }: { user: User; quiz: BookQuiz; busy: boolean; onRestart: () => void; onBack: () => void; onStart: (topicId: string) => void; onResult: (r: BookResult) => void }) {
  const t = useT();
  const bt = useBookText();
  const tx = useCallback((v: Bi | null | undefined) => bt(quiz.book.id, v), [bt, quiz.book.id]);
  const topicId = quiz.topic.id;
  // Darslikdagi keyingi dars (takrorlash ham kiradi) — natija ekranidagi «Keyingisi» tugmasi uchun.
  const [nextId, setNextId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api<{ topics: BookTopic[] }>(`/api/books/search?${new URLSearchParams({ book: quiz.book.id })}`)
      .then((r) => {
        const i = r.topics.findIndex((x) => x.topicId === topicId);
        if (alive) setNextId(i >= 0 ? (r.topics[i + 1]?.topicId ?? null) : null);
      })
      .catch(() => alive && setNextId(null));
    return () => {
      alive = false;
    };
  }, [quiz.book.id, topicId]);
  const lesson = quiz.topic.lesson != null && !quiz.topic.review ? `${t("{n}-dars", { n: quiz.topic.lesson })} · ` : "";
  return <KidQuiz key={quiz.quizId} user={user} quizId={quiz.quizId} title={`${lesson}${tx(quiz.topic.title)}`} games={quiz.questions} tx={tx} busy={busy} onRestart={onRestart} onBack={onBack} onNext={nextId ? () => onStart(nextId) : undefined} onResult={onResult} />;
}
