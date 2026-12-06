"use client";
import { useState, type FormEvent } from "react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { patch, post } from "../../lib/api";
import {
    type Account,
    type Category,
    type RecurringBill,
    formatDots,
    parseDigits,
    today,
} from "../../lib/domain";

export function BillFormModal({
    bill,
    accounts,
    categories,
    defaultAccountId,
    initial,
    title,
    onClose,
    onDone,
}: {
    bill?: RecurringBill | null;
    /** Prefill untuk tagihan baru, mis. saat mengubah transaksi menjadi tagihan rutin. */
    initial?: Partial<{
        name: string; amount: number; frequency: "monthly" | "weekly" | "yearly";
        next_due_date: string; account_id: string | null; category_id: string | null; note: string;
    }>;
    title?: string;
    accounts: Account[];
    categories: Category[];
    defaultAccountId?: string | null;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const isEdit = !!bill;
    const expenseCategories = categories.filter(c => c.kind === "expense" && !c.archived);

    const [kind, setKind] = useState<"bill" | "installment">(bill?.kind || "bill");
    const [name, setName] = useState(bill?.name || initial?.name || "");
    const [amount, setAmount] = useState(bill ? String(bill.amount) : initial?.amount ? String(initial.amount) : "");
    const [frequency, setFrequency] = useState<"monthly" | "weekly" | "yearly">(bill?.frequency || initial?.frequency || "monthly");
    const [nextDueDate, setNextDueDate] = useState(bill?.next_due_date || initial?.next_due_date || today());
    const [accountId, setAccountId] = useState(bill ? bill.account_id || "" : initial?.account_id || defaultAccountId || accounts[0]?.id || "");
    const [categoryId, setCategoryId] = useState(
        bill
            ? bill.category_id || ""
            : initial?.category_id || expenseCategories.find(c => /tagih|bill|utilit/i.test(c.name))?.id || expenseCategories[0]?.id || ""
    );
    const [totalInstallments, setTotalInstallments] = useState(
        bill?.total_installments ? String(bill.total_installments) : "12"
    );
    const [paidInstallments, setPaidInstallments] = useState(bill ? String(bill.paid_installments) : "0");
    const [remindDays, setRemindDays] = useState(bill ? String(bill.remind_days_before) : "3");
    const [autoPost, setAutoPost] = useState(bill?.auto_post || false);
    const [note, setNote] = useState(bill?.note || initial?.note || "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const amt = parseDigits(amount);
        if (!name.trim() || amt <= 0) {
            setError("Isi nama tagihan dan nominal yang valid.");
            return;
        }
        if (!nextDueDate) {
            setError("Pilih tanggal jatuh tempo berikutnya.");
            return;
        }
        const totalInst = kind === "installment" ? Math.max(0, parseInt(totalInstallments, 10) || 0) : null;
        const paidInst = kind === "installment" ? Math.max(0, parseInt(paidInstallments, 10) || 0) : 0;
        if (kind === "installment") {
            if (!totalInst || totalInst < 1) {
                setError("Isi jumlah tenor cicilan (minimal 1).");
                return;
            }
            if (paidInst > totalInst) {
                setError("Jumlah cicilan terbayar tidak boleh melebihi total tenor.");
                return;
            }
        }
        const dt = new Date(nextDueDate + "T12:00:00");
        const dueDay = frequency === "weekly" ? ((dt.getDay() + 6) % 7) + 1 : dt.getDate();

        setBusy(true);
        setError("");
        try {
            if (isEdit && bill) {
                await patch(`/recurring-bills/${bill.id}`, {
                    name: name.trim(),
                    amount: amt,
                    frequency,
                    due_day: dueDay,
                    next_due_date: nextDueDate,
                    account_id: accountId || null,
                    clear_account: !accountId,
                    category_id: categoryId || null,
                    clear_category: !categoryId,
                    kind,
                    total_installments: totalInst,
                    paid_installments: paidInst,
                    auto_post: autoPost,
                    remind_days_before: Math.max(0, Math.min(14, parseInt(remindDays, 10) || 0)),
                    note: note.trim(),
                });
                onDone(`Tagihan ${name.trim()} diperbarui.`);
            } else {
                await post("/recurring-bills", {
                    name: name.trim(),
                    amount: amt,
                    frequency,
                    due_day: dueDay,
                    next_due_date: nextDueDate,
                    account_id: accountId || null,
                    category_id: categoryId || null,
                    kind,
                    total_installments: totalInst,
                    paid_installments: paidInst,
                    auto_post: autoPost,
                    remind_days_before: Math.max(0, Math.min(14, parseInt(remindDays, 10) || 0)),
                    note: note.trim(),
                });
                onDone(`Jadwal ${name.trim()} ditambahkan.`);
            }
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan jadwal tagihan.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title={title || (isEdit ? "Ubah Tagihan / Cicilan" : "Tambah Tagihan Rutin / Cicilan")} onClose={onClose}>
            <form className="form" onSubmit={save}>
                <div className="segmented-pills scope-toggle" role="tablist" aria-label="Jenis jadwal">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={kind === "bill"}
                        className={kind === "bill" ? "active" : ""}
                        onClick={() => setKind("bill")}
                    >
                        Tagihan Rutin
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={kind === "installment"}
                        className={kind === "installment" ? "active" : ""}
                        onClick={() => setKind("installment")}
                    >
                        Cicilan Ber-Tenor
                    </button>
                </div>

                <Field label="Nama tagihan / cicilan">
                    <input
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder={kind === "installment" ? "Misal: Cicilan Laptop" : "Misal: Internet WiFi"}
                        required
                    />
                </Field>

                <div className="form-pair">
                    <Field label="Nominal per periode (Rp)">
                        <input
                            inputMode="numeric"
                            value={formatDots(amount)}
                            onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                            placeholder="350.000"
                            required
                        />
                    </Field>
                    <Field label="Frekuensi">
                        <select
                            value={frequency}
                            onChange={e => setFrequency(e.target.value as "monthly" | "weekly" | "yearly")}
                        >
                            <option value="monthly">Bulanan</option>
                            <option value="weekly">Mingguan</option>
                            <option value="yearly">Tahunan</option>
                        </select>
                    </Field>
                </div>

                <div className="form-pair">
                    <Field label="Jatuh tempo berikutnya">
                        <input
                            type="date"
                            value={nextDueDate}
                            onChange={e => setNextDueDate(e.target.value)}
                            required
                        />
                    </Field>
                    <Field label="Pengingat Telegram (H-berapa)">
                        <select value={remindDays} onChange={e => setRemindDays(e.target.value)}>
                            <option value="0">Hari-H saja (H-0)</option>
                            <option value="1">1 hari sebelumnya (H-1)</option>
                            <option value="3">3 hari sebelumnya (H-3)</option>
                            <option value="5">5 hari sebelumnya (H-5)</option>
                            <option value="7">7 hari sebelumnya (H-7)</option>
                        </select>
                    </Field>
                </div>

                {kind === "installment" && (
                    <div className="form-pair">
                        <Field label="Total tenor (kali bayar)">
                            <input
                                type="number"
                                min={1}
                                max={600}
                                value={totalInstallments}
                                onChange={e => setTotalInstallments(e.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Sudah terbayar (kali)">
                            <input
                                type="number"
                                min={0}
                                max={600}
                                value={paidInstallments}
                                onChange={e => setPaidInstallments(e.target.value)}
                            />
                        </Field>
                    </div>
                )}

                <div className="form-pair">
                    <Field label="Dompet sumber (opsional)">
                        <select value={accountId} onChange={e => setAccountId(e.target.value)}>
                            <option value="">Pilih saat bayar</option>
                            {accounts.map(a => (
                                <option key={a.id} value={a.id}>
                                    {a.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Kategori pengeluaran">
                        <select value={categoryId} onChange={e => setCategoryId(e.target.value)}>
                            <option value="">Tanpa kategori</option>
                            {expenseCategories.map(c => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                </div>

                <label className="toggle-row">
                    <input type="checkbox" checked={autoPost} onChange={e => setAutoPost(e.target.checked)} />
                    <span>
                        <strong>Catat otomatis saat jatuh tempo (Auto-post)</strong>
                        <small className="muted">
                            Cocok untuk langganan auto-debit tetap. Jika nonaktif, Anda konfirmasi 1-klik saat bayar.
                        </small>
                    </span>
                </label>

                <Field label="Catatan singkat (opsional)">
                    <input
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        placeholder="No. pelanggan / keterangan tambahan"
                        maxLength={300}
                    />
                </Field>

                <ErrorNote message={error} />
                <div className="btns">
                    <button type="submit" className="btn primary" disabled={busy}>
                        {busy ? "Menyimpan…" : isEdit ? "Simpan Perubahan" : "Simpan Jadwal"}
                    </button>
                    <button type="button" className="btn" onClick={onClose}>
                        Batal
                    </button>
                </div>
            </form>
        </Modal>
    );
}
