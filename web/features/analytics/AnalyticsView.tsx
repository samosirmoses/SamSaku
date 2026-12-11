"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { HeartPulse, TrendingUp } from "lucide-react";
import type { AnalyticsTab } from "../../components/layout/navigation";
import {
    type CategoryRow,
    buildCategoryRows,
    expenseParts,
    paceOptions,
    rollupPreviousSamePeriod,
    spendByCategory,
} from "../../lib/analyticsCycle";
import { childrenMap, descendantIds } from "../../lib/categoryTree";
import { buildCycleStatus } from "../../lib/cycleStatus";
import {
    type Data,
    type Transaction,
    cycleMonthForDate,
    monthLabel,
    period,
    today,
} from "../../lib/domain";
import { BudgetFormModal } from "../budgets/BudgetFormModal";
import { BudgetTransferModal } from "../budgets/BudgetTransferModal";
import { CategoryDrillSheet } from "./CategoryDrillSheet";
import { CategoryRowsCard } from "./CategoryRowsCard";
import { CycleBridge } from "./CycleBridge";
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
    const cycleStatus = useMemo(() => buildCycleStatus(s, todayIso), [s, todayIso]);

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
                    {/* MAKRO: Cycle Status + Cashflow Bridge */}
                    <CycleBridge
                        status={cycleStatus}
                        income={s.income}
                        expense={s.expense}
                        net={s.net}
                        savingsRate={savingsRate}
                        hasPrevious={Boolean(prev)}
                        prevLabel={prevLabel}
                        prevIncome={prevIncome}
                        prevExpense={prevExpense}
                        onOpenIncome={() => setIncomeOpen(true)}
                    />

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
                    <CategoryRowsCard
                        categoryRows={categoryRows}
                        totalExpense={s.expense}
                        hasBudgets={(data.budgets || []).length > 0}
                        hasPrevCatSource={Boolean(prevCatSource)}
                        prevByCat={prevByCat}
                        deltasByName={deltasByName}
                        onDrill={setDrillCat}
                        onOpenTransfer={() => setTransferOpen(true)}
                        onOpenBudget={() => setBudgetModal({})}
                    />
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
