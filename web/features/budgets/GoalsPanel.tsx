"use client";
import { useState } from "react";
import { PiggyBank, Plus, Sparkles } from "lucide-react";
import { EmptyState } from "../../components/ui";
import type { Data, Goal } from "../../lib/domain";
import { GoalFormModal } from "../savings/GoalFormModal";
import { GoalRow } from "../savings/GoalRow";
import { GoalActionModal } from "./GoalActionModal";
import { SchemeWizardModal } from "./SchemeWizardModal";

/** Daftar amplop target tabungan beserta aksi Sisihkan/Tarik, Ubah, dan wizard Bagi Gaji Otomatis. */
export function GoalsPanel({ data, onDone }: { data: Data; onDone: (msg?: string) => void }) {
    const goals = data.goals || [];
    const [formModal, setFormModal] = useState<{ goal?: Goal } | null>(null);
    const [transferModal, setTransferModal] = useState<{ goal: Goal; mode: "allocate" | "release" } | null>(null);
    const [schemeOpen, setSchemeOpen] = useState(false);

    return (
        <section className="card goals-card">
            <div className="section-title">
                <div>
                    <h2>Target &amp; Amplop</h2>
                    <small className="muted">Sisihkan saldo bebas ke amplop, atau bagi gaji otomatis tiap bulan.</small>
                </div>
                <div className="btns">
                    <button type="button" className="btn sm" onClick={() => setSchemeOpen(true)}>
                        <Sparkles size={14} /> Bagi Gaji
                    </button>
                    <button type="button" className="btn primary sm" onClick={() => setFormModal({})}>
                        <Plus size={14} /> Target
                    </button>
                </div>
            </div>

            {goals.length ? (
                <div className="goal-list cascade">
                    {goals.map((g, i) => (
                        <GoalRow
                            key={g.id}
                            goal={g}
                            index={i}
                            busy={false}
                            onAllocate={() => setTransferModal({ goal: g, mode: "allocate" })}
                            onRelease={() => setTransferModal({ goal: g, mode: "release" })}
                            onEdit={() => setFormModal({ goal: g })}
                        />
                    ))}
                </div>
            ) : (
                <EmptyState
                    icon={<PiggyBank size={22} />}
                    title="Belum ada target tabungan"
                    description="Mulai dari dana darurat atau rencana belanja besar. Dana yang disisihkan tetap di dompetnya, hanya ditandai untuk target."
                    actionLabel="Tambah target"
                    onAction={() => setFormModal({})}
                />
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
