/** Semantic privacy helpers for Wallet Balance Hide Mode.
 * Only values classified under scope "balance" are masked; operational cashflow,
 * transactions, budgets, bills, goals, charts, and reports ("activity") stay visible.
 */
import { compactMoney, money } from "./format";

export const PRIVACY_STORAGE_KEY = "samsaku-privacy";
export const MASKED_FULL = "Rp ••••••";
export const MASKED_COMPACT = "•••";

export type MoneyScope = "balance" | "activity";

export type PrivacyState = {
    hideBalances: boolean;
};

export function shouldMaskScope(scope: MoneyScope, state: PrivacyState): boolean {
    return scope === "balance" && state.hideBalances;
}

export function formatDisplayMoney(v: number, hidden: boolean): string {
    if (hidden) return MASKED_FULL;
    return money(v);
}

export function formatDisplayCompact(v: number, hidden: boolean): string {
    if (hidden) return MASKED_COMPACT;
    return compactMoney(v);
}

export function formatScopedMoney(
    v: number,
    scope: MoneyScope,
    state: PrivacyState,
    compact = false
): string {
    const masked = shouldMaskScope(scope, state);
    return compact ? formatDisplayCompact(v, masked) : formatDisplayMoney(v, masked);
}
