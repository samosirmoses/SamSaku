# Roadmap Terpadu SamSaku — UI/UX Minimalis, Anti-Overlap, Hardening & Fitur (`v2.8` – `v3.6`)

> **Status Dokumen:** Rencana induk pengembangan antarmuka pengguna (UI/UX), penyelarasan *Single Source of Truth* Frontend ↔ Backend, dan fitur lanjutan pasca `v2.7.0`. Seluruh fase wajib mematuhi aturan Living Spec dan batasan efisiensi di [AGENTS.md](../AGENTS.md).

---

## Prinsip Penjaga Arsitektur & Desain

1. **Tetap 3 Container Produksi (`db`, `api`, `caddy`)** pada [compose.prod.yaml](../compose.prod.yaml) — tanpa menambah container Redis, Celery, atau Nginx terpisah agar aman di VPS 512 MB – 2 GB RAM.
2. **Satu Kebenaran di Backend (*Compute Once in WIB*)** — seluruh metrik keuangan dihitung 1 kali di backend dalam zona waktu `Asia/Jakarta` (WIB) menggunakan integer Rupiah bulat (`BigInteger`) dan query batch O(1) bebas `lock_owner` pada endpoint baca. Komponen React murni merender data tanpa rumus *fallback* lokal; simulasi mode Sandbox terisolasi penuh di `web/lib/demo.ts`.
3. **Satu Rumah per Informasi (*Zero UI Overlap*)** — tidak ada widget kembar lintas halaman, tidak ada tumpukan banner peringatan di atas layar, dan tidak ada duplikasi tombol aksi utama.
4. **Mode Baca Tenang & Gaya *Flat-Clean*** — halaman menampilkan progres, *insight* tajam, dan aksi 1-klik tanpa form permanen yang memenuhi layar (form pembuatan/pengaturan dibuka *on-demand* lewat Modal), menghindari *kotak-dalam-kotak* ber-border berlapis, serta menjaga setiap file modular `< 400` baris.
5. **Kompatibilitas `/v1/*`** — kontrak untuk APK Android (`android/`), Gmail Apps Script (`connectors/gmail/`), laporan (`GET /v1/summary`), dan webhook Telegram tetap terjaga.

---

## 1. Temuan Audit Baseline (`v2.7.0`)

### 1.1. Celah Fitur & Operasional
| Area | Kondisi Aktual pada Kode | Referensi Kode |
| --- | --- | --- |
| **Target & Skema Alokasi** | Form UI mengirim `target_date` saat membuat Goal, tetapi model DB belum memiliki kolom tersebut; progres `reserved` juga hanya terisi dari `/v1/schemes` yang belum punya UI di PWA. | `web/features/budgets/GoalsPanel.tsx`, `backend/app/models/ledger.py`, `backend/app/services/planning.py` |
| **Pencarian Riwayat** | Kotak cari transaksi di PWA hanya memfilter `data.transactions` pada **1 siklus bulan aktif**, belum mendukung pencarian lintas siklus/tahun. | `web/features/transactions/TransactionsView.tsx` |
| **Opname Saldo Dompet** | Belum tersedia alur *Sesuaikan Saldo Aktual* ketika saldo tunai/dompet di dunia nyata selisih dari catatan buku kas. | `web/features/dashboard/AccountsSection.tsx`, `backend/app/services/accounts.py` |
| **Rate-Limit Intake** | Middleware rate-limit memeriksa prefix `/v1/intake/`, sedangkan route event konektor aktual berada di `/v1/events/{source}`. | `backend/app/main.py`, `backend/app/routers/reviews.py` |
| **Pemicu Latar HTTPS** | Pada produksi HTTPS (`mode == "webhook"`), loop poller berhenti setelah registrasi webhook sehingga Rekap Harian 21:00 WIB bergantung pada ping eksternal `/v1/jobs/tick`. | `backend/app/services/telegram.py`, `backend/app/services/jobs.py` |
| **Master Merchant** | Tabel `merchants` & `merchant_aliases` sudah tersedia di database, namun belum dimanfaatkan untuk *auto-learn* saat pemilik mengoreksi kategori transaksi. | `backend/app/models/ledger.py`, `backend/app/services/receipt_text.py` |
| **Analitik Historis** | Halaman Statistik baru membandingkan **1 siklus sebelumnya** (`summary.previous`), belum ada grafik tren 6–12 siklus maupun pemisahan Kas Likuid vs Aset Investasi. | `web/features/statistics/StatisticsView.tsx` |

### 1.2. Overlap Frontend ↔ Backend & Redundansi UI
| Area Overlap | Masalah Aktual pada Kode | Solusi Penyelarasan |
| --- | --- | --- |
| **Payload Kembar `/v1/bootstrap`** | `bootstrap.py` mengirim array `transactions`, `budgets`, dan `accounts` **2 kali** (di root dan di dalam `summary.*`). | Pangkas salinan kembar dari `bootstrap.summary` (hemat ~35–45% payload JSON); biarkan `GET /v1/summary` mandiri tetap utuh 100%. |
| **3 Rumus Saldo Berbeda di UI** | `DashboardView.tsx` menjumlahkan saldo apa adanya (mengabaikan `reserved`), sedangkan `AccountsSection.tsx` & `StatisticsView.tsx` memakai `Math.max(0, balance)`. | Backend mengirim objek `wealth_overview` eksak (`liquid_balance`, `reserved_balance`, `unpaid_bills_cycle`, `free_liquid_balance`, `asset_balance`, `net_worth`). UI tidak me-`reduce` ulang saldo. |
| **Hitung Ulang Sisa Hari & *Safe Daily*** | `DashboardView.tsx` & `BudgetsView.tsx` menghitung ulang sisa hari memakai `Date.now()` browser. | Hapus fallback klien; gunakan 100% `summary.pacing` dari backend berbasis `Asia/Jakarta` (WIB). |
| **Kategori Tak Beranggaran Meleset pada Split** | `BudgetsView.tsx` memfilter `t.category_id === c.id` di klien sehingga transaksi `splits` terlewat. | Backend menyertakan `unbudgeted_categories` langsung dari agregasi `Split` yang sama tanpa query tambahan. |
| **Regex Kategori Kembar** | `matchCategoryClient` (`web/lib/domain.ts`) menulis ulang regex kategori terpisah dari `receipt_text.py`. | Backend menyertakan kamus ringkas `category_hints` (termasuk `merchant_aliases`) di `/v1/bootstrap` agar klien & server satu aturan. |
| **Widget & Tombol Kembar** | *Status Konektor* muncul di Master & Pengaturan; *Anggaran vs Realisasi* diulang di Statistik; banner tinjauan muncul di 4 titik; *Ringkasan Konfigurasi* mengulang form Pengaturan; 3 tombol `+ Catat` sekaligus di desktop; komponen mati `SpendingLine.tsx` & CSS yatim. | Konsolidasi 9 menu menjadi **6 menu fokus**, hapus semua duplikasi widget/tombol, bersihkan CSS yatim, dan pecah file `> 400` baris (`TransactionsView.tsx` & `ImporterView.tsx`). |

---

## 2. Arsitektur Informasi 6-Menu Fokus

```mermaid
flowchart LR
    subgraph Old["Navigasi Lama (9 Menu Datar)"]
        O1["Ringkasan"]
        O2["Transaksi"]
        O3["Tinjauan"]
        O4["Anggaran"]
        O5["Statistik"]
        O6["Master data"]
        O7["Laporan"]
        O8["Impor Excel"]
        O9["Pengaturan"]
    end

    subgraph New["Arsitektur Baru (6 Menu Fokus & Bebas Overlap)"]
        N1["1. Ringkasan\n(Uang Bebas, Aman/hr, 1 Insight Strip)"]
        N2["2. Transaksi\n(Harian | Kalender | Mingguan | Tinjauan)"]
        N3["3. Perencanaan\n(Anggaran | Tagihan Rutin | Target & Gaji)"]
        N4["4. Wawasan\n(Pola Siklus | Tren 6-12 Bln | Kekayaan Bersih)"]
        N5["5. Dompet & Kategori\n(Dompet, Aset, Opname | Kategori & Kamus)"]
        N6["6. Pengaturan & Data\n(Preferensi & Konektor | Laporan | Impor & Backup)"]
    end

    O1 --> N1
    O2 --> N2
    O3 --> N2
    O4 --> N3
    O5 --> N4
    O6 --> N5
    O7 --> N6
    O8 --> N6
    O9 --> N6
```

### Spesifikasi Tiap Menu & Ergonomi Perangkat
1. **`Ringkasan` (3-Lapis Tenang):**
   - **Lapis 1:** Hero **Uang Bebas Siap Pakai** (`free_liquid_balance`) + pill **`Aman RpX / hari`** (`safe_daily_allowance`) + baris meta tipis klik-cepat (*Kas Likuid · Amplop Target · Tagihan Siklus Ini · Kekayaan Bersih*) + 3 KPI arus kas siklus, didampingi **1 *Smart Insight Strip*** terprioritas dari backend (menggabungkan draf tinjauan / tagihan H-3 / lonjakan kategori terbesar tanpa tumpukan banner).
   - **Lapis 2:** Strip ringkas saldo dompet likuid ber-gaya *flat-clean*.
   - **Lapis 3:** 2 kolom seimbang — *Transaksi Terakhir* (kiri) & *Fokus Siklus Ini* (kanan: pos anggaran kritis + tagihan terdekat).
   - **Aksi Input Tunggal:** Hanya 1 grup tombol utama (`Foto Struk` + `+ Catat Transaksi`) di header desktop (`QuickFab` mengambang dihapus).
2. **`Transaksi`:**
   - Bar atas menyatu: **`Harian` | `Kalender` | `Mingguan` | `Tinjauan (N)`** berdampingan dengan pemilih `< Siklus Bulan >`.
   - Bar pencarian didampingi chip cakupan **`Siklus Ini` | `Semua Waktu`** dan laci `Filter` ringkas.
3. **`Perencanaan` (Mode Baca + Form Modal *On-Demand*):**
   - 3 sub-tab: **`Anggaran`** | **`Tagihan Rutin`** | **`Target & Bagi Gaji`**.
   - Form pembuatan/pengubahan dibuka melalui Modal (`+ Atur Anggaran`, `+ Jadwal Tagihan`, `+ Target`, `Bagi Gaji Otomatis`) agar layar utama bersih untuk memantau progres & aksi 1-klik.
4. **`Wawasan` (Murni Evaluasi & Analitik):**
   - 3 sub-tab: **`Pola Siklus Ini`** (Rasio Tabungan, *Diagnostic Callouts*, Donut Kategori, `category_deltas`, Pola Harian/Mingguan) | **`Tren 6–12 Bulan`** | **`Kekayaan Bersih`** (*Net Worth*). Bebas pengulangan widget Anggaran.
5. **`Dompet & Kategori`:**
   - 2 sub-tab: **`Dompet & Aset`** (*Kas Likuid* lengkap dengan tombol `Opname Saldo` & `Transfer`, terpisah dari *Aset & Investasi* dengan tombol `Update Nilai Pasar`) | **`Kategori & Kamus Merchant`** (hirarki 2 tingkat + aturan *Auto-Learn* `merchant_aliases`).
6. **`Pengaturan & Data`:**
   - 3 sub-tab: **`Preferensi & Konektor`** (Tema, Siklus, Dompet Utama + Status Konektor Otomatis di 1 tempat tunggal) | **`Laporan PDF/CSV`** | **`Impor, Backup & Reset`** (Wizard Impor 3-langkah, Snapshot Terenkripsi, Zona Bahaya).
7. **Navigasi Bawah HP (`BottomNav` 5 Slot 1-Tap):**
   - `Ringkasan` · `Transaksi` · **`[+ Catat]`** · `Perencanaan` · `Wawasan`, ditambah ikon cepat **Dompet** & **Pengaturan/Data** di Topbar kanan atas.

---

## 3. Tahapan Eksekusi Terpadu (`v2.8.0` – `v3.6.0`)

```mermaid
flowchart TD
    V28["Fase 0 — v2.8.0 (Fondasi UI/UX Minimalis & Anti-Overlap)\nShell 6-Menu, BottomNav 1-Tap, deduplikasi /v1/bootstrap,\nwealth_overview + smart_insights, gaya Flat-Clean & pecah file < 400 baris"]
    V29["Fase 1 — v2.9.0 (Quick Wins UX, Amplop Hibrida & Buku Kas)\nPersisten target_date, Sisihkan/Tarik Target + UI Bagi Gaji (/v1/schemes),\nCari Lintas Siklus ('Semua Waktu'), Opname Saldo 2-Mode & fix rate-limit"]
    V30["Fase 2 — v3.0.0 (Tagihan Rutin, Cicilan & Scheduler Ringan)\nTab Tagihan Rutin & Cicilan Ber-Tenor, integrasi ke Aman RpX/hr,\nscheduler asyncio in-process (Pengingat Telegram H-3 & Rekap 21:00)"]
    V31["Fase 3 — v3.1.0 (Otomasi Input Pintar)\nAuto-Learn Kategori + Kamus Merchant, input chat multi-baris Telegram,\nserta PWA Web Share Target ('Share Bukti -> SamSaku' via sw.js + Gemini)"]
    V32["Fase 4 — v3.2.0 (Analitik 6-12 Bulan, Net Worth & Backup Mandiri)\nTab Tren 6-12 Bulan & Proyeksi Kas, Akun Aset + Tab Kekayaan Bersih\n(asset_valuations), serta Backup Terenkripsi 1-Klik & Auto-Backup Telegram"]
    V33["Fase 5 — v3.3.0 (Hardening Keamanan, Restore Atomik & Integritas)\nCookie HttpOnly /v1/auth/session, proteksi WS & edge Caddy/Docker,\nVerify & Restore .samsaku.enc, 9-sheet Excel, rekonsiliasi eksak & Migrasi 0011"]
    V34["Fase 6 — v3.4.0 (PWA Polish, Lazy Bundle, Sandbox & Unit Test)\nLazy @supabase/supabase-js (-238 KB), UI Restore, akurasi edit/filter,\nSW v4, perbaikan kontras/print, paritas demo.ts & 19 unit test frontend di CI"]
    V35["Fase 7 — v3.5.0 (Mobile UX Polish, Input Cepat Lokal & FinPlan Compliance)\nHide Balance Mode (Alt+H), Quick Text Input PWA + Transfer NLP Telegram,\nCustom Numpad + Kalkulator, Donat Top-5 + Tabel, iOS viewportFit & Geser Pos Anggaran"]
    V36["Fase 8 — v3.6.0 (Hybrid Offline Resilience, Safari iOS & App Lock Lokal)\nRead-Cache IndexedDB + Outbox Pending (Idempotency-Key), SW v5,\nPanduan Home Screen Safari iOS & Kunci Layar PIN PBKDF2 + Biometrik WebAuthn"]

    V28 --> V29 --> V30 --> V31 --> V32 --> V33 --> V34 --> V35 --> V36
```

---

### ✅ Fase 0 (`v2.8.0` — Selesai) — Fondasi UI/UX Minimalis, Navigasi 6-Menu & Anti-Overlap
**Fokus:** Menyiapkan rumah antarmuka 6-menu yang tenang, menghapus duplikasi perhitungan/payload antara Frontend dan Backend, serta membersihkan kode/CSS warisan sebelum fitur baru dibangun.

- **Konsolidasi Shell Navigasi:** Merombak `SidebarNav`, `BottomNav` (1-tap 5 slot), dan `Topbar` ke arsitektur **6 menu fokus**, menyatukan antrean tinjauan ke tab `Tinjauan (N)` di `Transaksi`, memindahkan form anggaran/target di `Perencanaan` ke Modal *on-demand*, dan menyatukan `Preferensi & Konektor`, `Laporan`, serta `Impor & Reset` ke `Pengaturan & Data`.
- **Single Source of Truth `/v1/bootstrap` & `summary.py`:**
  - Menghapus duplikasi array `summary.transactions`, `summary.budgets`, dan `summary.accounts` pada respons `/v1/bootstrap` (`GET /v1/summary` tetap utuh).
  - Menambahkan perhitungan terpusat `wealth_overview`, `unbudgeted_categories` (akurat terhadap `splits`), `smart_insights`, dan `category_hints` di backend WIB serta menyamakan bentuk datanya di `web/lib/demo.ts`.
  - Menghapus seluruh rumus *fallback* hitung ulang saldo/sisa hari/kategori di komponen React.
- **Penyegaran Gaya *Flat-Clean* & Modularisasi `< 400` Baris:**
  - Menghapus pola *kotak-dalam-kotak* ber-border berlapis, menyelaraskan warna tema di `web/public/manifest.webmanifest` (`#0f172a` / `#f4f6f9`) dengan `tokens.css`, serta menghapus `SpendingLine.tsx` dan CSS yatim di `components.css` / `pages.css`.
  - Memecah `TransactionsView.tsx` (687 baris) dan `ImporterView.tsx` (656 baris) menjadi sub-komponen fokus masing-masing `< 300` baris.

---

### ✅ Fase 1 (`v2.9.0` — Selesai) — Quick Wins UX, Amplop Hibrida & Akurasi Buku Kas Harian
**Fokus:** Menghidupkan manajemen amplop tabungan utuh, pencarian historis lintas tahun, dan rekonsiliasi saldo dompet di atas shell UI baru.

- **Target & Amplop Tabungan Hibrida (Tab `Perencanaan → Target & Bagi Gaji`):**
  - Migrasi Alembic menambah kolom opsional `target_date DATE` pada `goals` (`GoalIn` diperbarui) beserta kalkulasi saran setoran per siklus di backend.
  - Endpoint `POST /v1/goals/{key}/allocate` & `POST /v1/goals/{key}/release` (`reserves.application_id` nullable) untuk menyisihkan/menarik saldo bebas dompet secara langsung.
  - Modal wizard **Bagi Gaji Otomatis (`/v1/schemes`)** untuk membagi pemasukan ke pos anggaran & target secara persentase/nominal tetap.
- **Pencarian Lintas Siklus (Chip `Transaksi → Semua Waktu`):**
  - Parameter filter `q`, `account_id`, `category_id`, `kind`, `min_amount`, `max_amount`, dan `limit`/`offset` pada `GET /v1/transactions` memanfaatkan index `(owner_id, date)`.
- **Opname Saldo Dompet (`Dompet & Kategori → Opname Saldo`):**
  - Modal rekonsiliasi 2-mode: (1) *Default:* posting **Transaksi Penyesuaian** (`income`/`expense`, `source="reconcile"`) pada siklus aktif; (2) *Opsi kedua:* **Koreksi Saldo Awal (`opening_balance`)** tanpa mengotori statistik pengeluaran bulan berjalan.
- **Perbaikan Hardening Rate-Limit:** Menyelaraskan pemeriksaan prefix `/v1/events/` pada middleware `backend/app/main.py`.

---

### ✅ Fase 2 (`v3.0.0` — Selesai) — Tagihan Rutin, Cicilan Ber-Tenor & Scheduler Ringan
**Fokus:** Memisahkan *kewajiban terjadwal* dari *transaksi lunas* (tanpa kerumitan dompet kartu kredit/paylater negatif) dan menjamin pemicu waktu berjalan mandiri di VPS.

- **Jadwal Tagihan & Cicilan (Tab `Perencanaan → Tagihan Rutin`):**
  - Tabel `recurring_bills` & `recurring_bill_logs` mendukung frekuensi `monthly`/`weekly`/`yearly` serta cicilan tetap ber-tenor (`total_installments`, `paid_installments`, otomatis selesai saat lunas).
  - Default memakai konfirmasi 1-klik (`Tandai Lunas`) dengan toggle opsional `auto_post` per tagihan untuk langganan auto-debit tetap.
- **Integrasi ke `wealth_overview`, `pacing` & `Ringkasan`:**
  - Sisa tagihan siklus aktif yang belum dibayar otomatis mengurangi `free_liquid_balance` dan **`Aman RpX / hari`** (`safe_daily_allowance`), serta muncul pada `smart_insights` & kartu *Fokus Siklus Ini*.
- **In-Process `asyncio` Scheduler (`0 MB` Ekstra Container):**
  - Satu coroutine ringan pada `lifespan` FastAPI (bangun tiap 15 menit, idempoten via PostgreSQL + `lock_owner` singkat) untuk mengirim pengingat Telegram H-3/Hari-H (`[✓ Tandai Lunas]`), mengeksekusi item `auto_post`, menjalankan Rekap Harian 21:00 WIB pada mode HTTPS webhook, dan membersihkan `FileJob` kedaluwarsa.

---

### ✅ Fase 3 (`v3.1.0` — Selesai) — Otomasi Input Pintar (Auto-Learn, Multi-Baris Telegram & Share Target)
**Fokus:** Memangkas ketikan input harian melalui pembelajaran koreksi kategori, chat batch, dan *Share Bukti* langsung dari layar HP.

- **Auto-Learn Kategori & Panel Kamus Merchant (`Dompet & Kategori → Kategori & Kamus`):**
  - Koreksi kategori oleh pemilik di Telegram (`[Ganti Kategori]`), tab `Tinjauan`, maupun simpan struk AI memperbarui `merchants.default_category_id` & `merchant_aliases`.
  - Kamus hasil belajar diprioritaskan oleh `infer_category()` di backend dan dikirim lewat `category_hints` di `/v1/bootstrap` (serta dapat ditinjau/dihapus pemilik di UI).
- **Input Chat Multi-Baris di Telegram:**
  - Satu pesan berisi beberapa baris transaksi (`parkir 5rb\nmakan siang 35k\nkopi 22k bca`) diparse, divalidasi, dan disimpan sekaligus dengan `source_ref` unik `{update_id}:{line_no}` dalam 1 balasan ringkas.
- **PWA Web Share Target (`Share Bukti → SamSaku`):**
  - Deklarasi `share_target` di `web/public/manifest.webmanifest` yang diintersep Service Worker `web/public/sw.js` (kompatibel penuh dengan static export Next.js di Caddy) untuk meneruskan gambar bukti langsung ke `EntryForm` + Gemini Vision (`/v1/receipts/scan`).

---

### ✅ Fase 4 (`v3.2.0` — Selesai) — Analitik Tren 6–12 Bulan, Kekayaan Bersih (*Net Worth*) & Backup Mandiri
**Fokus:** Visibilitas kesehatan finansial jangka panjang, pemisahan investasi dari belanja konsumtif, dan backup mandiri *less-coding*.

- **Analitik Tren & Proyeksi (Tab `Wawasan → Tren 6–12 Bulan`):**
  - Endpoint `GET /v1/analytics/trends?cycles=12` berbasis 1 batch query `GROUP BY` terindeks (bebas N+1 & bebas lock) untuk merender grafik SVG ringan Pemasukan, Pengeluaran, Rasio Tabungan (`%`), tren kategori, dan proyeksi saldo akhir siklus.
- **Akun Aset/Investasi & *Net Worth* (Tab `Wawasan → Kekayaan Bersih` & `Dompet & Kategori → Aset`):**
  - Klasifikasi tegas **Kas Likuid** (`wallet`, `bank`, `cash`) vs **Aset Investasi** (`investment`, `gold`, `deposit`, `asset`).
  - Penempatan dana ke investasi dicatat sebagai **`transfer`** agar rasio tabungan tidak rusak, sementara perubahan nilai pasar (*mark-to-market*) dicatat lewat tabel `asset_valuations` sehingga grafik *Net Worth* akurat tanpa mengotori laporan Pemasukan/Pengeluaran bulanan.
- **Backup Terenkripsi Mandiri (Tab `Pengaturan & Data → Impor, Backup & Reset`):**
  - Unduh 1-klik **Snapshot Buku Kas Terenkripsi** (AES-256) dan **Arsip Buku Kas Lengkap (`.xlsx`)** langsung dari browser tanpa SSH ke VPS.
  - Pengiriman cadangan terenkripsi terjadwal ke chat pribadi Telegram pemilik melalui scheduler `asyncio` + peringatan kesehatan bila konektor pasif.

---

### ✅ Fase 5 (`v3.3.0` — Selesai) — Hardening Keamanan, Pemulihan Backup Atomik & Integritas Buku Kas
**Fokus:** Menutup seluruh celah keamanan/integritas dari audit produksi `v3.2.0` tanpa menambah container baru.

- **Sesi Cookie `HttpOnly` & Pertahanan Edge:** Endpoint `/v1/auth/session`, rate-limit & Origin ketat pada `/v1/ws`, IPv6 `/64` + trusted XFF, HSTS/CSP ketat & cap body `16MB` di `ops/Caddyfile`, serta rotasi log Docker + `shm_size: 128m` di `compose.prod.yaml`.
- **Verifikasi & Pemulihan `.samsaku.enc` + Excel 9-Sheet:** Endpoint `/v1/backups/verify`, `/v1/backups/restore` (topologi FK atomik, wajib `"PULIHKAN DATA"`), CLI `ops/restore_snapshot.py`, serta arsip Excel 9-sheet streaming (`Rincian_Split`, `Kamus_Merchant`).
- **Integritas Ledger, SQL O(1), Telegram/OCR & Migrasi `0011`:** Rekonsiliasi eksak `Reserve.remaining`, penyelarasan `/v1/summary` ↔ `/v1/bootstrap`, idempotensi `expected_due_date` tagihan rutin, modularisasi `telegram_api.py`/`telegram_callbacks.py`/`telegram.py` anti-*retry storm*, pemulihan *lease* OCR macet, dan Migrasi `0011_performance_indexes_v33.py`.

---

### ✅ Fase 6 (`v3.4.0` — Selesai) — PWA Polish, Lazy Bundle, Paritas Sandbox & Unit Test Frontend
**Fokus:** Memangkas beban bundle awal PWA, memoles akurasi form/aksesibilitas/CSS, dan mengunci kualitas frontend melalui unit test otomatis di CI.

- **Lazy Supabase & UI Pemulihan Backup:** Dynamic import `@supabase/supabase-js` (menghemat `~238 KB` raw / `~62 KB` gzip di muatan awal), `BackupRestoreSection.tsx`, dan penghilangan *double fetch* `/v1/bootstrap` serta WS reconnect storm.
- **Akurasi Form, PWA SW v4 & Paritas Sandbox:** Perbaikan edit split/saldo, filter kategori induk, konfirmasi hapus permanen, kontras dark mode/print, `sw.js` (`samsaku-public-v4`), perbaikan rute & tie-break valuasi `demo.ts`, serta **19 unit test frontend** (`web/tests/`) di CI.

---

### ✅ Fase 7 (`v3.5.0` — Selesai) — Mobile UX Polish, Input Cepat Lokal, Hide Mode & FinPlan Compliance
**Fokus:** Menyempurnakan ergonomi harian mobile/desktop berdasarkan riset UX PWA keuangan pribadi tanpa menambah beban RAM VPS maupun migrasi DB.

- **Sembunyikan Saldo Dompet (`usePrivacy.tsx`, `privacy.ts`, `Money.tsx`):** Kontrak semantik `MoneyScope` (`"balance"` vs `"activity"`) dengan tombol mata inline `BalancePrivacyToggle` (di Hero Ringkasan, header Dompet & Aset, dan kartu Total Kekayaan Bersih + shortcut `Alt+H`) yang menyamarkan khusus saldo dompet/aset, total kas/kekayaan bersih, proyeksi kas akhir siklus, dan sisa saldo dompet di form transaksi menjadi `Rp ••••••`, sementara transaksi, arus kas, anggaran, tagihan, target, grafik, dan laporan tetap tampil normal.
- **Input Cepat Lokal PWA & Transfer NLP Telegram (`quickParse.ts`, `EntryQuickTextBar.tsx`, `intake.py`, `calculations.py`):** Pengurai kalimat lokal 0 ms untuk pengeluaran, pemasukan, dan transfer (`"kopi 35k gopay"`, `"tf 500rb dari bca ke gopay admin 2500"`, `"1,5jt"`), sekaligus menghadirkan dukungan auto-save transfer & shorthand desimal eksak pada Bot Telegram.
- **Custom Numpad + Kalkulator Mobile (`calculator.ts`, `EntryNumpad.tsx`, `useEntryCalculator.ts`):** Papan angka satu tangan 4×4 (`+`, `−`, `000`, `=`) yang aktif otomatis di perangkat mobile/touch (`inputMode="none"`) dan tersedia sebagai kalkulator opsional di desktop.
- **FinPlan Polish, iOS Safari & *Roll with the Punches* (`layout.tsx`, `DonutChart.tsx`, `BudgetTransferModal.tsx`, `POST /v1/budgets/transfer`):** `viewportFit: "cover"` + `appleWebApp` iOS, Donat Top-5 + `"Lainnya"` dapat diperluas + toggle Tabel, skala font Hero dinamis untuk nominal panjang, kontras badge `#b45309`, stempel waktu kesegaran sinkronisasi, `EmptyState` suportif, nada *guilt-free* `smart_insights`, serta endpoint atomik & UI **Geser Dana Antar-Pos Anggaran**.

---

### ✅ Fase 8 (`v3.6.0` — Selesai) — Hybrid Offline Resilience, Panduan Safari iOS & App Lock Lokal
**Fokus:** Menghadirkan ketahanan offline praktis (*read-cache* & antrean tulis `Pending` tanpa memecah arsitektur multi-kanal server), mitigasi kebijakan 7 hari Safari iOS, dan kunci layar privasi lokal tanpa risiko kehilangan data.

- **Read-Cache IndexedDB & Offline Write Outbox `Pending` (`offlineDb.ts`, `offlineMerge.ts`, `useLedgerData.ts`, `useOfflineOutbox.ts`, `EntryForm.tsx`, `AppStatusBanners.tsx`, `sw.js`):** Snapshot `/v1/bootstrap` per siklus tersimpan di IndexedDB (`samsaku-offline-v1`) untuk *warm-start* & mode baca offline (otomatis bersih pada logout/sesi tak valid). Transaksi baru saat sinyal putus masuk ke antrean `Pending` (tampil ber-lencana di `TxList` & modal detail) dan dikirim ulang berurutan di *foreground* (`online` / `visibilitychange` / tombol manual, aman Safari iOS) memakai `Idempotency-Key` bebas duplikasi. Service Worker dinaikkan ke `samsaku-public-v5`.
- **Panduan Home Screen Safari iOS & Transparansi Platform (`pwaDetect.ts`, `AppStatusBanners.tsx`, `AppLockSection.tsx`):** Deteksi akurat tab Safari iOS/iPadOS (termasuk UA desktop iPad + `maxTouchPoints > 1`) dengan banner panduan `Share → Add to Home Screen` (dismiss 14 hari) untuk melindungi kuota penyimpanan lokal dari pembersihan otomatis Safari 7 hari, plus informasi transparan perbedaan dukungan PWA Android vs iOS di Pengaturan.
- **Kunci Layar Lokal (App Lock) (`appLock.ts`, `webauthnLock.ts`, `useAppLock.ts`, `AppLockOverlay.tsx`, `AppLockSection.tsx`):** PIN 4/6 digit `PBKDF2-HMAC-SHA256` 100.000 iterasi + salt acak 16 byte, *cooldown* 30 detik setelah 5 gagal, kunci otomatis saat ke latar belakang (`0`/`1`/`5`/`15` menit), tombol cepat kunci di Topbar, opsional biometrik lokal WebAuthn, serta tombol aman `"Lupa PIN? Keluar & Reset PIN"` (murni lapisan UI, **0% risiko hilang data**).

---

## 4. Ringkasan Dampak Skema Database & Anggaran RAM VPS

| Fase | Perubahan Skema Alembic | Tambahan Beban RAM VPS |
| --- | --- | --- |
| **Fase 0 (`v2.8.0`)** | Tidak ada perubahan tabel (murni optimasi payload `/v1/bootstrap`, agregasi backend, & perombakan UI/CSS) | **Lebih hemat** (payload JSON `/v1/bootstrap` & ukuran CSS berkurang) |
| **Fase 1 (`v2.9.0`)** | `goals.target_date` (`DATE`, nullable) & `reserves.application_id` nullable untuk alokasi langsung | **0 MB** |
| **Fase 2 (`v3.0.0`)** | Tabel `recurring_bills` & `recurring_bill_logs` (+ RLS PostgreSQL & `CHECK` constraint) | **< 2 MB** (1 coroutine `asyncio` di proses `api`) |
| **Fase 3 (`v3.1.0`)** | `merchants.default_category_id` (`VARCHAR(36)`, FK `categories.id`) | **0 MB** (Share Target di Service Worker klien) |
| **Fase 4 (`v3.2.0`)** | Tabel `asset_valuations` + composite index `(owner_id, account_id, valued_at)` | **< 5 MB** saat streaming kompresi backup |
| **Fase 5 (`v3.3.0`)** | Migrasi `0011`: hapus index duplikat `ix_recurring_bill_logs_owner_bill_due`, tambah `ix_transaction_allocations_owner_cat` | **Lebih hemat** (streaming Excel `yield_per(500)`, SQL `GROUP BY`, OOMKill PDF terdeteksi dini) |
| **Fase 6 (`v3.4.0`)** | Tidak ada perubahan skema DB | **0 MB** (bundle PWA awal `−238 KB` / `−62 KB gzip`) |
| **Fase 7 (`v3.5.0`)** | Tidak ada perubahan skema DB (`POST /v1/budgets/transfer` atomik pada tabel `budgets` yang ada) | **0 MB** (parser teks cepat, kalkulator & Hide Mode 100% lokal di klien) |
| **Fase 8 (`v3.6.0`)** | Tidak ada perubahan skema DB (memanfaatkan `Idempotency-Key` pada `POST /v1/transactions`) | **0 MB** (IndexedDB, outbox foreground & App Lock PBKDF2/WebAuthn 100% di klien) |
