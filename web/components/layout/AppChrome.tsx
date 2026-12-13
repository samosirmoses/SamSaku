"use client";
import {
    ArrowLeft, CalendarDays, Camera, ChevronDown, ChevronLeft, ChevronRight,
    Lock, LogOut, Moon, Plus, RefreshCw, Sun, User as UserIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ThemeMode } from "../../hooks/useTheme";
import { type AuthUser, cycleMonthForDate, formatRelativeSync, monthLabel, periodRangeLabel, shiftMonth, today } from "../../lib/domain";
import { CYCLE_PAGES, NAV_GROUPS, PAGE_ICONS, PAGE_LABELS, type Page } from "./navigation";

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
    dueBillsCount = 0,
    onNav,
    onNewEntry,
    onOpenProfile,
    onAuthAction,
}: {
    page: Page;
    user?: AuthUser | null;
    demoMode: boolean;
    reviewCount?: number;
    dueBillsCount?: number;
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
                {NAV_GROUPS.map(group => (
                    <div key={group.label || "main"} className="side-link-group">
                        {group.label && <span className="side-group-label">{group.label}</span>}
                        {group.pages.map(p => {
                            const Icon = PAGE_ICONS[p];
                            return (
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
                                    {p === "bills" && dueBillsCount > 0 && <span className="nav-badge">{dueBillsCount}</span>}
                                </button>
                            );
                        })}
                    </div>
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
                <CalendarDays size={14} className="month-btn-icon" />
                <span className="label-long">{monthLabel(month)}</span>
                <span className="label-short">
                    {new Date(month + "-01T12:00:00").toLocaleDateString("id-ID", { month: "short", year: "numeric" })}
                </span>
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
            <button
                type="button"
                className={`btn sm cycle-today-btn${isCurrentMonth ? " is-hidden" : ""}`}
                aria-hidden={isCurrentMonth ? "true" : undefined}
                tabIndex={isCurrentMonth ? -1 : undefined}
                onClick={() => onPickMonth(currentCycleMonth)}
            >
                Bulan Ini
            </button>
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
    const showCyclePicker = CYCLE_PAGES.includes(page) && !!month;
    if (!showCyclePicker && page !== "transactions") {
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
                        {/* Phones show the range without year next to a compact month picker (same row as h1). */}
                        <span className="label-long">
                            Siklus {periodRangeLabel(month, startDay)}
                            {startDay !== 1 ? ` · Mulai tgl ${startDay}` : ""}
                        </span>
                        <span className="label-short">{periodRangeLabel(month, startDay).replace(/\s\d{4}$/, "")}</span>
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
