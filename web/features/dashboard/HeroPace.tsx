"use client";
import { type CSSProperties, useMemo } from "react";
import { buildDailyStrip } from "../../lib/dailyStrip";
import { type Budget, type CyclePacing, type Transaction, money } from "../../lib/domain";

/**
 * Pita jatah harian (Beranda Hero): one sentence with today's safe allowance, then one segment per day of
 * the cycle. Past days show whether flexible spending stayed under the cycle's average allowance, today is
 * marked, the rest is still open. Always rendered when pacing exists, so the Hero keeps its height (§6.4).
 */
export function HeroPace({
    pacing,
    transactions,
    budgets,
    start,
    end,
    onOpen,
}: {
    pacing: CyclePacing;
    transactions: Transaction[];
    budgets?: Budget[];
    start: string;
    end: string;
    onOpen: () => void;
}) {
    const strip = useMemo(
        () => buildDailyStrip({ transactions, start, end, pacing, budgets }),
        [transactions, start, end, pacing, budgets],
    );
    const ended = pacing.days_remaining <= 0;
    const notStarted = pacing.days_elapsed <= 0;
    const noBasis = pacing.allowance_basis === "none";
    const allowance = money(pacing.safe_daily_allowance);

    const counting = !ended && !notStarted && !noBasis;
    const line = ended
        ? "Siklus ini sudah selesai"
        : notStarted
          ? "Siklus ini belum dimulai"
          : noBasis
            ? "Buat anggaran atau catat pemasukan untuk melihat jatah harian"
            : pacing.safe_daily_allowance > 0
              ? `Jatah aman ${allowance}/hari`
              : "Jatah harian sudah habis";
    const tail = counting ? `${pacing.days_remaining} hari lagi` : "";

    const caption =
        noBasis || strip.baseline <= 0
            ? `${strip.days.length} hari di siklus ini`
            : strip.pastCount === 0
              ? `Rata-rata jatah ${money(strip.baseline)} per hari`
              : `${strip.underCount} dari ${strip.pastCount} hari ${ended ? "" : "lalu "}di bawah rata-rata ${money(strip.baseline)}`;

    return (
        <button
            type="button"
            className="hero-pace"
            onClick={onOpen}
            aria-label={`${line}${tail ? `, ${tail}` : ""}. ${caption}. Buka Anggaran.`}
        >
            <span className="hero-pace-line">
                <span>{line}</span>
                {tail && <span className="hero-pace-tail">{tail}</span>}
            </span>
            <span className="hero-pace-days" aria-hidden="true">
                {strip.days.map((d, i) => (
                    <span key={i} className={`pace-day is-${d}`} style={{ "--i": i } as CSSProperties} />
                ))}
            </span>
            <span className="hero-pace-caption" aria-hidden="true">
                {!noBasis && strip.pastCount > 0 && <span className="pace-key" />}
                {caption}
            </span>
        </button>
    );
}
