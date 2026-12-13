import type { RecurringBill } from "../../lib/domain";

export const FREQ_LABEL: Record<RecurringBill["frequency"], string> = {
    monthly: "Bulanan",
    weekly: "Mingguan",
    yearly: "Tahunan",
};

export type BillGroupKey = "overdue" | "week" | "cycle" | "later" | "inactive";

export const BILL_GROUP_LABELS: Record<BillGroupKey, string> = {
    overdue: "Terlambat",
    week: "7 hari ke depan",
    cycle: "Sisa bulan ini",
    later: "Bulan depan & seterusnya",
    inactive: "Dijeda & selesai",
};

/** Timeline buckets: overdue → next 7 days → rest of cycle → later → paused/completed. */
export function groupBills(bills: RecurringBill[]): Record<BillGroupKey, RecurringBill[]> {
    const groups: Record<BillGroupKey, RecurringBill[]> = { overdue: [], week: [], cycle: [], later: [], inactive: [] };
    for (const b of bills) {
        if (!b.active) groups.inactive.push(b);
        else if (b.days_until_due < 0) groups.overdue.push(b);
        else if (b.days_until_due <= 7) groups.week.push(b);
        else if (b.due_in_cycle) groups.cycle.push(b);
        else groups.later.push(b);
    }
    for (const list of Object.values(groups)) list.sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));
    return groups;
}

export function dueLabel(b: RecurringBill, shortDate: (d: string) => string): string {
    if (b.status === "completed") return "Lunas";
    if (b.status === "paused") return "Dijeda";
    if (b.days_until_due < 0) return `Terlambat ${Math.abs(b.days_until_due)} hari`;
    if (b.days_until_due === 0) return "Hari ini";
    if (b.days_until_due === 1) return "Besok";
    return `${shortDate(b.next_due_date)} · H-${b.days_until_due}`;
}

/** Cap "Lunas": cicilan selesai, atau tagihan yang jatuh temponya sudah bergeser ke bulan depan karena dibayar (tanggal jatuh tempo yang dilunasi ≤30 hari lalu, atau dibayar lebih awal). */
export function showsPaidStamp(b: RecurringBill, group: BillGroupKey, todayIso: string): boolean {
    if (b.status === "completed") return true;
    if (group !== "later") return false;
    if ((b.paid_cycle_count ?? 0) > 0) return true;
    if (!b.last_paid_date) return false;
    const days = (Date.parse(todayIso + "T12:00:00") - Date.parse(b.last_paid_date.slice(0, 10) + "T12:00:00")) / 86_400_000;
    return days <= 30;
}

const DAYS = 30;
const WEEKDAY = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function isoOf(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type BillDay = { iso: string; date: number; weekday: string; monthStart: boolean; bills: RecurringBill[]; total: number };

/** 30 hari ke depan sebagai pita kalender: tiap hari jatuh tempo diberi titik dan totalnya. Tagihan terlambat ditaruh di hari ini. */
export function buildBillDays(bills: RecurringBill[], todayIso: string): BillDay[] {
    const start = new Date(todayIso + "T12:00:00");
    const byDay = new Map<string, RecurringBill[]>();
    for (const b of bills) {
        if (!b.active) continue;
        const key = b.days_until_due < 0 ? todayIso : b.next_due_date;
        byDay.set(key, [...(byDay.get(key) || []), b]);
    }
    return Array.from({ length: DAYS }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const iso = isoOf(d);
        const list = byDay.get(iso) || [];
        return {
            iso,
            date: d.getDate(),
            weekday: WEEKDAY[d.getDay()],
            monthStart: d.getDate() === 1,
            bills: list,
            total: list.reduce((s, b) => s + b.amount, 0),
        };
    });
}
