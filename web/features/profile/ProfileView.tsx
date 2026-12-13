"use client";
import { useEffect, useState } from "react";
import { Database, FileText, LogOut, Tags, User as UserIcon } from "lucide-react";
import type { ProfileTab } from "../../components/layout/navigation";
import type { AuthUser, Data } from "../../lib/domain";
import {
    type ServerVersionState,
    WEB_VERSION,
    fetchServerVersion,
    formatVersionLine,
} from "../../lib/serverHealth";
import { type AppLockControl, SettingsView } from "../settings/SettingsView";
import { MembersPanel } from "./MembersPanel";
import { ProfileHeader } from "./ProfileHeader";
import { SettingRow, UserAccessPanel } from "./UserAccessPanel";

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
    const onAccountTab = activeSettingsSubtab === "general";
    const isAdmin = !demoMode && user?.role === "admin";
    const ownerLabel = user ? `@${user.username}` : undefined;
    const toSettingsTab = (next: string) => setTab(next === "reports" ? "reports" : next === "data" ? "data" : "account");

    return (
        <div className="stack profile-page">
            <div className="subtab-bar" role="tablist" aria-label="Menu Profil dan Pengaturan">
                <button
                    type="button"
                    role="tab"
                    aria-selected={onAccountTab}
                    className={onAccountTab ? "active" : ""}
                    onClick={() => setTab("account")}
                >
                    <UserIcon size={14} /> Akun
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

            {onAccountTab && (
                <>
                    <ProfileHeader user={user} data={data} demoMode={demoMode} onLogin={onLogout} />

                    {user && !demoMode && (
                        <div className="profile-group">
                            <h2 className="profile-group-title">Akun</h2>
                            <UserAccessPanel user={user} onUserUpdated={onUserUpdated} onToast={onToast} />
                        </div>
                    )}

                    <div className="profile-group">
                        <h2 className="profile-group-title">Preferensi &amp; keamanan</h2>
                        <SettingsView
                            data={data}
                            month={month}
                            tab="general"
                            setTab={toSettingsTab}
                            hideSubtabs
                            demoMode={demoMode}
                            theme={theme}
                            appLock={appLock}
                            onToggleTheme={onToggleTheme}
                            onPickMonth={onPickMonth}
                            onOpenLogin={onLogout}
                            onDone={() => onDone("Pengaturan disimpan.")}
                        />
                    </div>

                    {isAdmin && user && (
                        <div className="profile-group">
                            <h2 className="profile-group-title">Anggota &amp; undangan</h2>
                            <MembersPanel user={user} onToast={onToast} />
                        </div>
                    )}

                    <div className="profile-group">
                        <h2 className="profile-group-title">Data &amp; laporan</h2>
                        <section className="card setting-card" aria-label="Data dan laporan">
                            <SettingRow
                                icon={<Tags size={17} />}
                                tone="ochre"
                                label="Kategori & kamus"
                                value={String(data.categories.filter(c => !c.archived).length)}
                                onClick={onOpenCategories}
                            />
                            <SettingRow
                                icon={<FileText size={17} />}
                                tone="teal"
                                label="Laporan PDF & CSV"
                                onClick={() => setTab("reports")}
                            />
                            <SettingRow
                                icon={<Database size={17} />}
                                tone="plum"
                                label="Impor, backup & reset"
                                onClick={() => setTab("data")}
                            />
                        </section>
                    </div>

                    {!demoMode && user && (
                        <button type="button" className="btn danger-outline profile-logout" onClick={onLogout}>
                            <LogOut size={15} /> Keluar dari akun
                        </button>
                    )}
                    <AppVersionLine demoMode={demoMode} />
                </>
            )}

            {!onAccountTab && (
                <SettingsView
                    data={data}
                    month={month}
                    tab={activeSettingsSubtab}
                    setTab={toSettingsTab}
                    hideSubtabs
                    demoMode={demoMode}
                    theme={theme}
                    appLock={appLock}
                    ownerLabel={ownerLabel}
                    onToggleTheme={onToggleTheme}
                    onPickMonth={onPickMonth}
                    onOpenLogin={onLogout}
                    onDone={() => onDone("Perubahan disimpan.")}
                />
            )}
        </div>
    );
}
