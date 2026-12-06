"use client";
import { CalendarClock, Target, Wallet } from "lucide-react";
import type { WealthTab } from "../../components/layout/navigation";
import { BalancePrivacyToggle } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, money } from "../../lib/domain";
import { BillsPanel } from "../budgets/BillsPanel";
import { GoalsPanel } from "../budgets/GoalsPanel";
import { AccountsSection } from "../dashboard/AccountsSection";

export function WealthView({
    data,
    tab,
    setTab,
    onEditAccount,
    onReconcileAccount,
    onAddAccount,
    onAddAsset,
    onTransfer,
    onFilterAccount,
    onDone,
}: {
    data: Data;
    tab: WealthTab;
    setTab: (next: WealthTab) => void;
    onEditAccount: (a: Account) => void;
    onReconcileAccount: (a: Account) => void;
    onAddAccount: () => void;
    onAddAsset: () => void;
    onTransfer: (fromAccId?: string) => void;
    onFilterAccount: (accId: string) => void;
    onDone: (msg?: string) => void;
}) {
    const { fmtBalance } = usePrivacy();
    const wealth = data.wealth_overview;
    const dueBillsCount = (data.recurring_bills || []).filter(
        b => b.active && (b.status === "overdue" || b.status === "due_soon")
    ).length;

    return (
        <div className="stack" style={{ gap: 20 }}>
            {wealth && (
                <section className="hero clean-hero">
                    <div className="clean-hero-main">
                        <div className="hero-balance-col">
                            <div className="hero-eyebrow-row">
                                <p className="hero-eyebrow">Kekayaan Bersih</p>
                                <BalancePrivacyToggle variant="hero" />
                            </div>
                            <h2>{fmtBalance(wealth.net_worth)}</h2>
                        </div>
                        <button type="button" className="hero-safe-pill" onClick={onAddAsset}>
                            + Aset / Investasi
                        </button>
                    </div>
                    <div className="hero-cashflow-bar">
                        <div className="hero-cf-item">
                            <span>Kas Likuid</span>
                            <strong>{fmtBalance(wealth.liquid_balance)}</strong>
                        </div>
                        <div className="hero-cf-item">
                            <span>Aset &amp; Investasi</span>
                            <strong className="cf-in">{fmtBalance(wealth.asset_balance)}</strong>
                        </div>
                        <div className="hero-cf-item">
                            <span>Amplop &amp; Tagihan</span>
                            <strong>{money(wealth.reserved_balance + wealth.unpaid_bills_cycle)}</strong>
                        </div>
                    </div>
                </section>
            )}

            <div className="subtab-bar" role="tablist" aria-label="Posisi Dompet dan Rencana">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "wallets"}
                    className={tab === "wallets" ? "active" : ""}
                    onClick={() => setTab("wallets")}
                >
                    <Wallet size={15} /> Dompet &amp; Aset
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "goals"}
                    className={tab === "goals" ? "active" : ""}
                    onClick={() => setTab("goals")}
                >
                    <Target size={15} /> Target Tabungan
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "bills"}
                    className={tab === "bills" ? "active" : ""}
                    onClick={() => setTab("bills")}
                >
                    <CalendarClock size={15} /> Tagihan Rutin
                    {dueBillsCount > 0 && <span className="subtab-pill">{dueBillsCount}</span>}
                </button>
            </div>

            {tab === "wallets" && (
                <AccountsSection
                    data={data}
                    onEdit={onEditAccount}
                    onReconcile={onReconcileAccount}
                    onTransfer={onTransfer}
                    onFilterAccount={onFilterAccount}
                    onAdd={onAddAccount}
                />
            )}

            {tab === "goals" && <GoalsPanel data={data} onDone={onDone} />}

            {tab === "bills" && <BillsPanel data={data} onDone={onDone} />}
        </div>
    );
}
