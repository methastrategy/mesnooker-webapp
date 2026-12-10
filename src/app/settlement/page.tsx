"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Copy } from "lucide-react";
import { useGameStore, useRunningBalance } from "@/store/gameStore";
import { SettlementPanel, type PaymentRecord } from "@/components/settlement/SettlementPanel";
import { optimizeTransfers, archivedSettlementBalances, tableFeeSettlement } from "@/lib/money";
import { formatMoney } from "@/lib/utils";
import { t } from "@/lib/i18n";

export default function SettlementPage() {
  const session = useGameStore((s) => s.session);
  const history = useGameStore((s) => s.history);
  const sessionRunning = useRunningBalance();
  const confirmPayment = useGameStore((s) => s.confirmArchivedPayment);
  const setTableFee = useGameStore((s) => s.setArchivedTableFee);
  const undoPayment = useGameStore((s) => s.undoArchivedPayment);
  const updatePromptPay = useGameStore((s) => s.updateArchivedPromptPay);
  const locale = useGameStore((s) => s.locale);
  const [copyStatus, setCopyStatus] = useState<"idle" | "success" | "error">("idle");
  const [selectedId, setSelectedId] = useState("");

  const selected = selectedId ? history.find((game) => game.id === selectedId) : undefined;
  const currentSession = selected ? null : session;
  const latest = selected ?? (currentSession ? undefined : history[0]);
  const match = currentSession ?? latest;
  const players = match?.players ?? [];
  const balances = currentSession ? sessionRunning : latest ? archivedSettlementBalances(latest) : {};
  const feeInfo = latest ? tableFeeSettlement(latest.rawBalances, latest.players, latest.tableFee ?? 0, latest.tableFeePayerId) : undefined;
  const isPreview = currentSession?.status === "live";
  const transfers = optimizeTransfers(balances, players);
  const reviewPayments = !isPreview && latest?.payments?.filter((payment) =>
    !payment.reversedAt && !transfers.some((transfer) =>
      transfer.fromPlayerId === payment.fromPlayerId &&
      transfer.toPlayerId === payment.toPlayerId &&
      Math.round(transfer.amount * 100) === payment.amountSatang)) || [];
  const feeLocked = !!latest?.payments?.some(payment => !payment.reversedAt);
  const payments: PaymentRecord[] = transfers.map((transfer) => {
    const id = transfer.fromPlayerId + "->" + transfer.toPlayerId;
    const previous = !isPreview && latest?.payments?.findLast((payment) =>
      payment.fromPlayerId === transfer.fromPlayerId &&
      payment.toPlayerId === transfer.toPlayerId && !payment.reversedAt);
    const status = previous
      ? previous.amountSatang === Math.round(transfer.amount * 100) ? "paid" : "review"
      : "pending";
    return { ...transfer, id, status };
  });
  const pendingTransfers = transfers.filter(transfer =>
    !payments.some(payment => payment.id === transfer.fromPlayerId + "->" + transfer.toPlayerId && payment.status === "paid"));
  const canCollect = !!latest && !isPreview && !feeInfo?.unresolved && reviewPayments.length === 0;
  const paymentAction = (key: string, undo: boolean) => {
    if (!latest || isPreview) return;
    const transfer = transfers.find((item) => `${item.fromPlayerId}->${item.toPlayerId}` === key);
    if (!transfer) return;
    const args = [latest.id, transfer.fromPlayerId, transfer.toPlayerId, Math.round(transfer.amount * 100)] as const;
    if (undo) {
      if (window.confirm(locale === "th" ? "ยกเลิกเฉพาะบันทึกที่ผิดหรือเมื่อคืนเงินจริงแล้ว ระบบไม่คืนเงินอัตโนมัติ" : "Only undo an incorrect record or a payment that was actually refunded. This does not refund money.")) undoPayment(...args);
    } else if (canCollect) confirmPayment(...args);
  };

  async function copySummary() {
    if (!canCollect) return;
    const text = pendingTransfers.map((transfer) => [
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
      {history.length > 0 && (
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          {locale === "th" ? "เลือกการแข่งขัน" : "Choose a match"}
          <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="min-h-11 rounded-lg border border-input bg-card px-3 text-foreground">
            <option value="">{locale === "th" ? "การแข่งขันปัจจุบันหรือล่าสุด" : "Current or latest match"}</option>
            {history.map((game) => <option key={game.id} value={game.id}>{new Date(game.endedAt).toLocaleString(locale === "th" ? "th-TH" : "en-GB")} · {game.players.map((player) => player.nickname).join(", ")}</option>)}
          </select>
        </label>
      )}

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
          {reviewPayments.length > 0 && (
            <div className="mt-3 rounded-xl border border-gold/40 p-3 text-sm text-gold" role="status">
              <p>{locale === "th" ? "รายการที่เคยยืนยันต้องตรวจสอบยอดอีกครั้ง" : "Review previously confirmed payments"}</p>
              {reviewPayments.map((payment, index) => (
                <p key={index}>
                  {players.find((p) => p.id === payment.fromPlayerId)?.nickname ?? payment.fromPlayerId}
                  {" → "}
                  {players.find((p) => p.id === payment.toPlayerId)?.nickname ?? payment.toPlayerId}
                  {" · "}
                  {payment.amountSatang === null ? (locale === "th" ? "ไม่ทราบยอดเดิม" : "Previous amount unknown") : formatMoney(payment.amountSatang / 100)}
                  {latest && <button type="button" className="ml-2 underline" onClick={() => { if (window.confirm(locale === "th" ? "ยืนยันเฉพาะเมื่อรายการเดิมบันทึกผิดหรือมีการคืนเงินจริงแล้ว การยกเลิกนี้ไม่คืนเงินอัตโนมัติ" : "Only continue if the record was incorrect or the money has actually been returned. This does not refund money.")) undoPayment(latest.id, payment.fromPlayerId, payment.toPlayerId, payment.amountSatang); }}>{locale === "th" ? "แก้ไขบันทึกเดิม" : "Correct previous record"}</button>}
                </p>
              ))}
            </div>
          )}
          {latest && !isPreview && (
            <div className="mt-4 rounded-xl border border-border p-3">
              <h3 className="font-semibold">{locale === "th" ? "ค่าโต๊ะและผู้จ่าย" : "Table fee & payer"}</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm">
                  {locale === "th" ? "ค่าโต๊ะ (บาท)" : "Table fee (THB)"}
                  <input disabled={feeLocked} type="number" min="0" step="0.01" className="min-h-11 w-full rounded-lg border border-input bg-card px-3" defaultValue={latest.tableFee ?? 0} key={latest.id + "-fee"} onBlur={e => { const amount = Number(e.target.value); if (Number.isFinite(amount) && amount >= 0) setTableFee(latest.id, amount, latest.tableFeePayerId); }} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  {locale === "th" ? "ใครจ่ายค่าโต๊ะทั้งหมดแล้ว" : "Who paid the full table fee?"}
                  <select disabled={feeLocked} className="min-h-11 rounded-lg border border-input bg-card px-3" value={latest.tableFeePayerId ?? ""} onChange={e => setTableFee(latest.id, latest.tableFee ?? 0, e.target.value)}>
                    <option value="">{locale === "th" ? "ยังไม่ได้ระบุ" : "Not selected"}</option>
                    {players.map(p => <option key={p.id} value={p.id}>{p.nickname}</option>)}
                  </select>
                </label>
              </div>
              {feeLocked && <p className="mt-2 text-sm text-muted-foreground">{locale === "th" ? "ล็อกค่าโต๊ะหลังบันทึกการชำระเงิน เพื่อป้องกันการเรียกเก็บซ้ำ" : "Table fee is locked after payment is recorded to prevent duplicate charges."}</p>}
              {feeInfo?.unresolved ? <p className="mt-2 text-sm text-gold" role="status">{locale === "th" ? "ยังไม่รวมค่าโต๊ะในรายการโอน กรุณาระบุผู้จ่ายจริง" : "Fee excluded from transfers until the actual payer is selected."}</p> : null}
              {(latest.tableFee ?? 0) > 0 && feeInfo && <div className="mt-3 grid grid-cols-2 gap-1 text-xs text-muted-foreground">
                {players.map(p => <span key={p.id}>{p.nickname}: {formatMoney(feeInfo.shares[p.id] ?? 0)}</span>)}
              </div>}
            </div>
          )}
          <div className="mt-4">
            <SettlementPanel
              key={match.id}
              runningBalance={balances}
              players={players}
              payments={payments}
              onMarkPaid={canCollect ? (key) => paymentAction(key, false) : undefined}
              onUndoPayment={isPreview || !latest ? undefined : (key) => paymentAction(key, true)}
              onUpdatePromptPay={isPreview || !latest ? undefined : (playerId, value) => updatePromptPay(latest.id, playerId, value)}
            />
          </div>
          {canCollect && pendingTransfers.length > 0 && (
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
