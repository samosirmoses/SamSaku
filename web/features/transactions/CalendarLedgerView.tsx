"use client";
import { ArrowLeftRight, Camera, Plus } from "lucide-react";
import { TxList } from "../../components/ui";
import {
    type Account,
    type Category,
    type Transaction,
    compactMoney,
    fullDate,
    money,
    shortDate,
    today,
    weekdayShort,
} from "../../lib/domain";

export type CalendarCell = {
    date: string;
    dayNum: number;
    monthShort: string;
    inc: number;
    exp: number;
    heatLevel: "none" | "low" | "mid" | "high";
    items: Transaction[];
    isToday: boolean;
};

function formatCalendarCellLabel(cell: CalendarCell): string {
    const dateLabel = fullDate(cell.date);
    if (!cell.items.length && cell.inc === 0 && cell.exp === 0) {
        return `${dateLabel}, Tidak ada transaksi`;
    }
    const parts: string[] = [];
    if (cell.inc > 0) parts.push(`Masuk ${money(cell.inc)}`);
    if (cell.exp > 0) parts.push(`Keluar ${money(cell.exp)}`);
    else if (cell.exp < 0) parts.push(`Refund ${money(Math.abs(cell.exp))}`);
    if (!parts.length) parts.push(`${cell.items.length} transaksi`);
    return `${dateLabel}, ${parts.join(", ")}`;
}

export function CalendarLedgerView({
    cells,
    weekStart,
    range,
    activeDate,
    selectedDayStat,
    accounts,
    categories = [],
    highlightIds,
    onSelectDate,
    onOpenTx,
    onAddAtDate,
    onScanAtDate,
    onTransferAtDate,
}: {
    cells: (CalendarCell | null)[];
    weekStart: number;
    range: { start: string; end: string };
    activeDate: string;
    selectedDayStat: { inc: number; exp: number; items: Transaction[] };
    accounts: Account[];
    categories?: Category[];
    highlightIds?: Set<string>;
    onSelectDate: (iso: string) => void;
    onOpenTx: (t: Transaction) => void;
    onAddAtDate: (date: string, kind?: Transaction["kind"]) => void;
    onScanAtDate: (date?: string) => void;
    onTransferAtDate: (date?: string) => void;
}) {
    const orderedWeekdayHeaders = Array.from({ length: 7 }, (_, i) => weekdayShort[(weekStart + i) % 7]);
    const todayIso = today();

    return (
        <div className="calendar-layout">
            <section className="card">
                <div className="calendar-weekdays">
                    {orderedWeekdayHeaders.map(w => (
                        <div key={w} className="calendar-weekday">
                            {w}
                        </div>
                    ))}
                </div>
                <div className="calendar-grid">
                    {cells.map((cell, idx) =>
                        cell ? (
                            <button
                                type="button"
                                key={cell.date}
                                className={
                                    `calendar-cell heat-${cell.heatLevel} ` +
                                    (cell.date === activeDate ? "selected " : "") +
                                    (cell.isToday ? "today " : "")
                                }
                                aria-pressed={cell.date === activeDate}
                                aria-label={formatCalendarCellLabel(cell)}
                                onClick={() => onSelectDate(cell.date)}
                            >
                                <span className="cal-day-num">
                                    {cell.dayNum}
                                    {cell.dayNum === 1 ? ` ${cell.monthShort}` : ""}
                                </span>
                                <span className="cal-amounts">
                                    {cell.inc > 0 && (
                                        <small className="cal-inc">
                                            +{compactMoney(cell.inc).replace(/^Rp/, "").replace(/rb$/, "k")}
                                        </small>
                                    )}
                                    {cell.exp !== 0 && (
                                        <small className={cell.exp < 0 ? "cal-inc" : "cal-exp"}>
                                            {cell.exp < 0
                                                ? `+${compactMoney(Math.abs(cell.exp)).replace(/^Rp/, "").replace(/rb$/, "k")}`
                                                : `−${compactMoney(cell.exp).replace(/^Rp/, "").replace(/rb$/, "k")}`}
                                        </small>
                                    )}
                                </span>
                            </button>
                        ) : (
                            <div key={"blank-" + idx} className="calendar-cell blank" />
                        )
                    )}
                </div>
            </section>

            <section className="card calendar-side">
                <div className="section-title">
                    <div>
                        <h2>{fullDate(activeDate)}</h2>
                        <small className="muted">
                            Masuk: <b className="income">+{money(selectedDayStat.inc)}</b> · Keluar:{" "}
                            <b className={selectedDayStat.exp < 0 ? "income" : ""}>
                                {selectedDayStat.exp < 0
                                    ? `+${money(Math.abs(selectedDayStat.exp))}`
                                    : `−${money(selectedDayStat.exp)}`}
                            </b>
                        </small>
                    </div>
                    {todayIso >= range.start && todayIso <= range.end && activeDate !== todayIso && (
                        <button type="button" className="btn sm" onClick={() => onSelectDate(todayIso)}>
                            Hari ini
                        </button>
                    )}
                </div>
                <div className="btns" style={{ marginBottom: "var(--space-14)" }}>
                    <button
                        type="button"
                        className="btn primary sm"
                        onClick={() => onAddAtDate(activeDate, "expense")}
                    >
                        <Plus size={14} /> Pengeluaran
                    </button>
                    <button type="button" className="btn sm" onClick={() => onAddAtDate(activeDate, "income")}>
                        <Plus size={14} /> Pemasukan
                    </button>
                    <button type="button" className="btn sm" onClick={() => onScanAtDate(activeDate)}>
                        <Camera size={14} /> Struk
                    </button>
                    {accounts.length >= 2 && (
                        <button type="button" className="btn sm" onClick={() => onTransferAtDate(activeDate)}>
                            <ArrowLeftRight size={14} /> Transfer
                        </button>
                    )}
                </div>
                {selectedDayStat.items.length ? (
                    <TxList
                        rows={selectedDayStat.items}
                        accounts={accounts}
                        categories={categories}
                        open={onOpenTx}
                        showDate={false}
                        highlightIds={highlightIds}
                    />
                ) : (
                    <p className="empty">
                        Tidak ada transaksi pada tanggal {shortDate(activeDate)}. Gunakan tombol di atas untuk langsung
                        mencatat di tanggal ini.
                    </p>
                )}
            </section>
        </div>
    );
}
