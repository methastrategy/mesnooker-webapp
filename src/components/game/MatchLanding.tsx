"use client";

import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { useGameStore } from "@/store/gameStore";
import { NewSession } from "@/components/game/NewSession";
import { t } from "@/lib/i18n";
import type { ComponentProps } from "react";

export function MatchLanding({ onStart }: Pick<ComponentProps<typeof NewSession>, "onStart">) {
  const locale = useGameStore((s) => s.locale);
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <NewSession onStart={onStart} />
      <Link href="/history" className="club-nav-link flex min-h-11 items-center justify-between gap-2 rounded-xl border px-4 text-sm font-semibold">
        <span className="flex items-center gap-2"><History size={16} aria-hidden="true" />{t("nav.history", locale)}</span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  );
}
