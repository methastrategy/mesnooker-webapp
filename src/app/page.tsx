"use client";

import { useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BarChart3, Calculator, Coins, History, Play } from "lucide-react";
import { useGameStore } from "@/store/gameStore";
import { formatMoney } from "@/lib/utils";
import { t } from "@/lib/i18n";

const SUBSCRIBE = () => () => {};
const PRESETS = [5, 10, 20, 35, 50, 75];

export default function HomePage() {
  const mounted = useSyncExternalStore(SUBSCRIBE, () => true, () => false);
  const [units, setUnits] = useState(20);
  const session = useGameStore((s) => s.session);
  const frame = useGameStore((s) => s.frames.at(-1));
  const recent = useGameStore((s) => s.history[0]);
  const historyCount = useGameStore((s) => s.history.length);
  const locale = useGameStore((s) => s.locale);
  const moneyRate = useGameStore((s) => s.moneyRate);
  const moneyPer = useGameStore((s) => s.moneyPer);

  const active = mounted && session?.status === "live" && frame ? session : null;
  const matchLink = active ? "/match" : "/setup";
  const date = mounted && recent
    ? new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium" }).format(recent.endedAt)
    : null;
  const unit = t(moneyPer === "ball" ? "home.ball" : "home.point", locale);
  const links = [
    { href: "/settlement", label: t("nav.settlement", locale), detail: t("home.settlement", locale), icon: Coins },
    { href: "/history", label: t("nav.history", locale), detail: t("home.history", locale), icon: History },
    { href: "/stats", label: t("nav.stats", locale), detail: t("home.stats", locale), icon: BarChart3 },
  ];

  return (
    <div className="club-home mx-auto grid w-full max-w-[76rem] gap-5 sm:gap-6">
      <section className="club-hero relative isolate grid overflow-hidden rounded-[22px] border border-[#34493b] bg-[#101e17] lg:min-h-[395px] lg:grid-cols-[1fr_1.07fr]" aria-labelledby="home-title">
        <div className="relative z-10 flex flex-col justify-center px-5 pb-7 pt-5 sm:p-9 lg:p-11">
          {active && (
            <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-[#dcc28c] sm:mb-6">
              <span className="h-2 w-2 rounded-full bg-[#9bdc9b]" />
              {t(frame?.endedAt ? "home.between" : "dash.sessionLive", locale)}
            </div>
          )}
          <h1 id="home-title" className="max-w-[16ch] break-words text-balance text-[clamp(2rem,4.5vw,3.75rem)] font-semibold leading-[1.2] tracking-tight text-[#fcf8eb]">
            {active ? t("home.activeTitle", locale) : t("home.title", locale)}
          </h1>
          <p className="mt-3 max-w-[37ch] break-words text-pretty text-sm leading-relaxed text-[#b7c8bc] sm:text-base">
            {active
              ? active.players.map((player) => player.nickname).join(" · ")
              : t("home.subtitle", locale)}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 sm:mt-8">
            <Link href={matchLink} className="club-primary inline-flex min-h-12 items-center gap-2 rounded-xl px-5 text-sm font-bold">
              <Play size={16} fill="currentColor" aria-hidden="true" />
              {t(active ? "home.resume" : "home.start", locale)}
              <ArrowRight size={16} aria-hidden="true" className="ml-1" />
            </Link>
            <span className="text-xs text-[#c4d4c8] sm:text-sm">
              {active ? formatMoney(active.moneyRate) + " / " + unit : t("home.players", locale)}
            </span>
          </div>
        </div>
        <div className="club-hero-photo relative order-first aspect-[2.45] min-h-32 overflow-hidden lg:order-last lg:aspect-auto">
          <Image
            src="/snooker-table.webp"
            alt=""
            fill
            priority
            unoptimized
            className="object-cover object-[64%_61%] lg:object-[60%_56%]"
          />
        </div>
      </section>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] lg:gap-6">
        <section className="club-panel min-w-0 rounded-[18px] border p-4 sm:p-6" aria-labelledby="home-shortcuts">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border pb-4">
            <h2 id="home-shortcuts" className="text-lg font-bold sm:text-xl">{t("home.manage", locale)}</h2>
            {mounted && historyCount > 0 && (
              <span className="text-xs text-muted-foreground">{historyCount} {t("home.saved", locale)}</span>
            )}
          </div>
          {links.map(({ href, label, detail, icon: Icon }) => (
            <Link key={href} href={href} className="group flex min-h-[57px] items-center gap-3 rounded-lg px-1 transition-colors hover:bg-foreground/5 sm:px-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary"><Icon size={17} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{label}</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">{detail}</span>
              </span>
              <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </section>

        <section className="club-panel min-w-0 rounded-[18px] border p-4 sm:p-6" aria-labelledby="stake-calculator">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <h2 id="stake-calculator" className="flex items-center gap-2 text-lg font-bold sm:text-xl">
              <Calculator size={18} className="text-gold" aria-hidden="true" />
              {t("home.calculator", locale)}
            </h2>
            <span className="text-xs font-semibold text-gold">{formatMoney(moneyRate)} / {unit}</span>
          </div>
          <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6" role="group" aria-label={t("home.units", locale)}>
            {PRESETS.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={units === value}
                onClick={() => setUnits(value)}
                className="club-amount min-h-11 rounded-lg border px-1 text-xs font-semibold tabular-nums"
              >
                {value} {unit}
              </button>
            ))}
          </div>
          <div className="mt-4 flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background/50 px-3 py-2 sm:px-4">
            <span className="text-sm tabular-nums text-muted-foreground">{units} × {formatMoney(moneyRate)}</span>
            <output className="break-all text-right text-xl font-bold tabular-nums text-gold">{formatMoney(units * moneyRate)}</output>
          </div>
        </section>
      </div>

      <section className="club-panel flex flex-wrap items-center justify-between gap-3 rounded-[18px] border px-4 py-3 sm:px-6" aria-labelledby="recent-match">
        <div className="min-w-0">
          <h2 id="recent-match" className="text-sm font-semibold">{t("home.recent", locale)}</h2>
          <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">
            {date && recent ? recent.players.map((player) => player.nickname).join(" · ") + "  /  " + date : t("home.empty", locale)}
          </p>
        </div>
        {date && (
          <Link href="/history" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/10">
            {t("home.viewHistory", locale)} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </section>
    </div>
  );
}
