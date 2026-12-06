"use client";
import { useState } from "react";
import { del, patch, post } from "../../lib/api";
import { type RecurringBill, money } from "../../lib/domain";

/** Shared pay / skip / pause / delete actions for bills (1 request each, then refresh via onDone). */
export function useBillActions(defaultAccountId: string | null | undefined, onDone: (msg?: string) => void) {
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState("");

    async function run(bill: RecurringBill, fn: () => Promise<string>, fallback: string) {
        setBusyId(bill.id);
        setError("");
        try {
            onDone(await fn());
            return true;
        } catch (err) {
            setError(err instanceof Error ? err.message : fallback);
            return false;
        } finally {
            setBusyId(null);
        }
    }

    /** Returns false when the bill has no wallet and a pay sheet is needed. */
    function quickPay(bill: RecurringBill): boolean {
        const account = bill.account_id || defaultAccountId;
        if (!account) return false;
        void run(
            bill,
            async () => {
                const res = await post<{ completed?: boolean }>(`/recurring-bills/${bill.id}/pay`, {
                    account_id: account,
                    expected_due_date: bill.next_due_date,
                });
                return res?.completed ? `Cicilan ${bill.name} lunas seluruhnya!` : `${bill.name} (${money(bill.amount)}) ditandai lunas.`;
            },
            "Gagal mencatat pembayaran tagihan."
        );
        return true;
    }

    const skip = (bill: RecurringBill) =>
        run(
            bill,
            async () => {
                await post(`/recurring-bills/${bill.id}/skip`, { expected_due_date: bill.next_due_date });
                return `${bill.name} periode ini dilewati.`;
            },
            "Gagal melewati tagihan."
        );

    const toggleActive = (bill: RecurringBill) =>
        run(
            bill,
            async () => {
                await patch(`/recurring-bills/${bill.id}`, { active: !bill.active });
                return bill.active ? `${bill.name} dijeda.` : `${bill.name} diaktifkan kembali.`;
            },
            "Gagal mengubah status tagihan."
        );

    const remove = (bill: RecurringBill) =>
        run(
            bill,
            async () => {
                await del(`/recurring-bills/${bill.id}`);
                return `Jadwal ${bill.name} dihapus.`;
            },
            "Gagal menghapus jadwal tagihan."
        );

    return { busyId, error, setError, quickPay, skip, toggleActive, remove };
}
