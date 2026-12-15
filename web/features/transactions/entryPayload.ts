import { type Account, type Data, type Transaction, parseDigits } from "../../lib/domain";

export function shiftIsoDays(iso: string, deltaDays: number): string {
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function extractEditableSplits(tx?: Transaction | null): {
    nonFeeSplits: { category_id: string | null; amount: number }[];
    hasMultiSplits: boolean;
    hasComplexSplits: boolean;
} {
    const nonFeeSplits = (tx?.splits || [])
        .filter(s => s.role !== "fee")
        .map(s => ({ category_id: s.category_id, amount: Math.abs(s.amount) }));
    return {
        nonFeeSplits,
        hasMultiSplits: nonFeeSplits.length > 1,
        hasComplexSplits: nonFeeSplits.length > 2,
    };
}

export function resolveEntryDefaults(
    data: Data,
    tx?: Transaction | null,
    initial?: { account_id?: string; to_account_id?: string }
): { defaultAccId: string; secondAccId: string } {
    const defaultAccId =
        tx?.account_id ||
        initial?.account_id ||
        (data.settings?.default_account_id && data.accounts.some(a => a.id === data.settings.default_account_id)
            ? data.settings.default_account_id
            : data.accounts[0]?.id || "");
    const secondAccId =
        tx?.to_account_id ||
        initial?.to_account_id ||
        data.accounts.find(a => a.id !== defaultAccId)?.id ||
        data.accounts[0]?.id ||
        "";
    return { defaultAccId, secondAccId };
}

function oldAccountDelta(accId: string, tx?: Transaction | null): number {
    if (!tx) return 0;
    let delta = 0;
    if (tx.account_id === accId) {
        if (tx.kind === "income" || tx.kind === "refund") delta += tx.amount;
        else if (tx.kind === "expense") delta -= tx.amount;
        else if (tx.kind === "transfer") delta -= tx.amount + (tx.fee || 0);
    }
    if (tx.kind === "transfer" && tx.to_account_id === accId) {
        delta += tx.amount;
    }
    return delta;
}

export function computeAfterBalance(
    fromAcc: Account | undefined,
    kind: Transaction["kind"],
    numAmount: number,
    numFee: number,
    editingTx?: Transaction | null
): number | null {
    if (!fromAcc || fromAcc.balance == null || numAmount <= 0) return null;
    const base = fromAcc.balance - oldAccountDelta(fromAcc.id, editingTx);
    if (kind === "income" || kind === "refund") return base + numAmount;
    if (kind === "expense") return base - numAmount;
    return base - numAmount - numFee;
}

export function computeTransferAfterBalances(
    fromAcc: Account | undefined,
    toAcc: Account | undefined,
    numAmount: number,
    numFee: number,
    editingTx?: Transaction | null
): { fromBefore: number; fromAfter: number; toBefore: number; toAfter: number } | null {
    if (!fromAcc || !toAcc || numAmount <= 0) return null;
    const fromBefore = fromAcc.balance ?? 0;
    const toBefore = toAcc.balance ?? 0;
    const fromBase = fromBefore - oldAccountDelta(fromAcc.id, editingTx);
    const toBase = toBefore - oldAccountDelta(toAcc.id, editingTx);
    return {
        fromBefore,
        fromAfter: fromBase - numAmount - numFee,
        toBefore,
        toAfter: toBase + numAmount,
    };
}

export type EntryPayloadInput = {
    isEdit: boolean;
    submitPath?: string;
    sourceRef: string;
    kind: Transaction["kind"];
    txDate: string;
    description: string;
    accountId: string;
    toAccountId: string;
    amount: string;
    fee: string;
    catId: string;
    split: boolean;
    splitAmount: string;
    splitCatId: string;
    originalId: string;
    learnMerchant?: boolean;
    preservedSplits?: { category_id: string | null; amount: number }[];
};

export function buildTransactionPayload(
    input: EntryPayloadInput
): { payload: Record<string, unknown>; numAmount: number } | { error: string; focusAmount?: boolean } {
    const numAmount = parseDigits(input.amount);
    if (!numAmount || numAmount <= 0) {
        return { error: "Masukkan nominal transaksi yang valid.", focusAmount: true };
    }

    let payload: Record<string, unknown> = {
        source_ref: input.submitPath || input.isEdit ? undefined : input.sourceRef,
        kind: input.kind,
        date: input.txDate,
        description: input.description.trim(),
        account_id: input.accountId,
        amount: numAmount,
        category_id: input.kind === "transfer" ? null : input.catId || null,
        learn_merchant: input.learnMerchant ? true : undefined,
    };

    if (input.split && input.kind !== "transfer" && input.kind !== "refund") {
        // Preserve 3+ split rows intact when editing metadata without dropping extra splits.
        if (input.preservedSplits && input.preservedSplits.length > 2) {
            const preservedTotal = input.preservedSplits.reduce((s, r) => s + r.amount, 0);
            if (preservedTotal !== numAmount) {
                return {
                    error: "Transaksi ini memiliki 3+ rincian split. Untuk mengubah nominal total, matikan mode split atau ubah melalui impor.",
                };
            }
            payload = {
                ...payload,
                category_id: null,
                splits: input.preservedSplits.map(r => ({ category_id: r.category_id, amount: r.amount })),
            };
        } else {
            const a = parseDigits(input.splitAmount);
            const b = input.splitCatId;
            if (!input.catId || !b || input.catId === b || a <= 0 || a >= numAmount) {
                return { error: "Pilih dua kategori berbeda dan nominal bagian pertama di antara nol dan total." };
            }
            payload = {
                ...payload,
                category_id: null,
                splits: [
                    { category_id: input.catId, amount: a },
                    { category_id: b, amount: numAmount - a },
                ],
            };
        }
    }

    if (input.kind === "transfer") {
        payload.to_account_id = input.toAccountId;
        payload.fee = parseDigits(input.fee);
        if (payload.to_account_id === payload.account_id) {
            return { error: "Pilih dua dompet berbeda untuk transfer." };
        }
    }

    if (input.kind === "refund") {
        if (!input.originalId) {
            return { error: "Pilih transaksi pengeluaran asal untuk refund." };
        }
        payload.original_id = input.originalId;
    }

    return { payload, numAmount };
}

/** Reconstruct a POST /v1/transactions payload from a deleted transaction (omits source_ref to prevent 409). */
export function buildUndoTransactionPayload(tx: Transaction): Record<string, unknown> {
    const { nonFeeSplits } = extractEditableSplits(tx);
    const payload: Record<string, unknown> = {
        date: tx.date.slice(0, 10),
        kind: tx.kind,
        account_id: tx.account_id,
        amount: tx.amount,
        description: tx.description || "",
        category_id: tx.kind === "transfer" || nonFeeSplits.length > 1 ? null : tx.category_id || null,
    };

    if (tx.kind === "transfer") {
        payload.to_account_id = tx.to_account_id;
        payload.fee = tx.fee || 0;
    }

    if (tx.kind === "refund") {
        payload.original_id = tx.original_id;
    }

    if (nonFeeSplits.length > 1) {
        payload.splits = nonFeeSplits.map(s => ({
            category_id: s.category_id,
            amount: Math.abs(s.amount),
        }));
    }

    return payload;
}
