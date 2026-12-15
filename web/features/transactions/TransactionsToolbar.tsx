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
        (scope === "all" ? 1 : 0) +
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
                <div className="view-switcher" role="tablist" aria-label="Mode tampilan transaksi">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={view === "daily"}
                        className={view === "daily" ? "active" : ""}
                        onClick={() => setView("daily")}
                    >
                        <List size={15} /> Harian
                    </button>
                    {scope === "cycle" && (
                        <>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={view === "calendar"}
                                className={view === "calendar" ? "active" : ""}
                                onClick={() => setView("calendar")}
                            >
                                <CalendarIcon size={15} /> Kalender
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={view === "monthly"}
                                className={view === "monthly" ? "active" : ""}
                                onClick={() => setView("monthly")}
                            >
                                <Layers size={15} /> Mingguan
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        role="tab"
                        aria-selected={isReviews}
                        className={isReviews ? "active" : ""}
                        onClick={() => setView("reviews")}
                    >
                        <Inbox size={15} /> Tinjauan
                        {reviewCount > 0 && <span className="tab-count-badge">{reviewCount}</span>}
                    </button>
                </div>

                {!isReviews &&
                    (scope === "cycle" ? (
                        <CyclePickerControl month={month} startDay={startDay} onPickMonth={onPickMonth} />
                    ) : (
                        <span className="scope-all-pill">
                            <Globe size={13} /> Menampilkan seluruh waktu
                        </span>
                    ))}
            </div>

            {!isReviews && (
                <>
                    <div className="tx-search-filter-row">
                        <label className="search">
                            <Search size={16} />
                            <input
                                placeholder={
                                    scope === "all"
                                        ? "Cari lintas bulan/tahun (toko, catatan, kategori, nominal)…"
                                        : "Cari transaksi, toko, dompet, atau nominal…"
                                }
                                aria-label="Cari transaksi"
                                value={search}
                                onChange={e => setSearch(e.target.value)}
                            />
                            {search && (
                                <button
                                    type="button"
                                    className="icon-btn sm-icon"
                                    aria-label="Bersihkan pencarian"
                                    onClick={() => setSearch("")}
                                >
                                    <X size={14} />
                                </button>
                            )}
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
                            {scope === "all" && (
                                <button
                                    type="button"
                                    className="filter-pill active"
                                    onClick={() => setScope("cycle")}
                                >
                                    Semua Waktu <X size={12} />
                                </button>
                            )}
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
                            <button
                                type="button"
                                className="text-btn sm"
                                onClick={() => {
                                    onClearFilters();
                                    setScope("cycle");
                                }}
                            >
                                Reset semua
                            </button>
                        </div>
                    )}

                    {filterOpen && (
                        <div className="filter-drawer">
                            <div className="filter-drawer-group">
                                <small className="filter-drawer-label">Cakupan Waktu</small>
                                <div className="segmented-pills scope-toggle" role="group" aria-label="Cakupan pencarian">
                                    <button
                                        type="button"
                                        className={scope === "cycle" ? "active" : ""}
                                        onClick={() => setScope("cycle")}
                                    >
                                        Siklus Ini
                                    </button>
                                    <button
                                        type="button"
                                        className={scope === "all" ? "active" : ""}
                                        onClick={() => {
                                            setScope("all");
                                            if (view !== "daily") setView("daily");
                                        }}
                                    >
                                        Semua Waktu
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
                                    <button
                                        type="button"
                                        className="text-btn sm"
                                        onClick={() => {
                                            onClearFilters();
                                            setScope("cycle");
                                        }}
                                    >
                                        Reset semua filter
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="tx-summary-compact">
                        <span>
                            {searchingAll ? (
                                "Mencari lintas siklus…"
                            ) : (
                                <>
                                    <b>{filteredCount}</b> transaksi
                                </>
                            )}
                        </span>
                        <span>
                            Masuk <strong className="income">+{money(filteredIncome)}</strong>
                        </span>
                        <span>
                            Keluar{" "}
                            <strong className={filteredExpense < 0 ? "income" : "expense-amt"}>
                                {filteredExpense < 0
                                    ? `+${money(Math.abs(filteredExpense))}`
                                    : `−${money(filteredExpense)}`}
                            </strong>
                        </span>
                        <span>
                            Selisih{" "}
                            <strong className={filteredIncome - filteredExpense >= 0 ? "income" : "expense-amt"}>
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
