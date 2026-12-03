"use client";
import { useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp, PieChart, Table as TableIcon } from "lucide-react";
import { EmptyState } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { groupTopDonutSlices, partitionDonutItems } from "../../lib/charts";

const PALETTE = ["#0ea5e9", "#2563eb", "#d97706", "#7c3aed", "#15803d", "#64748b"];

export function DonutChart({
    items,
    total,
    kind,
    onSelectCategory,
}: {
    items: { name: string; amount: number }[];
    total: number;
    kind: "expense" | "income";
    onSelectCategory?: (name: string) => void;
}) {
    const { fmt, fmtCompact } = usePrivacy();
    const [activeIdx, setActiveIdx] = useState<number | null>(null);
    const [viewMode, setViewMode] = useState<"chart" | "table">("chart");
    const [othersExpanded, setOthersExpanded] = useState(false);

    const { positive, credits, positiveTotal } = partitionDonutItems(items);
    const { slices, others } = groupTopDonutSlices(positive, 5);

    if (!positive.length && !credits.length) {
        return (
            <EmptyState
                compact
                icon={<PieChart size={20} />}
                title={`Belum ada ${kind === "expense" ? "pengeluaran" : "pemasukan"} di siklus ini`}
                description="Distribusi kategori akan muncul otomatis setelah Anda mencatat transaksi pertama pada periode ini."
            />
        );
    }

    const r = 68;
    const c = 2 * Math.PI * r;
    let offset = 0;
    const focused = activeIdx !== null && slices[activeIdx] ? slices[activeIdx] : null;
    const safeDenom = positiveTotal > 0 ? positiveTotal : 1;
    const sortedAll = [...positive].sort((a, b) => b.amount - a.amount);

    return (
        <div className="donut-wrapper">
            <div className="donut-view-bar">
                <small className="muted">
                    {others.length > 0 && viewMode === "chart"
                        ? `5 kategori terbesar + ${others.length} lainnya`
                        : `${positive.length} kategori`}
                </small>
                <div className="segmented-pills" role="tablist" aria-label="Tampilan proporsi kategori">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === "chart"}
                        className={viewMode === "chart" ? "active" : ""}
                        onClick={() => setViewMode("chart")}
                    >
                        <PieChart size={13} /> Grafik
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === "table"}
                        className={viewMode === "table" ? "active" : ""}
                        onClick={() => setViewMode("table")}
                    >
                        <TableIcon size={13} /> Tabel
                    </button>
                </div>
            </div>

            {viewMode === "table" ? (
                <div className="donut-table-wrap">
                    <table className="donut-table">
                        <thead>
                            <tr>
                                <th>Kategori</th>
                                <th className="num">Porsi</th>
                                <th className="num">Nominal</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedAll.map((item, i) => {
                                const pct = Math.round((100 * item.amount) / safeDenom);
                                const color = PALETTE[Math.min(i, PALETTE.length - 1)];
                                return (
                                    <tr
                                        key={item.name}
                                        className={onSelectCategory ? "clickable" : ""}
                                        onClick={() => onSelectCategory?.(item.name)}
                                    >
                                        <td>
                                            <span className="donut-name-wrap">
                                                <span className="donut-swatch" style={{ backgroundColor: color }} />
                                                <span>{item.name}</span>
                                            </span>
                                        </td>
                                        <td className="num muted">{pct}%</td>
                                        <td className="num">
                                            <strong>{fmt(item.amount)}</strong>
                                        </td>
                                    </tr>
                                );
                            })}
                            {credits.map(item => (
                                <tr
                                    key={`cr-${item.name}`}
                                    className={onSelectCategory ? "clickable" : ""}
                                    onClick={() => onSelectCategory?.(item.name)}
                                >
                                    <td>
                                        <span className="donut-name-wrap">
                                            <span className="donut-swatch" style={{ backgroundColor: "var(--income-fg)" }} />
                                            <span>{item.name} (Refund)</span>
                                        </span>
                                    </td>
                                    <td className="num muted">—</td>
                                    <td className="num income">
                                        <strong>+{fmt(Math.abs(item.amount))}</strong>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="donut-layout">
                    <div className="donut-svg-wrap">
                        <svg viewBox="0 0 180 180" className="donut-svg" role="img" aria-label="Distribusi kategori">
                            <circle cx="90" cy="90" r={r} fill="none" stroke="var(--track-bg)" strokeWidth="24" />
                            {positiveTotal > 0 &&
                                slices.map((item, i) => {
                                    const ratio = item.amount / safeDenom;
                                    const dash = ratio * c;
                                    const currentOffset = offset;
                                    offset += dash;
                                    const isHovered = activeIdx === i;
                                    const color = item.isOthers ? PALETTE[5] : PALETTE[i % 5];
                                    return (
                                        <circle
                                            key={item.name}
                                            cx="90"
                                            cy="90"
                                            r={r}
                                            fill="none"
                                            stroke={color}
                                            strokeWidth={isHovered ? "28" : "23"}
                                            strokeDasharray={`${Math.max(1, dash)} ${c}`}
                                            strokeDashoffset={-currentOffset}
                                            transform="rotate(-90 90 90)"
                                            style={{ cursor: "pointer", transition: "stroke-width .15s ease" }}
                                            onMouseEnter={() => setActiveIdx(i)}
                                            onMouseLeave={() => setActiveIdx(null)}
                                            onClick={() =>
                                                item.isOthers
                                                    ? setOthersExpanded(v => !v)
                                                    : onSelectCategory?.(item.name)
                                            }
                                        />
                                    );
                                })}
                            <text x="90" y="82" textAnchor="middle" className="donut-center-label">
                                {focused ? focused.name.slice(0, 14) : "Total"}
                            </text>
                            <text x="90" y="102" textAnchor="middle" className="donut-center-value">
                                {fmtCompact(focused ? focused.amount : total)}
                            </text>
                            {focused && (
                                <text x="90" y="118" textAnchor="middle" className="donut-center-label">
                                    {Math.round((100 * focused.amount) / safeDenom)}%
                                </text>
                            )}
                        </svg>
                    </div>
                    <div className="donut-legend">
                        {slices.map((item, i) => {
                            const pct = Math.round((100 * item.amount) / safeDenom);
                            const color = item.isOthers ? PALETTE[5] : PALETTE[i % 5];
                            return (
                                <div key={item.name} className="donut-legend-group">
                                    <button
                                        type="button"
                                        className={"donut-legend-row " + (activeIdx === i ? "active" : "")}
                                        onMouseEnter={() => setActiveIdx(i)}
                                        onMouseLeave={() => setActiveIdx(null)}
                                        onClick={() =>
                                            item.isOthers
                                                ? setOthersExpanded(v => !v)
                                                : onSelectCategory?.(item.name)
                                        }
                                        aria-expanded={item.isOthers ? othersExpanded : undefined}
                                        title={
                                            item.isOthers
                                                ? "Ketuk untuk melihat rincian kategori lainnya"
                                                : `Klik untuk lihat transaksi ${item.name}`
                                        }
                                    >
                                        <div className="donut-row-top">
                                            <span className="donut-name-wrap">
                                                <span className="donut-swatch" style={{ backgroundColor: color }} />
                                                <span className="donut-legend-name">
                                                    {item.name}
                                                    {item.isOthers && item.count ? ` (${item.count})` : ""}
                                                </span>
                                            </span>
                                            <span className="donut-amount-wrap">
                                                <span className="donut-pct-badge">{pct}%</span>
                                                <strong>{fmt(item.amount)}</strong>
                                                {item.isOthers ? (
                                                    othersExpanded ? (
                                                        <ChevronUp size={14} className="muted" />
                                                    ) : (
                                                        <ChevronDown size={14} className="muted" />
                                                    )
                                                ) : (
                                                    onSelectCategory && <ArrowRight size={13} className="muted" />
                                                )}
                                            </span>
                                        </div>
                                        <span className="bar-track" style={{ height: 5, width: "100%" }}>
                                            <span
                                                className="bar"
                                                style={{
                                                    width: Math.max(2, pct) + "%",
                                                    backgroundColor: color,
                                                }}
                                            />
                                        </span>
                                    </button>

                                    {item.isOthers && othersExpanded && (
                                        <div className="donut-others-sublist">
                                            {others.map(sub => {
                                                const subPct = Math.round((100 * sub.amount) / safeDenom);
                                                return (
                                                    <button
                                                        type="button"
                                                        key={sub.name}
                                                        className="donut-sub-row"
                                                        onClick={() => onSelectCategory?.(sub.name)}
                                                    >
                                                        <span>{sub.name}</span>
                                                        <span className="donut-amount-wrap">
                                                            <small className="muted">{subPct}%</small>
                                                            <strong>{fmt(sub.amount)}</strong>
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {credits.map(item => (
                            <button
                                type="button"
                                key={item.name}
                                className="donut-legend-row"
                                onClick={() => onSelectCategory?.(item.name)}
                                title={`Refund bersih pada ${item.name}`}
                            >
                                <div className="donut-row-top">
                                    <span className="donut-name-wrap">
                                        <span className="donut-swatch" style={{ backgroundColor: "var(--income-fg)" }} />
                                        <span className="donut-legend-name">{item.name} (Refund)</span>
                                    </span>
                                    <span className="donut-amount-wrap">
                                        <strong className="income">+{fmt(Math.abs(item.amount))}</strong>
                                        {onSelectCategory && <ArrowRight size={13} className="muted" />}
                                    </span>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
