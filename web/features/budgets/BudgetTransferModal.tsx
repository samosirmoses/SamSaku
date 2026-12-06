"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { post } from "../../lib/api";
import { type Budget, type Category, formatDots, money, parseDigits } from "../../lib/domain";

export function BudgetTransferModal({
    categories,
    budgets,
    initialToCategoryId,
    initialAmount,
    cycleStart,
    onClose,
    onDone,
}: {
    categories: Category[];
    budgets: Budget[];
    initialToCategoryId?: string;
    initialAmount?: number;
    /** When set, the shift only applies to this cycle (month override); the default plan stays. */
    cycleStart?: string;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const defaultFrom =
        budgets.find(b => b.category_id !== initialToCategoryId && b.remaining > 0)?.category_id ||
        budgets.find(b => b.category_id !== initialToCategoryId)?.category_id ||
        budgets[0]?.category_id ||
        "";
    const defaultTo =
        initialToCategoryId ||
        categories.find(c => c.id !== defaultFrom)?.id ||
        "";

    const [fromCatId, setFromCatId] = useState(defaultFrom);
    const [toCatId, setToCatId] = useState(defaultTo);
    const [amount, setAmount] = useState(initialAmount && initialAmount > 0 ? String(initialAmount) : "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const fromBudget = budgets.find(b => b.category_id === fromCatId) || null;
    const toBudget = budgets.find(b => b.category_id === toCatId) || null;
    const toCategory = categories.find(c => c.id === toCatId) || null;
    const numAmount = parseDigits(amount);
    const maxShift = fromBudget ? Math.max(0, cycleStart ? fromBudget.amount : fromBudget.amount - 1) : 0;

    const presets = [
        ...(toBudget && toBudget.remaining < 0 && Math.abs(toBudget.remaining) <= maxShift
            ? [{ label: `Tutup lebih (${money(Math.abs(toBudget.remaining))})`, value: Math.abs(toBudget.remaining) }]
            : []),
        ...(fromBudget && fromBudget.remaining > 0 && fromBudget.remaining <= maxShift
            ? [{ label: `Sisa pos asal (${money(fromBudget.remaining)})`, value: fromBudget.remaining }]
            : []),
        ...[50_000, 100_000, 250_000, 500_000]
            .filter(v => v <= maxShift)
            .map(v => ({ label: `${v / 1000}rb`, value: v })),
    ];

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!fromCatId || !toCatId || fromCatId === toCatId) {
            setError("Pilih pos asal dan pos tujuan yang berbeda.");
            return;
        }
        if (numAmount <= 0) {
            setError("Isi nominal dana yang ingin digeser.");
            return;
        }
        if (fromBudget && numAmount >= fromBudget.amount) {
            setError(`Nominal harus di bawah ${money(fromBudget.amount)} agar pos asal tetap tersisa minimal Rp1.`);
            return;
        }
        setBusy(true);
        setError("");
        try {
            await post("/budgets/transfer", {
                from_category_id: fromCatId,
                to_category_id: toCatId,
                amount: numAmount,
                ...(cycleStart ? { cycle_start: cycleStart } : {}),
            });
            onDone(
                `Berhasil menggeser ${money(numAmount)} dari ${fromBudget?.category_name || "pos asal"} ke ${toCategory?.name || "pos tujuan"}.`
            );
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menggeser dana anggaran.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title="Geser Dana Antar-Pos Anggaran" onClose={onClose}>
            {budgets.length > 0 && categories.length >= 2 ? (
                <form className="form" onSubmit={submit}>
                    <p className="muted" style={{ fontSize: 13 }}>
                        Sesuaikan anggaran secara fleksibel tanpa rasa bersalah — pindahkan sebagian batas dari pos
                        surplus ke pos yang lebih dibutuhkan siklus ini.
                        {cycleStart ? " Hanya berlaku bulan ini; rencana default bulan depan tidak berubah." : ""}
                    </p>

                    <div className="form-pair">
                        <Field label="Dari pos anggaran">
                            <select
                                value={fromCatId}
                                onChange={e => {
                                    const nextFrom = e.target.value;
                                    setFromCatId(nextFrom);
                                    if (nextFrom === toCatId) {
                                        const alt = categories.find(c => c.id !== nextFrom);
                                        if (alt) setToCatId(alt.id);
                                    }
                                }}
                            >
                                {budgets.map(b => (
                                    <option key={b.category_id} value={b.category_id}>
                                        {b.category_name} (Sisa {money(Math.max(0, b.remaining))} / {money(b.amount)})
                                    </option>
                                ))}
                            </select>
                        </Field>

                        <Field label="Ke pos tujuan">
                            <select value={toCatId} onChange={e => setToCatId(e.target.value)}>
                                {categories
                                    .filter(c => c.id !== fromCatId)
                                    .map(c => {
                                        const existing = budgets.find(b => b.category_id === c.id);
                                        return (
                                            <option key={c.id} value={c.id}>
                                                {c.name}{" "}
                                                {existing ? `(Saat ini ${money(existing.amount)})` : "(Belum beranggaran)"}
                                            </option>
                                        );
                                    })}
                            </select>
                        </Field>
                    </div>

                    <div className="amount-hero-box transfer">
                        <span className="amount-hero-label">Nominal yang digeser</span>
                        <div className="amount-hero-input-row">
                            <span className="currency-prefix">⇄ Rp</span>
                            <input
                                type="text"
                                inputMode="numeric"
                                autoFocus
                                aria-label="Nominal geser anggaran (Rp)"
                                value={formatDots(amount)}
                                onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                                placeholder="0"
                                required
                            />
                        </div>
                        {presets.length > 0 && (
                            <div className="quick-nominal-row">
                                {presets.slice(0, 5).map(p => (
                                    <button
                                        key={p.label}
                                        type="button"
                                        className={"nominal-chip " + (numAmount === p.value ? "active" : "")}
                                        onClick={() => setAmount(String(p.value))}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {fromBudget && toCategory && numAmount > 0 && numAmount < fromBudget.amount && (
                        <div className="budget-transfer-preview">
                            <div className="paper-line">
                                <span>{fromBudget.category_name}</span>
                                <strong>
                                    {money(fromBudget.amount)} <ArrowRight size={12} />{" "}
                                    <span className="expense-amt">{money(fromBudget.amount - numAmount)}</span>
                                </strong>
                            </div>
                            <div className="paper-line" style={{ borderBottom: 0 }}>
                                <span>{toCategory.name}</span>
                                <strong>
                                    {money(toBudget?.amount ?? 0)} <ArrowRight size={12} />{" "}
                                    <span className="income">{money((toBudget?.amount ?? 0) + numAmount)}</span>
                                </strong>
                            </div>
                        </div>
                    )}

                    <ErrorNote message={error} />
                    <div className="btns" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className="btn" onClick={onClose} disabled={busy}>
                            Batal
                        </button>
                        <button type="submit" className="btn primary" disabled={busy || numAmount <= 0}>
                            {busy ? "Memproses…" : "Geser Dana"}
                        </button>
                    </div>
                </form>
            ) : (
                <p className="empty">Buat minimal 1 pos anggaran dan 2 kategori pengeluaran terlebih dahulu.</p>
            )}
        </Modal>
    );
}
