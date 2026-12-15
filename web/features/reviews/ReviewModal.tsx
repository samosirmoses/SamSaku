"use client";
import { useState } from "react";
import { ErrorNote, Field, FormActions } from "../../components/ui";
import { post } from "../../lib/api";
import { type Data, type Review, money } from "../../lib/domain";
import { formatTxSource, humanDate } from "../../lib/format";
import { EntryForm } from "../transactions/EntryForm";

export function ReviewModal({ r, data, done }: { r: Review; data: Data; done: () => void }) {
    const [id, setId] = useState("");
    const [error, setError] = useState("");
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const busy = busyAction !== null;

    async function act(action: string) {
        setBusyAction(action);
        setError("");
        try {
            await post("/reviews/" + r.id + "/resolve", { action, transaction_id: id || undefined });
            done();
        } catch (e) {
            setError(e instanceof Error ? e.message : "Gagal menyimpan.");
        } finally {
            setBusyAction(null);
        }
    }

    return (
        <div className="form">
            {r.source && <small className="muted">Sumber: {formatTxSource(r.source)}</small>}
            <p className="evidence">{r.text}</p>
            <Field label="Transaksi terkait">
                <select value={id} onChange={e => setId(e.target.value)}>
                    <option value="">Pilih transaksi</option>
                    {data.transactions.map(t => (
                        <option key={t.id} value={t.id}>
                            {humanDate(t.date) || t.date} · {t.description} · {money(t.amount)}
                        </option>
                    ))}
                </select>
            </Field>
            <FormActions
                busy={busy}
                secondary={{
                    label: "Abaikan bukti",
                    busy: busyAction === "ignore",
                    onClick: () => act("ignore"),
                }}
                primary={{
                    label: "Tautkan",
                    disabled: !id,
                    busy: busyAction === "link",
                    onClick: () => act("link"),
                }}
            />
            <details>
                <summary>Catat sebagai transaksi baru</summary>
                <EntryForm
                    data={data}
                    onDone={done}
                    initial={{
                        ...r.parsed,
                        description: r.parsed?.description || r.parsed?.merchant || r.text.slice(0, 500),
                    }}
                    submitPath={"/reviews/" + r.id + "/resolve"}
                    wrap={transaction => ({ action: "post", transaction })}
                />
            </details>
            <ErrorNote message={error} reserveSpace />
        </div>
    );
}
