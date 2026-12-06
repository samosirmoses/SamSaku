"use client";
import { ArrowLeftRight, Coins, Landmark, ListFilter, Pencil, Plus, Scale, Smartphone, TrendingUp, Wallet } from "lucide-react";
import { BalancePrivacyToggle, WalletIcon } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, accountKindLabels, isAssetAccount, maskAccountNumber, money } from "../../lib/domain";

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
    const liquidTotal = data.wealth_overview?.liquid_balance ?? 0;
    const freeTotal = data.wealth_overview?.free_liquid_balance ?? liquidTotal;
    const reservedTotal = data.wealth_overview?.reserved_balance ?? 0;
    const accounts = data.accounts.filter(a =>
        scope === "all" ? true : scope === "asset" ? isAssetAccount(a) : !isAssetAccount(a)
    );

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
                    {onTransfer && data.accounts.length >= 2 && (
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
                        const Icon = assetFlag
                            ? TrendingUp
                            : kindKey === "bank"
                              ? Landmark
                              : kindKey === "cash"
                                ? Coins
                                : Smartphone;
                        const isDefault = data.settings?.default_account_id === a.id;
                        const displayVal = assetFlag ? (a.market_value ?? a.balance) : a.balance;
                        const gain = assetFlag ? (a.unrealized_gain ?? 0) : 0;

                        return (
                            <div
                                key={a.id}
                                className={`wallet-visual-card ${kindKey}` + (horizontal ? " compact-wvc" : "")}
                            >
                                <div className="wvc-top">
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

                                    <div className="wvc-quick-icons">
                                        {onFilterAccount && (
                                            <button
                                                type="button"
                                                className="icon-btn sm-icon"
                                                onClick={() => onFilterAccount(a.id)}
                                                title={`Lihat mutasi ${a.name}`}
                                                aria-label={`Lihat mutasi ${a.name}`}
                                            >
                                                <ListFilter size={14} />
                                            </button>
                                        )}
                                        {onTransfer && data.accounts.length >= 2 && (
                                            <button
                                                type="button"
                                                className="icon-btn sm-icon"
                                                onClick={() => onTransfer(a.id)}
                                                title={`Transfer dari ${a.name}`}
                                                aria-label={`Transfer dari ${a.name}`}
                                            >
                                                <ArrowLeftRight size={14} />
                                            </button>
                                        )}
                                        {onReconcile && (
                                            <button
                                                type="button"
                                                className="icon-btn sm-icon"
                                                onClick={() => onReconcile(a)}
                                                title={`Sesuaikan saldo (Opname) ${a.name}`}
                                                aria-label={`Sesuaikan saldo ${a.name}`}
                                            >
                                                <Scale size={14} />
                                            </button>
                                        )}
                                        {onEdit && (
                                            <button
                                                type="button"
                                                className="icon-btn sm-icon"
                                                onClick={() => onEdit(a)}
                                                title={`Edit ${a.name}`}
                                                aria-label={`Edit ${a.name}`}
                                            >
                                                <Pencil size={14} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    className="wvc-balance-btn"
                                    onClick={() => onFilterAccount?.(a.id)}
                                    title={onFilterAccount ? `Klik untuk filter transaksi ${a.name}` : undefined}
                                >
                                    <span className="wvc-balance">
                                        {displayVal == null ? "Saldo belum diatur" : fmtBalance(displayVal)}
                                    </span>
                                    {assetFlag && gain !== 0 ? (
                                        <small
                                            className={gain > 0 ? "income" : "expense-amt"}
                                            style={{ display: "block", marginTop: 2 }}
                                        >
                                            Imbal hasil {gain > 0 ? "+" : "−"}
                                            {fmtBalance(Math.abs(gain))}
                                        </small>
                                    ) : a.reserved ? (
                                        <small className="muted" style={{ display: "block", marginTop: 2 }}>
                                            Bebas {fmtBalance(a.free_balance ?? 0)} · Amplop {money(a.reserved)}
                                        </small>
                                    ) : null}
                                </button>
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
        </section>
    );
}
