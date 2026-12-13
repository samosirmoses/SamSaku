"use client";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import {
    type PaceOption,
    alignPreviousCumulative,
    computePaceProjection,
} from "../../lib/analyticsCycle";
import { scaleLinear } from "@visx/scale";
import { ChartBox, GridRows, tickMoney } from "../../components/charts/chartKit";
import { useChartWidth } from "../../components/charts/useChartWidth";
import { type RecurringBill, type Transaction, compactMoney, money, shortDate, today } from "../../lib/domain";

const H = 180;
const PAD_L = 44;
const PAD_R = 12;
const PAD_T = 14;
const PAD_B = 26;
const INNER_H = H - PAD_T - PAD_B;

function isoAtOffset(start: string, offset: number): string {
    const d = new Date(start + "T12:00:00");
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Cumulative spending of one budget (or all budgeted categories, or all spending) against its own reference curve.
 * Excludes paid recurring bills from daily burn extrapolation, adds unpaid scheduled bills, and supports touch scrubbing.
 */
export function SpendingPaceChart({
    transactions,
    bills = [],
    start,
    end,
    options,
    previousDailyExpense,
}: {
    transactions: Transaction[];
    bills?: RecurringBill[];
    start: string;
    end: string;
    options: PaceOption[];
    previousDailyExpense?: number[];
}) {
    const { ref: boxRef, width } = useChartWidth();
    const W = Math.max(240, width);
    const INNER_W = W - PAD_L - PAD_R;
    const [selected, setSelected] = useState(options[0]?.key || "all");
    const [scrubIdx, setScrubIdx] = useState<number | null>(null);
    const dragStart = useRef<{ x: number; y: number; locked: boolean } | null>(null);
    const option = options.find(o => o.key === selected) || options[0];

    const todayIso = today();
    const pace = useMemo(
        () =>
            computePaceProjection({
                transactions,
                bills,
                start,
                end,
                todayIso,
                ids: option?.ids ?? null,
            }),
        [transactions, bills, start, end, todayIso, option],
    );

    const days = pace.daysTotal;
    const prevCurve = useMemo(
        () => (option?.key === "all" ? alignPreviousCumulative(previousDailyExpense, days) : []),
        [option?.key, previousDailyExpense, days],
    );

    const reference = option?.reference || 0;
    const yScale = scaleLinear<number>({ domain: [0, Math.max(1, pace.projected, reference, ...prevCurve)], range: [PAD_T + INNER_H, PAD_T], nice: 3 });
    const x = (dayIdx: number) => PAD_L + (dayIdx / Math.max(1, days - 1)) * INNER_W;
    const y = (v: number) => yScale(v);

    const line = pace.cumulative.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const lastIdx = Math.max(0, pace.cumulative.length - 1);
    const lastX = x(lastIdx);
    const area = pace.cumulative.length
        ? `${line} L${lastX.toFixed(1)},${(PAD_T + INNER_H).toFixed(1)} L${x(0).toFixed(1)},${(PAD_T + INNER_H).toFixed(1)} Z`
        : "";
    const prevPath =
        prevCurve.length > 0
            ? prevCurve.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
            : "";

    const over = reference > 0 && pace.spent > reference;
    const willOver = !over && reference > 0 && pace.projected > reference;
    const tone = over ? "var(--expense-fg)" : willOver ? "var(--warn-fg)" : "var(--pine)";
    const expectedNow =
        prevCurve.length > 0 && pace.daysElapsed > 0
            ? prevCurve[Math.min(prevCurve.length - 1, pace.daysElapsed - 1)]
            : reference > 0
              ? Math.round((reference * Math.max(1, pace.daysElapsed)) / days)
              : 0;

    let status = "";
    if (reference > 0) {
        const billNote = pace.unpaidBills > 0 ? ` (+ tagihan terjadwal ${compactMoney(pace.unpaidBills)})` : "";
        if (over) status = `Sudah lewat ${money(pace.spent - reference)} dari ${option.referenceLabel}.`;
        else if (willOver)
            status = `Dengan laju ini${billNote} akhir siklus sekitar ${money(pace.projected)}, lewat ${money(pace.projected - reference)}.`;
        else
            status = `Masih aman${billNote}. Sisa ${money(reference - pace.spent)}; patokan sampai hari ini ${compactMoney(expectedNow)}.`;
    }

    function idxFromClientX(el: SVGSVGElement, clientX: number): number {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return 0;
        const relX = ((clientX - rect.left) / rect.width) * W;
        const ratio = Math.max(0, Math.min(1, (relX - PAD_L) / INNER_W));
        return Math.round(ratio * Math.max(0, days - 1));
    }

    function onPointerDown(e: PointerEvent<SVGSVGElement>) {
        dragStart.current = { x: e.clientX, y: e.clientY, locked: e.pointerType === "mouse" };
        setScrubIdx(idxFromClientX(e.currentTarget, e.clientX));
    }

    function onPointerMove(e: PointerEvent<SVGSVGElement>) {
        if (!dragStart.current && e.pointerType !== "mouse") return;
        if (dragStart.current && !dragStart.current.locked) {
            const dx = Math.abs(e.clientX - dragStart.current.x);
            const dy = Math.abs(e.clientY - dragStart.current.y);
            if (dx < 6 && dy < 6) return;
            if (dy > dx) {
                dragStart.current = null;
                return;
            }
            dragStart.current.locked = true;
        }
        setScrubIdx(idxFromClientX(e.currentTarget, e.clientX));
    }

    const activeScrub = scrubIdx !== null ? Math.max(0, Math.min(days - 1, scrubIdx)) : null;
    const scrubDate = activeScrub !== null ? shortDate(isoAtOffset(start, activeScrub)) : "";
    const scrubActual =
        activeScrub !== null && activeScrub < pace.cumulative.length ? pace.cumulative[activeScrub] : null;
    const scrubRef =
        activeScrub !== null
            ? prevCurve.length > 0
                ? prevCurve[activeScrub]
                : reference > 0
                  ? Math.round((reference * (activeScrub + 1)) / days)
                  : null
            : null;

    return (
        <section className="card">
            <div className="section-title" style={{ marginBottom: "var(--space-10)" }}>
                <div>
                    <h2>Laju Pengeluaran</h2>
                    <small className="muted">
                        {activeScrub !== null ? (
                            <>
                                <b>{scrubDate}</b>
                                {scrubActual !== null ? ` · Terpakai ${money(scrubActual)}` : " · Proyeksi"}
                                {scrubRef !== null ? ` · Patokan ${compactMoney(scrubRef)}` : ""}
                            </>
                        ) : (
                            <>
                                {option?.label}: <b>{money(pace.spent)}</b>
                                {reference > 0 ? ` dari ${option.referenceLabel} ${compactMoney(reference)}` : ""}
                            </>
                        )}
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
                            onClick={() => {
                                setSelected(o.key);
                                setScrubIdx(null);
                            }}
                        >
                            {o.label}
                        </button>
                    ))}
                </div>
            )}

            <ChartBox boxRef={boxRef} height={H}>
                {width > 0 && (
                    <svg
                        width={W}
                        height={H}
                        className="pace-svg"
                        style={{ touchAction: "pan-y" }}
                        role="img"
                        aria-label={`Grafik laju ${option?.label || ""}`}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={() => {
                            dragStart.current = null;
                        }}
                        onPointerLeave={() => {
                            dragStart.current = null;
                            setScrubIdx(null);
                        }}
                    >
                        <defs>
                            <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={tone} stopOpacity="0.22" />
                                <stop offset="100%" stopColor={tone} stopOpacity="0.01" />
                            </linearGradient>
                        </defs>
                        <GridRows ticks={yScale.ticks(3)} y={y} left={PAD_L} right={W - PAD_R} format={tickMoney} />
                        {prevPath ? (
                            <path
                                d={prevPath}
                                fill="none"
                                stroke="var(--brass)"
                                strokeWidth="2"
                                strokeDasharray="5 5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        ) : (
                            reference > 0 && (
                                <line
                                    x1={PAD_L}
                                    y1={y(0)}
                                    x2={W - PAD_R}
                                    y2={y(reference)}
                                    stroke="var(--brass)"
                                    strokeWidth="2"
                                    strokeDasharray="5 5"
                                />
                            )
                        )}
                        {area && <path key={`a-${option?.key}`} d={area} fill="url(#paceFill)" className="chart-fill-in" />}
                        {line && (
                            <path
                                key={`l-${option?.key}`}
                                d={line}
                                pathLength={1}
                                className="chart-draw"
                                fill="none"
                                stroke={tone}
                                strokeWidth="2.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        )}
                        {pace.isCurrentCycle && pace.daysElapsed > 0 && pace.daysElapsed < days && (
                            <line
                                x1={lastX}
                                y1={y(pace.spent)}
                                x2={x(days - 1)}
                                y2={y(pace.projected)}
                                stroke={tone}
                                strokeWidth="2"
                                strokeDasharray="2 5"
                                strokeLinecap="round"
                                opacity="0.7"
                            />
                        )}
                        {activeScrub !== null && (
                            <line
                                x1={x(activeScrub)}
                                y1={PAD_T}
                                x2={x(activeScrub)}
                                y2={PAD_T + INNER_H}
                                stroke="var(--ink)"
                                strokeWidth="1"
                                strokeDasharray="2 3"
                                opacity="0.45"
                            />
                        )}
                        {pace.cumulative.length > 0 && (
                            <circle cx={lastX} cy={y(pace.spent)} r="4.5" fill={tone} stroke="var(--paper)" strokeWidth="2" />
                        )}
                        <text x={PAD_L} y={H - 6} fontSize="11" fill="var(--muted)">
                            {Number(start.slice(8))}
                        </text>
                        {pace.isCurrentCycle && pace.daysElapsed > 0 && pace.daysElapsed < days && (
                            <text x={lastX} y={H - 6} fontSize="11" fill="var(--ink)" fontWeight="600" textAnchor="middle">
                                Hari ini
                            </text>
                        )}
                        <text x={W - PAD_R} y={H - 6} fontSize="11" fill="var(--muted)" textAnchor="end">
                            {Number(end.slice(8))}
                        </text>
                    </svg>
                )}
            </ChartBox>
            <small
                className={`pace-status ${status ? (over ? "expense-amt" : willOver ? "warn" : "muted") : "is-empty"}`}
                aria-hidden={status ? undefined : "true"}
            >
                {status || "\u00A0"}
            </small>
        </section>
    );
}
