# Spesifikasi Produk SamSaku (Living Spec)

> **Status Dokumen:** Sumber kebenaran tunggal (*Single Source of Truth*) untuk aturan bisnis dan kapabilitas aplikasi SamSaku. Dokumen ini dijaga tetap sinkron dengan kode sesuai aturan di [AGENTS.md](AGENTS.md).

SamSaku adalah aplikasi pencatatan keuangan pribadi satu pemilik (*single-owner*) dalam mata uang Rupiah (IDR). Pemilik mengakses PWA yang sama di HP, tablet, dan desktop, sementara konektor Gmail, Telegram, dan APK Android meneruskan bukti transaksi ke API yang sama.

---

## 1. Aturan Pembukuan (Core Ledger)

- **Rupiah bulat eksak:** Semua nominal disimpan sebagai integer (`BigInteger`) dalam Rupiah bulat tanpa floating-point rounding.
- **Zona waktu laporan:** Seluruh perhitungan batas hari, siklus bulanan, dan tampilan tanggal menggunakan `Asia/Jakarta` (WIB).
- **Double-entry saldo & alokasi kategori terpisah:**
  - Setiap transaksi membuat satu atau lebih baris perubahan saldo (`account_entries`) dan rincian pelaporan (`transaction_allocations` / `splits`).
  - Transaksi `income` dan `expense` mendukung satu kategori atau *split* beberapa kategori (jumlah rincian wajib sama dengan nominal transaksi).
  - **Transfer:** Transfer `Rp100.000` dengan biaya admin `Rp1.000` menghasilkan mutasi asal `-Rp101.000` dan tujuan `+Rp100.000`; pengeluaran laporan hanya mencatat biaya admin `Rp1.000`.
  - **Refund:** Harus merujuk transaksi pengeluaran asal pada/sebelum tanggal refund, tidak boleh melebihi sisa pengeluaran kategori asal, dan menurunkan pengeluaran pada periode tanggal refund.
- **Saldo pembuka (*opening balance anchor*):**
  - Berlaku mulai awal `opening_date` per dompet.
  - Transaksi sebelum `opening_date` tetap tercatat di riwayat & laporan historis (ditandai `partial_history: true`), tetapi saldo berjalan dompet hanya menjumlahkan mutasi pada dan setelah `opening_date`.
- **Hapus dompet & kategori secara aman:**
  - Menghapus dompet yang masih memiliki transaksi mewajibkan pilihan: pindahkan seluruh transaksi ke dompet lain (`transfer_to`) atau hapus berantai (`cascade=true`).
  - Menghapus kategori mendukung pengalihan transaksi/subkategori ke kategori pengganti (`transfer_to`) atau menjadi *Belum dikategorikan*.
- **Opname / Rekonsiliasi Saldo Dompet 2-Mode (`POST /v1/accounts/{key}/reconcile`):**
  - Mendukung penyesuaian saldo dompet terhadap saldo aktual dunia nyata dalam 2 mode eksplisit: (1) **Transaksi Penyesuaian** (*default*, mem-posting `income`/`expense` dengan `source="reconcile"` sebesar selisih pada siklus aktif agar jujur & bisa di-undo) atau (2) **Koreksi Saldo Awal** (memperbarui `opening_balance` tanpa masuk laporan pengeluaran/anggaran bulan berjalan, sekaligus dapat menetapkan jangkar saldo awal untuk dompet baru).

---

## 2. Siklus Waktu, Anggaran & Pengaturan

- **Siklus bulanan fleksibel (`monthly_start_day` 1–31):**
  - Default tanggal 1 (kalender normal).
  - Mendukung siklus gajian (misalnya tanggal 25/26). Jika `monthly_start_day >= 15`, nama bulan siklus mengikuti bulan berakhirnya periode (contoh: `26 Sep – 25 Okt 2026` dilabeli Oktober 2026).
- **Awal pekan (`weekly_start_day` 0–6):** Mengatur hari pertama pada tampilan kalender transaksi, rekap mingguan, dan grafik pola harian.
- **Dompet utama (`default_account_id`):** Dipilih otomatis saat mencatat transaksi baru maupun memproses foto struk dari Telegram.
- **Anggaran bulanan per kategori (`budgets`) & Cycle Pacing:**
  - Ditetapkan pada kategori pengeluaran. Jika anggaran dipasang pada kategori induk, realisasi otomatis menjumlahkan pengeluaran kategori induk beserta seluruh subkategorinya.
  - Status otomatis menggunakan aritmetika integer eksak: `safe` (`spent * 5 < amount * 4`), `warning` (`80%–100%`), `over` (`>100%`), lengkap dengan perhitungan *cycle pacing* (`% anggaran terpakai` vs `% waktu siklus berjalan`), *safe daily allowance* (mengacu sisa anggaran dikurangi sisa tagihan rutin siklus aktif `unpaid_bills_cycle`, atau arus kas bersih dikurangi `unpaid_bills_cycle` bila anggaran belum dibuat), dan peringatan proaktif (`budget_alerts`) di Dashboard, Anggaran, dan balasan Telegram.
- **Tagihan Rutin & Cicilan Tetap Ber-Tenor (`recurring_bills`, `recurring_bill_logs`):**
  - Memisahkan kewajiban terjadwal (`bill` berfrekuensi `monthly`/`weekly`/`yearly` dan `installment` cicilan tetap ber-tenor `total_installments`/`paid_installments`, tanpa kerumitan dompet kredit/paylater negatif) dari transaksi terkonfirmasi.
  - Default memakai konfirmasi 1-klik (`POST /v1/recurring-bills/{key}/pay` yang mem-posting transaksi pengeluaran `source="recurring"` secara idempoten per `(bill_id, due_date)` dan memajukan `next_due_date`, atau otomatis menutup cicilan `active=False` saat `paid_installments == total_installments`), `POST /v1/recurring-bills/{key}/skip` untuk melewati 1 periode tanpa mencatat transaksi, serta toggle opsional `auto_post` per jadwal untuk langganan auto-debit tetap.
  - Sisa tagihan aktif dalam siklus berjalan (`unpaid_bills_cycle`) otomatis mengurangi `wealth_overview.free_liquid_balance` dan `pacing.safe_daily_allowance` (invarian saat tagihan dibayar), serta tampil pada `smart_insights`, kartu *Fokus Siklus Ini* di Ringkasan, dan tab **Perencanaan → Tagihan Rutin**.
- **In-Process `asyncio` Scheduler (`services/scheduler.py`, `0 MB` ekstra container):**
  - Satu coroutine ringan pada `lifespan` FastAPI (default tiap 15 menit via `SAMSAKU_SCHEDULER_INTERVAL_SECONDS`, nonaktif pada `SAMSAKU_ENV=test` atau `SAMSAKU_SCHEDULER_ENABLED=0`) yang idempoten dengan `lock_owner` singkat tanpa menahan lock saat panggilan HTTP: mengeksekusi jadwal `auto_post` jatuh tempo, mengirim pengingat Telegram H-N / Hari-H lengkap tombol inline 1-klik (`[✓ Tandai Lunas]` `bpay|...` & `[Lewati]` `bskip|...`), menjalankan Rekap Harian 21:00 WIB bahkan pada mode HTTPS webhook (tanpa cron eksternal), dan membersihkan `FileJob` kedaluwarsa.
- **Perbandingan kategori lintas siklus (`category_deltas`):**
  - Menghitung perubahan pengeluaran bersih per kategori antara siklus aktif dan siklus sebelumnya dalam batch query yang sama tanpa query N+1.
- **Analitik Tren 6–12 Siklus & Proyeksi Arus Kas (`GET /v1/analytics/trends`):**
  - Menghitung tren Pemasukan, Pengeluaran, Arus Kas Bersih, Rasio Tabungan (`%`), 5 kategori pengeluaran terbesar, riwayat Kekayaan Bersih, dan proyeksi akhir siklus aktif (menggabungkan laju belanja harian + sisa `unpaid_bills_cycle`) berbasis 1 batch query `GROUP BY` terindeks (bebas N+1 & bebas lock).
- **Akun Aset/Investasi & Valuasi *Mark-to-Market* (`asset_valuations`, `/v1/accounts/{key}/valuations`):**
  - Memisahkan tegas **Kas Likuid** (`bank`, `ewallet`, `cash`, `wallet`) dari **Aset & Investasi** (`investment`, `gold`, `deposit`, `asset`).
  - Penempatan dana ke akun investasi dicatat sebagai **`transfer`** agar rasio tabungan tidak terdistorsi, sedangkan perubahan nilai pasar dicatat melalui `asset_valuations` (*mark-to-market*) yang memperbarui `market_value`, `unrealized_gain`, `wealth_overview.asset_balance`, dan `wealth_overview.net_worth` (otomatis menjumlahkan mutasi transfer pasca-valuasi) tanpa mengotori laporan Pemasukan/Pengeluaran bulanan.
- **Backup Terenkripsi Mandiri & Pantauan Kesehatan Konektor (`/v1/backups/encrypted`, `/v1/backups/workbook`):**
  - Pemilik dapat mengunduh **Snapshot Buku Kas Terenkripsi** (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`, file `.samsaku.enc`) dan **Arsip Excel Lengkap 7-Sheet** (`.xlsx` mode `write_only` anti *formula injection*) langsung dari browser tanpa SSH ke VPS.
  - Scheduler `asyncio` mendukung pengiriman cadangan terenkripsi terjadwal ke chat pribadi Telegram (`SAMSAKU_TELEGRAM_BACKUP_ENABLED=1`, `SAMSAKU_BACKUP_PASSPHRASE`, `SAMSAKU_TELEGRAM_BACKUP_DAYS`) serta pengingat kesehatan mingguan bila konektor aktif `bca`/`gopay` pasif melebihi `SAMSAKU_CONNECTOR_STALE_DAYS`.
- **Idempotensi & konsistensi replay:**
  - `POST /v1/transactions` mendukung header `Idempotency-Key` (sebagai cadangan `source_ref`) dan menekan siaran WebSocket ganda pada retry identik.
  - Replay dengan payload berbeda pada `/v1/transactions`, `/v1/reviews/{key}/resolve`, `/v1/imports/{job_id}/commit`, dan `/v1/receipts/{job_id}/confirm` ditolak dengan `409 Conflict`.

---

## 3. Bukti Otomatis, Scan Struk AI, Impor Excel & Alokasi Pos

- **Konektor bukti (`bca`, `gopay`, `telegram`):**
  - Gmail Apps Script (`connectors/gmail/`) meneruskan bukti email BCA ke `POST /v1/events/bca`.
  - APK Android (`android/`) meneruskan notifikasi GoPay/Gojek ke `POST /v1/events/gopay`.
  - Bot Telegram (`POST /v1/webhooks/telegram` atau long-polling jika `SAMSAKU_TELEGRAM_POLL=1` tanpa webhook HTTPS) langsung menyimpan otomatis (*instant auto-save*) catatan teks (`kopi 35k`, `gaji 8jt bca`), **pesan batch multi-baris** (`parkir 5rb\nmakan siang 35k\nkopi 22k bca` disimpan sekaligus dengan `source_ref` unik `{update_id}:{line_no}` dalam 1 balasan ringkas), maupun foto struk/bukti transfer ketika nominal dan dompet jelas (fallback ke `default_account_id` untuk non-transfer) serta bebas kandidat duplikat.
  - **Auto-Learn Kategori & Kamus Merchant (`merchants.default_category_id`, `merchant_aliases`, `/v1/merchants`):** Koreksi kategori pemilik melalui tombol Telegram `[Ganti Kategori]`, resolusi tab `Tinjauan`, konfirmasi/simpan struk AI (`learn_merchant`), maupun ubah kategori transaksi otomatis memperbarui `merchants.default_category_id` & `merchant_aliases`. Kamus hasil belajar diprioritaskan pertama pada `infer_category()`, scan struk AI, dan `category_hints` (`source="learned"`) di `/v1/bootstrap`, serta dapat ditinjau, ditambah, diubah, atau dihapus pada **Dompet & Kategori → Kategori & Kamus**.
  - Balasan Telegram langsung menampilkan ringkasan transaksi, **sisa anggaran kategori** (bila beranggaran), dan **saldo dompet terbaru**, disertai tombol inline 1-klik (`Ganti Kategori`, `Ganti Dompet`, `Hapus`). Bukti ambigu, dompet belum jelas, atau kandidat duplikat masuk ke antrean **Perlu ditinjau** (`/v1/reviews`) dengan alasan eksplisit.
  - Mendukung rekap harian opsional pukul **21:00 WIB (`Asia/Jakarta`)** yang idempoten (maksimal 1x/hari) saat `SAMSAKU_TELEGRAM_DAILY_RECAP=1`.
  - Deteksi duplikat ketat lintas kanal menolak pengulangan `update_id` Telegram, pengulangan `digest` SHA-256 foto struk, `source_ref` penyedia yang sama, serta kandidat transaksi sama-hari/nominal/dompet.
  - Data sensitif (nomor rekening/kartu, OTP, PIN, password) disamarkan otomatis sebelum disimpan (`redact`).
  - Pencatatan otomatis memerlukan template parser terverifikasi (`verified: true`), referensi penyedia, dan tanggal valid; bukti ambigu masuk antrean **Perlu ditinjau** (`/v1/reviews`).
- **Scan struk & bukti transfer berbasis Gemini Vision AI:**
  - Endpoint `POST /v1/receipts/scan` (auto-fill form lintas tab) dan `POST /v1/receipts/{job_id}/process` (termasuk bot Telegram) menggunakan **Gemini Vision API** (default model `gemini-3.5-flash-lite`, dapat diatur via `GEMINI_MODEL`).
  - Mengekstrak **jenis transaksi** (QRIS, Transfer ke BCA, BI-FAST, BCA Virtual Account, dll.), **berita/catatan**, nominal pokok, biaya admin, total bayar, serta nomor rekening asal & tujuan. Klasifikasi kategori memprioritaskan **Berita → Penerima/Merchant → Jenis Transaksi → histori transaksi** (mendukung kategori pengeluaran maupun pemasukan).
  - Setiap dompet dapat menyimpan `account_number` opsional (disarankan nomor rekening penuh 10 digit untuk BCA agar cocok dengan format tersamarkan di tengah myBCA seperti `883 - 2** - **41`, atau nomor HP untuk e-wallet; tidak unik agar 1 nomor HP bisa dipakai bersama oleh beberapa e-wallet). Pencocokan nomor rekening dilakukan murni di backend (*exact*, *wildcard pattern match* untuk nomor tersamarkan tengah/depan, *suffix match*, serta penyedia/prefix BCA VA seperti `70001` GoPay, `39358` OVO, `3901` DANA, `122` ShopeePay) tanpa mengirim nomor rekening pemilik ke API AI, serta mengabaikan `Merchant PAN`, `Customer PAN`, dan `Pengakuisisi` pada bukti QRIS:
    - Sumber = dompet sendiri & Tujuan = dompet sendiri → otomatis `transfer` (memisahkan `amount` & `fee` biaya admin).
    - Sumber = rekening orang lain & Tujuan = dompet sendiri → otomatis `income`.
    - Sumber = dompet sendiri & Tujuan = rekening/merchant lain → `expense` dengan total bayar (`nominal + biaya admin`).
    - Nomor rekening mentah disamarkan (`****7890`) di `source_events` dan tampil tersamarkan (`•••• 7890`) di kartu dompet PWA.
  - OCR lokal Tesseract **sengaja tidak dipasang** agar ukuran Docker image kecil dan VPS murah aman dari lonjakan RAM.
- **Impor Excel (`.xlsx`):**
  - Menyediakan template unduhan untuk `masters` dan `transactions`, pemetaan kolom fleksibel (dapat disimpan ulang), pratinjau tanpa mengubah buku kas (savepoint rollback), deteksi duplikat & transaksi mirip (termasuk *fingerprint* isi baris untuk baris tanpa referensi agar edit 1 sel tetap menjaga deduplikasi baris lain, serta pencocokan refund lintas dompet via `original_ref`), pembatasan dekompresi stream ZIP anti *zip-bomb*, publikasi atomik dalam satu transaksi database, dan pembersihan objek `FILE_STORAGE_BUCKET` saat `reset_owner_data`.
- **Alokasi pos & target hibrida (`schemes`, `goals`, `reserves`):**
  - Mendukung `target_date` persisten di tabel `goals`, perhitungan backend `monthly_suggestion` & rincian `allocations` per dompet, aksi langsung **Sisihkan / Tarik Dana** dari saldo bebas dompet (`POST /v1/goals/{key}/allocate` & `/release` melalui `Reserve` langsung tanpa wajib skema), `PATCH /v1/goals/{key}`, `DELETE /v1/goals/{key}` (menghapus cadangan langsung agar saldo kembali bebas, sekaligus melepas `goal_id = NULL` secara aman pada cadangan asal skema), serta wizard UI **Bagi Gaji Otomatis** (`/v1/schemes`, termasuk `DELETE /v1/schemes/{key}` untuk skema yang belum diterapkan).

---

## 4. Antarmuka Pengguna (PWA) & Sinkronisasi Realtime

- **Arsitektur Informasi 6-Menu Fokus & Kebenaran Tunggal Backend:**
  - Seluruh metrik agregat (`wealth_overview`, `unbudgeted_categories` yang akurat terhadap `splits`, `smart_insights`, `pacing` berbasis `Asia/Jakarta`, serta `category_hints`) dihitung 1x di backend dan disajikan oleh PWA tanpa rumus *fallback* duplikat. Respons `GET /v1/bootstrap` memangkas salinan kembar `summary.transactions`, `summary.budgets`, dan `summary.accounts` (disimpan sekali di root, sementara `GET /v1/summary` tetap utuh).
  - Navigasi dirampingkan menjadi **6 menu utama** di Sidebar (`Ringkasan`, `Transaksi`, `Perencanaan`, `Wawasan`, `Dompet & Kategori`, `Pengaturan & Data`), dengan **BottomNav 1-tap 5 slot** di mobile (`Ringkasan · Transaksi · [+ Catat] · Rencana · Wawasan`) serta ikon cepat `Dompet` & `Pengaturan` di Topbar dan **1 grup tombol aksi input utama** di desktop (tanpa FAB ganda).
  1. **Ringkasan (`home`):** Hierarki 3-lapis *flat-clean*: (1) **1 *Smart Insight Strip* tunggal** terprioritas dari backend (menggabungkan draf tinjauan 1-klik, peringatan anggaran, atau lonjakan kategori tanpa tumpukan multi-banner) + kartu Hero **Uang Bebas Siap Pakai** / **Kas Likuid** beserta tautan meta (*Kas Likuid · Amplop Target · Kekayaan Bersih*), *safe daily allowance* & *pacing* siklus, dan 3 KPI arus kas, (2) strip ringkas dompet likuid, serta (3) dua kolom seimbang berisi Transaksi Terakhir dan Fokus Anggaran / Pos Pengeluaran Terbesar.
  2. **Input Cepat (`EntryForm` & submodul terfokus):** Dimodularisasi (`EntryHeaderControls`, `EntryAmountBox`, `EntryStandardFields`, `EntryTransferFields`, `EntryAdvancedSection`, `EntryFormFooter`, `entryPayload`, `useReceiptAutoFill`, masing-masing `< 400` baris); mode cepat 1-layar dengan nominal besar auto-fokus (preset & pengali `.000`), tanggal cepat (`Hari ini` / `Kemarin` / pilih tanggal) + tombol ringkas Scan Struk AI, `CategoryPicker` pintar, dompet utama terpilih otomatis dengan estimasi sisa saldo, catatan singkat dengan saran kategori berbasis `category_hints` backend, opsi lanjutan terlipat (Split kategori & Refund), serta footer *sticky* dengan tombol **Simpan & Lagi** untuk input beruntun.
  3. **Transaksi (`transactions`):** Dimodularisasi ke `TransactionsToolbar`, `DailyLedgerView`, `CalendarLedgerView`, `WeeklyLedgerView` (`< 380` baris); 4 tab terpadu (**Harian**, **Kalender**, **Mingguan**, dan tab kontekstual **Tinjauan (N)** untuk draf bukti 1-klik tanpa banner kembar) menyatu dengan pemilih siklus (`< Bulan >` + `Hari Ini`) tanpa mereset mode tampilan saat berpindah bulan maupun *silent refresh*, chip cakupan pencarian **`Siklus Ini` | `Semua Waktu`** (memanggil `GET /v1/transactions` terindeks lintas bulan/tahun dengan filter kata kunci, dompet, jenis, kategori termasuk subkategori/`splits`, rentang nominal `min_amount`/`max_amount`, dan paginasi `limit`/`offset`), serta rekap 1 baris. Total pengeluaran di Kalender dan Grafik Statistik menghitung nilai bersih termasuk refund dan biaya admin transfer agar konsisten dengan `summary.expense`.
  4. **Perencanaan (`budgets`):** 3 sub-tab berorientasi ke depan (**Anggaran**, **Tagihan Rutin**, **Target & Gaji**) dengan **mode baca bersih + form Modal *on-demand*** (`BudgetFormModal`, `BillsPanel`, `BillFormModal`, `BillPayModal`, `GoalActionModal`, `SchemeWizardModal`, dan modal `GoalsPanel`), menampilkan hero *pacing* siklus (termasuk pemotongan sisa tagihan siklus), progres kategori *flat-clean*, `unbudgeted_categories` akurat terhadap `splits`, manajemen tagihan rutin & cicilan ber-tenor 1-klik Lunas / Lewati / Auto-post, amplop target dengan `target_date` + saran setoran bulanan + aksi 1-klik `Sisihkan`/`Tarik`, serta wizard `Bagi Gaji Otomatis`.
  5. **Wawasan (`stats`):** 3 sub-tab murni analitik (**Pola Siklus Ini**, **Tren 6–12 Bulan**, **Kekayaan Bersih**) bebas duplikasi widget Anggaran; menampilkan KPI rasio tabungan, sorotan *diagnostic insights*, grafik donat interaktif (pengeluaran & pemasukan), perbandingan siklus lalu beserta `category_deltas`, pola pengeluaran per hari, grafik arus kas harian/mingguan (`CashflowChartCard`), grafik SVG tren arus kas 6–12 siklus + proyeksi akhir siklus (`TrendsPanel`), serta komposisi Kas Likuid vs Aset Investasi lengkap pembaruan nilai pasar *mark-to-market* (`NetWorthPanel` & `ValuationModal`).
  6. **Dompet & Kategori (`masters`):** 2 sub-tab (**Dompet & Aset** dan **Kategori & Kamus**) untuk mengelola dompet likuid maupun akun aset/investasi (`investment`, `gold`, `deposit`, `asset`, beserta info saldo bebas vs amplop, imbal hasil aset, dan tombol **Opname Saldo** 2-mode via `ReconcileAccountModal`), kategori 2-tingkat (induk/subkategori/arsip), serta **Kamus Merchant (Auto-Learn)** (`MerchantRulesPanel`).
  7. **Pengaturan & Data (`settings`):** 3 sub-tab utilitas satu pintu: (**Preferensi & Konektor**) untuk Tema Terang/Gelap, siklus bulanan, awal pekan, dompet utama, dan **Status Konektor Otomatis** lengkap indikator kesehatan (`Aktif` / `Pasif >7 hr`); (**Laporan PDF/CSV**) untuk pratinjau laporan siklus/rentang khusus, unduh CSV anti *formula injection* (`web/lib/csv.ts`), dan PDF WeasyPrint subprocess terisolasi; serta (**Impor & Data**) yang menggabungkan kartu **Backup Mandiri** (`BackupCard` AES-256 & Excel 7-sheet), wizard Impor Excel modular (`ImporterView`, `ImportMappingCard`, `ImportPreviewCard` `< 350` baris), reset Sandbox, dan **Zona Bahaya** (`POST /v1/data/reset`).
- **PWA Web Share Target (`Share Bukti → SamSaku`):** `web/public/manifest.webmanifest` mendeklarasikan `share_target` (`POST /?share-target=1`, `multipart/form-data`) yang diintersep Service Worker `web/public/sw.js` (`samsaku-public-v3`) ke Cache Storage lokal (`samsaku-share-v1`), lalu langsung membuka `EntryForm` + auto-scan Gemini Vision (`/v1/receipts/scan`) tanpa container tambahan dan kompatibel penuh dengan static export Next.js di Caddy.
- **Mode Sandbox Interaktif:** Saat belum login ke server, pengguna dapat menjelajahi seluruh fitur dengan data contoh di `localStorage` (kode `demo.ts` di-load dinamis hanya saat belum login dan menghasilkan kontrak JSON `/v1/bootstrap` yang identik dengan backend).
- **Sinkronisasi Realtime (`WS /v1/ws`) & Cache Service Worker (`sw.js`):**
  - Mutasi dari perangkat lain, Telegram, Gmail, atau Android langsung mengirim event `sync` ke browser aktif untuk melakukan *silent refresh* *in-place* tanpa mereset tampilan Kalender atau filter aktif.
  - Koneksi WebSocket membatasi maksimum koneksi per pemilik & global serta memvalidasi `Origin` saat `CORS_ORIGINS` eksplisit, memakai *jittered exponential backoff* di klien, dan otomatis menjalankan rekonsiliasi `/v1/bootstrap` saat tersambung ulang maupun saat peramban kembali `online`.
  - Service Worker (`samsaku-public-v3`) langsung mengambil alih kontrol klien (`skipWaiting` / `clients.claim`), menghapus cache lama, menangani *Web Share Target* gambar struk, dan memakai strategi *network-first* untuk navigasi HTML agar bundle statis terbaru selalu tersaji pasca deploy VPS.

---

## 5. Keamanan & Arsitektur VPS Murah

- **Autentikasi & CORS:** Mendukung Supabase JWT (`ES256`/`RS256` dikunci ke `OWNER_ID`) maupun token self-hosted (`SAMSAKU_DEV_TOKEN`). Di `SAMSAKU_ENV=production`, `CORS_ORIGINS` wajib diisi secara eksplisit tanpa wildcard `*`.
- **Pertahanan Edge (`ops/Caddyfile` & `rate_limit.py`):**
  - Caddy menambahkan security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`) serta batas ukuran body (`1MB` untuk webhook, `8MB` untuk endpoint `/v1/*`).
  - FastAPI menegakkan rate limit in-memory berbatas memori per IP (`429` + `Retry-After`) pada webhook Telegram & intake konektor (`/v1/webhooks/telegram`, `/v1/events/*`, `SAMSAKU_RATE_LIMIT_WEBHOOK_PER_MIN`) dan lonjakan kegagalan autentikasi (`SAMSAKU_RATE_LIMIT_AUTH_FAIL_PER_MIN`).
- **Isolasi Data & Pemulihan Cadangan:** Seluruh tabel PostgreSQL mengaktifkan RLS dan mencabut akses `PUBLIC`, `anon`, serta `authenticated`; `ops/backup.py restore` otomatis menjalankan ulang `REVOKE_PRIVILEGES_SQL` pasca `pg_restore --no-privileges`.
- **Target Efisiensi VPS (512 MB – 2 GB RAM):**
  - 3 container produksi (`db`, `api`, `caddy`) tanpa container Nginx terpisah.
  - 1 request `GET /v1/bootstrap` saat membuka/refresh aplikasi, query batch O(1), composite database indexes, serta PDF WeasyPrint di subprocess `spawn` terisolasi yang dijaga semaphore tunggal (`_PDF_SEMAPHORE`), batas rentang 367 hari, dan batas 500 baris rincian.

---

## 6. Rencana Pengembangan Berikutnya (Roadmap)

Rincian lengkap arsitektur informasi 6-menu, matriks anti-overlap Frontend ↔ Backend, tahapan eksekusi, dan dampak skema database terdokumentasi di [docs/ROADMAP.md](docs/ROADMAP.md) (seluruhnya wajib mempertahankan buku kas & kepemilikan data yang ada pada arsitektur 3-container VPS hemat RAM):

1. **✅ Fase 0 (`v2.8.0` — Selesai) — Fondasi UI/UX Minimalis, Navigasi 6-Menu & Anti-Overlap:** Konsolidasi 9 menu menjadi 6 menu fokus, *BottomNav* 1-tap, pemangkasan array kembar di `/v1/bootstrap`, *Single Source of Truth* perhitungan backend WIB (`wealth_overview`, `smart_insights`, `unbudgeted_categories`, `category_hints`), gaya visual *flat-clean*, pembersihan kode/CSS mati, serta modularisasi seluruh komponen `< 400` baris.
2. **✅ Fase 1 (`v2.9.0` — Selesai) — Quick Wins UX, Amplop Hibrida & Akurasi Buku Kas Harian:** Persisten `target_date` pada `goals`, fitur *Sisihkan / Tarik Dana Target* langsung dari saldo bebas dompet + UI wizard *Bagi Gaji Otomatis* (`/v1/schemes`), pencarian transaksi lintas siklus/tahun (`Semua Waktu` + rentang nominal), modal *Opname Saldo Dompet* 2-mode (Transaksi Penyesuaian vs Koreksi Saldo Awal), serta penyelarasan rate-limit `/v1/events/`.
3. **✅ Fase 2 (`v3.0.0` — Selesai) — Tagihan Rutin, Cicilan Ber-Tenor & Scheduler Ringan:** Pemisahan jadwal tagihan rutin/langganan dan cicilan tetap ber-tenor (`N` kali, tanpa dompet kredit/paylater negatif) dari transaksi terkonfirmasi, pengurangan kewajiban belum lunas dari `free_liquid_balance` & *Safe Daily Allowance*, konfirmasi 1-klik + toggle opsional `auto_post` per tagihan, serta `asyncio` scheduler ringan di dalam FastAPI untuk pengingat Telegram H-3/Hari-H (`[✓ Tandai Lunas]` / `[Lewati]`) & Rekap Harian 21:00 WIB.
4. **✅ Fase 3 (`v3.1.0` — Selesai) — Otomasi Input Pintar:** *Auto-learn* kategori dari koreksi pemilik ke `merchants.default_category_id` & `merchant_aliases` (+ panel Kamus Merchant & prioritas pertama di `infer_category()` / `category_hints`), dukungan input chat multi-baris sekaligus di Telegram (`{update_id}:{line_no}`), dan PWA *Web Share Target* (`Share Bukti → SamSaku` via Service Worker `samsaku-public-v3` + Gemini Vision).
5. **✅ Fase 4 (`v3.2.0` — Selesai) — Analitik Tren 6–12 Bulan, Kekayaan Bersih (*Net Worth*) & Backup Mandiri:** Grafik SVG tren arus kas & rasio tabungan 6–12 siklus beserta proyeksi kas (`GET /v1/analytics/trends`), pemisahan *Kas Likuid* vs *Aset Investasi* (pembelian investasi = `transfer`, perubahan nilai pasar *mark-to-market* dicatat terpisah lewat `asset_valuations` tanpa mengotori belanja bulanan), serta backup terenkripsi AES-256-GCM & arsip Excel 1-klik di PWA plus pengiriman cadangan terjadwal & pantauan kesehatan konektor via Telegram.
