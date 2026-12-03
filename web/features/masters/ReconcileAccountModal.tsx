"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight, Scale } from "lucide-react";
import { ErrorNote, Field } from "../../components/ui";
import { post } from "../../lib/api";
import {
    type Account,
    type AccountReconcileResult,
    type Data,
    formatSignedDots,
    money,
    parseSignedDigitsOrNull,
    today,
} from "../../lib/domain";

export function ReconcileAccountModal({
    account,
    data,
    onDone,
}: {
    account: Account;
    data: Data;
    onDone: (msg: string) => void;
}) {
    const hasAnchor = account.opening_date != null && account.balance != null;
    const [actualText, setActualText] = useState(account.balance != null ? String(account.balance) : "0");
    const [mode, setMode] = useState<"transaction" | "opening_balance">(hasAnchor ? "transaction" : "opening_balance");
    const [txDate, setTxDate] = useState(today());
    const [categoryId, setCategoryId] = useState("");
    const [description, setDescription] = useState("Penyesuaian saldo (Opname)");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const actualNum = parseSignedDigitsOrNull(actualText);
    const parsedValid = actualNum !== null;
    const isNegative = actualText.trim().startsWith("-");
    const currentBal = account.balance ?? 0;
    const delta = hasAnchor && parsedValid ? actualNum - currentBal : null;

    const neededKind: "income" | "expense" = delta !== null && delta > 0 ? "income" : "expense";
    const matchingCats = data.categories.filter(c => !c.archived && c.kind === neededKind);

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (actualNum === null) {
            setError("Isi nominal saldo aktual yang valid.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const res = await post<AccountReconcileResult>(`/accounts/${account.id}/reconcile`, {
                actual_balance: actualNum,
                mode,
                date: txDate,
                category_id: mode === "transaction" && categoryId ? categoryId : null,
                description: description.trim() || "Penyesuaian saldo (Opname)",
            });
            if (!res.changed) {
                onDone(`Saldo ${account.name} sudah sesuai.`);
            } else if (res.mode === "opening_balance") {
                onDone(`Saldo awal ${account.name} dikoreksi menjadi ${money(res.balance ?? actualNum)}.`);
            } else {
                onDone(
                    `Opname ${account.name} tercatat (${res.delta > 0 ? "+" : "−"}${money(Math.abs(res.delta))}).`
                );
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyesuaikan saldo dompet.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="form" onSubmit={submit}>
            <div className="paper-line" style={{ paddingTop: 0 }}>
                <span>
                    <strong>{account.name}</strong>
                    <small>Saldo tercatat di buku kas saat ini</small>
                </span>
                <strong>{hasAnchor ? money(currentBal) : "Belum diatur"}</strong>
            </div>

            <div className="amount-hero-box">
                <span className="amount-hero-label">Saldo Aktual di Dunia Nyata Sekarang (Rp)</span>
                <div className="amount-hero-input-row">
                    <button
                        type="button"
                        className={"nominal-chip " + (isNegative ? "active" : "")}
                        style={{ flexShrink: 0, padding: "4px 10px" }}
                        title="Ubah tanda positif/negatif"
                        onClick={() =>
                            setActualText(prev => {
                                const trimmed = prev.trim();
                                return trimmed.startsWith("-") ? trimmed.slice(1) : "-" + trimmed;
                            })
                        }
                    >
                        {isNegative ? "−" : "+"}
                    </button>
                    <span className="currency-prefix">Rp</span>
                    <input
                        type="text"
                        inputMode="text"
                        autoFocus
                        required
                        aria-label="Saldo aktual sekarang"
                        value={formatSignedDots(actualText)}
                        onChange={e => setActualText(e.target.value.replace(/[^\d-]/g, ""))}
                        placeholder="0"
                    />
                </div>
                {delta !== null && (
                    <small className={delta > 0 ? "income" : delta < 0 ? "expense-amt" : "muted"}>
                        {delta === 0
                            ? "Tidak ada selisih — saldo sudah cocok."
                            : `Selisih ${delta > 0 ? "+" : "−"}${money(Math.abs(delta))} (${delta > 0 ? "kelebihan kas" : "kekurangan kas"})`}
                    </small>
                )}
            </div>

            <div className="field">
                <span>Metode Pembukuan Selisih</span>
                <div className="selector-grid two">
                    <button
                        type="button"
                        disabled={!hasAnchor}
                        className={"selector-card " + (mode === "transaction" ? "active" : "")}
                        onClick={() => {
                            setMode("transaction");
                            setCategoryId("");
                        }}
                    >
                        <Scale size={16} />
                        <strong>Transaksi Penyesuaian</strong>
                        <small className="muted">Masuk laporan siklus ini (jujur &amp; bisa di-undo)</small>
                    </button>
                    <button
                        type="button"
                        className={"selector-card " + (mode === "opening_balance" ? "active" : "")}
                        onClick={() => setMode("opening_balance")}
                    >
                        <ArrowRight size={16} />
                        <strong>Koreksi Saldo Awal</strong>
                        <small className="muted">Ubah saldo awal tanpa masuk pengeluaran bulan ini</small>
                    </button>
                </div>
            </div>

            {mode === "transaction" && hasAnchor && (
                <>
                    <div className="form-pair">
                        <Field label="Tanggal penyesuaian">
                            <input type="date" value={txDate} onChange={e => setTxDate(e.target.value)} required />
                        </Field>
                        <Field label={`Kategori (${neededKind === "income" ? "Pemasukan" : "Pengeluaran"})`}>
                            <select value={categoryId} onChange={e => setCategoryId(e.target.value)}>
                                <option value="">Belum dikategorikan</option>
                                {matchingCats.map(c => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                        </Field>
                    </div>
                    <Field label="Catatan penyesuaian">
                        <input
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            maxLength={500}
                            placeholder="Contoh: Selisih parkir & jajan tunai"
                        />
                    </Field>
                </>
            )}

            <ErrorNote message={error} />
            <div className="btns" style={{ justifyContent: "flex-end" }}>
                <button type="submit" className="btn primary" disabled={busy || !parsedValid}>
                    {busy ? "Menyesuaikan…" : "Terapkan Penyesuaian"}
                </button>
            </div>
        </form>
    );
}
