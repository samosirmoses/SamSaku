"use client";
import { useState, type FormEvent } from "react";
import { ChevronRight, Plus, Sparkles, Target } from "lucide-react";
import { EmptyState, ErrorNote, Field, Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { del, patch, post } from "../../lib/api";
import { type Data, type Goal, formatDots, money, parseDigits, shortDate } from "../../lib/domain";
import { GoalActionModal } from "./GoalActionModal";
import { GoalDetailSheet } from "./GoalDetailSheet";
import { SchemeWizardModal } from "./SchemeWizardModal";

export function GoalsPanel({
    data,
    onDone,
}: {
    data: Data;
    onDone: (msg?: string) => void;
}) {
    const { fmtBalance } = usePrivacy();
    const goals = data.goals || [];
    const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
    const [formModal, setFormModal] = useState<{ mode: "create" | "edit"; goal?: Goal } | null>(null);
    const [transferModal, setTransferModal] = useState<{ goal: Goal; mode: "allocate" | "release" } | null>(null);
    const [schemeOpen, setSchemeOpen] = useState(false);

    const [name, setName] = useState("");
    const [target, setTarget] = useState("");
    const [targetDate, setTargetDate] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const detailGoal = goals.find(g => g.id === detailGoalId) || null;

    function openCreate() {
        setName("");
        setTarget("");
        setTargetDate("");
        setError("");
        setFormModal({ mode: "create" });
    }

    function openEdit(g: Goal) {
        setName(g.name);
        setTarget(String(g.target));
        setTargetDate(g.target_date || "");
        setError("");
        setFormModal({ mode: "edit", goal: g });
    }

    async function saveGoal(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const num = parseDigits(target);
        if (!name.trim() || num <= 0) {
            setError("Isi nama tujuan dan target nominal tabungan.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            if (formModal?.mode === "edit" && formModal.goal) {
                await patch(`/goals/${formModal.goal.id}`, {
                    name: name.trim(),
                    target: num,
                    target_date: targetDate || null,
                    clear_target_date: !targetDate,
                });
                onDone("Target tabungan diperbarui.");
            } else {
                await post("/goals", {
                    name: name.trim(),
                    target: num,
                    target_date: targetDate || null,
                });
                onDone("Target tabungan ditambahkan.");
            }
            setFormModal(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menyimpan target.");
        } finally {
            setBusy(false);
        }
    }

    async function removeGoal(goal: Goal): Promise<boolean> {
        setBusy(true);
        setError("");
        try {
            await del("/goals/" + goal.id);
            onDone(`Target ${goal.name} dihapus.`);
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus tujuan.");
            return false;
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Target &amp; Amplop Tabungan</h2>
                    <small className="muted">
                        Sisihkan saldo bebas langsung ke amplop target atau jalankan skema bagi gaji otomatis.
                    </small>
                </div>
                <div className="btns">
                    <button type="button" className="btn sm" onClick={() => setSchemeOpen(true)}>
                        <Sparkles size={14} /> Bagi Gaji Otomatis
                    </button>
                    <button type="button" className="btn primary sm" onClick={openCreate}>
                        <Plus size={14} /> Tambah Target
                    </button>
                </div>
            </div>

            <ErrorNote message={!formModal && !detailGoal ? error : ""} />

            {goals.length ? (
                <div className="flat-list">
                    {goals.map(g => {
                        const pct = g.percent ?? (g.target > 0 ? Math.min(100, Math.round((100 * g.reserved) / g.target)) : 0);
                        return (
                            <div key={g.id} className="flat-row budget-flat-row">
                                <button
                                    type="button"
                                    className="wallet-row-btn"
                                    onClick={() => {
                                        setError("");
                                        setDetailGoalId(g.id);
                                    }}
                                    aria-label={`Detail target ${g.name}`}
                                >
                                    <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 6 }}>
                                        <div className="budget-row-top">
                                            <div style={{ minWidth: 0 }}>
                                                <strong>{g.name}</strong>
                                                <small className="muted" style={{ display: "block" }}>
                                                    Terkumpul <b>{fmtBalance(g.reserved)}</b> dari <b>{money(g.target)}</b> ({pct}%)
                                                    {g.target_date ? ` · Target ${shortDate(g.target_date)}` : ""}
                                                    {g.monthly_suggestion ? ` · Saran ${money(g.monthly_suggestion)}/bln` : ""}
                                                </small>
                                            </div>
                                            <ChevronRight size={15} className="muted" aria-hidden="true" />
                                        </div>
                                        <div className="bar-line">
                                            <span className="bar-track" style={{ height: 7 }}>
                                                <span className="bar bar-safe" style={{ width: Math.max(2, pct) + "%" }} />
                                            </span>
                                        </div>
                                        {g.allocations && g.allocations.length > 0 && (
                                            <div className="review-parsed-tags">
                                                {g.allocations.map(al => (
                                                    <span key={al.account_id} className="tx-split-pill">
                                                        {al.account_name}: {fmtBalance(al.amount)}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </button>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <EmptyState
                    compact
                    icon={<Target size={20} />}
                    title="Belum ada target tabungan"
                    description="Mulai menyisihkan dana darurat atau rencana belanja besar ke amplop tabungan."
                    actionLabel="Tambah Target"
                    onAction={openCreate}
                />
            )}

            {detailGoal && (
                <GoalDetailSheet
                    goal={detailGoal}
                    busy={busy}
                    error={error}
                    onAllocate={() => {
                        const targetGoal = detailGoal;
                        setDetailGoalId(null);
                        setTransferModal({ goal: targetGoal, mode: "allocate" });
                    }}
                    onRelease={() => {
                        const targetGoal = detailGoal;
                        setDetailGoalId(null);
                        setTransferModal({ goal: targetGoal, mode: "release" });
                    }}
                    onEdit={() => {
                        const targetGoal = detailGoal;
                        setDetailGoalId(null);
                        openEdit(targetGoal);
                    }}
                    onDelete={() => removeGoal(detailGoal)}
                    onClose={() => {
                        setError("");
                        setDetailGoalId(null);
                    }}
                />
            )}

            {formModal && (
                <Modal
                    title={formModal.mode === "edit" ? "Ubah Target Tabungan" : "Tambah Target Tabungan"}
                    onClose={() => setFormModal(null)}
                >
                    <form className="form" onSubmit={saveGoal}>
                        <Field label="Nama target tabungan">
                            <input
                                value={name}
                                onChange={e => setName(e.target.value)}
                                placeholder="Contoh: Dana Darurat"
                                autoFocus
                                required
                            />
                        </Field>
                        <Field label="Nominal target (Rp)">
                            <input
                                type="text"
                                inputMode="numeric"
                                value={formatDots(target)}
                                onChange={e => setTarget(e.target.value.replace(/\D/g, ""))}
                                placeholder="5.000.000"
                                required
                            />
                        </Field>
                        <Field label="Tanggal target (opsional)">
                            <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} />
                        </Field>
                        <ErrorNote message={error} />
                        <div className="btns" style={{ justifyContent: "flex-end" }}>
                            <button type="button" className="btn" onClick={() => setFormModal(null)} disabled={busy}>
                                Batal
                            </button>
                            <button type="submit" className="btn primary" disabled={busy}>
                                {busy ? "Menyimpan…" : "Simpan Target"}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {transferModal && (
                <GoalActionModal
                    goal={transferModal.goal}
                    mode={transferModal.mode}
                    accounts={data.accounts}
                    defaultAccountId={data.settings?.default_account_id}
                    onClose={() => setTransferModal(null)}
                    onDone={msg => onDone(msg)}
                />
            )}

            {schemeOpen && (
                <SchemeWizardModal data={data} onClose={() => setSchemeOpen(false)} onDone={msg => onDone(msg)} />
            )}
        </section>
    );
}
