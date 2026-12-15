"use client";
import type { TxViewMode } from "../../components/layout/navigation";
import { FILTER_ADMIN_FEE, FILTER_UNCATEGORIZED, buildTree, flattenTree } from "../../lib/categoryTree";
import { type Data, formatDots, kindLabels } from "../../lib/domain";
import type { SearchScope } from "./TransactionsToolbar";

export function TransactionsFilterDrawer({
    data,
    view,
    setView,
    scope,
    setScope,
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
    activeFilterCount,
    onClearFilters,
}: {
    data: Data;
    view: TxViewMode;
    setView: (v: TxViewMode) => void;
    scope: SearchScope;
    setScope: (s: SearchScope) => void;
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
    activeFilterCount: number;
    onClearFilters: () => void;
}) {
    const expenseNodes = flattenTree(
        buildTree(data.categories.filter(c => c.kind === "expense" && (!c.archived || c.id === filter)))
    );
    const incomeNodes = flattenTree(
        buildTree(data.categories.filter(c => c.kind === "income" && (!c.archived || c.id === filter)))
    );

    return (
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
                    <select aria-label="Filter kategori" value={filter} onChange={e => setFilter(e.target.value)}>
                        <option value="">Semua kategori</option>
                        {expenseNodes.length > 0 && (
                            <optgroup label="Pengeluaran">
                                {expenseNodes.map(n => (
                                    <option key={n.id} value={n.id}>
                                        {"\u2003".repeat(n.depth)}
                                        {n.depth ? "↳ " : ""}
                                        {n.name}
                                        {n.archived ? " (Arsip)" : ""}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                        {incomeNodes.length > 0 && (
                            <optgroup label="Pemasukan">
                                {incomeNodes.map(n => (
                                    <option key={n.id} value={n.id}>
                                        {"\u2003".repeat(n.depth)}
                                        {n.depth ? "↳ " : ""}
                                        {n.name}
                                        {n.archived ? " (Arsip)" : ""}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                        <optgroup label="Khusus">
                            <option value={FILTER_UNCATEGORIZED}>Belum dikategorikan</option>
                            <option value={FILTER_ADMIN_FEE}>Biaya admin</option>
                        </optgroup>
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
    );
}
