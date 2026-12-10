"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { ErrorNote, Field } from "../../components/ui";
import { useRealtimeTopics } from "../../hooks/useRealtimeTopics";
import { download, get, post, request } from "../../lib/api";
import type { Data } from "../../lib/domain";
import { ImportMappingCard } from "./ImportMappingCard";
import { ImportPreviewCard } from "./ImportPreviewCard";
import {
    ENTITY_FIELDS,
    type ImportHistoryItem,
    type PreviewResult,
    STATUS_LABELS,
    type SavedMapping,
    type SheetConfig,
    type UploadBatch,
    rowKey,
} from "./importTypes";

export function ImporterView({
    data,
    demoMode,
    onLogin,
    onDone,
}: {
    data: Data;
    demoMode: boolean;
    onLogin: () => void;
    onDone: () => void;
}) {
    const [kind, setKind] = useState("transactions");
    const [batch, setBatch] = useState<UploadBatch | null>(null);
    const [configs, setConfigs] = useState<SheetConfig[]>([]);
    const [preview, setPreview] = useState<PreviewResult | null>(null);
    const [excluded, setExcluded] = useState<string[]>([]);
    const [accepted, setAccepted] = useState<string[]>([]);
    const [doneMessage, setDoneMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [history, setHistory] = useState<ImportHistoryItem[]>([]);
    const [savedMaps, setSavedMaps] = useState<SavedMapping[]>([]);
    const [mappingName, setMappingName] = useState("");
    const [visibleLimit, setVisibleLimit] = useState(100);

    const refreshHistory = async () => {
        const [recent, saved] = await Promise.all([
            get<ImportHistoryItem[]>("/imports"),
            get<SavedMapping[]>("/imports/mappings"),
        ]);
        setHistory(recent);
        setSavedMaps(saved);
    };

    useRealtimeTopics(["imports"], () => void refreshHistory().catch(() => {}), { enabled: !demoMode });

    useEffect(() => {
        if (!demoMode) {
            refreshHistory().catch(e => setError(e instanceof Error ? e.message : "Riwayat tidak tersedia."));
        }
    }, [demoMode]);

    async function runAction(fn: () => Promise<void>) {
        setBusy(true);
        setError("");
        try {
            await fn();
        } catch (e) {
            setError(e instanceof Error ? e.message : "Operasi gagal.");
        } finally {
            setBusy(false);
        }
    }

    async function resumeBatch(row: ImportHistoryItem) {
        await runAction(async () => {
            const item = await get<{
                id: string;
                status: string;
                config: { sheets: SheetConfig[]; mapping_name?: string };
                result: PreviewResult;
            }>("/imports/" + row.id);
            if (item.status !== "preview") throw new Error("Pratinjau sudah berubah. Muat ulang riwayat.");
            const nextConfigs = item.config.sheets.map(x => ({ ...x, enabled: true, categories: x.categories || {} }));
            setKind(row.kind);
            setConfigs(nextConfigs);
            setMappingName(item.config.mapping_name || "");
            setBatch({
                id: row.id,
                kind: row.kind,
                sheets: nextConfigs.map(x => ({ name: x.name, headers: Object.values(x.mapping), sample: [] })),
            });
            setPreview(item.result);
            setExcluded([]);
            setAccepted([]);
            setDoneMessage("");
            setVisibleLimit(100);
        });
    }

    function applySavedMapping(name: string) {
        const matched = savedMaps.find(x => x.mapping_name === name);
        if (!matched) return;
        setConfigs(prev =>
            prev.map(c => {
                const saved = matched.sheets.find(x => x.name === c.name);
                return saved ? { ...c, ...saved, enabled: true } : c;
            })
        );
        setMappingName(name);
        setPreview(null);
    }

    function updateConfig(index: number, patch: Partial<SheetConfig>, preservePreview = false) {
        setConfigs(prev => prev.map((item, j) => (j === index ? { ...item, ...patch } : item)));
        if (!preservePreview) setPreview(null);
        setDoneMessage("");
    }

    async function uploadWorkbook() {
        if (!file) return;
        await runAction(async () => {
            const form = new FormData();
            form.append("file", file);
            form.append("kind", kind);
            const uploaded = (await request("/imports/upload", { method: "POST", body: form })) as UploadBatch;
            setBatch(uploaded);
            setConfigs(
                uploaded.sheets.map((s, i) => ({
                    name: s.name,
                    entity:
                        kind === "transactions"
                            ? "transactions"
                            : Object.keys(ENTITY_FIELDS).find(k => k.toLowerCase() === s.name.toLowerCase()) ||
                              "accounts",
                    header_row: 1,
                    mapping: {},
                    date_order: "DMY",
                    default_account: "",
                    enabled: i === 0 || Object.keys(ENTITY_FIELDS).includes(s.name.toLowerCase()),
                }))
            );
            setDoneMessage("");
            setPreview(null);
        });
    }

    async function generatePreview() {
        if (!batch) return;
        await runAction(async () => {
            const result = await post<PreviewResult>("/imports/" + batch.id + "/preview", {
                mapping_name: mappingName.trim() || null,
                sheets: configs.filter(c => c.enabled).map(({ enabled: _e, ...rest }) => rest),
            });
            setPreview(result);
            setExcluded([]);
            setAccepted([]);
            setVisibleLimit(100);
            await refreshHistory();
        });
    }

    async function commitImport() {
        if (!batch || !preview) return;
        await runAction(async () => {
            const toRefs = (keys: string[]) =>
                preview.rows.filter(r => keys.includes(rowKey(r))).map(({ sheet, row }) => ({ sheet, row }));
            const res = await post<{ applied: number; skipped: number }>("/imports/" + batch.id + "/commit", {
                revision: preview.revision,
                exclude: toRefs(excluded),
                accept_similar: toRefs(accepted),
            });
            setDoneMessage(`${res.applied} baris diterapkan · ${res.skipped} dilewati.`);
            setPreview(null);
            setBatch(null);
            setConfigs([]);
            setFile(null);
            await refreshHistory();
            onDone();
        });
    }

    return (
        <div className="stack">
            <div className="card">
                <div className="section-title">
                    <h2>Impor Workbook Excel (.xlsx)</h2>
                    <FileSpreadsheet size={20} />
                </div>
                <div className="form">
                    <Field label="Jenis impor">
                        <select
                            value={kind}
                            disabled={busy}
                            onChange={e => {
                                setKind(e.target.value);
                                setBatch(null);
                                setPreview(null);
                                setDoneMessage("");
                            }}
                        >
                            <option value="transactions">Transaksi historis</option>
                            <option value="masters">Master data</option>
                        </select>
                    </Field>

                    {demoMode ? (
                        <div className="info">
                            <a
                                className="text-btn"
                                href={kind === "transactions" ? "/templates/transaksi.xlsx" : "/templates/master.xlsx"}
                                download
                            >
                                <Download size={15} /> Unduh template Excel
                            </a>
                            <p>
                                Hubungkan server untuk mengimpor workbook milik Anda.{" "}
                                <button className="text-btn" onClick={onLogin}>
                                    Hubungkan server
                                </button>
                            </p>
                        </div>
                    ) : (
                        <>
                            <button
                                className="text-btn"
                                onClick={() =>
                                    runAction(() =>
                                        download("/imports/template?kind=" + kind, `SamSaku_template_${kind}.xlsx`)
                                    )
                                }
                            >
                                <Download size={15} /> Unduh template Excel
                            </button>
                            <Field label="Workbook Excel (.xlsx)">
                                <input
                                    type="file"
                                    key={doneMessage}
                                    accept=".xlsx"
                                    onChange={e => {
                                        setFile(e.target.files?.[0] || null);
                                        setBatch(null);
                                        setPreview(null);
                                        setDoneMessage("");
                                    }}
                                />
                            </Field>
                            <button className="btn primary" disabled={!file || busy} onClick={uploadWorkbook}>
                                <Upload size={16} /> Baca workbook
                            </button>
                        </>
                    )}
                </div>
            </div>

            {batch && (
                <ImportMappingCard
                    batch={batch}
                    kind={kind}
                    configs={configs}
                    accounts={data.accounts}
                    savedMaps={savedMaps}
                    mappingName={mappingName}
                    busy={busy}
                    onApplySavedMapping={applySavedMapping}
                    onUpdateConfig={updateConfig}
                    onMappingNameChange={v => {
                        setMappingName(v);
                        setPreview(null);
                    }}
                    onPreview={generatePreview}
                />
            )}

            {preview && batch && (
                <ImportPreviewCard
                    preview={preview}
                    configs={configs}
                    categories={data.categories}
                    excluded={excluded}
                    accepted={accepted}
                    visibleLimit={visibleLimit}
                    busy={busy}
                    onToggleExclude={(k, checked) =>
                        setExcluded(prev => (checked ? [...prev, k] : prev.filter(x => x !== k)))
                    }
                    onToggleAccept={(k, checked) =>
                        setAccepted(prev => (checked ? [...prev, k] : prev.filter(x => x !== k)))
                    }
                    onMapCategory={(sheetName, label, value) => {
                        const idx = configs.findIndex(c => c.name === sheetName);
                        if (idx >= 0) {
                            updateConfig(
                                idx,
                                { categories: { ...configs[idx].categories, [label]: value } },
                                true
                            );
                        }
                    }}
                    onShowMore={() => setVisibleLimit(v => v + 100)}
                    onDownloadErrors={() =>
                        runAction(() => download(`/imports/${batch.id}/errors`, "SamSaku_kesalahan.csv"))
                    }
                    onCommit={commitImport}
                />
            )}

            {!demoMode && history.length > 0 && !batch && (
                <section className="card">
                    <h2>Riwayat impor</h2>
                    <div className="flat-list">
                        {history.slice(0, 10).map(r => (
                            <div className="paper-line" key={r.id}>
                                <span>
                                    <strong>{r.filename}</strong>
                                    <small>{STATUS_LABELS[r.status] || r.status}</small>
                                </span>
                                {r.status === "preview" && (
                                    <button className="text-btn sm" onClick={() => resumeBatch(r)} disabled={busy}>
                                        Lanjutkan pratinjau
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <div className="status-feedback-slot" aria-live="polite">
                {error ? (
                    <ErrorNote message={error} />
                ) : doneMessage ? (
                    <p className="success">
                        <CheckCircle2 size={18} /> {doneMessage}
                    </p>
                ) : busy ? (
                    <p className="status-note" role="status">
                        <Loader2 size={16} className="spin-icon" aria-hidden="true" /> Memproses workbook…
                    </p>
                ) : (
                    <ErrorNote message="" reserveSpace />
                )}
            </div>
        </div>
    );
}
