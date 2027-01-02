"use client";

import { useT } from "@/lib/i18n";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BookOpen, ChartColumn, CircleAlert, CircleCheck, ClipboardList, House, Lock, LogIn, LogOut, Swords, ChessKnight, Menu, Moon, PanelLeftClose, PanelLeftOpen, ShieldCheck, Sun, TriangleAlert, UserRound, WifiOff, X, type LucideIcon } from "lucide-react";
import { rememberNext, useAuth } from "@/lib/auth";
import { api, childStore } from "@/lib/api";
import { readAppearance, saveAppearance } from "@/lib/appearance";
import { useOnline } from "@/lib/online";
import { LanguageSwitcher } from "./LanguageSwitcher";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; loading?: boolean };

const variants = {
  primary: "bg-blue-600 text-white shadow-[0_6px_0_var(--color-blue-800)] hover:bg-blue-500 active:translate-y-[4px] active:shadow-[0_2px_0_var(--color-blue-800)]",
  secondary: "bg-white text-blue-700 ring-2 ring-blue-200 shadow-[0_5px_0_var(--color-blue-200)] hover:ring-blue-300 active:translate-y-[3px] active:shadow-[0_2px_0_var(--color-blue-200)]",
  soft: "bg-blue-100 text-blue-900 shadow-[0_4px_0_var(--color-blue-200)] hover:bg-blue-200 active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-blue-200)]",
  ghost: "text-blue-700 hover:bg-blue-50",
};

/** Matn ichidagi ikonka: shrift o‘lchamiga moslashadi. */
export function Ico({ icon: I, className = "" }: { icon: LucideIcon; className?: string }) {
  return <I aria-hidden strokeWidth={2.25} className={`inline-block size-[1.15em] shrink-0 align-[-0.2em] ${className}`} />;
}

export const btnClass =(variant: keyof typeof variants = "primary") =>
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-6 text-base font-extrabold transition disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]}`;

export function Button({ variant = "primary", loading, className = "", children, disabled, ...rest }: BtnProps) {
  return (
    <button className={`${btnClass(variant)} ${className}`} disabled={disabled || loading} {...rest}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <div className={`rounded-3xl bg-white p-5 shadow-[0_6px_0_var(--color-blue-100)] ring-2 ring-blue-100 sm:p-6 ${className}`}>{children}</div>;
}

export function Logo({ locked = false, compact = false, iconOnly = false }: { locked?: boolean; compact?: boolean; iconOnly?: boolean }) {
  const t = useT();
  const content = (
    <>
      <span className="brand-mark grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blue-500 text-white shadow-[0_4px_0_var(--color-blue-700)]">{t("M")}</span>
      <span className={iconOnly ? "sr-only" : compact ? "max-[400px]:sr-only" : ""}>{t("MultiKids")}</span>
    </>
  );
  // Tugallanmagan testda logotip havola emas — sahifadan chiqib ketish yo‘li yo‘q.
  if (locked) return <div className="flex items-center gap-2 text-xl font-black text-blue-700">{content}</div>;
  return (
    <Link href="/" className="flex items-center gap-2 text-xl font-black text-blue-700">
      {content}
    </Link>
  );
}

/** Parol ko‘zi: bosilganda ko‘z pirpiraydi, yashirilganda ustiga chiziq tortiladi. */
function EyeToggleIcon({ open }: { open: boolean }) {
  const still = useReducedMotion();
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6"
      whileTap={still ? undefined : { scale: 0.8 }}
    >
      <motion.g key={String(open)} style={{ originX: "50%", originY: "50%" }} initial={still ? false : { scaleY: 0.1 }} animate={{ scaleY: 1 }} transition={{ type: "spring", stiffness: 420, damping: 16 }}>
        <path d="M2.1 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.8 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.8 0" />
        <circle cx="12" cy="12" r="3" />
      </motion.g>
      <motion.path d="M4 3.5 20 20.5" initial={false} animate={{ pathLength: open ? 0 : 1, opacity: open ? 0 : 1 }} transition={{ duration: still ? 0 : 0.25, ease: "easeOut" }} />
    </motion.svg>
  );
}

export function Field({
  label,
  error,
  type = "text",
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const t = useT();
  const [show, setShow] = useState(false);
  const isPwd = type === "password";
  const id = rest.name;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPwd && show ? "text" : type}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          className={`h-13 w-full rounded-2xl border-2 bg-blue-50/40 ${isPwd ? "pl-4 pr-13" : "px-4"} py-3 text-base outline-none transition focus:border-blue-500 focus:bg-white ${error ? "border-red-400" : "border-blue-100"}`}
          {...rest}
        />
        {isPwd && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-blue-700 transition-colors hover:bg-blue-100"
            title={show ? t("Parolni yashirish") : t("Parolni ko‘rsatish")}
            aria-label={show ? t("Parolni yashirish") : t("Parolni ko‘rsatish")}
          >
            <EyeToggleIcon open={show} />
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1 text-sm font-semibold text-red-600">
          <Ico icon={TriangleAlert} /> {error}
        </p>
      )}
    </div>
  );
}

export function Alert({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "info" }) {
  return (
    <div role="alert" className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold ${tone === "error" ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-blue-50 text-blue-800 ring-1 ring-blue-200"}`}>
      {tone === "error" ? <CircleAlert aria-hidden className="mt-px size-[1.15em] shrink-0" strokeWidth={2.5} /> : <CircleCheck aria-hidden className="mt-px size-[1.15em] shrink-0" strokeWidth={2.5} />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function PageLoader() {
  const t = useT();
  return (
    <div className="grid flex-1 place-items-center py-24" role="status">
      <div className="h-14 w-14 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
      <span className="sr-only">{t("Yuklanmoqda…")}</span>
    </div>
  );
}

const subscribeTheme = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};

// Kompyuterdagi yon panel yig‘ilganmi: <html data-sidebar="collapsed">, qurilmada eslab qolinadi (boot skripti — appearance.ts).
const SIDEBAR_KEY = "multikids-sidebar";
const subscribeSidebar = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => o.disconnect();
};
let sidebarTimer = 0;
function setSidebarCollapsed(v: boolean) {
  document.documentElement.dataset.sidebarMoving = "";
  window.clearTimeout(sidebarTimer);
  sidebarTimer = window.setTimeout(() => delete document.documentElement.dataset.sidebarMoving, 350);
  if (v) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  try {
    if (v) localStorage.setItem(SIDEBAR_KEY, "collapsed");
    else localStorage.removeItem(SIDEBAR_KEY);
  } catch {}
}

export function ThemeToggle() {
  const t = useT();
  const dark = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme === "dark", () => false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={t("Qorong‘i mavzu")}
      onClick={() => saveAppearance({ ...readAppearance(), theme: dark ? "light" : "dark" })}
      className="relative inline-flex h-10 w-19 shrink-0 items-center justify-between rounded-full bg-blue-950/75 px-1 text-lg ring-2 ring-white/70"
    >
      <span aria-hidden className={`absolute left-1 top-1 h-8 w-8 rounded-full bg-[#f7faf8] shadow-md transition-transform duration-300 ${dark ? "translate-x-9" : ""}`} />
      <span aria-hidden className={`relative grid h-8 w-8 place-items-center ${dark ? "text-amber-200" : "text-amber-500"}`}>
        <Sun className="size-5" strokeWidth={2.5} />
      </span>
      <span aria-hidden className={`relative grid h-8 w-8 place-items-center ${dark ? "text-indigo-500" : "text-indigo-200"}`}>
        <Moon className="size-5" strokeWidth={2.5} />
      </span>
    </button>
  );
}

const NAV_LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Bosh sahifa", icon: House },
  { href: "/tests", label: "Testlar", icon: ClipboardList },
  { href: "/darsliklar", label: "Darsliklar", icon: BookOpen },
  { href: "/duel", label: "Duel", icon: Swords },
  { href: "/shaxmat", label: "Shaxmat", icon: ChessKnight },
  { href: "/progress", label: "Natijalar", icon: ChartColumn },
  { href: "/profile", label: "Profil", icon: UserRound },
  { href: "/parent", label: "Ota-onalar", icon: ShieldCheck },
];

/**
 * Asosiy menyu: kompyuterda chapdagi doimiy yon panel, telefonda tepadagi panel va chapdan chiquvchi menyu.
 * `locked` — aralash test yoki imtihon davomida: menyu, havolalar va chiqish tugmasi olib tashlanadi.
 */
export function AppHeader({ locked = false }: { locked?: boolean }) {
  const t = useT();
  const { user, loading, logout } = useAuth();
  const guest = !loading && !user;
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const online = useOnline();
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const [kids, setKids] = useState<{ id: string; name: string }[]>([]);
  const [activeKid, setActiveKid] = useState("");
  useEffect(() => {
    if (!user) return;
    api<{ children: { id: string; name: string }[]; activeId: string }>("/api/children")
      .then((r) => {
        setKids(r.children);
        setActiveKid(r.activeId);
      })
      .catch(() => {});
  }, [user]);
  const switchKid = (id: string) => {
    childStore.set(id);
    // Sahifani to‘liq yangilaymiz: oldingi bola ma’lumoti xotirada qolib, aralashib ketmasin.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/dashboard";
  };
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const doLogout = () => {
    logout();
    router.push("/login");
  };
  // Mehmon ham menyuni ko‘radi (sayt ochiq); shaxsiy bo‘limlar ichida ro‘yxatdan o‘tish taklif qilinadi.
  const showNav = (!!user || guest) && !locked;
  const navLinks = guest ? NAV_LINKS.map((l) => (l.href === "/dashboard" ? { ...l, href: "/" } : l)) : NAV_LINKS;
  const isActiveLink = (href: string) => (href === "/" ? pathname === "/" : isActive(href));
  const collapsed = useSyncExternalStore(subscribeSidebar, () => document.documentElement.dataset.sidebar === "collapsed", () => false);
  const dark = useSyncExternalStore(subscribeTheme, () => document.documentElement.dataset.theme === "dark", () => false);

  const collapseBtn = (mini: boolean) => (
    <button
      type="button"
      onClick={() => setSidebarCollapsed(!mini)}
      aria-label={mini ? t("Yon panelni ochish") : t("Yon panelni yopish")}
      title={mini ? t("Yon panelni ochish") : t("Yon panelni yopish")}
      aria-expanded={!mini}
      className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200 transition hover:bg-blue-100 hover:text-blue-900"
    >
      {mini ? <PanelLeftOpen aria-hidden className="size-5" /> : <PanelLeftClose aria-hidden className="size-5" />}
    </button>
  );

  /** Ixcham (yig‘ilgan) yon panel: faqat ikonkalar, nomlar — maslahat (title) va ekran o‘quvchilari uchun. */
  const miniPanel = () => (
    <div className="flex min-h-full flex-col items-center gap-4 px-3 py-4">
      <Logo locked={locked} iconOnly />
      {collapseBtn(true)}
      {locked && (
        <span title={t("Test tugamaguncha chiqib bo‘lmaydi")} className="grid size-10 place-items-center rounded-xl bg-amber-100 text-amber-900">
          <Lock aria-hidden className="size-5" />
          <span className="sr-only">{t("Test tugamaguncha chiqib bo‘lmaydi")}</span>
        </span>
      )}
      {showNav && (
        <nav aria-label={t("Asosiy menyu")} className="flex flex-col items-center gap-1.5 border-t border-blue-100 pt-4">
          {navLinks.map((l) => {
            const on = isActiveLink(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                title={t(l.label)}
                aria-current={on ? "page" : undefined}
                className={`grid size-12 place-items-center rounded-2xl transition ${on ? "bg-blue-600 text-white shadow-[0_4px_0_var(--color-blue-800)]" : "text-blue-600 hover:bg-blue-100/70 hover:text-blue-900"}`}
              >
                <l.icon aria-hidden strokeWidth={2.25} className="size-5" />
                <span className="sr-only">{t(l.label)}</span>
              </Link>
            );
          })}
        </nav>
      )}
      <div className="mt-auto flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => saveAppearance({ ...readAppearance(), theme: dark ? "light" : "dark" })}
          aria-label={t("Qorong‘i mavzu")}
          title={t("Qorong‘i mavzu")}
          className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100"
        >
          {dark ? <Moon aria-hidden className="size-5" /> : <Sun aria-hidden className="size-5 text-amber-500" />}
        </button>
        {guest && (
          <Link href="/login" onClick={() => rememberNext(pathname)} aria-label={t("Kirish")} title={t("Kirish")} className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white hover:bg-blue-500">
            <LogIn aria-hidden className="size-5" />
          </Link>
        )}
        {showNav && user && (
          <>
            <span title={user.name} aria-hidden className="grid size-10 place-items-center rounded-full bg-blue-600 text-lg font-black text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <button type="button" onClick={doLogout} aria-label={t("Chiqish")} title={t("Chiqish")} className="grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600">
              <LogOut aria-hidden className="size-5" />
            </button>
          </>
        )}
      </div>
    </div>
  );

  const panel = (onNavigate?: () => void) => (
    <div className="flex min-h-full flex-col gap-6 p-4">
      <div className="flex items-center justify-between gap-2 px-1 pt-1">
        <Logo locked={locked} />
        {!onNavigate && collapseBtn(false)}
      </div>
      {locked && (
        <p className="rounded-2xl bg-amber-100 px-3 py-2.5 text-sm font-extrabold text-amber-900">
          <Ico icon={Lock} /> {t("Test tugamaguncha chiqib bo‘lmaydi")}
        </p>
      )}
      {showNav && kids.length > 1 && (
        <label className="block">
          <span className="mb-1.5 block px-1 text-xs font-extrabold uppercase tracking-wide text-slate-500">{t("Bola profili")}</span>
          <select value={activeKid} onChange={(e) => switchKid(e.target.value)} className="w-full rounded-xl border-2 border-blue-200 bg-white px-3 py-2 text-sm font-bold text-blue-800">
            {kids.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {showNav && (
        <nav aria-label={t("Asosiy menyu")} className="flex flex-col gap-1.5">
          {navLinks.map((l) => {
            const on = isActiveLink(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                onClick={onNavigate}
                aria-current={on ? "page" : undefined}
                className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 font-bold transition ${on ? "bg-blue-600 text-white shadow-[0_4px_0_var(--color-blue-800)]" : "text-slate-700 hover:bg-blue-100/70 hover:text-blue-900"}`}
              >
                <l.icon aria-hidden strokeWidth={2.25} className={`size-5 shrink-0 ${on ? "" : "text-blue-600"}`} />
                {t(l.label)}
              </Link>
            );
          })}
        </nav>
      )}
      <div className="mt-auto space-y-3">
        {/* Telefonda til tanlash yuqori paneldagi menyu tugmasi yonida, shuning uchun ochiladigan menyuda takrorlanmaydi. */}
        <div className={`flex items-center gap-2 ${onNavigate ? "justify-end" : "justify-between"}`}>
          {!onNavigate && <LanguageSwitcher />}
          <ThemeToggle />
        </div>
        {guest && (
          <div className="space-y-2 rounded-2xl bg-blue-50 p-3 ring-1 ring-blue-100">
            <p className="text-sm font-bold text-slate-600">{t("Natijalar saqlanishi uchun hisob oching")}</p>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/register" onClick={() => { rememberNext(pathname); onNavigate?.(); }} className="grid min-h-11 place-items-center rounded-xl bg-blue-600 px-2 text-center text-sm font-extrabold text-white hover:bg-blue-500">
                {t("Ro‘yxatdan o‘tish")}
              </Link>
              <Link href="/login" onClick={() => { rememberNext(pathname); onNavigate?.(); }} className="grid min-h-11 place-items-center rounded-xl bg-white px-2 text-sm font-extrabold text-blue-700 ring-2 ring-blue-200 hover:ring-blue-300">
                {t("Kirish")}
              </Link>
            </div>
          </div>
        )}
        {showNav && user && (
          <div className="flex items-center gap-3 rounded-2xl bg-blue-50 p-3 ring-1 ring-blue-100">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-600 text-lg font-black text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-extrabold text-blue-950">{user.name}</p>
              {user.child && (
                <p className="text-xs font-bold leading-snug text-slate-500">
                  {t("{n}-daraja", { n: user.child.level })} · {t(user.child.levelTitle)}
                </p>
              )}
            </div>
            <button type="button" onClick={doLogout} aria-label={t("Chiqish")} title={t("Chiqish")} className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600">
              <LogOut aria-hidden className="size-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className={`app-sidebar fixed inset-y-0 left-0 z-30 hidden overflow-y-auto overflow-x-hidden border-r border-blue-100 bg-white/90 transition-[width] duration-300 lg:block ${collapsed ? "w-20" : "w-72"}`}>
        {collapsed ? miniPanel() : panel()}
      </aside>

      <header className="sticky top-0 z-30 px-2 pt-2 sm:px-4 sm:pt-3 lg:hidden">
        <div className="flex items-center justify-between gap-2 rounded-3xl bg-blue-100 px-3 py-2.5 shadow-[0_10px_28px_-14px_rgb(19_41_29/0.35)] ring-1 ring-blue-200/70">
          <Logo locked={locked} compact />
          {locked ? (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-extrabold text-amber-900">
              <Ico icon={Lock} /> {t("Test tugamaguncha chiqib bo‘lmaydi")}
            </span>
          ) : showNav ? (
            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-label={t("Menyu")} className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-800 ring-1 ring-blue-200">
                <Menu aria-hidden className="size-5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
          )}
        </div>
      </header>

      <AnimatePresence>
        {showNav && open && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={t("Menyu")}>
            <motion.button type="button" aria-label={t("Yopish")} onClick={() => setOpen(false)} className="absolute inset-0 bg-blue-950/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-white shadow-2xl" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "tween", duration: 0.22 }}>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("Yopish")} className="absolute right-3 top-4 grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-blue-50">
                <X aria-hidden className="size-5" />
              </button>
              {panel(() => setOpen(false))}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {!online && (
        <div role="status" className="fixed bottom-3 left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 rounded-2xl bg-amber-100 px-4 py-2.5 text-center text-sm font-bold text-amber-900 shadow-lg ring-1 ring-amber-200 lg:left-[calc(50%+9rem)]">
          <Ico icon={WifiOff} /> {t("Internet yo‘q. Test va natijalar uchun aloqa kerak — tiklangach davom etasiz.")}
        </div>
      )}
    </>
  );
}
