import { type Transaction, compactMoney } from "../../lib/domain";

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
