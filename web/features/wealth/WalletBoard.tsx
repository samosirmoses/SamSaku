"use client";
import { ArrowLeftRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState } from "../../components/ui";
import { type Account, type Data, isAssetAccount } from "../../lib/domain";
import { WalletActionsSheet } from "../dashboard/WalletActionsSheet";
import { WalletCard } from "./WalletCard";
import { walletFlows, walletShare } from "./walletStats";

/** "Des" dari `2026-12`, untuk label mutasi siklus yang singkat. */
function shortMonth(month?: string): string {
    if (!month) return "siklus ini";
    return new Date(month + "-01T12:00:00").toLocaleDateString("id-ID", { month: "short" }).replace(".", "");
}

/**
 * Dompet & Rekening sebagai kisi kartu di kanvas (2 kolom di desktop, 1 di HP). Dompet utama dulu, lalu
 * menurut saldo terbesar. Judul seksi membawa aksi Transfer dan + Dompet.
 */
export function WalletBoard({
    data,
    onEdit,
    onReconcile,
    onTransfer,
    onFilterAccount,
    onAdd,
}: {
    data: Data;
    onEdit: (a: Account) => void;
    onReconcile: (a: Account) => void;
    onTransfer: (fromAccountId?: string) => void;
    onFilterAccount: (accountId: string) => void;
    onAdd: () => void;
}) {
    const [actionFor, setActionFor] = useState<Account | null>(null);
    const defaultId = data.settings?.default_account_id;
    const wallets = useMemo(
        () =>
            data.accounts
                .filter(a => !isAssetAccount(a))
                .sort((a, b) => {
                    if (a.id === defaultId) return -1;
                    if (b.id === defaultId) return 1;
                    return (b.balance ?? 0) - (a.balance ?? 0);
                }),
        [data.accounts, defaultId],
    );
    const flows = useMemo(() => walletFlows(data.transactions || []), [data.transactions]);
    const positiveTotal = wallets.reduce((s, a) => s + Math.max(0, a.balance ?? 0), 0);
    const canTransfer = data.accounts.length >= 2;
    const period = shortMonth(data.month);

    return (
        <section className="wallet-board" aria-labelledby="wallet-board-title">
            <div className="section-title page-section-head">
                <div>
                    <h2 id="wallet-board-title">Dompet &amp; Rekening</h2>
                    <small className="muted">
                        {wallets.length ? (
                            <>
                                {wallets.length} dompet<span className="hint-wide"> · ketuk kartu untuk lihat mutasi</span>
                            </>
                        ) : (
                            "Kas yang siap dipakai"
                        )}
                    </small>
                </div>
                <div className="btns">
                    {canTransfer && (
                        <button
                            type="button"
                            className="btn sm wallet-transfer-btn"
                            onClick={() => onTransfer()}
                            title="Transfer antar dompet"
                            aria-label="Transfer antar dompet"
                        >
                            <ArrowLeftRight size={14} aria-hidden="true" /> <span className="btn-text">Transfer</span>
                        </button>
                    )}
                    <button type="button" className="btn primary sm" onClick={onAdd} aria-label="Tambah dompet">
                        <Plus size={14} aria-hidden="true" /> Dompet
                    </button>
                </div>
            </div>

            {wallets.length ? (
                <div className="wallet-grid">
                    {wallets.map((a, i) => (
                        <WalletCard
                            key={a.id}
                            account={a}
                            index={i}
                            isDefault={a.id === defaultId}
                            share={walletShare(a.balance, positiveTotal)}
                            flow={flows.get(a.id)}
                            periodLabel={period}
                            onOpen={() => onFilterAccount(a.id)}
                            onMore={() => setActionFor(a)}
                        />
                    ))}
                    {wallets.length % 2 === 1 && (
                        <button type="button" className="add-tile" onClick={onAdd}>
                            <span className="cat-squircle" aria-hidden="true">
                                <Plus size={18} />
                            </span>
                            <strong>Tambah dompet</strong>
                            <small>Rekening bank, dompet digital, atau tunai</small>
                        </button>
                    )}
                </div>
            ) : (
                <div className="card">
                    <EmptyState
                        art="wallet"
                        title="Belum ada dompet"
                        description="Tambahkan rekening bank, dompet digital, atau uang tunai supaya saldo dan mutasinya tercatat."
                        actionLabel="Tambah dompet pertama"
                        onAction={onAdd}
                    />
                </div>
            )}

            {actionFor && (
                <WalletActionsSheet
                    account={actionFor}
                    onClose={() => setActionFor(null)}
                    onFilter={() => onFilterAccount(actionFor.id)}
                    onTransfer={canTransfer ? () => onTransfer(actionFor.id) : undefined}
                    onReconcile={() => onReconcile(actionFor)}
                    onEdit={() => onEdit(actionFor)}
                />
            )}
        </section>
    );
}
