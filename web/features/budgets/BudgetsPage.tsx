"use client";
import { ArrowLeftRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { CatIcon, EmptyState, PageSummary, RollingMoney } from "../../components/ui";
import { budgetTone } from "../../lib/budgetTone";
import { ancestorIds, buildTree, flattenTree } from "../../lib/categoryTree";
import { type Budget, type Data, type Transaction, compactMoney, money, period } from "../../lib/domain";
import { BudgetCard } from "./BudgetCard";
import { BudgetDetailSheet } from "./BudgetDetailSheet";
import { BudgetFormModal } from "./BudgetFormModal";
import { BudgetTransferModal } from "./BudgetTransferModal";
import { MonthPlanCard } from "./MonthPlanCard";

type Group = { rootId: string; rootName: string; rows: { budget: Budget; depth: number }[]; total: number; spent: number };

export type BudgetsPageProps = {
    data: Data;
    month: string;
    onNav: (page: string) => void;
    onDone: (msg?: string) => void;
    onOpenTx?: (t: Transaction) => void;
};

/**
 * Anggaran: a light summary (what is left of all category limits, with a "where you should be today" marker),
 * the month plan, then per-category guards grouped by parent category, then unbudgeted spending.
 */
export function BudgetsPage({
    data,
    month,
    onNav,
    onDone,
    onOpenTx,
}: BudgetsPageProps) {
    const [form, setForm] = useState<{ catId?: string; amount?: number } | null>(null);
    const [selectedBudget, setSelectedBudget] = useState<Budget | null>(null);
    const [transferOpen, setTransferOpen] = useState(false);
    const [transferToCatId, setTransferToCatId] = useState<string | undefined>(undefined);
    const budgets = useMemo(() => data.budgets || [], [data.budgets]);
    const cats = data.categories;
    const range = period(month, data.settings?.monthly_start_day || 1);
    const cycleStart = data.summary.start || range.start;
    const cycleEnd = data.summary.end || range.end;
    const pacing = data.summary.pacing;
    const elapsed = pacing?.elapsed_percent ?? 0;
    const daysRemaining = pacing?.days_remaining ?? 0;

    const groups = useMemo<Group[]>(() => {
        const byCat = new Map(budgets.map(b => [b.category_id, b]));
        const order = flattenTree(buildTree(cats.filter(c => c.kind === "expense")));
        const map = new Map<string, Group>();
        for (const node of order) {
            const b = byCat.get(node.id);
            if (!b) continue;
            const chain = ancestorIds(cats, node.id);
            const rootId = chain.length ? chain[chain.length - 1] : node.id;
            const rootName = cats.find(c => c.id === rootId)?.name || node.name;
            const depth = chain.filter(a => byCat.has(a)).length;
            const g = map.get(rootId) || { rootId, rootName, rows: [], total: 0, spent: 0 };
            g.rows.push({ budget: b, depth });
            if (!b.covered_by_parent && b.status !== "paused") {
                g.total += b.amount;
                g.spent += b.spent;
            }
            map.set(rootId, g);
        }
        for (const b of budgets) {
            if (!order.some(n => n.id === b.category_id)) {
                map.set(b.category_id, { rootId: b.category_id, rootName: b.category_name, rows: [{ budget: b, depth: 0 }], total: b.amount, spent: b.spent });
            }
        }
        return Array.from(map.values());
    }, [budgets, cats]);

    const unbudgeted = (data.unbudgeted_categories || []).filter(u => u.spent > 0);
    const totalBudget = pacing?.total_budget ?? 0;
    const totalSpent = pacing?.total_budget_spent ?? 0;
    const totalLeft = totalBudget - totalSpent;
    const totalPct = totalBudget > 0 ? Math.min(100, Math.round((100 * totalSpent) / totalBudget)) : 0;
    const totalTone = budgetTone({
        status: pacing?.pacing_status === "over" ? "over" : pacing?.pacing_status === "ahead" ? "warning" : "safe",
        remaining: totalLeft,
    });
    const counts = budgets.reduce(
        (acc, b) => {
            if (b.covered_by_parent) return acc;
            acc[budgetTone(b)]++;
            return acc;
        },
        { over: 0, warn: 0, ok: 0, muted: 0 },
    );
    const statusLine = [
        counts.over ? `${counts.over} lewat batas` : "",
        counts.warn ? `${counts.warn} perlu dijaga` : "",
        counts.ok ? `${counts.ok} aman` : "",
        counts.muted ? `${counts.muted} dijeda` : "",
    ]
        .filter(Boolean)
        .join(" · ");

    const activeBudgets = budgets.filter(b => b.status !== "paused");
    const activeExpenseCats = cats.filter(c => c.kind === "expense" && !c.archived);
    const canShift = activeBudgets.length > 0 && activeExpenseCats.length >= 2;
    const activeBudget = selectedBudget
        ? budgets.find(b => b.id === selectedBudget.id) || selectedBudget
        : null;

    return (
        <div className="stack" style={{ gap: "var(--space-20)" }}>
            {totalBudget > 0 && (
                <PageSummary
                    label={totalLeft < 0 ? "Lewat dari total anggaran" : "Sisa anggaran bulan ini"}
                    amount={<RollingMoney value={Math.abs(totalLeft)} intro="budgets" />}
                    progress={{
                        pct: totalPct,
                        tone: totalTone === "over" ? "over" : totalTone === "warn" ? "warn" : "safe",
                        marker: elapsed,
                        caption: `${totalPct}% terpakai · ${elapsed}% bulan berjalan`,
                        ariaLabel: `${totalPct}% anggaran terpakai saat ${elapsed}% bulan sudah berjalan`,
                    }}
                    items={[
                        { label: "Terpakai", value: money(totalSpent) },
                        { label: "Total batas", value: money(totalBudget) },
                        {
                            label: daysRemaining > 0 ? `Aman per hari · ${daysRemaining} hari lagi` : "Aman per hari",
                            value: pacing?.safe_daily_allowance ? money(pacing.safe_daily_allowance) : "—",
                        },
                    ]}
                />
            )}

            {data.month_plan && (
                <MonthPlanCard
                    plan={data.month_plan}
                    onOpenBills={() => onNav("bills")}
                    onOpenSavings={() => onNav("savings")}
                    onDone={onDone}
                />
            )}

            <section className="budget-board" aria-labelledby="budget-board-title">
                <div className="section-title page-section-head">
                    <div>
                        <h2 id="budget-board-title">Batas per Kategori</h2>
                        <small className="muted">{statusLine || "Pasang batas untuk kategori yang sering jebol"}</small>
                    </div>
                    <div className="btns">
                        {budgets.length > 0 && (
                            <button
                                type="button"
                                className="btn sm budget-shift-btn"
                                onClick={() => {
                                    setTransferToCatId(undefined);
                                    setTransferOpen(true);
                                }}
                                title="Geser pos: pindahkan sisa batas antar kategori"
                                aria-label="Geser pos"
                            >
                                <ArrowLeftRight size={14} aria-hidden="true" /> <span className="btn-text">Geser pos</span>
                            </button>
                        )}
                        <button type="button" className="btn primary sm" onClick={() => setForm({})}>
                            <Plus size={14} aria-hidden="true" /> Anggaran
                        </button>
                    </div>
                </div>

                <div className="card budget-list-card">
                {groups.length === 0 ? (
                    <EmptyState
                        art="chart"
                        title="Belum ada anggaran"
                        description="Anggaran dibuat sekali dan otomatis berlaku tiap bulan; Anda tetap bisa mengubah khusus bulan tertentu."
                        actionLabel="Buat anggaran pertama"
                        onAction={() => setForm({})}
                    />
                ) : (
                    groups.map(g => {
                        const showHeader = g.rows.length > 1 || g.rows[0].budget.category_id !== g.rootId;
                        return (
                            <div key={g.rootId} className="budget-group cascade">
                                {showHeader && (
                                    <div className="budget-group-head">
                                        <h3 className="budget-group-title">{g.rootName}</h3>
                                        <small className="muted">
                                            {compactMoney(g.spent)} / {compactMoney(g.total)}
                                        </small>
                                    </div>
                                )}
                                {g.rows.map(({ budget, depth }, i) => (
                                    <BudgetCard
                                        key={budget.id}
                                        index={i + (showHeader ? 1 : 0)}
                                        budget={budget}
                                        category={cats.find(c => c.id === budget.category_id)}
                                        depth={depth}
                                        elapsedPercent={elapsed}
                                        daysRemaining={daysRemaining}
                                        onOpen={() => setSelectedBudget(budget)}
                                    />
                                ))}
                            </div>
                        );
                    })
                )}
                </div>
            </section>

            {unbudgeted.length > 0 && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>Belum Dianggarkan</h2>
                            <small className="muted">Pengeluaran bulan ini di kategori tanpa batas.</small>
                        </div>
                    </div>
                    <div className="flat-list">
                        {unbudgeted.map(u => (
                            <div key={u.category_id} className="paper-line">
                                <span className="unbudgeted-name">
                                    <CatIcon name={u.category_name} icon={cats.find(c => c.id === u.category_id)?.icon} size={15} squircle />
                                    <span>
                                        <strong>{u.category_name}</strong>
                                        <small>{money(u.spent)} terpakai</small>
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    className="btn sm"
                                    onClick={() => setForm({ catId: u.category_id, amount: u.suggested_amount })}
                                >
                                    <Plus size={13} /> Pasang {compactMoney(u.suggested_amount)}
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {activeBudget && (
                <BudgetDetailSheet
                    budget={activeBudget}
                    data={data}
                    elapsedPercent={elapsed}
                    daysRemaining={daysRemaining}
                    canShift={canShift}
                    onClose={() => setSelectedBudget(null)}
                    onEditLimit={() => setForm({ catId: activeBudget.category_id })}
                    onShiftBudget={() => {
                        setTransferToCatId(activeBudget.category_id);
                        setTransferOpen(true);
                    }}
                    onOpenTx={onOpenTx}
                />
            )}

            {form && (
                <BudgetFormModal
                    categories={cats}
                    budgets={budgets}
                    initialCategoryId={form.catId}
                    initialAmount={form.amount}
                    cycleStart={cycleStart}
                    cycleEnd={cycleEnd}
                    onClose={() => setForm(null)}
                    onDone={onDone}
                />
            )}
            {transferOpen && (
                <BudgetTransferModal
                    categories={activeExpenseCats}
                    budgets={activeBudgets}
                    initialToCategoryId={transferToCatId}
                    cycleStart={cycleStart}
                    onClose={() => {
                        setTransferOpen(false);
                        setTransferToCatId(undefined);
                    }}
                    onDone={onDone}
                />
            )}
        </div>
    );
}
