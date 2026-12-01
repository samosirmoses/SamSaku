"use client";
import { Landmark, TrendingUp, Wallet } from "lucide-react";
import { type Data, isAssetAccount, money } from "../../lib/domain";

export function NetWorthPanel({ data }: { data: Data }) {
    const wealth = data.wealth_overview;
    const liquidAccounts = data.accounts.filter(a => !isAssetAccount(a));
    const assetAccounts = data.accounts.filter(a => isAssetAccount(a));

    return (
        <div className="stack">
            <section className="stats-kpi-grid">
                <div className="card stats-kpi">
                    <span className="stats-kpi-label">
                        <Landmark size={16} /> Total Kekayaan Bersih
                    </span>
                    <strong>{money(wealth?.net_worth ?? 0)}</strong>
                    <small className="muted">Kas Likuid + Aset &amp; Investasi</small>
                </div>
                <div className="card stats-kpi">
                    <span className="stats-kpi-label">
                        <Wallet size={16} className="income" /> Kas Likuid
                    </span>
                    <strong className="income">{money(wealth?.liquid_balance ?? 0)}</strong>
                    <small className="muted">
                        Bebas: {money(wealth?.free_liquid_balance ?? 0)} · Amplop:{" "}
                        {money(wealth?.reserved_balance ?? 0)}
                    </small>
                </div>
                <div className="card stats-kpi">
                    <span className="stats-kpi-label">
                        <TrendingUp size={16} /> Aset &amp; Investasi
                    </span>
                    <strong>{money(wealth?.asset_balance ?? 0)}</strong>
                    <small className="muted">{assetAccounts.length} akun aset terdaftar</small>
                </div>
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
                                            Bebas {money(a.free_balance ?? 0)} · Amplop {money(a.reserved)}
                                        </small>
                                    ) : null}
                                </span>
                                <strong>{a.balance == null ? "Belum diatur" : money(a.balance)}</strong>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="empty">Belum ada dompet likuid.</p>
                )}
            </section>
        </div>
    );
}
