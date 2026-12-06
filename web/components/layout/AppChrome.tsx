"use client";
import {
    ArrowLeft, BarChart3, CalendarDays, Camera, ChevronDown, ChevronLeft, ChevronRight,
    Home, Lock, LogOut, Moon, Plus, ReceiptText, RefreshCw, Sun, User as UserIcon, Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ThemeMode } from "../../hooks/useTheme";
import { type AuthUser, cycleMonthForDate, formatRelativeSync, monthLabel, periodRangeLabel, shiftMonth, today } from "../../lib/domain";
import { NAV_LINKS, PAGE_LABELS, type Page } from "./navigation";

function userInitials(user?: AuthUser | null, demoMode?: boolean): string {
    if (demoMode) return "DM";
    const name = (user?.display_name || user?.username || "SK").trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
}

export function SidebarNav({
    page,
    user,
    demoMode,
    reviewCount = 0,
    onNav,
    onNewEntry,
    onOpenProfile,
    onAuthAction,
}: {
    page: Page;
    user?: AuthUser | null;
    demoMode: boolean;
    reviewCount?: number;
    onNav: (p: Page) => void;
    onNewEntry: () => void;
    onOpenProfile: () => void;
    onAuthAction: () => void;
}) {
    return (
        <>
            <div className="brand">
                <img src="/icon.svg" alt="" width="34" height="34" />
                <div className="brand-copy">
                    <span>SamSaku</span>
                    <small>{demoMode ? "Mode Simulasi" : user?.display_name || "Buku Kas"}</small>
                </div>
            </div>

            <button type="button" className="btn primary sidebar-add-btn" onClick={onNewEntry}>
                <Plus size={17} strokeWidth={2.4} />
                <span>Catat Transaksi</span>
            </button>

            <nav aria-label="Menu utama" className="side-links">
                {NAV_LINKS.map(({ page: p, icon: Icon }) => (
                    <button
                        key={p}
                        type="button"
                        className={page === p ? "active" : ""}
                        aria-current={page === p ? "page" : undefined}
                        onClick={() => onNav(p)}
                    >
                        <Icon size={18} strokeWidth={1.85} />
                        <span className="side-link-label">{PAGE_LABELS[p]}</span>
                        {p === "transactions" && reviewCount > 0 && <span className="nav-badge">{reviewCount}</span>}
                    </button>
                ))}
            </nav>

            <div className="sidebar-footer">
                <button
                    type="button"
                    className={page === "profile" ? "active" : ""}
                    onClick={onOpenProfile}
                >
                    <UserIcon size={17} />
                    <span>Profil &amp; Pengaturan</span>
                </button>
                <button type="button" onClick={onAuthAction}>
                    <LogOut size={17} />
                    <span>{demoMode ? "Masuk Akun" : "Keluar"}</span>
                </button>
            </div>
        </>
    );
}

export function Topbar({
    page,
    canGoBack,
    onGoBack,
    theme,
    demoMode,
    user,
    live,
    offlineMode = false,
    lockEnabled = false,
    refreshing = false,
    lastSyncedAt = null,
    onToggleTheme,
    onOpenProfile,
    onLockNow,
    onRefresh,
}: {
    page: Page;
    canGoBack: boolean;
    onGoBack: () => void;
    theme: ThemeMode;
    demoMode: boolean;
    user?: AuthUser | null;
    live: boolean;
    offlineMode?: boolean;
    lockEnabled?: boolean;
    refreshing?: boolean;
    lastSyncedAt?: number | null;
    onToggleTheme: (next: ThemeMode) => void;
    onOpenProfile: () => void;
    onLockNow?: () => void;
    onRefresh?: () => void;
}) {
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
                {canGoBack ? (
                    <button
                        type="button"
                        className="back-nav-btn"
                        aria-label="Kembali"
                        onClick={onGoBack}
                    >
                        <ArrowLeft size={18} />
                        <span>Kembali</span>
                    </button>
                ) : (
                    <span className="mobile-brand-mini">
                        <img src="/icon.svg" alt="" width="24" height="24" />
                        <strong>{PAGE_LABELS[page]}</strong>
                    </span>
                )}
                {!canGoBack && <strong className="desktop-page-crumb">{PAGE_LABELS[page]}</strong>}
                {refreshing ? (
                    <span className="syncing-pill" aria-live="polite">
                        <RefreshCw size={11} className="spin-icon" /> Sinkron…
                    </span>
                ) : (
                    !demoMode &&
                    syncLabel && (
                        <button
                            type="button"
                            className="syncing-pill sync-fresh-btn"
                            title={`Terakhir diperbarui ${syncLabel}. Ketuk untuk muat ulang.`}
                            onClick={() => onRefresh?.()}
                        >
                            <span className={"status-dot " + (offlineMode ? "offline" : live ? "live" : "online")} />
                            <span>{offlineMode ? "Offline" : syncLabel}</span>
                        </button>
                    )
                )}
            </div>

            <div className="top-actions">
                {lockEnabled && onLockNow && (
                    <button
                        type="button"
                        className="icon-btn"
                        title="Kunci layar sekarang"
                        aria-label="Kunci layar"
                        onClick={onLockNow}
                    >
                        <Lock size={17} />
                    </button>
                )}
                <button
                    type="button"
                    className="icon-btn"
                    title={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
                    aria-label="Ganti tema"
                    onClick={() => onToggleTheme(theme === "dark" ? "light" : "dark")}
                >
                    {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
                </button>
                <button
                    type="button"
                    className={"profile-avatar-btn" + (page === "profile" ? " active" : "")}
                    title="Profil & Pengaturan"
                    aria-label="Buka Profil dan Pengaturan"
                    onClick={onOpenProfile}
                >
                    <span>{userInitials(user, demoMode)}</span>
                </button>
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
                <CalendarDays size={14} />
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
                    Bulan Ini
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
    const showCyclePicker = ["home", "analytics"].includes(page) && !!month;
    if (page === "profile" || page === "wealth") {
        return (
            <div className="page-heading compact">
                <div>
                    <h1>{PAGE_LABELS[page]}</h1>
                </div>
            </div>
        );
    }
    return (
        <div className={"page-heading" + (page === "transactions" ? " compact" : "")}>
            <div>
                <h1>{page === "home" ? "Beranda" : PAGE_LABELS[page]}</h1>
                {(showCyclePicker || page === "transactions") && month && (
                    <p>
                        Siklus {periodRangeLabel(month, startDay)}
                        {startDay !== 1 ? ` · Mulai tgl ${startDay}` : ""}
                    </p>
                )}
            </div>
            <div className="heading-actions">
                {showCyclePicker && (
                    <CyclePickerControl month={month} startDay={startDay} onPickMonth={onPickMonth} />
                )}
                {page === "home" && (
                    <button type="button" className="btn desktop-only-action" onClick={onScanReceipt}>
                        <Camera size={15} /> Scan Struk
                    </button>
                )}
                {page === "transactions" && (
                    <button type="button" className="btn primary desktop-only-action" onClick={onNewEntry}>
                        <Plus size={15} /> Catat
                    </button>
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
        <nav className="bottom-nav" aria-label="Navigasi utama">
            <button
                type="button"
                aria-current={page === "home" ? "page" : undefined}
                className={page === "home" ? "active" : ""}
                onClick={() => onNav("home")}
            >
                <Home size={20} strokeWidth={page === "home" ? 2.2 : 1.8} />
                <span>Beranda</span>
            </button>
            <button
                type="button"
                aria-current={page === "transactions" ? "page" : undefined}
                className={page === "transactions" ? "active" : ""}
                onClick={() => onNav("transactions")}
            >
                <span className="bottom-nav-icon-wrap">
                    <ReceiptText size={20} strokeWidth={page === "transactions" ? 2.2 : 1.8} />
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
                type="button"
                aria-current={page === "analytics" ? "page" : undefined}
                className={page === "analytics" ? "active" : ""}
                onClick={() => onNav("analytics")}
            >
                <BarChart3 size={20} strokeWidth={page === "analytics" ? 2.2 : 1.8} />
                <span>Analisa</span>
            </button>
            <button
                type="button"
                aria-current={page === "wealth" ? "page" : undefined}
                className={page === "wealth" ? "active" : ""}
                onClick={() => onNav("wealth")}
            >
                <Wallet size={20} strokeWidth={page === "wealth" ? 2.2 : 1.8} />
                <span>Dompet</span>
            </button>
        </nav>
    );
}
