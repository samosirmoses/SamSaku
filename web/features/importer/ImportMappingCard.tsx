"use client";
import { ChevronDown } from "lucide-react";
import { Field } from "../../components/ui";
import type { Account } from "../../lib/domain";
import {
    ENTITY_FIELDS,
    FIELD_LABELS,
    type SavedMapping,
    type SheetConfig,
    type UploadBatch,
} from "./importTypes";

export function ImportMappingCard({
    batch,
    kind,
    configs,
    accounts,
    savedMaps,
    mappingName,
    busy,
    onApplySavedMapping,
    onUpdateConfig,
    onMappingNameChange,
    onPreview,
}: {
    batch: UploadBatch;
    kind: string;
    configs: SheetConfig[];
    accounts: Account[];
    savedMaps: SavedMapping[];
    mappingName: string;
    busy: boolean;
    onApplySavedMapping: (name: string) => void;
    onUpdateConfig: (index: number, patch: Partial<SheetConfig>) => void;
    onMappingNameChange: (val: string) => void;
    onPreview: () => void;
}) {
    return (
        <section className="card form">
            <h2>Cocokkan kolom</h2>
            {savedMaps.length > 0 && (
                <Field label="Gunakan pemetaan tersimpan">
                    <select defaultValue="" onChange={e => onApplySavedMapping(e.target.value)}>
                        <option value="">Pilih pemetaan</option>
                        {savedMaps.map(m => (
                            <option key={m.mapping_name}>{m.mapping_name}</option>
                        ))}
                    </select>
                </Field>
            )}

            {configs.map((c, i) => (
                <div className="mapping" key={c.name}>
                    <label className="check">
                        <input
                            type="checkbox"
                            checked={c.enabled}
                            onChange={e => onUpdateConfig(i, { enabled: e.target.checked })}
                        />
                        {c.name}
                    </label>
                    {c.enabled && (
                        <>
                            <div className="form-pair">
                                <Field label="Isi sheet">
                                    <select
                                        value={c.entity}
                                        onChange={e => onUpdateConfig(i, { entity: e.target.value, mapping: {} })}
                                    >
                                        {(kind === "transactions"
                                            ? ["transactions"]
                                            : Object.keys(ENTITY_FIELDS).filter(k => k !== "transactions")
                                        ).map(k => (
                                            <option key={k} value={k}>
                                                {FIELD_LABELS[k]}
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                                <Field label="Baris judul">
                                    <input
                                        type="number"
                                        min="1"
                                        value={c.header_row}
                                        onChange={e =>
                                            onUpdateConfig(i, { header_row: Math.max(1, Number(e.target.value)) })
                                        }
                                    />
                                </Field>
                            </div>

                            {c.entity === "transactions" && (
                                <div className="form-pair">
                                    <Field label="Format tanggal">
                                        <select
                                            value={c.date_order}
                                            onChange={e => onUpdateConfig(i, { date_order: e.target.value })}
                                        >
                                            <option>DMY</option>
                                            <option>MDY</option>
                                            <option>YMD</option>
                                        </select>
                                    </Field>
                                    <Field label="Dompet default">
                                        <select
                                            value={c.default_account}
                                            onChange={e => onUpdateConfig(i, { default_account: e.target.value })}
                                        >
                                            <option value="">Dari workbook</option>
                                            {accounts.map(a => (
                                                <option key={a.id} value={a.code}>
                                                    {a.name}
                                                </option>
                                            ))}
                                        </select>
                                    </Field>
                                </div>
                            )}

                            <details>
                                <summary>
                                    Atur pemetaan kolom <ChevronDown size={14} />
                                </summary>
                                <div className="mapping-fields">
                                    {ENTITY_FIELDS[c.entity].map(k => (
                                        <Field key={k} label={FIELD_LABELS[k] || k}>
                                            <input
                                                list={`head-${i}`}
                                                value={c.mapping[k] || ""}
                                                placeholder="Deteksi otomatis"
                                                onChange={e => {
                                                    const nextMap = { ...c.mapping };
                                                    if (e.target.value) nextMap[k] = e.target.value;
                                                    else delete nextMap[k];
                                                    onUpdateConfig(i, { mapping: nextMap });
                                                }}
                                            />
                                        </Field>
                                    ))}
                                </div>
                                <datalist id={`head-${i}`}>
                                    {(
                                        batch.sheets[i].sample[c.header_row - 1]?.map(h => String(h ?? "")) ||
                                        batch.sheets[i].headers
                                    ).map((h, j) => (
                                        <option key={j} value={h} />
                                    ))}
                                </datalist>
                            </details>
                        </>
                    )}
                </div>
            ))}

            <Field label="Simpan nama pemetaan (opsional)">
                <input
                    value={mappingName}
                    maxLength={80}
                    placeholder="Format mutasi BCA saya"
                    onChange={e => onMappingNameChange(e.target.value)}
                />
            </Field>
            <button
                className="btn primary"
                disabled={busy || !configs.some(c => c.enabled)}
                onClick={onPreview}
            >
                Periksa dampak
            </button>
        </section>
    );
}
