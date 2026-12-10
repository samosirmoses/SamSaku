# Blueprint Konsistensi UI/UX & Anti Layout Shift — SamSaku

> **Status:** Aktif — Tahap T1–T7 selesai; berikutnya Tahap T8 (#72).
> **Epic:** #64 (rencana Planner v2)
> **Aturan pemakaian:** lihat [AGENTS.md §1 — Blueprint Multi-Tahap](../../AGENTS.md). Blueprint ini adalah *rencana*; perilaku yang sudah berjalan tetap bersumber dari `SPEC.md` dan `docs/*`.

Tujuan: menyeragamkan pola tombol, ukuran kontrol, token warna, serta menghilangkan pergeseran tata letak (*layout shift*) di seluruh halaman antarmuka web (`web/`) tanpa mengubah kontrak API `/v1/*` maupun logika bisnis backend.

---

## Checklist Status

| Tahap | Tiket | Lingkup | Status | PR |
|---|---|---|---|---|
| T1 | #65 | Konvensi Pola Tombol, Anti Layout Shift, blueprint & audit semua halaman | Selesai | #75 |
| T2 | #66 | Token kontrol: radius, target sentuh 44px, warna tanpa hardcode | Selesai | PR ini |
| T3 | #67 | Hilangkan pergeseran tata letak global (gutter, Bulan Ini, pil sinkron, kartu memuat) | Selesai | PR ini |
| T4 | #68 | Perbaiki pergeseran tata letak: Beranda, Transaksi, Analisa | Selesai | PR ini |
| T5 | #69 | Perbaiki pergeseran tata letak: Rencana, Harta, Kategori, Profil, Login | Selesai | PR ini |
| T6 | #70 | Komponen `FormActions` + migrasi footer Anggaran, Tagihan, Aset | Selesai | PR ini |
| T7 | #71 | Catat Transaksi: footer tombol konsisten & label stabil | Selesai | PR ini |
| T8 | #72 | Catat Transaksi: target sentuh 44px & anti-geser pesan error | Belum | — |
| T9 | #73 | Migrasi `FormActions`: Master, Kategori, Pengaturan, Profil | Belum | — |
| T10 | #74 | Migrasi `FormActions`: Tinjauan, Transaksi, Beranda, panel sisa + tutup blueprint | Belum | — |

---

## Ringkasan Tahapan (T1–T10)

1. **T1 (#65) — Konvensi & Audit:** Menambahkan aturan *Pola Tombol & Anti Layout Shift* di `docs/UI_UX_RULES.md`, menyelaraskan §3/§4/§8/§9, membuat blueprint ini, dan memetakan sumber *layout shift* di seluruh halaman.
2. **T2 (#66) — Token Kontrol & Warna:** Menyelaraskan radius tombol/input ke `var(--radius-control)` (`13px`), `.btn.sm` ke `12px`, target sentuh `44px` di `<= 768px` untuk `.btn`/`.icon-btn`/`.month-btn`, `h1` ke `clamp(20px, 2.2vw, 24px)`, serta mengganti warna/bayangan hardcode Tailwind Slate di CSS dengan token `tokens.css` (dijaga tes pemindai).
3. **T3 (#67) — Anti Layout Shift Global:** Menghilangkan pergeseran global: gutter scrollbar saat `Modal` mengunci `body.style.overflow`, tombol kondisional `Bulan Ini` di `CyclePickerControl`, transisi lebar pil sinkron di `Topbar`, serta `min-height` untuk `.card.loading`.
4. **T4 (#68) — Anti Layout Shift: Beranda, Transaksi, Analisa:** Menstabilkan elemen kondisional dan transisi status pada halaman Beranda, Transaksi, dan Analisa sesuai temuan tabel audit di bawah.
5. **T5 (#69) — Anti Layout Shift: Rencana, Harta, Kategori, Profil, Login:** Menstabilkan `ErrorNote`, pesan sukses, tombol toggle/status, dan fallback pemuatan pada halaman Anggaran, Tagihan, Tabungan, Kategori, Profil (Laporan, Impor & Backup, Pengaturan, Kelola User), serta Login/AuthScreen.
6. **T6 (#70) — Komponen `FormActions` & Migrasi Rencana/Aset:** Membuat komponen `web/components/ui/FormActions.tsx` (urutan standar, sama lebar di mobile, label stabil + spinner `aria-busy`, konfirmasi hapus dua langkah) dan memigrasi footer form/sheet di area Anggaran, Tagihan, dan Aset.
7. **T7 (#71) — Catat Transaksi (Footer & Label):** Menyelaraskan submit bar `EntryForm.tsx` menjadi `Hapus` (kiri) · `+ Simpan & Lagi` · `Simpan` (paling kanan), konfirmasi hapus dua langkah di baris sendiri, serta label tombol stabil saat `busy`.
8. **T8 (#72) — Catat Transaksi (Target Sentuh 44px & Anti-Geser):** Menghapus override `34px` pada `.entry-v4-segments button` di `entry.css`, menaikkan `.entry-v4-pill` ke `44px` di mobile (mempertahankan pengecualian numpad `40px` di tinggi `<= 780px`), dan memesan ruang stabil untuk pesan error serta `EntryQuickTextBar`.
9. **T9 (#73) — Migrasi `FormActions` (Master, Kategori, Pengaturan, Profil):** Memigrasi seluruh footer form/sheet di `web/features/{masters,categories,settings,profile}/*` ke `FormActions`, menghilangkan label `'Menyimpan…'` dan inline style `margin`/`justifyContent`.
10. **T10 (#74) — Migrasi `FormActions` (Tinjauan, Transaksi, Beranda, Sisa) & Penutupan:** Memigrasi footer tersisa (`reviews`, `transactions`, `dashboard/SmartInsightStrip`, panel sisa dari T6), melengkapi Checklist Status T1–T10, dan mengubah header blueprint menjadi `Status: Selesai`.

---

## Audit Layout Shift

Audit berikut diverifikasi langsung terhadap kode sumber `web/` saat T1 (#65). Sumber global yang memengaruhi seluruh halaman dicatat di baris **Global** (T3); setiap halaman kemudian mencatat sumber spesifik halamannya.

| Halaman | Sumber Pergeseran | File:Baris | Rencana Perbaikan | Tiket | Status |
|---|---|---|---|---|---|
| **Global (semua halaman)** | `Modal` mengubah `document.body.style.overflow = "hidden"` tanpa `scrollbar-gutter`, menggeser lebar layar desktop saat sheet/dialog dibuka | `web/styles/base.css:5-7` | Gunakan `scrollbar-gutter: stable` pada `html` saja agar pembukaan `Modal` tidak menggeser lebar layar dan tanpa gutter ganda di dialog/sheet | T3 | Selesai |
| **Global (semua halaman)** | Tombol `Bulan Ini` di `CyclePickerControl` di-unmount saat berada di siklus aktif sehingga panah & pemilih bulan bergeser horizontal | `web/components/layout/AppChrome.tsx:258-266`, `web/styles/components.css:99-106` | Pertahankan slot tombol `Bulan Ini` dengan `.cycle-today-btn.is-hidden` (`visibility: hidden` + `pointer-events: none`), `aria-hidden="true"`, dan `tabIndex={-1}` | T3 | Selesai |
| **Global (semua halaman)** | Pil sinkronisasi di `Topbar` berubah dari `<span>` (`Sinkron…`) ke `<button>` (`syncLabel`) dengan lebar dinamis, atau hilang di mode demo | `web/styles/base.css:223-237` | Tetapkan `min-width: 104px`, `justify-content: center`, dan `white-space: nowrap` pada `.syncing-pill` agar lebar crumb tidak berubah saat refresh | T3 | Selesai |
| **Global (semua halaman)** | Kartu pemuatan `.card.loading` (initial load & `next/dynamic` fallback) tidak punya `min-height` setara konten halaman | `web/styles/components.css:822-827` | Tetapkan `min-height: 240px` pada `.card.loading` untuk semua pemakai (`page.tsx`, `PageContent`, `AnalyticsView`, `TrendsPanel`, `HealthPanel`, `SettingsView`) | T3 | Selesai |
| **Global (semua halaman)** | Komponen `ErrorNote` me-return `null` saat `message` kosong sehingga munculnya error mendorong konten di bawahnya | `web/components/ui/FormControls.tsx:5-27`, `web/styles/components.css:1632-1635` | Sediakan prop opsional `reserveSpace` (default `false`) dengan `.error-note.is-empty` (`visibility: hidden` + `pointer-events: none`) untuk dipakai form dan area sensitif geser di T5/T8 | T3 | Selesai |
| **Beranda** | `hero-safe-pill` (`Aman Rp…/hr`) dan `hero-ratio-track` di-unmount saat berpindah ke siklus kosong/lampau sehingga tinggi kartu Hero berubah; tombol `Simpan 1-Klik` berubah teks ke `Menyimpan…` saat busy | `web/features/dashboard/DashboardView.tsx:85-101,123-126`, `web/features/dashboard/SmartInsightStrip.tsx:61-71`, `web/styles/components.css:288-291`, `web/styles/v4.css:213-215` | Pertahankan slot `hero-safe-pill` (`.is-hidden` dengan `visibility: hidden` + `pointer-events: none`) dan `hero-ratio-track` (`.is-empty` dengan `visibility: hidden`); jaga label `Simpan 1-Klik` tetap stabil saat busy dengan spinner + `aria-busy` (migrasi `FormActions` di T10) | T4 | Selesai |
| **Transaksi** | Tab `Kalender` & `Mingguan` di-unmount saat `scope === "all"` (menggeser tab `Tinjauan`), tombol `X` pencarian di-unmount saat kosong, teks `"Mencari lintas siklus…"` mengganti `"N transaksi"` (menggeser Masuk/Keluar/Selisih), dan banner `globalError` di-unmount | `web/features/transactions/TransactionsToolbar.tsx:101-125,162-172,338-346`, `web/features/transactions/TransactionsView.tsx:319-325`, `web/styles/pages.css:704-720,767-770,804-811` | Nonaktifkan (`disabled`) tab `Kalender` & `Mingguan` saat `scope === "all"`, pesan ruang tombol clear `X` (`.tx-search-clear.is-hidden` dengan `visibility: hidden`), beri `min-width: 156px` pada `.tx-summary-count`, dan pesan ruang `.tx-global-error` (`min-height: 20px` + `.is-empty` `visibility: hidden`) | T4 | Selesai |
| **Analisa** | Fallback `.card.loading` di `TrendsPanel` & `HealthPanel` tanpa tinggi setara kartu analitik; strip `health-live-notice` kondisional saat bukan siklus kini; teks `.pace-status` di `SpendingPaceChart` di-unmount bila `status` kosong | `web/features/analytics/TrendsPanel.tsx:56-62`, `web/features/analytics/health/HealthPanel.tsx:83-89,101-121`, `web/features/analytics/SpendingPaceChart.tsx:295-300`, `web/styles/health.css:6-25,443-454` | Tetapkan `min-height: 420px` pada `.card.loading.analytics-panel-loading` di `TrendsPanel` & `HealthPanel`, pertahankan slot `.health-live-notice` (`min-height: 56px` + `.is-hidden` `visibility: hidden`), dan beri `min-height: 19px` + `.is-empty` (`visibility: hidden`) pada `.pace-status` | T4 | Selesai |
| **Anggaran** | Di `IncomePlanModal`, `<ErrorNote />` di-unmount bila kosong dan label tombol berubah `"Simpan"` ↔ `"Menyimpan…"` saat busy | `web/features/budgets/MonthPlanCard.tsx:160,169-171` | Pesan ruang `ErrorNote` (`reserveSpace`) di form modal rencana pemasukan; pertahankan label `"Simpan"` + spinner `aria-busy` saat busy (migrasi `FormActions` di T6) | T5 | Selesai |
| **Tagihan** | `<ErrorNote message={actions.error} />` di-unmount mendorong daftar tagihan; tombol bayar cepat mengubah label `"Lunas"` ↔ `"…"` saat `busyId === b.id` sehingga lebar tombol menyusut | `web/features/bills/BillsPage.tsx:71,112-127` | Pesan ruang `ErrorNote` (`reserveSpace`) agar daftar tagihan tidak bergeser; pertahankan label `"Lunas"` + spinner `aria-busy` pada tombol bayar cepat | T5 | Selesai |
| **Tabungan** | `<ErrorNote />` di halaman & modal target di-unmount saat kosong, tombol simpan modal mengubah label `"Simpan Target"` ↔ `"Menyimpan…"`, dan status `"Memuat skema…"` di `SchemeWizardModal` tanpa `min-height` | `web/features/budgets/GoalsPanel.tsx:113,222,227-229`, `web/features/budgets/SchemeWizardModal.tsx:135`, `web/styles/components.css:1696-1701` | Pesan ruang `ErrorNote` (`reserveSpace`) di halaman & modal target, pertahankan label `"Simpan Target"` + spinner `aria-busy` (migrasi `FormActions` di T6), dan beri `min-height: 180px` pada `.scheme-loading-state` | T5 | Selesai |
| **Dompet** | tidak ada temuan (hanya mewarisi perbaikan global `Modal` & `.card.loading` di T3) | `web/features/wealth/WealthView.tsx`, `web/features/dashboard/AccountsSection.tsx` | — | T3 | Selesai |
| **Aset & Investasi** | tidak ada temuan (hanya mewarisi perbaikan global `Modal` & `.card.loading` di T3) | `web/features/assets/AssetsPage.tsx` | — | T3 | Selesai |
| **Kategori** | `<ErrorNote message={error} />` di-unmount di atas pohon kategori; tombol mode kelola mengubah label `"Atur"` ↔ `"Selesai"` dengan lebar berbeda | `web/features/categories/CategoriesPage.tsx:157-166`, `web/styles/categories.css:55-58` | Beri `min-width: 82px` pada `.cat-manage-btn` dan pesan ruang `ErrorNote` (`reserveSpace`) agar pohon kategori tidak melompat saat error reorder | T5 | Selesai |
| **Profil — Laporan** | Kartu fallback pratinjau rentang custom (`"Memuat pratinjau…"`) tidak punya `min-height` setara `.report-paper`; tombol PDF/CSV mengubah label ke `"Menyiapkan…"`; `<ErrorNote />` di-unmount | `web/features/reports/ReportsView.tsx:184-190,236-258`, `web/styles/pages.css:1037-1043` | Tetapkan `min-height: 360px` pada `.report-preview-status`, pertahankan label tombol PDF/CSV saat `busy` dengan spinner + `aria-busy`, dan pesan ruang `ErrorNote` (`reserveSpace`) | T5 | Selesai |
| **Profil — Impor & Backup** | Pesan `doneMessage`, `<ErrorNote />`, dan `{busy && <p>Memproses workbook…</p>}` di `ImporterView` serta pesan `success`/`ErrorNote` dan label busy di `BackupCard` muncul/hilang menggeser blok di bawahnya | `web/features/importer/ImporterView.tsx:330-344`, `web/features/settings/BackupCard.tsx:120-165`, `web/styles/components.css:1647-1666` | Satukan pesan status/error/busy ke `.status-feedback-slot` (`min-height: 44px` + fallback `ErrorNote` `reserveSpace`) dan pertahankan label tombol backup saat `busy` dengan spinner + `aria-busy` | T5 | Selesai |
| **Profil — Pengaturan** | Blok `saved` & `<ErrorNote />` di `SettingsView`, `success` & `<ErrorNote />` di `AppLockSection`, dan `successMsg` & `<ErrorNote />` di `DangerZone` di-unmount saat kosong; tombol simpan mengubah label ke `"Menyimpan…"`/`"Memproses…"` | `web/features/settings/SettingsView.tsx:242-256`, `web/features/settings/AppLockSection.tsx:232-255`, `web/features/settings/DangerZone.tsx:101-108,219-234`, `web/styles/components.css:1642-1670` | Pesan ruang status/error lewat `.status-feedback-slot` / `.success.is-empty` & `ErrorNote` `reserveSpace` pada Pengaturan, Kunci PIN, dan Zona Bahaya; pertahankan label tombol saat `busy` dengan spinner + `aria-busy` (migrasi `FormActions` di T9) | T5 | Selesai |
| **Profil — Kelola User** | Blok kode tautan Telegram (`tgCode`) muncul/hilang di tengah kartu dan `<ErrorNote />` di-unmount di bagian bawah | `web/features/profile/UserAccessPanel.tsx:251-274,386`, `web/styles/components.css:1672-1694` | Pertahankan slot `.tg-code-box` (`min-height: 76px` + `.is-empty` `visibility: hidden`) saat belum tertaut dan pesan ruang `ErrorNote` (`reserveSpace`) di bagian bawah (migrasi tombol di T9) | T5 | Selesai |
| **Login/AuthScreen** | `<ErrorNote message={error} />` di-unmount di bawah form sehingga tautan demo melompat saat login gagal; label tombol berubah saat `busy` (`"Memeriksa…"`, `"Membuat akun…"`, `"Mengaktifkan…"`); pesan error PIN di `AppLockOverlay` di-unmount mendorong keypad | `web/features/auth/AuthScreen.tsx:135-144,200-209,262-275`, `web/features/auth/AppLockOverlay.tsx:131-137`, `web/styles/components.css:2145-2153` | Pesan ruang `ErrorNote` (`reserveSpace`) di `AuthScreen` dan slot `.app-lock-error` (`min-height: 20px` + `.is-empty` `visibility: hidden`) di `AppLockOverlay`; pertahankan label tombol saat `busy` dengan spinner + `aria-busy` | T5 | Selesai |
| **Form Catat Transaksi** | `EntryQuickTextBar` kondisional mendorong area nominal & numpad; `<ErrorNote message={error} />` di-unmount mendorong numpad & submit bar; konfirmasi hapus mengganti tombol di tempat & label `"Menyimpan…"` berubah lebar; segmen jenis `34px` & kapsul `38px` di bawah 44px | `web/features/transactions/EntryForm.tsx:254-258,356,362-375`, `web/styles/entry.css:178-186`, `web/styles/v4.css:648-653` | Urutkan submit bar (`Hapus` · `+ Simpan & Lagi` · `Simpan`), pisahkan konfirmasi hapus 2-langkah & stabilkan label busy (T7); tampilkan error di baris status tetap, buat `EntryQuickTextBar` tidak menggeser numpad, dan naikkan segmen/kapsul ke `44px` dengan pengecualian numpad `40px` di tinggi `<= 780px` (T8) | T8 | Belum |

---

## Penyimpangan dari Rencana

*Belum ada penyimpangan. Setiap perubahan ruang lingkup, pemindahan file antar-tahap, atau penyesuaian desain pada T2–T10 wajib dicatat di sini (tahap, apa yang berubah, dan alasannya).*

---

## Asumsi Belum Terverifikasi

1. **Perilaku visual lintas perangkat nyata (lebar `360px`, tinggi `<= 780px`, Safari iOS):** Audit T1 dilakukan secara statis terhadap kode TSX/CSS tanpa pengujian langsung di perangkat fisik; potensi *overflow* horizontal setelah kontrol dinaikkan ke `44px` perlu diverifikasi secara visual pada tahap T2 dan T8.
2. **Interaksi cascade `!important` di `web/styles/v4.css`:** Urutan import di `web/app/globals.css` (`tokens → base → components → pages → v4 → entry → health → planning → categories`) memiliki banyak override `!important` di `v4.css`; aturan spesifik yang menang pada tiap selector perlu diverifikasi lewat tes CSS dan build pada T2/T3/T8.
3. **Sisa panel di T6 vs T10:** Beberapa panel seperti `BillsPanel.tsx` dan `BudgetsView.tsx` masih ada di repositori meski rute utama sudah memakai `BillsPage` dan `BudgetsPage`; kebutuhan migrasinya akan dipastikan saat pengerjaan T6 dan T10.
