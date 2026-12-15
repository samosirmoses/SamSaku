import { compactMoney } from "../../lib/format";
import { MASKED_COMPACT } from "../../lib/privacy";
import type { Goal } from "../../lib/domain";

/** "Jun 2027" dari tanggal ISO, untuk keterangan target yang singkat. */
export function goalMonthLabel(iso: string): string {
    return new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("id-ID", { month: "short", year: "numeric" });
}

export function goalPercent(g: Goal): number {
    return g.percent ?? (g.target > 0 ? Math.min(100, Math.round((100 * g.reserved) / g.target)) : 0);
}

export function goalRemaining(g: Goal): number {
    return g.remaining_target ?? Math.max(0, g.target - g.reserved);
}

/** Selisih hari kalender antara dua tanggal ISO (`YYYY-MM-DD`), tanpa terpengaruh zona waktu. */
function daysBetween(fromIso: string, toIso: string): number {
    const a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
    const b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
    return Math.round((b - a) / 86_400_000);
}

/** Sisa bulan sampai tanggal target, sama dengan `monthly_suggestion` backend: ceil(hari / 30), minimal 1. */
export function goalMonthsLeft(targetDate: string, todayIso: string): number {
    const days = daysBetween(todayIso, targetDate.slice(0, 10));
    return days > 0 ? Math.max(1, Math.ceil(days / 30)) : 0;
}

export type GoalStatus = {
    kind: "done" | "overdue" | "plan" | "open";
    /** Keterangan tenggat untuk baris meta, mis. `Jun 2027 · 7 bln lagi`. */
    when: string;
    /** Satu kalimat langkah berikutnya di bawah bar progres. */
    note: string;
};

/**
 * Status satu target: tercapai, lewat tenggat, punya rencana setoran, atau terbuka (tanpa tenggat).
 * Kalimatnya menjawab "apa yang perlu saya lakukan", bukan mengulang angka yang sudah tampil.
 */
export function goalStatus(g: Goal, todayIso: string, hideBalances = false): GoalStatus {
    const remaining = goalRemaining(g);
    const date = g.target_date ? g.target_date.slice(0, 10) : "";
    const monthLabel = date ? goalMonthLabel(date) : "";
    if (remaining <= 0 && g.target > 0) {
        return { kind: "done", when: monthLabel || "Tanpa tenggat", note: "Target terpenuhi. Dana tetap aman di amplop." };
    }
    const remLabel = hideBalances ? MASKED_COMPACT : compactMoney(remaining);
    if (!date) {
        return { kind: "open", when: "Tanpa tenggat", note: `Kurang ${remLabel} lagi` };
    }
    const months = goalMonthsLeft(date, todayIso);
    if (months === 0) {
        return { kind: "overdue", when: `${monthLabel} · lewat tenggat`, note: `Kurang ${remLabel}. Geser tanggal atau tambah setoran.` };
    }
    const monthly = g.monthly_suggestion || Math.ceil(remaining / months);
    const monthlyLabel = hideBalances ? MASKED_COMPACT : compactMoney(monthly);
    return {
        kind: "plan",
        when: `${monthLabel} · ${months} bln lagi`,
        note: `Sisihkan ${monthlyLabel}/bln agar tercapai tepat waktu`,
    };
}

/** Urutan tampil: yang berjalan dulu (tenggat terdekat, lalu tanpa tenggat), yang tercapai paling akhir. */
export function sortGoals(goals: Goal[]): Goal[] {
    const rank = (g: Goal) => (goalRemaining(g) <= 0 && g.target > 0 ? 2 : g.target_date ? 0 : 1);
    return [...goals].sort((a, b) => {
        const r = rank(a) - rank(b);
        if (r) return r;
        const da = a.target_date || "";
        const db = b.target_date || "";
        if (da !== db) return da < db ? -1 : 1;
        return a.name.localeCompare(b.name, "id");
    });
}

/** Dompet tempat dana amplop disimpan, dirangkum: `di myBCA` atau `di 2 dompet`. */
export function goalWhereLabel(g: Goal): string {
    const held = (g.allocations || []).filter(a => a.amount > 0);
    if (!held.length) return "";
    if (held.length === 1) return `di ${held[0].account_name}`;
    return `di ${held.length} dompet`;
}
