# Blueprint Enhancement Fitur Analisa — SamSaku

> **Status:** Aktif — Tahap 1 & 2 selesai (Tahap 3–4 belum mulai).
> **Versi:** v3 (final) + 3 catatan teknis review putaran ketiga.
> **Aturan pemakaian:** lihat [AGENTS.md §1 — Blueprint Multi-Tahap](../../AGENTS.md). Blueprint ini adalah *rencana*; perilaku yang sudah berjalan tetap bersumber dari `SPEC.md` dan `docs/*`.

Tujuan: menyempurnakan fitur **Analisa** (`Siklus Ini · Tren 6–12 Bulan · Kesehatan`) agar lebih akurat secara finansial, tajam secara diagnostik, interaktif di layar sentuh HP, dan setia pada konstitusi *Warm Quiet Luxury* serta prinsip **"Satu Pekerjaan, Satu Rumah"**.

Riwayat: v1 disusun dari wawancara desain `/grill-me` (Antigravity), lalu direview terhadap kode aktual dalam tiga putaran (14 temuan → 4 koreksi + 4 penyempurnaan → 3 catatan teknis). Semua hasil review sudah dilebur ke dokumen ini.

---

## Checklist Status

| Tahap | Lingkup | Status | PR |
|---|---|---|---|
| 1 | Cleanup kode mati, hapus 3 kartu duplikat aman, bug fix inti | Selesai | #11 |
| 2 | Tab `Siklus Ini` + pensiun 2 kartu duplikat sisa | Selesai | Tahap 2 (lokal) |
| 3 | Tab `Tren 6–12 Bulan` (pohon kategori & kekayaan bersih) | Belum mulai | – |
| 4 | Tab `Kesehatan` (interaktivitas & transparansi) | Belum mulai | – |

## Penyimpangan dari Rencana

- **Tahap 1 (PR #11):**
  - **Paritas `recurring` di Sandbox (`web/lib/demoAnalytics.ts`, `web/lib/demo.ts`):** proyeksi demo ikut mengeluarkan transaksi `source="recurring"` dari laju harian fleksibel (bukan hanya menambah flag `is_current_cycle`) agar selaras 100% dengan `backend/app/services/analytics.py`.
  - **Grafik Kekayaan Bersih & `refreshKey` (`web/features/analytics/TrendsPanel.tsx`):** titik siklus masa depan (`start > today`) disaring dari plot Kekayaan Bersih (posisi X disejajarkan ke kolom `series` agar lurus dengan grafik Arus Kas), dan `TrendsPanel` menerima `refreshKey` agar ikut segar saat mutasi lokal.
  - **Perbaikan rollover `carry_in` (`web/features/analytics/AnalyticsView.tsx`):** `Ubah Anggaran` dari *Drilldown Sheet* tidak lagi mengirim `amount` efektif ke `BudgetFormModal` agar `carry_in` rollover tidak terhitung ganda saat menyimpan.
  - **Pembersihan CSS yatim & test (`web/styles/pages.css`, `web/styles/health.css`, `backend/tests/test_phase7_ux_and_quick_input.py`):** sekalian menghapus ~350 baris CSS yatim milik komponen yang dihapus dan melonggarkan asersi `min-height: 44px` agar ikut membaca `v4.css`.

---

## 1. Invarian Arsitektur & Performa VPS

- `0` migrasi database Alembic dan `0` advisory lock pada endpoint baca (`GET`).
- `0` tambahan SQL query pada `GET /v1/bootstrap` (tetap `<= 17` di `backend/tests/test_performance.py`).
- Kontrak field lama `list_budgets()` (`projected`, `daily_allowance`) dan `GET /v1/budgets/suggestions` **tidak diubah artinya**, agar pemanggil eksisting (`GET /v1/budgets`/`BudgetsPage`, `summary.py`, `month_plan.py`, `health.py`, `telegram.py`, `telegram_api.py`) bebas efek samping diam-diam.
- Setiap file komponen/modul baru `< 400` baris; mock baru ditempatkan terpisah di `web/lib/demoAnalytics.ts` (tidak menambah `web/lib/demo.ts` yang sudah jauh melewati batas).

## 2. Keputusan Desain Terkunci (`/grill-me`)

| # | Cabang | Keputusan |
|---|---|---|
| 1 | Arsitektur 3 tab | Pertahankan `Siklus Ini · Tren 6–12 Bulan · Kesehatan`. Tab `Kesehatan` dirampingkan dari 9 menjadi **4 kartu diagnostik** (*Skor & 4 Rasio*, *50/30/20*, *Proyeksi Saldo 30 Hari*, *Pola Belanja*). |
| 2 | Grafik laju (`Siklus Ini`) | Pisahkan tagihan terjadwal dari ekstrapolasi laju harian fleksibel, gambar kurva kumulatif aktual siklus lalu pada mode *Semua belanja*, tambah *scrubbing* sentuh/hover per tanggal. |
| 3 | Kedalaman `Siklus Ini` | Rollup `vs lalu` berbasis pohon `category_id`, sinyal *"habis ±tgl X"*, dukungan override *"Hanya bulan ini"*, Top Merchant di sheet kategori, ketuk `Uang Masuk` untuk rincian pemasukan. |
| 4 | Interaksi `Kesehatan` | Tanpa duplikasi CRUD halaman lain: baris langganan/anomali membuka **Detail Transaksi**, *Belanja kecil* membuka sheet penyumbangnya, *scrub* grafik proyeksi 30 hari, transparansi angka pembentuk rasio, tautan ke halaman asli. |
| 5 | Tab `Tren` | Pohon kategori berikon + grafik per kategori mana pun (tidak terbatas Top-5), delta kekayaan bersih & komposisi Kas Likuid vs Nilai Aset, garis rata-rata pengeluaran, KPI jujur untuk bulan lampau. |
| 6 | `< Bulan >` vs `Kesehatan` | `Kesehatan` = diagnosis posisi **hari ini**. Saat header menunjuk bulan lain, tampilkan strip tenang + tombol `Ke Siklus Ini`. |

## 3. Peta Alur

```mermaid
flowchart TD
    A["Halaman Analisa (Header < Bulan >)"] --> B["Tab 1: Siklus Ini"]
    A --> C["Tab 2: Tren 6-12 Bulan"]
    A --> D["Tab 3: Kesehatan (Live Hari Ini)"]

    B --> B1["Cashflow Bridge (Masuk - Keluar = Bersih)"]
    B1 -->|"Ketuk Uang Masuk"| S1["IncomeBreakdownSheet"]
    B --> B2["SpendingPaceChart (days_after_today + Kurva Lalu + Scrub pan-y)"]
    B --> B3["Pohon Pos Pengeluaran (Rollup vs Lalu + Sinyal Habis Tgl X)"]
    B3 -->|"Ketuk Kategori"| S2["CategoryDrillSheet (Anggaran + Riwayat 3 Siklus + Top Merchant + TxList)"]

    C --> C1["KPI Kontekstual (guard is_current_cycle)"]
    C --> C2["Arus Kas + Garis Rata-rata Pengeluaran"]
    C --> C3["Kekayaan Bersih (Delta + Scrub Kas Likuid vs Aset)"]
    C --> C4["Pohon category_trends (termasuk kategori arsip berhistori)"]
    C4 -->|"Pilih Kategori"| S3["Grafik 6-12 Siklus per Kategori & Subkategori"]

    D --> D0["Strip bila Header di Bulan Lain -> Ke Siklus Ini"]
    D --> D1["HealthScoreCard (breakdown + fmtBalance + CTA)"]
    D --> D2["NeedsWantsCard (+ tautan Kategori)"]
    D --> D3["ForecastCard (Scrub pan-y)"]
    D --> D4["PatternsCard"]
    D4 -->|"Langganan / Anomali"| S4["GET /v1/transactions/{key} -> TransactionDetailModal"]
    D4 -->|"Belanja Kecil"| S5["SmallLeaksSheet (4 siklus terakhir)"]
```

---

## 4. Ketetapan Teknis Kanonik

### 4.1 Proyeksi & batas hari (backend + frontend, wajib unit test)
Gunakan `ref_date = as_of or datetime.now(JAKARTA).date()`:
- **Sebelum siklus (`ref_date < start`):** `days_elapsed = 0`, `days_after_today = days_total`, `flexible_daily = 0` (tanpa pembagian nol), `projected = spent + unpaid_bills_in_scope`, `overrun_date = None`.
- **Siklus aktif (`start <= ref_date <= end`):** `days_elapsed = (ref_date - start).days + 1`, `days_after_today = (end - ref_date).days` (invarian `days_elapsed + days_after_today == days_total`), `projected = spent + flexible_spent * days_after_today // days_elapsed + unpaid_bills_in_scope`.
- **Setelah siklus (`ref_date > end`):** `days_elapsed = days_total`, `days_after_today = 0`, `projected = spent`, `overrun_date = None`.
- Pembagi jatah harian (*mulai hari ini*): `allowance_days_left = days_after_today + 1`.
- Tagihan dikenali lewat `source="recurring"` (hanya dari alur bayar tagihan). Teks status `SpendingPaceChart` menyebut eksplisit bila proyeksi menyertakan sisa tagihan terjadwal (`"+ tagihan terjadwal RpX"`); hanya tagihan aktif siklus berjalan yang belum lunas/dilewati yang dihitung.

### 4.2 Guard `is_current_cycle` (`services/analytics.py`)
`is_current_cycle = active_start <= day <= active_end`. Bila `False` (bulan lampau maupun bulan depan): lewati `list_recurring_bills` (hemat 1 query), `unpaid_bills_cycle = 0`, `projected_expense = curr_exp`, `projected_net = curr_inc - curr_exp`, `projected_end_liquid = curr_liquid`, kirim `is_current_cycle: false`.

### 4.3 `list_budgets()` & fungsi murni bersama
- Ekstrak `compute_budget_overrun(...)` di `services/health_budgets.py`, dipakai bersama oleh `list_budgets()` dan `budget_watch()` (satu sumber logika "habis tanggal X"). `health_budgets.py` tidak mengimpor `budgets.py`/`health.py`, jadi aman dari import melingkar.
- `list_budgets()` menerima parameter opsional `bills_by_cat: dict[str, tuple[int, int]] | None = None` (`(paid_cycle_amount, cycle_amount)` per kategori).
- Field baru **selalu dikirim** (skema OpenAPI & tipe TS `Budget` stabil): `overrun_date: str | None`, `overrun_state: "over" | "will_overrun" | "ok"`, `flexible_projected: int`. Tanpa `bills_by_cat` atau di luar siklus aktif: `overrun_date = None`, `flexible_projected = projected`.
- Di `summary.py`, bentuk `bills_by_cat` dari `bills_list` yang **sudah dimuat** sebelum `list_budgets()` dipanggil (pola sama dengan `health.py`) → `0` query tambahan.

### 4.4 Riwayat anggaran on-demand
- Endpoint read-only baru **`GET /v1/budgets/{category_id}/history?start=YYYY-MM-DD&cycles=3`** (tidak bentrok dengan route `/budgets/*` eksisting). 2 batch query: belanja subtree per siklus (termasuk kategori arsip) + nominal anggaran efektif per siklus (termasuk override `BudgetMonth`).
- **Pindahkan `_history_budget_amounts` dari `health.py` ke `services/budgets.py`**; `health.py` mengimpornya dari sana. Router/service anggaran tidak boleh mengimpor `health.py`.
- Hanya dipanggil saat `CategoryDrillSheet` dibuka; mock di `demoAnalytics.ts`.
- `GET /v1/budgets/suggestions` tidak diubah.

### 4.5 Data siklus lalu (`summary.py`)
- Tambah `Transaction.date` ke `GROUP BY` `_period_totals_and_categories` (query yang sama) → `previous.daily_expense: list[int]`, `previous.by_category_id: dict[str, int]` (termasuk `"__fee"`/`"__none"`), `previous.income_by_category_id: dict[str, int]`.
- `summary.category_deltas` **tetap** di level kategori spesifik agar `smart_insights` di Beranda tetap tajam; rollup `vs lalu` di pohon Analisa dihitung frontend dari `previous.by_category_id`.
- Kurva siklus lalu dipetakan per indeks hari ke-1..N siklus aktif: siklus lalu lebih panjang → kurva dipotong alami di hari ke-N dan total penuh siklus lalu ditampilkan di label; siklus lalu lebih pendek → sisa hari mendatar (*plateau*) di nilai hari terakhirnya.

### 4.6 Pohon `category_trends` (`services/analytics.py`)
- Root hanya kategori akar (`depth == 0`, ter-rollup) + `"Biaya admin"` / `"Belum dikategorikan"` → `sum(item.total)` bebas hitung ganda. Subkategori bersarang di `children`.
- Sertakan kategori `archived` yang punya belanja `> 0` di rentang.
- Bila induk punya belanja langsung, sisipkan anak sintetis `{ category_id: "<id>:own", name: "<nama> (umum)" }` (pola `web/lib/analyticsCycle.ts`) sehingga `sum(child.series[i]) == parent.series[i]`.
- Tiap node: `category_id`, `parent_id`, `depth`, `name`, `icon`, `total`, `average`, `change_percent`, `series`, `children`.

### 4.7 Kesehatan
- `GET /v1/transactions/{key}` read-only tanpa `lock_owner` (1 PK lookup via `owned()`).
- `useLiveSelection`/`page.tsx`: bila transaksi detail berada di luar `data.transactions`, re-fetch `GET /v1/transactions/{id}` pada event realtime `"transactions"` atau setelah edit; tutup modal bila `404`.
- `ratios[].breakdown: { numerator, denominator, numerator_scope: "balance" | "activity", denominator_scope: "activity" } | null`; frontend memformat `numerator_scope === "balance"` lewat `fmtBalance()` (mode privasi).
- `insights[]` memakai skema `SmartInsight`: `{ id, severity, title, detail, action_page?, action_tab?, action_label? }`.
- `patterns.small_leaks` ditambah `window_start`, `window_end`, `cycles`, `top_merchants` (≤ 6), `top_categories` (≤ 5), `recent_items` (≤ 10) — murni in-memory. UI berlabel jujur *"4 siklus terakhir"*.
- Pengecualian `source="reconcile"` di Kesehatan **tidak** ditampilkan di UI; cukup didokumentasikan di `SPEC.md`.

### 4.8 Gestur sentuh
Semua SVG interaktif: `touch-action: pan-y`, *scrub* hanya aktif bila `Math.abs(dx) > Math.abs(dy)` (atau `pointerdown` eksplisit pada area plot), agar tidak berebut dengan scroll halaman dan gestur tutup *Bottom Sheet*.

---

## 5. Rencana Eksekusi 4 Tahap

### Tahap 1 — Cleanup, 3 kartu duplikat aman, bug fix inti
1. Pindahkan `web/features/statistics/TrendsPanel.tsx` → `web/features/analytics/TrendsPanel.tsx` dan `web/features/statistics/ValuationModal.tsx` → `web/features/assets/ValuationModal.tsx`.
2. Hapus kode mati `StatisticsView.tsx`, `DonutChart.tsx`, `CashflowChartCard.tsx`, `NetWorthPanel.tsx`, dan 3 kartu yang sudah punya halaman penuh: `CoverageCard.tsx`, `BillsOverviewCard.tsx`, `GoalsHealthCard.tsx`. (`BudgetWatchCard` & `CategoryGroupsCard` **tetap** sampai Tahap 2.)
3. Oper `cycleStart`/`cycleEnd` ke `BudgetFormModal` & `BudgetTransferModal` di `AnalyticsView.tsx`.
4. Guard `is_current_cycle` (§4.2) + KPI bulan lampau/depan di `TrendsPanel.tsx`.
5. Strip tenang + tombol `Ke Siklus Ini` di `HealthPanel.tsx` saat `< Bulan >` di luar siklus aktif.
6. Tes & living spec.

### Tahap 2 — `Siklus Ini` + pensiun 2 kartu sisa
1. Backend: §4.3, §4.4, §4.5.
2. Frontend: `SpendingPaceChart.tsx` & `analyticsCycle.ts` (§4.1, §4.5, §4.8), rollup `vs lalu` di seluruh pohon + sinyal `· habis ±tgl X` (siklus aktif saja), `CategoryDrillSheet.tsx`, `IncomeBreakdownSheet.tsx`, mock di `demoAnalytics.ts`.
3. Setelah penggantinya aktif, hapus `BudgetWatchCard.tsx` & `CategoryGroupsCard.tsx` → Kesehatan resmi 4 kartu.
4. Tes (termasuk unit test proyeksi, rollup `vs lalu`, Top Merchant) & living spec.

### Tahap 3 — `Tren 6–12 Bulan`
1. Backend: §4.6.
2. Frontend: garis putus-putus rata-rata pengeluaran (`--brass`) di Arus Kas, delta periode + *scrub* Kekayaan Bersih (Kas Likuid vs Nilai Pasar Aset, `fmtBalance`), pohon tren kategori berikon + grafik per kategori pilihan; mock di `demoAnalytics.ts`.
3. Tes & living spec.

### Tahap 4 — `Kesehatan`
1. Backend: §4.7.
2. Frontend: `useLiveSelection`/`page.tsx`, `HealthScoreCard.tsx`, `NeedsWantsCard.tsx` (tautan `Atur sifat di Kategori →`), `ForecastCard.tsx` (*scrub* 30 hari), `PatternsCard.tsx` + `SmallLeaksSheet.tsx`; mock di `demoAnalytics.ts`.
3. Tes penuh & living spec final (`SPEC.md` termasuk catatan `source="reconcile"`, `docs/openapi.json`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/UI_UX_RULES.md`, `docs/CHANGELOG.md`). Tandai blueprint `Status: Selesai`.

### Verifikasi tiap tahap
`python -m pytest` (termasuk `test_performance.py` & `test_docs_sync.py`), `python ops/export_openapi.py` bila ada perubahan API, `npm test && npm run typecheck && npm run build` di `web/`, `node --test connectors/gmail/tests/sync.test.cjs`.
