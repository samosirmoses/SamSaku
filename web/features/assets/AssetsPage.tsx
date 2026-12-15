"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { EmptyState, PageSummary, RollingMoney } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, type Transaction, isAssetAccount } from "../../lib/domain";
import { MASKED_FULL } from "../../lib/privacy";
import { AssetActionsSheet } from "./AssetActionsSheet";
import { AssetAllocation } from "./AssetAllocation";
import { AssetCard } from "./AssetCard";
import { AssetHistorySheet } from "./AssetHistorySheet";
import { ValuationModal } from "./ValuationModal";

export type AssetsPageProps = {
    data: Data;
    onBuy: (asset?: Account) => void;
    onSell: (asset: Account) => void;
    onAddAsset: () => void;
    onEditAccount: (a: Account) => void;
    onDone: (msg?: string) => void;
    onOpenTx?: (t: Transaction) => void;
};

/** Aset & Investasi: kisi kartu 2 kolom dengan aksi `⋯`, `%` imbal hasil, lencana valuasi, dan riwayat mutasi. */
export function AssetsPage({
    data,
    onBuy,
    onSell,
    onAddAsset,
    onEditAccount,
    onDone,
    onOpenTx,
}: AssetsPageProps) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const [valuing, setValuing] = useState<Account | null>(null);
    const [actionFor, setActionFor] = useState<Account | null>(null);
    const [historyFor, setHistoryFor] = useState<Account | null>(null);
    const wealth = data.wealth_overview;
    const assets = data.accounts.filter(a => isAssetAccount(a));
    const gain = wealth?.unrealized_gain ?? 0;
    const cost = wealth?.asset_cost_basis ?? 0;
    const gainPct = cost > 0 ? Math.round((gain * 1000) / cost) / 10 : 0;
    const sharePct = wealth && wealth.net_worth > 0 ? Math.round((100 * wealth.asset_balance) / wealth.net_worth) : 0;

    return (
        <div className="stack" style={{ gap: "var(--space-20)" }}>
            <PageSummary
                label="Nilai aset & investasi"
                privacy
                amount={<RollingMoney value={wealth?.asset_balance ?? 0} scope="balance" intro="assets" />}
                action={
                    <button type="button" className="btn sm" onClick={() => onBuy()}>
                        <Plus size={14} /> Beli / Top-up
                    </button>
                }
                items={[
                    { label: "Modal ditempatkan", value: fmtBalance(cost) },
                    hideBalances
                        ? { label: "Imbal hasil", value: MASKED_FULL }
                        : {
                              label: "Imbal hasil",
                              tone: gain > 0 ? "pos" : gain < 0 ? "neg" : undefined,
                              value: `${gain >= 0 ? "+" : "−"}${fmtBalance(Math.abs(gain))}${cost > 0 ? ` (${String(gainPct).replace(".", ",")}%)` : ""}`,
                          },
                    { label: "Porsi kekayaan", value: hideBalances ? "••%" : `${sharePct}%` },
                ]}
            />

            <AssetAllocation assets={assets} />

            <section className="asset-board" aria-labelledby="asset-board-title">
                <div className="section-title page-section-head">
                    <div>
                        <h2 id="asset-board-title">Portofolio</h2>
                        <small className="muted">
                            {assets.length ? (
                                <>
                                    {assets.length} aset
                                    <span className="hint-wide"> · ketuk kartu untuk riwayat mutasi</span>
                                </>
                            ) : (
                                "Beli dan jual dicatat sebagai transfer, nilai pasar diperbarui lewat Update nilai"
                            )}
                        </small>
                    </div>
                    <button type="button" className="btn primary sm" onClick={onAddAsset}>
                        <Plus size={14} aria-hidden="true" /> Aset baru
                    </button>
                </div>

                {assets.length ? (
                    <div className="asset-grid">
                        {assets.map((a, i) => (
                            <AssetCard
                                key={a.id}
                                account={a}
                                index={i}
                                onOpen={() => setHistoryFor(a)}
                                onMore={() => setActionFor(a)}
                            />
                        ))}
                        {assets.length % 2 === 1 && (
                            <button type="button" className="add-tile" onClick={onAddAsset}>
                                <span className="cat-squircle" aria-hidden="true">
                                    <Plus size={18} />
                                </span>
                                <strong>Tambah aset</strong>
                                <small>Reksa dana, emas, saham, atau deposito</small>
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="card">
                        <EmptyState
                            art="chart"
                            title="Belum ada aset"
                            description="Tambahkan reksa dana, emas, saham, atau deposito, lalu catat pembelian dengan tombol Beli agar kekayaan bersih terlacak."
                            actionLabel="Tambah aset pertama"
                            onAction={onAddAsset}
                        />
                    </div>
                )}
            </section>

            {actionFor && (
                <AssetActionsSheet
                    account={actionFor}
                    onClose={() => setActionFor(null)}
                    onBuy={() => onBuy(actionFor)}
                    onSell={() => onSell(actionFor)}
                    onValue={() => setValuing(actionFor)}
                    onHistory={() => setHistoryFor(actionFor)}
                    onEdit={() => onEditAccount(actionFor)}
                />
            )}

            {historyFor && (
                <AssetHistorySheet
                    asset={historyFor}
                    accounts={data.accounts}
                    onClose={() => setHistoryFor(null)}
                    onUpdateValuation={() => setValuing(historyFor)}
                    onOpenTx={onOpenTx}
                />
            )}

            {valuing && <ValuationModal account={valuing} onClose={() => setValuing(null)} onDone={onDone} />}
        </div>
    );
}
