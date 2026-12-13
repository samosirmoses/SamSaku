"use client";
import dynamic from "next/dynamic";
import { useEffect, useState, type FormEvent } from "react";
import {
    CheckCircle2,
    Database,
    FileChartColumnIncreasing,
    Moon,
    RotateCcw,
    Settings as SettingsIcon,
    Sun,
    Wifi,
} from "lucide-react";
import type { SettingsTab } from "../../components/layout/navigation";
import { ErrorNote, Field, FormActions } from "../../components/ui";
import type { ThemeMode } from "../../hooks/useTheme";
import { put } from "../../lib/api";
import {
    type Data,
    type Settings,
    cycleMonthForDate,
    monthLabel,
    periodRangeLabel,
    today,
    weekdayNames,
} from "../../lib/domain";
import type { AppLockConfig, AutoLockMinutes } from "../../lib/appLock";
import { AppLockSection } from "./AppLockSection";
import { BackupCard } from "./BackupCard";
import { DangerZone } from "./DangerZone";

export type AppLockControl = {
    config: AppLockConfig | null;
    biometricAvailable: boolean;
    setupPin: (pin: string, autoLockMinutes: AutoLockMinutes) => Promise<void>;
    disableLock: (currentPin: string) => Promise<boolean>;
    enableBiometric: () => Promise<void>;
    disableBiometric: () => void;
    setAutoLockMinutes: (minutes: AutoLockMinutes) => void;
    lockNow: () => void;
};

const LoadingPanel = () => (
    <div role="status" className="card loading">
        Memuat tampilan…
    </div>
);

const ReportsView = dynamic(() => import("../reports/ReportsView").then(m => m.ReportsView), {
    loading: LoadingPanel,
});
const ImporterView = dynamic(() => import("../importer/ImporterView").then(m => m.ImporterView), {
    loading: LoadingPanel,
});

export function SettingsView({
    data,
    month,
    demoMode,
    theme,
    tab,
    setTab,
    hideSubtabs = false,
    appLock,
    ownerLabel,
    onPickMonth,
    onOpenLogin,
    onToggleTheme,
    onDone,
}: {
    data: Data;
    month: string;
    demoMode: boolean;
    theme: ThemeMode;
    tab: SettingsTab;
    setTab: (next: SettingsTab) => void;
    hideSubtabs?: boolean;
    appLock?: AppLockControl;
    /** `@username` pemilik buku kas; dipakai Zona Bahaya untuk menegaskan reset hanya untuk akun ini. */
    ownerLabel?: string;
    onPickMonth: (m: string) => void;
    onOpenLogin: () => void;
    onToggleTheme: (t: ThemeMode) => void;
    onDone: (nextStartDay?: number) => void;
}) {
    const [monthlyStartDay, setMonthlyStartDay] = useState<number>(data.settings?.monthly_start_day || 1);
    const [weeklyStartDay, setWeeklyStartDay] = useState<number>(data.settings?.weekly_start_day ?? 1);
    const [defaultAccountId, setDefaultAccountId] = useState<string>(data.settings?.default_account_id || "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [saved, setSaved] = useState(false);

    useEffect(() => {
        setMonthlyStartDay(data.settings?.monthly_start_day || 1);
        setWeeklyStartDay(data.settings?.weekly_start_day ?? 1);
        setDefaultAccountId(data.settings?.default_account_id || "");
    }, [data.settings?.monthly_start_day, data.settings?.weekly_start_day, data.settings?.default_account_id]);

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setBusy(true);
        setError("");
        setSaved(false);
        const payload: Settings = {
            monthly_start_day: Math.max(1, Math.min(31, Number(monthlyStartDay) || 1)),
            weekly_start_day: Number(weeklyStartDay),
            default_account_id: defaultAccountId || null,
        };
        try {
            await put("/settings", payload);
            setSaved(true);
            onDone(payload.monthly_start_day);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan pengaturan.");
        } finally {
            setBusy(false);
        }
    }

    async function resetDemo() {
        const { resetDemoStore } = await import("../../lib/demo");
        resetDemoStore();
        onDone();
    }

    return (
        <div className="stack">
            {!hideSubtabs && (
                <div className="subtab-bar" role="tablist" aria-label="Submenu Pengaturan dan Data">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "general"}
                        className={tab === "general" ? "active" : ""}
                        onClick={() => setTab("general")}
                    >
                        <SettingsIcon size={15} /> Preferensi &amp; Konektor
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "reports"}
                        className={tab === "reports" ? "active" : ""}
                        onClick={() => setTab("reports")}
                    >
                        <FileChartColumnIncreasing size={15} /> Laporan PDF/CSV
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "data"}
                        className={tab === "data" ? "active" : ""}
                        onClick={() => setTab("data")}
                    >
                        <Database size={15} /> Impor &amp; Data
                    </button>
                </div>
            )}

            {tab === "general" && (
                <div className="two-cols">
                    <section className="card">
                        <div className="section-title">
                            <h2>Siklus, tema &amp; dompet utama</h2>
                            <SettingsIcon size={18} />
                        </div>
                        <form className="form" onSubmit={submit}>
                            <div className="field">
                                <span>Tema Tampilan Aplikasi</span>
                                <div className="selector-grid two">
                                    <button
                                        type="button"
                                        className={"selector-card " + (theme === "light" ? "active" : "")}
                                        onClick={() => onToggleTheme("light")}
                                    >
                                        <Sun size={18} />
                                        <strong>Mode Terang</strong>
                                    </button>
                                    <button
                                        type="button"
                                        className={"selector-card " + (theme === "dark" ? "active" : "")}
                                        onClick={() => onToggleTheme("dark")}
                                    >
                                        <Moon size={18} />
                                        <strong>Mode Gelap</strong>
                                    </button>
                                </div>
                            </div>

                            <Field label="Tanggal mulai siklus bulanan">
                                <select
                                    value={monthlyStartDay}
                                    onChange={e => {
                                        setMonthlyStartDay(Number(e.target.value));
                                        setSaved(false);
                                    }}
                                >
                                    {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                                        <option key={day} value={day}>
                                            Tanggal {day}
                                            {day === 1 ? " (Default kalender)" : day === 25 ? " (Siklus gajian)" : " tiap bulan"}
                                        </option>
                                    ))}
                                </select>
                            </Field>
                            <p className="muted" style={{ fontSize: "var(--fs-xs)" }}>
                                Pratinjau periode <b>{monthLabel(cycleMonthForDate(today(), monthlyStartDay))}</b>:{" "}
                                <b>{periodRangeLabel(cycleMonthForDate(today(), monthlyStartDay), monthlyStartDay)}</b>.
                            </p>

                            <Field label="Hari pertama pekan (Kalender & Mingguan)">
                                <select
                                    value={weeklyStartDay}
                                    onChange={e => {
                                        setWeeklyStartDay(Number(e.target.value));
                                        setSaved(false);
                                    }}
                                >
                                    {[1, 0, 6, 5, 4, 3, 2].map(d => (
                                        <option key={d} value={d}>
                                            {weekdayNames[d]} {d === 1 ? "(Default)" : ""}
                                        </option>
                                    ))}
                                </select>
                            </Field>

                            <Field label="Dompet utama (default input & scan struk)">
                                <select
                                    value={defaultAccountId}
                                    onChange={e => {
                                        setDefaultAccountId(e.target.value);
                                        setSaved(false);
                                    }}
                                >
                                    <option value="">Dompet pertama di daftar</option>
                                    {data.accounts.map(a => (
                                        <option key={a.id} value={a.id}>
                                            {a.name}
                                        </option>
                                    ))}
                                </select>
                            </Field>

                            <div className="status-feedback-slot" aria-live="polite">
                                {error ? (
                                    <ErrorNote message={error} />
                                ) : saved ? (
                                    <div className="success">
                                        <CheckCircle2 size={17} />
                                        <span>Pengaturan berhasil disimpan dan diterapkan.</span>
                                    </div>
                                ) : (
                                    <ErrorNote message="" reserveSpace />
                                )}
                            </div>
                            <FormActions
                                busy={busy}
                                primary={{
                                    label: "Simpan pengaturan",
                                    type: "submit",
                                }}
                            />
                        </form>
                    </section>

                    <div className="stack">
                        {data.connections && (
                            <section className="card">
                                <div className="section-title">
                                    <div>
                                        <h2>Status Konektor Otomatis</h2>
                                        <small className="muted">
                                            Aktivitas terakhir bukti yang masuk lewat bot Telegram.
                                        </small>
                                    </div>
                                    <Wifi size={18} />
                                </div>
                                <div className="flat-list">
                                    {data.connections.map(c => {
                                        const lastMs = c.last_received_at ? new Date(c.last_received_at).getTime() : null;
                                        const staleDays = lastMs ? Math.floor((Date.now() - lastMs) / 86400000) : null;
                                        const badgeCls =
                                            staleDays == null
                                                ? "neutral"
                                                : staleDays >= 7
                                                  ? "due_soon"
                                                  : "completed";
                                        const badgeLabel =
                                            staleDays == null
                                                ? "Belum aktif"
                                                : staleDays >= 7
                                                  ? `Pasif ${staleDays} hr`
                                                  : "Aktif";
                                        return (
                                            <div key={c.source} className="paper-line">
                                                <span>
                                                    <strong>{c.source.toUpperCase()}</strong>{" "}
                                                    <span className={"bill-badge " + badgeCls}>{badgeLabel}</span>
                                                </span>
                                                <small>
                                                    {c.last_received_at
                                                        ? new Date(c.last_received_at).toLocaleString("id-ID", {
                                                              timeZone: "Asia/Jakarta",
                                                          })
                                                        : "Belum ada aktivitas"}
                                                </small>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        )}
                        {appLock && (
                            <AppLockSection
                                config={appLock.config}
                                biometricAvailable={appLock.biometricAvailable}
                                onSetupPin={appLock.setupPin}
                                onDisableLock={appLock.disableLock}
                                onEnableBiometric={appLock.enableBiometric}
                                onDisableBiometric={appLock.disableBiometric}
                                onAutoLockChange={appLock.setAutoLockMinutes}
                                onLockNow={appLock.lockNow}
                            />
                        )}
                    </div>
                </div>
            )}

            {tab === "reports" && (
                <ReportsView data={data} month={month} demoMode={demoMode} setMonth={onPickMonth} />
            )}

            {tab === "data" && (
                <div className="stack">
                    <BackupCard demoMode={demoMode} onRestored={() => onDone()} />
                    <ImporterView data={data} demoMode={demoMode} onLogin={onOpenLogin} onDone={() => onDone()} />

                    {demoMode ? (
                        <section className="card">
                            <div className="section-title">
                                <h2>Data Contoh Sandbox</h2>
                                <RotateCcw size={18} />
                            </div>
                            <p className="muted" style={{ marginBottom: "var(--space-12)" }}>
                                Anda sedang berada di mode sandbox interaktif. Seluruh perubahan disimpan di browser
                                lokal Anda.
                            </p>
                            <button type="button" className="btn" onClick={resetDemo}>
                                <RotateCcw size={15} /> Reset data contoh ke awal
                            </button>
                        </section>
                    ) : (
                        <DangerZone data={data} ownerLabel={ownerLabel} onDone={nextStartDay => onDone(nextStartDay)} />
                    )}
                </div>
            )}
        </div>
    );
}
