/** Deterministic local Indonesian quick-text transaction parser (0 ms, offline-ready, no AI). */
import {
    type Account,
    type Category,
    type CategoryHint,
    type Transaction,
    matchCategoryClient,
} from "./domain";

export type QuickParseContext = {
    accounts: Account[];
    categories: Category[];
    transactions: Transaction[];
    categoryHints: CategoryHint[];
    defaultAccountId?: string | null;
    todayIso: string;
};

export type QuickParseResult = {
    kind: "expense" | "income" | "transfer";
    amount: number;
    fee: number;
    date: string;
    accountId: string | null;
    toAccountId: string | null;
    categoryId: string | null;
    description: string;
    accountName: string | null;
    toAccountName: string | null;
    categoryName: string | null;
};

const MAX_AMOUNT = 9_000_000_000_000_000;
const AMOUNT_RX = /(?<![\w*])(?:rp\.?\s*)?\d+(?:(?:[.,]\d{1,6})(?:rb|ribu|jt|juta|k)|(?:\.\d{3})*(?:,00)?(?:rb|ribu|jt|juta|k)?)(?!\w)/gi;
const FEE_RX = /\b(?:admin|biaya(?:\s+admin)?|fee)\s*(?:rp\.?\s*)?(\d+(?:(?:[.,]\d{1,6})(?:rb|ribu|jt|juta|k)|(?:\.\d{3})*(?:,00)?(?:rb|ribu|jt|juta|k)?))\b/i;
const TRANSFER_KW_RX = /\b(?:tf|transfer|pindah|top\s*up|topup|tarik\s+tunai)\b/i;
const TOPUP_RX = /\b(?:top\s*up|topup)\b/i;
const CASH_WITHDRAW_RX = /\btarik\s+tunai\b/i;
const DIRECTION_RX = /\b(?:dari|ke)\b|->|→/i;
const INCOME_KW_RX = /\b(?:gaji|bonus|pemasukan|income|thr|dividen|komisi|freelance|insentif)\b/i;

function escapeRegex(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function shiftIso(iso: string, deltaDays: number): string {
    const d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseIndonesianAmount(raw: string): number | null {
    let val = raw.toLowerCase().trim();
    val = val.replace(/^rp\.?\s*/, "").trim();
    val = val.replace(/juta$/, "jt").replace(/ribu$/, "rb");

    const wholeUnit = /^(\d{1,12})(k|rb|jt)$/.exec(val);
    if (wholeUnit) {
        const mult = wholeUnit[2] === "jt" ? 1_000_000 : 1_000;
        const out = Number(wholeUnit[1]) * mult;
        return out > 0 && out <= MAX_AMOUNT ? out : null;
    }

    const decUnit = /^(\d{1,12})[.,](\d{1,6})(k|rb|jt)$/.exec(val);
    if (decUnit) {
        const scale = decUnit[3] === "jt" ? 6 : 3;
        if (decUnit[2].length > scale) return null;
        const out = Number(decUnit[1]) * 10 ** scale + Number(decUnit[2].padEnd(scale, "0"));
        return out > 0 && out <= MAX_AMOUNT ? out : null;
    }

    val = val.replace(/,00$/, "");
    if (!/^(\d{1,3}(\.\d{3})+|\d{1,16})$/.test(val)) return null;
    const out = Number(val.replace(/\./g, ""));
    return out > 0 && out <= MAX_AMOUNT ? out : null;
}

type AccMatch = { start: number; end: number; account: Account };

function matchAccounts(text: string, accounts: Account[]): AccMatch[] {
    const spans: AccMatch[] = [];
    const usedIds = new Set<string>();
    const overlaps = (start: number, end: number) => spans.some(s => !(end <= s.start || start >= s.end));

    const sorted = [...accounts].sort(
        (a, b) => Math.max(b.name.length, (b.code || "").length) - Math.max(a.name.length, (a.code || "").length)
    );

    for (const acc of sorted) {
        if (usedIds.has(acc.id)) continue;
        for (const token of [acc.name, acc.code]) {
            if (!token) continue;
            const rx = new RegExp(`(?<!\\w)${escapeRegex(token)}(?!\\w)`, "i");
            const m = rx.exec(text);
            if (m && !overlaps(m.index, m.index + m[0].length)) {
                spans.push({ start: m.index, end: m.index + m[0].length, account: acc });
                usedIds.add(acc.id);
                break;
            }
        }
    }

    const lower = text.toLowerCase();
    for (const acc of sorted) {
        if (usedIds.has(acc.id)) continue;
        for (const token of [acc.name, acc.code]) {
            if (token && token.length >= 5) {
                const idx = lower.indexOf(token.toLowerCase());
                if (idx !== -1 && !overlaps(idx, idx + token.length)) {
                    spans.push({ start: idx, end: idx + token.length, account: acc });
                    usedIds.add(acc.id);
                    break;
                }
            }
        }
    }

    spans.sort((a, b) => a.start - b.start);
    return spans;
}

function resolveTransferAccounts(
    text: string,
    spans: AccMatch[],
    accounts: Account[]
): { fromAcc: Account | null; toAcc: Account | null } {
    let fromAcc: Account | null = null;
    let toAcc: Account | null = null;

    for (const span of spans) {
        const prefix = text.slice(Math.max(0, span.start - 14), span.start);
        if (!fromAcc && /\bdari\s+$/i.test(prefix)) {
            fromAcc = span.account;
        } else if (!toAcc && /(?:\bke\s+|->\s*|→\s*)$/i.test(prefix)) {
            toAcc = span.account;
        }
    }

    const remaining = spans.map(s => s.account).filter(a => a !== fromAcc && a !== toAcc);
    if (fromAcc && !toAcc && remaining.length) {
        toAcc = remaining[0];
    } else if (toAcc && !fromAcc && remaining.length) {
        fromAcc = remaining[0];
    } else if (!fromAcc && !toAcc) {
        if (TOPUP_RX.test(text)) {
            if (spans.length >= 2) {
                toAcc = spans[0].account;
                fromAcc = spans[1].account;
            } else if (spans.length === 1) {
                toAcc = spans[0].account;
            }
        } else if (CASH_WITHDRAW_RX.test(text)) {
            const isCash = (a: Account) =>
                (a.kind || "").toLowerCase() === "cash" || /\b(tunai|cash)\b/i.test(a.name);
            const nonCash = spans.map(s => s.account).filter(a => !isCash(a));
            const matchedCash = spans.map(s => s.account).filter(a => isCash(a));
            if (nonCash.length) {
                fromAcc = nonCash[0];
                toAcc = matchedCash[0] || accounts.find(a => a.id !== fromAcc!.id && isCash(a)) || null;
            } else if (spans.length >= 2) {
                fromAcc = spans[0].account;
                toAcc = spans[1].account;
            } else if (spans.length === 1) {
                fromAcc = spans[0].account;
            }
        } else if (spans.length >= 2) {
            fromAcc = spans[0].account;
            toAcc = spans[1].account;
        } else if (spans.length === 1) {
            fromAcc = spans[0].account;
        }
    }

    if (fromAcc && toAcc && fromAcc.id === toAcc.id) toAcc = null;
    return { fromAcc, toAcc };
}

export function parseQuickTransaction(rawInput: string, ctx: QuickParseContext): QuickParseResult | null {
    const clean = rawInput.trim().replace(/\s+/g, " ");
    if (!clean) return null;

    let txDate = ctx.todayIso;
    let working = clean;
    if (/\bkemarin\b/i.test(working)) {
        txDate = shiftIso(ctx.todayIso, -1);
        working = working.replace(/\bkemarin\b/gi, " ");
    } else if (/\bhari\s+ini\b/i.test(working)) {
        working = working.replace(/\bhari\s+ini\b/gi, " ");
    }

    const accSpans = matchAccounts(working, ctx.accounts);
    const isTransfer = TRANSFER_KW_RX.test(working) || (accSpans.length >= 2 && DIRECTION_RX.test(working));

    let fee = 0;
    let textForAmount = working;
    if (isTransfer) {
        const feeMatch = FEE_RX.exec(working);
        if (feeMatch) {
            const parsedFee = parseIndonesianAmount(feeMatch[1]);
            if (parsedFee != null) {
                fee = parsedFee;
                textForAmount = working.slice(0, feeMatch.index) + " " + working.slice(feeMatch.index + feeMatch[0].length);
            }
        }
    }

    const amountMatches: { raw: string; index: number; len: number; value: number }[] = [];
    AMOUNT_RX.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = AMOUNT_RX.exec(textForAmount)) !== null) {
        const value = parseIndonesianAmount(m[0]);
        if (value != null) {
            amountMatches.push({ raw: m[0], index: m.index, len: m[0].length, value });
        }
    }
    if (amountMatches.length !== 1) return null;
    const amount = amountMatches[0].value;

    // Build clean description by stripping amount, fee, and matched wallet tokens
    let desc = textForAmount.slice(0, amountMatches[0].index) + " " + textForAmount.slice(amountMatches[0].index + amountMatches[0].len);

    if (isTransfer) {
        const { fromAcc, toAcc } = resolveTransferAccounts(working, accSpans, ctx.accounts);
        const descClean = desc.replace(/\s+/g, " ").trim();
        const fallbackDesc =
            fromAcc && toAcc
                ? `Transfer ${fromAcc.name} → ${toAcc.name}`
                : toAcc
                  ? `Top up ${toAcc.name}`
                  : descClean || "Transfer";
        return {
            kind: "transfer",
            amount,
            fee,
            date: txDate,
            accountId: fromAcc?.id || null,
            toAccountId: toAcc?.id || null,
            categoryId: null,
            description: descClean.length >= 4 && !/^(tf|transfer|dari|ke|->|→|\s)+$/i.test(descClean) ? descClean : fallbackDesc,
            accountName: fromAcc?.name || null,
            toAccountName: toAcc?.name || null,
            categoryName: null,
        };
    }

    const kind: "income" | "expense" = INCOME_KW_RX.test(working) ? "income" : "expense";
    let pickedAcc: Account | null = accSpans[0]?.account || null;
    if (pickedAcc) {
        for (const token of [pickedAcc.name, pickedAcc.code]) {
            if (!token) continue;
            desc = desc.replace(new RegExp(`(?:\\b(?:pakai|pake|via|dari|di)\\s+)?(?<!\\w)${escapeRegex(token)}(?!\\w)`, "i"), " ");
        }
    } else if (ctx.defaultAccountId) {
        pickedAcc = ctx.accounts.find(a => a.id === ctx.defaultAccountId) || null;
    }

    const cleanDesc = desc.replace(/^[\s\-:,/]+|[\s\-:,/]+$/g, "").replace(/\s+/g, " ").trim();
    const finalDesc = cleanDesc || clean;
    const categoryId =
        matchCategoryClient(finalDesc, ctx.categories, ctx.transactions, kind, ctx.categoryHints) ||
        matchCategoryClient(clean, ctx.categories, ctx.transactions, kind, ctx.categoryHints) ||
        null;
    const categoryName = categoryId ? ctx.categories.find(c => c.id === categoryId)?.name || null : null;

    return {
        kind,
        amount,
        fee: 0,
        date: txDate,
        accountId: pickedAcc?.id || null,
        toAccountId: null,
        categoryId,
        description: finalDesc,
        accountName: pickedAcc?.name || null,
        toAccountName: null,
        categoryName,
    };
}
