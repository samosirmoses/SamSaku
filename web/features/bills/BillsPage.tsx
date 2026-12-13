"use client";
import { CalendarClock, Check, ChevronRight, Loader2, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { ErrorNote } from "../../components/ui";
import { type Data, type RecurringBill, money, shortDate } from "../../lib/domain";
import { BillFormModal } from "../budgets/BillFormModal";
import { BillPayModal } from "../budgets/BillPayModal";
import { BILL_GROUP_LABELS, type BillGroupKey, FREQ_LABEL, dueLabel, groupBills } from "./billGroups";
import { BillDetailSheet } from "./BillDetailSheet";
import { useBillActions } from "./useBillActions";

const GROUP_ORDER: BillGroupKey[] = ["overdue", "week", "cycle", "later", "inactive"];

/** Tagihan: totals first (per month, this month, paid, remaining installment debt), then a due-date timeline. */
export function BillsPage({ data, onDone }: { data: Data; onDone: (msg?: string) => void }) {
    const bills = data.recurring_bills || [];
    const ov = data.bills_overview;
    const defaultAcc = data.settings?.default_account_id;
    const actions = useBillActions(defaultAcc, onDone);
    const groups = useMemo(() => groupBills(bills), [bills]);
    const [detailId, setDetailId] = useState<string | null>(null);
    const [formBill, setFormBill] = useState<RecurringBill | null | undefined>(undefined);
    const [payBill, setPayBill] = useState<RecurringBill | null>(null);
    const detail = bills.find(b => b.id === detailId) || null;

    const unpaid = ov?.unpaid_cycle ?? bills.filter(b => b.active).reduce((s, b) => s + b.cycle_amount, 0);
    const paid = ov?.paid_cycle ?? 0;
    const cycleTotal = unpaid + paid;
    const paidPct = cycleTotal > 0 ? Math.round((100 * paid) / cycleTotal) : 0;

    function pay(b: RecurringBill) {
        if (!actions.quickPay(b)) setPayBill(b);
    }

    return (
        <div className="stack" style={{ gap: 20 }}>
            <section className="hero clean-hero">
                <div className="clean-hero-main">
                    <div className="hero-balance-col">
                        <p className="hero-eyebrow">Total tagihan per bulan</p>
                        <h2>{money(ov?.monthly_equivalent_total ?? 0)}</h2>
                    </div>
                    <button type="button" className="hero-safe-pill" onClick={() => setFormBill(null)}>
                        <Plus size={14} /> Tagihan baru
                    </button>
                </div>
                <div className="hero-cashflow-bar">
                    <div className="hero-cf-item">
                        <span>Belum dibayar bulan ini</span>
                        <strong className={unpaid > 0 ? "cf-out" : ""}>{money(unpaid)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Sudah dibayar</span>
                        <strong className={paid > 0 ? "cf-in" : ""}>{money(paid)}</strong>
                    </div>
                    <div className="hero-cf-item">
                        <span>Sisa utang cicilan</span>
                        <strong>{money(ov?.installment_remaining ?? 0)}</strong>
                    </div>
                </div>
                {cycleTotal > 0 && (
                    <div className="bar-line hero-progress" aria-label={`${paidPct}% tagihan bulan ini sudah dibayar`}>
                        <span className="bar-track">
                            <span className="bar bar-safe" style={{ width: `${Math.max(2, paidPct)}%` }} />
                        </span>
                        <small>{paidPct}% dibayar bulan ini</small>
                    </div>
                )}
            </section>

            {bills.length === 0 && (
                <section className="card empty-hint-box">
                    <CalendarClock size={22} />
                    <p className="empty" style={{ margin: 0 }}>
                        Belum ada tagihan. Tambahkan listrik, internet, langganan, kos, atau cicilan supaya total kewajiban
                        bulanan dan sisa uang bebas selalu akurat.
                    </p>
                    <button type="button" className="btn primary sm" onClick={() => setFormBill(null)}>
                        <Plus size={14} /> Tambah tagihan
                    </button>
                </section>
            )}

            {GROUP_ORDER.filter(k => groups[k].length).map(key => (
                <section key={key} className="card">
                    <div className="section-title">
                        <h2 className={key === "overdue" ? "expense-amt" : ""}>{BILL_GROUP_LABELS[key]}</h2>
                        <small className="muted">
                            {groups[key].length} · {money(groups[key].reduce((s, b) => s + b.amount, 0))}
                        </small>
                    </div>
                    <div className="flat-list">
                        {groups[key].map(b => (
                            <div key={b.id} className="bill-line">
                                <button type="button" className="bill-line-main" onClick={() => setDetailId(b.id)}>
                                    <span className="bill-line-copy">
                                        <strong>{b.name}</strong>
                                        <small className={"muted bill-due " + b.status}>
                                            {dueLabel(b, shortDate)} · {FREQ_LABEL[b.frequency]}
                                            {b.kind === "installment" && b.total_installments
                                                ? ` · ${b.paid_installments}/${b.total_installments}`
                                                : ""}
                                        </small>
                                    </span>
                                    <span className="bill-line-amount">{money(b.amount)}</span>
                                    <ChevronRight size={15} className="muted bill-line-chevron" />
                                </button>
                                {/* One-tap pay only for bills due now or this cycle; later ones go through the detail sheet. */}
                                {b.active && key !== "later" && (
                                    <button
                                        type="button"
                                        className="btn sm bill-line-pay"
                                        disabled={actions.busyId === b.id}
                                        aria-busy={actions.busyId === b.id || undefined}
                                        onClick={() => pay(b)}
                                        aria-label={`Tandai ${b.name} lunas`}
                                    >
                                        {actions.busyId === b.id ? (
                                            <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                        ) : (
                                            <Check size={14} />
                                        )}
                                        <span className="bill-line-pay-label">Lunas</span>
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </section>
            ))}

            {/* Reserved at the end so the empty slot never opens a gap between the summary and the list (§6.4). */}
            <ErrorNote message={actions.error} reserveSpace />

            {detail && (
                <BillDetailSheet
                    bill={detail}
                    busy={actions.busyId === detail.id}
                    error={actions.error}
                    onPay={() => {
                        setDetailId(null);
                        pay(detail);
                    }}
                    onPayCustom={() => {
                        setDetailId(null);
                        setPayBill(detail);
                    }}
                    onSkip={() => actions.skip(detail)}
                    onEdit={() => {
                        setDetailId(null);
                        setFormBill(detail);
                    }}
                    onToggleActive={() => actions.toggleActive(detail)}
                    onDelete={() => actions.remove(detail)}
                    onClose={() => setDetailId(null)}
                />
            )}

            {formBill !== undefined && (
                <BillFormModal
                    bill={formBill}
                    accounts={data.accounts}
                    categories={data.categories}
                    defaultAccountId={defaultAcc}
                    onClose={() => setFormBill(undefined)}
                    onDone={onDone}
                />
            )}
            {payBill && (
                <BillPayModal
                    bill={payBill}
                    accounts={data.accounts}
                    defaultAccountId={defaultAcc}
                    onClose={() => setPayBill(null)}
                    onDone={onDone}
                />
            )}
        </div>
    );
}
