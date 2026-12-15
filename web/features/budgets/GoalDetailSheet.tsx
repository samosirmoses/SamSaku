"use client";
import { ArrowDownLeft, ArrowUpRight, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { ErrorNote, Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Goal, money, shortDate } from "../../lib/domain";

export function GoalDetailSheet({
    goal,
    busy,
    error,
    onAllocate,
    onRelease,
    onEdit,
    onDelete,
    onClose,
}: {
    goal: Goal;
    busy: boolean;
    error: string;
    onAllocate: () => void;
    onRelease: () => void;
    onEdit: () => void;
    onDelete: () => Promise<boolean>;
    onClose: () => void;
}) {
    const { fmtBalance } = usePrivacy();
    const [confirmDelete, setConfirmDelete] = useState(false);

    const pct = goal.percent ?? (goal.target > 0 ? Math.min(100, Math.round((100 * goal.reserved) / goal.target)) : 0);
    const remaining = goal.remaining_target ?? Math.max(0, goal.target - goal.reserved);
    const facts: [string, string][] = [
        ["Terkumpul", fmtBalance(goal.reserved)],
        ["Target nominal", money(goal.target)],
        ["Progres", `${pct}%`],
        ["Sisa target", fmtBalance(remaining)],
    ];
    if (goal.target_date) {
        facts.push(["Tanggal target", shortDate(goal.target_date)]);
    }
    if (goal.monthly_suggestion) {
        facts.push(["Saran setoran", `${money(goal.monthly_suggestion)}/bln`]);
    }

    return (
        <Modal
            title={goal.name}
            subtitle={goal.target_date ? `Target ${shortDate(goal.target_date)}` : "Amplop tabungan"}
            variant="sheet"
            onClose={onClose}
        >
            <div className="flat-list wallet-detail-facts">
                {facts.map(([k, v]) => (
                    <div key={k} className="paper-line">
                        <span className="muted">{k}</span>
                        <strong>{v}</strong>
                    </div>
                ))}
            </div>

            {goal.allocations && goal.allocations.length > 0 && (
                <div className="review-parsed-tags" style={{ marginTop: 12 }}>
                    {goal.allocations.map(al => (
                        <span key={al.account_id} className="tx-split-pill">
                            {al.account_name}: {fmtBalance(al.amount)}
                        </span>
                    ))}
                </div>
            )}

            <ErrorNote message={error} />

            <div className="btns wallet-detail-actions">
                <button type="button" className="btn primary" disabled={busy} onClick={onAllocate}>
                    <ArrowDownLeft size={15} /> Sisihkan
                </button>
                {goal.reserved > 0 && (
                    <button type="button" className="btn" disabled={busy} onClick={onRelease}>
                        <ArrowUpRight size={15} /> Tarik
                    </button>
                )}
                <button type="button" className="btn" disabled={busy} onClick={onEdit}>
                    <Pencil size={15} /> Ubah
                </button>
                {!confirmDelete && (
                    <button type="button" className="btn" disabled={busy} onClick={() => setConfirmDelete(true)}>
                        <Trash2 size={15} /> Hapus
                    </button>
                )}
            </div>

            {confirmDelete && (
                <div className="inline-confirm-row" style={{ marginTop: 10 }}>
                    <span className="inline-confirm-label">
                        Hapus target &ldquo;{goal.name}&rdquo;? Dana amplop kembali ke saldo bebas.
                    </span>
                    <button type="button" className="btn sm" disabled={busy} onClick={() => setConfirmDelete(false)}>
                        Batal
                    </button>
                    <button
                        type="button"
                        className="btn sm danger"
                        disabled={busy}
                        onClick={async () => {
                            if (await onDelete()) onClose();
                        }}
                    >
                        {busy ? "Menghapus…" : "Hapus"}
                    </button>
                </div>
            )}
        </Modal>
    );
}
