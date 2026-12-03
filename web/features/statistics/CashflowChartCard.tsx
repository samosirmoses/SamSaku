"use client";
import { useState } from "react";
import { usePrivacy } from "../../hooks/usePrivacy";

export type CashflowBarItem = {
    label: string;
    fullLabel: string;
    income: number;
    expense: number;
};

export function CashflowChartCard({
    dailySeries,
    weeklySeries,
}: {
    dailySeries: CashflowBarItem[];
    weeklySeries: CashflowBarItem[];
}) {
    const { fmt } = usePrivacy();
    const [barMode, setBarMode] = useState<"daily" | "weekly">("daily");
    const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null);

    const activeBars = barMode === "daily" ? dailySeries : weeklySeries;
    const maxBarValue = Math.max(1, ...activeBars.flatMap(b => [Math.max(0, b.income), Math.max(0, b.expense)]));
    const activeBarItem = selectedBarIdx !== null && activeBars[selectedBarIdx] ? activeBars[selectedBarIdx] : null;

    return (
        <section className="card">
            <div className="section-title">
                <div>
                    <h2>Grafik arus kas ({barMode === "daily" ? "Harian" : "Mingguan"})</h2>
                    <small className="muted">
                        {activeBarItem
                            ? `${activeBarItem.fullLabel} · Masuk: +${fmt(activeBarItem.income)} · Keluar: ${activeBarItem.expense < 0 ? "+" + fmt(Math.abs(activeBarItem.expense)) : "−" + fmt(activeBarItem.expense)}`
                            : "Arahkan atau klik batang grafik untuk melihat rincian nominal"}
                    </small>
                </div>
                <div className="segmented-pills">
                    <button
                        type="button"
                        className={barMode === "daily" ? "active" : ""}
                        onClick={() => {
                            setBarMode("daily");
                            setSelectedBarIdx(null);
                        }}
                    >
                        Harian
                    </button>
                    <button
                        type="button"
                        className={barMode === "weekly" ? "active" : ""}
                        onClick={() => {
                            setBarMode("weekly");
                            setSelectedBarIdx(null);
                        }}
                    >
                        Mingguan
                    </button>
                </div>
            </div>

            <div className="cashflow-chart-scroll">
                <div className={"cashflow-bars " + (barMode === "weekly" ? "weekly" : "daily")}>
                    {activeBars.map((b, i) => {
                        const incH = Math.round((100 * Math.max(0, b.income)) / maxBarValue);
                        const expH = Math.round((100 * Math.max(0, b.expense)) / maxBarValue);
                        return (
                            <div
                                key={i}
                                className={"cf-col " + (selectedBarIdx === i ? "selected" : "")}
                                onMouseEnter={() => setSelectedBarIdx(i)}
                                onClick={() => setSelectedBarIdx(i)}
                                title={`${b.fullLabel} · Masuk: ${fmt(b.income)} · Keluar: ${fmt(b.expense)}`}
                            >
                                <div className="cf-pair">
                                    <span
                                        className="cf-bar income-bar"
                                        style={{ height: (b.income > 0 ? Math.max(6, incH) : 0) + "%" }}
                                    />
                                    <span
                                        className="cf-bar expense-bar"
                                        style={{ height: (b.expense > 0 ? Math.max(6, expH) : 0) + "%" }}
                                    />
                                </div>
                                <span className="cf-label">{b.label}</span>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
