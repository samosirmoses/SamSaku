"use client";
import { Database, FileText, Pencil, Plus, Settings as SettingsIcon, Tags, User as UserIcon } from "lucide-react";
import type { ProfileTab } from "../../components/layout/navigation";
import { CatIcon } from "../../components/ui";
import { type AuthUser, type Category, type Data, kindLabels } from "../../lib/domain";
import { MerchantRulesPanel } from "../masters/MerchantRulesPanel";
import { type AppLockControl, SettingsView } from "../settings/SettingsView";
import { UserAccessPanel } from "./UserAccessPanel";

export function ProfileView({
    data,
    month,
    tab,
    setTab,
    user,
    demoMode,
    theme,
    appLock,
    onUserUpdated,
    onToggleTheme,
    onPickMonth,
    onAddCategory,
    onEditCategory,
    onDone,
    onToast,
    onLogout,
}: {
    data: Data;
    month: string;
    tab: ProfileTab;
    setTab: (next: ProfileTab) => void;
    user: AuthUser | null;
    demoMode: boolean;
    theme: "light" | "dark";
    appLock?: AppLockControl;
    onUserUpdated: (u: AuthUser) => void;
    onToggleTheme: (next: "light" | "dark") => void;
    onPickMonth: (m: string, manual?: boolean) => void;
    onAddCategory: () => void;
    onEditCategory: (c: Category) => void;
    onDone: (msg?: string) => void;
    onToast: (msg: string) => void;
    onLogout: () => void;
}) {
    const activeSettingsSubtab = tab === "reports" ? "reports" : tab === "data" ? "data" : "general";

    return (
        <div className="stack" style={{ gap: 20 }}>
            <div className="subtab-bar" role="tablist" aria-label="Menu Profil dan Pengaturan">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "account"}
                    className={tab === "account" ? "active" : ""}
                    onClick={() => setTab("account")}
                >
                    <UserIcon size={14} /> Akun &amp; Preferensi
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "categories"}
                    className={tab === "categories" ? "active" : ""}
                    onClick={() => setTab("categories")}
                >
                    <Tags size={14} /> Kategori &amp; Kamus
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "reports"}
                    className={tab === "reports" ? "active" : ""}
                    onClick={() => setTab("reports")}
                >
                    <FileText size={14} /> Laporan
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "data"}
                    className={tab === "data" ? "active" : ""}
                    onClick={() => setTab("data")}
                >
                    <Database size={14} /> Impor &amp; Backup
                </button>
            </div>

            {tab === "account" && (
                <>
                    <UserAccessPanel
                        user={user}
                        demoMode={demoMode}
                        onUserUpdated={onUserUpdated}
                        onToast={onToast}
                        onLogout={onLogout}
                    />
                    <SettingsView
                        data={data}
                        month={month}
                        tab="general"
                        setTab={next => setTab(next === "reports" ? "reports" : next === "data" ? "data" : "account")}
                        hideSubtabs
                        demoMode={demoMode}
                        theme={theme}
                        appLock={appLock}
                        onToggleTheme={onToggleTheme}
                        onPickMonth={onPickMonth}
                        onOpenLogin={onLogout}
                        onDone={() => onDone("Pengaturan disimpan.")}
                    />
                </>
            )}

            {tab === "categories" && (
                <>
                    <section className="card">
                        <div className="section-title">
                            <div>
                                <h2>Master Kategori</h2>
                                <small className="muted">Ketuk kategori untuk mengubah nama, induk, atau memilih dari 42 ikon.</small>
                            </div>
                            <button type="button" className="btn primary sm" onClick={onAddCategory}>
                                <Plus size={14} /> Kategori
                            </button>
                        </div>
                        <div className="two-cols">
                            {(["expense", "income"] as const).map(k => (
                                <div key={k} className="master-group">
                                    <h3 className={k === "income" ? "income" : "expense-amt"}>{kindLabels[k]}</h3>
                                    <div className="flat-list">
                                        {data.categories
                                            .filter(c => c.kind === k)
                                            .map(c => (
                                                <button
                                                    type="button"
                                                    className="list-action master-cat-row"
                                                    key={c.id}
                                                    onClick={() => onEditCategory(c)}
                                                >
                                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                                                        <CatIcon name={c.name} icon={c.icon} size={16} squircle />
                                                        <span>
                                                            {c.parent_id ? "↳ " : ""}
                                                            {c.name}
                                                            {c.archived ? " · Diarsipkan" : ""}
                                                        </span>
                                                    </span>
                                                    <Pencil size={14} className="muted" />
                                                </button>
                                            ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                    <MerchantRulesPanel data={data} onDone={onDone} />
                </>
            )}

            {(tab === "reports" || tab === "data") && (
                <SettingsView
                    data={data}
                    month={month}
                    tab={activeSettingsSubtab}
                    setTab={next => setTab(next === "reports" ? "reports" : next === "data" ? "data" : "account")}
                    hideSubtabs
                    demoMode={demoMode}
                    theme={theme}
                    appLock={appLock}
                    onToggleTheme={onToggleTheme}
                    onPickMonth={onPickMonth}
                    onOpenLogin={onLogout}
                    onDone={() => onDone("Perubahan disimpan.")}
                />
            )}
        </div>
    );
}
