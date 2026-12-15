"use client";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ErrorNote, Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { useRealtimeTopics } from "../../hooks/useRealtimeTopics";
import { get } from "../../lib/api";
import { type Account, type AssetValuation, type Transaction, accountKindLabels, kindLabels } from "../../lib/domain";
import { humanDate } from "../../lib/format";
import { MASKED_FULL } from "../../lib/privacy";

/** Sheet riwayat mutasi transaksi dan valuasi nilai pasar satu aset. */
export function AssetHistorySheet({
    asset,
    accounts,
    onClose,
    onUpdateValuation,
    onOpenTx,
}: {
    asset: Account;
    accounts: Account[];
    onClose: () => void;
    onUpdateValuation: () => void;
    onOpenTx?: (t: Transaction) => void;
}) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const [txs, setTxs] = useState<Transaction[]>([]);
    const [valuations, setValuations] = useState<AssetValuation[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [rtTick, setRtTick] = useState(0);

    useRealtimeTopics(["transactions", "valuations"], () => setRtTick(v => v + 1));

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        Promise.all([
            get<Transaction[]>(`/transactions?account_id=${encodeURIComponent(asset.id)}&limit=50`),
            get<AssetValuation[]>(`/accounts/${encodeURIComponent(asset.id)}/valuations`),
        ])
            .then(([txRows, valRows]) => {
                if (!active) return;
                setTxs(Array.isArray(txRows) ? txRows : []);
                setValuations(Array.isArray(valRows) ? valRows : []);
            })
            .catch(err => {
                if (!active) return;
                setError(err instanceof Error ? err.message : "Gagal memuat riwayat aset.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [asset.id, rtTick]);

    const mv = asset.market_value ?? asset.balance ?? 0;
    const cost = asset.cost_basis ?? 0;
    const gain = asset.unrealized_gain ?? 0;
    const gainPct = cost > 0 ? Math.round((gain * 1000) / cost) / 10 : null;
    const kindLabel = accountKindLabels[asset.kind || "investment"] || "Aset";
    const accountNameById = new Map(accounts.map(a => [a.id, a.name]));

    return (
        <Modal title={`Riwayat · ${asset.name}`} subtitle={kindLabel} onClose={onClose} variant="sheet">
            <div className="asset-history-sheet">
                <div className="asset-history-summary">
                    <div className="asset-history-stat">
                        <small>Nilai pasar</small>
                        <strong>{fmtBalance(mv)}</strong>
                    </div>
                    <div className="asset-history-stat">
                        <small>Modal</small>
                        <strong>{asset.cost_basis != null ? fmtBalance(asset.cost_basis) : "Belum diatur"}</strong>
                    </div>
                    <div className="asset-history-stat">
                        <small>Imbal hasil</small>
                        {hideBalances ? (
                            <strong>{MASKED_FULL}</strong>
                        ) : (
                            <strong className={gain > 0 ? "income" : gain < 0 ? "expense-amt" : undefined}>
                                {gain >= 0 ? "+" : "−"}
                                {fmtBalance(Math.abs(gain))}
                                {gainPct !== null ? ` (${String(gainPct).replace(".", ",")}%)` : ""}
                            </strong>
                        )}
                    </div>
                </div>

                <ErrorNote message={error} />

                <section className="asset-history-section">
                    <div className="asset-history-head">
                        <h3>Riwayat valuasi</h3>
                        <button
                            type="button"
                            className="btn sm"
                            onClick={() => {
                                onClose();
                                onUpdateValuation();
                            }}
                        >
                            <RefreshCw size={13} aria-hidden="true" /> Update nilai
                        </button>
                    </div>
                    {loading ? (
                        <p className="empty">Memuat riwayat…</p>
                    ) : valuations.length === 0 ? (
                        <p className="empty">Belum ada catatan valuasi pasar.</p>
                    ) : (
                        <div className="flat-list">
                            {valuations.slice(0, 10).map(v => (
                                <div key={v.id} className="paper-line">
                                    <span>
                                        <strong>{fmtBalance(v.market_value)}</strong>
                                        <small>
                                            {humanDate(v.valued_at) || v.valued_at}
                                            {v.note ? ` · ${v.note}` : ""}
                                        </small>
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <section className="asset-history-section">
                    <div className="asset-history-head">
                        <h3>Mutasi transaksi</h3>
                        {!loading && txs.length > 0 && <small className="muted">{txs.length}</small>}
                    </div>
                    {loading ? (
                        <p className="empty">Memuat mutasi…</p>
                    ) : txs.length === 0 ? (
                        <p className="empty">Belum ada mutasi transaksi untuk aset ini.</p>
                    ) : (
                        <div className="asset-history-tx-list">
                            {txs.map(t => {
                                const isTransfer = t.kind === "transfer";
                                const isInflow =
                                    t.kind === "income" ||
                                    t.kind === "refund" ||
                                    (isTransfer && t.to_account_id === asset.id);
                                const fromName = t.account_name || accountNameById.get(t.account_id) || "Dompet";
                                const toName =
                                    t.to_account_name ||
                                    (t.to_account_id ? accountNameById.get(t.to_account_id) : undefined);
                                const walletLabel = isTransfer && toName ? `${fromName} → ${toName}` : fromName;
                                const dateLabel = humanDate(t.date) || t.date;
                                const amtClass = isTransfer ? "transfer-amt" : isInflow ? "income" : "";
                                const prefix = hideBalances ? "" : isTransfer ? (isInflow ? "+" : "−") : isInflow ? "+" : "−";
                                const body = (
                                    <>
                                        <span className="asset-history-tx-copy">
                                            <strong>{t.description || t.category_name || kindLabels[t.kind]}</strong>
                                            <small>
                                                {walletLabel} · {dateLabel}
                                            </small>
                                        </span>
                                        <strong className={`asset-history-tx-amt ${amtClass}`}>
                                            {prefix}
                                            {fmtBalance(t.amount)}
                                        </strong>
                                    </>
                                );
                                return onOpenTx ? (
                                    <button
                                        key={t.id}
                                        type="button"
                                        className="asset-history-tx"
                                        onClick={() => {
                                            onClose();
                                            onOpenTx(t);
                                        }}
                                    >
                                        {body}
                                    </button>
                                ) : (
                                    <div key={t.id} className="asset-history-tx">
                                        {body}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            </div>
        </Modal>
    );
}
