"use client";
import { BalancePrivacyToggle } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, heroAmountClass, money } from "../../lib/domain";
import { AccountsSection } from "../dashboard/AccountsSection";

/** Dompet page: liquid wallets only (assets, savings and bills have their own menus). */
export function WealthView({
    data,
    onEditAccount,
    onReconcileAccount,
    onAddAccount,
    onTransfer,
    onFilterAccount,
    onOpenAssets,
}: {
    data: Data;
    onEditAccount: (a: Account) => void;
    onReconcileAccount: (a: Account) => void;
    onAddAccount: () => void;
    onTransfer: (fromAccId?: string) => void;
    onFilterAccount: (accId: string) => void;
    onOpenAssets: () => void;
}) {
    const { hideBalances, fmtBalance } = usePrivacy();
    const wealth = data.wealth_overview;
    const heroFormatted = wealth ? fmtBalance(wealth.liquid_balance) : "";

    return (
        <div className="stack" style={{ gap: 20 }}>
            {wealth && (
                <section className="hero clean-hero">
                    <div className="clean-hero-main">
                        <div className="hero-balance-col">
                            <div className="hero-eyebrow-row">
                                <p className="hero-eyebrow">Kas Likuid</p>
                                <BalancePrivacyToggle variant="hero" />
                            </div>
                            <h2 className={heroAmountClass(heroFormatted, hideBalances)}>{heroFormatted}</h2>
                        </div>
                        <button type="button" className="hero-safe-pill" onClick={onOpenAssets}>
                            Kekayaan bersih {fmtBalance(wealth.net_worth)} →
                        </button>
                    </div>
                    <div className="hero-cashflow-bar">
                        <div className="hero-cf-item">
                            <span>Uang Bebas</span>
                            <strong className="cf-in">{fmtBalance(wealth.free_liquid_balance)}</strong>
                        </div>
                        <div className="hero-cf-item">
                            <span>Amplop Tabungan</span>
                            <strong>{fmtBalance(wealth.reserved_balance)}</strong>
                        </div>
                        <div className="hero-cf-item">
                            <span>Tagihan Bulan Ini</span>
                            <strong>{money(wealth.unpaid_bills_cycle)}</strong>
                        </div>
                    </div>
                </section>
            )}

            <AccountsSection
                data={data}
                scope="liquid"
                onEdit={onEditAccount}
                onReconcile={onReconcileAccount}
                onTransfer={onTransfer}
                onFilterAccount={onFilterAccount}
                onAdd={onAddAccount}
            />
        </div>
    );
}
