"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { useRealtimeTopics } from "../../hooks/useRealtimeTopics";
import { del, get, post } from "../../lib/api";
import { type Account, type AssetValuation, formatDots, money, parseDigits, shortDate, today } from "../../lib/domain";

export function ValuationModal({
    account,
    onClose,
    onDone,
}: {
    account: Account;
    onClose: () => void;
    onDone: (msg?: string) => void;
}) {
    const initialVal = account.market_value ?? account.balance ?? 0;
    const [marketValue, setMarketValue] = useState(initialVal > 0 ? String(initialVal) : "");
    const [valuedAt, setValuedAt] = useState(today());
    const [note, setNote] = useState("");
    const [history, setHistory] = useState<AssetValuation[]>([]);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const [rtTick, setRtTick] = useState(0);
    useRealtimeTopics(["valuations"], () => setRtTick(v => v + 1));

    useEffect(() => {
        let active = true;
        get<AssetValuation[]>(`/accounts/${account.id}/valuations`)
            .then(rows => {
                if (active) setHistory(rows || []);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [account.id, rtTick]);

    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const num = marketValue.trim() === "" ? -1 : parseDigits(marketValue);
        if (num < 0) {
            setError("Masukkan nilai pasar aset (Rp0 atau lebih).");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await post(`/accounts/${account.id}/valuations`, {
                market_value: num,
                valued_at: valuedAt || today(),
                note: note.trim(),
            });
            onDone(`Nilai pasar ${account.name} diperbarui ke ${money(num)}.`);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan valuasi nilai pasar.");
        } finally {
            setBusy(false);
        }
    }

    async function removeVal(valId: string) {
        setBusy(true);
        setError("");
        try {
            await del(`/accounts/${account.id}/valuations/${valId}`);
            setHistory(prev => prev.filter(v => v.id !== valId));
            setConfirmDeleteId(null);
            onDone("Riwayat valuasi aset dihapus.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus valuasi.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title={`Perbarui Nilai Pasar · ${account.name}`} onClose={onClose}>
            <form className="form" onSubmit={save}>
                <p className="muted" style={{ fontSize: 13 }}>
                    Modal / nilai buku tercatat: <b>{account.balance != null ? money(account.balance) : "Belum diatur"}</b>.
                    Pembaruan nilai pasar (<em>mark-to-market</em>) memperbarui Kekayaan Bersih tanpa mengotori laporan
                    Pemasukan atau Pengeluaran bulanan.
                </p>

                <div className="form-pair">
                    <Field label="Nilai pasar saat ini (Rp)">
                        <input
                            inputMode="numeric"
                            value={formatDots(marketValue)}
                            onChange={e => setMarketValue(e.target.value.replace(/\D/g, ""))}
                            placeholder="5.350.000"
                            required
                        />
                    </Field>
                    <Field label="Tanggal valuasi">
                        <input type="date" value={valuedAt} onChange={e => setValuedAt(e.target.value)} required />
                    </Field>
                </div>

                <Field label="Catatan (opsional)">
                    <input
                        value={note}
                        onChange={e => setNote(e.target.value)}
                        placeholder="Misal: Cek portofolio Bibit / harga emas Antam"
                        maxLength={300}
                    />
                </Field>

                <ErrorNote message={error} />
                <div className="btns">
                    <button type="submit" className="btn primary" disabled={busy}>
                        {busy ? "Menyimpan…" : "Simpan Nilai Pasar"}
                    </button>
                    <button type="button" className="btn" onClick={onClose}>
                        Batal
                    </button>
                </div>
            </form>

            {history.length > 0 && (
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
                    <small className="muted" style={{ display: "block", marginBottom: 8 }}>
                        Riwayat valuasi terakhir
                    </small>
                    <div className="flat-list">
                        {history.slice(0, 6).map(v => (
                            <div key={v.id} className="paper-line">
                                <span>
                                    <strong>{money(v.market_value)}</strong>
                                    <small>
                                        {shortDate(v.valued_at)}
                                        {v.note ? ` · ${v.note}` : ""}
                                    </small>
                                </span>
                                {confirmDeleteId === v.id ? (
                                    <div className="inline-confirm-row">
                                        <span className="inline-confirm-label">Hapus?</span>
                                        <button
                                            type="button"
                                            className="btn sm"
                                            disabled={busy}
                                            onClick={() => setConfirmDeleteId(null)}
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="button"
                                            className="btn sm danger"
                                            disabled={busy}
                                            onClick={() => removeVal(v.id)}
                                        >
                                            Hapus
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        className="icon-btn sm-icon"
                                        disabled={busy}
                                        title="Hapus valuasi"
                                        aria-label="Hapus valuasi"
                                        onClick={() => setConfirmDeleteId(v.id)}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </Modal>
    );
}
