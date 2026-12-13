"use client";
import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import { EmptyState } from "../../components/ui";
import { type Data, type Goal, today } from "../../lib/domain";
import { GoalActionModal } from "../budgets/GoalActionModal";
import { SchemeWizardModal } from "../budgets/SchemeWizardModal";
import { GoalCard } from "./GoalCard";
import { GoalFormModal } from "./GoalFormModal";
import { goalRemaining, sortGoals } from "./goalStatus";

/**
 * Amplop target tabungan sebagai kisi kartu di kanvas (2 kolom di desktop, 1 di HP): yang berjalan dulu
 * menurut tenggat terdekat, yang tercapai paling akhir. Judul seksi membawa aksi Bagi Gaji dan + Target.
 */
export function GoalsBoard({ data, onDone }: { data: Data; onDone: (msg?: string) => void }) {
    const goals = sortGoals(data.goals || []);
    const todayIso = today();
    const [formModal, setFormModal] = useState<{ goal?: Goal } | null>(null);
    const [transferModal, setTransferModal] = useState<{ goal: Goal; mode: "allocate" | "release" } | null>(null);
    const [schemeOpen, setSchemeOpen] = useState(false);
    const doneCount = goals.filter(g => g.target > 0 && goalRemaining(g) <= 0).length;
    const activeCount = goals.length - doneCount;
    const meta = goals.length
        ? [activeCount ? `${activeCount} berjalan` : "", doneCount ? `${doneCount} tercapai` : ""].filter(Boolean).join(" · ")
        : "Sisihkan saldo bebas ke amplop";

    return (
        <section className="goals-board" aria-labelledby="goals-board-title">
            <div className="section-title page-section-head">
                <div>
                    <h2 id="goals-board-title">Target &amp; Amplop</h2>
                    <small className="muted">{meta}</small>
                </div>
                <div className="btns">
                    <button type="button" className="btn sm" onClick={() => setSchemeOpen(true)} title="Bagi gaji otomatis tiap bulan">
                        <Sparkles size={14} aria-hidden="true" /> Bagi Gaji
                    </button>
                    <button type="button" className="btn primary sm" onClick={() => setFormModal({})}>
                        <Plus size={14} aria-hidden="true" /> Target
                    </button>
                </div>
            </div>

            {goals.length ? (
                <div className="goal-grid">
                    {goals.map((g, i) => (
                        <GoalCard
                            key={g.id}
                            goal={g}
                            index={i}
                            todayIso={todayIso}
                            onAllocate={() => setTransferModal({ goal: g, mode: "allocate" })}
                            onRelease={() => setTransferModal({ goal: g, mode: "release" })}
                            onEdit={() => setFormModal({ goal: g })}
                        />
                    ))}
                    {goals.length % 2 === 1 && (
                        <button type="button" className="add-tile" onClick={() => setFormModal({})}>
                            <span className="cat-squircle" aria-hidden="true">
                                <Plus size={18} />
                            </span>
                            <strong>Tambah target</strong>
                            <small>Dana darurat, liburan, atau belanja besar</small>
                        </button>
                    )}
                </div>
            ) : (
                <div className="card">
                    <EmptyState
                        art="envelope"
                        title="Belum ada target tabungan"
                        description="Mulai dari dana darurat atau rencana belanja besar. Dana yang disisihkan tetap di dompetnya, hanya ditandai untuk target."
                        actionLabel="Tambah target"
                        onAction={() => setFormModal({})}
                    />
                </div>
            )}

            {formModal && <GoalFormModal goal={formModal.goal} onClose={() => setFormModal(null)} onDone={onDone} />}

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

            {schemeOpen && <SchemeWizardModal data={data} onClose={() => setSchemeOpen(false)} onDone={msg => onDone(msg)} />}
        </section>
    );
}
