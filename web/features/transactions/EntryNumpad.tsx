"use client";
import { Check, Delete, Minus, Plus } from "lucide-react";
import { type CalcKey, type CalcState, calcExpressionLabel, calcPreviewValue } from "../../lib/calculator";
import { money } from "../../lib/domain";

export function EntryNumpad({
    state,
    onKey,
    onDone,
}: {
    state: CalcState;
    onKey: (key: CalcKey) => void;
    onDone?: () => void;
}) {
    const expr = calcExpressionLabel(state);
    const previewVal = calcPreviewValue(state);
    const hasOp = state.operator !== null;

    return (
        <div className="entry-numpad" role="group" aria-label="Papan angka transaksi">
            {expr && (
                <div className="numpad-expr-bar" aria-live="polite">
                    <span className="numpad-expr-text">{expr}</span>
                    <strong className="numpad-expr-total">= {money(previewVal)}</strong>
                </div>
            )}
            <div className="numpad-grid">
                <button type="button" className="numpad-key" onClick={() => onKey("7")}>7</button>
                <button type="button" className="numpad-key" onClick={() => onKey("8")}>8</button>
                <button type="button" className="numpad-key" onClick={() => onKey("9")}>9</button>
                <button
                    type="button"
                    className="numpad-key op"
                    aria-label="Hapus satu digit"
                    onClick={() => onKey("backspace")}
                >
                    <Delete size={18} />
                </button>

                <button type="button" className="numpad-key" onClick={() => onKey("4")}>4</button>
                <button type="button" className="numpad-key" onClick={() => onKey("5")}>5</button>
                <button type="button" className="numpad-key" onClick={() => onKey("6")}>6</button>
                <button
                    type="button"
                    className={"numpad-key op" + (state.operator === "+" ? " active" : "")}
                    aria-label="Tambah"
                    onClick={() => onKey("+")}
                >
                    <Plus size={18} />
                </button>

                <button type="button" className="numpad-key" onClick={() => onKey("1")}>1</button>
                <button type="button" className="numpad-key" onClick={() => onKey("2")}>2</button>
                <button type="button" className="numpad-key" onClick={() => onKey("3")}>3</button>
                <button
                    type="button"
                    className={"numpad-key op" + (state.operator === "-" ? " active" : "")}
                    aria-label="Kurang"
                    onClick={() => onKey("-")}
                >
                    <Minus size={18} />
                </button>

                <button
                    type="button"
                    className="numpad-key muted-key"
                    aria-label="Bersihkan nominal"
                    onClick={() => onKey("clear")}
                >
                    C
                </button>
                <button type="button" className="numpad-key" onClick={() => onKey("0")}>0</button>
                <button type="button" className="numpad-key" onClick={() => onKey("000")}>000</button>
                {hasOp ? (
                    <button
                        type="button"
                        className="numpad-key accent"
                        aria-label="Hitung hasil"
                        onClick={() => onKey("=")}
                    >
                        =
                    </button>
                ) : (
                    <button
                        type="button"
                        className="numpad-key accent"
                        aria-label="Tutup papan angka"
                        onClick={onDone}
                    >
                        <Check size={18} />
                    </button>
                )}
            </div>
        </div>
    );
}
