"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Ban,
  BadgeCheck,
  BedDouble,
  Bird,
  Bus,
  CalendarDays,
  CloudLightning,
  CookingPot,
  Dumbbell,
  HeartPulse,
  Leaf,
  Salad,
  ShieldCheck,
  ShowerHead,
  Smartphone,
  TrafficCone,
  Trees,
  Wheat,
  BookOpen,
  Box,
  Brain,
  Calculator,
  Check,
  ChevronDown,
  Clock,
  Crown,
  Droplet,
  FileText,
  Flag,
  FlaskConical,
  Flower,
  Flower2,
  Footprints,
  Gift,
  Globe,
  Hand,
  HandHeart,
  Handshake,
  Hash,
  Heart,
  House,
  IdCard,
  Languages,
  ListOrdered,
  Mail,
  Megaphone,
  MessageCircle,
  MessageCircleQuestion,
  MessageSquareText,
  Music,
  Palette,
  PawPrint,
  Play,
  Puzzle,
  Rocket,
  RotateCcw,
  School,
  Scissors,
  Shield,
  Shirt,
  Signpost,
  Snowflake,
  Sparkles,
  Sprout,
  Star,
  Sun,
  Type,
  UserRound,
  Volume2,
  WandSparkles,
  Apple,
  Smile,
  MapPin,
  PenLine,
  Cake,
  CircleHelp,
  Baby,
  Users,
  Mouse,
  Volleyball,
  Ear,
  Bot,
  ThermometerSun,
  CloudSun,
  MountainSnow,
  Wind,
  Tractor,
  Carrot,
  Store,
  Pencil,
  Gamepad2,
  Bug,
  Fish,
  Eye,
  Plug,
  Landmark,
  Building2,
  Lightbulb,
  Grape,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Subject } from "@/lib/data";
import { useT } from "@/lib/i18n";

/* ------------------------------------------------------------------ */
/* Darslar bo‘yicha natija: hisobda saqlanadi, har qurilmada ko‘rinadi.  */
/* ------------------------------------------------------------------ */

/** Oldin natija faqat qurilmada turardi — o‘sha belgilar yo‘qolmasligi uchun o‘qiladi (yangisi yozilmaydi). */
function readLegacy(userId: string): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(`multikids-books-done:${userId}`) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

const best = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...a };
  for (const [id, stars] of Object.entries(b)) out[id] = Math.max(out[id] ?? 0, stars);
  return out;
};

/** Tugatilgan darslar: `{ topicId: yulduzlar }`, eng yaxshi natija. Mehmonda (userId yo‘q) — bo‘sh. */
export function useLessonProgress(userId: string | null, childId: string | null) {
  const key = userId ? `${userId}|${childId}` : null;
  const [state, setState] = useState<{ key: string | null; done: Record<string, number> }>({ key: null, done: {} });
  useEffect(() => {
    if (!key || !userId) return;
    let alive = true;
    const put = (done: Record<string, number>) => alive && setState((s) => ({ key, done: best(s.key === key ? s.done : readLegacy(userId), done) }));
    api<{ done: Record<string, number> }>("/api/books/progress")
      .then((r) => put(r.done))
      .catch(() => put({}));
    return () => {
      alive = false;
    };
  }, [key, userId]);
  const mark = useCallback((topicId: string, stars: number) => setState((s) => ({ key, done: best(s.key === key ? s.done : {}, { [topicId]: stars }) })), [key]);
  return { done: state.key === key ? state.done : {}, mark };
}

/* ------------------------------------------------------------------ */
/* Karta markazidagi belgi: daftar chizig‘idagi harf, raqam yoki ikonka. */
/* ------------------------------------------------------------------ */

type Tone = "sky" | "amber" | "rose" | "emerald" | "violet" | "orange" | "teal";

/** Ikonka doirasi ranglari (Tailwind sinflari to‘liq yozilgan — tozalanib ketmasin). */
const TONES: Record<Tone, string> = {
  sky: "bg-sky-100 text-sky-700",
  amber: "bg-amber-100 text-amber-700",
  rose: "bg-rose-100 text-rose-600",
  emerald: "bg-emerald-100 text-emerald-700",
  violet: "bg-violet-100 text-violet-700",
  orange: "bg-orange-100 text-orange-700",
  teal: "bg-teal-100 text-teal-700",
};

export type LessonVisual = { kind: "letter"; value: string } | { kind: "math"; value: string } | { kind: "icon"; icon: LucideIcon; tone: Tone };

/** Kalit so‘z (o‘zbekcha nomda) → mavzuga mos ikonka. Tartib muhim: aniqroq so‘zlar oldinda. */
const ICONS: [RegExp, LucideIcon, Tone][] = [
  // 2-sinf va 3-sinf O‘qish mavzulari
  [/^hello again/, Hand, "amber"],
  [/^transportation/, Bus, "amber"],
  [/^pets/, PawPrint, "orange"],
  [/^clothes|^kiyim va/, Shirt, "sky"],
  [/^rooms|^xonada|^bizning uyimiz|^teremok/, House, "orange"],
  [/^meals/, Salad, "emerald"],
  [/^activities/, Volleyball, "orange"],
  [/^in town|^shaharlar va|poytaxt|ulug‘ shahar|o‘zbekiston shaharlari|^loyiha: rossiya/, Building2, "sky"],
  [/^loyiha ishi: elektr|^ilm —|foydali ixtiro|tejamkorlik/, Lightbulb, "amber"],
  [/^tanishuv|^jonli suhbat/, Handshake, "emerald"],
  [/^mening$|^sening$/, Users, "rose"],
  [/^har xilmiz|jajji huquq|opa-singil/, Users, "rose"],
  [/^biz nimani o‘rganamiz|^filipok/, School, "orange"],
  [/^bittami yoki/, Hash, "violet"],
  [/^yoshing nechada/, Cake, "rose"],
  [/^onamizga|^onalar bayrami/, Heart, "rose"],
  [/^sirkda|karim polvon/, Dumbbell, "orange"],
  [/^yangi yil/, Gift, "rose"],
  [/^tana a’zolari|sodiq yordamchi|bizning sezgi|hunarning hidi/, Hand, "amber"],
  [/^yuvinish/, ShowerHead, "sky"],
  [/^maslenitsa|serquyosh/, Sun, "amber"],
  [/^kosmos/, Rocket, "violet"],
  [/^chayon va|qo‘ng‘iz/, Bug, "emerald"],
  [/sichqonlar/, Mouse, "violet"],
  [/^jonli burchak/, PawPrint, "orange"],
  [/^sholg‘om/, Carrot, "orange"],
  [/noyob mo‘jiza|aksini ko‘rish|uch ko‘zli/, Eye, "sky"],
  [/olamni tinglayman/, Ear, "amber"],
  [/^burun/, Wind, "teal"],
  [/uydagi yordamchi/, Plug, "violet"],
  [/^bular nimadan/, Box, "amber"],
  [/^qizil kitob|boyliklarni tejaylik|tabiatni asrash|ekologik|jonsiz tabiat|bir-biriga bog‘liq|noyob tabiati/, Sprout, "emerald"],
  [/osmon ostidagi muzey/, Landmark, "amber"],
  [/^gulzor/, Flower2, "rose"],
  [/^«uzum»/, Grape, "violet"],
  [/^oshxona/, CookingPot, "teal"],
  [/^tog‘lar/, MountainSnow, "sky"],
  [/^kuz$/, Leaf, "orange"],
  [/kuzatar fasllar/, CalendarDays, "violet"],
  [/^baliq ovida/, Fish, "sky"],
  [/^chin va/, BadgeCheck, "emerald"],
  [/mayoq/, Signpost, "orange"],
  // Ingliz tili (darslar nomi inglizcha)
  [/^hello\. my name/, Hand, "amber"],
  [/^how are you/, Smile, "amber"],
  [/where are you from/, MapPin, "rose"],
  [/^it's a pen/, PenLine, "sky"],
  [/how old are you/, Cake, "rose"],
  [/what's this/, CircleHelp, "violet"],
  [/my mother/, Users, "rose"],
  [/i have a sister/, Baby, "rose"],
  [/sister is little/, Mouse, "violet"],
  [/i'm a boy/, UserRound, "sky"],
  [/i have a friend/, Handshake, "emerald"],
  [/he's seven/, Cake, "amber"],
  [/i have a ball/, Volleyball, "orange"],
  [/it's purple/, Palette, "violet"],
  [/i like it/, Heart, "rose"],
  [/touch your nose/, Ear, "amber"],
  [/left hand/, Hand, "sky"],
  [/robot, jump/, Bot, "teal"],
  [/winter is white|colour is winter/, Snowflake, "sky"],
  [/it's warm/, ThermometerSun, "orange"],
  [/what's the weather/, CloudSun, "sky"],
  [/i can ski/, MountainSnow, "sky"],
  [/fly a kite/, Wind, "teal"],
  [/i have a horse|on the farm/, Tractor, "amber"],
  [/has a sheep/, PawPrint, "amber"],
  [/i'm a tiger|in the zoo/, PawPrint, "orange"],
  [/two wings/, Bird, "sky"],
  [/carrot|cucumber|pumpkins/, Carrot, "orange"],
  [/i like apples|is it a fruit/, Apple, "rose"],
  [/at the market/, Store, "emerald"],
  [/draw a cat/, Pencil, "violet"],
  [/i can count/, Hash, "sky"],
  [/we can play/, Gamepad2, "emerald"],
  [/magic wand|magic watermelon/, WandSparkles, "violet"],
  [/little mook/, Crown, "amber"],
  // Tabiiy fanlar
  [/hasharot/, Bug, "emerald"],
  [/baliqlar/, Fish, "sky"],
  [/bakteriya/, FlaskConical, "teal"],
  [/sutemizuvchi|sudralib/, PawPrint, "orange"],
  [/harorat|issiq joy/, ThermometerSun, "orange"],
  [/sovuq joy/, Snowflake, "sky"],
  [/ob-havo/, CloudSun, "sky"],
  [/quyosh tizimi/, Sun, "amber"],
  [/yer sayyorasi/, Globe, "sky"],
  [/maktabga yo‘l|ko‘chada/, TrafficCone, "orange"],
  [/o‘zim haqimda/, UserRound, "sky"],
  [/sinfda/, School, "orange"],
  [/o‘simlik/, Sprout, "emerald"],
  [/o‘rmon|o‘tloq/, Trees, "emerald"],
  [/kuzda|kuz/, Leaf, "orange"],
  [/yil fasllari/, CalendarDays, "violet"],
  [/tabiat hodisalari/, CloudLightning, "sky"],
  [/idish/, CookingPot, "teal"],
  [/^non/, Wheat, "amber"],
  [/xavfsiz uy/, ShieldCheck, "emerald"],
  [/transport/, Bus, "amber"],
  [/telefon/, Smartphone, "sky"],
  [/gigiyena/, ShowerHead, "sky"],
  [/taomlar/, Salad, "emerald"],
  [/uyqu/, BedDouble, "violet"],
  [/sport/, Dumbbell, "orange"],
  [/sog‘liq/, HeartPulse, "rose"],
  [/uyda/, House, "orange"],
  [/navro‘z|sumalak/, Flower2, "rose"],
  [/meva/, Apple, "rose"],
  [/qush/, Bird, "sky"],
  [/jonivor|hayvon/, PawPrint, "orange"],
  [/suv/, Droplet, "sky"],
  [/yulduz/, Star, "amber"],
  [/koinot|parvoz/, Rocket, "violet"],
  [/kitob|o‘qish/, BookOpen, "teal"],
  [/maktab|birinchi sinf/, School, "orange"],
  [/o‘zbekiston|vatan|yurt|diyor/, Flag, "sky"],
  [/himoyachi|qalqon/, Shield, "teal"],
  [/sohibqiron|bobur|ajdod/, Crown, "amber"],
  [/bobo/, UserRound, "orange"],
  [/onajon|ona\b(?! tili)/, Heart, "rose"],
  [/oila|sevgan odamlar/, House, "orange"],
  [/ertak/, WandSparkles, "violet"],
  [/topishmoq/, Puzzle, "violet"],
  [/qo‘shiq/, Music, "rose"],
  [/xabar/, Mail, "sky"],
  [/sovg‘a/, Gift, "rose"],
  [/kiyin/, Shirt, "sky"],
  [/vaqt/, Clock, "teal"],
  [/maqtan/, Megaphone, "orange"],
  [/rostgo‘y/, BadgeCheck, "emerald"],
  [/orasta/, Sparkles, "sky"],
  [/yomon odat/, Ban, "rose"],
  [/yaxshilik|ajoyib so‘z/, HandHeart, "rose"],
  [/odob/, Handshake, "teal"],
  [/aql|zukko|rivoyat/, Brain, "violet"],
  [/fan\b|fan yo‘lida|mashg‘ulot/, FlaskConical, "teal"],
  // Fasllar — umumiyroq so‘zlar, shuning uchun aniqroq mavzulardan keyin
  [/(^|[^‘’'a-z])qish(?!loq)|qor/, Snowflake, "sky"],
  [/bahor|ko‘klam|boychechak/, Flower, "rose"],
  [/yoz\b|yoz —/, Sun, "amber"],
  [/salom/, Hand, "amber"],
  [/olam/, Globe, "sky"],
  [/tinish|nuqta|undov|so‘roq/, MessageCircleQuestion, "violet"],
  [/ism|familiya/, IdCard, "teal"],
  [/joy nom/, Signpost, "orange"],
  [/harakat|nima qil/, Footprints, "orange"],
  [/rang|ta’m|belgi|qanday|qanaqa/, Palette, "rose"],
  [/sanoq|miqdor/, Hash, "violet"],
  [/tartib/, ListOrdered, "violet"],
  [/shaxs|kim\?/, UserRound, "sky"],
  [/narsa|nima\?/, Box, "amber"],
  [/bo‘g‘in/, Scissors, "violet"],
  [/tovush/, Volume2, "sky"],
  [/nutq|til\b|ona tili/, MessageCircle, "teal"],
  [/matn/, FileText, "teal"],
  [/gap/, MessageSquareText, "sky"],
  [/so‘z|alifbo|harf|qahramon/, Type, "violet"],
];

const SUBJECT_ICON: Record<Subject, LucideIcon> = {
  "native-language": Type,
  reading: BookOpen,
  mathematics: Calculator,
  "natural-science": Sprout,
  english: Languages,
  russian: Languages,
};

const MATH_SIGNS = ["1+2", "5", "△", "×", "10", "−", "○", "="];

/** Matematika darsi nomidagi kalit so‘z → karta markazidagi belgi. */
const MATH_WORDS: [RegExp, string][] = [
  [/noma’lum/, "□"],
  // 2-sinf mavzulari
  [/^tenglamalar$/, "x = ?"],
  [/^metr, |, millimetr/, "sm"],
  [/^yuzlik\./, "100"],
  [/^teskari amallar/, "+ −"],
  [/^mantiqiy/, "?"],
  [/^uch xonali sonlarni taqqoslash/, "<>"],
  [/^uch xonali sonlarni qo‘shish( \(\d\))?$/, "+"],
  [/^uch xonali sonlarni ayirish( \(\d\))?$/, "−"],
  // 3–4-sinf mavzulari
  [/kesma/, "•—•"],
  [/masala/, "?"],
  [/perimetr/, "P"],
  [/yuz(i|ni|ning)( |$)/, "S"],
  [/taqsimot/, "a(b+c)"],
  [/xona qo‘shiluvchi/, "10+2"],
  [/narx/, "so‘m"],
  [/soat|minut|sekund/, "12:00"],
  [/uzunlik/, "sm"],
  [/ko‘paytirish va bo‘lish/, "× ÷"],
  [/ko‘paytirish/, "×"],
  [/burchakli bo‘lish|bo‘lish( |$)|bo‘lishning|bo‘luvchi|qoldiq/, "÷"],
  [/qo‘shish va ayirish/, "+ −"],
  [/to‘rtburchak/, "▭"],
  [/amaliy/, "1+2"],
  [/^nol bilan/, "0"],
  [/uch xonali/, "123"],
  [/ko‘p xonali sonlar$|o‘qilishi/, "1 234"],
  [/qavs/, "( )"],
  [/ayirish hadlari/, "a−b"],
  [/hadlari/, "a+b"],
  [/o‘rin almashtirish/, "a+b"],
  [/bog‘l/, "+ −"],
  [/guruhlash/, "(+)"],
  [/ayirish/, "−"],
  [/qo‘shish/, "+"],
  [/taqqoslash/, "<>"],
  [/shakl/, "△"],
  [/chiziq|kesma|nuqta/, "•—•"],
  [/juft va toq/, "2 3"],
  [/natural/, "1 2 3"],
  [/yaxlit/, "10"],
  [/ifoda/, "3+4"],
  [/masala/, "?"],
  [/sanog‘i|sanoq/, "1 2 3"],
  [/guruh/, "○○○"],
  [/o‘xshashlik/, "="],
  [/joylashish/, "↑↓"],
  [/ketma-ketlik/, "1→2"],
  [/xossalari/, "◯△"],
];

/** Mavzu nomidan (o‘zbekcha) karta markazidagi belgini topadi. */
export function lessonVisual(subject: Subject, titleUz: string, lesson = 0): LessonVisual {
  const title = titleUz.trim();
  const low = title.toLowerCase();

  if (subject === "mathematics") {
    const range = title.match(/(\d+) dan (\d+) gacha/);
    if (range) return { kind: "math", value: `${range[1]}–${range[2]}` };
    const pair = title.match(/^(\d+) va (\d+) sonlari/);
    if (pair) return { kind: "math", value: `${pair[1]} ${pair[2]}` };
    const word = MATH_WORDS.find(([re]) => re.test(low));
    if (word) return { kind: "math", value: word[1] };
    const digit = title.match(/\d+/);
    return { kind: "math", value: digit ? digit[0] : MATH_SIGNS[lesson % MATH_SIGNS.length] };
  }

  if (subject === "native-language") {
    // «[o] tovushi. O harfi», «J tovush va harfi», «A va O unlisi», «ng, sh, ch harf birikmasi»
    const letter =
      title.match(/^\[[^\]]+\] tovushi\. (\S+) harfi$/)?.[1] ??
      title.match(/^(\S{1,2}) tovush va harfi/)?.[1] ??
      title.match(/^(\S{1,2}),\s*\S{1,2},\s*\S{1,2} harf/)?.[1];
    if (letter) return { kind: "letter", value: letter };
    const pair = title.match(/^(\S{1,2}) va (\S{1,2})(\s|$)/);
    if (pair && pair[1] === pair[1].toUpperCase()) return { kind: "letter", value: `${pair[1]} ${pair[2]}` };
    if (/^tutuq belgisi/i.test(title)) return { kind: "letter", value: "ʼ" };
  }

  for (const [re, icon, tone] of ICONS) if (re.test(low)) return { kind: "icon", icon, tone };
  return { kind: "icon", icon: SUBJECT_ICON[subject], tone: "teal" };
}

/** Karta pastidagi qisqa, bolaga tushunarli nom (to‘liq nom aria-label va title’da qoladi). */
export function shortTitle(title: string): string {
  const quoted = title.match(/«([^»]+)»/)?.[1];
  if (quoted) return quoted;
  // «[o] tovushi. O harfi» → «O harfi»; «[o] звук. Буква О» → «Буква О»
  const afterSound = title.match(/^\[[^\]]+\][^.]*\.\s*(.+)$/)?.[1];
  if (afterSound) return afterSound;
  return title;
}

/** «Bo‘lim yuzasidan takrorlash: Qish» → «Qish». */
export const reviewTitle = (title: string) => title.replace(/^[^:]*:\s*/, "");

/** Harf — husnixat daftaridagidek uch chiziq ustida. */
function CopybookLetter({ value }: { value: string }) {
  const size = value.length > 3 ? "text-3xl" : value.length > 1 ? "text-4xl" : "text-5xl";
  return (
    <span className="relative grid h-20 w-full max-w-28 place-items-center">
      <span className="absolute inset-x-0 top-[22%] border-t border-dashed border-sky-300" />
      <span className="absolute inset-x-0 top-1/2 border-t border-sky-200" />
      <span className="absolute inset-x-0 bottom-[22%] border-t-2 border-rose-300" />
      <span className={`relative font-black leading-none text-blue-800 ${size}`}>{value}</span>
    </span>
  );
}

function Visual({ visual }: { visual: LessonVisual }) {
  if (visual.kind === "letter") return <CopybookLetter value={visual.value} />;
  if (visual.kind === "math")
    return <span className={`grid size-20 place-items-center rounded-full bg-violet-100 font-black text-violet-700 ${visual.value.length > 2 ? "text-2xl" : "text-4xl"}`}>{visual.value}</span>;
  const Icon = visual.icon;
  return (
    <span className={`grid size-20 place-items-center rounded-full ${TONES[visual.tone]}`}>
      <Icon className="size-10" strokeWidth={1.9} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Bo‘lim (yig‘iladigan blok).                                          */
/* ------------------------------------------------------------------ */

export function ChapterAccordion({
  index,
  title,
  count,
  doneCount,
  open,
  onToggle,
  children,
}: {
  /** Bo‘limning darslikdagi tartib raqami (1, 2, 3…). */
  index: number;
  title: string;
  count: number;
  doneCount: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const reduce = useReducedMotion();
  const panelId = useId();
  const countId = useId();
  const complete = count > 0 && doneCount >= count;
  return (
    <section className={`rounded-3xl transition-colors ${open ? "bg-blue-50/60" : "bg-white hover:bg-blue-50/40"}`}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-describedby={countId}
          onClick={onToggle}
          className="flex min-h-16 w-full items-center gap-3 rounded-3xl px-3 py-3 text-left outline-none focus-visible:ring-4 focus-visible:ring-blue-300 sm:px-4"
        >
          <span
            aria-hidden
            className={`grid size-10 shrink-0 place-items-center rounded-full text-lg font-black ${complete ? "bg-emerald-500 text-white" : open ? "bg-blue-600 text-white" : "bg-blue-100 text-blue-800"}`}
          >
            {complete ? <Check className="size-5" strokeWidth={3.5} /> : index}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-black leading-tight text-blue-950">{title}</span>
            {doneCount > 0 && (
              <span aria-hidden className="mt-1.5 block h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-blue-100">
                <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((doneCount / count) * 100)}%` }} />
              </span>
            )}
          </span>
          <span id={countId} aria-hidden className="shrink-0 text-sm font-extrabold text-slate-500">
            {t("{n} ta dars", { n: doneCount > 0 ? `${doneCount}/${count}` : count })}
          </span>
          <ChevronDown aria-hidden className={`size-6 shrink-0 text-blue-700 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2.75} />
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            key="panel"
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <ul className="grid grid-cols-2 gap-3 px-3 pb-4 pt-1 sm:grid-cols-3 sm:px-4 md:grid-cols-4">{children}</ul>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Dars kartasi va bo‘lim oxiridagi «Takrorlash» qatori.                */
/* ------------------------------------------------------------------ */

export type LessonCardProps = {
  lesson?: number;
  /** To‘liq nom: ekranda qisqartiriladi, lekin aria-label va title’da to‘liq qoladi. */
  title: string;
  /** Ekrandagi nom (masalan, qidirilgan so‘z ajratilgan). Berilmasa — shortTitle(title). */
  label?: ReactNode;
  visual: LessonVisual;
  questions: number;
  done?: number;
  active?: boolean;
  note?: string;
  disabled?: boolean;
  onClick: () => void;
};

export function LessonCard({ lesson, title, label, visual, questions, done, active, note, disabled, onClick }: LessonCardProps) {
  const t = useT();
  const finished = done != null;
  const aria = [lesson != null ? t("{n}-dars", { n: lesson }) : null, title, t("{n} ta savol", { n: questions }), active ? t("Boshlash") : null, finished ? t("Bajarilgan") : null]
    .filter(Boolean)
    .join(", ");
  return (
    <li className="h-full">
      <motion.button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={aria}
        title={title}
        whileTap={disabled ? undefined : { scale: 0.97 }}
        className={`relative flex h-full min-h-48 w-full flex-col items-center rounded-[1.4rem] p-4 text-center outline-none transition-colors focus-visible:ring-4 focus-visible:ring-blue-300 disabled:opacity-60 ${
          active ? "border-2 border-emerald-500 bg-white" : finished ? "border-2 border-transparent bg-emerald-50 hover:border-emerald-200" : "border-2 border-transparent bg-white hover:border-blue-200"
        }`}
      >
        <span className="flex w-full items-center justify-between text-xs font-extrabold text-slate-500">
          <span className="tabular-nums">{lesson != null ? t("{n}-dars", { n: lesson }) : ""}</span>
          {finished ? (
            <span className="grid size-6 place-items-center rounded-full bg-emerald-500 text-white">
              <Check aria-hidden className="size-3.5" strokeWidth={4} />
            </span>
          ) : (
            <span className="tabular-nums">{t("{n} savol", { n: questions })}</span>
          )}
        </span>

        <span aria-hidden className="my-3 grid w-full flex-1 place-items-center">
          <Visual visual={visual} />
        </span>

        <span className="line-clamp-2 text-[15px] font-extrabold leading-snug text-blue-950">{label ?? shortTitle(title)}</span>
        {note && <span className="mt-1 line-clamp-1 text-xs font-extrabold text-amber-700">{note}</span>}
        {active && (
          <span aria-hidden className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1 text-xs font-black text-white">
            <Play className="size-3 fill-current" /> {t("Boshlash")}
          </span>
        )}
      </motion.button>
    </li>
  );
}

export function ReviewBanner({ title, label, questions, done, disabled, onClick }: { title: string; label?: ReactNode; questions: number; done?: number; disabled?: boolean; onClick: () => void }) {
  const t = useT();
  return (
    <li className="col-span-full">
      <motion.button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={`${title}, ${t("{n} ta savol", { n: questions })}`}
        whileTap={disabled ? undefined : { scale: 0.99 }}
        className="flex w-full items-center gap-3 rounded-[1.4rem] bg-amber-100 px-4 py-3 text-left text-amber-950 outline-none transition-colors hover:bg-amber-200 focus-visible:ring-4 focus-visible:ring-amber-400 disabled:opacity-60"
      >
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-amber-400 text-amber-950">
          {done != null ? <Check className="size-6" strokeWidth={3.5} /> : <RotateCcw className="size-6" strokeWidth={2.75} />}
        </span>
        <span className="min-w-0 flex-1 text-base font-black leading-snug">
          {t("Takrorlash")}: {label ?? reviewTitle(title)}
        </span>
        <span className="shrink-0 whitespace-nowrap text-sm font-extrabold text-amber-800">{t("{n} ta savol", { n: questions })}</span>
      </motion.button>
    </li>
  );
}
