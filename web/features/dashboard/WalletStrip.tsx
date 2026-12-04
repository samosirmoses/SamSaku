"use client";
import { ArrowLeftRight, ArrowRight, Coins, Landmark, Plus, Smartphone } from "lucide-react";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Data, isAssetAccount } from "../../lib/domain";

export function WalletStrip({
    data,
    onFilterAccount,
    onTransfer,
    onAddAccount,
    onOpenMasters,
}: {
    data: Data;
    onFilterAccount: (accountId: string) => void;
    onTransfer?: (fromAccountId?: string) => void;
    onAddAccount: () => void;
    onOpenMasters: () => void;
}) {
    const { fmtBalance } = usePrivacy();
    const liquidAccounts = data.accounts.filter(a => !isAssetAccount(a));

    return (
        <section className="card wallet-strip-card">
            <div className="section-title compact-title">
                <h2>Dompet Likuid</h2>
                <div className="btns">
                    {onTransfer && data.accounts.length >= 2 && (
                        <button type="button" className="text-btn sm" onClick={() => onTransfer()}>
                            <ArrowLeftRight size={14} /> Transfer
                        </button>
                    )}
                    <button type="button" className="text-btn sm" onClick={onOpenMasters}>
                        Kelola <ArrowRight size={14} />
                    </button>
                </div>
            </div>

            {liquidAccounts.length ? (
                <div className="wallet-strip-row">
                    {liquidAccounts.map(a => {
                        const kindKey =
                            a.kind === "bank" || /bca|bank|mandiri|bri|bni|jago/i.test(a.name)
                                ? "bank"
                                : a.kind === "cash" || /tunai|cash/i.test(a.name)
                                  ? "cash"
                                  : "ewallet";
                        const Icon = kindKey === "bank" ? Landmark : kindKey === "cash" ? Coins : Smartphone;
                        const isDefault = data.settings?.default_account_id === a.id;

                        return (
                            <button
                                key={a.id}
                                type="button"
                                className="wallet-strip-pill"
                                onClick={() => onFilterAccount(a.id)}
                                title={`Filter transaksi ${a.name}`}
                            >
                                <span className={`wvc-icon sm ${kindKey}`}>
                                    <Icon size={14} />
                                </span>
                                <span className="wsp-meta">
                                    <span className="wsp-name">
                                        {a.name}
                                        {isDefault && <em className="wvc-default-tag">Utama</em>}
                                    </span>
                                    <strong className="wsp-bal">
                                        {a.balance == null ? "Belum diatur" : fmtBalance(a.balance)}
                                    </strong>
                                </span>
                            </button>
                        );
                    })}
                </div>
            ) : (
                <button type="button" className="btn primary sm" onClick={onAddAccount}>
                    <Plus size={14} /> Tambah dompet pertama
                </button>
            )}
        </section>
    );
}
