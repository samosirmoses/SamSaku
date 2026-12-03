"use client";
import { useMemo, useState } from "react";
import { ArrowRight, Sparkles, X, Zap } from "lucide-react";
import {
    type Account,
    type Category,
    type CategoryHint,
    type Transaction,
    kindLabels,
    money,
    shortDate,
} from "../../lib/domain";
import { type QuickParseResult, parseQuickTransaction } from "../../lib/quickParse";

export function EntryQuickTextBar({
    accounts,
    categories,
    transactions,
    categoryHints,
    defaultAccountId,
    todayIso,
    onApply,
    onClose,
}: {
    accounts: Account[];
    categories: Category[];
    transactions: Transaction[];
    categoryHints: CategoryHint[];
    defaultAccountId?: string | null;
    todayIso: string;
    onApply: (parsed: QuickParseResult) => void;
    onClose: () => void;
}) {
    const [text, setText] = useState("");

    const parsed = useMemo(
        () =>
            parseQuickTransaction(text, {
                accounts,
                categories,
                transactions,
                categoryHints,
                defaultAccountId,
                todayIso,
            }),
        [text, accounts, categories, transactions, categoryHints, defaultAccountId, todayIso]
    );

    function applyParsed() {
        if (!parsed) return;
        onApply(parsed);
        setText("");
    }

    return (
        <div className="quick-text-bar" role="region" aria-label="Mode ketik cepat transaksi">
            <div className="quick-text-head">
                <span>
                    <Zap size={13} /> <b>Ketik Cepat Lokal</b> <small className="muted">(offline, instan)</small>
                </span>
                <button
                    type="button"
                    className="icon-btn sm-icon"
                    aria-label="Tutup mode ketik cepat"
                    onClick={onClose}
                >
                    <X size={14} />
                </button>
            </div>
            <div className="quick-text-input-row">
                <input
                    type="text"
                    value={text}
                    autoFocus
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            applyParsed();
                        }
                    }}
                    placeholder='Misal: "kopi 35k gopay", "tf 500rb bca ke gopay", "gaji 8jt bca"'
                    aria-label="Ketik kalimat transaksi cepat"
                />
                <button
                    type="button"
                    className="btn primary sm"
                    disabled={!parsed}
                    onClick={applyParsed}
                >
                    Isi Form <ArrowRight size={13} />
                </button>
            </div>
            {parsed ? (
                <div className="quick-text-preview" aria-live="polite">
                    <span className={`tx-kind-pill ${parsed.kind === "income" ? "positive" : parsed.kind === "transfer" ? "transfer" : "negative"}`}>
                        {kindLabels[parsed.kind]}
                    </span>
                    <strong>{money(parsed.amount)}</strong>
                    {parsed.fee > 0 && <small className="muted">+admin {money(parsed.fee)}</small>}
                    {parsed.kind === "transfer" ? (
                        <span className="quick-preview-chip">
                            {parsed.accountName || "?"} → {parsed.toAccountName || "?"}
                        </span>
                    ) : (
                        <>
                            {parsed.accountName && <span className="quick-preview-chip">{parsed.accountName}</span>}
                            {parsed.categoryName && (
                                <span className="quick-preview-chip cat">
                                    <Sparkles size={11} /> {parsed.categoryName}
                                </span>
                            )}
                        </>
                    )}
                    {parsed.date !== todayIso && (
                        <span className="quick-preview-chip">{shortDate(parsed.date)}</span>
                    )}
                </div>
            ) : (
                text.trim().length > 0 && (
                    <small className="muted">
                        Sertakan nominal seperti <code>35rb</code>, <code>1,5jt</code>, atau <code>50.000</code>.
                    </small>
                )
            )}
        </div>
    );
}
