"use client";
import { ArrowDownLeft, ArrowUpRight, Pencil } from "lucide-react";
import type { CSSProperties } from "react";
import { RollingMoney, Stamp } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Goal, money } from "../../lib/domain";
import { goalPercent, goalStatus, goalWhereLabel } from "./goalStatus";

/**
 * Satu amplop target sebagai kartu: nama dan tenggat, nominal terkumpul dari target, bar progres,
 * satu kalimat langkah berikutnya (saran setoran, lewat tenggat, atau tercapai), lalu aksi Sisihkan/Tarik.
 * Ubah (dan Hapus dua langkah di dalamnya, UI_UX_RULES §6.3) ada di tombol pensil kanan atas.
 */
export function GoalCard({
    goal,
    index,
    todayIso,
    onAllocate,
    onRelease,
    onEdit,
}: {
    goal: Goal;
    index: number;
    todayIso: string;
    onAllocate: () => void;
    onRelease: () => void;
    onEdit: () => void;
}) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const pct = goalPercent(goal);
    const status = goalStatus(goal, todayIso, hideBalances);
    const done = status.kind === "done";
    const where = goalWhereLabel(goal);
    const allocTitle = (goal.allocations || [])
        .filter(a => a.amount > 0)
        .map(a => `${a.account_name}: ${fmtBalance(a.amount)}`)
        .join("\n");

    return (
        <article className={`card goal-card is-${status.kind}`} style={{ "--i": index } as CSSProperties}>
            <header className="goal-card-head">
                <div className="goal-card-title">
                    <h3>{goal.name}</h3>
                    <small title={allocTitle || undefined}>
                        {[status.when, where].filter(Boolean).join(" · ")}
                    </small>
                </div>
                <button
                    type="button"
                    className="icon-btn goal-card-edit"
                    onClick={onEdit}
                    aria-label={`Ubah target ${goal.name}`}
                    title={`Ubah target ${goal.name}`}
                >
                    <Pencil size={15} />
                </button>
            </header>

            <div className="goal-card-figures">
                <p className="goal-card-amount">
                    <strong>
                        <RollingMoney value={goal.reserved} scope="balance" />
                    </strong>
                    <span>dari {money(goal.target)}</span>
                </p>
                {done ? <Stamp>Tercapai</Stamp> : <span className="goal-card-pct">{pct}%</span>}
            </div>

            <div className="bar-track goal-card-bar" role="img" aria-label={`${goal.name}: ${pct}% dari target terkumpul`}>
                <span className="bar" style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }} />
            </div>

            <p className="goal-card-note">{status.note}</p>

            <div className="goal-card-actions">
                {!done && (
                    <button type="button" className="btn sm goal-card-primary" onClick={onAllocate}>
                        <ArrowDownLeft size={14} aria-hidden="true" /> Sisihkan
                    </button>
                )}
                {goal.reserved > 0 && (
                    <button type="button" className="btn sm" onClick={onRelease}>
                        <ArrowUpRight size={14} aria-hidden="true" /> Tarik
                    </button>
                )}
            </div>
        </article>
    );
}
