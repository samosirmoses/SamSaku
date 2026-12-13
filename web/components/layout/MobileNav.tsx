"use client";
import {
    ArrowLeftRight, CalendarClock, Camera, Home, LayoutGrid, Minus, PiggyBank, Plus, ReceiptText, Target, TrendingUp,
} from "lucide-react";
import { useRef } from "react";
import { type Data, isAssetAccount } from "../../lib/domain";
import { Modal, SegInk } from "../ui";
import type { EntryPreset } from "./AppDialogs";
import { MENU_PAGES, PAGE_ICONS, PAGE_LABELS, type Page } from "./navigation";

export function BottomNav({
    page,
    reviewCount = 0,
    menuBadge = 0,
    onNav,
    onNewEntry,
    onOpenQuick,
    onOpenMenu,
}: {
    page: Page;
    reviewCount?: number;
    menuBadge?: number;
    onNav: (p: Page) => void;
    /** Tap: open the entry form straight on "Keluar" (the most frequent job). */
    onNewEntry: () => void;
    /** Long-press / right-click: the quick-action sheet (scan, beli aset, bayar tagihan, sisihkan tabungan). */
    onOpenQuick?: () => void;
    onOpenMenu: () => void;
}) {
    const menuActive = (MENU_PAGES as Page[]).includes(page);
    const pressTimer = useRef<number | null>(null);
    const longPressed = useRef(false);
    const clearPress = () => {
        if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
        pressTimer.current = null;
    };
    return (
        <nav className="bottom-nav" aria-label="Navigasi utama">
            <button
                type="button"
                aria-current={page === "home" ? "page" : undefined}
                className={page === "home" ? "active" : ""}
                onClick={() => onNav("home")}
            >
                {page === "home" && <SegInk id="bottom-nav" />}
                <Home size={20} strokeWidth={page === "home" ? 2.2 : 1.8} />
                <span>Beranda</span>
            </button>
            <button
                type="button"
                aria-current={page === "transactions" ? "page" : undefined}
                className={page === "transactions" ? "active" : ""}
                onClick={() => onNav("transactions")}
            >
                {page === "transactions" && <SegInk id="bottom-nav" />}
                <span className="bottom-nav-icon-wrap">
                    <ReceiptText size={20} strokeWidth={page === "transactions" ? 2.2 : 1.8} />
                    {reviewCount > 0 && <span className="bottom-nav-dot">{reviewCount}</span>}
                </span>
                <span>Transaksi</span>
            </button>
            <button
                type="button"
                className="bottom-nav-add"
                aria-label="Catat transaksi"
                onPointerDown={() => {
                    longPressed.current = false;
                    if (!onOpenQuick) return;
                    clearPress();
                    pressTimer.current = window.setTimeout(() => {
                        longPressed.current = true;
                        onOpenQuick();
                    }, 500);
                }}
                onPointerUp={clearPress}
                onPointerLeave={clearPress}
                onPointerCancel={clearPress}
                onContextMenu={e => {
                    if (!onOpenQuick) return;
                    e.preventDefault();
                    clearPress();
                    if (!longPressed.current) onOpenQuick();
                    longPressed.current = true;
                }}
                onClick={() => {
                    if (longPressed.current) {
                        longPressed.current = false;
                        return;
                    }
                    onNewEntry();
                }}
            >
                <span className="bottom-nav-add-circle">
                    <Plus size={22} strokeWidth={2.5} />
                </span>
                <span>Catat</span>
            </button>
            <button
                type="button"
                aria-current={page === "budgets" ? "page" : undefined}
                className={page === "budgets" ? "active" : ""}
                onClick={() => onNav("budgets")}
            >
                {page === "budgets" && <SegInk id="bottom-nav" />}
                <Target size={20} strokeWidth={page === "budgets" ? 2.2 : 1.8} />
                <span>Anggaran</span>
            </button>
            <button
                type="button"
                aria-current={menuActive ? "page" : undefined}
                className={menuActive ? "active" : ""}
                aria-label="Menu lainnya: tagihan, tabungan, dompet, aset, analisa, kategori"
                onClick={onOpenMenu}
            >
                {menuActive && <SegInk id="bottom-nav" />}
                <span className="bottom-nav-icon-wrap">
                    <LayoutGrid size={20} strokeWidth={menuActive ? 2.2 : 1.8} />
                    {menuBadge > 0 && <span className="bottom-nav-dot">{menuBadge}</span>}
                </span>
                <span>{menuActive ? PAGE_LABELS[page].split(" ")[0] : "Menu"}</span>
            </button>
        </nav>
    );
}

/** Mobile "Menu" grid sheet: every focused page that is not in the bottom bar. */
export function MenuSheet({
    page,
    badges,
    onNav,
    onClose,
}: {
    page: Page;
    badges: Partial<Record<Page, number>>;
    onNav: (p: Page) => void;
    onClose: () => void;
}) {
    return (
        <Modal title="Menu" subtitle="Semua fitur SamSaku dalam satu ketukan" onClose={onClose}>
            <div className="menu-grid">
                {MENU_PAGES.map(p => {
                    const Icon = PAGE_ICONS[p];
                    return (
                        <button
                            key={p}
                            type="button"
                            className={"menu-grid-cell" + (page === p ? " active" : "")}
                            onClick={() => {
                                onClose();
                                onNav(p);
                            }}
                        >
                            <span className="cat-squircle menu-grid-icon">
                                <Icon size={20} />
                                {(badges[p] || 0) > 0 && <span className="bottom-nav-dot">{badges[p]}</span>}
                            </span>
                            <span>{PAGE_LABELS[p]}</span>
                        </button>
                    );
                })}
            </div>
        </Modal>
    );
}

export type QuickAction = "expense" | "income" | "transfer" | "scan" | "asset" | "bill" | "saving";

/** [+] action sheet: daily entry first, then the less frequent money moves (asset purchase, bill, saving). */
export function QuickActionSheet({ onPick, onClose }: { onPick: (a: QuickAction) => void; onClose: () => void }) {
    const pick = (a: QuickAction) => {
        onClose();
        onPick(a);
    };
    return (
        <Modal title="Catat" onClose={onClose}>
            <div className="quick-action-primary">
                <button type="button" className="quick-action-big expense" onClick={() => pick("expense")}>
                    <Minus size={20} /> <span>Pengeluaran</span>
                </button>
                <button type="button" className="quick-action-big income" onClick={() => pick("income")}>
                    <Plus size={20} /> <span>Pemasukan</span>
                </button>
                <button type="button" className="quick-action-big transfer" onClick={() => pick("transfer")}>
                    <ArrowLeftRight size={20} /> <span>Transfer</span>
                </button>
            </div>
            <div className="flat-list quick-action-list">
                <button type="button" className="list-action quick-action-row" onClick={() => pick("scan")}>
                    <span className="cat-squircle"><Camera size={18} /></span>
                    <span><strong>Scan struk / bukti transfer</strong><small>Isi otomatis dengan AI</small></span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={() => pick("asset")}>
                    <span className="cat-squircle"><TrendingUp size={18} /></span>
                    <span><strong>Beli aset / investasi</strong><small>Pindahkan kas ke reksa dana, emas, saham, deposito</small></span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={() => pick("bill")}>
                    <span className="cat-squircle"><CalendarClock size={18} /></span>
                    <span><strong>Bayar tagihan</strong><small>Tandai lunas tagihan rutin atau cicilan</small></span>
                </button>
                <button type="button" className="list-action quick-action-row" onClick={() => pick("saving")}>
                    <span className="cat-squircle"><PiggyBank size={18} /></span>
                    <span><strong>Sisihkan tabungan</strong><small>Isi amplop target tabungan</small></span>
                </button>
            </div>
        </Modal>
    );
}

export function countDueBills(data: Data | null | undefined): number {
    return (data?.recurring_bills || []).filter(b => b.active && (b.status === "overdue" || b.status === "due_soon")).length;
}

/** Hosts the Menu grid and the [+] quick-action sheet, and routes each quick action. */
export function NavSheets({
    sheet,
    page,
    data,
    dueBillsCount,
    onClose,
    onNav,
    onOpenEntry,
    onAddAsset,
}: {
    sheet: "menu" | "quick" | null;
    page: Page;
    data: Data | null | undefined;
    dueBillsCount: number;
    onClose: () => void;
    onNav: (p: Page) => void;
    onOpenEntry: (preset?: EntryPreset) => void;
    onAddAsset: () => void;
}) {
    function handle(action: QuickAction) {
        if (action === "expense" || action === "income" || action === "transfer") return onOpenEntry({ kind: action });
        if (action === "scan") return onOpenEntry({ kind: "expense", autoScan: true });
        if (action === "bill") return onNav("bills");
        if (action === "saving") return onNav("savings");
        const asset = data?.accounts.find(a => isAssetAccount(a));
        if (!asset) return onAddAsset();
        onOpenEntry({ kind: "transfer", to_account_id: asset.id, description: `Beli ${asset.name}` });
    }
    if (sheet === "menu") return <MenuSheet page={page} badges={{ bills: dueBillsCount }} onNav={onNav} onClose={onClose} />;
    if (sheet === "quick") return <QuickActionSheet onPick={handle} onClose={onClose} />;
    return null;
}
