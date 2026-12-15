"use client";
import { useState, type FormEvent } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { ErrorNote, Field, FormActions } from "../../components/ui";
import { del, post } from "../../lib/api";
import { type Data, type Scheme, type SchemeRule, money } from "../../lib/domain";

export function SchemeManageTab({
    data,
    schemes,
    busy,
    setBusy,
    onRefresh,
    onCreated,
}: {
    data: Data;
    schemes: Scheme[];
    busy: boolean;
    setBusy: (b: boolean) => void;
    onRefresh: () => Promise<void>;
    onCreated: (id: string) => void;
}) {
    const [schemeName, setSchemeName] = useState("");
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [rules, setRules] = useState<SchemeRule[]>([
        {
            name: "Tabungan / Target",
            mode: "percent",
            value: 20,
            category_ids: [],
            goal_id: data.goals?.[0]?.id || null,
            rollover: true,
        },
        { name: "Kebutuhan Pokok", mode: "percent", value: 50, category_ids: [], goal_id: null, rollover: false },
        { name: "Sisa Fleksibel", mode: "remainder", value: 0, category_ids: [], goal_id: null, rollover: false },
    ]);

    async function createScheme(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const cleaned = rules
            .filter(r => r.name.trim())
            .map(r => ({
                ...r,
                name: r.name.trim(),
                value: r.mode === "remainder" ? 0 : Math.max(0, Number(r.value) || 0),
                goal_id: r.goal_id || null,
            }));
        if (!schemeName.trim() || !cleaned.length) {
            setError("Isi nama skema dan minimal 1 pos aturan.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const created = await post<Scheme>("/schemes", {
                name: schemeName.trim(),
                cycle_day: data.settings?.monthly_start_day || 1,
                rules: cleaned,
            });
            setSchemeName("");
            await onRefresh();
            if (created?.id) onCreated(created.id);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan skema.");
        } finally {
            setBusy(false);
        }
    }

    async function removeScheme(id: string) {
        setBusy(true);
        setError("");
        try {
            await del(`/schemes/${id}`);
            setConfirmDeleteId(null);
            await onRefresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Skema gagal dihapus.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="stack">
            {schemes.length > 0 && (
                <div className="flat-list">
                    {schemes.map(s => (
                        <div key={s.id}>
                            <div className="paper-line">
                                <span>
                                    <strong>{s.name}</strong>
                                    <small>
                                        {s.rules
                                            .map(r =>
                                                r.mode === "percent"
                                                    ? `${r.name} ${r.value}%`
                                                    : r.mode === "fixed"
                                                      ? `${r.name} ${money(r.value)}`
                                                      : `${r.name} (Sisa)`
                                            )
                                            .join(" · ")}
                                    </small>
                                </span>
                                <button
                                    type="button"
                                    className="icon-btn sm-icon"
                                    aria-label={`Hapus skema ${s.name}`}
                                    title="Hapus skema"
                                    disabled={busy}
                                    onClick={() => setConfirmDeleteId(prev => (prev === s.id ? null : s.id))}
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                            {confirmDeleteId === s.id && (
                                <div className="form-actions is-confirming">
                                    <p className="form-actions-confirm-text" role="alert">
                                        Hapus skema bagi gaji &ldquo;{s.name}&rdquo;?
                                    </p>
                                    <div className="form-actions-confirm-btns">
                                        <button
                                            type="button"
                                            className="btn sm"
                                            disabled={busy}
                                            onClick={() => setConfirmDeleteId(null)}
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="button"
                                            className="btn sm danger"
                                            disabled={busy}
                                            aria-busy={busy || undefined}
                                            onClick={() => removeScheme(s.id)}
                                        >
                                            {busy ? <Loader2 size={14} className="spin-icon" aria-hidden="true" /> : <Trash2 size={14} />}
                                            Ya, hapus
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}

            <form className="form" onSubmit={createScheme}>
                <Field label="Nama skema baru">
                    <input
                        value={schemeName}
                        onChange={e => setSchemeName(e.target.value)}
                        placeholder="Contoh: Bagi Gaji 50/30/20"
                        required
                    />
                </Field>
                {rules.map((r, idx) => (
                    <div key={idx} className="scheme-rule-row">
                        <input
                            value={r.name}
                            placeholder="Nama pos"
                            onChange={e =>
                                setRules(prev => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                            }
                        />
                        <select
                            value={r.mode}
                            onChange={e =>
                                setRules(prev =>
                                    prev.map((x, i) =>
                                        i === idx ? { ...x, mode: e.target.value as SchemeRule["mode"] } : x
                                    )
                                )
                            }
                        >
                            <option value="percent">Persen (%)</option>
                            <option value="fixed">Nominal (Rp)</option>
                            <option value="remainder">Sisa</option>
                        </select>
                        <input
                            type="number"
                            min="0"
                            disabled={r.mode === "remainder"}
                            value={r.mode === "remainder" ? 0 : r.value}
                            onChange={e =>
                                setRules(prev =>
                                    prev.map((x, i) => (i === idx ? { ...x, value: Number(e.target.value) } : x))
                                )
                            }
                        />
                        <select
                            value={r.goal_id || ""}
                            onChange={e =>
                                setRules(prev =>
                                    prev.map((x, i) => (i === idx ? { ...x, goal_id: e.target.value || null } : x))
                                )
                            }
                        >
                            <option value="">Tanpa tautan target</option>
                            {(data.goals || []).map(g => (
                                <option key={g.id} value={g.id}>
                                    Target: {g.name}
                                </option>
                            ))}
                        </select>
                        {rules.length > 1 && (
                            <button
                                type="button"
                                className="icon-btn sm-icon"
                                aria-label={`Hapus baris pos ${r.name || idx + 1}`}
                                title="Hapus baris pos"
                                onClick={() => setRules(prev => prev.filter((_, i) => i !== idx))}
                            >
                                <Trash2 size={13} />
                            </button>
                        )}
                    </div>
                ))}
                <button
                    type="button"
                    className="text-btn sm"
                    onClick={() =>
                        setRules(prev => [
                            ...prev,
                            { name: "", mode: "percent", value: 10, category_ids: [], goal_id: null, rollover: false },
                        ])
                    }
                >
                    <Plus size={13} /> Tambah baris pos
                </button>
                <ErrorNote message={error} reserveSpace />
                <FormActions
                    busy={busy}
                    primary={{ label: "Simpan Skema", type: "submit" }}
                />
            </form>
        </div>
    );
}
