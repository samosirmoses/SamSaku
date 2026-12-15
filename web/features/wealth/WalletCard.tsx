"use client";
import { MoreHorizontal } from "lucide-react";
import type { CSSProperties } from "react";
import { WalletIcon } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, accountKindLabels, compactMoney, maskAccountNumber } from "../../lib/domain";
import { resolveWalletBrand } from "../../lib/iconCatalog";
import type { WalletFlow } from "./walletStats";

/**
 * Satu dompet sebagai kartu: kode dompet, nama dan keterangan, saldo besar, bar porsinya terhadap kas likuid
 * (bagian amplop tabungan diberi warna emas), lalu uang masuk dan keluar siklus ini. Mengetuk kartu membuka
 * mutasinya; tombol `⋯` membuka sheet aksi (Transfer, Sesuaikan saldo, Ubah).
 */
export function WalletCard({
    account,
    index,
    isDefault,
    share,
    flow,
    periodLabel,
    onOpen,
    onMore,
}: {
    account: Account;
    index: number;
    isDefault: boolean;
    /** Porsi saldo terhadap total kas likuid, 0–100. */
    share: number;
    flow?: WalletFlow;
    periodLabel: string;
    onOpen?: () => void;
    onMore?: () => void;
}) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const brand = resolveWalletBrand(account.name, account.kind);
    const balance = account.balance;
    const reserved = Math.max(0, account.reserved || 0);
    const reservedShare = balance && balance > 0 ? share * Math.min(1, reserved / balance) : 0;
    const kindLabel = accountKindLabels[account.kind || ""] || "Dompet";
    const sameAsName = kindLabel.toLowerCase() === account.name.trim().toLowerCase();
    const meta = [isDefault ? "Utama" : "", sameAsName ? "" : kindLabel, account.account_number ? maskAccountNumber(account.account_number) : ""]
        .filter(Boolean)
        .join(" · ");
    const style = {
        "--i": index,
        "--wallet-fg": brand.fg,
        "--wallet-dark-fg": brand.darkFg,
    } as CSSProperties;
    const shareText = hideBalances ? "Porsi disembunyikan" : `${share < 1 && share > 0 ? "<1" : Math.round(share)}% kas likuid`;

    return (
        <article className={"card wallet-card" + (isDefault ? " is-default" : "")} style={style}>
            <button
                type="button"
                className="wallet-card-main"
                onClick={onOpen}
                disabled={!onOpen}
                aria-label={onOpen ? `Lihat mutasi ${account.name}` : undefined}
            >
                <span className="wallet-card-head">
                    <WalletIcon kind={account.kind} name={account.name} badge />
                    <span className="wallet-card-title">
                        <strong>{account.name}</strong>
                        <small>{meta}</small>
                    </span>
                </span>

                <span className="wallet-card-balance">{balance == null ? "Belum diatur" : fmtBalance(balance)}</span>

                <span
                    className={"wallet-share" + (hideBalances ? " is-hidden" : "")}
                    role="img"
                    aria-label={
                        hideBalances
                            ? "Porsi kas disembunyikan"
                            : `${Math.round(share)}% dari kas likuid${reserved > 0 ? `, termasuk amplop tabungan` : ""}`
                    }
                >
                    <span className="wallet-share-free" style={{ width: `${Math.max(0, share - reservedShare)}%` }} />
                    {reservedShare > 0 && <span className="wallet-share-reserved" style={{ width: `${reservedShare}%` }} />}
                </span>
                <span className="wallet-card-caption">
                    <span>{shareText}</span>
                    {reserved > 0 && (
                        <span className="wallet-card-envelope">
                            <i aria-hidden="true" />
                            {hideBalances ? "Amplop •••" : `Amplop ${compactMoney(reserved)}`}
                        </span>
                    )}
                </span>

                <span className="wallet-card-flow">
                    {flow && flow.count > 0 ? (
                        <>
                            <span>
                                <small>Masuk {periodLabel}</small>
                                <b>{flow.inflow > 0 ? "+" : ""}{compactMoney(flow.inflow)}</b>
                            </span>
                            <span>
                                <small>Keluar {periodLabel}</small>
                                <b>{flow.outflow > 0 ? "−" : ""}{compactMoney(flow.outflow)}</b>
                            </span>
                        </>
                    ) : (
                        <small className="wallet-card-quiet">Belum ada mutasi {periodLabel}</small>
                    )}
                </span>
            </button>
            {onMore && (
                <button
                    type="button"
                    className="icon-btn wallet-card-more"
                    onClick={onMore}
                    aria-label={`Aksi untuk ${account.name}`}
                    title={`Aksi untuk ${account.name}`}
                >
                    <MoreHorizontal size={17} />
                </button>
            )}
        </article>
    );
}
