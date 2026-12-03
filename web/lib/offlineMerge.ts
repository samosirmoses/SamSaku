/** Pure offline merge & preview helpers for Pending Outbox transactions. */
import { type Account, type Category, type Data, type Transaction, period } from "./domain";
import type { PendingOutboxItem } from "./offlineDb";

export function buildPendingPreviewTransaction(
    id: string,
    payload: Record<string, unknown>,
    accounts: Account[],
    categories: Category[]
): Transaction {
    const kind = (payload.kind as Transaction["kind"]) || "expense";
    const accountId = String(payload.account_id || "");
    const toAccountId = payload.to_account_id ? String(payload.to_account_id) : null;
    const categoryId = payload.category_id ? String(payload.category_id) : null;
    const acc = accounts.find(a => a.id === accountId);
    const toAcc = toAccountId ? accounts.find(a => a.id === toAccountId) : null;
    const cat = categoryId ? categories.find(c => c.id === categoryId) : null;
    const rawSplits = Array.isArray(payload.splits) ? (payload.splits as { category_id?: string; amount: number }[]) : [];

    return {
        id: `pending:${id}`,
        date: String(payload.date || ""),
        kind,
        account_id: accountId,
        account_name: acc?.name || "Dompet",
        to_account_id: toAccountId,
        to_account_name: toAcc?.name || null,
        amount: Number(payload.amount || 0),
        fee: Number(payload.fee || 0),
        description: String(payload.description || ""),
        category_id: categoryId,
        category_name: cat?.name || null,
        original_id: payload.original_id ? String(payload.original_id) : null,
        source: "offline",
        source_ref: id,
        pending: true,
        splits: rawSplits.map(s => ({
            category_id: s.category_id || null,
            category_name: s.category_id ? categories.find(c => c.id === s.category_id)?.name || null : null,
            amount: Number(s.amount || 0),
            role: kind === "income" ? "income" : "expense",
        })),
    };
}

/** Merge queued offline transactions into the active cycle's ledger cleanly without duplicates. */
export function mergePendingTransactions(
    data: Data | null,
    pendingItems: PendingOutboxItem[],
    activeMonth: string
): Data | null {
    if (!data || !pendingItems.length) return data;

    const startDay = data.settings?.monthly_start_day || 1;
    const fallbackRange = activeMonth ? period(activeMonth, startDay) : null;
    const start = data.summary?.start || fallbackRange?.start || "";
    const end = data.summary?.end || fallbackRange?.end || "";

    const existingRefs = new Set<string>();
    for (const tx of data.transactions) {
        if (tx.source_ref) existingRefs.add(tx.source_ref);
    }

    const toInject: Transaction[] = [];
    for (const item of pendingItems) {
        if (existingRefs.has(item.id)) continue;
        const d = (item.preview.date || "").slice(0, 10);
        if (start && end && (d < start || d > end)) continue;
        toInject.push({
            ...item.preview,
            pending: true,
            pending_error: item.lastError || null,
        });
    }

    if (!toInject.length) return data;
    toInject.sort((a, b) => b.date.localeCompare(a.date));

    return {
        ...data,
        transactions: [...toInject, ...data.transactions],
    };
}
