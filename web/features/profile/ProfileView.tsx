"use client";
import { useEffect, useState } from "react";
import { Database, FileText, Tags, User as UserIcon } from "lucide-react";
import type { ProfileTab } from "../../components/layout/navigation";
import type { AuthUser, Data } from "../../lib/domain";
import {
    type ServerVersionState,
    WEB_VERSION,
    fetchServerVersion,
    formatVersionLine,
} from "../../lib/serverHealth";
import { type AppLockControl, SettingsView } from "../settings/SettingsView";
import { UserAccessPanel } from "./UserAccessPanel";

function AppVersionLine({ demoMode }: { demoMode: boolean }) {
    const [server, setServer] = useState<ServerVersionState>(() =>
        demoMode ? { status: "demo" } : { status: "loading" },
    );

    useEffect(() => {
        if (demoMode) {
            setServer({ status: "demo" });
            return;
        }
        const controller = new AbortController();
        setServer({ status: "loading" });
        fetchServerVersion(undefined, fetch, controller.signal).then((version) => {
            if (controller.signal.aborted) return;
            setServer(version ? { status: "ok", version } : { status: "offline" });
        });
        return () => controller.abort();
    }, [demoMode]);

    return <p className="profile-version">{formatVersionLine(WEB_VERSION, server)}</p>;
}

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
    onOpenCategories,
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
    onOpenCategories: () => void;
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
                <button type="button" role="tab" aria-selected={false} onClick={onOpenCategories}>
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
                    <AppVersionLine demoMode={demoMode} />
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
