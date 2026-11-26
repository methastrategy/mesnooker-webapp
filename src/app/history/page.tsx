"use client";

import { MatchHistoryView } from "@/components/history/MatchHistoryView";
import { useGameStore } from "@/store/gameStore";
import { t } from "@/lib/i18n";

export default function HistoryPage() {
  const locale = useGameStore((s) => s.locale);
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <header className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("history.title", locale)}</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("history.subtitle", locale)}</p>
      </header>
      <MatchHistoryView />
    </div>
  );
}
