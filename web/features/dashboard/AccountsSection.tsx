"use client";
import { ArrowLeftRight, MoreHorizontal, Plus, Wallet } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { BalancePrivacyToggle, WalletIcon } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, accountKindLabels, isAssetAccount, maskAccountNumber } from "../../lib/domain";
import { WalletActionsSheet } from "./WalletActionsSheet";
import { WalletMix } from "./WalletMix";

/**
 * Wallet list: one flat row per wallet (icon, name, balance on the right), separated by a hairline.
 * Per-wallet actions (mutasi, transfer, sesuaikan saldo, edit) live behind one `⋯` button in a sheet,
 * so the row itself stays readable and the balance is the strongest thing on it.
 */
export function AccountsSection({
    data,
    horizontal = false,
    onOpen,
    onEdit,
    onReconcile,
    onTransfer,
    onFilterAccount,
    onAdd,
    scope = "all",
    title = "Dompet & Rekening",
    showTotals = true,
}: {
    data: Data;
    scope?: "all" | "liquid" | "asset";
    title?: string;
    horizontal?: boolean;
    onOpen?: () => void;
    onEdit?: (a: Account) => void;
    onReconcile?: (a: Account) => void;
    onTransfer?: (fromAccountId?: string) => void;
    onFilterAccount?: (accountId: string) => void;
    onAdd?: () => void;
    /** Hide the "Total kas likuid · Bebas" line when a hero above already shows those totals. */
    showTotals?: boolean;
}) {
    const { fmtBalance, fmtBalanceCompact, hideBalances } = usePrivacy();
    const [actionFor, setActionFor] = useState<Account | null>(null);
    const liquidTotal = data.wealth_overview?.liquid_balance ?? 0;
    const freeTotal = data.wealth_overview?.free_liquid_balance ?? liquidTotal;
    const reservedTotal = data.wealth_overview?.reserved_balance ?? 0;
    const accounts = data.accounts.filter(a =>
        scope === "all" ? true : scope === "asset" ? isAssetAccount(a) : !isAssetAccount(a)
    );
    const canTransfer = Boolean(onTransfer) && data.accounts.length >= 2;
    const hasActions = Boolean(onFilterAccount || canTransfer || onReconcile || onEdit);

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <div className="hero-eyebrow-row">
                        <h2>{title}</h2>
                        <BalancePrivacyToggle variant="card" />
                    </div>
                    {showTotals && !horizontal && scope !== "asset" && (
                        <small className="muted" style={{ display: "block" }}>
                            Total kas likuid: {fmtBalance(liquidTotal)}
                            {reservedTotal > 0 ? ` · Bebas: ${fmtBalance(freeTotal)}` : ""}
                        </small>
                    )}
                </div>
                <div className="btns">
                    {canTransfer && (
                        <button type="button" className="btn sm" onClick={() => onTransfer?.()} title="Transfer antar dompet">
                            <ArrowLeftRight size={14} /> Transfer
                        </button>
                    )}
                    {onAdd && (
                        <button type="button" className="btn primary sm" onClick={onAdd} aria-label="Tambah dompet">
                            <Plus size={14} /> Dompet
                        </button>
                    )}
                    {!onAdd && <Wallet size={18} />}
                </div>
            </div>

            {scope === "liquid" && !horizontal && !hideBalances && <WalletMix accounts={accounts} />}

            {accounts.length ? (
                <div className={"wallet-list" + (horizontal ? " horizontal" : " cascade")}>
                    {accounts.map((a, i) => {
                        const assetFlag = isAssetAccount(a);
                        const isDefault = data.settings?.default_account_id === a.id;
                        const displayVal = assetFlag ? (a.market_value ?? a.balance) : a.balance;
                        const gain = assetFlag ? (a.unrealized_gain ?? 0) : 0;
                        const kindLabel = accountKindLabels[a.kind || ""] || (assetFlag ? "Aset" : "Dompet");

                        return (
                            <div key={a.id} className="wallet-row" style={{ "--i": i } as CSSProperties}>
                                <button
                                    type="button"
                                    className="wallet-row-main"
                                    onClick={() => onFilterAccount?.(a.id)}
                                    disabled={!onFilterAccount}
                                    aria-label={onFilterAccount ? `Lihat mutasi ${a.name}` : undefined}
                                >
                                    <WalletIcon kind={a.kind} name={a.name} badge />
                                    <span className="wallet-row-copy">
                                        <strong className="wallet-row-name">{a.name}</strong>
                                        <small>
                                            {[
                                                isDefault ? "Utama" : "",
                                                a.reserved ? `Bebas ${fmtBalanceCompact(a.free_balance ?? 0)}` : kindLabel,
                                                !a.reserved && a.account_number ? maskAccountNumber(a.account_number) : "",
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </small>
                                    </span>
                                    <span className="wallet-row-amount">
                                        <strong>{displayVal == null ? "Belum diatur" : fmtBalance(displayVal)}</strong>
                                        {assetFlag && gain !== 0 ? (
                                            <small className={gain > 0 ? "income" : "expense-amt"}>
                                                {gain > 0 ? "+" : "−"}
                                                {fmtBalance(Math.abs(gain))}
                                            </small>
                                        ) : null}
                                    </span>
                                </button>
                                {hasActions && (
                                    <button
                                        type="button"
                                        className="icon-btn wallet-row-more"
                                        onClick={() => setActionFor(a)}
                                        aria-label={`Aksi untuk ${a.name}`}
                                        title={`Aksi untuk ${a.name}`}
                                    >
                                        <MoreHorizontal size={17} />
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : onAdd || onOpen ? (
                <button onClick={onAdd || onOpen} className="btn primary sm">
                    <Plus size={14} /> Tambah dompet pertama
                </button>
            ) : (
                <p className="empty">Belum ada dompet.</p>
            )}

            {actionFor && (
                <WalletActionsSheet
                    account={actionFor}
                    onClose={() => setActionFor(null)}
                    onFilter={onFilterAccount ? () => onFilterAccount(actionFor.id) : undefined}
                    onTransfer={canTransfer ? () => onTransfer?.(actionFor.id) : undefined}
                    onReconcile={onReconcile ? () => onReconcile(actionFor) : undefined}
                    onEdit={onEdit ? () => onEdit(actionFor) : undefined}
                />
            )}
        </section>
    );
}
