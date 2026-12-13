"use client";
import { useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Coins, Gem, Landmark, PiggyBank, Smartphone, Trash2, TrendingUp } from "lucide-react";
import { CatIcon, ErrorNote, Field, FormActions } from "../../components/ui";
import { del, patch, post } from "../../lib/api";
import { type Account, type Data, formatSignedDots, parseSignedDigits, today } from "../../lib/domain";
import { eligibleParents } from "../../lib/categoryTree";
import { CATEGORY_ICON_CATALOG } from "../../lib/iconCatalog";

const toErr = (e: unknown) => (e instanceof Error ? e.message : "Gagal menyimpan perubahan.");

export function MasterForm({
    mode,
    data,
    account,
    defaultAccountKind = "bank",
    onDone,
}: {
    mode: "account" | "category";
    data: Data;
    account?: Account | null;
    defaultAccountKind?: string;
    onDone: () => void;
}) {
    const isEditAccount = mode === "account" && !!account;
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [kind, setKind] = useState<"expense" | "income">("expense");
    const [catIcon, setCatIcon] = useState("");
    const [name, setName] = useState(account?.name || "");
    const [code, setCode] = useState(account?.code || "");
    const [accountKind, setAccountKind] = useState(account?.kind || defaultAccountKind);
    const [accountNumber, setAccountNumber] = useState(account?.account_number || "");
    const [openingBalance, setOpeningBalance] = useState(
        account ? (account.opening_balance != null ? String(account.opening_balance) : "") : "0"
    );
    const [openingDate, setOpeningDate] = useState(account ? account.opening_date || "" : today());
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleteMode, setDeleteMode] = useState<"transfer" | "cascade">("transfer");
    const otherAccounts = data.accounts.filter(a => a.id !== account?.id);
    const [transferTo, setTransferTo] = useState(otherAccounts[0]?.id || "");

    const txCount =
        account?.tx_count ??
        (account
            ? data.transactions.filter(t => t.account_id === account.id || t.to_account_id === account.id).length
            : 0);

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        const cleanName = name.trim();
        try {
            const cleanCode =
                (code || cleanName)
                    .trim()
                    .toUpperCase()
                    .replace(/[^A-Z0-9_-]+/g, "-")
                    .slice(0, 48) || "ITEM";
            if (mode === "category") {
                await post("/categories", {
                    code: cleanCode,
                    name: cleanName,
                    kind,
                    icon: catIcon || null,
                    parent_id: f.get("parent_id") || null,
                });
            } else if (isEditAccount && account) {
                const rawBal = openingBalance.trim();
                const rawDate = openingDate.trim();
                if (rawBal === "-") {
                    setError("Masukkan angka saldo awal yang valid.");
                    setBusy(false);
                    return;
                }
                if (rawBal !== "" && rawDate === "") {
                    setError("Isi tanggal saldo awal bersama nominal saldo awal.");
                    setBusy(false);
                    return;
                }
                if (rawBal === "" && rawDate !== "") {
                    setError("Isi nominal saldo awal atau kosongkan tanggal saldo awal.");
                    setBusy(false);
                    return;
                }
                const hasOpening = rawBal !== "" && rawDate !== "";
                const cleanAccNo = accountNumber.replace(/[\s.\-]+/g, "").trim();
                await patch("/accounts/" + account.id, {
                    code: cleanCode,
                    name: cleanName,
                    kind: accountKind,
                    account_number: cleanAccNo || null,
                    opening_date: hasOpening ? rawDate : null,
                    opening_balance: hasOpening ? parseSignedDigits(rawBal) : null,
                    clear_opening: !hasOpening,
                });
            } else {
                const rawBal = openingBalance.trim();
                if (rawBal === "-") {
                    setError("Masukkan angka saldo awal yang valid.");
                    setBusy(false);
                    return;
                }
                const hasOpening = rawBal !== "";
                const cleanAccNo = accountNumber.replace(/[\s.\-]+/g, "").trim();
                await post("/accounts", {
                    code: cleanCode,
                    name: cleanName,
                    kind: accountKind,
                    account_number: cleanAccNo || null,
                    opening_date: hasOpening ? openingDate || today() : null,
                    opening_balance: hasOpening ? parseSignedDigits(rawBal) : null,
                });
            }
            onDone();
        } catch (e) {
            setError(toErr(e));
        } finally {
            setBusy(false);
        }
    }

    async function removeAccount() {
        if (!account) return;
        setBusy(true);
        setError("");
        try {
            const params = new URLSearchParams();
            if (txCount > 0 && deleteMode === "transfer" && otherAccounts.length > 0) {
                if (!transferTo) throw new Error("Pilih dompet tujuan pemindahan transaksi.");
                params.set("transfer_to", transferTo);
            } else {
                params.set("cascade", "true");
            }
            const qs = params.toString() ? "?" + params.toString() : "";
            await del("/accounts/" + account.id + qs);
            onDone();
        } catch (e) {
            setError(toErr(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={submit} className="form">
            {mode === "account" && (
                <div className="field">
                    <span>Jenis dompet / aset</span>
                    <div className="selector-grid three">
                        {[
                            { id: "bank", label: "Bank", icon: Landmark },
                            { id: "ewallet", label: "E-Wallet", icon: Smartphone },
                            { id: "cash", label: "Tunai", icon: Coins },
                            { id: "investment", label: "Investasi", icon: TrendingUp },
                            { id: "gold", label: "Emas", icon: Gem },
                            { id: "deposit", label: "Deposito", icon: PiggyBank },
                        ].map(({ id, label, icon: Icon }) => (
                            <button type="button" key={id} className={"selector-card " + (accountKind === id ? "active" : "")} onClick={() => setAccountKind(id)}>
                                <Icon size={17} /><strong>{label}</strong>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {mode === "category" && (
                <div className="field">
                    <span>Jenis kategori</span>
                    <div className="selector-grid two">
                        <button type="button" className={"selector-card expense " + (kind === "expense" ? "active" : "")} onClick={() => setKind("expense")}>
                            <ArrowUpRight size={18} /><strong>Pengeluaran</strong>
                        </button>
                        <button type="button" className={"selector-card income " + (kind === "income" ? "active" : "")} onClick={() => setKind("income")}>
                            <ArrowDownLeft size={18} /><strong>Pemasukan</strong>
                        </button>
                    </div>
                </div>
            )}

            <Field label={mode === "account" ? "Nama dompet" : "Nama kategori"}>
                <input
                    autoFocus
                    name="name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required
                    maxLength={90}
                    placeholder={mode === "account" ? "Misal: myBCA, GoPay, Tunai" : "Misal: Makan & Minum"}
                />
            </Field>

            {mode === "category" && (
                <>
                    <Field label="Kategori induk (opsional)">
                        <select name="parent_id" key={kind}>
                            <option value="">Tanpa induk (Kategori utama)</option>
                            {eligibleParents(data.categories, kind).map(c => (
                                <option key={c.id} value={c.id}>{"\u2003".repeat(c.depth)}{c.name}</option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Pilih ikon kategori (opsional)">
                        <div className="cat-grid-4col" style={{ maxHeight: 180, overflowY: "auto", padding: "var(--space-2)" }}>
                            {CATEGORY_ICON_CATALOG.map(spec => (
                                <button key={spec.key} type="button" className={"cat-grid-cell" + (catIcon === spec.key ? " active" : "")} onClick={() => setCatIcon(spec.key)}>
                                    <CatIcon name={spec.label} icon={spec.key} size={17} squircle /><span>{spec.label}</span>
                                </button>
                            ))}
                        </div>
                    </Field>
                </>
            )}

            {mode === "account" && (
                <>
                    <div className="amount-hero-box">
                        <span className="amount-hero-label">Saldo Awal Dompet</span>
                        <div className="amount-hero-input-row">
                            <span className="currency-prefix">Rp</span>
                            <input
                                type="text"
                                inputMode="text"
                                aria-label="Saldo awal"
                                value={formatSignedDots(openingBalance)}
                                onChange={e => {
                                    const trimmed = e.target.value.trim();
                                    const neg = trimmed.startsWith("-");
                                    const digits = trimmed.replace(/\D/g, "");
                                    const next = neg ? "-" + digits : digits;
                                    setOpeningBalance(next);
                                    if (digits && !openingDate) setOpeningDate(today());
                                }}
                                placeholder="Kosongkan jika belum ada acuan"
                            />
                        </div>
                        <div className="quick-nominal-row">
                            <button
                                type="button"
                                className="nominal-chip"
                                title="Ubah tanda positif / negatif"
                                onClick={() => {
                                    const cur = openingBalance.trim();
                                    if (!cur) {
                                        setOpeningBalance("-");
                                    } else if (cur.startsWith("-")) {
                                        setOpeningBalance(cur.slice(1));
                                    } else {
                                        setOpeningBalance("-" + cur);
                                    }
                                }}
                            >
                                +/−
                            </button>
                            {[0, 500000, 1000000, 5000000, 10000000].map(v => (
                                <button
                                    key={v}
                                    type="button"
                                    className="nominal-chip"
                                    onClick={() => {
                                        setOpeningBalance(String(v));
                                        if (!openingDate) setOpeningDate(today());
                                    }}
                                >
                                    {v === 0 ? "Rp 0" : `+${v >= 1000000 ? v / 1000000 + "jt" : v / 1000 + "rb"}`}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="form-pair">
                        <Field label="Tanggal saldo awal">
                            <input
                                type="date"
                                name="opening_date"
                                value={openingDate}
                                onChange={e => setOpeningDate(e.target.value)}
                            />
                        </Field>
                        <Field label="Kode dompet (opsional)">
                            <input
                                name="code"
                                value={code}
                                onChange={e => setCode(e.target.value)}
                                placeholder="Otomatis"
                            />
                        </Field>
                    </div>

                    {accountKind !== "cash" && (
                        <Field label="Nomor Rekening / No. HP (opsional)">
                            <input
                                name="account_number"
                                inputMode="numeric"
                                value={accountNumber}
                                onChange={e => setAccountNumber(e.target.value.replace(/[^\d\s.-]/g, ""))}
                                maxLength={28}
                                placeholder={
                                    accountKind === "ewallet"
                                        ? "Misal: 081234567890 (atau 4–10 digit terakhir)"
                                        : "Misal: 1234567890 (atau 4–10 digit terakhir)"
                                }
                            />
                            <small className="muted">
                                Dipakai untuk deteksi otomatis transfer antar dompet &amp; sumber dana dari foto bukti
                                transaksi.
                            </small>
                        </Field>
                    )}
                </>
            )}

            <ErrorNote message={error} />

            <FormActions
                busy={busy}
                destructive={
                    isEditAccount && !confirmDelete
                        ? {
                              label: "Hapus dompet",
                              icon: <Trash2 size={15} />,
                              requireConfirm: false,
                              onConfirm: () => {
                                  setConfirmDelete(true);
                                  if (!otherAccounts.length) setDeleteMode("cascade");
                              },
                          }
                        : null
                }
                primary={{
                    label: isEditAccount ? "Simpan perubahan" : "Simpan",
                    type: "submit",
                }}
            />

            {isEditAccount && confirmDelete && (
                <div className="danger-box">
                    <strong>Hapus dompet &ldquo;{account?.name}&rdquo;?</strong>
                    {txCount > 0 ? (
                        <>
                            <p className="muted">
                                Dompet ini memiliki <b>{txCount} transaksi</b>. Pilih perlakuan untuk transaksi yang
                                ada:
                            </p>
                            {otherAccounts.length > 0 && (
                                <label className="check">
                                    <input
                                        type="radio"
                                        name="del_mode"
                                        checked={deleteMode === "transfer"}
                                        onChange={() => setDeleteMode("transfer")}
                                    />
                                    <span>Pindahkan semua transaksi ke dompet lain</span>
                                </label>
                            )}
                            {deleteMode === "transfer" && otherAccounts.length > 0 && (
                                <Field label="Dompet tujuan">
                                    <select value={transferTo} onChange={e => setTransferTo(e.target.value)}>
                                        {otherAccounts.map(a => (
                                            <option key={a.id} value={a.id}>
                                                {a.name}
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                            )}
                            <label className="check">
                                <input
                                    type="radio"
                                    name="del_mode"
                                    checked={deleteMode === "cascade"}
                                    onChange={() => setDeleteMode("cascade")}
                                />
                                <span>Hapus dompet beserta seluruh transaksinya</span>
                            </label>
                        </>
                    ) : (
                        <p className="muted">Dompet ini belum memiliki transaksi dan dapat langsung dihapus.</p>
                    )}
                    <FormActions
                        busy={busy}
                        secondary={{
                            label: "Batal",
                            onClick: () => setConfirmDelete(false),
                        }}
                        primary={{
                            label: "Ya, hapus dompet",
                            variant: "danger",
                            onClick: removeAccount,
                        }}
                    />
                </div>
            )}
        </form>
    );
}
