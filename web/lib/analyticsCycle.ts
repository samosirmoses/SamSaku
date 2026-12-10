/** Per-category spending helpers for Analisa → Siklus Ini (tree roll-up, canonical pace projection, top merchants). */
import { childrenMap, descendantIds } from "./categoryTree";
import type { Budget, Category, RecurringBill, Summary, Transaction } from "./domain";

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

/** Income split parts of a transaction as [categoryKey, amount]. */
export function incomeParts(t: Transaction): [string, number][] {
    if (t.splits?.length) {
        return t.splits
            .filter(s => s.role === "income")
            .map(s => [s.category_id || NONE_KEY, s.amount] as [string, number]);
    }
    if (t.kind === "income") return [[t.category_id || NONE_KEY, t.amount]];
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

/** Own (not rolled-up) income per category key over the given transactions. */
export function incomeByCategory(transactions: Transaction[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const t of transactions) {
        for (const [key, amt] of incomeParts(t)) out.set(key, (out.get(key) || 0) + amt);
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

export type PaceProjection = {
    daysTotal: number;
    daysElapsed: number;
    daysAfterToday: number;
    daily: number[];
    cumulative: number[];
    spent: number;
    recurringPaid: number;
    unpaidBills: number;
    projected: number;
    isCurrentCycle: boolean;
};

/** Canonical Spending Pace projection (before/active/after cycle; excludes paid recurring from daily burn). */
export function computePaceProjection({
    transactions,
    bills = [],
    start,
    end,
    todayIso,
    ids,
}: {
    transactions: Transaction[];
    bills?: RecurringBill[];
    start: string;
    end: string;
    todayIso: string;
    ids: Set<string> | null;
}): PaceProjection {
    const daily = dailySpend(transactions, start, end, ids);
    const daysTotal = daily.length;
    const isBefore = todayIso < start;
    const isAfter = todayIso > end;
    const isCurrentCycle = !isBefore && !isAfter;
    const startMs = new Date(start + "T12:00:00").getTime();
    const daysElapsed = isBefore
        ? 0
        : isAfter
          ? daysTotal
          : Math.max(1, Math.min(daysTotal, Math.round((new Date(todayIso + "T12:00:00").getTime() - startMs) / 86400000) + 1));
    const daysAfterToday = isBefore ? daysTotal : isAfter ? 0 : Math.max(0, daysTotal - daysElapsed);

    const cumulative: number[] = [];
    daily.slice(0, Math.max(1, daysElapsed)).reduce((run, v) => {
        const next = run + v;
        cumulative.push(Math.max(0, next));
        return next;
    }, 0);
    const spent = daysElapsed === 0 ? daily.reduce((a, b) => a + b, 0) : cumulative[cumulative.length - 1] || 0;

    let recurringPaid = 0;
    for (const t of transactions) {
        if (t.source !== "recurring" || t.date.slice(0, 10) < start || t.date.slice(0, 10) > end) continue;
        for (const [key, amt] of expenseParts(t)) {
            if (!ids || ids.has(key)) recurringPaid += amt;
        }
    }

    const unpaidBills = isAfter
        ? 0
        : bills
              .filter(b => b.active && b.cycle_amount > 0 && (!ids || (b.category_id != null && ids.has(b.category_id))))
              .reduce((s, b) => s + b.cycle_amount, 0);

    let projected = spent;
    if (isBefore) {
        projected = spent + unpaidBills;
    } else if (isCurrentCycle && daysElapsed > 0) {
        const flexibleSpent = Math.max(0, spent - recurringPaid);
        projected = spent + Math.floor((flexibleSpent * daysAfterToday) / daysElapsed) + unpaidBills;
    }

    return {
        daysTotal,
        daysElapsed,
        daysAfterToday,
        daily,
        cumulative,
        spent,
        recurringPaid,
        unpaidBills,
        projected,
        isCurrentCycle,
    };
}

/** Align previous cycle daily expenses onto day indices 0..daysCurrent-1 (cut longer, plateau shorter). */
export function alignPreviousCumulative(prevDaily: number[] | undefined, daysCurrent: number): number[] {
    if (!prevDaily?.length || daysCurrent <= 0) return [];
    const cum: number[] = [];
    prevDaily.reduce((run, v) => {
        const next = run + v;
        cum.push(Math.max(0, next));
        return next;
    }, 0);
    const last = cum[cum.length - 1] ?? 0;
    return Array.from({ length: daysCurrent }, (_, i) => (i < cum.length ? cum[i] : last));
}

/** Roll up previous-cycle amounts per category_id (including synthetic `:own`, `__fee`, `__none` keys). */
export function rollupPreviousByCategory(
    categories: Category[],
    prevByCatId: Record<string, number> | undefined,
    kind: "expense" | "income",
): Map<string, number> {
    const out = new Map<string, number>();
    if (!prevByCatId) return out;
    const cats = categories.filter(c => c.kind === kind);
    const map = childrenMap(cats);
    for (const c of cats) {
        const own = prevByCatId[c.id] || 0;
        const total = [c.id, ...descendantIds(cats, c.id, map)].reduce((s, cid) => s + (prevByCatId[cid] || 0), 0);
        out.set(c.id, total);
        out.set(`${c.id}:own`, own);
    }
    if (prevByCatId[NONE_KEY] !== undefined) out.set(NONE_KEY, prevByCatId[NONE_KEY]);
    if (prevByCatId[FEE_KEY] !== undefined) out.set(FEE_KEY, prevByCatId[FEE_KEY]);
    return out;
}

/** Pick & roll up same-period previous expense map on active cycles (falls back to full map). */
export function rollupPreviousSamePeriod(categories: Category[], previous: Summary["previous"], isActiveCycle: boolean): Map<string, number> {
    const src = isActiveCycle ? (previous?.by_category_id_same_period ?? previous?.by_category_id) : previous?.by_category_id;
    return rollupPreviousByCategory(categories, src, "expense");
}

export type MerchantSummary = { key: string; label: string; count: number; total: number };

/** Top merchants/payees by total spending & frequency for a set of transactions (used inside CategoryDrillSheet). */
export function topMerchantsForTransactions(transactions: Transaction[], limit = 5): MerchantSummary[] {
    const groups = new Map<string, MerchantSummary>();
    for (const t of transactions) {
        const amt = expenseParts(t).reduce((s, [, v]) => s + v, 0);
        if (amt <= 0) continue;
        const raw = (t.description || "").trim() || "Tanpa catatan";
        const key = raw.toLowerCase().replace(/\s+/g, " ");
        const cur = groups.get(key);
        if (cur) {
            cur.count += 1;
            cur.total += amt;
        } else {
            groups.set(key, { key, label: raw, count: 1, total: amt });
        }
    }
    return Array.from(groups.values())
        .sort((a, b) => b.total - a.total || b.count - a.count || a.label.localeCompare(b.label, "id"))
        .slice(0, limit);
}

export type CategoryRow = {
    key: string;
    name: string;
    categoryId?: string;
    icon?: string | null;
    depth: number;
    parentName?: string;
    /** Spending (or income) of the category and all its sub-categories. */
    spent: number;
    /** Share of total cycle spending/income (top-level rows only; they add up to 100%). */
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

/** Income category rows as a tree for IncomeBreakdownSheet. */
export function buildIncomeRows(categories: Category[], incomeMap: Map<string, number>, totalIncome: number): CategoryRow[] {
    const cats = categories.filter(c => c.kind === "income");
    const map = childrenMap(cats);
    const byId = new Map(cats.map(c => [c.id, c]));
    const total = Math.max(1, totalIncome);
    const rollup = (id: string) =>
        [id, ...descendantIds(cats, id, map)].reduce((s, cid) => s + (incomeMap.get(cid) || 0), 0);

    const rows: CategoryRow[] = [];
    const visit = (cat: Category, depth: number, parentName?: string) => {
        const amt = rollup(cat.id);
        const kids = (map.get(cat.id) || []).filter(k => rollup(k.id) !== 0);
        if (amt === 0 && kids.length === 0) return;
        rows.push({
            key: cat.id,
            name: cat.name,
            categoryId: cat.id,
            icon: cat.icon,
            depth,
            parentName,
            spent: amt,
            sharePct: depth === 0 ? Math.round((100 * amt) / total) : null,
            hasChildren: kids.length > 0,
        });
        const own = incomeMap.get(cat.id) || 0;
        for (const k of [...kids].sort((a, b) => rollup(b.id) - rollup(a.id))) visit(k, depth + 1, cat.name);
        if (own !== 0 && kids.length > 0) {
            rows.push({
                key: `${cat.id}:own`,
                name: `${cat.name} (umum)`,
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
    const none = incomeMap.get(NONE_KEY) || 0;
    if (none !== 0) {
        rows.push({
            key: NONE_KEY,
            name: "Pemasukan lainnya",
            depth: 0,
            spent: none,
            sharePct: Math.round((100 * none) / total),
            hasChildren: false,
        });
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
