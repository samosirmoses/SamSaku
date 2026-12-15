"use client";
import { MoreHorizontal } from "lucide-react";
import type { CSSProperties } from "react";
import { WalletIcon } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, accountKindLabels, shortDate, today } from "../../lib/domain";
import { MASKED_FULL } from "../../lib/privacy";

function daysSinceIso(dateIso: string, todayIso: string): number {
    const a = Date.parse(`${dateIso.slice(0, 10)}T00:00:00Z`);
    const b = Date.parse(`${todayIso.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(a) || Number.isNaN(b)) return 0;
    return Math.floor((b - a) / 86_400_000);
}

export function getAssetStaleBadge(account: Account, todayIso = today()): string | null {
    const mv = account.market_value ?? account.balance ?? 0;
    const cost = account.cost_basis ?? 0;
    if (!account.valuation_date) {
        return mv > 0 || cost > 0 ? "Belum divaluasi" : null;
    }
    return daysSinceIso(account.valuation_date, todayIso) > 30 ? "Valuasi >30 hr" : null;
}

/** Kartu satu aset di kisi 2 kolom portofolio. Ketuk kartu untuk riwayat; `⋯` untuk menu aksi. */
export function AssetCard({
    account,
    index,
    onOpen,
    onMore,
}: {
    account: Account;
    index: number;
    onOpen: () => void;
    onMore: () => void;
}) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const mv = account.market_value ?? account.balance ?? 0;
    const cost = account.cost_basis ?? 0;
    const gain = account.unrealized_gain ?? 0;
    const gainPct = cost > 0 ? Math.round((gain * 1000) / cost) / 10 : null;
    const staleLabel = getAssetStaleBadge(account);

    const kindLabel = accountKindLabels[account.kind || "investment"] || "Aset";
    const meta = [
        kindLabel,
        account.cost_basis != null ? `Modal ${fmtBalance(account.cost_basis)}` : "",
        account.valuation_date ? `Per ${shortDate(account.valuation_date)}` : "",
    ]
        .filter(Boolean)
        .join(" · ");

    const pctSuffix = gainPct !== null ? ` (${String(gainPct).replace(".", ",")}%)` : "";

    return (
        <article className="card asset-card" style={{ "--i": index } as CSSProperties}>
            <button
                type="button"
                className="asset-card-main"
                onClick={onOpen}
                aria-label={`Lihat riwayat ${account.name}`}
            >
                <span className="asset-card-head">
                    <WalletIcon kind={account.kind} name={account.name} badge />
                    <span className="asset-card-title">
                        <strong>{account.name}</strong>
                        <small>{meta}</small>
                    </span>
                </span>

                <span className="asset-card-balance">{fmtBalance(mv)}</span>

                <span className="asset-card-meta">
                    {hideBalances ? (
                        <span className="asset-card-gain muted">
                            {gain !== 0 || gainPct !== null ? MASKED_FULL : "Belum ada imbal hasil"}
                        </span>
                    ) : gain !== 0 ? (
                        <span className={`asset-card-gain ${gain > 0 ? "income" : "expense-amt"}`}>
                            {gain > 0 ? "+" : "−"}
                            {fmtBalance(Math.abs(gain))}
                            {pctSuffix}
                        </span>
                    ) : (
                        <span className="asset-card-gain muted">
                            {gainPct !== null ? "0%" : "Belum ada imbal hasil"}
                        </span>
                    )}
                    {staleLabel && <span className="asset-stale-badge">{staleLabel}</span>}
                </span>
            </button>

            <button
                type="button"
                className="icon-btn asset-card-more"
                onClick={onMore}
                aria-label={`Aksi untuk ${account.name}`}
                title={`Aksi untuk ${account.name}`}
            >
                <MoreHorizontal size={17} />
            </button>
        </article>
    );
}
