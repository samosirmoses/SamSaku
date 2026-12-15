"use client";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Calculator, CalendarClock, CalendarDays, Camera, Check, Grid2x2, MoreHorizontal, Plus, RotateCcw, Wallet as WalletIco, Zap } from "lucide-react";
import { CatIcon, ErrorNote } from "../../components/ui";
import { del, get, isNetworkOfflineError, post, postWithHeaders, put } from "../../lib/api";
import {
    type Category, type Data, type Transaction,
    formatDots, frequentCategories, generateUUID, matchCategoryClient, money, parseDigits, shortDate, today,
} from "../../lib/domain";
import type { QuickParseResult } from "../../lib/quickParse";
import { CategoryGridSheet } from "./CategoryGridSheet";
import { EntryBalanceHint } from "./EntryBalanceHint";
import { EntryNumpad } from "./EntryNumpad";
import { EntryOptionsSheet } from "./EntryOptionsSheet";
import { BudgetHint } from "../budgets/BudgetHint";
import { EntryQuickTextBar } from "./EntryQuickTextBar";
import { EntryReceiptCard } from "./EntryReceiptCard";
import { EntryTransferFields } from "./EntryTransferFields";
import {
    buildTransactionPayload, computeAfterBalance, extractEditableSplits, resolveEntryDefaults, shiftIsoDays,
} from "./entryPayload";
import { BILL_FREQUENCY_LABELS, type BillFrequency, billDraftFromTx, findMatchingBill } from "./recurringFromTx";
import { useEntryCalculator } from "./useEntryCalculator";
import { useReceiptAutoFill } from "./useReceiptAutoFill";

const toErr = (e: unknown) => (e instanceof Error ? e.message : "Gagal menyimpan perubahan.");

type EntryInitial = { description?: string; amount?: number; date?: string; kind?: Transaction["kind"]; account_id?: string; to_account_id?: string; category_id?: string; fee?: number; };
type EntryFormProps = {
    data: Data; onDone: () => void; onDeleted?: () => void; onSavedKeepOpen?: () => void;
    onQueueOffline?: (id: string, payload: Record<string, unknown>) => Promise<void>;
    tx?: Transaction | null; autoScan?: boolean; initialFile?: File | null;
    submitPath?: string; wrap?: (t: Record<string, unknown>) => unknown; initial?: EntryInitial;
};

export function EntryForm({
    data, onDone, onDeleted, onSavedKeepOpen, onQueueOffline, tx, autoScan = false, initialFile, submitPath, wrap, initial = {},
}: EntryFormProps) {
    const { defaultAccId, secondAccId } = resolveEntryDefaults(data, tx, initial);

    const [kind, setKind] = useState<Transaction["kind"]>(tx?.kind || initial.kind || "expense");
    const [amount, setAmount] = useState(tx?.amount != null ? String(tx.amount) : initial.amount != null ? String(initial.amount) : "");
    const [txDate, setTxDate] = useState(tx?.date || initial.date || today());
    const [description, setDescription] = useState(tx?.description || initial.description || "");
    const [accountId, setAccountId] = useState(defaultAccId);
    const [toAccountId, setToAccountId] = useState(secondAccId);
    const [fee, setFee] = useState(tx?.fee != null ? String(tx.fee) : initial.fee != null ? String(initial.fee) : "0");
    const [originalId, setOriginalId] = useState(tx?.original_id || "");

    const { nonFeeSplits, hasMultiSplits, hasComplexSplits } = extractEditableSplits(tx);
    const [split, setSplit] = useState(hasMultiSplits);
    const [catId, setCatId] = useState(tx?.category_id || (hasMultiSplits ? nonFeeSplits[0]?.category_id || "" : "") || initial.category_id || "");
    const [userPickedCat, setUserPickedCat] = useState(!!(tx?.category_id || initial.category_id));
    const [splitAmount, setSplitAmount] = useState(hasMultiSplits && nonFeeSplits[0] ? String(nonFeeSplits[0].amount) : "");
    const [splitCatId, setSplitCatId] = useState(hasMultiSplits && nonFeeSplits[1] ? nonFeeSplits[1].category_id || "" : "");
    const [categories, setCategories] = useState<Category[]>(data.categories);
    const [expenses, setExpenses] = useState(data.transactions.filter(t => t.kind === "expense" && t.id !== tx?.id));
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [savedFlash, setSavedFlash] = useState("");
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [catSheetOpen, setCatSheetOpen] = useState(false);
    const [optionsOpen, setOptionsOpen] = useState(false);
    const [quickTextOpen, setQuickTextOpen] = useState(false);
    // Saldo selalu disamarkan saat form dibuka; user mengintip lewat ikon mata (tidak disimpan).
    const [showBalances, setShowBalances] = useState(false);
    const [recurring, setRecurring] = useState<BillFrequency | null>(null);

    const amountInputRef = useRef<HTMLInputElement>(null);
    const sourceRef = useRef("");
    const keepOpenAfterSubmit = useRef(false);
    const receiptInputId = useId();

    const { numpadOpen, setNumpadOpen, isTouch, calcState, calcExpr, handleNumpadKey, commitBeforeSubmit } = useEntryCalculator({
        amount, autoOpenMobile: !tx && !autoScan && !submitPath, amountInputRef, onAmountChange: setAmount,
    });

    const { scanning, usedScan, scanInfo, receiptPreviewUrl, amountOptions, fileInputRef, triggerPicker, handleReceiptFile, resetScan } = useReceiptAutoFill({
        accounts: data.accounts, categories, transactions: data.transactions, categoryHints: data.category_hints || [],
        accountId, toAccountId, initialFile, autoScan, disabled: busy,
        onDetectedKind: setKind, onAmount: setAmount, onDate: setTxDate, onDescription: setDescription,
        onAccountId: setAccountId, onToAccountId: setToAccountId, onFee: setFee,
        onSplitOff: () => setSplit(false), onCategorySuggested: setCatId,
        onError: msg => { setError(msg); setSavedFlash(""); },
    });

    useEffect(() => { setCategories(data.categories); }, [data.categories]);

    useEffect(() => {
        if (kind !== "refund") return;
        let active = true;
        get<Transaction[]>("/transactions?kind=expense&limit=200")
            .then(rows => { if (active) setExpenses(rows.filter(t => t.kind === "expense" && t.id !== tx?.id)); })
            .catch(() => {});
        return () => { active = false; };
    }, [kind, tx?.id]);

    const catKind: "expense" | "income" = kind === "income" ? "income" : "expense";
    const cats = useMemo(() => categories.filter(c => !c.archived && c.kind === catKind), [categories, catKind]);
    const favCats = useMemo(() => frequentCategories(categories, data.transactions, catKind, catId, isTouch ? 3 : 5), [categories, data.transactions, catKind, catId, isTouch]);

    function applyQuickParse(parsed: QuickParseResult) {
        setKind(parsed.kind); setAmount(String(parsed.amount)); setTxDate(parsed.date); setDescription(parsed.description);
        if (parsed.accountId) setAccountId(parsed.accountId);
        if (parsed.kind === "transfer") {
            setSplit(false);
            if (parsed.toAccountId) setToAccountId(parsed.toAccountId);
            setFee(String(parsed.fee || 0)); setCatId("");
        } else {
            setFee("0");
            if (parsed.categoryId) setCatId(parsed.categoryId);
        }
        setQuickTextOpen(false); setError("");
    }

    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        commitBeforeSubmit();
        const wantKeepOpen = keepOpenAfterSubmit.current;
        keepOpenAfterSubmit.current = false;
        if (!sourceRef.current) sourceRef.current = generateUUID();

        const built = buildTransactionPayload({
            isEdit: !!tx, submitPath, sourceRef: sourceRef.current, kind, txDate, description,
            accountId, toAccountId, amount, fee, catId, split, splitAmount, splitCatId, originalId,
            learnMerchant: usedScan && userPickedCat,
            preservedSplits: hasComplexSplits ? nonFeeSplits : undefined,
        });
        if ("error" in built) {
            setError(built.error);
            if (built.focusAmount) amountInputRef.current?.focus();
            return;
        }
        setError(""); setSavedFlash(""); setBusy(true);
        try {
            let queuedOffline = false;
            if (tx) await put("/transactions/" + tx.id, built.payload);
            else if (!submitPath && !wrap) {
                try {
                    await postWithHeaders("/transactions", built.payload, { "Idempotency-Key": sourceRef.current });
                } catch (netErr) {
                    if (isNetworkOfflineError(netErr) && onQueueOffline) {
                        await onQueueOffline(sourceRef.current, built.payload);
                        queuedOffline = true;
                    } else throw netErr;
                }
            } else {
                await post(submitPath || "/transactions", wrap ? wrap(built.payload) : built.payload);
            }

            if (recurring && kind === "expense" && !submitPath && !wrap) {
                if (queuedOffline) {
                    setError("Transaksi disimpan offline. Tagihan rutin belum dibuat, buat dari detail transaksi saat online.");
                    setRecurring(null);
                    return;
                }
                const catName = categories.find(c => c.id === catId)?.name;
                try {
                    await post("/recurring-bills", billDraftFromTx({
                        description, amount: built.numAmount, date: txDate, account_id: accountId,
                        category_id: split ? null : catId || null, category_name: catName,
                    }, recurring));
                } catch (billErr) {
                    // Transaksi sudah tersimpan (Idempotency-Key sama), jadi simpan ulang aman untuk mencoba lagi.
                    setError("Transaksi tersimpan, tapi tagihan rutin gagal dibuat: " + toErr(billErr) + " Tekan Simpan lagi untuk mencoba ulang.");
                    return;
                }
                setRecurring(null);
            }

            if (wantKeepOpen && !tx && !submitPath) {
                sourceRef.current = generateUUID();
                setAmount(""); setDescription(""); setFee("0"); setSplit(false); setSplitAmount(""); setSplitCatId("");
                resetScan(); setUserPickedCat(false);
                if (numpadOpen) amountInputRef.current?.blur(); else if (!isTouch) amountInputRef.current?.focus();
                setSavedFlash(queuedOffline ? `Disimpan offline (${money(built.numAmount)}). Lanjut catat!` : `Tersimpan (${money(built.numAmount)}). Lanjut catat!`);
                if (!queuedOffline) onSavedKeepOpen?.();
            } else onDone();
        } catch (err) { setError(toErr(err)); } finally { setBusy(false); }
    }

    async function removeTx() {
        if (!tx) return;
        setBusy(true); setError("");
        try { await del("/transactions/" + tx.id); if (onDeleted) onDeleted(); else onDone(); }
        catch (err) { setError(toErr(err)); } finally { setBusy(false); }
    }

    if (!data.accounts.length) return <p className="empty">Buat dompet terlebih dahulu di tab Dompet.</p>;

    const numAmount = parseDigits(amount);
    const numFee = parseDigits(fee);
    const todayIso = today();
    const yesterdayIso = shiftIsoDays(todayIso, -1);
    const activeAcc = data.accounts.find(a => a.id === accountId);
    const afterBalance = computeAfterBalance(activeAcc, kind, numAmount, numFee, tx);
    const dateLabel = txDate === todayIso ? "Hari ini" : txDate === yesterdayIso ? "Kemarin" : shortDate(txDate);

    const matchingBill = kind === "expense" ? findMatchingBill(data.recurring_bills, { description, amount: numAmount }) : null;
    const balanceValue = activeAcc && activeAcc.balance != null ? afterBalance ?? activeAcc.balance : null;
    const balanceLabel = `${afterBalance !== null ? "Sisa" : "Saldo"} ${activeAcc?.name || "dompet"}`;
    const statusLine = calcExpr
        ? calcState.current && !calcState.freshOperand ? `${calcExpr} =` : calcExpr
        : savedFlash || (scanning ? "Membaca foto struk dengan AI…" : scanInfo);

    const formattedAmount = formatDots(amount);
    const amountSizeClass =
        formattedAmount.length >= 14 ? " amt-sm" : formattedAmount.length >= 11 ? " amt-md" : "";
    const showReceiptCard =
        autoScan || scanning || usedScan || !!receiptPreviewUrl || amountOptions.length > 1;

    return (
        <>
            <form className={"form quick-entry-form" + (numpadOpen ? " numpad-open" : "")} onSubmit={submit}>
                <input ref={fileInputRef} id={receiptInputId} type="file" accept="image/*" className="sr-only" disabled={scanning || busy} onChange={handleReceiptFile} />

                {kind === "refund" ? (
                    <div className="refund-mode-banner">
                        <span><RotateCcw size={15} /> Mode <b>Refund Pengeluaran</b></span>
                        {!tx && <button type="button" className="btn sm" onClick={() => { setKind("expense"); setOriginalId(""); }}>Kembali</button>}
                    </div>
                ) : (
                    <div className="entry-v4-topbar">
                        <div className="entry-v4-segments" role="tablist" aria-label="Jenis transaksi">
                            {([{ id: "expense", label: "Keluar" }, { id: "income", label: "Masuk" }, { id: "transfer", label: "Transfer" }] as const).map(item => (
                                <button key={item.id} type="button" role="tab" aria-selected={kind === item.id}
                                    className={`${item.id} ${kind === item.id ? "active" : ""}`}
                                    onClick={() => { setKind(item.id); if (item.id === "transfer") setSplit(false); }}>
                                    {item.label}
                                </button>
                            ))}
                        </div>
                        {!tx && !submitPath && (
                            <div className="entry-v4-tools">
                                <button type="button" className={"icon-btn" + (numpadOpen ? " active-icon" : "")} title="Kalkulator angka" aria-label="Buka atau tutup kalkulator" onClick={() => { setNumpadOpen(v => !v); setQuickTextOpen(false); }}><Calculator size={17} /></button>
                                <button type="button" className="icon-btn" title="Scan struk AI" aria-label="Scan struk AI" disabled={scanning || busy} onClick={triggerPicker}><Camera size={17} /></button>
                                <button type="button" className={"icon-btn" + (quickTextOpen ? " active-icon" : "")} title="Ketik kalimat cepat" aria-label="Ketik kalimat cepat" onClick={() => { setQuickTextOpen(v => !v); setNumpadOpen(false); }}><Zap size={17} /></button>
                            </div>
                        )}
                    </div>
                )}

                {quickTextOpen && !tx && !submitPath && (
                    <EntryQuickTextBar accounts={data.accounts} categories={categories} transactions={data.transactions}
                        categoryHints={data.category_hints || []} defaultAccountId={data.settings?.default_account_id}
                        todayIso={todayIso} onApply={applyQuickParse} onClose={() => setQuickTextOpen(false)} />
                )}

                {showReceiptCard && (
                    <EntryReceiptCard inputId={receiptInputId} scanning={scanning} usedScan={usedScan} scanInfo={scanInfo}
                        receiptPreviewUrl={receiptPreviewUrl} amountOptions={amountOptions} numAmount={numAmount} disabled={busy}
                        onPickAmount={val => { setAmount(String(val)); setError(""); }} />
                )}

                <div className="entry-v4-amount-stage">
                    <div
                        className={`entry-v4-amount-pill ${kind}${amountSizeClass}`}
                        onClick={() => {
                            // Di HP, ketuk nominal membuka numpad (bukan keyboard sistem) agar sheet tidak melompat.
                            if (isTouch && !tx && !submitPath) { setNumpadOpen(true); setQuickTextOpen(false); amountInputRef.current?.blur(); }
                            else amountInputRef.current?.focus();
                        }}
                    >
                        <span className="entry-v4-currency" aria-hidden="true">Rp</span>
                        <span className="entry-v4-amount-sizer" data-value={formattedAmount || "0"}>
                            <input ref={amountInputRef} type="text" className="entry-v4-amount-input"
                                inputMode={numpadOpen ? "none" : "numeric"} readOnly={numpadOpen && isTouch}
                                value={formattedAmount} onChange={e => setAmount(e.target.value.replace(/\D/g, ""))}
                                placeholder="0" aria-label="Nominal transaksi" />
                        </span>
                    </div>
                    <small className={"entry-v4-status-line" + (savedFlash && !calcExpr ? " ok" : "")} aria-live="polite">
                        {savedFlash && !calcExpr && <Check size={13} aria-hidden="true" />}
                        {statusLine || "\u00a0"}
                    </small>
                    <input type="text" className="entry-v4-note-input" value={description}
                        onFocus={() => { if (isTouch && numpadOpen) setNumpadOpen(false); }}
                        onChange={e => {
                            const val = e.target.value;
                            setDescription(val);
                            if (!userPickedCat && (kind === "expense" || kind === "income") && val.trim().length >= 3) {
                                const guessed = matchCategoryClient(val, categories, data.transactions, catKind, data.category_hints || []);
                                if (guessed) setCatId(guessed);
                            }
                        }} placeholder="Catatan singkat (misal: Kopi pagi, Bensin…)" />
                </div>

                <div className="entry-v4-pills">
                    {kind !== "transfer" && (
                        <label className="entry-v4-pill" title="Pilih dompet">
                            <WalletIco size={14} />
                            <span className="entry-v4-pill-text">{activeAcc?.name || "Dompet"}</span>
                            <select value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="Dompet">
                                {data.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                            </select>
                        </label>
                    )}
                    <label className="entry-v4-pill" title="Pilih tanggal">
                        <CalendarDays size={14} />
                        <span>{dateLabel}</span>
                        <input type="date" value={txDate} onChange={e => e.target.value && setTxDate(e.target.value)} aria-label="Tanggal transaksi" />
                    </label>
                    {kind !== "transfer" && (
                        <button type="button" className="entry-v4-pill" onClick={() => setOptionsOpen(true)} aria-label="Opsi lanjutan">
                            {recurring && kind === "expense" ? <CalendarClock size={15} /> : <MoreHorizontal size={15} />}
                            <span>{recurring && kind === "expense" ? `Rutin ${BILL_FREQUENCY_LABELS[recurring].toLowerCase()}` : split ? "Split aktif" : "Opsi"}</span>
                        </button>
                    )}
                </div>

                {kind === "transfer" ? (
                    <EntryTransferFields accounts={data.accounts} accountId={accountId} toAccountId={toAccountId}
                        fee={fee} numAmount={numAmount} numFee={numFee} editingTx={tx} showBalances={showBalances}
                        onAccountId={setAccountId} onToAccountId={setToAccountId} onFee={setFee} />
                ) : (
                    <>
                        {kind === "refund" ? (
                            <select className="entry-refund-select" value={originalId} onChange={e => setOriginalId(e.target.value)} required>
                                <option value="">Pilih transaksi pengeluaran asal…</option>
                                {expenses.map(t => <option key={t.id} value={t.id}>{t.date} · {t.description || "Pengeluaran"} · {money(t.amount)}</option>)}
                            </select>
                        ) : (
                            <div className="entry-fav-cats" role="group" aria-label="Kategori cepat">
                                {favCats.map(c => (
                                    <button key={c.id} type="button" className={"cat-grid-cell" + (catId === c.id ? " active" : "")}
                                        onClick={() => { setCatId(c.id); setUserPickedCat(true); }}>
                                        <CatIcon name={c.name} icon={c.icon} size={18} squircle /><span>{c.name}</span>
                                    </button>
                                ))}
                                <button type="button" className="cat-grid-cell" onClick={() => setCatSheetOpen(true)}>
                                    <span className="cat-squircle tone-brass" aria-hidden="true"><Grid2x2 size={18} /></span><span>Semua</span>
                                </button>
                            </div>
                        )}
                        {kind === "expense" && !split && (
                            <BudgetHint categoryId={catId} amount={numAmount} categories={categories} budgets={data.budgets || []}
                                editingAmount={tx?.kind === "expense" && tx.category_id === catId ? tx.amount : 0} />
                        )}
                    </>
                )}

                <EntryBalanceHint label={balanceLabel} value={balanceValue} revealed={showBalances}
                    onToggle={() => setShowBalances(v => !v)} />
                <div className="entry-v4-spacer" aria-hidden="true" />

                <ErrorNote message={error} />

                {numpadOpen && (
                    <EntryNumpad state={calcState} onKey={handleNumpadKey} onDone={() => setNumpadOpen(false)} />
                )}

                <div className="entry-v4-submit-bar">
                    {tx && !confirmDelete && <button type="button" className="btn danger-outline" disabled={busy} onClick={() => setConfirmDelete(true)}>Hapus</button>}
                    {tx && confirmDelete && <button type="button" className="btn danger" disabled={busy} onClick={removeTx}>Konfirmasi Hapus</button>}
                    <button type="submit" disabled={busy} className="btn primary entry-v4-submit-btn"
                        onClick={() => { keepOpenAfterSubmit.current = false; }}>
                        {busy ? "Menyimpan…" : tx ? "Simpan Perubahan" : "Simpan"}
                    </button>
                    {!tx && !submitPath && (
                        <button type="submit" disabled={busy} className="btn entry-v4-again-btn" title="Simpan lalu langsung catat transaksi berikutnya"
                            onClick={() => { keepOpenAfterSubmit.current = true; }}>
                            <Plus size={15} /> Simpan &amp; Lagi
                        </button>
                    )}
                </div>
            </form>

            {catSheetOpen && kind !== "transfer" && kind !== "refund" && (
                <CategoryGridSheet categories={categories} kind={catKind} value={catId}
                    onSelect={id => { setCatId(id); setUserPickedCat(true); }}
                    onCreated={created => setCategories(prev => [...prev, created])}
                    onClose={() => setCatSheetOpen(false)} onError={setError} />
            )}

            {optionsOpen && (
                <EntryOptionsSheet submitPath={submitPath} catId={catId} cats={cats}
                    canRefund={!tx && kind === "expense"} split={split} splitAmount={splitAmount} splitCatId={splitCatId}
                    onToggleSplit={next => { setSplit(next); if (next && !splitAmount && numAmount > 0) setSplitAmount(String(Math.floor(numAmount / 2))); }}
                    onSplitAmount={setSplitAmount} onSplitCatId={setSplitCatId}
                    onSwitchToRefund={() => { setKind("refund"); setSplit(false); setCatId(""); setOptionsOpen(false); }}
                    canRecurring={kind === "expense"} recurring={recurring} matchingBill={matchingBill} onRecurring={setRecurring}
                    onClose={() => setOptionsOpen(false)} />
            )}
        </>
    );
}
