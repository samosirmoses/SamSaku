"use client";
import { type CSSProperties, useState } from "react";
import { Group } from "@visx/group";
import { Pie } from "@visx/shape";
import { CHART_OTHER, CHART_SERIES } from "../../components/charts/chartKit";
import { usePrivacy } from "../../hooks/usePrivacy";
import type { Account } from "../../lib/domain";

const SIZE = 148;
const MAX_SLICES = CHART_SERIES.length;

type Slice = { key: string; label: string; value: number; color: string };

/** Potong aset per nilai pasar. Warna ikut urutan aset (bukan peringkat); lebih dari 5 aset → 4 terbesar + Lainnya. */
export function buildAllocation(assets: Account[]): Slice[] {
    const rows = assets
        .map((a, order) => ({ a, order, value: Math.max(0, a.market_value ?? a.balance ?? 0) }))
        .filter(r => r.value > 0);
    if (rows.length <= MAX_SLICES) {
        return rows.map((r, i) => ({ key: r.a.id, label: r.a.name, value: r.value, color: CHART_SERIES[i] }));
    }
    const keep = new Set([...rows].sort((p, q) => q.value - p.value).slice(0, MAX_SLICES - 1).map(r => r.a.id));
    const kept = rows.filter(r => keep.has(r.a.id));
    const rest = rows.filter(r => !keep.has(r.a.id));
    return [
        ...kept.map((r, i) => ({ key: r.a.id, label: r.a.name, value: r.value, color: CHART_SERIES[i] })),
        { key: "other", label: `Lainnya (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0), color: CHART_OTHER },
    ];
}

/** Cincin sebaran aset (visx Pie) dengan legenda yang bisa diketuk untuk menyorot satu potong. */
export function AssetAllocation({ assets }: { assets: Account[] }) {
    const { fmtBalance, hideBalances } = usePrivacy();
    const [activeKey, setActiveKey] = useState<string | null>(null);
    const slices = buildAllocation(assets);
    if (slices.length < 2) return null;
    const total = slices.reduce((s, it) => s + it.value, 0);
    const pct = (v: number) => Math.round((100 * v) / Math.max(1, total));
    const active = slices.find(it => it.key === activeKey) ?? null;
    const r = SIZE / 2;

    return (
        <section className="card asset-alloc">
            <div className="section-title">
                <div>
                    <h2>Sebaran aset</h2>
                    <small className="muted">Porsi tiap aset dari nilai pasar portofolio.</small>
                </div>
            </div>
            <div className="asset-alloc-body">
                <figure className="asset-alloc-ring">
                    <svg width={SIZE} height={SIZE} role="img" aria-label="Cincin sebaran aset">
                        <Group top={r} left={r}>
                            <Pie data={slices} pieValue={d => d.value} outerRadius={r - 2} innerRadius={r - 20} padAngle={0.02} cornerRadius={3} pieSort={null}>
                                {pie =>
                                    pie.arcs.map((arc, i) => (
                                        <path
                                            key={arc.data.key}
                                            d={pie.path(arc) || ""}
                                            fill={arc.data.color}
                                            style={{ "--i": i } as CSSProperties}
                                            className={`asset-alloc-arc${active && active.key !== arc.data.key ? " is-dim" : ""}`}
                                            onPointerEnter={e => e.pointerType === "mouse" && setActiveKey(arc.data.key)}
                                            onPointerLeave={e => e.pointerType === "mouse" && setActiveKey(null)}
                                            onClick={() => setActiveKey(k => (k === arc.data.key ? null : arc.data.key))}
                                        />
                                    ))
                                }
                            </Pie>
                        </Group>
                    </svg>
                    <figcaption>
                        <strong>{active ? (hideBalances ? "••%" : `${pct(active.value)}%`) : slices.length}</strong>
                        <small>{active ? active.label : "aset"}</small>
                    </figcaption>
                </figure>
                <ul className="asset-alloc-legend">
                    {slices.map(it => (
                        <li key={it.key}>
                            <button
                                type="button"
                                className={`asset-alloc-row${active?.key === it.key ? " is-active" : ""}`}
                                aria-pressed={active?.key === it.key}
                                onClick={() => setActiveKey(k => (k === it.key ? null : it.key))}
                            >
                                <span className="chart-legend-swatch" style={{ background: it.color }} aria-hidden="true" />
                                <span className="asset-alloc-name">{it.label}</span>
                                <span className="asset-alloc-pct">{hideBalances ? "••%" : `${pct(it.value)}%`}</span>
                                <small className="asset-alloc-value">{fmtBalance(it.value)}</small>
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
