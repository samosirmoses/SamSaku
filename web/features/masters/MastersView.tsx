"use client";
import { FileSpreadsheet, Pencil, Plus, Tags, Wallet } from "lucide-react";
import type { MastersTab } from "../../components/layout/navigation";
import { type Account, type Category, type Data, kindLabels } from "../../lib/domain";
import { AccountsSection } from "../dashboard/AccountsSection";
import { MerchantRulesPanel } from "./MerchantRulesPanel";

export function MastersView({
    data,
    tab,
    setTab,
    onEditAccount,
    onReconcileAccount,
    onAddAccount,
    onTransfer,
    onFilterAccount,
    onAddCategory,
    onEditCategory,
    onOpenImport,
    onDone,
}: {
    data: Data;
    tab: MastersTab;
    setTab: (next: MastersTab) => void;
    onEditAccount: (a: Account) => void;
    onReconcileAccount: (a: Account) => void;
    onAddAccount: () => void;
    onTransfer: (fromAccId?: string) => void;
    onFilterAccount: (accId: string) => void;
    onAddCategory: () => void;
    onEditCategory: (c: Category) => void;
    onOpenImport: () => void;
    onDone: (msg?: string) => void;
}) {
    return (
        <div className="stack">
            <div className="subtab-bar" role="tablist" aria-label="Submenu Dompet dan Kategori">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "wallets"}
                    className={tab === "wallets" ? "active" : ""}
                    onClick={() => setTab("wallets")}
                >
                    <Wallet size={15} /> Dompet &amp; Aset
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "categories"}
                    className={tab === "categories" ? "active" : ""}
                    onClick={() => setTab("categories")}
                >
                    <Tags size={15} /> Kategori &amp; Kamus
                </button>
            </div>

            {tab === "wallets" && (
                <AccountsSection
                    data={data}
                    onEdit={onEditAccount}
                    onReconcile={onReconcileAccount}
                    onTransfer={onTransfer}
                    onFilterAccount={onFilterAccount}
                    onAdd={onAddAccount}
                />
            )}

            {tab === "categories" && (
                <section className="card">
                    <div className="section-title">
                        <div>
                            <h2>Daftar Kategori</h2>
                            <small className="muted">Mendukung hirarki 2 tingkat (Induk &amp; Subkategori).</small>
                        </div>
                        <div className="btns">
                            <button type="button" className="btn sm" onClick={onOpenImport}>
                                <FileSpreadsheet size={14} /> Impor Excel
                            </button>
                            <button className="btn primary sm" aria-label="Buat kategori" onClick={onAddCategory}>
                                <Plus size={14} /> Kategori
                            </button>
                        </div>
                    </div>
                    <div className="two-cols">
                        {(["expense", "income"] as const).map(k => (
                            <div key={k} className="master-group">
                                <h3 className={k === "income" ? "income" : "expense-amt"}>{kindLabels[k]}</h3>
                                <div className="flat-list">
                                    {data.categories
                                        .filter(c => c.kind === k)
                                        .map(c => (
                                            <button
                                                className="list-action master-cat-row"
                                                key={c.id}
                                                onClick={() => onEditCategory(c)}
                                            >
                                                <span>
                                                    {c.parent_id ? "↳ " : ""}
                                                    {c.name}
                                                    {c.archived ? " · Diarsipkan" : ""}
                                                </span>
                                                <Pencil size={14} className="wallet-edit-icon" />
                                            </button>
                                        ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {tab === "categories" && <MerchantRulesPanel data={data} onDone={onDone} />}
        </div>
    );
}
