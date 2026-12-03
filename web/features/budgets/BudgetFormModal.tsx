"use client";
import { useState, type FormEvent } from "react";
import { CatIcon, ErrorNote, Modal } from "../../components/ui";
import { post } from "../../lib/api";
import { type Budget, type Category, formatDots, parseDigits } from "../../lib/domain";

export function BudgetFormModal({
    categories,
    budgets,
    initialCategoryId,
    initialAmount,
    onClose,
    onDone,
}: {
    categories: Category[];
    budgets: Budget[];
    initialCategoryId?: string;
    initialAmount?: number;
    onClose: () => void;
    onDone: () => void;
}) {
    const [catId, setCatId] = useState(initialCategoryId || categories[0]?.id || "");
    const [amount, setAmount] = useState(initialAmount ? String(initialAmount) : "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function saveBudget(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const num = parseDigits(amount);
        if (!catId || !num || num <= 0) {
            setError("Pilih kategori pengeluaran dan isi nominal anggaran.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await post("/budgets", { category_id: catId, amount: num });
            onDone();
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan anggaran.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title="Atur Anggaran Kategori" onClose={onClose}>
            {categories.length ? (
                <form className="form" onSubmit={saveBudget}>
                    <div className="field">
                        <span>Kategori Pengeluaran</span>
                        <div className="cat-chip-grid">
                            {categories.map(c => (
                                <button
                                    type="button"
                                    key={c.id}
                                    className={`cat-pick-chip expense ${catId === c.id ? "active" : ""}`}
                                    onClick={() => {
                                        setCatId(c.id);
                                        const ex = budgets.find(b => b.category_id === c.id);
                                        setAmount(ex ? String(ex.amount) : "");
                                    }}
                                >
                                    <CatIcon name={c.name} size={15} />
                                    <span>{c.name}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="amount-hero-box">
                        <span className="amount-hero-label">Batas Anggaran per Siklus Bulan</span>
                        <div className="amount-hero-input-row">
                            <span className="currency-prefix">Rp</span>
                            <input
                                type="text"
                                inputMode="numeric"
                                required
                                autoFocus
                                aria-label="Batas anggaran per bulan (Rp)"
                                value={formatDots(amount)}
                                onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                                placeholder="0"
                            />
                        </div>
                        <div className="quick-nominal-row">
                            {[300000, 500000, 1000000, 1500000, 2000000, 3000000].map(preset => (
                                <button
                                    key={preset}
                                    type="button"
                                    className="nominal-chip"
                                    onClick={() => setAmount(String(preset))}
                                >
                                    {preset >= 1000000 ? `${preset / 1000000}jt` : `${preset / 1000}rb`}
                                </button>
                            ))}
                        </div>
                    </div>

                    <ErrorNote message={error} />
                    <div className="btns" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className="btn" onClick={onClose} disabled={busy}>
                            Batal
                        </button>
                        <button type="submit" className="btn primary" disabled={busy}>
                            {busy ? "Menyimpan…" : "Simpan anggaran"}
                        </button>
                    </div>
                </form>
            ) : (
                <p className="empty">Buat kategori pengeluaran di Dompet &amp; Kategori terlebih dahulu.</p>
            )}
        </Modal>
    );
}
