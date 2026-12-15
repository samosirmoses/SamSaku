"use client";
import { ArrowRight } from "lucide-react";
import { BalancePrivacyToggle, EmptyState, RollingMoney, TxList } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { useSessionIntro } from "../../hooks/useSessionIntro";
import { type Data, type SmartInsight, type Transaction } from "../../lib/domain";
import { DashboardAside } from "./DashboardAside";
import { HeroPace } from "./HeroPace";
import { SmartInsightStrip } from "./SmartInsightStrip";

export function DashboardView({
    data,
    highlightIds,
    onTx,
    onAll,
    onNavigate,
    onNewEntry,
    onAddAccount,
    onOpenCashflow,
    onReviewResolved,
    onError,
}: {
    data: Data;
    highlightIds?: Set<string>;
    onTx: (t: Transaction) => void;
    onAll: () => void;
    onNavigate: (page: SmartInsight["action_page"] | string, tab?: string) => void;
    onNewEntry?: () => void;
    onAddAccount?: () => void;
    onOpenCashflow?: (kind: "income" | "expense") => void;
    onReviewResolved: (msg: string) => void;
    onError?: (msg: string) => void;
}) {
    const { hideBalances, fmtBalance } = usePrivacy();
    // Kilau kuningan Hero lewat sekali per sesi (choreography.css §4).
    const heroIntro = useSessionIntro("hero-sheen");
    const s = data.summary;
    const pacing = s.pacing;
    const wealth = data.wealth_overview;

    const hasAllocationOrBills = !!wealth && (wealth.reserved_balance > 0 || wealth.unpaid_bills_cycle > 0);
    const heroLabel = hasAllocationOrBills ? "Uang siap pakai" : "Total kas likuid";
    const heroBalance = wealth ? (hasAllocationOrBills ? wealth.free_liquid_balance : wealth.liquid_balance) : 0;
    const heroFormatted = fmtBalance(heroBalance);
    const heroSizeClass =
        !hideBalances && heroFormatted.length >= 15
            ? "hero-amt-sm"
            : !hideBalances && heroFormatted.length >= 12
              ? "hero-amt-md"
              : "";

    // Only show contextual reminder when actionable (pending reviews or urgent due bills)
    const hasActionableReminder =
        (data.reviews?.length || 0) > 0 ||
        (data.recurring_bills || []).some(b => b.active && (b.status === "overdue" || b.status === "due_soon"));

    return (
        <div className="dashboard-layout">
            <div className="dashboard-clean-stack" style={{ gap: "var(--space-20)" }}>
                {/* FOKUS 1: Hero pine (hanya di Beranda): uang siap pakai, pita jatah harian, arus kas */}
                <section className={"hero clean-hero" + (heroIntro ? " is-intro" : "")}>
                    <div className="clean-hero-main">
                        <div className="hero-balance-col">
                            <div className="hero-eyebrow-row">
                                <p className="hero-eyebrow">{heroLabel}</p>
                                <BalancePrivacyToggle variant="hero" />
                            </div>
                            <h2 className={heroSizeClass}>
                                <RollingMoney value={heroBalance} scope="balance" intro="hero" />
                            </h2>
                            {wealth && hasAllocationOrBills && (
                                <button type="button" className="hero-sub-link" onClick={() => onNavigate("wallets")}>
                                    dari kas likuid {fmtBalance(wealth.liquid_balance)}
                                </button>
                            )}
                        </div>
                    </div>

                    {pacing && s.start && s.end && (
                        <HeroPace
                            pacing={pacing}
                            transactions={data.transactions}
                            budgets={data.budgets}
                            start={s.start}
                            end={s.end}
                            onOpen={() => onNavigate("budgets")}
                        />
                    )}

                    <div className="hero-cashflow-bar">
                        <button
                            type="button"
                            className="hero-cf-item"
                            onClick={() => onOpenCashflow?.("income")}
                        >
                            <span>Uang masuk</span>
                            <strong className="cf-in">
                                <RollingMoney value={s.income} signed intro="hero-in" />
                            </strong>
                        </button>
                        <button
                            type="button"
                            className="hero-cf-item"
                            onClick={() => onOpenCashflow?.("expense")}
                        >
                            <span>Uang keluar</span>
                            <strong className="cf-out">
                                <RollingMoney value={-s.expense} intro="hero-out" />
                            </strong>
                        </button>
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
                    ) : data.accounts.length === 0 ? (
                        <EmptyState
                            compact
                            art="wallet"
                            title="Belum ada dompet"
                            description="Buat dompet atau rekening pertama Anda untuk mulai mencatat transaksi."
                            actionLabel="Buat dompet pertama"
                            onAction={onAddAccount || (() => onNavigate("wallets"))}
                        />
                    ) : (
                        <EmptyState
                            compact
                            art="receipt"
                            title="Belum ada catatan di siklus ini"
                            description="Ketuk + Catat untuk mulai merekam pengeluaran atau pemasukan pertama Anda."
                            actionLabel={onNewEntry ? "Catat Sekarang" : undefined}
                            onAction={onNewEntry}
                        />
                    )}
                </section>
            </div>
            <DashboardAside data={data} onNavigate={page => onNavigate(page)} />
        </div>
    );
}
