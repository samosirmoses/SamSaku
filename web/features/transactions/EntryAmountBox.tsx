"use client";
import type { RefObject } from "react";
import { Calculator, Keyboard } from "lucide-react";
import { type Transaction, formatDots, kindLabels, money } from "../../lib/domain";

export function EntryAmountBox({
    kind,
    amount,
    numAmount,
    amountOptions,
    amountInputRef,
    numpadOpen = false,
    calcExpr = "",
    onToggleNumpad,
    onAmountChange,
}: {
    kind: Transaction["kind"];
    amount: string;
    numAmount: number;
    amountOptions: number[];
    amountInputRef: RefObject<HTMLInputElement | null>;
    numpadOpen?: boolean;
    calcExpr?: string;
    onToggleNumpad?: () => void;
    onAmountChange: (val: string) => void;
}) {
    return (
        <div className={`amount-hero-box ${kind}`}>
            <div className="amount-hero-top">
                <span className="amount-hero-label">Nominal {kindLabels[kind]}</span>
                <div className="amount-hero-controls">
                    {onToggleNumpad && (
                        <button
                            type="button"
                            className={"amount-mode-btn" + (numpadOpen ? " active" : "")}
                            title={numpadOpen ? "Beralih ke keyboard biasa" : "Buka papan angka & kalkulator"}
                            onClick={onToggleNumpad}
                        >
                            {numpadOpen ? <Keyboard size={13} /> : <Calculator size={13} />}
                            <span>{numpadOpen ? "Keyboard" : "Numpad"}</span>
                        </button>
                    )}
                    {numAmount > 0 && (
                        <button
                            type="button"
                            className="amount-clear-btn"
                            onClick={() => {
                                onAmountChange("");
                                if (!numpadOpen) amountInputRef.current?.focus();
                            }}
                        >
                            Hapus
                        </button>
                    )}
                </div>
            </div>
            {calcExpr && <small className="amount-calc-expr">{calcExpr}</small>}
            <div className="amount-hero-input-row">
                <span className="currency-prefix">
                    {kind === "income" || kind === "refund" ? "+Rp" : kind === "transfer" ? "⇄ Rp" : "−Rp"}
                </span>
                <input
                    ref={amountInputRef}
                    type="text"
                    inputMode={numpadOpen ? "none" : "numeric"}
                    aria-label="Nominal (Rp)"
                    value={formatDots(amount)}
                    onChange={e => onAmountChange(e.target.value.replace(/\D/g, ""))}
                    placeholder="0"
                    required
                />
            </div>
            <div className="quick-nominal-row">
                {numAmount > 0 && numAmount < 100_000 && (
                    <button
                        type="button"
                        className="nominal-chip accent"
                        title="Kalikan 1.000"
                        onClick={() => onAmountChange(String(numAmount * 1000))}
                    >
                        .000
                    </button>
                )}
                {[15000, 25000, 50000, 100000, 250000].map(preset => (
                    <button
                        key={preset}
                        type="button"
                        className={"nominal-chip " + (numAmount === preset ? "active" : "")}
                        onClick={() => onAmountChange(String(preset))}
                    >
                        {preset / 1000}rb
                    </button>
                ))}
            </div>
            {amountOptions.length > 1 && (
                <div className="amount-chips" style={{ marginTop: "var(--space-6)" }}>
                    <small>Kandidat total dari struk:</small>
                    <div className="btns">
                        {amountOptions.map(val => (
                            <button
                                key={val}
                                type="button"
                                className={"chip " + (numAmount === val ? "active" : "")}
                                onClick={() => onAmountChange(String(val))}
                            >
                                {money(val)}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
