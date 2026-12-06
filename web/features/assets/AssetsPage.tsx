"use client";
import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, RefreshCw, TrendingUp } from "lucide-react";
import { BalancePrivacyToggle, WalletIcon } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, accountKindLabels, isAssetAccount, shortDate } from "../../lib/domain";
import { ValuationModal } from "../statistics/ValuationModal";

/** Aset & Investasi: dedicated page with explicit Buy / Sell / Update-value actions per asset. */
export function AssetsPage({
    data,
    onBuy,
    onSell,
    onAddAsset,
    onEditAccount,
    onDone,
}: {
    data: Data;
    onBuy: (asset?: Account) => void;
    onSell: (asset: Account) => void;
    onAddAsset: () => void;
    onEditAccount: (a: Account) => void;
    onDone: (msg?: string) => void;
}) {
    const { fmtBalance } = usePrivacy();
    const [valuing, setValuing] = useState<Account | null>(null);
    const wealth = data.wealth_overview;
    const assets = data.accounts.filter(a => isAssetAccount(a));
    const gain = wealth?.unrealized_gain ?? 0;
    const cost = wealth?.asset_cost_basis ?? 0;
    const gainPct = cost > 0 ? Math.round((gain * 1000) / cost) / 10 : 0;
    const sharePct = wealth && wealth.net_worth > 0 ? Math.round((100 * wealth.asset_balance) / wealth.net_worth) : 0;

    return (
        <div className="stack" style={{ gap: 20 }}>
            <section className="hero clean-hero">
                <div className="clean-hero-main">
                    <div className="hero-balance-col">
                        <div className="hero-eyebrow-row">
                            <p className="hero-eyebrow">Nilai Aset &amp; Investasi</p>
                            <BalancePrivacyToggle variant="hero" />
                        </div>
                        <h2>{fmtBalance(wealth?.asset_balance ?? 0)}</h2>
                    </div>
                    <button type="button" className="hero-safe-pill" onClick={() => onBuy()}>
                        <Plus size={14} /> Beli / Top-up
                    </button>
                </div>
                <div className="hero-cashflow-bar">
                    <div className="hero-cf-item">
                        <span>Modal Ditempatkan</span>
                        <strong>{fmtBalance(cost)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Imbal Hasil</span>
                        <strong className={gain >= 0 ? "cf-in" : "cf-out"}>
                            {gain >= 0 ? "+" : "−"}
                            {fmtBalance(Math.abs(gain))} {cost > 0 ? `(${gainPct}%)` : ""}
                        </strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Porsi Kekayaan</span>
                        <strong>{sharePct}%</strong>
                    </div>
                </div>
            </section>

            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Portofolio</h2>
                        <small className="muted">
                            Beli dan jual dicatat sebagai transfer dari/ke kas, jadi tidak mengotori pengeluaran bulanan.
                            Perubahan harga dicatat lewat Update Nilai.
                        </small>
                    </div>
                    <button type="button" className="btn sm" onClick={onAddAsset}>
                        <Plus size={14} /> Aset baru
                    </button>
                </div>

                {assets.length ? (
                    <div className="flat-list">
                        {assets.map(a => {
                            const mv = a.market_value ?? a.balance ?? 0;
                            const g = a.unrealized_gain ?? 0;
                            return (
                                <div key={a.id} className="flat-row asset-row">
                                    <div className="asset-row-head">
                                        <WalletIcon kind={a.kind} name={a.name} badge />
                                        <div className="asset-row-copy">
                                            <strong>{a.name}</strong>
                                            <small className="muted">
                                                {accountKindLabels[a.kind || "investment"] || "Aset"}
                                                {a.cost_basis != null ? ` · Modal ${fmtBalance(a.cost_basis)}` : ""}
                                                {a.valuation_date ? ` · Nilai per ${shortDate(a.valuation_date)}` : ""}
                                            </small>
                                        </div>
                                        <div className="asset-row-value">
                                            <strong>{fmtBalance(mv)}</strong>
                                            {g !== 0 && (
                                                <small className={g > 0 ? "income" : "expense-amt"}>
                                                    {g > 0 ? "+" : "−"}
                                                    {fmtBalance(Math.abs(g))}
                                                </small>
                                            )}
                                        </div>
                                    </div>
                                    <div className="btns asset-row-actions">
                                        <button type="button" className="btn sm primary" onClick={() => onBuy(a)}>
                                            <ArrowDownLeft size={13} /> Beli
                                        </button>
                                        <button type="button" className="btn sm" onClick={() => onSell(a)}>
                                            <ArrowUpRight size={13} /> Jual / Tarik
                                        </button>
                                        <button type="button" className="btn sm" onClick={() => setValuing(a)}>
                                            <RefreshCw size={13} /> Update nilai
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-btn sm-icon"
                                            aria-label={`Ubah ${a.name}`}
                                            onClick={() => onEditAccount(a)}
                                        >
                                            <Pencil size={14} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="empty-hint-box">
                        <TrendingUp size={22} />
                        <p className="empty" style={{ margin: 0 }}>
                            Belum ada aset. Tambahkan reksa dana, emas, saham, atau deposito, lalu catat pembelian
                            dengan tombol Beli agar kekayaan bersih terlacak.
                        </p>
                        <button type="button" className="btn primary sm" onClick={onAddAsset}>
                            <Plus size={14} /> Tambah aset pertama
                        </button>
                    </div>
                )}
            </section>

            {valuing && <ValuationModal account={valuing} onClose={() => setValuing(null)} onDone={onDone} />}
        </div>
    );
}
