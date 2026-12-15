"use client";
import { useState, type FormEvent } from "react";
import { ErrorNote, Field, Modal } from "../../components/ui";
import { usePrivacy } from "../../hooks/usePrivacy";
import { post } from "../../lib/api";
import { type Account, type Goal, formatDots, money, parseDigits } from "../../lib/domain";

export function GoalActionModal({
    goal,
    mode,
    accounts,
    defaultAccountId,
    onClose,
    onDone,
}: {
    goal: Goal;
    mode: "allocate" | "release";
    accounts: Account[];
    defaultAccountId?: string | null;
    onClose: () => void;
    onDone: (msg: string) => void;
}) {
    const { fmtBalance } = usePrivacy();
    const isAllocate = mode === "allocate";
    const eligibleAccounts = isAllocate
        ? accounts.filter(a => a.balance != null && (a.free_balance ?? a.balance) > 0)
        : (goal.allocations || [])
              .filter(al => al.amount > 0)
              .map(al => ({
                  id: al.account_id,
                  name: al.account_name,
                  available: al.amount,
              }));

    const initialAccId = isAllocate
        ? (defaultAccountId && eligibleAccounts.some(a => a.id === defaultAccountId)
              ? defaultAccountId
              : eligibleAccounts[0]?.id || "")
        : eligibleAccounts[0]?.id || "";

    const [accountId, setAccountId] = useState(initialAccId);
    const [amount, setAmount] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const selectedAvailable = isAllocate
        ? (() => {
              const a = accounts.find(x => x.id === accountId);
              return a ? Math.max(0, a.free_balance ?? a.balance ?? 0) : 0;
          })()
        : (goal.allocations || []).find(x => x.account_id === accountId)?.amount ?? 0;

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const num = parseDigits(amount);
        if (!accountId || num <= 0) {
            setError("Pilih dompet dan isi nominal yang valid.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await post(`/goals/${goal.id}/${mode}`, { account_id: accountId, amount: num });
            onDone(
                isAllocate
                    ? `${money(num)} disisihkan ke target ${goal.name}.`
                    : `${money(num)} ditarik kembali ke saldo bebas.`
            );
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Gagal memproses dana target.");
        } finally {
            setBusy(false);
        }
    }

    const remainingTarget = goal.remaining_target ?? Math.max(0, goal.target - goal.reserved);

    return (
        <Modal
            title={isAllocate ? `Sisihkan ke ${goal.name}` : `Tarik dari ${goal.name}`}
            onClose={onClose}
        >
            {eligibleAccounts.length ? (
                <form className="form" onSubmit={submit}>
                    <Field label={isAllocate ? "Ambil dari saldo bebas dompet" : "Kembalikan ke dompet"}>
                        <select value={accountId} onChange={e => setAccountId(e.target.value)} required>
                            {isAllocate
                                ? accounts
                                      .filter(a => a.balance != null && (a.free_balance ?? a.balance) > 0)
                                      .map(a => (
                                          <option key={a.id} value={a.id}>
                                              {a.name} · Bebas {fmtBalance(a.free_balance ?? a.balance ?? 0)}
                                          </option>
                                      ))
                                : (goal.allocations || [])
                                      .filter(al => al.amount > 0)
                                      .map(al => (
                                          <option key={al.account_id} value={al.account_id}>
                                              {al.account_name} · Tersimpan {fmtBalance(al.amount)}
                                          </option>
                                      ))}
                        </select>
                    </Field>

                    <div className="amount-hero-box">
                        <span className="amount-hero-label">
                            {isAllocate ? "Nominal disisihkan" : "Nominal ditarik"} (maks {fmtBalance(selectedAvailable)})
                        </span>
                        <div className="amount-hero-input-row">
                            <span className="currency-prefix">Rp</span>
                            <input
                                type="text"
                                inputMode="numeric"
                                autoFocus
                                required
                                value={formatDots(amount)}
                                onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                                placeholder="0"
                            />
                        </div>
                        <div className="quick-nominal-row">
                            {[100000, 250000, 500000, 1000000]
                                .filter(p => p <= selectedAvailable)
                                .map(p => (
                                    <button
                                        key={p}
                                        type="button"
                                        className="nominal-chip"
                                        onClick={() => setAmount(String(p))}
                                    >
                                        {p >= 1000000 ? `${p / 1000000}jt` : `${p / 1000}rb`}
                                    </button>
                                ))}
                            {isAllocate && remainingTarget > 0 && remainingTarget <= selectedAvailable && (
                                <button
                                    type="button"
                                    className="nominal-chip"
                                    onClick={() => setAmount(String(remainingTarget))}
                                >
                                    Penuhi target
                                </button>
                            )}
                            {!isAllocate && selectedAvailable > 0 && (
                                <button
                                    type="button"
                                    className="nominal-chip"
                                    onClick={() => setAmount(String(selectedAvailable))}
                                >
                                    Tarik semua
                                </button>
                            )}
                        </div>
                    </div>

                    <ErrorNote message={error} />
                    <div className="btns" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className="btn" onClick={onClose} disabled={busy}>
                            Batal
                        </button>
                        <button type="submit" className="btn primary" disabled={busy}>
                            {busy ? "Memproses…" : isAllocate ? "Sisihkan Dana" : "Tarik Dana"}
                        </button>
                    </div>
                </form>
            ) : (
                <p className="empty">
                    {isAllocate
                        ? "Belum ada dompet dengan saldo bebas positif. Pastikan saldo awal dompet sudah diatur."
                        : "Belum ada dana yang tersimpan pada target ini."}
                </p>
            )}
        </Modal>
    );
}
