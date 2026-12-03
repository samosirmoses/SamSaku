"use client";
import {
    BarChart3, CalendarDays, Camera, ChevronDown, ChevronLeft, ChevronRight, Eye, EyeOff,
    Home, Inbox, Lock, LogIn, LogOut, Menu, Moon, Plus, ReceiptText, RefreshCw,
    Settings as SettingsIcon, Sun, Target, Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ThemeMode } from "../../hooks/useTheme";
import { usePrivacy } from "../../hooks/usePrivacy";
import { cycleMonthForDate, formatRelativeSync, monthLabel, periodRangeLabel, shiftMonth, today } from "../../lib/domain";
import { NAV_LINKS, PAGE_LABELS, type Page } from "./navigation";

export function SidebarNav({
    page,
    authed,
    reviewCount = 0,
    onNav,
    onAuthAction,
}: {
    page: Page;
    authed: boolean;
    reviewCount?: number;
    onNav: (p: Page) => void;
    onAuthAction: () => void;
}) {
    return (
        <>
            <div className="brand">
                <img src="/icon.svg" alt="" width="34" height="34" />
                <span>SamSaku</span>
            </div>
            <nav aria-label="Menu utama" className="side-links">
                {NAV_LINKS.map(({ page: p, icon: Icon }, i) => (
                    <button
                        key={p}
                        className={(page === p ? "active " : "") + (i === 4 ? "section-break" : "")}
                        aria-current={page === p ? "page" : undefined}
                        onClick={() => onNav(p)}
                    >
                        <Icon size={18} strokeWidth={1.8} />
                        <span className="side-link-label">{PAGE_LABELS[p]}</span>
                        {p === "transactions" && reviewCount > 0 && <span className="nav-badge">{reviewCount}</span>}
                    </button>
                ))}
            </nav>
            <div className="sidebar-footer">
                <button onClick={onAuthAction}>
                    {authed ? <LogOut size={17} /> : <LogIn size={17} />}{" "}
                    {authed ? "Keluar dari server" : "Hubungkan server"}
                </button>
            </div>
        </>
    );
}

export function Topbar({
    page,
    theme,
    ready,
    demoMode,
    live,
    offlineMode = false,
    lockEnabled = false,
    refreshing = false,
    lastSyncedAt = null,
    reviewCount = 0,
    onOpenMenu,
    onToggleTheme,
    onOpenMasters,
    onOpenSettings,
    onOpenReviews,
    onOpenLogin,
    onLockNow,
    onRefresh,
}: {
    page: Page;
    theme: ThemeMode;
    ready: boolean;
    demoMode: boolean;
    live: boolean;
    offlineMode?: boolean;
    lockEnabled?: boolean;
    refreshing?: boolean;
    lastSyncedAt?: number | null;
    reviewCount?: number;
    onOpenMenu: () => void;
    onToggleTheme: (next: ThemeMode) => void;
    onOpenMasters: () => void;
    onOpenSettings: () => void;
    onOpenReviews?: () => void;
    onOpenLogin: () => void;
    onLockNow?: () => void;
    onRefresh?: () => void;
}) {
    const { hidden, togglePrivacy } = usePrivacy();
    const [nowMs, setNowMs] = useState(() => Date.now());

    useEffect(() => {
        if (!lastSyncedAt) return;
        setNowMs(Date.now());
        const id = setInterval(() => setNowMs(Date.now()), 30_000);
        return () => clearInterval(id);
    }, [lastSyncedAt]);

    const syncLabel = lastSyncedAt ? formatRelativeSync(lastSyncedAt, nowMs) : "";

    return (
        <header className="topbar">
            <div className="crumb">
                <button className="icon-btn mobile-menu" aria-label="Buka navigasi" onClick={onOpenMenu}>
                    <Menu size={20} />
                </button>
                <span className="desktop-crumb">SamSaku</span>
                <ChevronRight className="desktop-crumb" size={13} />
                <strong>{PAGE_LABELS[page]}</strong>
                {refreshing ? (
                    <span className="syncing-pill" aria-live="polite">
                        <RefreshCw size={12} className="spin-icon" /> Sinkron…
                    </span>
                ) : (
                    syncLabel &&
                    !demoMode && (
                        <button
                            type="button"
                            className="syncing-pill sync-fresh-btn"
                            title={`Terakhir disinkronkan ${syncLabel}. Klik untuk muat ulang.`}
                            onClick={() => onRefresh?.()}
                        >
                            <RefreshCw size={11} />
                            <span>{syncLabel}</span>
                        </button>
                    )
                )}
            </div>
            <div className="top-actions">
                {reviewCount > 0 && onOpenReviews && (
                    <button
                        type="button"
                        className="review-top-pill"
                        title="Ada bukti/draf baru menunggu keputusan"
                        onClick={onOpenReviews}
                    >
                        <Inbox size={14} />
                        <span>{reviewCount} Draf</span>
                    </button>
                )}
                {lockEnabled && onLockNow && (
                    <button
                        type="button"
                        className="icon-btn"
                        title="Kunci layar SamSaku sekarang"
                        aria-label="Kunci layar SamSaku"
                        onClick={onLockNow}
                    >
                        <Lock size={17} />
                    </button>
                )}
                <button
                    type="button"
                    className={"icon-btn" + (hidden ? " active-icon" : "")}
                    title={hidden ? "Tampilkan saldo (Alt+H)" : "Sembunyikan saldo / Mode Privasi (Alt+H)"}
                    aria-label={hidden ? "Tampilkan nominal saldo" : "Sembunyikan nominal saldo"}
                    aria-pressed={hidden}
                    onClick={togglePrivacy}
                >
                    {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
                <button
                    type="button"
                    className={"icon-btn" + (page === "masters" ? " active-icon" : "")}
                    title="Dompet & Kategori"
                    aria-label="Dompet dan Kategori"
                    onClick={onOpenMasters}
                >
                    <Wallet size={18} />
                </button>
                <button
                    type="button"
                    className={"icon-btn" + (page === "settings" ? " active-icon" : "")}
                    title="Pengaturan & Data"
                    aria-label="Pengaturan dan Data"
                    onClick={onOpenSettings}
                >
                    <SettingsIcon size={18} />
                </button>
                <button
                    type="button"
                    className="icon-btn"
                    title={theme === "dark" ? "Ganti ke Mode Terang" : "Ganti ke Mode Gelap"}
                    aria-label="Ganti tema tampilan"
                    onClick={() => onToggleTheme(theme === "dark" ? "light" : "dark")}
                >
                    {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
                </button>
                {ready && (
                    <button
                        onClick={onOpenLogin}
                        className="account-badge"
                        title={syncLabel ? `Terakhir diperbarui: ${syncLabel}` : undefined}
                    >
                        <span
                            className={
                                "dot " +
                                (offlineMode
                                    ? "offline"
                                    : !demoMode
                                      ? live
                                          ? "online live"
                                          : "online"
                                      : "")
                            }
                        />
                        {demoMode ? "Sandbox" : offlineMode ? "Offline" : live ? "Live" : "Terhubung"}
                    </button>
                )}
            </div>
        </header>
    );
}

export function CyclePickerControl({
    month,
    startDay,
    onPickMonth,
}: {
    month: string;
    startDay: number;
    onPickMonth: (m: string) => void;
}) {
    const currentCycleMonth = cycleMonthForDate(today(), startDay);
    const isCurrentMonth = month === currentCycleMonth;

    return (
        <div className="cycle-picker">
            <button
                type="button"
                className="icon-btn cycle-arrow"
                aria-label="Periode sebelumnya"
                onClick={() => onPickMonth(shiftMonth(month, -1))}
            >
                <ChevronLeft size={17} />
            </button>
            <label className="month-btn">
                <CalendarDays size={15} />
                <span>{monthLabel(month)}</span>
                <ChevronDown size={13} />
                <input
                    aria-label="Bulan tampilan"
                    type="month"
                    value={month}
                    onChange={e => e.target.value && onPickMonth(e.target.value)}
                />
            </label>
            <button
                type="button"
                className="icon-btn cycle-arrow"
                aria-label="Periode berikutnya"
                onClick={() => onPickMonth(shiftMonth(month, 1))}
            >
                <ChevronRight size={17} />
            </button>
            {!isCurrentMonth && (
                <button
                    type="button"
                    className="btn sm cycle-today-btn"
                    onClick={() => onPickMonth(currentCycleMonth)}
                >
                    Hari Ini
                </button>
            )}
        </div>
    );
}

export function PageHeader({
    page,
    month,
    startDay,
    onPickMonth,
    onScanReceipt,
    onNewEntry,
}: {
    page: Page;
    month: string;
    startDay: number;
    onPickMonth: (m: string) => void;
    onScanReceipt: () => void;
    onNewEntry: () => void;
}) {
    const showCyclePicker = ["home", "budgets", "stats"].includes(page) && !!month;
    return (
        <div className={"page-heading" + (page === "transactions" ? " compact" : "")}>
            <div>
                <h1>{page === "home" ? "Ringkasan Keuangan" : PAGE_LABELS[page]}</h1>
                {(showCyclePicker || page === "transactions") && month && (
                    <p>
                        Siklus aktif: <b>{periodRangeLabel(month, startDay)}</b>
                        {startDay !== 1 ? ` (Mulai tgl ${startDay})` : ""}
                    </p>
                )}
            </div>
            <div className="heading-actions">
                {showCyclePicker && (
                    <CyclePickerControl month={month} startDay={startDay} onPickMonth={onPickMonth} />
                )}
                {["home", "transactions"].includes(page) && (
                    <>
                        <button className="btn desktop-only-action" onClick={onScanReceipt}>
                            <Camera size={16} /> Foto struk
                        </button>
                        <button className="btn primary desktop-only-action" onClick={onNewEntry}>
                            <Plus size={16} /> Catat transaksi
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}

export function BottomNav({
    page,
    reviewCount = 0,
    onNav,
    onNewEntry,
}: {
    page: Page;
    reviewCount?: number;
    onNav: (p: Page) => void;
    onNewEntry: () => void;
}) {
    return (
        <nav className="bottom-nav" aria-label="Navigasi bawah">
            <button
                aria-current={page === "home" ? "page" : undefined}
                className={page === "home" ? "active" : ""}
                onClick={() => onNav("home")}
            >
                <Home size={19} />
                <span>Ringkasan</span>
            </button>
            <button
                aria-current={page === "transactions" ? "page" : undefined}
                className={page === "transactions" ? "active" : ""}
                onClick={() => onNav("transactions")}
            >
                <span className="bottom-nav-icon-wrap">
                    <ReceiptText size={19} />
                    {reviewCount > 0 && <span className="bottom-nav-dot">{reviewCount}</span>}
                </span>
                <span>Transaksi</span>
            </button>
            <button
                type="button"
                className="bottom-nav-add"
                aria-label="Catat transaksi baru"
                onClick={onNewEntry}
            >
                <span className="bottom-nav-add-circle">
                    <Plus size={22} strokeWidth={2.5} />
                </span>
                <span>Catat</span>
            </button>
            <button
                aria-current={page === "budgets" ? "page" : undefined}
                className={page === "budgets" ? "active" : ""}
                onClick={() => onNav("budgets")}
            >
                <Target size={19} />
                <span>Rencana</span>
            </button>
            <button
                aria-current={page === "stats" ? "page" : undefined}
                className={page === "stats" ? "active" : ""}
                onClick={() => onNav("stats")}
            >
                <BarChart3 size={19} />
                <span>Wawasan</span>
            </button>
        </nav>
    );
}
