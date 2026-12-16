# Arsitektur SamSaku

Dokumen ini menjelaskan struktur kode, alur data utama, dan strategi efisiensi memori/CPU agar SamSaku berjalan cepat dan stabil pada VPS murah (512 MB – 2 GB RAM).

---

## 1. Gambaran Sistem Produksi (3 Container)

```mermaid
flowchart LR
    User["Browser / PWA (HP & Desktop)"]
    Ext["Bot Telegram"]

    subgraph VPS["VPS Murah (Docker Compose: compose.prod.yaml)"]
        Caddy["caddy (128 MB)\nStatic /srv/web + HTTPS + zstd/gzip"]
        API["api / FastAPI (384 MB)\nUvicorn + SQLAlchemy 2.0"]
        PDF["Subprocess WeasyPrint\n(spawn on-demand, RAM langsung bebas)"]
        DB["db / PostgreSQL 16 (256 MB)\nTuned low-RAM + RLS + Indexes"]
    end

    Gemini["Gemini Vision API\n(Scan struk)"]

    User -->|"HTTPS + WS /v1/ws"| Caddy
    Ext -->|"HTTPS webhook /v1/webhooks/telegram"| Caddy
    Caddy -->|"Static PWA (immutable cache)"| User
    Caddy -->|"/v1/* & /health"| API
    API -->|"Pool 4+2 koneksi"| DB
    API -->|"Subprocess spawn"| PDF
    API -->|"Shared httpx.Client"| Gemini
```

### Mengapa 3 Container?
Sebelumnya `compose.prod.yaml` menjalankan 4 container (`db`, `api`, `web` Nginx, `caddy`). Sekarang `web/Dockerfile` memakai multi-stage build (target `caddy`) sehingga hasil static export Next.js (`/web/out`) langsung disajikan oleh `caddy` dari `/srv/web` — menghilangkan overhead container Nginx sepenuhnya.

---

## 2. Struktur Backend (`backend/app/`)

Backend menerapkan arsitektur berlapis (*layered architecture*) agar setiap file pendek, fokus, dan mudah dipelihara:

```text
backend/app/
├── main.py                  # Bootstrap FastAPI, lifespan, GZip, CORS, rate-limit middleware, router
├── core/
│   ├── config.py            # Konstanta timezone Asia/Jakarta, CORS produksi wajib eksplisit & pembacaan env
│   ├── db.py                # Engine SQLAlchemy (pool 4+2), SessionLocal, lock_owner
│   ├── auth.py              # Verifikasi Supabase JWKS JWT, SAMSAKU_DEV_TOKEN & HttpOnly HMAC-SHA256 cookie (samsaku_session)
│   ├── rate_limit.py        # SlidingWindowLimiter per IP (IPv6 /64, trusted XFF, pruner) untuk HTTP & WebSocket
│   ├── http_client.py       # Shared pooled httpx.Client untuk integrasi eksternal
│   └── realtime.py          # WebSocket hub (/v1/ws) thread-safe: auth_fail_limiter, batas pra-auth, cookie auth, cek Origin ketat, eviksi socket tertua (4409), pemutusan socket half-open (4408), `seq` per pemilik & tag `origin` dari header X-Client-Id (ClientIdMiddleware)
├── models/
│   ├── ledger.py            # 17 model buku kas termasuk RecurringBill, RecurringBillLog & AssetValuation (SQLAlchemy 2.0 Mapped style)
│   └── jobs.py              # FileJob & ImportEntry (SQLAlchemy 2.0 Mapped style)
├── schemas/
│   ├── antigravity.py       # Validasi Pydantic untuk konfigurasi AI & kode otorisasi login Antigravity
│   ├── ledger.py            # Validasi Pydantic untuk dompet, kategori, transaksi, dll.
│   └── tools.py             # Validasi Pydantic untuk impor Excel & konfirmasi struk
├── services/
│   ├── common.py            # Helper fail(), owned(), rows(), columns()
│   ├── calculations.py      # Aturan rupiah(), cycle(), divide()
│   ├── settings.py          # Pengaturan siklus & helper tanggal periode
│   ├── bootstrap.py         # Assembly GET /v1/bootstrap (1 request, bebas advisory lock, bebas duplikasi summary)
│   ├── accounts.py          # Batch balance/reserves/tx_count/market_value (O(1) SQL GROUP BY) & CRUD/reconcile
│   ├── users.py             # Autentikasi multi-user PBKDF2, aktivasi Admin 1x, kode undangan, starter onboarding, & pairing Telegram per user
│   ├── categories.py        # CRUD kategori pohon 3 tingkat (descendant/ancestor, validate_category_parent, reorder), proteksi arsip/hapus
│   ├── budgets.py           # Anggaran template + override per siklus + rollover, laju per kategori (pace/proyeksi/jatah harian), saran 3 siklus, Rencana Bulan Ini
│   ├── month_plan.py        # Thin reader GET /v1/month-plan
│   ├── merchants.py         # Kamus merchant auto-learn (normalisasi label, upsert alias & default_category_id, O(1) read)
│   ├── transactions.py      # Posting double-entry, refund, rekonsiliasi eksak reserve, idempotensi, batch serialize_transactions
│   ├── summary.py           # Summary, pacing siklus (dedup parent+child), wealth_overview, smart_insights, category_deltas (fungsi anggaran di-re-export dari budgets.py)
│   ├── analytics.py         # Analitik tren 3-12 siklus, tren kategori, riwayat Net Worth (SQL GROUP BY + bisect) & proyeksi akhir siklus
│   ├── health.py            # Kesehatan Keuangan: cakupan pemasukan vs tagihan/anggaran/target, 4 rasio + skor, ringkasan tagihan, target, insight
│   ├── health_patterns.py   # Pola belanja & proyeksi saldo 30 hari (murni in-memory, 0 SQL)
│   ├── health_budgets.py    # Jaga anggaran per kategori, kelompok kategori (rollup pohon) & 50/30/20 (murni in-memory, 0 SQL)
│   ├── backup_export.py     # Ekspor, verifikasi & pemulihan atomik AES-256-GCM (.samsaku.enc v3.3.0) serta arsip Excel 9-sheet streaming write_only
│   ├── planning.py          # Skema alokasi pos & target tabungan (CRUD + batch query)
│   ├── bills.py             # Jadwal tagihan rutin & cicilan tetap ber-tenor (O(1) SQL GROUP BY, pay/skip idempoten via expected_due_date)
│   ├── scheduler.py         # Coroutine asyncio ringan pada lifespan FastAPI (auto-post + fallback reminder, pengingat H-3/Hari-H, rekap 21:00 WIB, backup Telegram, cleanup FileJob)
│   ├── reviews.py           # Antrean tinjauan, status konektor, dan resolusi idempoten
│   ├── telegram_api.py      # Konfigurasi Bot Telegram, redaksi token, normalisasi PUBLIC_API_URL & helper HTTP/formatting
│   ├── telegram_callbacks.py # Handler tombol inline Telegram (aksi baca bebas lock_owner, aksi tulis tahan error)
│   ├── telegram.py          # Bridge webhook Telegram (anti-retry-storm), batch multi-baris & long-polling
│   ├── intake.py            # Redaksi PII (termasuk rek/rekening/OTP), cache parser-rules JSON, ingest bukti
│   ├── imports.py           # Evaluasi savepoint, riwayat impor, & publikasi atomik workbook Excel (I/O jarak jauh di luar lock_owner)
│   ├── jobs.py              # Penyimpanan file sementara (DB lokal / Supabase Storage) & tick job
│   ├── ocr.py               # Scan struk & bukti transfer Antigravity CLI (gemini-4-hydrogen) / Gemini Vision (skip thought parts, retry 429/503, lease recovery 5 menit)
│   ├── antigravity.py       # Discovery binary agy, auto-install asinkron, login Google --no-browser via PTY, & simpan konfigurasi AI persisten
│   ├── antigravity_ai.py    # Inferensi headless `agy -p` ber-semaphore untuk scan struk, fallback teks Telegram ambigu, & uji koneksi
│   ├── receipt_matching.py  # Pencocokan nomor rekening/VA (suffix match), klasifikasi transfer/income/expense & redaksi PII
│   ├── receipt_text.py      # Ekstraksi tanggal, inferensi kategori & ekspor category_hints tunggal untuk klien/server
│   ├── reports.py           # CSV & render PDF WeasyPrint di subprocess spawn terisolasi (deteksi dini OOMKill + semaphore tunggal)
│   └── xlsx.py              # Parser/generator workbook openpyxl yang aman
└── routers/
    ├── auth.py              # Thin routes GET/POST/DELETE /v1/auth/session (HttpOnly cookie)
    ├── antigravity.py       # Thin routes khusus Admin /v1/admin/antigravity/* (setup, login Google, config AI)
    ├── bootstrap.py         # Thin route GET /v1/bootstrap
    ├── accounts.py          # Thin routes /v1/accounts
    ├── categories.py        # Thin routes /v1/categories
    ├── merchants.py         # Thin routes /v1/merchants
    ├── transactions.py      # Thin routes /v1/transactions
    ├── budgets.py           # Thin routes /v1/budgets, /v1/settings & /v1/data/reset
    ├── bills.py             # Thin routes /v1/recurring-bills*
    ├── analytics.py         # Thin routes GET /v1/analytics/trends & /v1/analytics/health
    ├── summary.py           # Thin route /v1/summary
    ├── reviews.py           # Thin routes /v1/reviews, /v1/connections, /v1/events/{source}
    ├── planning.py          # Thin routes /v1/goals & /v1/schemes
    ├── tools.py             # Thin routes /v1/imports/*, /v1/receipts/*, /v1/reports/*, /v1/backups/*, /v1/jobs/tick
    └── telegram.py          # Thin route /v1/webhooks/telegram
```

---

## 3. Struktur Frontend (`web/`)

Frontend dipecah dari file monolitik menjadi modul per fitur, custom hooks, komponen UI bersama, dan CSS modular:

```text
web/
├── app/
│   ├── layout.tsx           # Metadata PWA + Safari iOS (viewportFit cover, appleWebApp), anti-FOUC dark/privacy & font DM Sans
│   ├── page.tsx             # Shell utama ringkas (< 400 baris) + PrivacyProvider pengatur state global & navigasi
│   └── globals.css          # Entry import file CSS modular sesuai urutan cascade
├── styles/
│   ├── tokens.css           # Variabel warna tema terang/gelap & tipografi
│   ├── base.css             # Reset, layout shell, sidebar, topbar, bottom-nav
│   ├── controls.css         # Tombol, icon-btn, pemilih bulan/siklus
│   ├── hero.css             # Kartu Hero kekayaan (permukaan pine & brass, hanya di Beranda)
│   ├── cards.css            # Kartu, grid dashboard & kartu dompet visual
│   ├── tx-list.css          # Rincian kategori, baris transaksi & kartu tinjauan
│   ├── forms.css            # Form dasar, field & input nominal Rupiah Hero
│   ├── selectors.css        # Pemilih chip dompet & kategori 1-klik
│   ├── quick-entry.css      # Meta strip catat cepat, footer menempel, simulator transfer & pratinjau struk
│   ├── modals.css           # Dialog/modal, slot status umpan balik, kode Telegram & kotak bahaya
│   ├── numpad.css           # Kesegaran sinkronisasi, bilah ketik cepat, numpad kustom, empty state & transfer anggaran
│   ├── app-lock.css         # Banner status offline/iOS, lencana Pending & overlay kunci PIN App Lock
│   ├── sheet-actions.css    # Aksi detail menempel, target sentuh mobile 44px, drilldown kategori & FormActions
│   ├── dashboard.css        # Subtab, Smart Insight Strip, ringkasan dompet, daftar datar, alokasi & kind-tabs
│   ├── budgets-stats.css    # Kartu anggaran, jatah harian aman, KPI statistik & lencana transaksi split
│   ├── transactions.css     # Kartu tinjauan, toolbar transaksi ramping, filter lipat, ringkasan harian/mingguan/bulanan
│   ├── tx-daily.css         # Transaksi > Harian: satu kartu menerus, header tanggal sticky, tombol + per hari (desktop)
│   ├── calendar-reports.css # Grid kalender, halaman laporan, pemetaan impor, daftar master, toast & chip
│   ├── responsive.css       # Breakpoint responsif (1080px, 768px, 440px), @media print utuh & baris delta kategori
│   ├── bills-trends.css     # Tagihan rutin/cicilan, grafik tren 6-12 siklus, kotak backup Excel & baris versi profil
│   ├── shell-hero.css       # Lapisan kanvas editorial terpusat, topbar/avatar profil & kartu Hero pine-brass
│   ├── surfaces-sheets.css  # Ikon kategori squircle, lencana dompet, baris transaksi bersih & bottom sheet / slide-over drawer
│   ├── entry-sheet.css      # Clean Calculator Sheet, pil dompet/tanggal & grid ikon kategori 4 kolom
│   ├── analytics-auth.css   # Ringkasan siklus/bridge/laju Analisa, layar auth tenang, polish bottom-nav & override <= 440px
│   ├── entry.css            # Form input transaksi: sheet mobile bertinggi tetap (anti layout shift) & baris saldo tersamar
│   ├── entry-compact.css    # Form input transaksi di HP pendek (<= 700px) dan sempit (<= 380px): sheet hampir penuh layar, jarak dipadatkan
│   ├── health-overview.css  # Tab Analisa → Kesehatan: skor, 4 rasio, rekomendasi, cakupan & waterfall
│   ├── health-forecast.css  # Tab Analisa → Kesehatan: proyeksi saldo 30 hari, progres target & grup akordeon
│   ├── analytics-tree.css   # Tab Analisa → Siklus Ini: chip laju anggaran & baris pohon kategori bersarang
│   ├── planning.css         # Sidebar berkelompok, MenuSheet & aksi cepat, Rencana Bulan Ini, kartu anggaran + penanda laju, linimasa tagihan, aset
│   ├── categories.css       # Gaya pohon kategori halaman Kategori (dipisah dari planning.css)
│   ├── home.css             # Beranda: pita jatah harian di Hero, tautan kas likuid, kolom kanan desktop ≥1080px
│   ├── page-summary.css     # Ringkasan terang di kanvas untuk Tagihan, Dompet, Aset & Investasi, Tabungan
│   ├── profile.css          # Halaman Profil: kepala identitas, kelompok berjudul, baris pengaturan, anggota & undangan, cakupan Zona Bahaya
│   ├── savings.css          # Halaman Tabungan: kisi kartu target, bar progres & status tenggat
│   ├── wallets.css          # Halaman Dompet: bar komposisi kas & kisi kartu dompet
│   ├── budgets.css          # Halaman Anggaran: ringkasan batas, kartu anggaran & sheet rincian
│   ├── assets.css           # Halaman Aset & Investasi: kisi kartu aset 2 kolom, imbal hasil & lencana valuasi
│   ├── skeleton.css         # Skeleton muatan awal (PageSkeleton) & indikator transisi pindah bulan
│   ├── charts.css           # Grafik visx (Analisa & Sebaran aset)
│   ├── brand.css            # Momen merek: Guilloche, Medallion, Stamp & EngravedArt
│   ├── choreography.css     # Koreografi masuk halaman & kilau kuningan Hero
│   └── motion.css           # Gerak antarmuka: tekan tombol, pindah halaman, dialog/sheet masuk-keluar, toast, bar progres, pita jatah harian Beranda, topbar scroll-driven
├── lib/
│   ├── api.ts               # HTTP client (cookie credentials, NetworkOfflineError, postWithHeaders Idempotency-Key, lazy @supabase & ./demo)
│   ├── appLock.ts           # Kunci layar lokal UI-only (PIN 4/6 digit PBKDF2-HMAC-SHA256 100k iterasi, lockout 30 dtk, auto-lock)
│   ├── calculator.ts        # Mesin kalkulator integer eksak (+/-, 000) untuk Custom Numpad mobile
│   ├── charts.ts            # Agregasi kalender per tanggal (aggregateCalendarByDate) serta helper harian/mingguan/partisi legacy untuk kompatibilitas tes
│   ├── categoryTree.ts      # Helper pohon kategori klien (descendantIds, ancestorIds, categoryPath, flattenTree, eligibleParents, rollup)
│   ├── analyticsCycle.ts    # Agregasi pengeluaran per pohon kategori & opsi kurva laju untuk Analisa → Siklus Ini
│   ├── budgetTone.ts        # Satu arti warna status anggaran (over/warn/ok/muted) untuk Anggaran, Analisa, Kategori
│   ├── dailyStrip.ts        # Fungsi murni buildDailyStrip: status per hari siklus (di bawah/di atas rata-rata jatah, hari ini, mendatang) untuk pita jatah harian Beranda
│   ├── cycleStatus.ts       # Fungsi murni buildCycleStatus untuk ringkasan status siklus aktif/lampau pada tab Siklus Ini
│   ├── trendHighlights.ts   # Fungsi murni buildTrendHighlights & isRunningCycle untuk sorotan naratif & penanda siklus berjalan pada tab Tren
│   ├── health.ts            # Tipe data & label tingkat Kesehatan Keuangan
│   ├── planTypes.ts         # Tipe MonthPlan, BillsOverview, BudgetSuggestion, label sifat kategori
│   ├── demoPlan.ts          # Emulasi Sandbox untuk anggaran efektif, rencana bulan, ringkasan tagihan & urutan kategori
│   ├── demoHealth.ts        # Emulasi Sandbox untuk GET /v1/analytics/health
│   ├── demoAnalytics.ts     # Helper simulasi analitik modular (< 400 baris, guard proyeksi is_current_cycle)
│   ├── csv.ts               # Sanitasi sel formula injection CSV klien (identik dengan safe_cell backend)
│   ├── realtimeBus.ts       # CLIENT_ID per tab (header X-Client-Id), peta event → topik, pub/sub panel realtime (teruji node --test)
│   ├── domain.ts            # Tipe data (termasuk pending/source_ref, Goal, CyclePacing, CategoryDelta) & logika periode/filter
│   ├── format.ts            # Formatter Rupiah, input bertanda, UUID fallback, tanggal & formatRelativeSync
│   ├── formActions.ts       # Logika murni urutan slot footer tombol (destruktif → sekunder → utama) & atribut busy stabil
│   ├── offlineDb.ts         # Penyimpanan IndexedDB lokal (samsaku-offline-v1): snapshot /bootstrap per siklus & antrean outbox Pending
│   ├── offlineMerge.ts      # Penggabungan transaksi Pending ke siklus aktif dengan deduplikasi source_ref
│   ├── privacy.ts           # Kontrak semantik MoneyScope ("balance" | "activity") & helper formatScopedMoney untuk Hide Balance khusus saldo dompet
│   ├── pwaDetect.ts         # Deteksi Safari iOS/iPadOS non-standalone & persistensi dismiss 14 hari
│   ├── quickParse.ts        # Pengurai teks transaksi Indonesia deterministik lokal (0 ms, expense/income/transfer + admin)
│   ├── serverHealth.ts      # Pembentukan URL /health dari endpoint /v1, pembacaan versi server (tanpa auth) & format baris versi web/server
│   ├── shareTarget.ts       # Penerima gambar bukti dari PWA Web Share Target (sw.js Cache Storage)
│   ├── undoTx.ts            # Pemulihan 1-klik (Undo) transaksi yang baru dihapus ke POST /v1/transactions
│   ├── webauthnLock.ts      # Verifikasi biometrik perangkat lokal opsional (WebAuthn platform authenticator, tanpa enkripsi DB)
│   └── demo.ts              # Sandbox interaktif di localStorage (paritas penuh termasuk POST /budgets/transfer)
├── hooks/
│   ├── useAppLock.ts        # Manajemen state App Lock (kunci saat buka/latar belakang, buka PIN/biometrik, reset saat logout)
│   ├── useAppNavigation.ts  # State navigasi fokus, sub-tab, filter (termasuk kindFilter & openCashflow) & persistensi sessionStorage tampilan transaksi
│   ├── useGlobalShortcuts.ts # Pintasan keyboard desktop (C/N) untuk membuka Catat Cepat saat idle
│   ├── useAuth.ts           # Status login cookie HttpOnly / Supabase, preservasi sesi offline tercache & bersih IndexedDB saat logout
│   ├── useTheme.ts          # Persistensi tema terang/gelap
│   ├── usePrivacy.tsx       # Context & hook Hide Balance khusus saldo dompet (fmtBalance, fmtScoped, persistensi localStorage + Alt+H)
│   ├── useLedgerData.ts     # Pemuatan 1x via GET /v1/bootstrap, warm-start & fallback read-cache IndexedDB, silent refresh & lastSyncedAt
│   ├── useOfflineOutbox.ts  # Antrean tulis transaksi offline IndexedDB & flush foreground ber-Idempotency-Key (aman Safari iOS)
│   ├── useRealtimeSync.ts   # WebSocket tangguh: backoff ber-jitter, watchdog socket mati (65 dtk), probe ping saat layar aktif/online/pageshow, close code 4403 berhenti · 4401 coba ulang · 4429 lambat · 4409 tunggu tab aktif, rekonsiliasi berbasis `seq`
│   ├── useRealtimeDispatcher.ts # Push → 1 silent /bootstrap (coalesce 250 ms) + fan-out realtimeBus + refresh profil; toast hanya untuk perubahan dari perangkat/tab lain
│   ├── useRealtimeTopics.ts # Hook panel yang fetch sendiri (Tren, Laporan rentang kustom, Riwayat Impor, Akses Pengguna, Valuasi Aset) agar ikut refetch per topik
│   ├── useLiveSelection.ts  # Detail transaksi yang sedang terbuka ikut data terbaru (termasuk re-fetch lintas siklus via GET /v1/transactions/{id} saat event realtime); tutup otomatis bila terhapus (404) di perangkat lain
│   └── useShareTarget.ts    # Hook penerima file gambar dari PWA Web Share Target ke EntryForm
├── components/
│   ├── ui/                  # Modal (useId ARIA + ref-counted scroll lock), FormActions (footer standar, busy stabil, hapus 2-langkah), Money + BalancePrivacyToggle, PageSummary (ringkasan terang halaman + auto-scale 360px), PageSkeleton (skeleton muatan tenang), EmptyState, Field, ErrorNote, CatIcon, WalletIcon, TxList (+ lencana Pending)
│   └── layout/              # navigation (menu fokus berkelompok Rencana/Harta/Wawasan + legacy route), MobileNav (BottomNav Beranda·Transaksi·[+]·Anggaran·Menu, MenuSheet, QuickActionSheet, NavSheets), AppChrome (SidebarNav berkelompok + badge tagihan, Topbar + Lock/Offline dot & sync pill, PageHeader + pemilih siklus), AppStatusBanners (Offline/Pending, panduan Safari iOS & ToastBar popover top-layer), PageContent (+ indikator transisi bulan), AppDialogs
├── features/
│   ├── auth/                # LoginModal, AppLockOverlay (<dialog> top-layer PIN + biometrik + Lupa PIN keluar aman)
│   ├── dashboard/           # DashboardView (3-lapis tenang + Hero interaktif & CTA akun baru 0 dompet), HeroPace (pita jatah harian), DashboardAside (kolom kanan desktop ≥1080px interaktif), SmartInsightStrip, WalletActionsSheet
│   ├── transactions/        # TransactionsView, TransactionsToolbar, TransactionsFilterDrawer, Daily/Calendar/WeeklyLedgerView, EntryForm (+ tanggal di Transfer, kalkulator keyboard desktop, Idempotency-Key & fallback offline), EntryMetaPills, EntryReceiptBanner (pratinjau struk & opsi nominal), EntryFormFooter, EntryQuickTextBar, EntryNumpad, EntryBalanceHint, CategoryGridSheet, EntryOptionsSheet, recurringFromTx, useEntryCalculator, TransactionDetailModal (+ Duplikat, Undo, aksi Pending & Jadikan tagihan rutin)
│   ├── budgets/             # BudgetsPage (Rencana Bulan Ini + batas per kategori berkelompok), BudgetDetailSheet (transaksi kategori + ubah batas), MonthPlanCard (+IncomePlanModal), BudgetCard (penanda laju), BudgetHint (sisa anggaran di form input), BudgetFormModal (Setiap bulan/Hanya bulan ini, rollover, saran), BudgetTransferModal, BillFormModal, BillPayModal, GoalActionModal, SchemeWizardModal
│   ├── bills/               # BillsPage (ringkasan total + linimasa jatuh tempo), BillDetailSheet (CRUD), billGroups, useBillActions
│   ├── savings/             # SavingsPage (ringkasan + medali), GoalsBoard (kisi kartu target + Bagi Gaji), GoalCard (bar progres, status tenggat, privasi saldo, Sisihkan/Tarik), GoalFormModal, goalStatus (sisa bulan, status, urutan target)
│   ├── wealth/              # WealthView (Dompet: ringkasan + bar komposisi kas), WalletBoard (kisi kartu dompet + sheet aksi), WalletCard (porsi kas, amplop, masuk/keluar siklus), walletStats (arus per dompet, komposisi kas likuid)
│   ├── assets/              # AssetsPage (kisi kartu 2 kolom + Sebaran aset), AssetCard (imbal hasil % & lencana valuasi usang), AssetActionsSheet (menu ⋯), AssetHistorySheet (riwayat mutasi), AssetAllocation (donat visx), ValuationModal (mark-to-market + konfirmasi inline)
│   ├── categories/          # CategoriesPage (pohon 3 tingkat + urutkan), CategoryTreeRow (bar progres & selisih siklus), CategoryDetailSheet (sheet rincian di tempat), CategoryOptions (opsi berindentasi), AddCategoryModal, categoryStats
│   ├── analytics/           # AnalyticsView (Analisa: Siklus Ini · Tren · Kesehatan), CycleBridge (baris ringkasan status siklus + Cashflow Bridge), CategoryRowsCard (pohon pengeluaran & anggaran), SpendingPaceChart (laju bebas distorsi tagihan + kurva lalu + scrub pan-y), CategoryDrillSheet (anggaran + riwayat 3 siklus + Top Merchant + TxList), IncomeBreakdownSheet (pohon pemasukan), TrendsPanel (KPI kontekstual + pohon kategori), TrendCashflowCard (daftar datar sorotan naratif + grafik SVG arus kas 6-12 siklus + garis rata-rata + batang tersamar & label berjalan pada siklus aktif), CategoryTrendSheet (grafik 6-12 siklus per kategori & subkategori), health/ (HealthPanel 6 kartu: HealthScoreCard skor & 4 rasio, CoverageCard rencana vs pemasukan, RecommendationsCard daftar datar bersekat semua insight + CTA, NeedsWantsCard, ForecastCard + scrub pan-y, PatternsCard, SmallLeaksSheet)
│   ├── reports/             # ReportsView (di dalam Pengaturan & Data; kontrol di atas pratinjau pada layar ≤1080px)
│   ├── importer/            # ImporterView (+ drag-and-drop), ImportMappingCard, ImportPreviewCard (+ filter butuh perhatian & perbarui pratinjau di tempat), importTypes
│   ├── masters/             # MasterForm (likuid & aset), ReconcileAccountModal (Opname 2-mode), CategoryEdit, MerchantRulesPanel (Kamus Merchant Auto-Learn + konfirmasi inline)
│   ├── profile/             # ProfileView (tab Akun berkelompok + atribusi lisensi §11 + tab Laporan/Impor), ProfileHeader (identitas, angka pendukung, pengingat buku kas pribadi), UserAccessPanel (SettingRow + sheet nama, password, Telegram), MembersPanel (Admin: anggota & kode undangan)
│   ├── reviews/             # ReviewsView (tab Tinjauan di Transaksi + simpan massal), ReviewModal, reviewHelpers
│   └── settings/            # SettingsView (Pengaturan & Data 3 tab + kesehatan konektor), AppLockSection (PIN/Biometrik & kompatibilitas PWA), BackupCard (AES-256 & Excel), BackupRestoreSection (Verify & Restore UI), DangerZone (reset/wipe per akun + menyebut @username + kosongkan snapshot offline)
└── tests/
    ├── analytics-cycle.test.ts # Unit test pohon kategori Analisa & guard proyeksi is_current_cycle (node --test)
    ├── core-utils.test.ts   # Unit test csv, format, domain, charts, entryPayload, privacy, calculator, quickParse, offlineMerge, pwaDetect, appLock & useRealtimeSync (node --test)
    ├── demo-sandbox.test.ts # Unit test paritas rute & invarian Sandbox demo.ts (node --test)
    ├── form-actions.test.ts # Unit test urutan aksi & atribut busy FormActions (node --test)
    ├── server-health.test.ts # Unit test derivasi URL /health, pembacaan versi server & format baris versi (node --test)
    ├── trend-highlights.test.ts # Unit test buildTrendHighlights, isRunningCycle, urutan sorotan & penanda siklus berjalan (node --test)
    └── ui-ux-waves.test.ts  # Unit test kontrak peningkatan UI/UX v5.3.0 (Gelombang 1–3, nol window.confirm, top-layer, kode mati)
```

---

## 4. Alur Data & Strategi Performa

```mermaid
sequenceDiagram
    participant UI as PWA Browser
    participant API as FastAPI
    participant PG as PostgreSQL

    UI->>API: GET /v1/bootstrap?month=2026-11 (1 request saja)
    API->>PG: Batch query (settings, accounts+balances, categories, txs+splits, budgets, reviews, connections)
    PG-->>API: Hasil terindeks (O(1) jumlah query, tanpa advisory lock)
    API-->>UI: Payload lengkap (terkompresi gzip/zstd)
    UI->>API: WS /v1/ws (auth via first message)
    Note over UI,API: Mutasi dari Telegram/HP/tab lain/scheduler -> event "sync" {event, seq, origin} -> burst digabung 250 ms -> silent refresh 1 request + panel per topik (lib/realtimeBus.ts)
```

### Poin Efisiensi Utama
1. **7 HTTP request → 1 HTTP request:** `GET /v1/bootstrap` menghilangkan waterfall `/settings` → 6 request paralel dan menghilangkan duplikasi hitung `budgets` & `accounts`.
2. **Zero N+1 Query:** `GET /v1/accounts`, `GET /v1/transactions`, `GET /v1/summary`, `GET /v1/schemes`, dan `GET /v1/bootstrap` semuanya memakai agregasi SQL (`GROUP BY`) dan batch lookup (`IN (...)`) yang dibuktikan lewat `backend/tests/test_performance.py`.
3. **Read-Only Bebas Lock:** `lock_owner` hanya dipakai pada mutasi tulis sehingga permintaan baca tidak saling mengantri.
4. **RAM Terkendali:**
   - Tanpa `tesseract-ocr` (~120 MB+ lebih hemat di image Docker & tidak ada lonjakan CPU/RAM OCR lokal).
   - WeasyPrint PDF dirender di subprocess `spawn` terpisah dengan timeout 30 detik agar memori Pango/Cairo langsung kembali ke sistem operasi.
   - Frontend tidak memuat Tailwind CSS v4 maupun font Instrument Serif yang tidak dipakai, serta melakukan code-splitting (`next/dynamic`) per halaman & modal.

---

## 5. Versi & Changelog

- **`VERSION` (root) adalah satu-satunya sumber versi SemVer.** `ops/version.py set|bump` menyalinnya ke `backend/app/main.py` (FastAPI → `/health` & `info.version` OpenAPI), `web/package.json` (dibaca `web/lib/serverHealth.ts` → baris versi di Profil), dan `docs/openapi.json`. `backend/tests/test_versioning.py` gagal bila salah satunya berbeda dari `VERSION`.
- **Changelog:** setiap perubahan menambah bagian `## [Belum dirilis] — <judul>`. Saat rilis, `ops/changelog.py release <versi>` menggabungkan semuanya menjadi satu bagian `## [<versi>] — <tanggal>` (judul entri turun menjadi `###`), dan `ops/changelog.py notes <versi>` mencetak isinya untuk catatan rilis.
