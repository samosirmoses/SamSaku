"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { CatIcon, Modal } from "../../components/ui";
import { type CategoryTrendNode, type TrendsCyclePoint, compactMoney, money } from "../../lib/domain";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function shortMonthLabel(ym: string): string {
    const [y, m] = ym.split("-").map(Number);
    const label = SHORT_MONTHS[(m || 1) - 1] || ym;
    return `${label} ${String(y || "").slice(-2)}`;
}

/** In-place sheet displaying an interactive 6-12 cycle bar chart for any selected category and its subcategories. */
export function CategoryTrendSheet({
    root,
    series,
    onClose,
}: {
    root: CategoryTrendNode;
    series: TrendsCyclePoint[];
    onClose: () => void;
}) {
    const [stack, setStack] = useState<CategoryTrendNode[]>([root]);
    const stackRef = useRef(stack);
    stackRef.current = stack;
    const current = stack[stack.length - 1];
    const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, current.series.length - 1));

    useEffect(() => {
        const onPop = (e: PopStateEvent) => {
            if (stackRef.current.length <= 1) return;
            e.stopImmediatePropagation();
            setStack(s => (s.length > 1 ? s.slice(0, -1) : s));
        };
        window.addEventListener("popstate", onPop, true);
        return () => window.removeEventListener("popstate", onPop, true);
    }, []);

    function openSub(ch: CategoryTrendNode) {
        if (typeof window !== "undefined") {
            window.history.pushState({ samsakuTrendDepth: stack.length }, "");
        }
        setStack(s => [...s, ch]);
        setActiveIdx(Math.max(0, ch.series.length - 1));
    }

    function goUp() {
        if (typeof window !== "undefined" && stack.length > 1) {
            window.history.back();
        } else {
            setStack(s => (s.length > 1 ? s.slice(0, -1) : s));
        }
    }

    const vals = current.series;
    const maxVal = Math.max(1, ...vals);
    const avgVal = current.average ?? Math.round(current.total / Math.max(1, vals.length));
    const chartW = Math.max(320, vals.length * 52);
    const chartH = 152;
    const plotH = 114;
    const avgY = plotH + 8 - Math.round((avgVal / maxVal) * plotH);
    const safeIdx = Math.max(0, Math.min(vals.length - 1, activeIdx));
    const selMonth = series[safeIdx]?.month || "";
    const selAmt = vals[safeIdx] || 0;
    const kids = current.children || [];

    return (
        <Modal
            title={current.name}
            subtitle={`Total ${money(current.total)} · Rata-rata ${compactMoney(avgVal)}/siklus`}
            onClose={onClose}
            variant="drawer"
        >
            <div className="form drill-sheet" style={{ gap: 16 }}>
                {stack.length > 1 && (
                    <button
                        type="button"
                        className="btn sm"
                        style={{ alignSelf: "flex-start" }}
                        onClick={goUp}
                    >
                        <ChevronLeft size={14} /> Kembali ke {stack[stack.length - 2].name}
                    </button>
                )}

                <div className="trend-selected-strip">
                    <strong>{shortMonthLabel(selMonth)}</strong>
                    <span className={selAmt < 0 ? "income" : "expense-amt"}>
                        {selAmt < 0 ? `+${money(-selAmt)}` : `−${money(selAmt)}`}
                    </span>
                    {current.change_percent != null && (
                        <span className={current.change_percent > 0 ? "expense-amt" : "income"}>
                            Tren {current.change_percent > 0 ? "+" : ""}
                            {current.change_percent}%
                        </span>
                    )}
                </div>

                <div className="trend-svg-wrap">
                    <svg
                        viewBox={`0 0 ${chartW} ${chartH}`}
                        className="trend-svg"
                        style={{ touchAction: "pan-y" }}
                        role="img"
                        aria-label={`Grafik tren ${current.name}`}
                    >
                        <line x1="8" y1={plotH + 8} x2={chartW - 8} y2={plotH + 8} className="trend-axis" />
                        {avgVal > 0 && (
                            <line
                                x1="8"
                                y1={avgY}
                                x2={chartW - 8}
                                y2={avgY}
                                stroke="var(--brass)"
                                strokeWidth="1.5"
                                strokeDasharray="4 4"
                            />
                        )}
                        {vals.map((v, idx) => {
                            const colW = (chartW - 16) / Math.max(1, vals.length);
                            const x0 = 8 + idx * colW;
                            const barW = Math.min(20, Math.max(10, colW * 0.45));
                            const h = Math.max(2, Math.round((Math.max(0, v) / maxVal) * plotH));
                            const isSel = idx === safeIdx;
                            return (
                                <g
                                    key={series[idx]?.month || idx}
                                    className="trend-col-group"
                                    onClick={() => setActiveIdx(idx)}
                                    style={{ cursor: "pointer" }}
                                >
                                    {isSel && (
                                        <rect
                                            x={x0 + 2}
                                            y={4}
                                            width={colW - 4}
                                            height={chartH - 8}
                                            rx={8}
                                            className="trend-col-highlight"
                                        />
                                    )}
                                    <rect
                                        x={x0 + (colW - barW) / 2}
                                        y={plotH + 8 - h}
                                        width={barW}
                                        height={h}
                                        rx={4}
                                        className="trend-bar-exp"
                                    />
                                    <text x={x0 + colW / 2} y={chartH - 10} textAnchor="middle" className="trend-label">
                                        {shortMonthLabel(series[idx]?.month || "")}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                </div>

                {kids.length > 0 && (
                    <div>
                        <small className="muted" style={{ display: "block", marginBottom: 6 }}>
                            Rincian subkategori (ketuk untuk lihat trennya)
                        </small>
                        <div className="flat-list">
                            {kids.map(ch => {
                                const share = Math.round((100 * ch.total) / Math.max(1, current.total));
                                return (
                                    <button
                                        key={ch.category_id || ch.name}
                                        type="button"
                                        className="flat-row analytics-cat-row"
                                        onClick={() => openSub(ch)}
                                    >
                                        <CatIcon name={ch.name} icon={ch.icon} size={16} squircle />
                                        <div className="analytics-cat-body">
                                            <div className="analytics-cat-top">
                                                <strong>{ch.name}</strong>
                                                <span className="tabular">{money(ch.total)}</span>
                                            </div>
                                            <div className="analytics-cat-meta">
                                                <span>
                                                    {share}% · rata-rata {compactMoney(ch.average ?? Math.round(ch.total / Math.max(1, vals.length)))}/siklus
                                                </span>
                                                {ch.change_percent != null && ch.change_percent !== 0 && (
                                                    <span className={ch.change_percent > 0 ? "expense-amt" : "income"}>
                                                        {ch.change_percent > 0 ? "+" : ""}
                                                        {ch.change_percent}%
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
