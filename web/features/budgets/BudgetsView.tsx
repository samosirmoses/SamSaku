"use client";
import { useState } from "react";
import {
    AlertTriangle,
    ArrowRight,
    CalendarClock,
    CheckCircle2,
    Pencil,
    Plus,
    ShieldAlert,
    Sparkles,
    Target,
    Trash2,
    Wallet,
} from "lucide-react";
import type { PlanTab } from "../../components/layout/navigation";
import { CatIcon, ErrorNote } from "../../components/ui";
import { del } from "../../lib/api";
import { type Budget, type Data, money } from "../../lib/domain";
import { BudgetFormModal } from "./BudgetFormModal";
import { GoalsPanel } from "./GoalsPanel";

export function BudgetsView({
    data,
    tab,
    setTab,
    onSelectCategory,
    onDone,
}: {
    data: Data;
    tab: PlanTab;
    setTab: (next: PlanTab) => void;
    onSelectCategory?: (name: string) => void;
    onDone: () => void;
}) {
    const expenseCategories = data.categories.filter(c => c.kind === "expense" && !c.archived);
    const budgets = data.budgets || [];
    const unbudgeted = data.unbudgeted_categories || [];
    const pacing = data.summary?.pacing;

    const [modalSpec, setModalSpec] = useState<{ catId?: string; amount?: number } | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState("");

    const totalBudget = pacing?.total_budget ?? 0;
    const totalSpent = pacing?.total_budget_spent ?? 0;
    const totalRemaining = pacing?.budget_remaining ?? 0;
    const totalPct = pacing?.budget_spent_percent ?? 0;
    const remainingDays = pacing?.days_remaining ?? 0;
    const safeDailyTotal = pacing?.safe_daily_allowance ?? 0;

    async function removeBudget(b: Budget) {
        setBusyId(b.id);
        setError("");
        try {
            await del("/budgets/" + b.id);
            onDone();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal menghapus anggaran.");
        } finally {
            setBusyId(null);
        }
    }

    return (
        <div className="stack">
            <div className="subtab-bar" role="tablist" aria-label="Submenu Perencanaan">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "budgets"}
                    className={tab === "budgets" ? "active" : ""}
                    onClick={() => setTab("budgets")}
                >
                    <Wallet size={15} /> Anggaran
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "bills"}
                    className={tab === "bills" ? "active" : ""}
                    onClick={() => setTab("bills")}
                >
                    <CalendarClock size={15} /> Tagihan Rutin
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "goals"}
                    className={tab === "goals" ? "active" : ""}
                    onClick={() => setTab("goals")}
                >
                    <Target size={15} /> Target &amp; Gaji
                </button>
            </div>

            {tab === "budgets" && (
                <>
                    <section className="budget-hero card">
                        <div className="budget-hero-grid">
                            <div>
                                <small className="muted">Total anggaran siklus</small>
                                <h2>{money(totalBudget)}</h2>
                            </div>
                            <div>
                                <small className="muted">Terpakai siklus ini</small>
                                <h2 className="expense-amt">−{money(totalSpent)}</h2>
                            </div>
                            <div>
                                <small className="muted">
                                    {totalRemaining >= 0 ? "Sisa anggaran" : "Melebihi anggaran"}
                                </small>
                                <h2 className={totalRemaining >= 0 ? "income" : "expense-amt"}>
                                    {money(Math.abs(totalRemaining))}
                                </h2>
                                {totalRemaining > 0 && remainingDays > 0 && (
                                    <small className="safe-daily-pill">
                                        <Sparkles size={12} /> Aman {money(safeDailyTotal)} / hari ({remainingDays} hari
                                        tersisa)
                                    </small>
                                )}
                            </div>
                        </div>
                        {totalBudget > 0 && pacing && (
                            <div className="pacing-strip" style={{ marginTop: 14 }}>
                                <div className="bar-line">
                                    <span className="bar-track" style={{ height: 9 }}>
                                        <span
                                            className={
                                                "bar " +
                                                (totalPct > 100
                                                    ? "bar-over"
                                                    : totalPct >= 80
                                                      ? "bar-warn"
                                                      : "bar-safe")
                                            }
                                            style={{ width: Math.min(100, Math.max(2, totalPct)) + "%" }}
                                        />
                                    </span>
                                    <small>
                                        <b>{totalPct}%</b> anggaran terpakai
                                    </small>
                                </div>
                                <div className="bar-line" style={{ marginTop: 6 }}>
                                    <span className="bar-track" style={{ height: 6 }}>
                                        <span
                                            className="bar bar-muted"
                                            style={{ width: Math.min(100, Math.max(2, pacing.elapsed_percent)) + "%" }}
                                        />
                                    </span>
                                    <small className="muted">
                                        {pacing.elapsed_percent}% waktu siklus ({pacing.days_elapsed}/
                                        {pacing.days_total} hari)
                                    </small>
                                </div>
                            </div>
                        )}
                    </section>

                    <ErrorNote message={error} />

                    <section className="card">
                        <div className="section-title">
                            <div>
                                <h2>Anggaran per kategori</h2>
                                <small className="muted">
                                    Realisasi kategori induk otomatis menjumlahkan seluruh subkategorinya.
                                </small>
                            </div>
                            <button
                                type="button"
                                className="btn primary sm"
                                onClick={() => setModalSpec({ catId: expenseCategories[0]?.id })}
                            >
                                <Plus size={14} /> Atur Anggaran
                            </button>
                        </div>

                        {budgets.length ? (
                            <div className="flat-list">
                                {budgets.map(b => {
                                    const statusLabel =
                                        b.status === "over"
                                            ? "Terlampaui"
                                            : b.status === "warning"
                                              ? "Hampir habis"
                                              : "Aman";
                                    const StatusIcon =
                                        b.status === "over"
                                            ? ShieldAlert
                                            : b.status === "warning"
                                              ? AlertTriangle
                                              : CheckCircle2;
                                    const catSafeDaily =
                                        b.remaining > 0 && remainingDays > 0
                                            ? Math.floor(b.remaining / remainingDays)
                                            : 0;

                                    return (
                                        <div key={b.id} className="flat-row budget-flat-row">
                                            <div className="budget-row-top">
                                                <div className="budget-cat-title">
                                                    <span className="cat-icon">
                                                        <CatIcon name={b.category_name} />
                                                    </span>
                                                    <div>
                                                        <strong>{b.category_name}</strong>
                                                        <span className={"budget-badge " + b.status}>
                                                            <StatusIcon size={12} /> {statusLabel} ({b.percent}%)
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="btns">
                                                    {onSelectCategory && (
                                                        <button
                                                            type="button"
                                                            className="text-btn sm"
                                                            onClick={() => onSelectCategory(b.category_name)}
                                                        >
                                                            Transaksi <ArrowRight size={13} />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className="icon-btn sm-icon"
                                                        title="Ubah anggaran"
                                                        onClick={() =>
                                                            setModalSpec({ catId: b.category_id, amount: b.amount })
                                                        }
                                                    >
                                                        <Pencil size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="icon-btn sm-icon"
                                                        title="Hapus anggaran"
                                                        disabled={busyId === b.id}
                                                        onClick={() => removeBudget(b)}
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="bar-line">
                                                <span className="bar-track" style={{ height: 7 }}>
                                                    <span
                                                        className={
                                                            "bar " +
                                                            (b.status === "over"
                                                                ? "bar-over"
                                                                : b.status === "warning"
                                                                  ? "bar-warn"
                                                                  : "bar-safe")
                                                        }
                                                        style={{ width: Math.min(100, Math.max(2, b.percent)) + "%" }}
                                                    />
                                                </span>
                                            </div>

                                            <div className="budget-row-meta">
                                                <span>
                                                    Terpakai <b className="expense-amt">{money(b.spent)}</b> dari{" "}
                                                    <b>{money(b.amount)}</b>
                                                </span>
                                                <span className={b.remaining >= 0 ? "income" : "expense-amt"}>
                                                    {b.remaining >= 0
                                                        ? `Sisa ${money(b.remaining)}${catSafeDaily > 0 ? ` (${money(catSafeDaily)}/hr)` : ""}`
                                                        : `Lewat ${money(Math.abs(b.remaining))}`}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="empty">
                                Belum ada anggaran kategori. Klik <b>+ Atur Anggaran</b> untuk mulai memantau laju
                                belanja.
                            </p>
                        )}
                    </section>

                    {unbudgeted.length > 0 && (
                        <section className="card">
                            <div className="section-title">
                                <h2>Kategori belum beranggaran</h2>
                            </div>
                            <div className="flat-list">
                                {unbudgeted.map(u => (
                                    <div key={u.category_id} className="paper-line">
                                        <span>
                                            <strong>{u.category_name}</strong>
                                            <small>Terpakai siklus ini: {money(u.spent)}</small>
                                        </span>
                                        <button
                                            type="button"
                                            className="btn sm"
                                            onClick={() =>
                                                setModalSpec({
                                                    catId: u.category_id,
                                                    amount: u.suggested_amount,
                                                })
                                            }
                                        >
                                            <Plus size={13} /> Atur
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            )}

            {tab === "bills" && (
                <section className="card upcoming-panel">
                    <div className="section-title">
                        <div>
                            <h2>Tagihan Rutin &amp; Cicilan Tetap</h2>
                            <small className="muted">
                                Dijadwalkan pada Fase 2 (v3.0.0) — memisahkan kewajiban rutin dari transaksi lunas.
                            </small>
                        </div>
                        <CalendarClock size={18} />
                    </div>
                    <p className="empty">
                        Di sini Anda akan dapat menjadwalkan tagihan bulanan (listrik, internet, langganan) dan cicilan
                        ber-tenor lengkap dengan pengingat Telegram H-3, konfirmasi 1-klik, dan pengurangan otomatis
                        dari batas aman harian.
                    </p>
                </section>
            )}

            {tab === "goals" && <GoalsPanel goals={data.goals || []} onDone={onDone} />}

            {modalSpec && (
                <BudgetFormModal
                    categories={expenseCategories}
                    budgets={budgets}
                    initialCategoryId={modalSpec.catId}
                    initialAmount={modalSpec.amount}
                    onClose={() => setModalSpec(null)}
                    onDone={onDone}
                />
            )}
        </div>
    );
}
