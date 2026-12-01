"use client";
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
    onCommit: () => void;
}) {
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

            <div className="import-preview">
                {preview.rows.slice(0, visibleLimit).map(r => {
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

            {preview.rows.length > visibleLimit && (
                <button className="text-btn" onClick={onShowMore}>
                    Tampilkan 100 baris berikutnya
                </button>
            )}

            <button className="text-btn" onClick={onDownloadErrors}>
                Unduh daftar kesalahan
            </button>

            <button disabled={busy || blocked} className="btn primary" onClick={onCommit}>
                Terapkan {applyCount} baris
            </button>
        </section>
    );
}
