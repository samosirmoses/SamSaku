"use client";
import { useEffect, useState } from "react";
import { Check, Plus, Sparkles } from "lucide-react";
import { ErrorNote, Field, FormActions, Modal } from "../../components/ui";
import { get, post } from "../../lib/api";
import {
    type Data,
    type Scheme,
    type SchemePreview,
    generateUUID,
    money,
    shortDate,
    today,
} from "../../lib/domain";
import { SchemeManageTab } from "./SchemeManageTab";

export function SchemeWizardModal({
    data,
    onClose,
    onDone,
}: {
    data: Data;
    onClose: () => void;
    onDone: (msg: string) => void;
}) {
    const [tab, setTab] = useState<"apply" | "manage">("apply");
    const [schemes, setSchemes] = useState<Scheme[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const [selectedSchemeId, setSelectedSchemeId] = useState("");
    const [selectedIncomes, setSelectedIncomes] = useState<string[]>([]);
    const [applyDate, setApplyDate] = useState(today());
    const [preview, setPreview] = useState<SchemePreview | null>(null);
    const [requestId, setRequestId] = useState(() => generateUUID());

    const incomes = data.transactions.filter(t => t.kind === "income");

    async function loadSchemes() {
        setLoading(true);
        try {
            const list = await get<Scheme[]>("/schemes");
            setSchemes(list || []);
            if (list?.length && !selectedSchemeId) {
                setSelectedSchemeId(list[0].id);
            }
            if (!list?.length) setTab("manage");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal memuat skema alokasi.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadSchemes();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function runPreview() {
        if (!selectedSchemeId || !selectedIncomes.length) {
            setError("Pilih skema dan minimal satu transaksi pemasukan.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const nextReq = generateUUID();
            setRequestId(nextReq);
            const res = await post<SchemePreview>(`/schemes/${selectedSchemeId}/preview`, {
                income_ids: selectedIncomes,
                request_id: nextReq,
                date: applyDate,
            });
            setPreview(res);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Pratinjau gagal dibuat.");
        } finally {
            setBusy(false);
        }
    }

    async function runApply() {
        if (!selectedSchemeId || !preview) return;
        setBusy(true);
        setError("");
        try {
            await post(`/schemes/${selectedSchemeId}/apply`, {
                income_ids: selectedIncomes,
                request_id: requestId,
                date: applyDate,
                revision: preview.revision,
            });
            onDone("Pembagian pemasukan berhasil diterapkan ke pos cadangan & target.");
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menerapkan skema.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Modal title="Bagi Gaji & Pemasukan Otomatis" onClose={onClose} wide>
            <div className="stack">
                <div className="subtab-bar" role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "apply"}
                        className={tab === "apply" ? "active" : ""}
                        onClick={() => {
                            setTab("apply");
                            setError("");
                        }}
                    >
                        <Sparkles size={14} /> Terapkan ke Pemasukan
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "manage"}
                        className={tab === "manage" ? "active" : ""}
                        onClick={() => {
                            setTab("manage");
                            setError("");
                        }}
                    >
                        <Plus size={14} /> Kelola Skema ({schemes.length})
                    </button>
                </div>

                {loading ? (
                    <p className="empty scheme-loading-state">Memuat skema…</p>
                ) : tab === "apply" ? (
                    schemes.length ? (
                        <div className="form">
                            <div className="form-pair">
                                <Field label="Pilih Skema Pembagian">
                                    <select
                                        value={selectedSchemeId}
                                        onChange={e => {
                                            setSelectedSchemeId(e.target.value);
                                            setPreview(null);
                                        }}
                                    >
                                        {schemes.map(s => (
                                            <option key={s.id} value={s.id}>
                                                {s.name} ({s.rules.length} pos)
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                                <Field label="Tanggal Penerapan">
                                    <input
                                        type="date"
                                        value={applyDate}
                                        onChange={e => {
                                            setApplyDate(e.target.value);
                                            setPreview(null);
                                        }}
                                    />
                                </Field>
                            </div>

                            <div className="field">
                                <span>Pilih Transaksi Pemasukan Siklus Ini</span>
                                {incomes.length ? (
                                    <div className="flat-list">
                                        {incomes.map(tx => {
                                            const checked = selectedIncomes.includes(tx.id);
                                            return (
                                                <label key={tx.id} className="paper-line" style={{ cursor: "pointer" }}>
                                                    <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-8)" }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={e => {
                                                                setPreview(null);
                                                                setSelectedIncomes(prev =>
                                                                    e.target.checked
                                                                        ? [...prev, tx.id]
                                                                        : prev.filter(x => x !== tx.id)
                                                                );
                                                            }}
                                                        />
                                                        <span>
                                                            <strong>{tx.description || tx.category_name || "Pemasukan"}</strong>
                                                            <small>
                                                                {shortDate(tx.date)} · {tx.account_name}
                                                            </small>
                                                        </span>
                                                    </span>
                                                    <strong className="income">+{money(tx.amount)}</strong>
                                                </label>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <p className="empty">Belum ada transaksi pemasukan pada siklus aktif.</p>
                                )}
                            </div>

                            {preview && (
                                <div className="card" style={{ background: "var(--paper-subtle)" }}>
                                    <div className="section-title compact-title">
                                        <strong>Pratinjau Pembagian (Dana bebas: {money(preview.basis)})</strong>
                                    </div>
                                    <div className="flat-list">
                                        {preview.items.map(it => (
                                            <div key={it.name} className="paper-line">
                                                <span>{it.name}</span>
                                                <strong>{money(it.amount)}</strong>
                                            </div>
                                        ))}
                                        <div className="paper-line">
                                            <span className="muted">Sisa tidak terbagi</span>
                                            <strong>{money(preview.remaining)}</strong>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <ErrorNote message={error} />
                            <FormActions
                                busy={busy}
                                secondary={{
                                    label: "Pratinjau",
                                    onClick: runPreview,
                                    disabled: !selectedIncomes.length,
                                    busy: busy && !(preview && preview.applicable),
                                }}
                                primary={
                                    preview && preview.applicable
                                        ? {
                                              label: "Terapkan Alokasi",
                                              onClick: runApply,
                                              icon: <Check size={14} />,
                                          }
                                        : null
                                }
                            />
                        </div>
                    ) : (
                        <p className="empty">Belum ada skema. Buat skema pembagian gaji di tab Kelola Skema.</p>
                    )
                ) : (
                    <SchemeManageTab
                        data={data}
                        schemes={schemes}
                        busy={busy}
                        setBusy={setBusy}
                        onRefresh={loadSchemes}
                        onCreated={id => {
                            setSelectedSchemeId(id);
                            setTab("apply");
                        }}
                    />
                )}
            </div>
        </Modal>
    );
}
