import { type Data, type Review, today } from "../../lib/domain";

export function sourceLabel(src: string): string {
    const s = (src || "").toLowerCase();
    if (s === "bca") return "myBCA";
    if (s === "gopay") return "GoPay";
    if (s === "telegram") return "Telegram";
    if (s === "receipt") return "Foto Struk";
    return src.toUpperCase();
}

export function buildQuickReviewPayload(r: Review, data: Data): Record<string, unknown> | null {
    const p = r.parsed;
    if (!p || !p.amount || p.amount <= 0) return null;
    if (
        Array.isArray((p as Record<string, unknown>).candidates) &&
        ((p as Record<string, unknown>).candidates as unknown[]).length > 0
    ) {
        return null;
    }
    const kind = p.kind || "expense";
    const accountId =
        (p.account_id && data.accounts.some(a => a.id === p.account_id) ? p.account_id : "") ||
        (kind !== "transfer" &&
        data.settings?.default_account_id &&
        data.accounts.some(a => a.id === data.settings.default_account_id)
            ? data.settings.default_account_id
            : "");
    if (!accountId) return null;

    if (kind === "transfer") {
        if (!p.to_account_id || p.to_account_id === accountId || !data.accounts.some(a => a.id === p.to_account_id)) {
            return null;
        }
        return {
            date: p.date || today(),
            kind: "transfer",
            account_id: accountId,
            to_account_id: p.to_account_id,
            amount: p.amount,
            fee: Number(p.fee || 0),
            description: (p.description || p.merchant || r.text || "").slice(0, 500),
            category_id: null,
        };
    }

    const validCatId =
        p.category_id && data.categories.some(c => c.id === p.category_id && !c.archived) ? p.category_id : null;

    return {
        date: p.date || today(),
        kind: kind === "income" ? "income" : "expense",
        account_id: accountId,
        amount: p.amount,
        description: (p.description || p.merchant || r.text || "").slice(0, 500),
        category_id: validCatId,
    };
}
