"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeftRight, ChevronRight, HeartPulse, Plus, TrendingUp } from "lucide-react";
import type { AnalyticsTab } from "../../components/layout/navigation";
import { CatIcon, EmptyState } from "../../components/ui";
import {
    type CategoryRow,
    buildCategoryRows,
    expenseParts,
    paceOptions,
    rollupPreviousSamePeriod,
    spendByCategory,
} from "../../lib/analyticsCycle";
import { childrenMap, descendantIds } from "../../lib/categoryTree";
import {
    type Data,
    type Transaction,
    compactMoney,
    cycleMonthForDate,
    money,
    monthLabel,
    period,
    shortDate,
    today,
} from "../../lib/domain";
import { BudgetFormModal } from "../budgets/BudgetFormModal";
import { BudgetTransferModal } from "../budgets/BudgetTransferModal";
import { CategoryDrillSheet } from "./CategoryDrillSheet";
import { IncomeBreakdownSheet } from "./IncomeBreakdownSheet";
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
    onNav,
    onPickMonth,
    onOpenTx,
    onDone,
}: {
    data: Data;
    month: string;
    tab: AnalyticsTab;
    setTab: (next: AnalyticsTab) => void;
    onNav?: (nextPage: string, nextTab?: string) => void;
    onPickMonth?: (nextMonth: string) => void;
    onOpenTx: (t: Transaction) => void;
    onDone: (msg?: string) => void;
}) {
    const [drillCat, setDrillCat] = useState<CategoryRow | null>(null);
    const [incomeOpen, setIncomeOpen] = useState(false);
    const [budgetModal, setBudgetModal] = useState<{ catId?: string; amount?: number } | null>(null);
    const [transferOpen, setTransferOpen] = useState(false);

    const s = data.summary;
    const prev = s.previous;
    const startDay = data.settings?.monthly_start_day || 1;
    const todayIso = today();
    const currentCycleMonth = cycleMonthForDate(todayIso, startDay);
    const isCurrentCycle = !month || month === currentCycleMonth;
    const fallbackRange = period(month, startDay);
    const range = { start: s.start || fallbackRange.start, end: s.end || fallbackRange.end };
    const isActiveCycle = range.start <= todayIso && todayIso <= range.end;
    const daysElapsed = isActiveCycle
        ? s.pacing?.days_elapsed ||
          Math.max(
              1,
              Math.round((new Date(todayIso + "T12:00:00").getTime() - new Date(range.start + "T12:00:00").getTime()) / 86400000) + 1,
          )
        : 0;
    const useSamePeriod =
        isActiveCycle && prev?.income_same_period !== undefined && prev?.expense_same_period !== undefined;
    const prevIncome = useSamePeriod ? prev.income_same_period! : prev?.income ?? 0;
    const prevExpense = useSamePeriod ? prev.expense_same_period! : prev?.expense ?? 0;
    const prevLabel = useSamePeriod ? `Lalu (s.d. hari ke-${daysElapsed})` : "Lalu";
    const prevCatSource = isActiveCycle
        ? prev?.by_category_id_same_period ?? prev?.by_category_id
        : prev?.by_category_id;

    const savingsRate = s.income > 0 ? Math.round(((s.income - s.expense) / s.income) * 100) : 0;

    const spend = useMemo(() => spendByCategory(data.transactions), [data.transactions]);
    const categoryRows = useMemo(
        () => buildCategoryRows(data.categories, spend, data.budgets || [], s.expense),
        [data.categories, spend, data.budgets, s.expense],
    );
    const prevByCat = useMemo(
        () => rollupPreviousSamePeriod(data.categories, prev, isActiveCycle),
        [data.categories, prev, isActiveCycle],
    );
    const deltasByName = useMemo(
        () => new Map((s.category_deltas || []).map(d => [d.name, d.delta])),
        [s.category_deltas],
    );
    const pace = useMemo(
        () => paceOptions(data.categories, data.budgets || [], prev?.expense || 0),
        [data.categories, data.budgets, prev?.expense],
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
        [data.categories],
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
                            <button
                                type="button"
                                className="bridge-stat bridge-stat-btn"
                                onClick={() => setIncomeOpen(true)}
                            >
                                <span>
                                    Uang Masuk <ChevronRight size={13} style={{ verticalAlign: "-2px" }} />
                                </span>
                                <strong className="income">+{money(s.income)}</strong>
                                {prev && <small>{prevLabel}: {compactMoney(prevIncome)}</small>}
                            </button>
                            <div className="bridge-stat">
                                <span>Uang Keluar</span>
                                <strong className="expense-amt">−{money(s.expense)}</strong>
                                {prev && <small>{prevLabel}: {compactMoney(prevExpense)}</small>}
                            </div>
                            <div className="bridge-stat">
                                <span>Sisa Kas Bersih</span>
                                <strong className={s.net >= 0 ? "income" : "expense-amt"}>
                                    {s.net > 0 ? "+" : ""}
                                    {money(s.net)}
                                </strong>
                                <small>{s.income > 0 ? `Rasio ditabung: ${savingsRate}%` : "Belum ada pemasukan"}</small>
                            </div>
                        </div>
                    </section>

                    {/* MESO 1: Spending Pace Curve (Expense-only scale, bill-adjusted, actual prev curve + scrub) */}
                    <SpendingPaceChart
                        transactions={data.transactions}
                        bills={data.recurring_bills}
                        start={range.start}
                        end={range.end}
                        options={pace}
                        previousDailyExpense={prev?.daily_expense}
                    />

                    {/* MESO 2: Unified Category Spending + Budget Progress + Roll-up MoM Delta */}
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
                                    const delta = prevCatSource
                                        ? row.spent - (prevByCat.get(row.key) ?? 0)
                                        : row.hasChildren
                                          ? null
                                          : deltasByName.get(row.name);
                                    const base = row.sharePct ?? Math.round((100 * row.spent) / Math.max(1, s.expense));
                                    const pct = b ? Math.min(100, Math.max(2, b.percent)) : Math.min(100, Math.max(2, base));
                                    const barCls = b
                                        ? b.status === "over"
                                            ? "bar-over"
                                            : b.status === "warning" || b.overrun_state === "will_overrun"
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
                                                        {b?.overrun_state === "will_overrun" && b.overrun_date ? (
                                                            <span className="warn"> · habis ±{shortDate(b.overrun_date)}</span>
                                                        ) : null}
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
                    transactions={data.transactions}
                    onNav={onNav}
                    onOpenTx={onOpenTx}
                    onGoCurrentCycle={onPickMonth ? () => onPickMonth(currentCycleMonth) : undefined}
                />
            )}

            {drillCat && (
                <CategoryDrillSheet
                    row={drillCat}
                    data={data}
                    transactions={drillTxs}
                    cycleStart={range.start}
                    onClose={() => setDrillCat(null)}
                    onEditBudget={cid => {
                        setDrillCat(null);
                        setBudgetModal({ catId: cid });
                    }}
                    onOpenTx={onOpenTx}
                />
            )}

            {incomeOpen && (
                <IncomeBreakdownSheet data={data} onClose={() => setIncomeOpen(false)} onOpenTx={onOpenTx} />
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
