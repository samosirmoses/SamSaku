"use client";
import { useState } from "react";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarClock, Check, Eye, EyeOff, ReceiptText, Sparkles } from "lucide-react";
import { EmptyState, TxList } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { post } from "../../lib/api";
import { type Data, type RecurringBill, type SmartInsight, type Transaction, money, shortDate } from "../../lib/domain";
import { CategoriesBreakdown } from "./CategoriesBreakdown";
import { SmartInsightStrip } from "./SmartInsightStrip";
import { WalletStrip } from "./WalletStrip";

export function DashboardView({
    data,
    highlightIds,
    onCategory,
    onTx,
    onAll,
    onNavigate,
    onAddAccount,
    onFilterAccount,
    onTransfer,
    onNewEntry,
    onReviewResolved,
    onError,
}: {
    data: Data;
    highlightIds?: Set<string>;
    onCategory: (c: string) => void;
    onTx: (t: Transaction) => void;
    onAll: () => void;
    onNavigate: (page: SmartInsight["action_page"], tab?: string) => void;
    onAddAccount: () => void;
    onFilterAccount: (accountId: string) => void;
    onTransfer?: (fromAccountId?: string) => void;
    onNewEntry?: () => void;
    onReviewResolved: (msg: string) => void;
    onError?: (msg: string) => void;
}) {
    const { hidden, togglePrivacy, fmt } = usePrivacy();
    const s = data.summary;
    const pacing = s.pacing;
    const wealth = data.wealth_overview;
    const budgets = data.budgets || [];
    const upcomingBills = (data.recurring_bills || []).filter(b => b.active && b.due_in_cycle).slice(0, 3);
    const [payingBillId, setPayingBillId] = useState<string | null>(null);

    async function payBillQuick(b: RecurringBill) {
        const targetAcc = b.account_id || data.settings?.default_account_id;
        if (!targetAcc) {
            onNavigate("budgets", "bills");
            return;
        }
        if (!window.confirm(`Catat "${b.name}" (${money(b.amount)}) sebagai lunas sekarang?`)) return;
        setPayingBillId(b.id);
        try {
            const res = await post<{ completed?: boolean }>(`/recurring-bills/${b.id}/pay`, {
                account_id: targetAcc,
                expected_due_date: b.next_due_date,
            });
            onReviewResolved(
                res?.completed
                    ? `Cicilan ${b.name} lunas seluruhnya!`
                    : `${b.name} (${money(b.amount)}) ditandai lunas.`
            );
        } catch (err) {
            onError?.(err instanceof Error ? err.message : "Gagal mencatat pembayaran tagihan.");
        } finally {
            setPayingBillId(null);
        }
    }

    const hasAllocationOrBills = !!wealth && (wealth.reserved_balance > 0 || wealth.unpaid_bills_cycle > 0);
    const heroLabel = hasAllocationOrBills ? "Uang Bebas Siap Pakai" : "Total Kas Likuid";
    const heroBalance = wealth ? (hasAllocationOrBills ? wealth.free_liquid_balance : wealth.liquid_balance) : 0;
    const heroFormatted = fmt(heroBalance);
    const heroSizeClass =
        !hidden && heroFormatted.length >= 15
            ? "hero-amt-sm"
            : !hidden && heroFormatted.length >= 12
              ? "hero-amt-md"
              : "";
    const showSafeDaily = !!pacing && pacing.allowance_basis !== "none";

    return (
        <div className="dashboard-clean-stack">
            {/* LAPIS 1: 1 Smart Insight Strip Tunggal + Hero Kas Bebas & Arus Kas */}
            <SmartInsightStrip
                data={data}
                onNavigate={onNavigate}
                onResolved={onReviewResolved}
                onError={onError}
            />

            <section className="hero clean-hero">
                <div className="clean-hero-main">
                    <div className="hero-balance-col">
                        <div className="hero-eyebrow-row">
                            <p className="hero-eyebrow">{heroLabel}</p>
                            <button
                                type="button"
                                className="privacy-toggle-inline"
                                aria-pressed={hidden}
                                aria-label={hidden ? "Tampilkan saldo" : "Sembunyikan saldo"}
                                title={hidden ? "Tampilkan saldo" : "Sembunyikan saldo"}
                                onClick={togglePrivacy}
                            >
                                {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                        </div>
                        <h2 className={heroSizeClass}>{heroFormatted}</h2>
                        {wealth && (hasAllocationOrBills || wealth.asset_balance > 0) && (
                            <div className="hero-wealth-meta">
                                {hasAllocationOrBills && (
                                    <button type="button" onClick={() => onNavigate("masters", "wallets")}>
                                        Kas Likuid {fmt(wealth.liquid_balance)}
                                    </button>
                                )}
                                {wealth.reserved_balance > 0 && (
                                    <button type="button" onClick={() => onNavigate("budgets", "goals")}>
                                        Amplop Target {fmt(wealth.reserved_balance)}
                                    </button>
                                )}
                                {wealth.unpaid_bills_cycle > 0 && (
                                    <button type="button" onClick={() => onNavigate("budgets", "bills")}>
                                        Tagihan Siklus Ini {fmt(wealth.unpaid_bills_cycle)}
                                    </button>
                                )}
                                {wealth.asset_balance > 0 && (
                                    <button type="button" onClick={() => onNavigate("stats", "networth")}>
                                        Kekayaan Bersih {fmt(wealth.net_worth)}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                    {showSafeDaily && pacing && (
                        <button
                            type="button"
                            className="hero-safe-pill"
                            onClick={() => onNavigate("budgets", "budgets")}
                            title={`Sisa aman harian (${pacing.days_remaining} hari tersisa)`}
                        >
                            <Sparkles size={13} />
                            <span>
                                Aman {fmt(pacing.safe_daily_allowance)} / hr
                                {pacing.total_budget > 0
                                    ? ` · ${pacing.budget_spent_percent}% anggaran (${pacing.elapsed_percent}% siklus)`
                                    : ""}
                            </span>
                        </button>
                    )}
                </div>

                <div className="hero-bottom three-kpis">
                    <div>
                        <span className="hero-mini">
                            <ArrowDownLeft size={14} /> Pemasukan Siklus Ini
                        </span>
                        <strong className="hero-income">+{fmt(s.income)}</strong>
                    </div>
                    <div>
                        <span className="hero-mini">
                            <ArrowUpRight size={14} /> Pengeluaran Siklus Ini
                        </span>
                        <strong className="hero-expense">−{fmt(s.expense)}</strong>
                    </div>
                    <div>
                        <span className="hero-mini">Selisih Arus Kas</span>
                        <strong>
                            {s.net > 0 ? "+" : ""}
                            {fmt(s.net)}
                        </strong>
                    </div>
                </div>
            </section>

            {s.partial_history && (
                <p className="partial-note">
                    Riwayat sebagian · Periode memuat transaksi sebelum tanggal saldo awal.
                </p>
            )}

            {/* LAPIS 2: Strip Ringkas Dompet Likuid */}
            <WalletStrip
                data={data}
                onFilterAccount={onFilterAccount}
                onTransfer={onTransfer}
                onAddAccount={onAddAccount}
                onOpenMasters={() => onNavigate("masters", "wallets")}
            />

            {/* LAPIS 3: 2 Kolom Seimbang (Transaksi Terakhir & Fokus Siklus Ini) */}
            <div className="dashboard-grid">
                <section className="card recent">
                    <div className="section-title">
                        <h2>Transaksi Terakhir</h2>
                        <button className="text-btn" onClick={onAll} aria-label="Semua transaksi">
                            Lihat semua <ArrowRight size={15} />
                        </button>
                    </div>
                    {data.transactions.length ? (
                        <TxList
                            rows={data.transactions.slice(0, 6)}
                            accounts={data.accounts}
                            open={onTx}
                            highlightIds={highlightIds}
                        />
                    ) : (
                        <EmptyState
                            compact
                            icon={<ReceiptText size={20} />}
                            title="Belum ada transaksi di siklus ini"
                            description="Mulai catat pengeluaran kecil atau pemasukan pertama agar arus kas langsung terlihat."
                            actionLabel={onNewEntry ? "Catat Transaksi Pertama" : undefined}
                            onAction={onNewEntry}
                        />
                    )}
                </section>

                <section className="card">
                    {upcomingBills.length > 0 && (
                        <div className="dashboard-bills-block">
                            <div className="section-title" style={{ marginBottom: 8 }}>
                                <h2>
                                    <CalendarClock size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                                    Tagihan Siklus Ini
                                </h2>
                                <button className="text-btn" onClick={() => onNavigate("budgets", "bills")}>
                                    Kelola <ArrowRight size={14} />
                                </button>
                            </div>
                            <div className="flat-list">
                                {upcomingBills.map(b => (
                                    <div key={b.id} className="flat-row dash-bill-row">
                                        <div className="dash-bill-info" onClick={() => onNavigate("budgets", "bills")}>
                                            <strong>
                                                {b.name}
                                                {b.kind === "installment" && b.total_installments
                                                    ? ` (${b.paid_installments}/${b.total_installments})`
                                                    : ""}
                                            </strong>
                                            <small className={b.status === "overdue" ? "expense-amt" : "muted"}>
                                                {b.days_until_due < 0
                                                    ? `Terlewat ${Math.abs(b.days_until_due)} hr`
                                                    : b.days_until_due === 0
                                                      ? "Hari ini"
                                                      : b.days_until_due === 1
                                                        ? "Besok"
                                                        : shortDate(b.next_due_date)}{" "}
                                                · {fmt(b.amount)}
                                            </small>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn sm"
                                            disabled={payingBillId === b.id}
                                            onClick={() => payBillQuick(b)}
                                        >
                                            <Check size={13} /> {payingBillId === b.id ? "…" : "Lunas"}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {budgets.length > 0 ? (
                        <>
                            <div className="section-title">
                                <h2>Fokus Anggaran Siklus Ini</h2>
                                <button className="text-btn" onClick={() => onNavigate("budgets", "budgets")}>
                                    Perencanaan <ArrowRight size={15} />
                                </button>
                            </div>
                            <div className="budget-mini-list flat-list">
                                {budgets.slice(0, 5).map(b => (
                                    <div
                                        key={b.id}
                                        className="budget-mini-row flat-row clickable"
                                        onClick={() => onCategory(b.category_name)}
                                        title={`Klik untuk lihat transaksi ${b.category_name}`}
                                    >
                                        <div className="category-label">
                                            <strong>{b.category_name}</strong>
                                            <span>
                                                <b className={b.status === "over" ? "expense-amt" : ""}>
                                                    {fmt(b.spent)}
                                                </b>{" "}
                                                <small className="muted">/ {fmt(b.amount)}</small>
                                            </span>
                                        </div>
                                        <div className="bar-line">
                                            <span className="bar-track">
                                                <span
                                                    className={
                                                        "bar " +
                                                        (b.status === "over"
                                                            ? "bar-over"
                                                            : b.status === "warning"
                                                              ? "bar-warn"
                                                              : "bar-safe")
                                                    }
                                                    style={{ width: Math.min(100, Math.max(2, b.percent)) + "%" }}
                                                />
                                            </span>
                                            <small className={"budget-status-text " + b.status}>{b.percent}%</small>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="section-title">
                                <h2>Pos Pengeluaran Terbesar</h2>
                                <button className="text-btn" onClick={() => onNavigate("stats", "cycle")}>
                                    Wawasan <ArrowRight size={15} />
                                </button>
                            </div>
                            <CategoriesBreakdown data={data} limit={5} onSelect={onCategory} />
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}
