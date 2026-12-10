# Blueprint Analisa v2 — Definisi Kanonik Perhitungan & Rencana UI

> **Status:** Aktif — T1 sedang diselesaikan; T2–T9 siap dikerjakan berurutan.
> **Epic:** #88 (rencana Planner v1)
> **Aturan pemakaian:** lihat [AGENTS.md §1 — Blueprint Multi-Tahap](../../AGENTS.md). Blueprint ini adalah *rencana*; perilaku yang sudah berjalan tetap bersumber dari `SPEC.md` dan `docs/*`. Blueprint pendahulu (`docs/plans/analytics-enhancement.md`) berstatus *Selesai* dan tidak diubah.

Tujuan: mengunci definisi kanonik perhitungan di tiga tab halaman **Analisa** (`Siklus Ini · Tren 6–12 Bulan · Kesehatan`) agar angka yang tampil jujur, konsisten, dan tidak menyesatkan, sekaligus menata struktur UI serta memperkaya insight yang menjaga kesehatan keuangan pengguna sesuai konstitusi [docs/UI_UX_RULES.md](../UI_UX_RULES.md).

---

## Checklist Status

| Tahap | Tiket | Lingkup | Bergantung | Status | PR |
|---|---|---|---|---|---|
| T1 | #89 | Blueprint Analisa v2: definisi kanonik perhitungan & rencana UI | — | Selesai | PR ini |
| T2 | #90 | Tren: rata-rata & perubahan kategori hanya dari siklus lengkap | T1 | Belum dimulai | — |
| T3 | #91 | Kesehatan: skor, rasio cicilan, dan status target yang konsisten | T1 | Belum dimulai | — |
| T4 | #92 | Kesehatan: proyeksi 30 hari realistis & tanggal insight terbaca | T1 | Belum dimulai | — |
| T5 | #93 | Siklus Ini: bandingkan dengan periode yang sama di siklus lalu | T1 | Belum dimulai | — |
| T6 | #94 | Siklus Ini: ringkasan status siklus & pemecahan `AnalyticsView` | T5 | Belum dimulai | — |
| T7 | #95 | Tren: sorotan naratif & penanda siklus berjalan | T2 | Belum dimulai | — |
| T8 | #96 | Kesehatan: insight baru yang menjaga kesehatan keuangan | T3, T4 | Belum dimulai | — |
| T9 | #97 | Kesehatan: kartu Rencana vs Pemasukan & daftar Rekomendasi | T8 | Belum dimulai | — |

---

## Penyimpangan dari Rencana

*(Belum ada penyimpangan. Setiap PR tahap T2–T9 yang menyimpang dari rencana wajib mencatat tahap, perubahan, dan alasannya di sini.)*

---

## Asumsi Belum Terverifikasi

Butir berikut belum dicek langsung ke kode sumber saat T1 dan **wajib** diverifikasi oleh Dev pada tahap terkait sebelum implementasi:

- **Identifikasi target Dana Darurat (T8/#96):** belum diverifikasi di `backend/app/services/planning.py` apakah model/skema target tabungan punya field tipe khusus atau hanya mengandalkan pencocokan nama (mis. memuat kata `"darurat"`).
- **Detail komponen UI & mock demo (T6–T9):** struktur internal `web/features/analytics/TrendsPanel.tsx`, `web/features/analytics/health/{HealthPanel,HealthScoreCard}.tsx`, `web/lib/health.ts`, `web/lib/demoAnalytics.ts`, dan `web/lib/demoHealth.ts` belum diaudit baris per baris pada T1; verifikasi dilakukan saat mengerjakan masing-masing tiket UI.
- **Jumlah query aktual `/v1/analytics/trends` dan `/v1/analytics/health`:** belum diukur jumlah query tepatnya terhadap SQLite lokal di T1; tetap wajib O(1) dan bebas N+1 pada T2–T5.

---

## Keputusan Terbuka

1. **Inkonsistensi `source="reconcile"` antar tab Analisa:**
   - Terverifikasi di kode saat ini: `backend/app/services/health.py` (`_load_transactions`, baris 66) mengecualikan transaksi `Transaction.source != "reconcile"`, sedangkan `backend/app/services/summary.py` (`_period_totals_and_categories`, baris 275; `summary`, baris 416) dan `backend/app/services/analytics.py` (`build_trends_analytics`, baris 282–286) **tidak** mengecualikannya.
   - *Asumsi rencana v1:* tidak mengubah perlakuan `source="reconcile"` di `summary.py` (karena ikut menentukan angka Beranda) maupun `analytics.py` kecuali PO memutuskan lain.
2. **Pemecahan `AnalyticsView.tsx` (T6/#94):** `web/features/analytics/AnalyticsView.tsx` saat ini 352 baris (mendekati batas 400 baris di `AGENTS.md` §2). *Asumsi rencana v1:* dipecah menjadi beberapa komponen terfokus tanpa mengubah perilaku di luar KP T6.
3. **Batas minimum rasio untuk skor kesehatan (T3/#91):** *Asumsi rencana v1:* skor kesehatan bernilai `null` (ditampilkan sebagai `"Data belum cukup"`) apabila kurang dari 2 rasio yang dapat dihitung, bukan dihitung dari 1 rasio saja.

---

## 1. Invarian Arsitektur & Performa VPS

Seluruh tahap T1–T9 wajib mematuhi invarian berikut:

- **0 migrasi database Alembic** (`backend/alembic/versions/` tidak disentuh).
- **0 advisory lock (`lock_owner`)** pada seluruh endpoint baca (`GET`).
- **Jumlah query SQL `GET /v1/bootstrap` tetap `<= 17`** (dijaga oleh `backend/tests/test_performance.py`).
- **Field API baru hanya bersifat additive** (tidak menghapus, mengganti nama, atau mematahkan makna field eksisting pada `/v1/*` agar APK Android, konektor Gmail, Telegram, dan Beranda tetap kompatibel).
- **Halaman selain Analisa tidak berubah** (Beranda, Transaksi, Anggaran, Tagihan, Tabungan, Dompet, Aset & Investasi, Kategori, Profil tidak diubah perilaku maupun tampilannya).
- **Standar kode & UI:** setiap file komponen TSX `< 400` baris, mematuhi penuh [docs/UI_UX_RULES.md](../UI_UX_RULES.md) (palet *Warm Quiet Luxury*, anti *box-in-a-box*, anti badge redundan, `tabular-nums`, `fmtBalance` untuk saldo, target sentuh mobile `>= 44px`, anti *layout shift*).

---

## 2. Definisi Kanonik Perhitungan

Definisi berikut menjadi satu-satunya patokan bagi backend, frontend, mock demo, dan pengujian pada T2–T9:

### 2.1 Siklus Lengkap (*Complete Cycle*)
- Sebuah siklus dalam deret multi-siklus (`periods`) dinyatakan **siklus lengkap** apabila:
  1. `end < hari ini (WIB)` (menggunakan zona waktu `JAKARTA` / `today_date` bila dipasok), **dan**
  2. berisi **`>= 1` transaksi** (`income > 0` atau `expense > 0`, atau hitungan transaksi siklus `>= 1`).
- Siklus berjalan (`start <= hari ini <= end`) dan siklus masa depan (`start > hari ini`) **tidak** termasuk siklus lengkap, sehingga tidak boleh masuk ke perhitungan rata-rata maupun perubahan paruh awal vs paruh akhir di tab **Tren**.

### 2.2 Rasio Tabungan Rata-rata (*Weighted Average Saving Rate*)
- Dihitung secara tertimbang dari seluruh **siklus lengkap** yang tersedia:
  $$\text{avg\_saving\_rate} = \text{round}\left(100 \times \frac{\sum (\text{income} - \text{expense})}{\sum \text{income}}\right)$$
  dengan syarat $\sum \text{income} > 0$ pada himpunan siklus lengkap tersebut (bila tidak ada siklus lengkap atau $\sum \text{income} \le 0$, hasil `0` atau `None` sesuai kontrak tipe endpoint).
- Formula ini menyelaraskan tab **Tren** dengan pola tertimbang yang sudah dipakai di `health.py` (`savings_num / savings_den`) dan mencegah bulan berpemasukan kecil mendistorsi rata-rata persentase.

### 2.3 Perbandingan Periode Sama (*Same-Day-Range Comparison*)
- Saat membandingkan **siklus aktif yang sedang berjalan** (hari ke-1 sampai hari ke-$N$, dengan $N = (\text{hari ini (WIB)} - \text{start}) + 1$) terhadap siklus sebelumnya:
  - Potongan pembanding di siklus lalu adalah **hari ke-1 sampai hari ke-$\min(N, \text{panjang siklus lalu})$** (inklusif).
  - Berlaku untuk total pemasukan, total pengeluaran, dan rincian per kategori (`by_category_id`) agar delta *"vs lalu"* di tab **Siklus Ini** adil (tidak membandingkan 5 hari berjalan dengan 30 hari penuh siklus lalu).
- Saat pengguna melihat **siklus lampau yang sudah selesai** (`hari ini > end`), perbandingan tetap menggunakan seluruh siklus penuh (`1..panjang siklus lalu`).

### 2.4 Konsistensi Tab Kesehatan (Patokan T3 & T4)
- **Skor Kesehatan (T3):** hanya dihitung jika minimal **2 rasio** memiliki grade valid (`good`/`fair`/`poor`); di bawah itu `score = None`.
- **Rasio Cicilan & Biaya Tetap (T3):** `_bills_overview()` wajib konsisten dengan `coverage` — cicilan aktif yang `remaining_installments == 0` tidak lagi dihitung sebagai beban bulanan berjalan.
- **Status Target Tabungan (T3):** evaluasi ketercapaian target mempertimbangkan total `monthly_suggestion` seluruh target aktif terhadap `avg_net` secara konsisten.
- **Proyeksi Kas 30 Hari & Format Tanggal Insight (T4):** laju harian memakai periode historis yang terisi (tidak membagi dengan hari-hari kosong sebelum pengguna punya riwayat), tanggal gajian menangani akhir bulan secara realistis, dan seluruh tanggal dalam teks `insights[]` diformat terbaca manusia Indonesia (bukan ISO `YYYY-MM-DD` mentah).

---

## 3. Temuan Kode Saat Ini (Terverifikasi)

Seluruh butir berikut telah diverifikasi langsung ke file sumber pada tahap T1:

1. **`backend/app/services/analytics.py`:**
   - `build_trends_analytics()` (baris 372–378) menghitung `averages.income`, `averages.expense`, dan `averages.saving_rate` dari `populated_cycles` / `income_cycles` yang **masih menyertakan siklus berjalan** (`cycle_series[-1]`), serta menghitung `avg_saving_rate` sebagai rata-rata tak tertimbang `sum(c["saving_rate"]) / len(income_cycles)`.
   - `_trend_stats()` (baris 138–148) menghitung `average` dan `change_percent` dari seluruh elemen `series` (termasuk siklus berjalan/parsial).
2. **`backend/app/services/health.py`:**
   - Skor kesehatan (baris 347–349) dihitung selama `graded` tidak kosong (`>= 1` rasio).
   - `_bills_overview()` (baris 106–144) tidak melewati tagihan dengan `remaining_installments == 0`, berbeda dari blok `coverage` (baris 206).
   - Evaluasi `goal_items` (baris 351–375) membandingkan `avg_net >= monthly_suggestion` per target satu per satu tanpa melihat akumulasi target lain.
   - `forecast` (baris 377–392) membagi `discretionary` dengan `days_hist` (rentang penuh 3 siklus lalu walau sebagian kosong) dan memasok `expected_income=avg_income` padahal `income_planned` sudah dihitung di blok `coverage`.
   - `build_health_insights()` (baris 482 & 500) menyisipkan `forecast["first_negative_date"]` dan `first["overrun_date"]` dalam format ISO mentah (`YYYY-MM-DD`).
3. **`backend/app/services/health_patterns.py`:**
   - `cash_forecast()` (baris 262–306) hanya memicu `expected_income` pada `day.day == payday_day` (tidak menangani `payday_day` > jumlah hari bulan target).
4. **`web/features/analytics/AnalyticsView.tsx`:**
   - Cashflow Bridge (baris 164 & 169) dan kolom delta kategori `vs lalu` (baris 225–229, 272–277) membandingkan angka siklus berjalan (parsial) dengan total penuh siklus lalu (`prev.income`, `prev.expense`, `prev.by_category_id`).
   - Ukuran file saat ini 352 baris.

---

## 4. Rencana Eksekusi & UI per Tahap (T1–T9)

- **T1 (#89) — Blueprint:** mengunci definisi kanonik, invarian, dan keputusan terbuka di dokumen ini.
- **T2 (#90) — Backend Tren:** menerapkan definisi siklus lengkap (§2.1) & rasio tabungan tertimbang (§2.2) pada `averages` dan `_trend_stats()` di `services/analytics.py` dengan field additive penanda status siklus.
- **T3 (#91) — Backend Kesehatan (Skor, Cicilan, Target):** menyelaraskan batas minimum 2 rasio untuk skor, filter `remaining_installments == 0` di `_bills_overview()`, dan evaluasi konsisten status target di `services/health.py`.
- **T4 (#92) — Backend Kesehatan (Proyeksi 30 Hari & Tanggal Insight):** menyempurnakan `cash_forecast()` di `services/health_patterns.py` & pemanggilannya di `services/health.py`, serta memformat tanggal pada teks `insights[]` agar terbaca manusia.
- **T5 (#93) — Backend & Integrasi Periode Sama:** menambahkan data perbandingan periode sama (§2.3) secara additive di `services/summary.py` tanpa menambah query `/v1/bootstrap` (`<= 17`), dan memakainya pada tab **Siklus Ini**.
- **T6 (#94) — UI Tab `Siklus Ini`:** menambahkan ringkasan status siklus yang tenang dan memecah `AnalyticsView.tsx` menjadi komponen modular `< 400` baris.
- **T7 (#95) — UI Tab `Tren 6–12 Bulan`:** menambahkan sorotan naratif ringkas dan penanda visual jelas pada siklus berjalan agar tidak disalahartikan sebagai penurunan tren.
- **T8 (#96) — Backend Insight Kesehatan Baru:** memperkaya `build_health_insights()` dengan insight proaktif yang menjaga kesehatan keuangan menggunakan data yang sudah tersedia (0 query baru).
- **T9 (#97) — UI Tab `Kesehatan`:** menambahkan kartu `CoverageCard` (*Rencana vs Pemasukan*) dan `RecommendationsCard` (daftar datar bersekat `Perlu tindakan` · `Perhatikan` · `Kabar baik` tanpa *box-in-a-box*), mengeluarkan insight dari `HealthScoreCard`, dan menata urutan `HealthPanel` menjadi: *Skor → Rencana vs Pemasukan → Rekomendasi → 50/30/20 → Proyeksi 30 Hari → Pola Belanja*.
