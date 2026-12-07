"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeftRight, ChevronRight, HeartPulse, Plus, TrendingUp } from "lucide-react";
import type { AnalyticsTab } from "../../components/layout/navigation";
import { CatIcon, EmptyState, Modal, TxList } from "../../components/ui";
import {
    type CategoryRow,
    buildCategoryRows,
    expenseParts,
    paceOptions,
    spendByCategory,
} from "../../lib/analyticsCycle";
import { childrenMap, descendantIds } from "../../lib/categoryTree";
import {
    type Budget,
    type Data,
    type Transaction,
    compactMoney,
    cycleMonthForDate,
    money,
    monthLabel,
    period,
    today,
} from "../../lib/domain";
import { BudgetFormModal } from "../budgets/BudgetFormModal";
import { BudgetTransferModal } from "../budgets/BudgetTransferModal";
import { SpendingPaceChart } from "./SpendingPaceChart";
import { TrendsPanel } from "./TrendsPanel";

const HealthPanel = dynamic(() => import("./health/HealthPanel").then(m => m.HealthPanel), {
    loading: () => <div role="status" className="card loading">Menghitung kesehatan keuangan…</div>,
});


export function AnalyticsView({
    data,
    month,
    tab,
    setTab,
    onPickMonth,
    onOpenTx,
    onDone,
}: {
    data: Data;
    month: string;
    tab: AnalyticsTab;
    setTab: (next: AnalyticsTab) => void;
    onPickMonth?: (nextMonth: string) => void;
    onOpenTx: (t: Transaction) => void;
    onDone: (msg?: string) => void;
}) {
    const [drillCat, setDrillCat] = useState<CategoryRow | null>(null);
    const [budgetModal, setBudgetModal] = useState<{ catId?: string; amount?: number } | null>(null);
    const [transferOpen, setTransferOpen] = useState(false);

    const s = data.summary;
    const prev = s.previous;
    const startDay = data.settings?.monthly_start_day || 1;
    const currentCycleMonth = cycleMonthForDate(today(), startDay);
    const isCurrentCycle = !month || month === currentCycleMonth;
    const fallbackRange = period(month, startDay);
    const range = { start: s.start || fallbackRange.start, end: s.end || fallbackRange.end };

    const savingsRate = s.income > 0 ? Math.round(((s.income - s.expense) / s.income) * 100) : 0;

    const spend = useMemo(() => spendByCategory(data.transactions), [data.transactions]);
    const categoryRows = useMemo(
        () => buildCategoryRows(data.categories, spend, data.budgets || [], s.expense),
        [data.categories, spend, data.budgets, s.expense]
    );
    const deltasByName = useMemo(
        () => new Map((s.category_deltas || []).map(d => [d.name, d.delta])),
        [s.category_deltas]
    );
    const pace = useMemo(
        () => paceOptions(data.categories, data.budgets || [], prev?.expense || 0),
        [data.categories, data.budgets, prev?.expense]
    );

    const drillTxs = useMemo(() => {
        if (!drillCat) return [];
        const keys = drillCat.categoryId
            ? new Set([drillCat.categoryId, ...descendantIds(data.categories, drillCat.categoryId, childrenMap(data.categories))])
            : new Set([drillCat.key.replace(/:own$/, "")]);
        return data.transactions.filter(t => expenseParts(t).some(([k]) => keys.has(k)));
    }, [drillCat, data.transactions, data.categories]);

    const healthRefreshKey = [
        s.income,
        s.expense,
        data.transactions.length,
        (data.recurring_bills || []).length,
        (data.goals || []).map(g => g.reserved).join(","),
        (data.budgets || []).map(b => b.amount).join(","),
    ].join("|");

    const expenseCategories = useMemo(
        () => data.categories.filter(c => c.kind === "expense" && !c.archived),
        [data.categories]
    );

    return (
        <div className="stack" style={{ gap: 20 }}>
            <div className="subtab-bar" role="tablist" aria-label="Tampilan Analisa">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "cycle"}
                    className={tab === "cycle" ? "active" : ""}
                    onClick={() => setTab("cycle")}
                >
                    Siklus Ini
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "trends"}
                    className={tab === "trends" ? "active" : ""}
                    onClick={() => setTab("trends")}
                >
                    <TrendingUp size={14} /> Tren 6–12 Bulan
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "health"}
                    className={tab === "health" ? "active" : ""}
                    onClick={() => setTab("health")}
                >
                    <HeartPulse size={14} /> Kesehatan
                </button>
            </div>

            {tab === "cycle" && (
                <>
                    {/* MAKRO: Cashflow Bridge */}
                    <section className="card">
                        <div className="section-title" style={{ marginBottom: 14 }}>
                            <div>
                                <h2>Arus Kas Siklus Ini</h2>
                                <small className="muted">Pemasukan dikurangi pengeluaran menjadi sisa kas bersih</small>
                            </div>
                        </div>
                        <div className="cashflow-bridge">
                            <div className="bridge-stat">
                                <span>Uang Masuk</span>
                                <strong className="income">+{money(s.income)}</strong>
                                {prev && <small>Lalu: {compactMoney(prev.income)}</small>}
                            </div>
                            <div className="bridge-stat">
                                <span>Uang Keluar</span>
                                <strong className="expense-amt">−{money(s.expense)}</strong>
                                {prev && <small>Lalu: {compactMoney(prev.expense)}</small>}
                            </div>
                            <div className="bridge-stat">
                                <span>Sisa Kas Bersih</span>
                                <strong className={s.net >= 0 ? "income" : "expense-amt"}>
                                    {s.net > 0 ? "+" : ""}
                                    {money(s.net)}
                                </strong>
                                <small>Rasio ditabung: {savingsRate}%</small>
                            </div>
                        </div>
                    </section>

                    {/* MESO 1: Spending Pace Curve (Expense-only scale, never flattened by salary) */}
                    <SpendingPaceChart transactions={data.transactions} start={range.start} end={range.end} options={pace} />

                    {/* MESO 2: Unified Category Spending + Budget Progress + MoM Delta */}
                    <section className="card">
                        <div className="section-title">
                            <div>
                                <h2>Pos Pengeluaran &amp; Anggaran</h2>
                                <small className="muted">Ketuk kategori untuk melihat rincian transaksi di tempat</small>
                            </div>
                            <div className="btns">
                                {(data.budgets || []).length > 0 && (
                                    <button type="button" className="btn sm" onClick={() => setTransferOpen(true)}>
                                        <ArrowLeftRight size={13} /> Geser Pos
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="btn primary sm"
                                    onClick={() => setBudgetModal({})}
                                >
                                    <Plus size={14} /> Anggaran
                                </button>
                            </div>
                        </div>

                        {categoryRows.length === 0 ? (
                            <EmptyState
                                compact
                                title="Belum ada pengeluaran di siklus ini"
                                description="Pos kategori, progres anggaran, dan perbandingan bulan lalu akan muncul di sini."
                            />
                        ) : (
                            <div>
                                {categoryRows.map(row => {
                                    const b = row.budget;
                                    const delta = row.hasChildren ? null : deltasByName.get(row.name);
                                    const base = row.sharePct ?? Math.round((100 * row.spent) / Math.max(1, s.expense));
                                    const pct = b ? Math.min(100, Math.max(2, b.percent)) : Math.min(100, Math.max(2, base));
                                    const barCls = b
                                        ? b.status === "over"
                                            ? "bar-over"
                                            : b.status === "warning"
                                              ? "bar-warn"
                                              : "bar-safe"
                                        : "bar-safe";
                                    return (
                                        <button
                                            key={row.key}
                                            type="button"
                                            className={`analytics-cat-row depth-${Math.min(2, row.depth)}`}
                                            onClick={() => setDrillCat(row)}
                                        >
                                            <CatIcon name={row.name} icon={row.icon} size={18} squircle />
                                            <div className="analytics-cat-body">
                                                <div className="analytics-cat-top">
                                                    <strong>{row.name}</strong>
                                                    <span className="analytics-cat-amt">
                                                        <b className={b?.status === "over" ? "expense-amt" : ""}>
                                                            {money(row.spent)}
                                                        </b>
                                                        {b && <small className="muted">/ {compactMoney(b.amount)}</small>}
                                                    </span>
                                                </div>
                                                <div className="bar-line">
                                                    <span className="bar-track" style={{ height: 6 }}>
                                                        <span className={`bar ${barCls}`} style={{ width: `${pct}%` }} />
                                                    </span>
                                                </div>
                                                <div className="analytics-cat-meta">
                                                    <span>
                                                        {row.sharePct !== null
                                                            ? `${row.sharePct}% dari belanja`
                                                            : `bagian dari ${row.parentName}`}
                                                        {b ? ` · ${b.percent}% anggaran` : ""}
                                                    </span>
                                                    {delta !== null && delta !== undefined && delta !== 0 && (
                                                        <span className={delta > 0 ? "expense-amt" : "income"}>
                                                            {delta > 0 ? "+" : "−"}
                                                            {compactMoney(Math.abs(delta))} vs lalu
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <ChevronRight size={16} className="muted" />
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </>
            )}

            {tab === "trends" && <TrendsPanel month={month} refreshKey={healthRefreshKey} />}
            {tab === "health" && (
                <HealthPanel
                    refreshKey={healthRefreshKey}
                    isCurrentCycle={isCurrentCycle}
                    selectedMonthLabel={month ? monthLabel(month) : undefined}
                    onGoCurrentCycle={onPickMonth ? () => onPickMonth(currentCycleMonth) : undefined}
                />
            )}

            {/* MIKRO: In-Place Drilldown Sheet (no forced tab switch!) */}
            {drillCat && (
                <Modal
                    title={drillCat.name}
                    subtitle={`Total ${money(drillCat.spent)} (${
                        drillCat.sharePct ?? Math.round((100 * drillCat.spent) / Math.max(1, s.expense))
                    }% belanja siklus)`}
                    onClose={() => setDrillCat(null)}
                    variant="drawer"
                >
                    <div className="form drill-sheet" style={{ gap: 16 }}>
                        <div className="drill-budget-row">
                            <div className="drill-budget-status">
                                <small className="muted">Status Anggaran</small>
                                <div className="drill-budget-value">
                                    {drillCat.budget ? (
                                        <>
                                            <span>{money(drillCat.budget.spent)}</span>{" "}
                                            <span>/ {money(drillCat.budget.amount)}</span>{" "}
                                            <span>({drillCat.budget.percent}%)</span>
                                        </>
                                    ) : (
                                        "Belum diatur anggaran"
                                    )}
                                </div>
                            </div>
                            {drillCat.categoryId && (
                                <button
                                    type="button"
                                    className="btn sm drill-budget-btn"
                                    onClick={() => {
                                        const cid = drillCat.categoryId;
                                        setDrillCat(null);
                                        setBudgetModal({ catId: cid });
                                    }}
                                >
                                    {drillCat.budget ? "Ubah Anggaran" : "Atur Anggaran"}
                                </button>
                            )}
                        </div>

                        <TxList
                            rows={drillTxs}
                            accounts={data.accounts}
                            categories={data.categories}
                            open={t => {
                                setDrillCat(null);
                                onOpenTx(t);
                            }}
                        />
                    </div>
                </Modal>
            )}

            {budgetModal && (
                <BudgetFormModal
                    categories={data.categories}
                    budgets={data.budgets || []}
                    initialCategoryId={budgetModal.catId}
                    initialAmount={budgetModal.amount}
                    cycleStart={range.start}
                    cycleEnd={range.end}
                    onClose={() => setBudgetModal(null)}
                    onDone={msg => {
                        setBudgetModal(null);
                        onDone(msg || "Anggaran disimpan.");
                    }}
                />
            )}

            {transferOpen && (
                <BudgetTransferModal
                    budgets={(data.budgets || []).filter(b => b.status !== "paused")}
                    categories={expenseCategories}
                    cycleStart={range.start}
                    onClose={() => setTransferOpen(false)}
                    onDone={msg => {
                        setTransferOpen(false);
                        onDone(msg);
                    }}
                />
            )}
        </div>
    );
}
