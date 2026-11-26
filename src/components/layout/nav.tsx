"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  History,
  Timer,
  BarChart3,
  Settings,
  Globe,
  User,
  Sliders,
  SlidersHorizontal,
  Database,
  Crosshair,
  Coins,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useGameStore } from "@/store/gameStore";
import { t } from "@/lib/i18n";

export interface SettingsCategory {
  id: "account" | "rules" | "general" | "data";
  labelTh: string;
  labelEn: string;
  icon: typeof User;
  descriptionTh: string;
  descriptionEn: string;
}

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: "account",
    labelTh: "ข้อมูลบัญชี",
    labelEn: "Account & Profile",
    icon: User,
    descriptionTh: "สถานะการใช้งานและระบบยืนยันตัวตน",
    descriptionEn: "Identity and session authentication",
  },
  {
    id: "rules",
    labelTh: "แก้ไขกฏการเล่น",
    labelEn: "Game Rules",
    icon: Sliders,
    descriptionTh: "ปรับแต่งคะแนนแต่ละลูกและแต้มปรับฟาวล์",
    descriptionEn: "Custom ball values and penalty points",
  },
  {
    id: "general",
    labelTh: "การตั้งค่าทั่วไป",
    labelEn: "Preferences",
    icon: SlidersHorizontal,
    descriptionTh: "ภาษา ธีมสี เสียง และการสั่น",
    descriptionEn: "Language, theme, sound FX and haptics",
  },
  {
    id: "data",
    labelTh: "ข้อมูลและสำรอง",
    labelEn: "Data & Storage",
    icon: Database,
    descriptionTh: "ประวัติการแข่ง ส่งออกสำรอง และรีเซ็ต",
    descriptionEn: "History, JSON backup, and factory reset",
  },
];


const MAIN_ROUTES = [
  { href: "/match", label: "nav.match", short: "nav.matchShort", icon: Timer },
  { href: "/settlement", label: "nav.settlement", short: "nav.settlement", icon: Coins },
  { href: "/history", label: "nav.history", short: "nav.historyShort", icon: History },
  { href: "/stats", label: "nav.stats", short: "nav.stats", icon: BarChart3 },
] as const;

export function TopDockNav({ focused = false }: { focused?: boolean }) {
  const pathname = usePathname();
  const locale = useGameStore((s) => s.locale);
  const setLocale = useGameStore((s) => s.setLocale);
  const isSettings = pathname === "/settings";

  return (
    <header className="club-header sticky top-0 z-40 shrink-0 border-b pt-safe">
      <div className={cn(
        "mx-auto flex h-14 max-w-[79rem] items-center justify-between gap-2 px-3 sm:px-6 md:h-16",
        focused && "[@media(max-height:500px)]:h-11"
      )}>
        <Link href="/" aria-label={"meSnooker · " + t("nav.home", locale)} className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg" aria-current={pathname === "/" ? "page" : undefined}>
          <span className="club-brand-mark grid size-8 place-items-center rounded-full" aria-hidden="true">
            <Crosshair size={17} />
          </span>
          <span className="text-[15px] font-extrabold tracking-tight sm:text-lg">me<span className="text-primary">Snooker</span></span>
        </Link>

        <nav aria-label={t("nav.primary", locale)} className="hidden items-center gap-1 md:flex">
          {MAIN_ROUTES.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href === "/match" && pathname === "/setup");
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className="club-nav-link flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold lg:px-3.5">
                <Icon size={16} aria-hidden="true" />
                {t(label, locale)}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {focused && (
            <Link href="/history" aria-label={t("nav.history", locale)} className="club-nav-link grid size-11 place-items-center rounded-lg md:hidden">
              <History size={18} aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setLocale(locale === "th" ? "en" : "th")}
            aria-label={t("nav.language", locale)}
            className="club-nav-link flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-bold"
          >
            <Globe size={15} aria-hidden="true" />
            {locale.toUpperCase()}
          </button>
          <Link
            href="/settings"
            aria-label={t("nav.settings", locale)}
            aria-current={isSettings ? "page" : undefined}
            className="club-nav-link grid size-11 place-items-center rounded-lg"
          >
            <Settings size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}

/** Settings Horizontal Category Pill Ribbon */
export function SettingsCategoryTabs({ locale }: { locale: "th" | "en" }) {
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab") || "account";

  return (
    <div className="flex overflow-x-auto no-scrollbar gap-1.5 p-1.5 rounded-2xl border border-border/80 bg-card/85 shadow-md">
      {SETTINGS_CATEGORIES.map((cat) => {
        const active = currentTab === cat.id;
        const Icon = cat.icon;
        return (
          <Link
            key={cat.id}
            href={`/settings?tab=${cat.id}`}
            className={cn(
              "relative flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors select-none",
              active
                ? "text-primary font-bold"
                : "text-muted-foreground hover:text-foreground hover:bg-surface/60"
            )}
          >
            {active && (
              <motion.span
                layoutId="settings-tab-active-pill"
                className="absolute inset-0 -z-0 rounded-xl bg-primary/15 border border-primary/30 shadow-xs"
                transition={{ type: "spring", stiffness: 450, damping: 32 }}
              />
            )}
            <Icon size={15} className={cn("relative z-10", active ? "text-primary" : "text-muted-foreground")} />
            <span className="relative z-10">{locale === "th" ? cat.labelTh : cat.labelEn}</span>
          </Link>
        );
      })}
    </div>
  );
}

/** Legacy alias for compatibility */
export function Sidebar() {
  return null;
}


/** Mobile navigation keeps the main workflows within thumb reach. */
export function BottomNav() {
  const pathname = usePathname();
  const locale = useGameStore((s) => s.locale);
  return (
    <nav aria-label={t("nav.mobile", locale)} className="club-header fixed inset-x-0 bottom-0 z-40 border-t pb-safe md:hidden">
      <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2 py-1.5">
        {MAIN_ROUTES.map(({ href, short, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className="club-nav-link flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-lg text-[11px] font-semibold"
          >
            <Icon size={18} aria-hidden="true" />
            {t(short, locale)}
          </Link>
        ))}
      </div>
    </nav>
  );
}
