"use client";
import { ArrowLeftRight, Plus, Target } from "lucide-react";
import { useMemo, useState } from "react";
import { CatIcon } from "../../components/ui";
import { ancestorIds, buildTree, flattenTree } from "../../lib/categoryTree";
import { type Budget, type Data, compactMoney, money, period } from "../../lib/domain";
import { BudgetCard } from "./BudgetCard";
import { BudgetFormModal } from "./BudgetFormModal";
import { BudgetTransferModal } from "./BudgetTransferModal";
import { MonthPlanCard } from "./MonthPlanCard";

type Group = { rootId: string; rootName: string; rows: { budget: Budget; depth: number }[]; total: number; spent: number };

/** Anggaran: month plan on top, then per-category guards grouped by parent category, then unbudgeted spending. */
export function BudgetsPage({
    data,
    month,
    onNav,
    onDone,
}: {
    data: Data;
    month: string;
    onNav: (page: string) => void;
    onDone: (msg?: string) => void;
}) {
    const [form, setForm] = useState<{ catId?: string; amount?: number } | null>(null);
    const [transferOpen, setTransferOpen] = useState(false);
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
    const totalPct = totalBudget > 0 ? Math.min(100, Math.round((100 * totalSpent) / totalBudget)) : 0;

    return (
        <div className="stack" style={{ gap: 20 }}>
            {data.month_plan && (
                <MonthPlanCard
                    plan={data.month_plan}
                    onOpenBills={() => onNav("bills")}
                    onOpenSavings={() => onNav("savings")}
                    onDone={onDone}
                />
            )}

            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Batas per Kategori</h2>
                        <small className="muted">
                            {totalBudget > 0
                                ? `${money(totalSpent)} dari ${money(totalBudget)} terpakai · ${daysRemaining} hari lagi`
                                : "Pasang batas untuk kategori yang sering jebol, misalnya Makan di luar."}
                        </small>
                    </div>
                    <div className="btns">
                        {budgets.length > 0 && (
                            <button type="button" className="btn sm" onClick={() => setTransferOpen(true)}>
                                <ArrowLeftRight size={14} /> Geser pos
                            </button>
                        )}
                        <button type="button" className="btn primary sm" onClick={() => setForm({})}>
                            <Plus size={14} /> Anggaran
                        </button>
                    </div>
                </div>

                {totalBudget > 0 && (
                    <div className="bar-line budget-total-line">
                        <span className="bar-track budget-pace-track">
                            <span
                                className={"bar " + (totalSpent > totalBudget ? "bar-over" : totalPct > elapsed + 10 ? "bar-warn" : "bar-safe")}
                                style={{ width: `${Math.max(2, totalPct)}%` }}
                            />
                            {elapsed > 0 && elapsed < 100 && <span className="pace-marker" style={{ left: `${elapsed}%` }} />}
                        </span>
                        <small className="muted">
                            {totalPct}% terpakai di {elapsed}% bulan
                            {pacing?.safe_daily_allowance ? ` · aman ${compactMoney(pacing.safe_daily_allowance)}/hari` : ""}
                        </small>
                    </div>
                )}

                {groups.length === 0 ? (
                    <div className="empty-hint-box">
                        <Target size={22} />
                        <p className="empty" style={{ margin: 0 }}>
                            Belum ada anggaran. Anggaran dibuat sekali dan otomatis berlaku tiap bulan; Anda tetap bisa mengubah khusus
                            bulan tertentu.
                        </p>
                    </div>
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
                                        onOpen={() => setForm({ catId: budget.category_id })}
                                    />
                                ))}
                            </div>
                        );
                    })
                )}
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
                    categories={cats.filter(c => c.kind === "expense" && !c.archived)}
                    budgets={budgets.filter(b => b.status !== "paused")}
                    cycleStart={cycleStart}
                    onClose={() => setTransferOpen(false)}
                    onDone={onDone}
                />
            )}
        </div>
    );
}
