"use client";
import { useEffect, useMemo, useState } from "react";
import type { TxViewMode } from "../../components/layout/navigation";
import { get } from "../../lib/api";
import { FILTER_ADMIN_FEE, FILTER_UNCATEGORIZED, categoryIdMatches } from "../../lib/categoryTree";
import { aggregateCalendarByDate } from "../../lib/charts";
import {
    type Data,
    type Review,
    type Transaction,
    expense,
    income,
    period,
    today,
} from "../../lib/domain";
import { ReviewsView } from "../reviews/ReviewsView";
import { type CalendarCell, CalendarLedgerView } from "./CalendarLedgerView";
import { type DailyGroup, DailyLedgerView } from "./DailyLedgerView";
import { type SearchScope, TransactionsToolbar } from "./TransactionsToolbar";
import { type WeeklyGroup, WeeklyLedgerView } from "./WeeklyLedgerView";

export type { TxViewMode };

const PAGE_SIZE = 100;

export function TransactionsView({
    data,
    month,
    view,
    setView,
    highlightIds,
    onPickMonth,
    filter,
    setFilter,
    accountFilter,
    setAccountFilter,
    kindFilter: controlledKindFilter,
    setKindFilter: onKindFilterChange,
    search,
    setSearch,
    onOpenTx,
    onAddAtDate,
    onScanAtDate,
    onTransferAtDate,
    onSelectReview,
    onReviewResolved,
}: {
    data: Data;
    month: string;
    view: TxViewMode;
    setView: (v: TxViewMode) => void;
    highlightIds?: Set<string>;
    onPickMonth: (m: string) => void;
    filter: string;
    setFilter: (v: string) => void;
    accountFilter: string;
    setAccountFilter: (v: string) => void;
    kindFilter?: string;
    setKindFilter?: (v: string) => void;
    search: string;
    setSearch: (v: string) => void;
    onOpenTx: (t: Transaction) => void;
    onAddAtDate: (date: string, kind?: Transaction["kind"]) => void;
    onScanAtDate: (date?: string) => void;
    onTransferAtDate: (date?: string) => void;
    onSelectReview: (r: Review) => void;
    onReviewResolved: (msg: string) => void;
}) {
    const [internalKindFilter, setInternalKindFilter] = useState("");
    const kindFilter = controlledKindFilter ?? internalKindFilter;
    const setKindFilter = onKindFilterChange ?? setInternalKindFilter;
    const [minAmount, setMinAmount] = useState("");
    const [maxAmount, setMaxAmount] = useState("");
    const [filterOpen, setFilterOpen] = useState(false);
    const [scope, setScope] = useState<SearchScope>("cycle");
    const [globalRows, setGlobalRows] = useState<Transaction[]>([]);
    const [globalLimit, setGlobalLimit] = useState(PAGE_SIZE);
    const [searchingAll, setSearchingAll] = useState(false);
    const [globalError, setGlobalError] = useState("");

    const startDay = data.settings?.monthly_start_day || 1;
    const weekStart = data.settings?.weekly_start_day ?? 1;
    const fallbackRange = period(month, startDay);
    const range = {
        start: data.summary?.start || fallbackRange.start,
        end: data.summary?.end || fallbackRange.end,
    };
    const defaultSelectedDate = today() >= range.start && today() <= range.end ? today() : range.start;
    const [selectedDate, setSelectedDate] = useState(defaultSelectedDate);
    const [openWeekIdx, setOpenWeekIdx] = useState<number | null>(0);

    useEffect(() => {
        const t = today();
        setSelectedDate(prev =>
            prev >= range.start && prev <= range.end
                ? prev
                : t >= range.start && t <= range.end
                  ? t
                  : range.start
        );
        setOpenWeekIdx(0);
    }, [range.start, range.end]);

    // Reset pagination limit when filter criteria change
    useEffect(() => {
        setGlobalLimit(PAGE_SIZE);
    }, [scope, search, accountFilter, kindFilter, filter, minAmount, maxAmount]);

    // Fetch cross-cycle results from indexed GET /v1/transactions when scope === "all"
    useEffect(() => {
        if (scope !== "all" || view === "reviews") return;
        let active = true;
        setSearchingAll(true);
        setGlobalError("");
        const timer = setTimeout(() => {
            const params = new URLSearchParams();
            if (search.trim()) params.set("q", search.trim());
            if (accountFilter) params.set("account_id", accountFilter);
            if (kindFilter) params.set("kind", kindFilter);
            const isSyntheticFilter = filter === FILTER_UNCATEGORIZED || filter === FILTER_ADMIN_FEE;
            if (filter && !isSyntheticFilter) params.set("category_id", filter);
            if (minAmount) params.set("min_amount", minAmount);
            if (maxAmount) params.set("max_amount", maxAmount);
            params.set("limit", String(globalLimit));

            get<Transaction[]>("/transactions?" + params.toString())
                .then(rows => {
                    if (!active) return;
                    const list = rows || [];
                    // Synthetic categories ("Belum dikategorikan", "Biaya admin") are filtered client-side.
                    setGlobalRows(isSyntheticFilter ? list.filter(t => categoryIdMatches(t, filter, data.categories)) : list);
                })
                .catch(err => {
                    if (!active) return;
                    setGlobalRows([]);
                    setGlobalError(err instanceof Error ? err.message : "Gagal memuat pencarian lintas siklus.");
                })
                .finally(() => {
                    if (active) setSearchingAll(false);
                });
        }, 220);

        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [scope, view, search, accountFilter, kindFilter, filter, minAmount, maxAmount, globalLimit, data.categories, data.transactions]);

    const filteredRows = useMemo(() => {
        if (scope === "all") return globalRows;
        const needle = search.trim().toLowerCase();
        const minNum = minAmount ? Number(minAmount) : null;
        const maxNum = maxAmount ? Number(maxAmount) : null;
        return data.transactions.filter(t => {
            if (!categoryIdMatches(t, filter, data.categories)) return false;
            if (accountFilter && t.account_id !== accountFilter && t.to_account_id !== accountFilter) return false;
            if (kindFilter && t.kind !== kindFilter) return false;
            if (minNum != null && t.amount < minNum) return false;
            if (maxNum != null && t.amount > maxNum) return false;
            if (needle) {
                const hay = [t.description, t.account_name, t.to_account_name, t.category_name, t.amount, t.date]
                    .join(" ")
                    .toLowerCase();
                if (!hay.includes(needle)) return false;
            }
            return true;
        });
    }, [scope, globalRows, data.transactions, data.categories, filter, accountFilter, kindFilter, minAmount, maxAmount, search]);

    const filteredIncome = filteredRows.reduce((s, t) => s + income(t), 0);
    const filteredExpense = filteredRows.reduce((s, t) => s + expense(t), 0);

    const dailyGroups = useMemo<DailyGroup[]>(() => {
        const map = new Map<string, Transaction[]>();
        for (const t of filteredRows) {
            const d = t.date.slice(0, 10);
            const arr = map.get(d) || [];
            arr.push(t);
            map.set(d, arr);
        }
        return Array.from(map.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([date, items]) => ({
                date,
                items,
                inc: items.reduce((s, t) => s + income(t), 0),
                exp: items.reduce((s, t) => s + expense(t), 0),
            }));
    }, [filteredRows]);

    const calendarData = useMemo(() => {
        const startMs = new Date(range.start + "T12:00:00").getTime();
        const endMs = new Date(range.end + "T12:00:00").getTime();
        const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
        const { byDate, maxDailyExp } = aggregateCalendarByDate(filteredRows);

        const firstDow = new Date(startMs).getDay();
        const leadingBlanks = (firstDow - weekStart + 7) % 7;
        const cells: (CalendarCell | null)[] = Array(leadingBlanks).fill(null);
        const todayIso = today();

        for (let i = 0; i < totalDays; i++) {
            const d = new Date(startMs + i * 86400000);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const stat = byDate.get(iso) || { inc: 0, exp: 0, items: [] };
            const ratio = stat.exp / maxDailyExp;
            const heatLevel = stat.exp <= 0 ? "none" : ratio > 0.65 ? "high" : ratio > 0.25 ? "mid" : "low";
            cells.push({
                date: iso,
                dayNum: d.getDate(),
                monthShort: d.toLocaleDateString("id-ID", { month: "short" }),
                inc: stat.inc,
                exp: stat.exp,
                heatLevel,
                items: stat.items,
                isToday: iso === todayIso,
            });
        }
        return { cells, byDate };
    }, [range.start, range.end, weekStart, filteredRows]);

    const weeklyGroups = useMemo<WeeklyGroup[]>(() => {
        const startMs = new Date(range.start + "T12:00:00").getTime();
        const endMs = new Date(range.end + "T12:00:00").getTime();
        const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
        const groups: WeeklyGroup[] = [];
        let current: WeeklyGroup | null = null;

        const txByDate = new Map<string, Transaction[]>();
        for (const t of filteredRows) {
            const d = t.date.slice(0, 10);
            const arr = txByDate.get(d) || [];
            arr.push(t);
            txByDate.set(d, arr);
        }

        for (let i = 0; i < totalDays; i++) {
            const d = new Date(startMs + i * 86400000);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const dayTxs = txByDate.get(iso) || [];
            const dayInc = dayTxs.reduce((s, t) => s + income(t), 0);
            const dayExp = dayTxs.reduce((s, t) => s + expense(t), 0);

            if (!current || d.getDay() === weekStart) {
                if (current) groups.push(current);
                current = { startDate: iso, endDate: iso, inc: dayInc, exp: dayExp, items: [...dayTxs] };
            } else {
                current.endDate = iso;
                current.inc += dayInc;
                current.exp += dayExp;
                current.items.push(...dayTxs);
            }
        }
        if (current) groups.push(current);
        return groups.reverse();
    }, [range.start, range.end, weekStart, filteredRows]);

    const activeCalendarDate =
        selectedDate >= range.start && selectedDate <= range.end ? selectedDate : defaultSelectedDate;
    const selectedDayStat = calendarData.byDate.get(activeCalendarDate) || { inc: 0, exp: 0, items: [] };
    const hasFilters = !!(filter || accountFilter || kindFilter || minAmount || maxAmount || search);
    const canSearchAll = scope === "cycle" && Boolean(search.trim());

    function handleScopeChange(next: SearchScope) {
        setScope(next);
        setGlobalLimit(PAGE_SIZE);
    }

    function clearAllFilters() {
        setFilter("");
        setAccountFilter("");
        setKindFilter("");
        setMinAmount("");
        setMaxAmount("");
        setSearch("");
        setGlobalLimit(PAGE_SIZE);
    }

    return (
        <div className="stack">
            <TransactionsToolbar
                data={data}
                month={month}
                startDay={startDay}
                view={view}
                setView={setView}
                scope={scope}
                setScope={handleScopeChange}
                searchingAll={searchingAll}
                reviewCount={data.reviews?.length || 0}
                onPickMonth={onPickMonth}
                search={search}
                setSearch={setSearch}
                filter={filter}
                setFilter={setFilter}
                accountFilter={accountFilter}
                setAccountFilter={setAccountFilter}
                kindFilter={kindFilter}
                setKindFilter={setKindFilter}
                minAmount={minAmount}
                setMinAmount={setMinAmount}
                maxAmount={maxAmount}
                setMaxAmount={setMaxAmount}
                filterOpen={filterOpen}
                setFilterOpen={setFilterOpen}
                filteredCount={filteredRows.length}
                filteredIncome={filteredIncome}
                filteredExpense={filteredExpense}
                onClearFilters={clearAllFilters}
            />

            {view === "reviews" && (
                <ReviewsView
                    data={data}
                    reviews={data.reviews}
                    highlightIds={highlightIds}
                    onSelect={onSelectReview}
                    onResolved={onReviewResolved}
                />
            )}

            {view === "daily" && (
                <>
                    {/* Error slot is reserved only in "Semua waktu" (the only mode that fetches), so the
                        cycle view has no empty gap above the list. */}
                    {scope === "all" && (
                        <p
                            className={`tx-global-error${globalError ? "" : " is-empty"}`}
                            role={globalError ? "alert" : undefined}
                            aria-hidden={globalError ? undefined : "true"}
                        >
                            {globalError || "\u00A0"}
                        </p>
                    )}
                    <DailyLedgerView
                        groups={dailyGroups}
                        accounts={data.accounts}
                        categories={data.categories}
                        highlightIds={highlightIds}
                        hasFilters={hasFilters}
                        canSearchAll={canSearchAll}
                        defaultDate={defaultSelectedDate}
                        onOpenTx={onOpenTx}
                        onAddAtDate={date => onAddAtDate(date)}
                        onClearFilters={clearAllFilters}
                        onSearchAllTime={() => handleScopeChange("all")}
                    />
                    {scope === "all" && globalRows.length >= globalLimit && globalLimit < 500 && (
                        <div style={{ display: "flex", justifyContent: "center" }}>
                            <button
                                type="button"
                                className="btn sm"
                                disabled={searchingAll}
                                onClick={() => setGlobalLimit(v => Math.min(500, v + PAGE_SIZE))}
                            >
                                Muat lebih banyak…
                            </button>
                        </div>
                    )}
                </>
            )}

            {view === "calendar" && scope === "cycle" && (
                <CalendarLedgerView
                    cells={calendarData.cells}
                    weekStart={weekStart}
                    range={range}
                    activeDate={activeCalendarDate}
                    selectedDayStat={selectedDayStat}
                    accounts={data.accounts}
                    categories={data.categories}
                    highlightIds={highlightIds}
                    onSelectDate={setSelectedDate}
                    onOpenTx={onOpenTx}
                    onAddAtDate={onAddAtDate}
                    onScanAtDate={onScanAtDate}
                    onTransferAtDate={onTransferAtDate}
                />
            )}

            {view === "monthly" && scope === "cycle" && (
                <WeeklyLedgerView
                    groups={weeklyGroups}
                    openWeekIdx={openWeekIdx}
                    setOpenWeekIdx={setOpenWeekIdx}
                    accounts={data.accounts}
                    categories={data.categories}
                    highlightIds={highlightIds}
                    onOpenTx={onOpenTx}
                    onAddAtDate={date => onAddAtDate(date)}
                />
            )}
        </div>
    );
}
