"use client";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { Field } from "../../components/ui";
import { type Category, money } from "../../lib/domain";
import {
    FIELD_LABELS,
    type PreviewResult,
    STATUS_LABELS,
    type SheetConfig,
    needsAttention,
    rowKey,
} from "./importTypes";

export function ImportPreviewCard({
    preview,
    configs,
    categories,
    excluded,
    accepted,
    visibleLimit,
    busy,
    onToggleExclude,
    onToggleAccept,
    onMapCategory,
    onShowMore,
    onDownloadErrors,
    onRefreshPreview,
    onCommit,
}: {
    preview: PreviewResult;
    configs: SheetConfig[];
    categories: Category[];
    excluded: string[];
    accepted: string[];
    visibleLimit: number;
    busy: boolean;
    onToggleExclude: (key: string, checked: boolean) => void;
    onToggleAccept: (key: string, checked: boolean) => void;
    onMapCategory: (sheetName: string, label: string, value: string) => void;
    onShowMore: () => void;
    onDownloadErrors: () => void;
    onRefreshPreview?: () => void;
    onCommit: () => void;
}) {
    const [onlyAttention, setOnlyAttention] = useState(false);
    const attentionCount = preview.rows.filter(needsAttention).length;
    const filteredRows = onlyAttention ? preview.rows.filter(needsAttention) : preview.rows;
    const blocked = preview.rows.some(
        r => needsAttention(r) && !excluded.includes(rowKey(r)) && !accepted.includes(rowKey(r))
    );
    const applyCount = preview.rows.filter(r => !excluded.includes(rowKey(r)) && r.status !== "duplicate").length;

    return (
        <section className="card form">
            <h2>Pratinjau impor</h2>
            {preview.date_start && (
                <p>
                    {preview.date_start} – {preview.date_end}
                </p>
            )}
            <p>
                {Object.entries(preview.counts)
                    .map(([k, v]) => `${STATUS_LABELS[k] || k} ${v}`)
                    .join(" · ")}
            </p>
            <p>
                Pemasukan {money(preview.income || 0)} · Pengeluaran {money(preview.expense || 0)}
            </p>
            {Object.entries(preview.impacts).map(([code, delta]) => (
                <p key={code}>
                    Perubahan saldo {code} · {money(delta)}
                </p>
            ))}

            <div className="import-preview-toolbar">
                <button
                    type="button"
                    className={"chip" + (onlyAttention ? " active" : "")}
                    aria-pressed={onlyAttention}
                    onClick={() => setOnlyAttention(v => !v)}
                >
                    Hanya butuh perhatian
                    <span className="import-attn-badge">{attentionCount}</span>
                </button>
                {onRefreshPreview && (
                    <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        aria-busy={busy || undefined}
                        onClick={onRefreshPreview}
                    >
                        <RefreshCw size={14} className={busy ? "spin-icon" : ""} aria-hidden="true" />
                        Perbarui pratinjau
                    </button>
                )}
            </div>

            <div className="import-preview">
                {onlyAttention && filteredRows.length === 0 && (
                    <p className="empty">Tidak ada baris yang membutuhkan perhatian.</p>
                )}
                {filteredRows.slice(0, visibleLimit).map(r => {
                    const key = rowKey(r);
                    return (
                        <div className="preview-row" key={key}>
                            <strong>
                                {r.sheet} · Baris {r.row}
                            </strong>
                            <small>
                                {STATUS_LABELS[r.status] || r.status} {r.message}
                            </small>
                            {Object.entries(r.changes || {}).map(([field, v]) => (
                                <small key={field}>
                                    {FIELD_LABELS[field] || field} · {v.from} → {v.to}
                                </small>
                            ))}
                            {r.values && (
                                <small>
                                    {Object.values(r.values)
                                        .filter(v => typeof v === "string" || typeof v === "number")
                                        .slice(0, 6)
                                        .join(" · ")}
                                </small>
                            )}
                            {r.status === "error" &&
                                r.message.includes("Referensi categories") &&
                                Boolean(r.values.category) && (
                                    <Field label="Kategori untuk semua baris dengan label ini">
                                        <select
                                            defaultValue=""
                                            onChange={e =>
                                                onMapCategory(r.sheet, String(r.values.category), e.target.value)
                                            }
                                        >
                                            <option value="">Pilih tindakan</option>
                                            <option value="__create__">
                                                Buat kategori {String(r.values.category)}
                                            </option>
                                            <option value="__uncategorized__">Belum dikategorikan</option>
                                            {categories.map(c => (
                                                <option key={c.id} value={c.id}>
                                                    {c.name}
                                                </option>
                                            ))}
                                        </select>
                                    </Field>
                                )}
                            {needsAttention(r) && (
                                <label className="check">
                                    <input
                                        type="checkbox"
                                        checked={excluded.includes(key)}
                                        onChange={e => onToggleExclude(key, e.target.checked)}
                                    />
                                    Lewati baris
                                </label>
                            )}
                            {r.status === "similar" && !excluded.includes(key) && (
                                <label className="check">
                                    <input
                                        type="checkbox"
                                        checked={accepted.includes(key)}
                                        onChange={e => onToggleAccept(key, e.target.checked)}
                                    />
                                    Catat sebagai transaksi terpisah
                                </label>
                            )}
                        </div>
                    );
                })}
            </div>

            {filteredRows.length > visibleLimit && (
                <button type="button" className="text-btn" onClick={onShowMore}>
                    Tampilkan 100 baris berikutnya
                </button>
            )}

            <button type="button" className="text-btn" onClick={onDownloadErrors}>
                Unduh daftar kesalahan
            </button>

            <button type="button" disabled={busy || blocked} aria-busy={busy || undefined} className="btn primary" onClick={onCommit}>
                Terapkan {applyCount} baris
            </button>
        </section>
    );
}
