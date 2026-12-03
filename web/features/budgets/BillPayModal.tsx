"use client";
import { useState, type FormEvent } from "react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { post } from "../../lib/api";
import { type Account, type RecurringBill, formatDots, money, parseDigits, today } from "../../lib/domain";

export function BillPayModal({
    bill,
    accounts,
    defaultAccountId,
    onClose,
    onDone,
}: {
    bill: RecurringBill;
    accounts: Account[];
    defaultAccountId?: string | null;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const [accountId, setAccountId] = useState(bill.account_id || defaultAccountId || accounts[0]?.id || "");
    const [amount, setAmount] = useState(String(bill.amount));
    const [payDate, setPayDate] = useState(today());
    const [description, setDescription] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const amt = parseDigits(amount);
        if (!accountId) {
            setError("Pilih dompet sumber pembayaran.");
            return;
        }
        if (amt <= 0) {
            setError("Nominal pembayaran harus lebih dari Rp0.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const res = await post<{ completed?: boolean }>(`/recurring-bills/${bill.id}/pay`, {
                account_id: accountId,
                amount: amt,
                date: payDate || today(),
                description: description.trim() || null,
                expected_due_date: bill.next_due_date,
            });
            onDone(
                res?.completed
                    ? `Cicilan ${bill.name} lunas seluruhnya!`
                    : `Pembayaran ${bill.name} (${money(amt)}) dicatat.`
            );
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal mencatat pembayaran tagihan.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title={`Catat Pembayaran · ${bill.name}`} onClose={onClose}>
            <form className="form" onSubmit={submit}>
                <p className="muted" style={{ fontSize: 13 }}>
                    Jatuh tempo terjadwal: <b>{bill.next_due_date}</b>
                    {bill.kind === "installment" && bill.total_installments
                        ? ` · Cicilan ke-${Math.min(bill.total_installments, bill.paid_installments + 1)}/${bill.total_installments}`
                        : ""}
                </p>

                <Field label="Dompet sumber">
                    <select value={accountId} onChange={e => setAccountId(e.target.value)} required>
                        <option value="">Pilih dompet…</option>
                        {accounts.map(a => (
                            <option key={a.id} value={a.id}>
                                {a.name}
                                {a.balance != null ? ` (${money(a.balance)})` : ""}
                            </option>
                        ))}
                    </select>
                </Field>

                <div className="form-pair">
                    <Field label="Nominal aktual (Rp)">
                        <input
                            inputMode="numeric"
                            value={formatDots(amount)}
                            onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                            required
                        />
                    </Field>
                    <Field label="Tanggal bayar">
                        <input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} required />
                    </Field>
                </div>

                <Field label="Catatan transaksi (opsional)">
                    <input
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        placeholder={bill.name}
                        maxLength={500}
                    />
                </Field>

                <ErrorNote message={error} />
                <div className="btns">
                    <button type="submit" className="btn primary" disabled={busy}>
                        {busy ? "Mencatat…" : "Tandai Lunas & Catat Transaksi"}
                    </button>
                    <button type="button" className="btn" onClick={onClose}>
                        Batal
                    </button>
                </div>
            </form>
        </Modal>
    );
}
