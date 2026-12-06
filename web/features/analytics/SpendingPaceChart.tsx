"use client";
import { useMemo, useState } from "react";
import { type PaceOption, dailySpend } from "../../lib/analyticsCycle";
import { type Transaction, compactMoney, money, today } from "../../lib/domain";

const W = 360;
const H = 170;
const PAD_L = 12;
const PAD_R = 12;
const PAD_T = 18;
const PAD_B = 26;
const INNER_W = W - PAD_L - PAD_R;
const INNER_H = H - PAD_T - PAD_B;

/**
 * Cumulative spending of one budget (or all budgeted categories, or all spending) against its own reference line.
 * The solid line stops at today; a dotted line projects the end of the cycle at the current pace.
 */
export function SpendingPaceChart({
    transactions,
    start,
    end,
    options,
}: {
    transactions: Transaction[];
    start: string;
    end: string;
    options: PaceOption[];
}) {
    const [selected, setSelected] = useState(options[0]?.key || "all");
    const option = options.find(o => o.key === selected) || options[0];

    const daily = useMemo(
        () => dailySpend(transactions, start, end, option?.ids ?? null),
        [transactions, start, end, option],
    );
    const days = daily.length;
    const todayIso = today();
    const elapsed =
        todayIso < start
            ? 0
            : todayIso > end
              ? days
              : Math.round(
                    (new Date(todayIso + "T12:00:00").getTime() - new Date(start + "T12:00:00").getTime()) / 86400000,
                ) + 1;

    const cumulative: number[] = [];
    daily.slice(0, Math.max(1, elapsed)).reduce((run, v) => {
        const next = run + v;
        cumulative.push(Math.max(0, next));
        return next;
    }, 0);
    const spent = cumulative[cumulative.length - 1] || 0;
    const projected = elapsed > 0 && elapsed < days ? Math.round((spent * days) / elapsed) : spent;
    const reference = option?.reference || 0;
    const maxY = Math.max(1, projected, reference);
    const x = (dayIdx: number) => PAD_L + (dayIdx / Math.max(1, days - 1)) * INNER_W;
    const y = (v: number) => PAD_T + INNER_H - (v / maxY) * INNER_H;

    const line = cumulative.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const lastX = x(cumulative.length - 1);
    const area = cumulative.length
        ? `${line} L${lastX.toFixed(1)},${(PAD_T + INNER_H).toFixed(1)} L${x(0).toFixed(1)},${(PAD_T + INNER_H).toFixed(1)} Z`
        : "";
    const over = reference > 0 && spent > reference;
    const willOver = !over && reference > 0 && projected > reference;
    const tone = over ? "var(--expense-fg)" : willOver ? "var(--warn-fg)" : "var(--pine)";
    const expectedNow = reference > 0 ? Math.round((reference * Math.max(1, elapsed)) / days) : 0;

    let status = "";
    if (reference > 0) {
        if (over) status = `Sudah lewat ${money(spent - reference)} dari ${option.referenceLabel}.`;
        else if (willOver)
            status = `Dengan laju ini akhir siklus sekitar ${money(projected)}, lewat ${money(projected - reference)}.`;
        else
            status = `Masih aman. Sisa ${money(reference - spent)}; idealnya sampai hari ini ${compactMoney(expectedNow)}.`;
    }

    return (
        <section className="card">
            <div className="section-title" style={{ marginBottom: 10 }}>
                <div>
                    <h2>Laju Pengeluaran</h2>
                    <small className="muted">
                        {option?.label}: <b>{money(spent)}</b>
                        {reference > 0 ? ` dari ${option.referenceLabel} ${compactMoney(reference)}` : ""}
                    </small>
                </div>
            </div>

            {options.length > 1 && (
                <div className="pace-chip-row" role="tablist" aria-label="Pilih pos untuk grafik laju">
                    {options.map(o => (
                        <button
                            key={o.key}
                            type="button"
                            role="tab"
                            aria-selected={o.key === option?.key}
                            className={`chip ${o.key === option?.key ? "active" : ""}`}
                            onClick={() => setSelected(o.key)}
                        >
                            {o.label}
                        </button>
                    ))}
                </div>
            )}

            <svg
                viewBox={`0 0 ${W} ${H}`}
                className="pace-svg"
                role="img"
                aria-label={`Grafik laju ${option?.label || ""}`}
            >
                <defs>
                    <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={tone} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={tone} stopOpacity="0.01" />
                    </linearGradient>
                </defs>
                {[0.25, 0.5, 0.75, 1].map(frac => (
                    <line
                        key={frac}
                        x1={PAD_L}
                        y1={PAD_T + INNER_H * (1 - frac)}
                        x2={W - PAD_R}
                        y2={PAD_T + INNER_H * (1 - frac)}
                        stroke="var(--line)"
                        strokeWidth="1"
                    />
                ))}
                {reference > 0 && (
                    <line
                        x1={PAD_L}
                        y1={y(0)}
                        x2={W - PAD_R}
                        y2={y(reference)}
                        stroke="var(--brass)"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                    />
                )}
                {area && <path d={area} fill="url(#paceFill)" />}
                {line && (
                    <path
                        d={line}
                        fill="none"
                        stroke={tone}
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                )}
                {elapsed > 0 && elapsed < days && (
                    <line
                        x1={lastX}
                        y1={y(spent)}
                        x2={x(days - 1)}
                        y2={y(projected)}
                        stroke={tone}
                        strokeWidth="2"
                        strokeDasharray="2 5"
                        strokeLinecap="round"
                        opacity="0.7"
                    />
                )}
                {cumulative.length > 0 && (
                    <circle cx={lastX} cy={y(spent)} r="4.5" fill={tone} stroke="var(--paper)" strokeWidth="2" />
                )}
                <text x={PAD_L} y={H - 6} fontSize="11" fill="var(--muted)">
                    {Number(start.slice(8))}
                </text>
                {elapsed > 0 && elapsed < days && (
                    <text x={lastX} y={H - 6} fontSize="11" fill="var(--ink)" fontWeight="600" textAnchor="middle">
                        Hari ini
                    </text>
                )}
                <text x={W - PAD_R} y={H - 6} fontSize="11" fill="var(--muted)" textAnchor="end">
                    {Number(end.slice(8))}
                </text>
            </svg>
            {status && (
                <small className={`pace-status ${over ? "expense-amt" : willOver ? "warn" : "muted"}`}>{status}</small>
            )}
        </section>
    );
}
