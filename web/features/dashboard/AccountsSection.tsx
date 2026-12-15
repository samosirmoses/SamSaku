"use client";
import { useState } from "react";
import { ArrowLeftRight, ChevronRight, Plus, Wallet } from "lucide-react";
import { BalancePrivacyToggle, EmptyState, WalletIcon } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, accountKindLabels, isAssetAccount, maskAccountNumber } from "../../lib/domain";
import { AccountDetailSheet } from "./AccountDetailSheet";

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
}) {
    const { fmtBalance } = usePrivacy();
    const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
    const liquidTotal = data.wealth_overview?.liquid_balance ?? 0;
    const freeTotal = data.wealth_overview?.free_liquid_balance ?? liquidTotal;
    const reservedTotal = data.wealth_overview?.reserved_balance ?? 0;
    const accounts = data.accounts.filter(a =>
        scope === "all" ? true : scope === "asset" ? isAssetAccount(a) : !isAssetAccount(a)
    );
    const detailAccount = accounts.find(a => a.id === detailAccountId) || null;
    const canTransfer = data.accounts.length >= 2;

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <div className="hero-eyebrow-row">
                        <h2>{title}</h2>
                        <BalancePrivacyToggle variant="card" />
                    </div>
                    {!horizontal && scope !== "asset" && (
                        <small className="muted" style={{ display: "block" }}>
                            Total kas likuid: {fmtBalance(liquidTotal)}
                            {reservedTotal > 0 ? ` · Bebas: ${fmtBalance(freeTotal)}` : ""}
                        </small>
                    )}
                </div>
                <div className="btns">
                    {onTransfer && canTransfer && (
                        <button
                            type="button"
                            className="btn sm"
                            onClick={() => onTransfer()}
                            title="Transfer antar dompet"
                        >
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

            {accounts.length ? (
                <div className={"wallet-cards-grid" + (horizontal ? " horizontal" : "")}>
                    {accounts.map(a => {
                        const assetFlag = isAssetAccount(a);
                        const kindKey = assetFlag
                            ? "bank"
                            : a.kind === "bank" || /bca|bank|mandiri|bri|bni|jago/i.test(a.name)
                              ? "bank"
                              : a.kind === "cash" || /tunai|cash/i.test(a.name)
                                ? "cash"
                                : "ewallet";
                        const isDefault = data.settings?.default_account_id === a.id;
                        const displayVal = assetFlag ? (a.market_value ?? a.balance) : a.balance;
                        const gain = assetFlag ? (a.unrealized_gain ?? 0) : 0;

                        return (
                            <div
                                key={a.id}
                                className={`wallet-visual-card ${kindKey}` + (horizontal ? " compact-wvc" : "")}
                            >
                                <button
                                    type="button"
                                    className="wallet-row-btn"
                                    onClick={() => setDetailAccountId(a.id)}
                                    aria-label={`Detail dompet ${a.name}`}
                                >
                                    <div className="wvc-brand">
                                        <WalletIcon kind={a.kind} name={a.name} badge />
                                        <div className="wvc-title-wrap">
                                            <strong>
                                                {a.name}
                                                {isDefault && <em className="wvc-default-tag">Utama</em>}
                                            </strong>
                                            <small>
                                                {accountKindLabels[a.kind || kindKey] || "Dompet"}
                                                {a.account_number ? ` · ${maskAccountNumber(a.account_number)}` : ""}
                                            </small>
                                        </div>
                                    </div>

                                    <div className="asset-row-value wvc-balance-col">
                                        <strong className="wvc-balance">
                                            {displayVal == null ? "Saldo belum diatur" : fmtBalance(displayVal)}
                                        </strong>
                                        {assetFlag && gain !== 0 ? (
                                            <small className={gain > 0 ? "income" : "expense-amt"}>
                                                Imbal hasil {gain > 0 ? "+" : "−"}
                                                {fmtBalance(Math.abs(gain))}
                                            </small>
                                        ) : a.reserved ? (
                                            <small className="muted">
                                                Bebas {fmtBalance(a.free_balance ?? 0)} · Amplop {fmtBalance(a.reserved)}
                                            </small>
                                        ) : null}
                                    </div>
                                    <ChevronRight size={15} className="muted" aria-hidden="true" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <EmptyState
                    compact
                    icon={<Wallet size={20} />}
                    title="Belum ada dompet"
                    description="Tambahkan rekening bank, dompet digital, atau kas tunai untuk mulai mencatat saldo dan mutasi."
                    actionLabel={onAdd || onOpen ? "Tambah dompet pertama" : undefined}
                    onAction={onAdd || onOpen}
                />
            )}

            {detailAccount && (
                <AccountDetailSheet
                    account={detailAccount}
                    isDefault={data.settings?.default_account_id === detailAccount.id}
                    canTransfer={canTransfer}
                    onFilterAccount={
                        onFilterAccount
                            ? () => {
                                  const target = detailAccount;
                                  setDetailAccountId(null);
                                  onFilterAccount(target.id);
                              }
                            : undefined
                    }
                    onTransfer={
                        onTransfer
                            ? () => {
                                  const target = detailAccount;
                                  setDetailAccountId(null);
                                  onTransfer(target.id);
                              }
                            : undefined
                    }
                    onReconcile={
                        onReconcile
                            ? () => {
                                  const target = detailAccount;
                                  setDetailAccountId(null);
                                  onReconcile(target);
                              }
                            : undefined
                    }
                    onEdit={
                        onEdit
                            ? () => {
                                  const target = detailAccount;
                                  setDetailAccountId(null);
                                  onEdit(target);
                              }
                            : undefined
                    }
                    onClose={() => setDetailAccountId(null)}
                />
            )}
        </section>
    );
}
