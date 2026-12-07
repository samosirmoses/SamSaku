/** Per-category spending helpers for Analisa → Siklus Ini (tree roll-up, budget pace per category). */
import { childrenMap, descendantIds } from "./categoryTree";
import type { Budget, Category, Transaction } from "./domain";

export const FEE_KEY = "__fee";
export const NONE_KEY = "__none";

/** Expense split parts of a transaction as [categoryKey, amount] (refunds negative, transfer fees as FEE_KEY). */
export function expenseParts(t: Transaction): [string, number][] {
    if (t.splits?.length) {
        return t.splits
            .filter(s => s.role !== "income")
            .map(s => [s.role === "fee" ? FEE_KEY : s.category_id || NONE_KEY, s.amount] as [string, number]);
    }
    if (t.kind === "expense")
        return [[t.category_id || NONE_KEY, t.amount], ...(t.fee ? [[FEE_KEY, t.fee] as [string, number]] : [])];
    if (t.kind === "refund") return [[t.category_id || NONE_KEY, -t.amount]];
    if (t.kind === "transfer" && t.fee) return [[FEE_KEY, t.fee]];
    return [];
}

/** Own (not rolled-up) spending per category key over the given transactions. */
export function spendByCategory(transactions: Transaction[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const t of transactions) {
        for (const [key, amt] of expenseParts(t)) out.set(key, (out.get(key) || 0) + amt);
    }
    return out;
}

/** Daily spending (one value per day from start to end) limited to `ids` (null = all spending). */
export function dailySpend(transactions: Transaction[], start: string, end: string, ids: Set<string> | null): number[] {
    const startMs = new Date(start + "T12:00:00").getTime();
    const days = Math.max(1, Math.round((new Date(end + "T12:00:00").getTime() - startMs) / 86400000) + 1);
    const out = Array<number>(days).fill(0);
    for (const t of transactions) {
        const idx = Math.round((new Date(t.date.slice(0, 10) + "T12:00:00").getTime() - startMs) / 86400000);
        if (idx < 0 || idx >= days) continue;
        for (const [key, amt] of expenseParts(t)) {
            if (!ids || ids.has(key)) out[idx] += amt;
        }
    }
    return out;
}

export type CategoryRow = {
    key: string;
    name: string;
    categoryId?: string;
    icon?: string | null;
    depth: number;
    parentName?: string;
    /** Spending of the category and all its sub-categories. */
    spent: number;
    /** Share of total cycle spending (top-level rows only; they add up to 100%). */
    sharePct: number | null;
    budget?: Budget;
    hasChildren: boolean;
};

/** Category rows as a tree: top-level rows carry the roll-up, children are listed right below their parent. */
export function buildCategoryRows(
    categories: Category[],
    spend: Map<string, number>,
    budgets: Budget[],
    totalExpense: number,
): CategoryRow[] {
    const cats = categories.filter(c => c.kind === "expense");
    const map = childrenMap(cats);
    const byId = new Map(cats.map(c => [c.id, c]));
    const budgetByCat = new Map(budgets.map(b => [b.category_id, b]));
    const total = Math.max(1, totalExpense);
    const rollup = (id: string) =>
        [id, ...descendantIds(cats, id, map)].reduce((s, cid) => s + (spend.get(cid) || 0), 0);

    const rows: CategoryRow[] = [];
    const visit = (cat: Category, depth: number, parentName?: string) => {
        const spent = rollup(cat.id);
        const budget = budgetByCat.get(cat.id);
        const kids = (map.get(cat.id) || []).filter(k => rollup(k.id) !== 0 || budgetByCat.has(k.id));
        if (spent === 0 && !budget && kids.length === 0) return;
        rows.push({
            key: cat.id,
            name: cat.name,
            categoryId: cat.id,
            icon: cat.icon,
            depth,
            parentName,
            spent,
            sharePct: depth === 0 ? Math.round((100 * spent) / total) : null,
            budget,
            hasChildren: kids.length > 0,
        });
        const own = spend.get(cat.id) || 0;
        const childRows = kids.map(k => ({ k, v: rollup(k.id) })).sort((a, b) => b.v - a.v);
        for (const { k } of childRows) visit(k, depth + 1, cat.name);
        if (own !== 0 && kids.length > 0) {
            rows.push({
                key: `${cat.id}:own`,
                name: `${cat.name} (umum)`,
                categoryId: undefined,
                icon: cat.icon,
                depth: depth + 1,
                parentName: cat.name,
                spent: own,
                sharePct: null,
                hasChildren: false,
            });
        }
    };
    const roots = cats.filter(c => !c.parent_id || !byId.has(c.parent_id)).sort((a, b) => rollup(b.id) - rollup(a.id));
    for (const r of roots) visit(r, 0);
    for (const [key, name] of [
        [NONE_KEY, "Belum dikategorikan"],
        [FEE_KEY, "Biaya admin"],
    ] as const) {
        const v = spend.get(key) || 0;
        if (v !== 0)
            rows.push({ key, name, depth: 0, spent: v, sharePct: Math.round((100 * v) / total), hasChildren: false });
    }
    return rows;
}

export type PaceOption = {
    key: string;
    label: string;
    ids: Set<string> | null;
    reference: number;
    referenceLabel: string;
};

/** Pace-chart choices: all budgeted categories together, each budget on its own, and all spending vs last cycle. */
export function paceOptions(categories: Category[], budgets: Budget[], previousExpense: number): PaceOption[] {
    const map = childrenMap(categories);
    const active = budgets.filter(b => b.status !== "paused" && b.amount > 0);
    const tree = (id: string) => new Set([id, ...descendantIds(categories, id, map)]);
    const top = active.filter(b => !b.covered_by_parent);
    const options: PaceOption[] = [];
    if (top.length > 1) {
        const ids = new Set<string>();
        for (const b of top) for (const id of tree(b.category_id)) ids.add(id);
        options.push({
            key: "budgeted",
            label: "Semua pos beranggaran",
            ids,
            reference: top.reduce((s, b) => s + b.amount, 0),
            referenceLabel: "total anggaran",
        });
    }
    for (const b of [...active].sort((a, z) => z.amount - a.amount)) {
        options.push({
            key: b.category_id,
            label: b.category_name,
            ids: tree(b.category_id),
            reference: b.amount,
            referenceLabel: "anggaran",
        });
    }
    options.push({
        key: "all",
        label: "Semua belanja",
        ids: null,
        reference: previousExpense,
        referenceLabel: "siklus lalu",
    });
    return options;
}
