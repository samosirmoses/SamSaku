import type { RecurringBill } from "../../lib/domain";

export type BillFrequency = "monthly" | "weekly" | "yearly";

export const BILL_FREQUENCY_LABELS: Record<BillFrequency, string> = {
    monthly: "Bulanan",
    weekly: "Mingguan",
    yearly: "Tahunan",
};

function pad(n: number): string {
    return String(n).padStart(2, "0");
}

/** Tanggal jatuh tempo periode berikutnya dari tanggal transaksi (akhir bulan di-clamp, mis. 31 Jan → 28/29 Feb). */
export function nextDueFrom(dateIso: string, frequency: BillFrequency): string {
    const [y, m, d] = dateIso.split("-").map(Number);
    if (frequency === "weekly") {
        const dt = new Date(Date.UTC(y, m - 1, d + 7));
        return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    }
    const targetY = frequency === "yearly" ? y + 1 : m === 12 ? y + 1 : y;
    const targetM = frequency === "yearly" ? m : m === 12 ? 1 : m + 1;
    const lastDay = new Date(Date.UTC(targetY, targetM, 0)).getUTCDate();
    return `${targetY}-${pad(targetM)}-${pad(Math.min(d, lastDay))}`;
}

/** Hari jatuh tempo sesuai aturan backend: 1–7 (Senin–Minggu) untuk mingguan, 1–31 untuk lainnya. */
export function dueDayFor(dateIso: string, frequency: BillFrequency): number {
    const [y, m, d] = dateIso.split("-").map(Number);
    if (frequency === "weekly") {
        const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        return ((dow + 6) % 7) + 1;
    }
    return d;
}

export type TxLikeForBill = {
    description?: string | null;
    amount: number;
    date: string;
    account_id?: string | null;
    category_id?: string | null;
    category_name?: string | null;
};

/** Draf payload `POST /recurring-bills` dari transaksi: transaksi ini dianggap pembayaran periode sekarang. */
export function billDraftFromTx(tx: TxLikeForBill, frequency: BillFrequency = "monthly") {
    const nextDue = nextDueFrom(tx.date, frequency);
    const name = (tx.description || "").trim() || tx.category_name || "Tagihan rutin";
    return {
        name: name.slice(0, 120),
        amount: Math.round(tx.amount),
        frequency,
        due_day: dueDayFor(nextDue, frequency),
        next_due_date: nextDue,
        account_id: tx.account_id || null,
        category_id: tx.category_id || null,
        kind: "bill" as const,
        auto_post: false,
        remind_days_before: 3,
        note: `Dibuat dari transaksi ${tx.date}`,
    };
}

function normalizeName(s: string): string {
    return s.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Cari tagihan aktif yang kemungkinan besar sama (nama sama), supaya user tidak membuat duplikat. */
export function findMatchingBill(
    bills: RecurringBill[] | undefined,
    tx: Pick<TxLikeForBill, "description" | "amount">
): RecurringBill | null {
    const name = normalizeName(tx.description || "");
    if (!name || !bills?.length) return null;
    return bills.find(b => b.active && normalizeName(b.name) === name) || null;
}
