"use client";
import { ArrowDownLeft, ArrowUpRight, Pencil } from "lucide-react";
import type { CSSProperties } from "react";
import { RollingMoney, Stamp } from "../../components/ui";
import { ProgressRing } from "../../components/ui/ProgressRing";
import { type Goal, compactMoney, money } from "../../lib/domain";

/** "Jun 2027" dari tanggal ISO, untuk keterangan target yang singkat. */
export function goalMonthLabel(iso: string): string {
    return new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("id-ID", { month: "short", year: "numeric" });
}

export function goalPercent(g: Goal): number {
    return g.percent ?? (g.target > 0 ? Math.min(100, Math.round((100 * g.reserved) / g.target)) : 0);
}

function whereLabel(g: Goal): string {
    const held = (g.allocations || []).filter(a => a.amount > 0);
    if (!held.length) return "";
    if (held.length === 1) return `di ${held[0].account_name}`;
    return `di ${held.length} dompet`;
}

/**
 * Satu amplop target: cincin progres di kiri, nama dan keterangan satu baris, nominal terkumpul di kanan,
 * lalu aksi Sisihkan/Tarik dan Ubah. Hapus ada di sheet Ubah (dua langkah, UI_UX_RULES §6.3).
 */
export function GoalRow({
    goal,
    index,
    busy,
    onAllocate,
    onRelease,
    onEdit,
}: {
    goal: Goal;
    index: number;
    busy: boolean;
    onAllocate: () => void;
    onRelease: () => void;
    onEdit: () => void;
}) {
    const pct = goalPercent(goal);
    const done = pct >= 100;
    const where = whereLabel(goal);
    const allocTitle = (goal.allocations || []).map(a => `${a.account_name}: ${money(a.amount)}`).join("\n");
    const meta = [`dari ${compactMoney(goal.target)}`, goal.target_date ? goalMonthLabel(goal.target_date) : ""]
        .filter(Boolean)
        .join(" · ");
    const suggestion = !done && goal.monthly_suggestion ? `+${compactMoney(goal.monthly_suggestion)}/bln` : "";

    return (
        <article className={"goal-row" + (done ? " is-done" : "")} style={{ "--i": index } as CSSProperties}>
            <div className="goal-row-main">
                <ProgressRing pct={pct} label={`${goal.name}: ${pct}% dari target`} />
                <div className="goal-row-copy">
                    <strong>{goal.name}</strong>
                    <small title={allocTitle || undefined}>
                        {meta}
                        {where && <span className="goal-row-where"> · {where}</span>}
                    </small>
                </div>
                <div className="goal-row-amount">
                    <strong>
                        <RollingMoney value={goal.reserved} />
                    </strong>
                    {done ? <Stamp>Tercapai</Stamp> : suggestion && <small>{suggestion}</small>}
                </div>
            </div>
            <div className="goal-row-actions">
                <button type="button" className="btn sm" disabled={busy} onClick={onAllocate}>
                    <ArrowDownLeft size={14} /> Sisihkan
                </button>
                {goal.reserved > 0 && (
                    <button type="button" className="btn sm" disabled={busy} onClick={onRelease}>
                        <ArrowUpRight size={14} /> Tarik
                    </button>
                )}
                <button
                    type="button"
                    className="icon-btn goal-row-edit"
                    disabled={busy}
                    onClick={onEdit}
                    aria-label={`Ubah target ${goal.name}`}
                    title={`Ubah target ${goal.name}`}
                >
                    <Pencil size={15} />
                </button>
            </div>
        </article>
    );
}
