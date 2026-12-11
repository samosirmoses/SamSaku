/** Pure narrative highlight builder & running-cycle detector for Analisa → Tren 6–12 Bulan. */
import { type CategoryTrendNode, type TrendsCyclePoint, type TrendsData, money, today } from "./domain";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export type TrendHighlightTone = "positive" | "warn" | "neutral";

export type TrendHighlight = {
    id: string;
    tone: TrendHighlightTone;
    text: string;
};

export type TrendHighlightOptions = {
    todayIso?: string;
    fmtBalance?: (n: number) => string;
    hideBalances?: boolean;
};

export function shortMonthLabel(ym: string): string {
    const [y, m] = ym.split("-").map(Number);
    const label = SHORT_MONTHS[(m || 1) - 1] || ym;
    return `${label} ${String(y || "").slice(-2)}`;
}

/** True when a cycle point is currently in progress (`start <= todayIso <= end`). */
export function isRunningCycle(point: Pick<TrendsCyclePoint, "start" | "end">, todayIso: string): boolean {
    return Boolean(point.start && point.end && point.start <= todayIso && todayIso <= point.end);
}

function inferRefToday(trends: TrendsData): string {
    const proj = trends.projection;
    const series = trends.series || [];
    if (proj?.is_current_cycle) {
        const cur = series.find(p => p.month === proj.month) ?? series[series.length - 1];
        if (cur?.start) {
            const d = new Date(cur.start + "T12:00:00");
            d.setDate(d.getDate() + Math.max(0, (proj.days_elapsed || 1) - 1));
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, "0");
            const dd = String(d.getDate()).padStart(2, "0");
            return `${y}-${m}-${dd}`;
        }
    }
    if (proj && proj.days_elapsed > 0) return "9999-12-31";
    return today();
}

function pickTopRisingRoot(nodes: CategoryTrendNode[]): CategoryTrendNode | null {
    const candidates = (nodes || []).filter(
        n =>
            n.parent_id == null &&
            (n.depth ?? 0) === 0 &&
            typeof n.change_percent === "number" &&
            n.change_percent >= 15,
    );
    if (candidates.length === 0) return null;
    candidates.sort(
        (a, b) =>
            (b.change_percent ?? 0) - (a.change_percent ?? 0) ||
            b.total - a.total ||
            a.name.localeCompare(b.name, "id"),
    );
    return candidates[0];
}

/**
 * Produce up to 3 concise Indonesian highlights for the Trends tab:
 * 1. Last completed cycle expense vs averages.expense (or empty-state message when cycles_counted === 0).
 * 2. Root category with the largest upward change_percent (>= 15%).
 * 3. Net worth delta from first to last visible point.
 */
export function buildTrendHighlights(
    trends: TrendsData,
    options?: TrendHighlightOptions,
): TrendHighlight[] {
    const refToday = options?.todayIso ?? inferRefToday(trends);
    const fmtBal = options?.fmtBalance ?? money;
    const hideBalances = Boolean(options?.hideBalances);
    const series = trends.series || [];
    const avg = trends.averages;
    const counted = avg?.cycles_counted ?? 0;

    const highlights: TrendHighlight[] = [];

    // 1. Last completed cycle expense vs averages.expense
    const completed = series.filter(p => p.end < refToday && (p.income > 0 || p.expense > 0));
    if (counted === 0 || completed.length === 0) {
        highlights.push({
            id: "no-complete-cycles",
            tone: "neutral",
            text: "Belum ada siklus lengkap untuk dibandingkan.",
        });
    } else {
        const last = completed[completed.length - 1];
        const avgExp = avg.expense ?? 0;
        const label = shortMonthLabel(last.month);
        if (avgExp > 0) {
            const diff = last.expense - avgExp;
            const pct = Math.round((Math.abs(diff) / avgExp) * 100);
            if (counted === 1) {
                highlights.push({
                    id: "last-cycle-expense",
                    tone: "neutral",
                    text: `Pengeluaran ${label} tercatat ${money(last.expense)} (baru 1 siklus lengkap).`,
                });
            } else if (diff === 0 || pct === 0) {
                highlights.push({
                    id: "last-cycle-expense",
                    tone: "neutral",
                    text: `Pengeluaran ${label} (${money(last.expense)}) sejalan dengan rata-rata ${money(avgExp)}/siklus.`,
                });
            } else if (diff > 0) {
                highlights.push({
                    id: "last-cycle-expense",
                    tone: "warn",
                    text: `Pengeluaran ${label} (${money(last.expense)}) ${pct}% lebih tinggi dari rata-rata ${money(avgExp)}/siklus.`,
                });
            } else {
                highlights.push({
                    id: "last-cycle-expense",
                    tone: "positive",
                    text: `Pengeluaran ${label} (${money(last.expense)}) ${pct}% lebih hemat dari rata-rata ${money(avgExp)}/siklus.`,
                });
            }
        }
    }

    // 2. Root category with largest rising change_percent (>= 15%)
    const topRising = pickTopRisingRoot(trends.category_trends || []);
    if (topRising && topRising.change_percent != null) {
        highlights.push({
            id: "top-rising-category",
            tone: "warn",
            text: `Pengeluaran ${topRising.name} naik ${topRising.change_percent}% dibanding paruh awal periode.`,
        });
    }

    // 3. Net worth delta from first to last non-future point
    const startByMonth = new Map(series.map(p => [p.month, p.start]));
    const nwSeries = (trends.net_worth_series || []).filter(p => {
        const s = startByMonth.get(p.month);
        return !s || s <= refToday;
    });
    if (nwSeries.length >= 2 && nwSeries.some(p => p.net_worth !== 0)) {
        const first = nwSeries[0];
        const last = nwSeries[nwSeries.length - 1];
        const delta = last.net_worth - first.net_worth;
        const pct = first.net_worth > 0 ? Math.round((100 * delta) / first.net_worth) : null;
        const pctStr =
            pct !== null ? (hideBalances ? " (••%)" : ` (${pct > 0 ? "+" : ""}${pct}%)`) : "";
        const fromLbl = shortMonthLabel(first.month);
        const toLbl = shortMonthLabel(last.month);
        if (delta > 0) {
            highlights.push({
                id: "net-worth-delta",
                tone: "positive",
                text: `Kekayaan bersih naik ${fmtBal(delta)}${pctStr} dari ${fromLbl} ke ${toLbl}.`,
            });
        } else if (delta < 0) {
            highlights.push({
                id: "net-worth-delta",
                tone: "warn",
                text: `Kekayaan bersih turun ${fmtBal(Math.abs(delta))}${pctStr} dari ${fromLbl} ke ${toLbl}.`,
            });
        } else {
            highlights.push({
                id: "net-worth-delta",
                tone: "neutral",
                text: `Kekayaan bersih stabil di ${fmtBal(last.net_worth)} sejak ${fromLbl}.`,
            });
        }
    }

    return highlights.slice(0, 3);
}
