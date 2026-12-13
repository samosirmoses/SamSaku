"use client";
import {
    Calendar as CalendarIcon,
    Globe,
    Inbox,
    Layers,
    List,
    Search,
    SlidersHorizontal,
    X,
} from "lucide-react";
import { CyclePickerControl } from "../../components/layout/AppChrome";
import { SegInk } from "../../components/ui";
import type { TxViewMode } from "../../components/layout/navigation";
import { type Data, type Transaction, formatDots, kindLabels, money } from "../../lib/domain";

export type SearchScope = "cycle" | "all";

export function TransactionsToolbar({
    data,
    month,
    startDay,
    view,
    setView,
    scope,
    setScope,
    searchingAll,
    reviewCount,
    onPickMonth,
    search,
    setSearch,
    filter,
    setFilter,
    accountFilter,
    setAccountFilter,
    kindFilter,
    setKindFilter,
    minAmount,
    setMinAmount,
    maxAmount,
    setMaxAmount,
    filterOpen,
    setFilterOpen,
    allCategoryNames,
    filteredCount,
    filteredIncome,
    filteredExpense,
    onClearFilters,
}: {
    data: Data;
    month: string;
    startDay: number;
    view: TxViewMode;
    setView: (v: TxViewMode) => void;
    scope: SearchScope;
    setScope: (s: SearchScope) => void;
    searchingAll: boolean;
    reviewCount: number;
    onPickMonth: (m: string) => void;
    search: string;
    setSearch: (v: string) => void;
    filter: string;
    setFilter: (v: string) => void;
    accountFilter: string;
    setAccountFilter: (v: string) => void;
    kindFilter: string;
    setKindFilter: (v: string) => void;
    minAmount: string;
    setMinAmount: (v: string) => void;
    maxAmount: string;
    setMaxAmount: (v: string) => void;
    filterOpen: boolean;
    setFilterOpen: (fn: (v: boolean) => boolean) => void;
    allCategoryNames: string[];
    filteredCount: number;
    filteredIncome: number;
    filteredExpense: number;
    onClearFilters: () => void;
}) {
    const activeFilterCount =
        (filter ? 1 : 0) +
        (accountFilter ? 1 : 0) +
        (kindFilter ? 1 : 0) +
        (minAmount ? 1 : 0) +
        (maxAmount ? 1 : 0);
    const activeAccountObj = accountFilter ? data.accounts.find(a => a.id === accountFilter) : null;
    const isReviews = view === "reviews";

    return (
        <section className="card tx-slim-card">
            <div className="tx-unified-bar">
                <div className="view-switcher is-glide" role="tablist" aria-label="Mode tampilan transaksi">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={view === "daily"}
                        className={view === "daily" ? "active" : ""}
                        onClick={() => setView("daily")}
                    >
                        {view === "daily" && <SegInk id="tx-view" />}
                        <List size={15} /> Harian
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={view === "calendar"}
                        aria-disabled={scope !== "cycle" || undefined}
                        className={view === "calendar" ? "active" : ""}
                        disabled={scope !== "cycle"}
                        title={scope !== "cycle" ? "Hanya tersedia pada cakupan Siklus Ini" : undefined}
                        onClick={() => setView("calendar")}
                    >
                        {view === "calendar" && <SegInk id="tx-view" />}
                        <CalendarIcon size={15} /> Kalender
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={view === "monthly"}
                        aria-disabled={scope !== "cycle" || undefined}
                        className={view === "monthly" ? "active" : ""}
                        disabled={scope !== "cycle"}
                        title={scope !== "cycle" ? "Hanya tersedia pada cakupan Siklus Ini" : undefined}
                        onClick={() => setView("monthly")}
                    >
                        {view === "monthly" && <SegInk id="tx-view" />}
                        <Layers size={15} /> Mingguan
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={isReviews}
                        className={isReviews ? "active" : ""}
                        onClick={() => setView("reviews")}
                    >
                        {view === "reviews" && <SegInk id="tx-view" />}
                        <Inbox size={15} /> Tinjauan
                        {reviewCount > 0 && <span className="tab-count-badge">{reviewCount}</span>}
                    </button>
                </div>

                {!isReviews &&
                    (scope === "cycle" ? (
                        <CyclePickerControl month={month} startDay={startDay} onPickMonth={onPickMonth} />
                    ) : (
                        <button
                            type="button"
                            className="scope-all-pill"
                            onClick={() => setScope("cycle")}
                            aria-label="Kembali ke siklus ini"
                            title="Kembali ke siklus ini"
                        >
                            <Globe size={13} /> Seluruh waktu <X size={13} aria-hidden="true" />
                        </button>
                    ))}
            </div>

            {!isReviews && (
                <>
                    <div className="tx-search-filter-row">
                        <label className="search">
                            <Search size={16} />
                            <input
                                placeholder={
                                    scope === "all" ? "Cari di seluruh waktu…" : "Cari transaksi…"
                                }
                                aria-label="Cari transaksi"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                            />
                            <button
                                type="button"
                                className={`icon-btn sm-icon tx-search-clear${search ? "" : " is-hidden"}`}
                                aria-label="Bersihkan pencarian"
                                aria-hidden={!search ? "true" : undefined}
                                tabIndex={!search ? -1 : undefined}
                                disabled={!search}
                                onClick={() => setSearch("")}
                            >
                                <X size={14} />
                            </button>
                        </label>


                        <button
                            type="button"
                            className={"btn filter-toggle-btn " + (filterOpen || activeFilterCount > 0 ? "active" : "")}
                            onClick={() => setFilterOpen(v => !v)}
                        >
                            <SlidersHorizontal size={15} />
                            <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
                        </button>
                    </div>

                    {!filterOpen && activeFilterCount > 0 && (
                        <div className="active-filters-strip">
                            {activeAccountObj && (
                                <button
                                    type="button"
                                    className="filter-pill active"
                                    onClick={() => setAccountFilter("")}
                                >
                                    Dompet: {activeAccountObj.name} <X size={12} />
                                </button>
                            )}
                            {kindFilter && (
                                <button type="button" className="filter-pill active" onClick={() => setKindFilter("")}>
                                    Jenis: {kindLabels[kindFilter as Transaction["kind"]]} <X size={12} />
                                </button>
                            )}
                            {filter && (
                                <button type="button" className="filter-pill active" onClick={() => setFilter("")}>
                                    Kategori: {filter} <X size={12} />
                                </button>
                            )}
                            {(minAmount || maxAmount) && (
                                <button
                                    type="button"
                                    className="filter-pill active"
                                    onClick={() => {
                                        setMinAmount("");
                                        setMaxAmount("");
                                    }}
                                >
                                    Nominal: {minAmount ? money(Number(minAmount)) : "0"} –{" "}
                                    {maxAmount ? money(Number(maxAmount)) : "∞"} <X size={12} />
                                </button>
                            )}
                            <button type="button" className="text-btn sm" onClick={onClearFilters}>
                                Reset semua
                            </button>
                        </div>
                    )}

                    {filterOpen && (
                        <div className="filter-drawer">
                            {/* Cakupan lives here (not in the search row) so the bar above the list stays one line. */}
                            <div className="filter-drawer-group">
                                <small className="filter-drawer-label">Cakupan</small>
                                <div className="quick-filter-pills wrap" role="group" aria-label="Cakupan pencarian">
                                    <button
                                        type="button"
                                        className={"filter-pill " + (scope === "cycle" ? "active" : "")}
                                        aria-pressed={scope === "cycle"}
                                        onClick={() => setScope("cycle")}
                                    >
                                        Siklus ini
                                    </button>
                                    <button
                                        type="button"
                                        className={"filter-pill " + (scope === "all" ? "active" : "")}
                                        aria-pressed={scope === "all"}
                                        onClick={() => {
                                            setScope("all");
                                            if (view !== "daily") setView("daily");
                                        }}
                                    >
                                        Semua waktu
                                    </button>
                                </div>
                            </div>

                            <div className="filter-drawer-group">
                                <small className="filter-drawer-label">Dompet</small>
                                <div className="quick-filter-pills wrap">
                                    <button
                                        type="button"
                                        className={"filter-pill " + (!accountFilter ? "active" : "")}
                                        onClick={() => setAccountFilter("")}
                                    >
                                        Semua Dompet
                                    </button>
                                    {data.accounts.map(a => (
                                        <button
                                            type="button"
                                            key={a.id}
                                            className={"filter-pill " + (accountFilter === a.id ? "active" : "")}
                                            onClick={() => setAccountFilter(accountFilter === a.id ? "" : a.id)}
                                        >
                                            {a.name}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="filter-drawer-row">
                                <div className="filter-drawer-group">
                                    <small className="filter-drawer-label">Jenis Transaksi</small>
                                    <div className="quick-filter-pills wrap">
                                        {(["", "expense", "income", "transfer", "refund"] as const).map(k => (
                                            <button
                                                type="button"
                                                key={k || "all"}
                                                className={`filter-pill ${k} ${kindFilter === k ? "active" : ""}`}
                                                onClick={() => setKindFilter(kindFilter === k ? "" : k)}
                                            >
                                                {k ? kindLabels[k] : "Semua"}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="filter-drawer-group">
                                    <small className="filter-drawer-label">Kategori</small>
                                    <select
                                        aria-label="Filter kategori"
                                        value={filter}
                                        onChange={e => setFilter(e.target.value)}
                                    >
                                        <option value="">Semua kategori</option>
                                        {allCategoryNames.map(c => (
                                            <option key={c} value={c}>
                                                {c}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="form-pair">
                                <div className="filter-drawer-group">
                                    <small className="filter-drawer-label">Nominal minimal (Rp)</small>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        placeholder="0"
                                        value={formatDots(minAmount)}
                                        onChange={e => setMinAmount(e.target.value.replace(/\D/g, ""))}
                                    />
                                </div>
                                <div className="filter-drawer-group">
                                    <small className="filter-drawer-label">Nominal maksimal (Rp)</small>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        placeholder="Tanpa batas"
                                        value={formatDots(maxAmount)}
                                        onChange={e => setMaxAmount(e.target.value.replace(/\D/g, ""))}
                                    />
                                </div>
                            </div>

                            {activeFilterCount > 0 && (
                                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                    <button type="button" className="text-btn sm" onClick={onClearFilters}>
                                        Reset semua filter
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="tx-summary-compact">
                        <span className="tx-summary-count">
                            {searchingAll ? (
                                "Mencari lintas siklus…"
                            ) : (
                                <>
                                    <b>{filteredCount}</b> transaksi
                                </>
                            )}
                        </span>
                        <span className="summary-dot">·</span>
                        <span>
                            Masuk <strong className="income">+{money(filteredIncome)}</strong>
                        </span>
                        <span className="summary-dot">·</span>
                        <span>
                            Keluar{" "}
                            <strong className={filteredExpense < 0 ? "income" : ""}>
                                {filteredExpense < 0
                                    ? `+${money(Math.abs(filteredExpense))}`
                                    : `−${money(filteredExpense)}`}
                            </strong>
                        </span>
                        <span className="summary-dot">·</span>
                        <span>
                            Selisih{" "}
                            <strong className={filteredIncome - filteredExpense >= 0 ? "income" : ""}>
                                {filteredIncome - filteredExpense > 0 ? "+" : ""}
                                {money(filteredIncome - filteredExpense)}
                            </strong>
                        </span>
                    </div>
                </>
            )}
        </section>
    );
}
