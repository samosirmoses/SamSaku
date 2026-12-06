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
