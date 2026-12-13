"use client";
import type { CSSProperties } from "react";
import type { Account } from "../../lib/domain";
import { resolveWalletBrand } from "../../lib/iconCatalog";

/**
 * Sebaran kas likuid per dompet: satu bar bertumpuk berwarna kode dompet (sama dengan lencananya di baris),
 * lalu keterangan tiga dompet terbesar. Hanya proporsi, tanpa nominal; disembunyikan di mode privasi.
 */
export function WalletMix({ accounts }: { accounts: Account[] }) {
    const parts = accounts
        .filter(a => (a.balance ?? 0) > 0)
        .map(a => ({ account: a, value: a.balance ?? 0 }))
        .sort((x, y) => y.value - x.value);
    const total = parts.reduce((s, p) => s + p.value, 0);
    if (parts.length < 2 || total <= 0) return null;
    const rows = parts.map(p => {
        const brand = resolveWalletBrand(p.account.name, p.account.kind);
        return {
            id: p.account.id,
            name: p.account.name,
            pct: (100 * p.value) / total,
            style: { "--wallet-fg": brand.fg, "--wallet-dark-fg": brand.darkFg } as CSSProperties,
        };
    });
    const label = rows.map(r => `${r.name} ${Math.round(r.pct)}%`).join(", ");
    const legend = rows.slice(0, 3);
    const restPct = rows.slice(3).reduce((s, r) => s + r.pct, 0);

    return (
        <div className="wallet-mix">
            <div className="wallet-mix-bar" role="img" aria-label={`Sebaran kas: ${label}`}>
                {rows.map(r => (
                    <span key={r.id} className="wallet-mix-seg" style={{ ...r.style, width: `${r.pct}%` }} />
                ))}
            </div>
            <ul className="wallet-mix-legend" aria-hidden="true">
                {legend.map(r => (
                    <li key={r.id} style={r.style}>
                        <i className="wallet-mix-dot" />
                        <span className="wallet-mix-name">{r.name}</span> {Math.round(r.pct)}%
                    </li>
                ))}
                {restPct >= 0.5 && <li>Lainnya {Math.round(restPct)}%</li>}
            </ul>
        </div>
    );
}
