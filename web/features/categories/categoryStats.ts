import { type Budget, type Category, type Transaction, compactMoney } from "../../lib/domain";
import { budgetTone } from "../../lib/budgetTone";

export type CategoryStat = { amount: number; count: number };

/** Per-category amount & transaction count for the loaded cycle (split-aware, refunds reduce expense). */
export function categoryStats(transactions: Transaction[]): Map<string, CategoryStat> {
    const stats = new Map<string, CategoryStat>();
    const add = (id: string | null | undefined, amount: number) => {
        if (!id) return;
        const cur = stats.get(id) || { amount: 0, count: 0 };
        cur.amount += amount;
        cur.count += 1;
        stats.set(id, cur);
    };
    for (const t of transactions) {
        if (t.pending) continue;
        const sign = t.kind === "refund" ? -1 : 1;
        if (t.splits?.length) {
            for (const s of t.splits) if (s.role !== "fee") add(s.category_id, sign * s.amount);
        } else if (t.kind !== "transfer") {
            add(t.category_id, sign * t.amount);
        }
    }
    return stats;
}

/** Roll a node's own stat together with all descendants. */
export function rollupStat(id: string, stats: Map<string, CategoryStat>, descendants: string[]): CategoryStat {
    return [id, ...descendants].reduce(
        (acc, cid) => {
            const s = stats.get(cid);
            if (s) {
                acc.amount += s.amount;
                acc.count += s.count;
            }
            return acc;
        },
        { amount: 0, count: 0 }
    );
}

export type CategoryRowMetaInput = {
    count: number;
    budgetAmount?: number;
    natureLabel?: string;
    archived?: boolean;
};

/** Build concise metadata segments for a category tree row. */
export function categoryRowMeta({ count, budgetAmount, natureLabel, archived }: CategoryRowMetaInput): string[] {
    const parts: string[] = [];
    if (count > 0) parts.push(`${count} transaksi`);
    if (budgetAmount !== undefined && budgetAmount > 0) parts.push(`anggaran ${compactMoney(budgetAmount)}`);
    if (natureLabel) parts.push(natureLabel);
    if (archived) parts.push("diarsipkan");
    return parts;
}

/** Share percentage (0–100) of an amount against a kind total; returns 0 when total <= 0 or amount <= 0. */
export function categorySharePercent(amount: number, total: number): number {
    if (!Number.isFinite(amount) || !Number.isFinite(total) || total <= 0 || amount <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((amount / total) * 100)));
}

export type BudgetBarState = {
    percent: number;
    status: Budget["status"];
};

/** Clamp a budget's bar percentage to 0–100 (0 when amount <= 0); status follows `budgetTone` so pace/projection warnings match Anggaran & Analisa. */
export function categoryBudgetBar(
    budget: Pick<Budget, "amount" | "percent" | "status"> & Partial<Pick<Budget, "remaining" | "pace" | "overrun_state">>,
): BudgetBarState {
    const raw = budget.amount > 0 && Number.isFinite(budget.percent) ? budget.percent : 0;
    const percent = Math.min(100, Math.max(0, raw));
    const tone = budgetTone(budget);
    const status: Budget["status"] =
        tone === "muted" ? "paused" : tone === "over" ? "over" : tone === "warn" ? "warning" : "safe";
    return { percent, status };
}

/** Check whether a previous-cycle category map contains any non-zero data. */
export function hasPreviousCycleData(prevByCatId: Record<string, number> | null | undefined): boolean {
    return Boolean(prevByCatId && Object.values(prevByCatId).some(v => Number.isFinite(v) && v !== 0));
}

export type CategoryDeltaTone = "positive" | "negative" | "neutral";

export type CategoryCycleDelta =
    | { kind: "new"; delta: number; label: "baru"; tone: CategoryDeltaTone }
    | { kind: "change"; delta: number; label: string; tone: CategoryDeltaTone };

/**
 * Compute delta vs previous cycle for a category or kind total:
 * - null when previous cycle data is unavailable (null/undefined) or unchanged (delta === 0)
 * - { kind: "new", label: "baru" } when previous === 0 and current > 0
 * - { kind: "change", label: "▲/▼ <compactMoney>" } otherwise, with tone flipped for expense vs income.
 */
export function categoryCycleDelta(
    current: number,
    previous: number | null | undefined,
    kind: Category["kind"],
): CategoryCycleDelta | null {
    if (previous === null || previous === undefined || !Number.isFinite(previous) || !Number.isFinite(current)) {
        return null;
    }
    if (previous === 0) {
        if (current > 0) {
            return { kind: "new", delta: current, label: "baru", tone: "neutral" };
        }
        if (current === 0) return null;
        const tone: CategoryDeltaTone = kind === "expense" ? "positive" : "negative";
        return { kind: "change", delta: current, label: `▼ ${compactMoney(Math.abs(current))}`, tone };
    }
    const delta = current - previous;
    if (delta === 0) return null;
    const isUp = delta > 0;
    const tone: CategoryDeltaTone =
        kind === "expense" ? (isUp ? "negative" : "positive") : isUp ? "positive" : "negative";
    return {
        kind: "change",
        delta,
        label: `${isUp ? "▲" : "▼"} ${compactMoney(Math.abs(delta))}`,
        tone,
    };
}

/** Count active (non-archived) categories of a given kind, including subcategories, regardless of transactions. */
export function activeCategoryCount(categories: Category[], kind: Category["kind"]): number {
    let count = 0;
    for (const c of categories) {
        if (c.kind === kind && !c.archived) count += 1;
    }
    return count;
}

/**
 * Filter cycle transactions belonging to a category or any of its descendants.
 * Excludes pending and transfer transactions; includes split transactions when at least one non-fee split matches.
 */
export function categoryTransactions(
    transactions: Transaction[],
    categoryId: string,
    descendants: string[] = [],
): Transaction[] {
    const ids = new Set([categoryId, ...descendants]);
    return transactions.filter(t => {
        if (t.pending || t.kind === "transfer") return false;
        if (t.splits?.length) {
            return t.splits.some(s => s.role !== "fee" && Boolean(s.category_id && ids.has(s.category_id)));
        }
        return Boolean(t.category_id && ids.has(t.category_id));
    });
}
