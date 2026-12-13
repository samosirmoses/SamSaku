import type { Transaction, WealthOverview } from "../../lib/domain";

export type WalletFlow = { inflow: number; outflow: number; count: number };

/**
 * Uang masuk dan keluar per dompet dari transaksi siklus yang sedang dimuat. Transfer dihitung di kedua sisi
 * (keluar dari asal termasuk biaya admin, masuk ke tujuan), sama dengan cara saldo dompet dihitung.
 */
export function walletFlows(transactions: Transaction[]): Map<string, WalletFlow> {
    const flows = new Map<string, WalletFlow>();
    const at = (id: string) => {
        let f = flows.get(id);
        if (!f) {
            f = { inflow: 0, outflow: 0, count: 0 };
            flows.set(id, f);
        }
        return f;
    };
    for (const t of transactions) {
        const amount = Math.abs(t.amount || 0);
        if (t.kind === "income" || t.kind === "refund") {
            const f = at(t.account_id);
            f.inflow += amount;
            f.count++;
        } else if (t.kind === "expense") {
            const f = at(t.account_id);
            f.outflow += amount;
            f.count++;
        } else if (t.kind === "transfer") {
            const from = at(t.account_id);
            from.outflow += amount + Math.abs(t.fee || 0);
            from.count++;
            if (t.to_account_id) {
                const to = at(t.to_account_id);
                to.inflow += amount;
                to.count++;
            }
        }
    }
    return flows;
}

export type LiquidPart = { key: "free" | "reserved" | "bills"; value: number; pct: number };

/**
 * Komposisi kas likuid: uang bebas + amplop tabungan + tagihan siklus yang belum dibayar = kas likuid
 * (`free_liquid_balance` sudah dikurangi keduanya di backend). Bila amplop dan tagihan melebihi kas,
 * uang bebas 0 di bar dan bagian lain dibagi menurut porsinya.
 */
export function liquidParts(w: WealthOverview): LiquidPart[] {
    const free = Math.max(0, w.free_liquid_balance);
    const reserved = Math.max(0, w.reserved_balance);
    const bills = Math.max(0, w.unpaid_bills_cycle);
    const total = free + reserved + bills;
    if (total <= 0) return [];
    const parts: LiquidPart[] = [
        { key: "free", value: free, pct: (100 * free) / total },
        { key: "reserved", value: reserved, pct: (100 * reserved) / total },
        { key: "bills", value: bills, pct: (100 * bills) / total },
    ];
    return parts.filter(p => p.value > 0);
}

/** Porsi saldo satu dompet terhadap total kas likuid positif (0–100). */
export function walletShare(balance: number | null | undefined, total: number): number {
    if (!balance || balance <= 0 || total <= 0) return 0;
    return Math.min(100, (100 * balance) / total);
}
