"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { del, get, patch, post, put } from "../../lib/api";
import { categoryPath } from "../../lib/categoryTree";
import { type Budget, type Category, compactMoney, formatDots, money, parseDigits } from "../../lib/domain";
import type { BudgetSuggestion } from "../../lib/planTypes";
import { CategoryOptions } from "../categories/CategoryOptions";

type Scope = "default" | "month";

/** Create / edit / delete a category budget. "Setiap bulan" edits the default plan (template);
 *  "Hanya bulan ini" writes a one-cycle override, so later months keep the template. */
export function BudgetFormModal({
    categories,
    budgets,
    initialCategoryId,
    initialAmount,
    cycleStart,
    cycleEnd,
    onClose,
    onDone,
}: {
    categories: Category[];
    budgets: Budget[];
    initialCategoryId?: string;
    initialAmount?: number;
    cycleStart?: string;
    cycleEnd?: string;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const expense = categories.filter(c => c.kind === "expense");
    const [catId, setCatId] = useState(initialCategoryId || expense.find(c => !c.archived)?.id || "");
    const existing = budgets.find(b => b.category_id === catId) || null;
    const [scope, setScope] = useState<Scope>(existing?.override_amount != null ? "month" : "default");
    const [amount, setAmount] = useState(() =>
        initialAmount ? String(initialAmount) : existing ? String(existing.override_amount ?? existing.template_amount ?? existing.amount) : ""
    );
    const [rollover, setRollover] = useState(Boolean(existing?.rollover));
    const [suggestions, setSuggestions] = useState<BudgetSuggestion[]>([]);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!cycleStart) return;
        const qs = `?start=${cycleStart}${cycleEnd ? `&end=${cycleEnd}` : ""}`;
        get<BudgetSuggestion[]>(`/budgets/suggestions${qs}`)
            .then(rows => setSuggestions(Array.isArray(rows) ? rows : []))
            .catch(() => setSuggestions([]));
    }, [cycleStart, cycleEnd]);

    function pickCategory(id: string) {
        setCatId(id);
        const ex = budgets.find(b => b.category_id === id);
        setAmount(ex ? String(ex.override_amount ?? ex.template_amount ?? ex.amount) : "");
        setRollover(Boolean(ex?.rollover));
        setScope(ex?.override_amount != null ? "month" : "default");
        setConfirmDelete(false);
    }

    const suggestion = suggestions.find(s => s.category_id === catId);
    const childBudgets = budgets.filter(b => b.parent_id === catId);

    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const num = parseDigits(amount);
        if (!catId || num <= 0) {
            setError("Pilih kategori pengeluaran dan isi nominal anggaran.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            if (scope === "month" && cycleStart) {
                await put("/budgets/month", { category_id: catId, cycle_start: cycleStart, amount: num });
                if (existing && rollover !== Boolean(existing.rollover)) await patch(`/budgets/${existing.id}`, { rollover });
            } else {
                await post("/budgets", { category_id: catId, amount: num, rollover });
                if (existing?.override_amount != null && cycleStart) {
                    await put("/budgets/month", { category_id: catId, cycle_start: cycleStart, amount: null });
                }
            }
            onDone(scope === "month" ? "Anggaran khusus bulan ini disimpan." : "Anggaran disimpan untuk setiap bulan.");
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan anggaran.");
        } finally {
            setBusy(false);
        }
    }

    async function remove() {
        if (!existing) return;
        setBusy(true);
        setError("");
        try {
            if (scope === "month" && cycleStart) {
                await put("/budgets/month", { category_id: catId, cycle_start: cycleStart, amount: 0 });
                onDone(`Anggaran ${existing.category_name} dijeda untuk bulan ini.`);
            } else {
                await del(`/budgets/${existing.id}`);
                onDone(`Anggaran ${existing.category_name} dihapus.`);
            }
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus anggaran.");
        } finally {
            setBusy(false);
        }
    }

    if (!expense.length) {
        return (
            <Modal title="Anggaran Kategori" onClose={onClose}>
                <p className="empty">Buat kategori pengeluaran di menu Kategori terlebih dahulu.</p>
            </Modal>
        );
    }

    return (
        <Modal title={existing ? "Ubah Anggaran" : "Anggaran Baru"} subtitle={catId ? categoryPath(categories, catId) : undefined} onClose={onClose}>
            <form className="form" onSubmit={save}>
                <Field label="Kategori pengeluaran">
                    <select value={catId} onChange={e => pickCategory(e.target.value)}>
                        <CategoryOptions categories={expense} />
                    </select>
                </Field>
                {childBudgets.length > 0 && (
                    <small className="muted">
                        Anggaran ini juga menghitung subkategorinya, termasuk {childBudgets.map(b => b.category_name).join(", ")} yang punya
                        batas sendiri.
                    </small>
                )}

                <div className="amount-hero-box">
                    <span className="amount-hero-label">Batas per bulan</span>
                    <div className="amount-hero-input-row">
                        <span className="currency-prefix">Rp</span>
                        <input
                            type="text"
                            inputMode="numeric"
                            required
                            aria-label="Batas anggaran per bulan (Rp)"
                            value={formatDots(amount)}
                            onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                            placeholder="0"
                        />
                    </div>
                    <div className="quick-nominal-row">
                        {suggestion && (
                            <button type="button" className="nominal-chip" onClick={() => setAmount(String(suggestion.suggested_amount))}>
                                Rata-rata 3 bln {compactMoney(suggestion.average)}
                            </button>
                        )}
                        {existing && existing.spent > 0 && (
                            <button type="button" className="nominal-chip" onClick={() => setAmount(String(existing.spent))}>
                                Terpakai {compactMoney(existing.spent)}
                            </button>
                        )}
                        {[500_000, 1_000_000, 2_000_000].map(v => (
                            <button key={v} type="button" className="nominal-chip" onClick={() => setAmount(String(v))}>
                                {compactMoney(v)}
                            </button>
                        ))}
                    </div>
                </div>

                {cycleStart && (
                    <div className="segmented-pills" role="radiogroup" aria-label="Berlaku untuk">
                        <button type="button" className={scope === "default" ? "active" : ""} onClick={() => setScope("default")}>
                            Setiap bulan
                        </button>
                        <button type="button" className={scope === "month" ? "active" : ""} onClick={() => setScope("month")}>
                            Hanya bulan ini
                        </button>
                    </div>
                )}
                <small className="muted">
                    {scope === "month"
                        ? `Bulan depan kembali ke rencana default${existing?.template_amount ? ` (${money(existing.template_amount)})` : ""}.`
                        : "Otomatis berlaku tiap bulan tanpa perlu diatur ulang."}
                </small>

                <label className="toggle-row">
                    <input type="checkbox" checked={rollover} onChange={e => setRollover(e.target.checked)} />
                    <span>
                        <strong>Bawa sisa ke bulan depan</strong>
                        <small className="muted" style={{ display: "block" }}>
                            Sisa anggaran yang tidak terpakai menambah batas bulan berikutnya. Cocok untuk pos tak rutin seperti servis
                            atau hadiah.
                        </small>
                    </span>
                </label>

                <ErrorNote message={error} />
                <div className="btns" style={{ justifyContent: "space-between" }}>
                    {existing ? (
                        confirmDelete ? (
                            <button type="button" className="btn danger" disabled={busy} onClick={remove}>
                                <Trash2 size={14} /> {scope === "month" ? "Ya, jeda bulan ini" : "Ya, hapus anggaran"}
                            </button>
                        ) : (
                            <button type="button" className="btn" disabled={busy} onClick={() => setConfirmDelete(true)}>
                                <Trash2 size={14} /> {scope === "month" ? "Jeda bulan ini" : "Hapus"}
                            </button>
                        )
                    ) : (
                        <span />
                    )}
                    <div className="btns">
                        <button type="button" className="btn" onClick={onClose} disabled={busy}>
                            Batal
                        </button>
                        <button type="submit" className="btn primary" disabled={busy}>
                            {busy ? "Menyimpan…" : "Simpan"}
                        </button>
                    </div>
                </div>
            </form>
        </Modal>
    );
}
