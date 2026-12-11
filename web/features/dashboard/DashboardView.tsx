"use client";
import { ArrowRight, ReceiptText, Sparkles } from "lucide-react";
import { BalancePrivacyToggle, EmptyState, TxList } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Data, type SmartInsight, type Transaction, money } from "../../lib/domain";
import { SmartInsightStrip } from "./SmartInsightStrip";

export function DashboardView({
    data,
    highlightIds,
    onTx,
    onAll,
    onNavigate,
    onNewEntry,
    onReviewResolved,
    onError,
}: {
    data: Data;
    highlightIds?: Set<string>;
    onTx: (t: Transaction) => void;
    onAll: () => void;
    onNavigate: (page: SmartInsight["action_page"] | string, tab?: string) => void;
    onNewEntry?: () => void;
    onReviewResolved: (msg: string) => void;
    onError?: (msg: string) => void;
}) {
    const { hideBalances, fmtBalance } = usePrivacy();
    const s = data.summary;
    const pacing = s.pacing;
    const wealth = data.wealth_overview;

    const hasAllocationOrBills = !!wealth && (wealth.reserved_balance > 0 || wealth.unpaid_bills_cycle > 0);
    const heroLabel = hasAllocationOrBills ? "Uang Siap Pakai" : "Total Kas Likuid";
    const heroBalance = wealth ? (hasAllocationOrBills ? wealth.free_liquid_balance : wealth.liquid_balance) : 0;
    const heroFormatted = fmtBalance(heroBalance);
    const heroSizeClass =
        !hideBalances && heroFormatted.length >= 15
            ? "hero-amt-sm"
            : !hideBalances && heroFormatted.length >= 12
              ? "hero-amt-md"
              : "";

    const showSafeDaily = !!pacing && pacing.allowance_basis !== "none";
    const hasFlow = s.income > 0 || s.expense > 0;
    const totalFlow = Math.max(1, Math.max(0, s.income) + Math.max(0, s.expense));
    const inPct = Math.round((Math.max(0, s.income) / totalFlow) * 100);
    const outPct = 100 - inPct;

    // Only show contextual reminder when actionable (pending reviews or urgent due bills)
    const hasActionableReminder =
        (data.reviews?.length || 0) > 0 ||
        (data.recurring_bills || []).some(b => b.active && (b.status === "overdue" || b.status === "due_soon"));

    return (
        <div className="dashboard-clean-stack" style={{ gap: 20 }}>
            {/* FOKUS 1: Signature Pine & Brass Hero */}
            <section className="hero clean-hero">
                <div className="clean-hero-main">
                    <div className="hero-balance-col">
                        <div className="hero-eyebrow-row">
                            <p className="hero-eyebrow">{heroLabel}</p>
                            <BalancePrivacyToggle variant="hero" />
                        </div>
                        <h2 className={heroSizeClass}>{heroFormatted}</h2>
                        {wealth && (hasAllocationOrBills || wealth.asset_balance > 0) && (
                            <div className="hero-wealth-meta">
                                {hasAllocationOrBills && (
                                    <button type="button" onClick={() => onNavigate("wealth", "wallets")}>
                                        Kas Likuid {fmtBalance(wealth.liquid_balance)}
                                    </button>
                                )}
                                {wealth.unpaid_bills_cycle > 0 && (
                                    <button type="button" onClick={() => onNavigate("wealth", "bills")}>
                                        Tagihan Siklus {money(wealth.unpaid_bills_cycle)}
                                    </button>
                                )}
                                {wealth.asset_balance > 0 && (
                                    <button type="button" onClick={() => onNavigate("assets")}>
                                        Kekayaan Bersih {fmtBalance(wealth.net_worth)}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                    <button
                        type="button"
                        className={`hero-safe-pill${showSafeDaily && pacing ? "" : " is-hidden"}`}
                        onClick={showSafeDaily && pacing ? () => onNavigate("budgets") : undefined}
                        title={
                            showSafeDaily && pacing
                                ? `Sisa aman harian (${pacing.days_remaining} hari tersisa)`
                                : undefined
                        }
                        aria-hidden={showSafeDaily && pacing ? undefined : "true"}
                        tabIndex={showSafeDaily && pacing ? undefined : -1}
                        disabled={!(showSafeDaily && pacing)}
                    >
                        <Sparkles size={13} />
                        <span>
                            {showSafeDaily && pacing ? `Aman ${money(pacing.safe_daily_allowance)} / hr` : "Aman Rp0 / hr"}
                        </span>
                    </button>
                </div>

                <div className="hero-cashflow-bar">
                    <div className="hero-cf-item">
                        <span>Uang Masuk</span>
                        <strong className="cf-in">+{money(s.income)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Uang Keluar</span>
                        <strong className="cf-out">−{money(s.expense)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Sisa Kas Siklus</span>
                        <strong>
                            {s.net > 0 ? "+" : ""}
                            {money(s.net)}
                        </strong>
                    </div>
                </div>

                <div className={`hero-ratio-track${hasFlow ? "" : " is-empty"}`} aria-hidden="true">
                    <span className="hero-ratio-in" style={{ width: `${hasFlow ? inPct : 0}%` }} />
                    <span className="hero-ratio-out" style={{ width: `${hasFlow ? outPct : 0}%` }} />
                </div>
            </section>

            {/* FOKUS 2: 1 Contextual Reminder (0px hidden when nothing urgent) */}
            {hasActionableReminder && (
                <SmartInsightStrip
                    data={data}
                    onNavigate={onNavigate}
                    onResolved={onReviewResolved}
                    onError={onError}
                />
            )}

            {/* FOKUS 3: 5 Aktivitas Terakhir (Bersih, berikon kategori, tanpa duplikasi strip dompet) */}
            <section className="card">
                <div className="section-title">
                    <h2>Aktivitas Terakhir</h2>
                    <button type="button" className="text-btn" onClick={onAll} aria-label="Lihat semua transaksi">
                        Semua <ArrowRight size={15} />
                    </button>
                </div>
                {data.transactions.length ? (
                    <TxList
                        rows={data.transactions.slice(0, 5)}
                        accounts={data.accounts}
                        categories={data.categories}
                        open={onTx}
                        highlightIds={highlightIds}
                    />
                ) : (
                    <EmptyState
                        compact
                        icon={<ReceiptText size={20} />}
                        title="Belum ada catatan di siklus ini"
                        description="Ketuk + Catat untuk mulai merekam pengeluaran atau pemasukan pertama Anda."
                        actionLabel={onNewEntry ? "Catat Sekarang" : undefined}
                        onAction={onNewEntry}
                    />
                )}
            </section>
        </div>
    );
}
