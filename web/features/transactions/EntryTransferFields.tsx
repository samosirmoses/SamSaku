"use client";
import { ArrowRight, ArrowUpDown, ChevronDown } from "lucide-react";
import { WalletIcon } from "../../components/ui";
import { type Account, type Transaction, formatDots, money } from "../../lib/domain";
import { computeTransferAfterBalances } from "./entryPayload";

export function EntryTransferFields({
    accounts,
    accountId,
    toAccountId,
    fee,
    numAmount,
    numFee,
    editingTx,
    showBalances = false,
    onAccountId,
    onToAccountId,
    onFee,
}: {
    accounts: Account[];
    accountId: string;
    toAccountId: string;
    fee: string;
    numAmount: number;
    numFee: number;
    editingTx?: Transaction | null;
    /** Saldo disamarkan secara default; dibuka lewat ikon mata di form. */
    showBalances?: boolean;
    onAccountId: (id: string) => void;
    onToAccountId: (id: string) => void;
    onFee: (val: string) => void;
}) {
    const fromAcc = accounts.find(a => a.id === accountId);
    const toAcc = accounts.find(a => a.id === toAccountId);
    const sim = computeTransferAfterBalances(fromAcc, toAcc, numAmount, numFee, editingTx);

    function handleFromChange(nextId: string) {
        onAccountId(nextId);
        if (nextId === toAccountId) {
            const alt = accounts.find(x => x.id !== nextId);
            if (alt) onToAccountId(alt.id);
        }
    }

    function handleToChange(nextId: string) {
        onToAccountId(nextId);
        if (nextId === accountId) {
            const alt = accounts.find(x => x.id !== nextId);
            if (alt) onAccountId(alt.id);
        }
    }

    return (
        <div className="transfer-box">
            <div className="transfer-route-card">
                <label className="transfer-wallet-row">
                    <span className="transfer-wallet-icon" aria-hidden="true">
                        <WalletIcon kind={fromAcc?.kind || "bank"} name={fromAcc?.name || "Dompet"} size={17} />
                    </span>
                    <span className="transfer-wallet-meta">
                        <small>Dari Dompet Asal</small>
                        <strong>{fromAcc?.name || "Pilih dompet asal"}</strong>
                    </span>
                    <ChevronDown size={16} className="transfer-wallet-chevron" aria-hidden="true" />
                    <select
                        aria-label="Dari Dompet Asal"
                        value={accountId}
                        onChange={e => handleFromChange(e.target.value)}
                    >
                        {accounts.map(a => (
                            <option key={a.id} value={a.id}>
                                {a.name}
                            </option>
                        ))}
                    </select>
                </label>

                <div className="transfer-route-divider">
                    <button
                        type="button"
                        className="swap-wallets-btn transfer-swap-btn"
                        title="Tukar dompet asal dan tujuan"
                        aria-label="Tukar dompet asal dan tujuan"
                        onClick={() => {
                            const prevFrom = accountId;
                            onAccountId(toAccountId);
                            onToAccountId(prevFrom);
                        }}
                    >
                        <ArrowUpDown size={17} />
                    </button>
                </div>

                <label className="transfer-wallet-row">
                    <span className="transfer-wallet-icon" aria-hidden="true">
                        <WalletIcon kind={toAcc?.kind || "bank"} name={toAcc?.name || "Dompet"} size={17} />
                    </span>
                    <span className="transfer-wallet-meta">
                        <small>Ke Dompet Tujuan</small>
                        <strong>{toAcc?.name || "Pilih dompet tujuan"}</strong>
                    </span>
                    <ChevronDown size={16} className="transfer-wallet-chevron" aria-hidden="true" />
                    <select
                        aria-label="Ke Dompet Tujuan"
                        value={toAccountId}
                        onChange={e => handleToChange(e.target.value)}
                    >
                        {accounts.map(a => (
                            <option key={a.id} value={a.id}>
                                {a.name}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <div className="transfer-fee-box">
                <label className="transfer-fee-input-row">
                    <span>Biaya admin</span>
                    <div className="transfer-fee-input-wrap">
                        <span aria-hidden="true">Rp</span>
                        <input
                            type="text"
                            inputMode="numeric"
                            name="fee"
                            aria-label="Biaya admin"
                            value={formatDots(fee)}
                            onChange={e => onFee(e.target.value.replace(/\D/g, ""))}
                            placeholder="0"
                        />
                    </div>
                </label>
                <div className="transfer-fee-presets" role="group" aria-label="Preset biaya admin">
                    {[0, 1000, 2500, 6500].map(f => (
                        <button
                            key={f}
                            type="button"
                            className={"nominal-chip " + (numFee === f ? "active" : "")}
                            onClick={() => onFee(String(f))}
                        >
                            {f === 0 ? "Gratis" : `Rp${formatDots(String(f))}`}
                        </button>
                    ))}
                </div>
            </div>

            {showBalances && fromAcc && toAcc && sim && (
                <div className="transfer-sim-card">
                    <div className="transfer-sim-row">
                        <span>
                            <b>{fromAcc.name}</b>
                        </span>
                        <span>
                            {money(sim.fromBefore)} <ArrowRight size={13} />{" "}
                            <b className="expense-amt">{money(sim.fromAfter)}</b>
                        </span>
                    </div>
                    <div className="transfer-sim-row">
                        <span>
                            <b>{toAcc.name}</b>
                        </span>
                        <span>
                            {money(sim.toBefore)} <ArrowRight size={13} />{" "}
                            <b className="income">{money(sim.toAfter)}</b>
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
