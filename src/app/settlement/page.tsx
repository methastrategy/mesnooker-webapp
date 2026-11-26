"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Copy } from "lucide-react";
import { useGameStore, useRunningBalance } from "@/store/gameStore";
import { SettlementPanel, type PaymentRecord } from "@/components/settlement/SettlementPanel";
import { optimizeTransfers } from "@/lib/money";
import { formatMoney } from "@/lib/utils";
import { t } from "@/lib/i18n";

const EMPTY_PAID: string[] = [];

export default function SettlementPage() {
  const session = useGameStore((s) => s.session);
  const latest = useGameStore((s) => s.history[0]);
  const sessionRunning = useRunningBalance();
  const paidTransfers = useGameStore((s) => s.paidTransfers ?? EMPTY_PAID);
  const markTransferPaid = useGameStore((s) => s.markTransferPaid);
  const undoTransferPayment = useGameStore((s) => s.undoTransferPayment);
  const updatePlayerPromptPay = useGameStore((s) => s.updatePlayerPromptPay);
  const locale = useGameStore((s) => s.locale);
  const [copyStatus, setCopyStatus] = useState<"idle" | "success" | "error">("idle");

  const match = session ?? latest;
  const players = match?.players ?? [];
  const balances = session ? sessionRunning : latest?.balances ?? latest?.rawBalances ?? {};
  const isPreview = session?.status === "live";
  const paidSet = new Set(isPreview ? [] : paidTransfers);
  const transfers = optimizeTransfers(balances, players);
  const payments: PaymentRecord[] = transfers.map((transfer) => {
    const id = transfer.fromPlayerId + "->" + transfer.toPlayerId;
    return { ...transfer, id, status: paidSet.has(id) ? "paid" : "pending" };
  });

  async function copySummary() {
    const text = transfers.map((transfer) => [
      transfer.fromName,
      t("settlement.pays", locale),
      transfer.toName,
      formatMoney(transfer.amount),
    ].join(" ")).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("success");
    } catch {
      setCopyStatus("error");
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <header className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("settlement.title", locale)}</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t("settlement.subtitle", locale)}</p>
      </header>

      {!match ? (
        <section className="club-panel rounded-[18px] border p-6 sm:p-8">
          <h2 className="text-lg font-semibold">{t("settlement.empty", locale)}</h2>
          <Link href="/setup" className="club-primary mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold">
            {t("home.start", locale)} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <section className="club-panel rounded-[18px] border p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{t(isPreview ? "settlement.preview" : "settlement.final", locale)}</h2>
          {isPreview && <p className="mt-1 text-sm leading-relaxed text-gold">{t("settlement.previewHint", locale)}</p>}
          <div className="mt-4">
            <SettlementPanel
              runningBalance={balances}
              players={players}
              payments={payments}
              onMarkPaid={isPreview ? undefined : markTransferPaid}
              onUndoPayment={isPreview ? undefined : undoTransferPayment}
              onUpdatePromptPay={isPreview ? undefined : updatePlayerPromptPay}
            />
          </div>
          {!isPreview && transfers.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <button type="button" className="club-primary inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold" onClick={copySummary}>
                <Copy size={16} aria-hidden="true" /> {t("settlement.copy", locale)}
              </button>
              <span role="status" className="text-sm text-muted-foreground">
                {copyStatus === "success" && t("settlement.copied", locale)}
                {copyStatus === "error" && t("settlement.copyError", locale)}
              </span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
