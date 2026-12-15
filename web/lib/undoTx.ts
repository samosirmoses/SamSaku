import { post } from "./api";
import type { Transaction } from "./domain";

/** Recreates a deleted transaction from its snapshot for one-click Undo. */
export async function restoreDeletedTransaction(tx: Transaction): Promise<void> {
    const payload: Record<string, unknown> = {
        kind: tx.kind,
        amount: tx.amount,
        date: tx.date,
        description: tx.description,
        account_id: tx.account_id,
    };
    if (tx.kind === "transfer") {
        if (tx.to_account_id) payload.to_account_id = tx.to_account_id;
        if (tx.fee) payload.fee = tx.fee;
    } else {
        if (tx.category_id) payload.category_id = tx.category_id;
        if (tx.original_id) payload.original_id = tx.original_id;
        if (tx.splits && tx.splits.length > 0) {
            payload.splits = tx.splits.map(s => ({
                category_id: s.category_id,
                amount: s.amount,
            }));
        }
    }
    await post("/transactions", payload);
}
