/** Pure privacy masking helpers for Hide Balance Mode (FinPlan Rule #6). */
import { compactMoney, money } from "./format";

export const PRIVACY_STORAGE_KEY = "samsaku-privacy";
export const MASKED_FULL = "Rp ••••••";
export const MASKED_COMPACT = "•••";

const RUPIAH_TEXT_RX = /([+\-−]\s*)?Rp\.?\s*\d[\d.]*(?:,\d+)?(?:rb|jt|M)?/gi;

export function formatDisplayMoney(v: number, hidden: boolean): string {
    if (hidden) return MASKED_FULL;
    return money(v);
}

export function formatDisplayCompact(v: number, hidden: boolean): string {
    if (hidden) return MASKED_COMPACT;
    return compactMoney(v);
}

/** Mask any inline Rupiah figures inside server-generated insight text or tooltips. */
export function maskRupiahInText(text: string, hidden: boolean): string {
    if (!hidden || !text) return text;
    return text.replace(RUPIAH_TEXT_RX, (_, sign?: string) => `${sign ? sign.trim() : ""}Rp •••`);
}
