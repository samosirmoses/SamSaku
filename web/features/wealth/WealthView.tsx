"use client";
import { ChevronRight } from "lucide-react";
import type { Account, Data } from "../../lib/domain";
import { PageSummary, RollingMoney, type PageSummaryItem, type SummaryComposition } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { money } from "../../lib/domain";
import { WalletBoard } from "./WalletBoard";
import { liquidParts } from "./walletStats";

const SWATCH = { free: 1, reserved: 2, bills: 3 } as const;
const PART_LABEL = { free: "uang bebas", reserved: "amplop tabungan", bills: "tagihan belum dibayar" } as const;

/**
 * Dompet page: liquid wallets only (assets, savings and bills have their own menus). The summary splits
 * kas likuid into free money, savings envelopes and this cycle's unpaid bills (one composition bar whose
 * segments are the three figures below it), then each wallet gets its own card.
 */
export function WealthView({
    data,
    onEditAccount,
    onReconcileAccount,
    onAddAccount,
    onTransfer,
    onFilterAccount,
    onOpenAssets,
    onOpenPage,
}: {
    data: Data;
    onEditAccount: (a: Account) => void;
    onReconcileAccount: (a: Account) => void;
    onAddAccount: () => void;
    onTransfer: (fromAccId?: string) => void;
    onFilterAccount: (accId: string) => void;
    onOpenAssets: () => void;
    onOpenPage?: (page: "savings" | "bills") => void;
}) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const wealth = data.wealth_overview;
    const parts = wealth ? liquidParts(wealth) : [];
    const composition: SummaryComposition | undefined =
        wealth && !hideBalances && parts.length > 1
            ? {
                  ariaLabel:
                      "Komposisi kas likuid: " + parts.map(p => `${PART_LABEL[p.key]} ${Math.round(p.pct)}%`).join(", "),
                  parts: parts.map(p => ({ key: p.key, pct: p.pct, swatch: SWATCH[p.key] })),
              }
            : undefined;
    const items: PageSummaryItem[] = wealth
        ? [
              {
                  label: "Uang bebas",
                  value: fmtBalance(wealth.free_liquid_balance),
                  swatch: composition ? 1 : undefined,
                  tone: wealth.free_liquid_balance < 0 ? "neg" : undefined,
              },
              {
                  label: "Amplop tabungan",
                  value: fmtBalance(wealth.reserved_balance),
                  swatch: composition ? 2 : undefined,
                  onClick: onOpenPage ? () => onOpenPage("savings") : undefined,
                  linkLabel: `Amplop tabungan ${fmtBalance(wealth.reserved_balance)}, buka Tabungan`,
              },
              {
                  label: "Tagihan bulan ini",
                  value: money(wealth.unpaid_bills_cycle),
                  swatch: composition ? 3 : undefined,
                  onClick: onOpenPage ? () => onOpenPage("bills") : undefined,
                  linkLabel: `Tagihan bulan ini ${money(wealth.unpaid_bills_cycle)}, buka Tagihan`,
              },
          ]
        : [];

    return (
        <div className="stack" style={{ gap: "var(--space-20)" }}>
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
                    composition={composition}
                    items={items}
                />
            )}

            <WalletBoard
                data={data}
                onEdit={onEditAccount}
                onReconcile={onReconcileAccount}
                onTransfer={onTransfer}
                onFilterAccount={onFilterAccount}
                onAdd={onAddAccount}
            />
        </div>
    );
}
