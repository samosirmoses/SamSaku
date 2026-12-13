"use client";
import { useState, type FormEvent } from "react";
import { ErrorNote, Field, FormActions, Modal } from "../../components/ui";
import { del, patch, post } from "../../lib/api";
import { type Goal, formatDots, parseDigits } from "../../lib/domain";

/** Tambah atau ubah target tabungan. Mode ubah memuat tombol Hapus dua langkah di kiri footer. */
export function GoalFormModal({
    goal,
    onClose,
    onDone,
}: {
    goal?: Goal;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const isEdit = Boolean(goal);
    const [name, setName] = useState(goal?.name || "");
    const [target, setTarget] = useState(goal ? String(goal.target) : "");
    const [targetDate, setTargetDate] = useState(goal?.target_date || "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const num = parseDigits(target);
        if (!name.trim() || num <= 0) {
            setError("Isi nama tujuan dan target nominal tabungan.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            if (goal) {
                await patch(`/goals/${goal.id}`, {
                    name: name.trim(),
                    target: num,
                    target_date: targetDate || null,
                    clear_target_date: !targetDate,
                });
                onDone("Target tabungan diperbarui.");
            } else {
                await post("/goals", { name: name.trim(), target: num, target_date: targetDate || null });
                onDone("Target tabungan ditambahkan.");
            }
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan target.");
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        if (!goal) return;
        setBusy(true);
        setError("");
        try {
            await del("/goals/" + goal.id);
            onDone(`Target ${goal.name} dihapus.`);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus target.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title={isEdit ? "Ubah Target Tabungan" : "Tambah Target Tabungan"} onClose={onClose}>
            <form className="form" onSubmit={save}>
                <Field label="Nama target tabungan">
                    <input value={name} onChange={e => setName(e.target.value)} placeholder="Contoh: Dana Darurat" autoFocus required />
                </Field>
                <Field label="Nominal target (Rp)">
                    <input
                        type="text"
                        inputMode="numeric"
                        value={formatDots(target)}
                        onChange={e => setTarget(e.target.value.replace(/\D/g, ""))}
                        placeholder="5.000.000"
                        required
                    />
                </Field>
                <Field label="Tanggal target (opsional)">
                    <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} />
                </Field>
                <ErrorNote message={error} reserveSpace />
                <FormActions
                    busy={busy}
                    destructive={
                        goal
                            ? {
                                  label: "Hapus",
                                  confirmMessage: `Hapus target "${goal.name}"? Dana di amplop kembali menjadi saldo bebas di dompetnya.`,
                                  confirmLabel: "Ya, hapus target",
                                  onConfirm: remove,
                              }
                            : null
                    }
                    secondary={{ label: "Batal", onClick: onClose }}
                    primary={{ label: "Simpan Target", type: "submit" }}
                />
            </form>
        </Modal>
    );
}
