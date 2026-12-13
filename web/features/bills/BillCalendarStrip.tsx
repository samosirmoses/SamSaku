"use client";
import { useMemo, type CSSProperties } from "react";
import { type RecurringBill, compactMoney, today } from "../../lib/domain";
import { buildBillDays } from "./billGroups";

export function BillCalendarStrip({ bills, onOpen }: { bills: RecurringBill[]; onOpen: (id: string) => void }) {
    const todayIso = today();
    const days = useMemo(() => buildBillDays(bills, todayIso), [bills, todayIso]);
    const dueDays = days.filter(d => d.bills.length).length;
    if (!dueDays) return null;

    return (
        <section className="card bill-cal">
            <div className="section-title">
                <h2>30 hari ke depan</h2>
                <small className="muted">{dueDays} hari jatuh tempo</small>
            </div>
            <ol className="bill-cal-strip" aria-label="Kalender jatuh tempo 30 hari ke depan">
                {days.map((d, i) => {
                    const overdue = d.bills.some(b => b.days_until_due < 0);
                    const names = d.bills.map(b => b.name).join(", ");
                    const cls = ["bill-cal-day", i === 0 ? "is-today" : "", d.bills.length ? "has-due" : "", overdue ? "is-overdue" : "", d.monthStart ? "is-month-start" : ""]
                        .filter(Boolean)
                        .join(" ");
                    return (
                        <li key={d.iso} className={cls} style={{ "--i": Math.min(i, 7) } as CSSProperties}>
                            <button
                                type="button"
                                disabled={!d.bills.length}
                                title={names || undefined}
                                aria-label={d.bills.length ? `${d.date}: ${names}, total ${compactMoney(d.total)}` : `${d.date}: tidak ada tagihan`}
                                onClick={() => d.bills[0] && onOpen(d.bills[0].id)}
                            >
                                <small>{i === 0 ? "Hari ini" : d.weekday}</small>
                                <strong>{d.date}</strong>
                                <span className="bill-cal-dots" aria-hidden="true">
                                    {d.bills.slice(0, 3).map(b => (
                                        <i key={b.id} />
                                    ))}
                                </span>
                                <small className="bill-cal-amount">{d.bills.length ? compactMoney(d.total).replace("Rp", "") : " "}</small>
                            </button>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
