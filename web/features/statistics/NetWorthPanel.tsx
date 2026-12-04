"use client";
import { useState } from "react";
import { Landmark, Plus, RefreshCw, TrendingUp, Wallet } from "lucide-react";
import { BalancePrivacyToggle } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { type Account, type Data, accountKindLabels, isAssetAccount, money, shortDate } from "../../lib/domain";
import { ValuationModal } from "./ValuationModal";

export function NetWorthPanel({
    data,
    onAddAsset,
    onDone,
}: {
    data: Data;
    onAddAsset?: () => void;
    onDone?: (msg?: string) => void;
}) {
    const { fmtBalance } = usePrivacy();
    const wealth = data.wealth_overview;
    const liquidAccounts = data.accounts.filter(a => !isAssetAccount(a));
    const assetAccounts = data.accounts.filter(a => isAssetAccount(a));
    const [valuing, setValuing] = useState<Account | null>(null);

    const totalGain = wealth?.unrealized_gain ?? 0;

    return (
        <div className="stack">
            <section className="stats-kpi-grid">
                <div className="card stats-kpi">
                    <span className="stats-kpi-label" style={{ justifyContent: "space-between", width: "100%" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <Landmark size={16} /> Total Kekayaan Bersih
                        </span>
                        <BalancePrivacyToggle variant="card" />
                    </span>
                    <strong>{fmtBalance(wealth?.net_worth ?? 0)}</strong>
                    <small className="muted">Kas Likuid + Nilai Pasar Aset</small>
                </div>
                <div className="card stats-kpi">
                    <span className="stats-kpi-label">
                        <Wallet size={16} className="income" /> Kas Likuid
                    </span>
                    <strong className="income">{fmtBalance(wealth?.liquid_balance ?? 0)}</strong>
                    <small className="muted">
                        Bebas: {fmtBalance(wealth?.free_liquid_balance ?? 0)} · Amplop:{" "}
                        {money(wealth?.reserved_balance ?? 0)}
                    </small>
                </div>
                <div className="card stats-kpi">
                    <span className="stats-kpi-label">
                        <TrendingUp size={16} /> Aset &amp; Investasi
                    </span>
                    <strong>{fmtBalance(wealth?.asset_balance ?? 0)}</strong>
                    <small className={totalGain > 0 ? "income" : totalGain < 0 ? "expense-amt" : "muted"}>
                        {assetAccounts.length} akun aset
                        {totalGain !== 0
                            ? ` · Imbal hasil ${totalGain > 0 ? "+" : "−"}${fmtBalance(Math.abs(totalGain))}`
                            : ""}
                    </small>
                </div>
            </section>

            <section className="card">
                <div className="section-title">
                    <div>
                        <h2>Komposisi Aset &amp; Investasi</h2>
                        <small className="muted">
                            Penempatan dana dicatat sebagai transfer; perubahan nilai pasar dicatat lewat valuasi tanpa
                            mengotori pengeluaran bulanan.
                        </small>
                    </div>
                    {onAddAsset && (
                        <button type="button" className="btn sm" onClick={onAddAsset}>
                            <Plus size={14} /> Tambah Aset
                        </button>
                    )}
                </div>

                {assetAccounts.length > 0 ? (
                    <div className="flat-list">
                        {assetAccounts.map(a => {
                            const mv = a.market_value ?? a.balance;
                            const gain = a.unrealized_gain ?? 0;
                            return (
                                <div key={a.id} className="flat-row bill-row">
                                    <div className="bill-row-main">
                                        <div className="bill-row-head">
                                            <strong>{a.name}</strong>
                                            <span className="bill-badge neutral">
                                                {accountKindLabels[a.kind || "investment"] || "Aset"}
                                            </span>
                                            {gain !== 0 && (
                                                <span className={"bill-badge " + (gain > 0 ? "completed" : "overdue")}>
                                                    {gain > 0 ? "+" : "−"}
                                                    {fmtBalance(Math.abs(gain))}
                                                </span>
                                            )}
                                        </div>
                                        <div className="bill-row-meta">
                                            <span>
                                                Nilai pasar: <b>{mv != null ? fmtBalance(mv) : "Belum diatur"}</b>
                                            </span>
                                            {a.cost_basis != null && (
                                                <span className="muted">Modal: {fmtBalance(a.cost_basis)}</span>
                                            )}
                                            {a.valuation_date && (
                                                <span className="muted">Valuasi {shortDate(a.valuation_date)}</span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="btns bill-row-actions">
                                        <button type="button" className="btn sm" onClick={() => setValuing(a)}>
                                            <RefreshCw size={13} /> Perbarui Nilai
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="empty">
                        Belum ada akun aset/investasi (Reksadana, Emas, Deposito, atau Aset lain). Buat akun bertipe
                        Investasi/Emas/Deposito di menu Dompet &amp; Kategori untuk mulai melacak Kekayaan Bersih.
                    </p>
                )}
            </section>

            <section className="card">
                <div className="section-title">
                    <h2>Komposisi Dompet Likuid</h2>
                    <Wallet size={18} />
                </div>
                {liquidAccounts.length ? (
                    <div className="flat-list">
                        {liquidAccounts.map(a => (
                            <div key={a.id} className="paper-line">
                                <span>
                                    <strong>{a.name}</strong>
                                    {a.reserved ? (
                                        <small>
                                            Bebas {fmtBalance(a.free_balance ?? 0)} · Amplop {money(a.reserved)}
                                        </small>
                                    ) : null}
                                </span>
                                <strong>{a.balance == null ? "Belum diatur" : fmtBalance(a.balance)}</strong>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="empty">Belum ada dompet likuid.</p>
                )}
            </section>

            {valuing && (
                <ValuationModal
                    account={valuing}
                    onClose={() => setValuing(null)}
                    onDone={msg => onDone?.(msg)}
                />
            )}
        </div>
    );
}
