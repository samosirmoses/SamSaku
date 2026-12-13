"use client";
import { ChevronRight } from "lucide-react";
import type { Account, Data } from "../../lib/domain";
import { PageSummary, RollingMoney } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { money } from "../../lib/domain";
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
    const { fmtBalance } = usePrivacy();
    const wealth = data.wealth_overview;

    return (
        <div className="stack" style={{ gap: 20 }}>
            {wealth && (
                <PageSummary
                    label="Kas likuid"
                    privacy
                    amount={<RollingMoney value={wealth.liquid_balance} scope="balance" intro="wallets" />}
                    action={
                        <button type="button" className="text-btn" onClick={onOpenAssets}>
                            Kekayaan bersih {fmtBalance(wealth.net_worth)} <ChevronRight size={15} aria-hidden="true" />
                        </button>
                    }
                    items={[
                        { label: "Uang bebas", value: fmtBalance(wealth.free_liquid_balance) },
                        { label: "Amplop tabungan", value: money(wealth.reserved_balance) },
                        { label: "Tagihan bulan ini", value: money(wealth.unpaid_bills_cycle) },
                    ]}
                />
            )}

            <AccountsSection
                data={data}
                scope="liquid"
                showTotals={!wealth}
                onEdit={onEditAccount}
                onReconcile={onReconcileAccount}
                onTransfer={onTransfer}
                onFilterAccount={onFilterAccount}
                onAdd={onAddAccount}
            />
        </div>
    );
}
