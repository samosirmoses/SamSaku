# Changelog SamSaku

Seluruh perubahan penting pada arsitektur, fitur, skema database, dan performa dicatat di sini.

---

## [Belum dirilis] — Integrasi Antigravity CLI (Gemini 4 Hydrogen) & Setup Awal dari UI Admin

- **Integrasi Antigravity CLI (`backend/app/services/antigravity.py`, `antigravity_ai.py`, `ocr.py`, `telegram.py`):** Menambahkan dukungan pemindaian foto struk/bukti transfer serta fallback parsing teks Telegram yang ambigu melalui Antigravity CLI headless (`agy -p --model gemini-4-hydrogen`, dibatasi semaphore konkurensi dan berjalan di luar `lock_owner`). Pada mode default `auto`, backend memprioritaskan Antigravity jika terpasang dan tertaut, lalu jatuh kembali ke `GEMINI_API_KEY`.
- **Setup Awal Antigravity dari UI Profil Admin (`/v1/admin/antigravity/*`, `web/features/profile/AntigravityPanel.tsx`, `AntigravitySetupBox.tsx`):** Admin dapat memasang binary `agy` secara otomatis, menautkan akun Google lewat alur `--no-browser` (tautan login + tempel kode otorisasi), menguji koneksi, memilih mesin AI (`auto`/`antigravity`/`gemini`/`disabled`) dan model (`gemini-4-hydrogen` default), serta menyalakan/mematikan fallback teks Telegram tanpa perlu SSH ke server.
- **Volume persisten Docker (`backend/Dockerfile`, `compose.yaml`, `compose.prod.yaml`, `.env.example`):** Menambahkan `curl`/`ca-certificates` di image backend, volume persisten `antigravity_bin` (`/home/samsaku/.local`) dan `antigravity_state` (`/home/samsaku/.gemini`), serta env `SAMSAKU_API_MEM_LIMIT` agar pemasangan dan sesi login Antigravity bertahan lintas restart container.

---

## [5.4.0] — 2026-12-15

### Peningkatan UI/UX menyeluruh v5.3.0 (Gelombang 1–3)

- **Gelombang 1 (Form Transfer/Scan, Privasi, Overlay & Semantik):** menambahkan pemilih tanggal di mode Transfer (`EntryMetaPills`), tombol tukar dompet searah susunan (`44px`, `aria-label`), serta pratinjau struk & pilihan nominal AI pada alur `autoScan` (`EntryReceiptBanner`); menutup seluruh kebocoran mode privasi saldo di Tabungan, Dompet, Aset, dan dropdown modal (`GoalCard`, `WealthView`, `WalletCard`, `WalletActionsSheet`, `AssetsPage`, `AssetAllocation`, `ValuationModal`, `BillPayModal`, `GoalActionModal`); memindahkan `ToastBar` ke `popover="manual"` top-layer ber-`aria-live="polite"` + tombol tutup + jarak `env(safe-area-inset-bottom)` di HP dan `AppLockOverlay` ke `<dialog>` top-layer; mengganti seluruh `window.confirm()` tersisa (`ValuationModal`, `SchemeManageTab`, `MerchantRulesPanel`) serta hapus antrean offline 1-klik ke konfirmasi dua langkah inline; memformat tanggal ISO & sumber transaksi manusiawi, menambahkan auto-scaling nominal `PageSummary` di 360px, skip link `#main-content`, `role="tab"`/`SegInk` di Kategori & Profil, serta atribusi lisensi §11 di Profil.
- **Gelombang 2 (Alur Harian & *Product Polish*):** menghilangkan jalan buntu akun 0 dompet di Beranda & `EntryForm`, membuat baris arus kas Hero dan daftar kolom kanan desktop (`DashboardAside`) dapat diketuk langsung; mendukung pengetikan ekspresi kalkulator langsung via keyboard desktop (`50000+25000`), pintasan keyboard global `C`/`N` (`useGlobalShortcuts`), tombol **Catat lagi / Duplikat** pada detail transaksi, dan toast **Urungkan (Undo)** 1-klik pasca hapus (`web/lib/undoTx.ts`); menambahkan tombol 1-ketuk **Cari di seluruh waktu** saat pencarian siklus aktif kosong & filter kategori berhirarki berbasis ID (`TransactionsFilterDrawer`); mengganti teks memuat polos dengan `PageSkeleton` serta indikator halus saat berpindah bulan (`switchingMonth`).
- **Gelombang 3 (Penyetaraan Halaman & Pembersihan Kode Mati):** merombak **Aset & Investasi** ke kisi kartu 2 kolom (`AssetCard`, `AssetActionsSheet`, `AssetHistorySheet`, `web/styles/assets.css`) dengan `%` imbal hasil & lencana valuasi usang; menambahkan `BudgetDetailSheet` di **Anggaran** untuk meninjau transaksi kategori; memindahkan kontrol Laporan ke atas pratinjau pada layar `≤1080px`, menambahkan aksi massal *Simpan semua yang siap* di **Tinjauan**, serta *drag-and-drop*, filter *Hanya butuh perhatian*, dan *Perbarui pratinjau* di tempat pada **Impor**; menghapus `web/styles/pages.css` (1.687 baris) dan 11 file TSX legacy tak terpakai sehingga seluruh file di luar `demo.ts`/`domain.ts` berada di bawah batas 400 baris.
- **Tes & Living Docs:** menambahkan `web/tests/ui-ux-waves.test.ts` serta menyinkronkan `SPEC.md`, `docs/ARCHITECTURE.md`, dan `docs/UI_UX_RULES.md`.

### Tim AI v2 Tahap 0: blueprint & bersih-bersih dokumen

- **Blueprint baru `docs/plans/tim-ai-v2.md`:** rencana enam tahap perombakan tim AI (PO lewat aplikasi Claude, Tech Lead + Kritikus, Dev Backend/Frontend, QA yang melihat screenshot, CHANGELOG otomatis, deploy produksi). `docs/plans/ai-team-pipeline.md` ditandai *Digantikan*; blueprint baru masuk zona merah (`AGENTS.md` §5 dan `ZONA_MERAH_RE` di `verify.yml`).
- **Dokumen basi dihapus:** `ROADMAP.md`, `docs/ROADMAP.md`, dan `AUDIT.md`. `SPEC.md` §6 kini hanya menunjuk ke Epic GitHub, `docs/plans/`, dan CHANGELOG; `docs/ROADMAP.md` dikeluarkan dari dokumen wajib di `test_docs_sync.py`.
- **Blueprint selesai diarsipkan** ke `docs/plans/arsip/` (`analisa-v2`, `analytics-enhancement`, `ui-konsistensi`, `lunasi-ui-ux-s10`).
- **`AGENTS.md` §5 diringkas:** rincian label, Planner/BA, Dev, QA, dan klaim macet pindah ke `docs/agents/README.md` tanpa mengubah perilaku pipeline. Daftar file sensitif kini hanya ada di sana, dan `docs/agents/dev.md` merujuk `AGENTS.md` §4 untuk perintah verifikasi.

---

## [5.3.0] — 2026-12-14

### Rapikan design system: skala huruf, jarak, radius, lapisan

- **Skala token baru di `web/styles/tokens.css`:** ukuran huruf `--fs-*` (10 sampai 32px plus ukuran cair untuk judul dan nominal), bobot `--fw-*` (500/600/700), jarak `--space-2` sampai `--space-32` (kelipatan 2px), radius `--radius-*`, lapisan `--z-*`, dan durasi koreografi `--dur-enter`/`--dur-stage`/`--dur-reveal`/`--dur-draw`.
- **Semua CSS memakai skala itu:** 36 ukuran huruf berbeda (termasuk setengah piksel seperti 12,5px) dipetakan ke 13 langkah; 34 nilai jarak menjadi kelipatan 2px (nilai ganjil turun 1px); radius 99px/999px menjadi `--radius-pill`; `--radius-control` 13px menjadi 12px. Angka mentah di `style={{}}` TSX ikut diganti token. Perbedaan tampilan hanya 1px di beberapa tempat.
- **Token warna dirapikan:** alias tak terpakai (`--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--serif`, `--brass-base`) dihapus; warna amber dan hijau bawaan Tailwind (`--amber-*`, `--positive-accent`, `--hero-income-fg`, `--hero-expense-fg`) diganti token botani `--warn-*`, `--income-fg`, dan pasangan baru `--warn-solid-bg`/`--warn-solid-fg` yang ikut berubah di mode gelap.
- **Perbaikan:** tombol `btn ghost` (tampil/sembunyikan sandi di Cadangan & Pulihkan) kini punya gaya; sebelumnya kelas itu tidak ada di CSS.
- Tes penjaga baru `web/tests/design-scale.test.ts` menolak nilai mentah, `var(--token)` yang tidak terdefinisi, dan kelas tombol tanpa gaya. Aturannya di `docs/UI_UX_RULES.md` §2.9 dan §3.8.

### Perbaikan keamanan sesi dan pemulihan cadangan

- **Sesi yang sudah dicabut tidak hidup lagi setelah server restart.** Pengecekan nonaktif/ganti password memakai cache di memori; setelah API restart cache kosong dan cookie lama (berlaku 90 hari) diterima lagi, termasuk milik anggota yang sudah dinonaktifkan Admin. Kini bila cache kosong, server membaca status akun dari tabel `users` (1 query per akun per proses) dan menolak cookie bila pembacaan gagal.
- **Pemulihan cadangan tahan *gzip bomb*:** isi `.samsaku.enc` dibuka maksimal 64 MB, jadi unggahan kecil yang mengembang jadi gigabyte tidak lagi bisa menghabiskan RAM dan mematikan API untuk semua pengguna.
- **Pemulihan cadangan menolak rujukan ke data pengguna lain:** setiap foreign key dalam snapshot wajib menunjuk baris di dalam snapshot itu sendiri. Ikut diperbaiki: `budget_months.category_id` kini ikut dipetakan ulang saat memulihkan snapshot dari akun lain.
- Tes regresi baru di `backend/tests/test_security_review.py`.

### Rombak halaman Profil dan reset per user

- **Profil baru:** kepala identitas (avatar inisial berbingkai kuningan, nama, `@username`, peran, jumlah dompet dan kategori, bulan bergabung) lalu kelompok berjudul Akun, Preferensi & keamanan, Anggota & undangan (Admin), dan Data & laporan. Form panjang diganti baris pengaturan yang membuka sheet: nama tampilan, ganti password (dengan ulangi password baru), dan Bot Telegram (langkah tautan + status `Tertaut`). Tombol `Keluar dari akun` pindah ke bawah halaman.
- **Anggota & undangan:** anggota tampil dengan inisial, peran, dan status nonaktif; kode undangan menampilkan tanggal kedaluwarsa, dan menghapus kode kini dua langkah.
- **Reset per user dipertegas:** reset dan wipe di server memang sudah disaring per akun; kini ada tes dua akun (`test_reset_only_touches_the_caller_ledger`) yang membuktikan wipe Anggota tidak menyentuh data Admin dan sebaliknya. Zona Bahaya menyebut `@username` yang direset, dan snapshot offline di perangkat dikosongkan setelah reset.
- Gaya di `web/styles/profile.css`.

### Rombak halaman Tabungan, Dompet, dan Anggaran

- **Tabungan: satu kartu per target** (`GoalCard`, kisi 2 kolom di desktop) menggantikan baris bercincin. Tiap kartu menampilkan tenggat dan sisa bulannya (`Jun 2027 · 7 bln lagi`), nominal terkumpul dari target, bar progres, dan satu kalimat langkah berikutnya: saran setoran per bulan, `Kurang Rp…` untuk target tanpa tenggat, peringatan `lewat tenggat`, atau cap `Tercapai`. Target diurutkan dari tenggat terdekat; yang tercapai paling akhir dan tidak lagi menampilkan tombol `Sisihkan`.
- **Dompet: bar komposisi kas likuid** di ringkasan memecah kas menjadi uang bebas, amplop tabungan, dan tagihan bulan ini, dengan penanda warna di tiap angka; angka amplop dan tagihan menjadi tautan ke Tabungan dan Tagihan.
- **Dompet: satu kartu per dompet** (`WalletCard`) berisi saldo besar, porsi dompet terhadap kas likuid (bagian amplop berwarna emas), serta uang masuk dan keluar siklus ini. Ketuk kartu untuk melihat mutasi; `⋯` tetap membuka aksi dompet.
- Judul seksi kedua halaman pindah ke kanvas dengan tombol aksi di kanan (di HP tetap satu baris); di desktop sel kosong diisi petak `Tambah target` / `Tambah dompet`.
- **Anggaran dirombak:** dibuka ringkasan *Sisa anggaran bulan ini* dengan bar total, penanda hari ini, terpakai, total batas, dan jatah aman per hari. Judul *Batas per Kategori* pindah ke kanvas dengan ringkasan status (`n lewat batas · n perlu dijaga · n aman`).
- **Perbaikan: bar total Anggaran di HP terjepit** jadi sekitar 20px karena teks di sebelahnya; kini keterangannya di bawah bar.
- **Perbaikan: uang yang disisihkan ke tabungan tetap terlihat "belum dialokasikan".** *Rencana Bulan Ini* dulu hanya menghitung saran setoran target bertanggal, jadi target tanpa tanggal selalu Rp0, menyisihkan justru menurunkan saran setoran (sisa belum dialokasikan naik), dan setoran yang menuntaskan target hilang. Kini tiap target dihitung dari setoran siklus ini atau saran setoran sebelum setoran itu, mana yang lebih besar, dan barisnya menulis `Rp… sudah disisihkan bulan ini`. Butuh migrasi `0014` (`reserves.created_on`); `Tarik` kini mengambil dari setoran terbaru lebih dulu.
- `GoalRow`, `GoalsPanel`, dan `ProgressRing` dihapus. Gaya di `web/styles/savings.css`, `web/styles/wallets.css` dan `web/styles/budgets.css` (baru), serta `web/styles/page-summary.css`.

---

## [5.2.1] — 2026-12-13

### Enhance UI/UX gelombang D: koreografi gerak

- **Halaman dibuka berurutan** (`PageStage`): ringkasan, Hero, lalu kartu naik satu per satu (jeda 70ms); kartu di bawah lipatan muncul saat digulir. Baris, bar progres, dan cincin di dalam kartu menunggu kartunya tampil. Panggung halaman kini hanya memudar, jadi elemen sticky tidak ikut bergeser.
- **Grafik tergambar saat terlihat:** batang Tren Arus Kas dan tren per kategori naik dari garis dasar berurutan, garis Kekayaan Bersih dan Laju Pengeluaran ditarik dari kiri (diulang saat ganti pos), cincin Sebaran aset berputar masuk.
- **Momen pembuka Beranda, sekali per sesi:** saldo dan arus kas bergulir dari nol, pita jatah harian naik per hari, kilau kuningan melintas di Hero. Angka utama Dompet, Aset, Tabungan, Tagihan, dan arus kas Analisa juga bergulir dari nol pada kunjungan pertamanya.
- **Bar bawah HP:** garis kuningan meluncur ke tab aktif dan ikonnya membesar halus; baris transaksi, kategori, dan aksi mengecil sedikit saat ditekan.
- Gaya di `web/styles/choreography.css`; semuanya mati di `prefers-reduced-motion`. Aturan: `docs/UI_UX_RULES.md` §9.4.

---

## [5.2.0] — 2026-12-13

### Enhance UI/UX gelombang C: momen merek

- **Layar Masuk:** roset guilloche besar bergaris setipis rambut di belakang kartu (emas pudar, lebih redup di mode gelap).
- **Skor Kesehatan** kini medali guilloche: tinta hijau, kuning tua, atau merah sesuai nadanya. `Medallion` (`web/components/ui/Medallion.tsx`) menggantikan `SavingsMedallion` dan dipakai juga di Tabungan; bagian tengah medali kini polos supaya angka terbaca.
- **Cap `Lunas` dan `Tercapai`** (`Stamp`) bergaya stempel tinta bingkai ganda, dicap sekali saat muncul: di tagihan yang sudah dilunasi siklus ini atau cicilan yang selesai, dan di target tabungan yang tercapai.
- **Tagihan: pita 30 hari ke depan** (`BillCalendarStrip`) dengan titik per tagihan dan total ringkas per hari; tagihan terlambat ditaruh di hari ini, ketuk hari untuk membuka rincian tagihannya.
- **5 ilustrasi garis ukir** (`EngravedArt`: struk, amplop, dompet, grafik, kalender) di keadaan kosong Beranda, Transaksi, Anggaran, Tabungan, Tagihan, Analisa, dan Aset.
- Gaya di `web/styles/brand.css`. Aturan: `docs/UI_UX_RULES.md` §4.6 dan §9.4.

### Enhance UI/UX gelombang B: grafik visx untuk Analisa dan Aset

- **Grafik digambar ulang dengan visx** (`@visx/scale`, `@visx/shape`, `@visx/group`, `@visx/curve`, MIT; dimuat lambat bersama halaman Analisa dan Aset, muatan awal tidak bertambah). Grafik kini digambar pada lebar wadahnya (`web/components/charts/useChartWidth.ts`), jadi teks sumbu tidak lagi membesar di desktop.
- **Tren Arus Kas:** batang masuk/keluar berwarna seri hijau dan kuningan dengan legenda, sumbu nilai ringkas (`5jt`, `10jt`), garis rata-rata keluar di legenda, siklus tanpa data ditandai `kosong` (bukan batang tipis), kolom dipilih dengan ketuk atau diarahkan mouse.
- **Pertumbuhan Kekayaan Bersih:** area + garis halus dengan garis bidik yang mengikuti jari atau mouse; label sumbu disamarkan di mode privasi.
- **Laju Pengeluaran** dan **tren per kategori** memakai lebar asli dan sumbu nilai yang sama (`MonthBars`).
- **Aset & Investasi:** kartu baru **Sebaran aset**, cincin porsi tiap aset dari nilai pasar dengan legenda yang bisa diketuk untuk menyorot satu potong (lebih dari 5 aset: 4 terbesar + Lainnya).
- **Token `--chart-1` sampai `--chart-5`** (terang dan gelap) yang lolos uji buta warna dan kontras; aturan grafik di `docs/UI_UX_RULES.md` §1 butir 8 dan register §11.

### Enhance UI/UX gelombang A: ikon kategori duotone dan gerak Motion

- **Ikon kategori duotone:** 43 ikon kategori kini dari Phosphor bobot *duotone* (garis plus lapisan latar tipis), menggantikan ikon garis Lucide yang banyak berulang (mis. garpu-pisau untuk makan, kopi, dan jajan). Ikon disalin jadi teks SVG oleh `web/scripts/gen-category-glyphs.mjs` ke `web/components/ui/categoryGlyphs.ts` (±9 KB gzip), jadi Phosphor hanya dependensi pengembangan.
- **Motion (`motion`, MIT):** dipasang lewat `MotionProvider` di `web/app/layout.tsx` dengan `LazyMotion` (fitur drag dan layout ±38 KB dimuat lambat) dan `reducedMotion="user"`. Tab meluncur kini memakai `SegInk` (Motion `layoutId`) sehingga jalan di semua browser, dan dipakai juga di mode tampilan Transaksi, jenis transaksi di form Catat, dan tab layar Masuk. `web/lib/viewTransition.ts` dihapus.
- **Daftar transaksi:** transaksi baru masuk halus dan transaksi terhapus memudar lalu baris di bawahnya merapat. Ganti bulan atau filter tetap tampil langsung.
- **Sheet bisa diseret turun** di layar ≤768px dari pegangan atau judulnya; dilepas cukup jauh atau cepat, sheet meluncur keluar dari posisi jari.
- **Aturan:** `docs/UI_UX_RULES.md` §4.1 (sumber ikon kategori), §9.4 (aturan Motion, tab meluncur, `TxList`, sheet diseret), dan register §11 (`motion`, `@phosphor-icons/react`). Tes baru `web/tests/third-party-assets.test.ts`.

### Enhance UI/UX: gerak halus dan wajah baru Tabungan, Anggaran, Analisa, Dompet

- **Gerak (`web/styles/motion.css` §8–§11):** tab Analisa meluncur ke tab yang diketuk lewat View Transition (`web/lib/viewTransition.ts`); **angka bergulir per digit** saat nilainya berubah (ganti bulan, setelah mencatat atau menyisihkan) lewat `RollingMoney` (`@number-flow/react`, ±6 KB) di angka besar ringkasan, Hero Beranda, arus kas Analisa, rencana bulan, dan nominal target; saat pertama tampil angka langsung benar; cincin dan medali progres tergambar sekali saat tampil lalu bergeser halus saat nilainya berubah; baris daftar di Tabungan, Anggaran, Analisa, dan Dompet muncul berurutan (`.cascade`, selesai di bawah 600ms); bar bertumpuk terbuka dari kiri. Semua mati di `prefers-reduced-motion`.
- **Tabungan:** ringkasan kini punya **medali guilloche** (pola ukir uang kertas yang digambar dari rumus, `web/components/ui/Guilloche.tsx`) yang tercetak tinta pine sebesar persentase total terkumpul. Baris target dirombak (`GoalRow`): cincin progres, nama, `dari Rp10jt · Jun 2027 · di myBCA`, nominal terkumpul, dan saran `+Rp…/bln` atau `Tercapai`; tombol tidak lagi menumpuk vertikal di HP. Hapus target pindah ke sheet `Ubah` dengan konfirmasi dua langkah (sebelumnya `window.confirm`, melanggar UI_UX_RULES §6.3).
- **Analisa:** arus kas dibaca seperti hitungan buku kas: `Uang masuk`, `Uang keluar`, lalu `Sisa kas bersih` di bawah garis jumlah dengan garis ganda di bawah nominal, ditambah satu bar `Terpakai n%` / `Tersisa n%`. Baris kategori tidak lagi memotong nama menjadi dua baris; keterangan satu baris `77% dari Rp2,4jt` dan selisih `vs lalu`.
- **Anggaran:** keterangan baris `Rp1.070.000 dari Rp1,5jt` dan kalimat laju `Jaga Rp23rb/hari · proyeksi Rp2,6jt` kini satu baris. Bar rencana bulan berupa segmen terpisah seperti bar lain, dan tagihan Rp0 tidak lagi ditulis `−Rp0`.
- **Dompet:** bar **sebaran kas** per dompet (`WalletMix`) dengan warna kode dompet dan persentase 3 dompet terbesar (disembunyikan di mode privasi). Keterangan dompet `Utama · Bebas Rp14,6jt` memakai lebar penuh di bawah nama, jadi tidak terpotong lagi.
- **Aturan (`docs/UI_UX_RULES.md`): aset dan pustaka pihak ketiga kini boleh dipakai** lewat §11 baru (lisensi komersial, di-host sendiri tanpa CDN, anggaran ukuran 15 KB gzip per pustaka di muatan awal dan sisanya dimuat malas, warna ikut token, satu pustaka per pekerjaan, dicatat di tabel aset). §2.1 mengizinkan satu font tampilan tambahan, §4.1 satu set ikon tambahan per peran, §4.6 ilustrasi/Lottie/Rive. Lalu §4.6 (satu dekorasi besar per halaman, dekorasi di layar kerja membawa informasi) dan §9.4 (cincin progres, `RollingMoney`, `.cascade`, tab meluncur). Panduan §9 kini mengizinkan angka bergulir saat nilainya berubah; hitungan naik dari nol saat halaman dibuka tetap dilarang.

---

## [5.1.0] — 2026-12-13

### Review UI/UX gelombang 3: Hero Beranda ringkas dengan pita jatah harian, ringkasan terang, kolom kanan desktop

- **Hero Beranda lebih ringkas:** tiga tautan meta (Kas Likuid, Tagihan Siklus, Kekayaan Bersih), pil `Aman Rp…/hr`, baris `Sisa Kas Siklus`, dan bar rasio tanpa label diganti satu tautan `dari kas likuid Rp…` (→ Dompet) dan **pita jatah harian siklus** (`HeroPace`, `web/lib/dailyStrip.ts`). Pita berisi kalimat `Jatah aman Rp…/hari` dengan sisa hari, satu segmen per hari siklus (emas bila belanja fleksibel hari itu di bawah rata-rata jatah siklus, oranye bila di atasnya, putih untuk hari ini, redup untuk hari mendatang) dan keterangan `n dari m hari lalu di bawah rata-rata Rp…`. Pembayaran tagihan tidak dihitung sebagai belanja harian; dengan basis anggaran hanya kategori beranggaran yang dihitung. Di HP 375px Hero ±23px lebih pendek walau isinya lebih bermakna.
- **Hero gelap hanya di Beranda:** Tagihan, Dompet, Aset & Investasi, dan Tabungan kini dibuka `PageSummary` terang di kanvas (label, angka besar, aksi di kanan, garis progres opsional, tiga angka pendukung). Warna hanya dipakai bila tanda bermakna (imbal hasil aset untung/rugi); persentase imbal hasil memakai koma desimal.
- **Kolom kanan Beranda di desktop ≥1080px (`DashboardAside`):** tagihan jatuh tempo ≤7 hari (maks. 4 dengan total) dan 3 anggaran paling rawan menurut `budgetTone()`. Beranda melebar sampai 1200px hanya di layar itu; di bawah 1080px kolom ini tidak tampil (kartu pengingat yang mewakilinya).
- **Aturan (`docs/UI_UX_RULES.md`):** §1 Panduan (permukaan pine hanya di Beranda), §3.1 (pengecualian lebar Beranda desktop), §5.2 (isi Hero dan kolom kanan). Token `--hero-ratio-in-bg` diganti `--hero-pace-over`; CSS `hero-safe-pill`, `hero-ratio-*`, `hero-wealth-meta`, dan `hero-progress` yang tidak terpakai dihapus, dan `!important` pada lebar `.page-body` dilepas.

### Review UI/UX gelombang 2: Transaksi menerus, merah lebih hemat, Catat sekali ketuk

- **Transaksi > Harian (`DailyLedgerView`, `web/styles/tx-daily.css`):** satu kartu menerus menggantikan satu kartu per hari; header tanggal menempel di bawah topbar saat digulir. Total bersih hanya tampil bila hari itu punya 2+ transaksi (sebelumnya nominal satu transaksi tampil dua kali), dan tombol `+` per hari hanya di desktop (muncul saat header disorot). 15 transaksi demo di HP 375px turun dari ±3.100px ke ±2.200px.
- **Toolbar Transaksi lebih ringkas:** cakupan `Siklus ini` / `Semua waktu` dipindah ke panel Filter; selama `Semua waktu` aktif, pil `Seluruh waktu ×` menggantikan pemilih siklus dan bisa diketuk untuk kembali. Di HP pencarian dan tombol Filter berbagi satu baris. Slot error pencarian lintas waktu hanya dipesan di mode `Semua waktu`, jadi tidak ada celah kosong di atas daftar.
- **Merah lebih hemat (`docs/UI_UX_RULES.md` §1.7):** pengeluaran biasa di baris transaksi, total hari/minggu, rekap, kalender, dan detail transaksi kini memakai warna teks biasa dengan tanda `−`. Merah tetap untuk lewat batas, saldo/proyeksi minus, tagihan terlambat, error, dan `Uang Keluar` di ringkasan arus kas.
- **Catat sekali ketuk (§5.4):** tombol `+` di bar bawah dan `Catat Transaksi` di sidebar langsung membuka form Catat pada `Keluar`. Sheet aksi cepat (Scan, Beli aset, Bayar tagihan, Sisihkan tabungan) tetap ada lewat tekan-lama atau klik kanan pada `+`.
- **Header HP lebih hemat (§5.10, §5.11):** di layar ≤440px pemilih bulan ringkas (`Des 2026`) duduk sebaris dengan judul halaman dan keterangan siklus tanpa tahun, menghemat satu baris ±56px. Judul di topbar HP baru muncul setelah judul halaman tergulir, jadi tidak tampil dua kali (peningkatan progresif lewat scroll-driven animation).
- **Hover hanya di perangkat berkursor:** sorotan baris transaksi tidak lagi tertinggal setelah ketukan di HP.

### Review UI/UX gelombang 1: angka, warna status, Tagihan, Dompet

- **Format angka ringkas (`web/lib/format.ts`):** `compactMoney()` kini memakai koma desimal Indonesia (`Rp2,6jt`, `Rp1,3M`). Sebelumnya `Rp2.6jt` bisa terbaca "dua ribu enam ratus" karena titik adalah pemisah ribuan. Berlaku di Anggaran, Analisa, Kategori, dan grafik.
- **Satu arti warna status anggaran (`web/lib/budgetTone.ts`):** `budgetTone()` dipakai bersama `BudgetCard`, `CategoryRowsCard`, `CategoryDrillSheet`, dan `categoryBudgetBar()`. Kategori yang lajunya cepat atau diproyeksi lewat batas kini oranye di semua halaman (sebelumnya oranye di Anggaran tapi hijau di Analisa). Selisih `vs lalu` di Analisa memakai warna redup, bukan merah/hijau.
- **Skala judul:** judul kartu turun dari 17,5px ke 16px (sesuai panduan §2) agar jelas di bawah judul halaman; label Hero ditulis kalimat biasa (`Uang siap pakai`, `Kas likuid`) tanpa huruf kapital renggang.
- **Tagihan:** tombol `Lunas` per baris menjadi tombol sekunder (di HP berupa ikon centang 44px dengan `aria-label`), nama dan keterangan jatuh tempo masing-masing satu baris, `Sudah dibayar Rp0` tidak lagi hijau, dan slot pesan error dipindah ke bawah daftar sehingga tidak ada celah kosong ±90px di bawah Hero.
- **Dompet:** kartu tonal bergaris kiri (kotak di dalam kotak) diganti baris datar dengan saldo di kanan; empat tombol ikon tanpa label diganti satu tombol `⋯` yang membuka sheet `WalletActionsSheet` berisi aksi bernama. Baris total di bawah judul tidak diulang bila Hero sudah menampilkannya; panah teks `→` di pil Kekayaan bersih diganti ikon.
- **Aktivitas Terakhir & daftar transaksi (`TxList`):** tanggal pindah ke bawah nominal sehingga tidak terpotong oleh nama dompet/kategori; efek hover tidak lagi mengubah padding/margin sehingga kolom nominal tidak bergeser.

---

## [5.0.0] — 2026-12-13

### Hapus APK Android dan konektor Gmail

- **Hapus kode (`android/`, `connectors/gmail/`):** APK Android (notifikasi GoPay) dan Google Apps Script (email myBCA) dihapus karena belum bisa digunakan. Bot Telegram kini satu-satunya konektor.
- **CI (`.github/workflows/verify.yml`):** job `Detect Changes` dan `Android Build` dihapus, sehingga APK tidak lagi dibangun; tes `connectors/gmail/tests/sync.test.cjs` dikeluarkan dari perintah `node --test`. `QA Review` dan `Report CI Failure` kini hanya menunggu `Backend & Web`. Selama ruleset `main`/`develop` masih mewajibkan `Android Build`, job pengganti `android-placeholder` bernama sama hanya melaporkan lulus; hapus job itu setelah cek wajibnya dikeluarkan dari ruleset.
- **Versi (`ops/version.py`):** `android/app/build.gradle.kts` bukan lagi target sinkron versi; batas `MINOR`/`PATCH` ≤ 99 (khusus `versionCode` Android) dihapus.
- **Backend:** pengingat mingguan kesehatan konektor BCA/GoPay di scheduler dan env `SAMSAKU_CONNECTOR_STALE_DAYS` dihapus; `GET /v1/connections` (dan `connections` di `/v1/bootstrap`) kini hanya melaporkan `telegram`. API intake generik `POST /v1/events/{source}` tetap ada tanpa klien resmi dan tertutup selama token sumbernya kosong; data bukti lama `bca`/`gopay` tidak disentuh.
- **Pengaturan:** keterangan *Status Konektor Otomatis* kini menyebut bot Telegram saja; mode contoh ikut disesuaikan.
- **Dokumen:** `README.md`, `SPEC.md`, `AGENTS.md`, `ROADMAP.md`, `docs/{API,ARCHITECTURE,DATABASE,ROADMAP,VPS_DEPLOYMENT}.md`, `docs/agents/*`, `.claude/agents/ba.md`, `.env.example`, dan `ops/test-integrations.ps1` dibersihkan dari Android/Gmail.

### Form Catat & Beranda ringkas di HP pendek

- **Form Catat muat di HP pendek (`web/styles/entry-compact.css`, `web/styles/entry.css`):** di layar setinggi `700px` ke bawah (mis. 360×640, iPhone SE 375×667) sheet dibuat setinggi layar dikurangi 8px dan jarak vertikal dipadatkan (nominal 46px, baris status 18px, catatan 34px, ikon kategori 28px, jarak numpad 4px), sehingga seluruh numpad dan tombol `Simpan` terlihat tanpa scroll (sebelumnya isi sheet harus digulir ±157px di 360×640). Target sentuh 44px dan tombol numpad 40px tetap; tinggi grid kategori tetap sama saat numpad dibuka/ditutup. Tinggi nominal kini lewat variabel `--entry-amount-h` sehingga tidak perlu `!important` baru.
- **Label `Transfer` tidak terpotong** di HP selebar `380px` ke bawah (jarak tombol jenis dan ikon alat dirapatkan; `12px` di bawah `340px`).
- **Hero lebih ringkas di HP (`web/styles/shell-hero.css`):** padding, jarak meta, pil `Aman`, dan arus kas dirapatkan; `Sisa Kas Siklus` menjadi satu baris label-kiri nilai-kanan. Tinggi Hero Beranda di 360×640 turun dari 386px ke 321px sehingga kartu pengingat ikut terlihat di layar pertama. Berlaku juga untuk Hero Tagihan, Dompet, Tabungan, dan Aset.
- **Perapian `!important`:** `padding` Hero dan `max-height` sheet HP tidak lagi `!important` (baris `!important` di `web/styles` 109 → 107); aturan mati `.hero { padding: 18px 16px 16px }` di `responsive.css` yang selama ini kalah oleh `!important` dihapus.

### Gerak halus & tampilan lebih bersih

- **Sistem gerak (`web/styles/tokens.css`, `web/styles/motion.css`, `docs/UI_UX_RULES.md` §9.4):** token kurva (`--ease-out`, `--ease-in`, `--ease-standard`) dan durasi (`--dur-fast` 140ms, `--dur-base` 220ms, `--dur-slow` 320ms), lalu satu file `motion.css` untuk umpan balik tekan tombol (skala 0,97), konten halaman yang naik 6px saat pindah halaman (`.page-stage`), dialog tengah yang muncul dengan skala halus, sheet HP yang naik penuh dari bawah, drawer desktop dari kanan, toast dari bawah, serta bar progres yang terisi sekali saat tampil (bar rasio Hero bertemu di tengah). Semua dimatikan di `prefers-reduced-motion`.
- **Animasi keluar dialog (`web/components/ui/Modal.tsx`):** tombol tutup, `Esc`, klik backdrop, dan tombol kembali kini menutup dialog dengan animasi 140ms (`MODAL_EXIT_MS` 160ms) sebelum unmount; bila pemanggil menolak menutup, dialog tampil kembali. `transition: all` pada `button` diganti daftar properti eksplisit.
- **Topbar tenang:** judul halaman di topbar desktop dan garis bawah topbar baru muncul setelah halaman digulir (*scroll-driven animation*, peningkatan progresif), sehingga judul tidak tampil dua kali di atas halaman.
- **Transaksi → Harian lebih bersih (`DailyLedgerView.tsx`, `transactions.css`):** header grup harian satu baris; total harian tanpa pil, tombol `+ Catat` per hari menjadi tombol ikon `+` berlabel aksesibel, dan di HP tanggal dipendekkan (`Rabu, 30 Des`) tanpa jumlah transaksi.
- **Form Catat di HP (`entry.css`):** jarak vertikal sheet dirapatkan sehingga baris terakhir numpad (`C`, `0`, `000`, `✓`) tidak lagi tertutup tombol `Simpan` di layar setinggi ±810px ke atas, tanpa mengubah tinggi sheet 92dvh maupun target sentuh 44px.
- **Perapian:** label pemilih bulan tidak lagi patah dua baris di HP; token bernuansa Tailwind Slate (`--surface-muted`, `--surface-hover`, `#cbd5e1`) diganti token hangat dan dijaga tes; `var(--border)` yang tidak pernah didefinisikan diganti `var(--line)`.

---

## [4.4.1] — 2026-12-11

### Rapikan categories.css di bawah 400 baris (#120)

- **Perapian CSS (`web/styles/categories.css`):** menurunkan panjang `categories.css` dari 404 menjadi 397 baris (`< 400`) dengan hanya menghapus 4 baris kosong dan 3 komentar pemisah bagian tanpa mengubah selektor, nilai, maupun blok `@media (prefers-reduced-motion: reduce)`.
- **Penutupan pelunasan §10 & blueprint (`docs/UI_UX_RULES.md`, `docs/plans/lunasi-ui-ux-s10.md`):** menghapus `categories.css` dari tabel §10 (kini hanya menyisakan `lib/demo.ts` dan `lib/domain.ts` dengan catatan *ditunda ke Epic berikutnya*), melengkapi checklist T10, dan mengubah header blueprint menjadi `Status: Selesai`.

### Pecah health.css (#119)

- **Pemecahan CSS modular (`web/styles/{health-overview,health-forecast,analytics-tree}.css`, `web/app/globals.css`):** memecah `web/styles/health.css` (515 baris) secara mekanis tanpa mengubah aturan CSS maupun blok `@media (prefers-reduced-motion: reduce)` menjadi 3 file domain (314, 154, dan 47 baris) yang diimpor tepat di posisi `health.css` (setelah `entry.css`, sebelum `planning.css`), lalu menghapus `health.css`.
- **Dokumentasi & blueprint (`docs/UI_UX_RULES.md`, `docs/ARCHITECTURE.md`, `docs/plans/lunasi-ui-ux-s10.md`):** menghapus `health.css` dari baris §9.3 di tabel §10, memperbarui daftar CSS di `ARCHITECTURE.md`, serta menandai tahap T9 selesai pada blueprint.

### Lebur v4.css ke file per domain dan hapus v4.css (#118)

- **Peleburan CSS modular (`web/styles/{shell-hero,surfaces-sheets,entry-sheet,analytics-auth}.css`, `web/app/globals.css`):** memindahkan seluruh aturan `web/styles/v4.css` (1100 baris, 67 `!important`) secara mekanis tanpa mengubah cascade maupun jumlah total `!important` (tetap 110) ke 4 file per domain (masing-masing `< 350` baris) yang diimpor tepat di posisi `v4.css` (setelah `bills-trends.css`, sebelum `entry.css`), lalu menghapus `v4.css`.
- **Dokumentasi & blueprint (`docs/UI_UX_RULES.md`, `docs/ARCHITECTURE.md`, `docs/plans/lunasi-ui-ux-s10.md`):** menghapus `v4.css` dari baris §9.3 di tabel §10, memperbarui daftar CSS di `ARCHITECTURE.md`, serta menandai tahap T8 selesai pada blueprint.

### Pecah pages.css ke file per domain (#117)

- **Pemecahan CSS modular (`web/styles/{dashboard,budgets-stats,transactions,calendar-reports,responsive,bills-trends}.css`, `web/app/globals.css`):** memecah `web/styles/pages.css` (1785 baris) secara mekanis tanpa mengubah aturan CSS maupun blok `@media print` menjadi 6 file domain (masing-masing `< 370` baris) yang diimpor tepat di posisi `pages.css` pada `globals.css`, lalu menghapus `pages.css`.
- **Dokumentasi & blueprint (`docs/UI_UX_RULES.md`, `docs/ARCHITECTURE.md`, `docs/plans/lunasi-ui-ux-s10.md`):** menghapus `pages.css` dari tabel §10, memperbarui daftar CSS di `ARCHITECTURE.md`, serta menandai tahap T7 selesai pada blueprint.

### Pecah components.css ke file per domain (#116)

- **Pemecahan CSS modular (`web/styles/{controls,hero,cards,tx-list,forms,selectors,quick-entry,modals,numpad,app-lock,sheet-actions}.css`, `web/app/globals.css`):** memecah `web/styles/components.css` (2333 baris) secara mekanis tanpa mengubah aturan CSS menjadi 11 file domain (masing-masing `< 335` baris) yang diimpor tepat di posisi `components.css` pada `globals.css`, lalu menghapus `components.css`.
- **Helper tes CSS & dokumentasi (`web/tests/cssTestHelper.ts`, `web/tests/design-tokens.test.ts`, `web/tests/layout-stability.test.ts`, `docs/UI_UX_RULES.md`, `docs/ARCHITECTURE.md`, `docs/plans/lunasi-ui-ux-s10.md`):** menambahkan helper bersama `readOrderedCssFiles()` / `readCombinedStylesCss()` sesuai urutan impor `globals.css`, memigrasikan seluruh pembacaan `components.css`/`pages.css`/`v4.css`/`health.css`/`categories.css` di kedua file tes ke helper tersebut, menghapus `components.css` dari tabel §10, memperbarui daftar CSS di `ARCHITECTURE.md`, serta menandai tahap T6 selesai pada blueprint.

### Perapian: breakpoint baku, tanda minus money(), hapus WalletStrip (#115)

- **Breakpoint baku (`web/styles/pages.css`, `web/styles/v4.css`, `web/styles/entry.css`):** mengganti seluruh media query non-baku (`630px` dan `640px` → `440px`, `800px` → `768px`) sesuai `UI_UX_RULES.md` §3.4 dan peta keputusan PO tanpa menambah jumlah baris `pages.css` maupun `v4.css` serta menjaga urutan cascade terhadap blok `440px`/`768px` yang sudah ada.
- **Tanda minus `money()` (`web/lib/format.ts`, `web/tests/core-utils.test.ts`):** mengubah `money()` agar memformat nilai negatif dengan tanda minus tipografi U+2212 (`−Rp5.000`) selaras dengan `compactMoney()`, lengkap dengan uji unit nilai negatif, nol, dan positif.
- **Hapus komponen mati & pelunasan §10 (`web/features/dashboard/WalletStrip.tsx`, `backend/tests/test_phase0_ui_foundation.py`, `docs/ARCHITECTURE.md`, `docs/UI_UX_RULES.md`, `docs/plans/lunasi-ui-ux-s10.md`):** menghapus `WalletStrip.tsx` yang tidak terpakai beserta entri tes/arsitekturnya, menghapus 3 baris pelanggaran §10 (§3.4, §2.4, `WalletStrip`), dan menandai tahap T5 selesai pada blueprint.

### Ganti rgba() dan warna literal sisa dengan token (#114)

- **Token aksen, bayangan, & backdrop (`web/styles/tokens.css`, `base.css`, `components.css`, `entry.css`, `pages.css`, `planning.css`, `v4.css`):** menambahkan token dasar `--amber-accent` (`#d97706`), `--amber-deep` (`#b45309`), `--amber-deep-fg` (`#ffffff`), `--amber-dot` (`#f59e0b`), `--positive-accent` (`#15803d`), `--brass-base` (`#c8a96e`), `--shadow-ink`, `--shadow-pine`, `--shadow-black`, `--shadow-dialog-ink`, `--backdrop-base`, dan `--backdrop-deep` dengan nilai identik di mode terang dan gelap, lalu mengganti seluruh warna literal dan `rgba()` sisa memakai token atau `color-mix(in srgb, var(--token) N%, transparent)` tanpa menambah baris pada file CSS `>= 400` baris maupun `planning.css`.
- **Tes & pelunasan §10 (`backend/tests/test_phase7_ux_and_quick_input.py`, `web/tests/design-tokens.test.ts`, `docs/UI_UX_RULES.md` §10, `docs/plans/lunasi-ui-ux-s10.md`):** memperbarui tes fase 7 agar membaca gabungan seluruh `web/styles/*.css` dan memeriksa token `--amber-deep`, menambahkan uji regresi larangan warna literal di luar `tokens.css` dan `@media print`, menghapus 2 baris pelanggaran §10 terkait warna literal/`rgba()`, dan menandai tahap T4 selesai pada blueprint.

### Token permukaan pine untuk Hero (#113)

- **Token permukaan pine Hero (`web/styles/tokens.css`, `web/styles/components.css`, `web/styles/v4.css`):** memindahkan gradien Hero (`--hero-bg`), bayangan (`--hero-shadow`), warna teks/ikon/pil/tombol Hero (`--hero-fg`, `--hero-fg-strong`, `--hero-pill-fg`, `--hero-icon-muted`, `--hero-btn-primary-fg`, `--hero-btn-primary-hover`), angka arus kas & rasio Hero (`--hero-income-fg`, `--hero-expense-fg`, `--hero-cf-in-fg`, `--hero-cf-out-fg`, `--hero-ratio-in-bg`), serta fallback permukaan tombol privasi (`--surface-muted`, `--surface-hover`) ke `tokens.css` dengan nilai identik, dan mengganti seluruh `rgba()` di blok Hero `components.css:109-315` dan `v4.css:142-225` memakai `color-mix()` tanpa menambah jumlah baris kedua file.
- **Tes & pelunasan §10 (`web/tests/design-tokens.test.ts`, `docs/UI_UX_RULES.md` §10, `docs/plans/lunasi-ui-ux-s10.md`):** menambahkan uji token Hero serta larangan warna literal di blok Hero, menghapus 4 baris pelanggaran §10 terkait Hero, dan menandai tahap T3 selesai pada blueprint.

### Aksesibilitas: kontras kode dompet, hover hapus gelap, fokus input, dan reduced-motion (#112)

- **Kontras kode dompet mode terang & gelap (`web/lib/iconCatalog.ts`, `web/components/ui/Icons.tsx`, `web/styles/base.css`):** menambahkan pasangan warna `darkBg`/`darkFg` untuk seluruh 18 kode dompet agar otomatis berganti saat `[data-theme="dark"]` lewat variabel CSS `--wallet-*`, serta menyesuaikan `AU` mode terang (`#826117`) sehingga seluruh brand lolos kontras WCAG AA ≥ 4,5:1 di kedua mode.
- **Hover tombol hapus mode gelap (`web/styles/tokens.css`, `docs/UI_UX_RULES.md` §1):** mengubah `--danger-bg-hover` mode gelap dari `#DC5448` (3,89:1) menjadi `#B33A30` (5,89:1 terhadap `#FFFFFF`).
- **Indikator fokus & *reduced motion* (`web/styles/v4.css`, `web/styles/components.css`, `web/styles/entry.css`, `web/styles/base.css`):** mengganti warna fokus input nominal & catatan form catat dari `--brass` ke `--focus-ring`, menghapus `outline: none` pada `.amount-hero-input-row input` dan `.cat-search-bar input` dengan indikator fokus `--focus-ring`, serta mematikan animasi `livePulse` dan `freshHighlight` di dalam `@media (prefers-reduced-motion: reduce)` tanpa menambah baris `components.css`/`v4.css`/`categories.css`.
- **Tes & pelunasan §10 (`web/tests/design-tokens.test.ts`, `docs/UI_UX_RULES.md` §10, `docs/plans/lunasi-ui-ux-s10.md`):** menambahkan uji kontras WCAG AA seluruh brand dompet dan `--danger-bg-hover` gelap, uji selektor fokus serta *reduced motion*, menghapus 5 baris pelanggaran §10 yang telah lunas, dan memperbarui checklist tahap T2 pada blueprint.

### Blueprint pelunasan pelanggaran UI/UX §10 (#111)

- **Blueprint multi-tahap (`docs/plans/lunasi-ui-ux-s10.md`):** menyusun rencana bersama T1–T10 Epic #110 lengkap dengan checklist status, peta breakpoint final keputusan PO (`630px`/`640px` → `440px`, `800px` → `768px`) beserta daftar blok yang berpotensi bertabrakan, urutan impor akhir `web/app/globals.css`, metode bukti `diff` pemecahan CSS, keputusan PO (`67 !important` di `v4.css`, izin ubah tes `test_phase7_ux_and_quick_input.py`, penundaan `lib/demo.ts` & `lib/domain.ts`), dan inventaris terverifikasi tes yang membaca CSS per nama file.

### Audit & revisi aturan UI/UX

- **`docs/UI_UX_RULES.md` ditulis ulang lebih ringkas:** tiap bagian dibagi **Wajib** (bisa dicek dari kode, boleh jadi `[BLOCKER]` QA) dan **Panduan** (paling berat `[NIT]`). Bahasa dibuat lugas tanpa emoji, panah, maupun nama-nama jualan, tabel warna terang dan gelap digabung, dan kontradiksi diperbaiki (form catat kini tepat 6 bagian, bukan "maksimal 5" berisi 6 butir). Batas `< 400` baris disamakan dengan `AGENTS.md` untuk semua file `web/`. Aturan tombol dari SAM-72 sampai SAM-74 (urutan footer `FormActions`, label tetap saat memproses, hapus dua langkah, ruang untuk elemen muncul-hilang, target sentuh 44px) dipindah ke §6; komentar kode yang merujuk §10 ikut diperbarui.
- **Aturan baru:** warna literal (termasuk `rgba()`) hanya di `tokens.css`, ikon hanya dari `lucide-react` tanpa emoji di antarmuka, tombol destruktif lewat `.btn.danger`, palet grafik, breakpoint baku, format Rupiah lewat `lib/format.ts`, indikator fokus, *reduced motion*, semua dialog lewat `Modal.tsx`, dan larangan logo resmi bank/e-wallet.
- **Daftar pelanggaran lama (§10):** hasil audit (warna Tailwind di CSS, 58 `rgba()` literal, hover tombol hapus mode gelap 3,89:1, fokus input nominal/catatan memakai `--brass`, kode dompet tak terbaca di mode gelap, `outline: none` di input nominal, animasi tanpa *reduced motion*, file CSS/lib > 400 baris, `WalletStrip.tsx` tak terpakai) dicatat per lokasi agar tidak memblokir PR yang tidak menyentuhnya.
- **Aksesibilitas warna (`web/styles/tokens.css`, `base.css`):** indikator fokus pindah dari `--brass` (2,06:1, gagal WCAG) ke token baru `--focus-ring` (pine di mode terang, emas di mode gelap, emas terang di atas Hero). `--muted` terang `#61706b` menjadi `#5b6a65` dan `--warn-fg` terang `#a86214` menjadi `#9e5b12` agar lolos AA 4,5:1. Font `Plus Jakarta Sans` yang tidak pernah dimuat dihapus dari `--body`.
- **`SPEC.md` §4:** deskripsi Beranda dikoreksi sesuai kode (Hero, satu kartu pengingat, 5 transaksi terakhir, tanpa strip dompet), dan detail isi Analisa (chip pos grafik laju, garis proyeksi, porsi induk = 100%) dipindah dari `UI_UX_RULES.md` ke SPEC.

---

## [4.4.0] — 2026-12-11

### Kesehatan: kartu Rencana vs Pemasukan & daftar Rekomendasi (#97)

- **Kartu Rencana vs Pemasukan (`web/features/analytics/health/CoverageCard.tsx`, `web/lib/health.ts`):** menampilkan `coverage.income_planned` beserta sumber dasarnya, rincian `bills_fixed`, `bills_installments`, `budgets_flexible`, `goals_monthly`, dan `leftover`, serta teks status sesuai `coverage.status` (`Tertutup`, `Ketat`, `Defisit`, `Belum ada pemasukan`) dengan tautan cepat ke halaman Anggaran (tanpa CRUD di tab Kesehatan).
- **Daftar Rekomendasi datar bersekat (`web/features/analytics/health/RecommendationsCard.tsx`, `web/lib/health.ts`):** menampilkan seluruh `health.insights` dalam satu daftar datar bersekat (tanpa kartu bersarang) dengan subjudul `Perlu tindakan`, `Perhatikan`, dan `Kabar baik`, serta menjaga baris ber-`action_page` tetap dapat diketuk.
- **Penataan `HealthScoreCard` & `HealthPanel` (`web/features/analytics/health/HealthScoreCard.tsx`, `HealthPanel.tsx`, `web/styles/health.css`):** mengeluarkan daftar insight dari `HealthScoreCard` (kini fokus pada skor + 4 rasio dengan `fmtBalance` untuk saldo) dan menata urutan `HealthPanel` menjadi *Skor → Rencana vs Pemasukan → Rekomendasi → 50/30/20 → Proyeksi 30 hari → Pola Belanja*.
- **Tes & penutupan blueprint (`web/tests/health-panel-cards.test.ts`, `SPEC.md`, `docs/ARCHITECTURE.md`, `docs/plans/analisa-v2.md`):** menambahkan uji urutan `HealthPanel`, teks status coverage, pengelompokan insight, serta larangan kartu bersarang, dan menandai blueprint Analisa v2 `Status: Selesai` (T1–T9).

### Kesehatan: insight baru yang menjaga kesehatan keuangan (#96)

- **Insight Kesehatan proaktif (`backend/app/services/health.py`, `web/lib/demoHealth.ts`):** menambahkan 5 insight baru pada `build_health_insights` (`projected-over-income` [warning], `no-income-yet` [info], `emergency-no-goal` [info], `saving-rate-good` [positive], dan `category-rising` [info] untuk kategori root ≥ 130% rata-rata siklus lengkap terakhir dengan selisih ≥ Rp100.000) tanpa menambah query SQL pada `GET /v1/analytics/health` maupun mengubah teks insight lama, disertai paritas mock sandbox.
- **Batas & urutan insight (`backend/app/services/health.py`):** daftar akhir `insights` kini dibatasi maksimal 8 butir berurutan `action > warning > info > positive` dengan maksimal 2 butir `positive`.
- **Tes & dokumentasi (`backend/tests/test_financial_health.py`, `SPEC.md`, `docs/plans/analisa-v2.md`):** menambahkan uji positif & negatif untuk kelima insight baru serta uji batas 8 insight / urutan severity, dan menandai tahap T8 selesai pada blueprint.

### Tren: sorotan naratif & penanda siklus berjalan (#95)

- **Sorotan naratif tab Tren (`web/lib/trendHighlights.ts`, `web/features/analytics/TrendCashflowCard.tsx`, `web/features/analytics/TrendsPanel.tsx`, `web/styles/pages.css`):** menambahkan fungsi murni `buildTrendHighlights(trends)` yang menghasilkan maksimal 3 kalimat siap baca (pengeluaran siklus lengkap terakhir vs `averages.expense` atau `Belum ada siklus lengkap untuk dibandingkan` bila `cycles_counted = 0`, kategori akar dengan `change_percent` naik terbesar `≥ 15%`, dan delta kekayaan bersih menghormati mode privasi `fmtBalance`) dan menampilkannya sebagai daftar datar bersekat garis halus tanpa kartu bersarang di atas grafik Arus Kas.
- **Penanda siklus berjalan & modularisasi (`web/features/analytics/TrendCashflowCard.tsx`, `TrendsPanel.tsx`, `web/styles/pages.css`):** memecah kartu Arus Kas dari `TrendsPanel.tsx` agar setiap file tetap `< 400` baris, serta membedakan kolom siklus berjalan pada grafik SVG Arus Kas dengan batang tersamar (`.is-running`) dan sub-label `berjalan` di bawah nama bulannya.
- **Tes & dokumentasi (`web/tests/trend-highlights.test.ts`, `SPEC.md`, `docs/ARCHITECTURE.md`, `docs/plans/analisa-v2.md`):** menambahkan uji unit untuk `buildTrendHighlights`, `isRunningCycle`, posisi sorotan, penanda `berjalan`, serta batas panjang file `< 400` baris, dan menandai tahap T7 selesai pada blueprint.

### Siklus Ini: ringkasan status siklus & pemecahan AnalyticsView (#94)

- **Ringkasan status siklus (`web/lib/cycleStatus.ts`, `web/features/analytics/CycleBridge.tsx`, `web/styles/v4.css`):** menambahkan fungsi murni `buildCycleStatus(summary, todayIso)` dan menampilkannya sebagai satu baris teks + nominal yang tenang di atas *Cashflow Bridge* (tanpa kartu bersarang maupun badge tambahan): menampilkan status laju & sisa aman harian pada siklus aktif (`on_track`, `ahead`, `over`, `no_budget`, `income = 0`) serta rangkuman surplus/defisit hasil siklus saat melihat siklus lampau.
- **Modularisasi `AnalyticsView` (`web/features/analytics/AnalyticsView.tsx`, `CycleBridge.tsx`, `CategoryRowsCard.tsx`):** memecah `AnalyticsView.tsx` menjadi komponen terfokus `< 400` baris tanpa mengubah perilaku `SpendingPaceChart`, `CategoryDrillSheet`, maupun `IncomeBreakdownSheet`.
- **Tes & dokumentasi (`web/tests/analytics-cycle.test.ts`, `SPEC.md`, `docs/ARCHITECTURE.md`, `docs/plans/analisa-v2.md`):** menambahkan uji unit untuk seluruh kondisi `buildCycleStatus` dan menandai tahap T6 selesai pada blueprint.

### Siklus Ini: bandingkan dengan periode yang sama di siklus lalu (#93)

- **Pembanding periode sama di backend (`backend/app/services/summary.py`):** `summary.previous` (pada `/v1/bootstrap` dan `/v1/summary`) kini menyertakan field additive `income_same_period`, `expense_same_period`, dan `by_category_id_same_period` yang dihitung dari hari ke-1 s.d. `min(N, panjang siklus lalu)` (WIB) saat siklus aktif — tanpa menambah query SQL (`test_performance.py` tetap `≤ 17` query) — dan sama dengan total penuh di luar siklus aktif.
- **Tab Siklus Ini & sandbox demo (`web/features/analytics/AnalyticsView.tsx`, `web/lib/analyticsCycle.ts`, `web/lib/domain.ts`, `web/lib/demoAnalytics.ts`, `web/lib/demo.ts`):** label pembanding pada *Cashflow Bridge* menjadi `Lalu (s.d. hari ke-N): RpX`, delta kategori `vs lalu` memakai `by_category_id_same_period` lewat `rollupPreviousSamePeriod` saat siklus aktif, `Rasio ditabung` menampilkan `Belum ada pemasukan` bila `income = 0`, dan mode sandbox demo ikut mengirimkan field periode sama.
- **Tes & dokumentasi (`backend/tests/test_analytics_tahap2.py`, `web/tests/analytics-cycle.test.ts`, `SPEC.md`, `docs/API.md`, `docs/plans/analisa-v2.md`):** menambahkan uji regresi siklus lalu lebih pendek (Feb) saat `N` melebihi panjangnya, uji rollup periode sama di web, dan menandai tahap T5 selesai pada blueprint.

### Kesehatan: proyeksi 30 hari realistis & tanggal insight terbaca (#92)

- **Proyeksi kas 30 hari (`backend/app/services/health.py`, `backend/app/services/health_patterns.py`):** `forecast.avg_daily_spend` kini membagi belanja non-tagihan pada jendela 3 siklus lengkap dengan `min(hari penuh jendela, max(14, hari sejak transaksi pertama di jendela))` agar pengguna dengan riwayat singkat mendapat laju harian yang realistis, dan `cash_forecast` memicu `payday_day` yang melebihi panjang bulan (mis. tanggal 29–31) pada hari terakhir bulan tersebut.
- **Format tanggal insight Bahasa Indonesia (`backend/app/services/health.py`):** judul insight `forecast-negative` dan `budget-overrun-soon` kini menampilkan tanggal terbaca manusia (`15 Des`, atau `15 Des 2027` bila tahunnya berbeda dari hari ini) tanpa menambah query SQL pada `GET /v1/analytics/health`.
- **Tes & dokumentasi (`backend/tests/test_financial_health.py`, `SPEC.md`, `docs/API.md`, `docs/plans/analisa-v2.md`):** menambahkan uji regresi untuk pengguna berriwayat 20 hari dan 5 hari, gajian tanggal 31 pada bulan 30 hari dan Februari (biasa & kabisat), serta format tanggal insight lintas Des→Jan, dan menandai tahap T4 selesai pada blueprint.

### Kesehatan: skor, rasio cicilan, dan status target yang konsisten (#91)

- **Konsistensi diagnosis Kesehatan (`backend/app/services/health.py`):** `GET /v1/analytics/health` kini mengembalikan `score = null` bila rasio ber-grade valid (selain `unknown`) kurang dari 2, mengecualikan cicilan lunas (`remaining_installments == 0`) dari `bills.monthly_installments` dan `bills.monthly_total` agar selaras dengan `coverage`, serta menetapkan status target tabungan `on_track` hanya bila rata-rata sisa bersih `≥` total `monthly_suggestion` semua target yang belum tercapai (`remaining > 0`) tanpa menambah query SQL.
- **Tampilan cincin skor kosong & sandbox demo (`web/features/analytics/health/HealthScoreCard.tsx`, `web/styles/health.css`, `web/lib/demoHealth.ts`):** menampilkan teks `Data belum cukup` di dalam cincin skor saat `score` bernilai `null` dan menyelaraskan perhitungan skor, cicilan lunas, serta status target pada mode demo.
- **Tes & dokumentasi (`backend/tests/test_financial_health.py`, `web/tests/health-score-consistency.test.ts`, `SPEC.md`, `docs/API.md`, `docs/plans/analisa-v2.md`):** menambahkan uji regresi untuk 0/1/2 rasio valid, cicilan lunas, dan 2 target tabungan, serta memperbarui spesifikasi dan checklist blueprint T3.

### Tren: rata-rata & perubahan kategori hanya dari siklus lengkap (#90)

- **Rata-rata siklus lengkap & rasio tabungan tertimbang (`backend/app/services/analytics.py`):** `GET /v1/analytics/trends` kini menghitung `averages.income`, `averages.expense`, dan `averages.saving_rate` (tertimbang `round(100 × sum(income − expense) / sum(income))` atas siklus lengkap berpemasukan `> 0`) hanya dari siklus lengkap (`end < hari ini WIB` dan berisi transaksi), menambahkan field `averages.cycles_counted` (`0` bila belum ada siklus lengkap), serta mengeluarkan siklus berjalan dari perbandingan `change_percent` pada seluruh node `category_trends`.
- **Label siklus lengkap di tab Tren & sandbox demo (`web/features/analytics/TrendsPanel.tsx`, `web/lib/domain.ts`, `web/lib/demoAnalytics.ts`, `web/lib/demo.ts`):** kartu rata-rata menampilkan `Rata-rata N siklus lengkap` (atau `Belum ada siklus lengkap` bila `cycles_counted = 0`), dan mode demo menyertakan `cycles_counted` serta perhitungan tertimbang yang selaras.
- **Tes & dokumentasi (`backend/tests/test_trends_averages.py`, `web/tests/trends-averages.test.ts`, `SPEC.md`, `docs/API.md`, `docs/plans/analisa-v2.md`):** menambahkan uji regresi siklus berjalan/masa depan, rasio tabungan tertimbang, kondisi nol siklus lengkap, dan `change_percent` kategori, serta memperbarui spesifikasi dan checklist blueprint T2.

### Blueprint Analisa v2: definisi kanonik perhitungan & rencana UI (#89)

- **Blueprint Analisa v2 (`docs/plans/analisa-v2.md`):** menambahkan blueprint multi-tahap T1–T9 untuk Epic #88 berisi Checklist Status, Penyimpangan dari Rencana, Asumsi Belum Terverifikasi, Keputusan Terbuka (termasuk inkonsistensi `source="reconcile"` antara `health.py` dan `summary.py`/`analytics.py`), invarian performa VPS (`0` migrasi, `0` lock `GET`, `/v1/bootstrap <= 17` query, field API additive, halaman selain Analisa tetap), serta definisi kanonik siklus lengkap, rasio tabungan tertimbang, dan perbandingan periode sama.

---

## [4.3.0] — 2026-12-10

### Migrasi FormActions: Tinjauan, Transaksi, Beranda, panel sisa (#74)

- **Migrasi footer `FormActions` (`web/features/reviews/{ReviewModal,ReviewsView}.tsx`, `web/features/transactions/{TransactionDetailModal,CategoryPicker}.tsx`, `web/features/dashboard/SmartInsightStrip.tsx`, `web/features/budgets/{BillsPanel,BudgetsView}.tsx`, `web/styles/components.css`):** menyeragamkan sisa footer dan baris tombol ke komponen `FormActions` (urutan standar, tombol sama lebar di mobile, konfirmasi hapus dua langkah, label stabil saat `busy` tanpa `'Menyimpan…'` / `'Menghapus…'` / `'Mengirim…'`, dan menghapus inline style `marginTop` pada baris tombol) tanpa mengubah handler maupun pemanggilan API.
- **Tes & penutupan blueprint (`web/tests/form-actions.test.ts`, `docs/plans/ui-konsistensi.md`):** menambahkan tes unit T10 (#74), melengkapi Checklist Status T1–T10, dan menutup blueprint `ui-konsistensi.md` (`Status: Selesai`).

### Migrasi FormActions: Master, Kategori, Pengaturan, Profil (#73)

- **Migrasi footer `FormActions` (`web/features/masters/{CategoryEdit,MasterForm,MerchantRulesPanel,ReconcileAccountModal}.tsx`, `web/features/categories/{AddCategoryModal,CategoryDetailSheet}.tsx`, `web/features/settings/{AppLockSection,BackupCard,BackupRestoreSection,DangerZone,SettingsView}.tsx`, `web/features/profile/UserAccessPanel.tsx`):** menyeragamkan seluruh footer tombol form/sheet ke komponen `FormActions` dengan urutan standar, tombol sama lebar di mobile, label stabil saat `busy` (`aria-busy="true"` + *spinner*, tanpa `'Menyimpan…'` / `'Menyesuaikan…'` / `'Memverifikasi…'` / `'Memulihkan…'`), serta menghapus inline style `justifyContent`/`margin` pada baris tombol tanpa mengubah handler maupun pemanggilan API.
- **Tes & blueprint (`web/tests/form-actions.test.ts`, `docs/plans/ui-konsistensi.md`):** menambahkan tes unit T9 (#73) untuk memverifikasi pemakaian `FormActions`, ketiadaan label busy lama maupun inline `justifyContent`, dan menandai Tahap T9 selesai.

### Catat Transaksi: target sentuh 44px & anti-geser pesan error (#72)

- **Target sentuh & stabilitas form Catat Transaksi (`web/styles/entry.css`, `web/features/transactions/EntryForm.tsx`):** menaikkan tinggi minimal `.entry-v4-segments button`, `.entry-v4-pill`, dan `.icon-btn` di form Catat ke `44px` pada layar mobile (`<= 768px`) dengan menghapus override `34px`, mempertahankan pengecualian tombol numpad `40px` pada tinggi layar `<= 780px`, memindahkan tampilan pesan error ke `.entry-v4-status-line` bertinggi tetap (`36px`, muat 2 baris penuh dan dapat digulir tanpa elipsis, `role="alert"`) sehingga tidak menggeser numpad maupun tombol `Simpan`, serta memosisikan `EntryQuickTextBar` mengambang di bawah topbar agar tidak mendorong tata letak form.
- **Tes & blueprint (`web/tests/layout-stability.test.ts`, `docs/plans/ui-konsistensi.md`):** menambahkan tes unit T8 (#72), menandai Tahap T8 dan baris *Form Catat Transaksi* pada tabel *Audit Layout Shift* selesai, serta mencatat perilaku viewport sangat pendek `360x640` di bagian *Penyimpangan dari Rencana*.

### Catat Transaksi: footer tombol konsisten & label stabil (#71)

- **Footer form Catat Transaksi (`web/features/transactions/EntryFormFooter.tsx`, `EntryForm.tsx`, `web/styles/entry.css`):** menulis ulang `EntryFormFooter` menggunakan logika `web/lib/formActions.ts` (`orderFormActions`, `getBusyButtonState`) untuk menata urutan tombol `Hapus` (kiri, mode edit) → `+ Simpan & Lagi` (mode tambah baru) → `Simpan`/`Simpan Perubahan` (paling kanan), menjaga label tombol tetap stabil saat `busy` (`aria-busy="true"`, `disabled`, *spinner*, tanpa `'Menyimpan…'`), serta menampilkan konfirmasi hapus dua langkah dengan teks peringatan di baris tersendiri di atas tombol `Batal` dan `Ya, hapus` tanpa mengubah alur submit/hapus maupun `keepOpenAfterSubmit`.
- **Tes & dokumentasi (`web/tests/form-actions.test.ts`, `docs/ARCHITECTURE.md`, `docs/plans/ui-konsistensi.md`):** menambahkan tes unit untuk `EntryFormFooter` & `EntryForm`, memperbarui ringkasan modul `transactions/`, dan menandai Tahap T7 (#71) selesai.

### Komponen FormActions + migrasi footer Anggaran, Tagihan, Aset (#70)

- **Komponen & logika `FormActions` (`web/components/ui/FormActions.tsx`, `web/components/ui/index.ts`, `web/lib/formActions.ts`, `web/styles/components.css`):** menambahkan komponen footer tombol standar sesuai `docs/UI_UX_RULES.md` §10 dengan urutan destruktif di kiri → sekunder → utama paling kanan, tombol sama lebar pada layar mobile (`<= 768px`), label stabil saat `busy` (`aria-busy="true"`, `disabled`, *spinner*), serta konfirmasi hapus dua langkah dengan teks peringatan di baris tersendiri.
- **Migrasi footer Anggaran, Tagihan, dan Aset (`web/features/budgets/{BudgetFormModal,BillFormModal,BillPayModal,BudgetTransferModal,GoalActionModal,GoalsPanel,MonthPlanCard,SchemeWizardModal,SchemeManageTab}.tsx`, `web/features/bills/BillDetailSheet.tsx`, `web/features/assets/ValuationModal.tsx`):** menyeragamkan seluruh footer form/sheet ke `FormActions`, menghapus label `'Menyimpan…'` / `'Yakin hapus?'` serta inline style `justifyContent` pada baris tombol tanpa mengubah handler maupun pemanggilan API.
- **Tes & dokumentasi (`web/tests/form-actions.test.ts`, `web/tests/layout-stability.test.ts`, `docs/ARCHITECTURE.md`, `docs/plans/ui-konsistensi.md`):** menambahkan tes unit logika `formActions` + pemindaian label lama, memperbarui struktur modul di arsitektur, dan menandai Tahap T6 (#70) selesai.

### Perbaiki pergeseran tata letak: Rencana, Harta, Kategori, Profil, Login (#69)

- **Anggaran, Tagihan, Tabungan & Kategori (`MonthPlanCard.tsx`, `BillsPage.tsx`, `GoalsPanel.tsx`, `SchemeWizardModal.tsx`, `CategoriesPage.tsx`, `web/styles/categories.css`, `components.css`):** memesan ruang pesan error via `<ErrorNote reserveSpace />`, mempertahankan label tombol saat `busy` (`Simpan`, `Lunas`, `Simpan Target`) dengan *spinner* + `aria-busy`, memberi `min-height: 180px` pada `.scheme-loading-state`, serta menetapkan `min-width: 82px` pada tombol `Atur`/`Selesai` (`.cat-manage-btn`).
- **Profil — Laporan, Impor, Backup, Pengaturan & Kelola User (`ReportsView.tsx`, `ImporterView.tsx`, `BackupCard.tsx`, `SettingsView.tsx`, `AppLockSection.tsx`, `DangerZone.tsx`, `UserAccessPanel.tsx`, `web/styles/pages.css`, `components.css`):** menyelaraskan tinggi status pratinjau laporan (`.report-preview-status` `min-height: 360px`), menyatukan pesan sukses/error/busy ke slot bertinggi tetap (`.status-feedback-slot` `min-height: 44px` & `.success.is-empty`), mempertahankan slot kode tautan Telegram (`.tg-code-box` `min-height: 76px` + `.is-empty`), dan menjaga label tombol tetap stabil saat `busy`.
- **Login & Kunci PIN (`AuthScreen.tsx`, `AppLockOverlay.tsx`, `web/styles/components.css`):** memesan ruang `<ErrorNote reserveSpace />` pada form autentikasi dan `.app-lock-error` (`min-height: 20px` + `.is-empty`) di atas keypad PIN, serta menjaga label tombol submit tetap stabil saat `busy` dengan *spinner* + `aria-busy`.
- **Tes unit & blueprint (`web/tests/layout-stability.test.ts`, `docs/plans/ui-konsistensi.md`):** menambahkan pengujian anti layout shift T5 (#69) dan menandai seluruh baris T5 pada tabel *Audit Layout Shift* serta Checklist Status selesai.

### Perbaiki pergeseran tata letak: Beranda, Transaksi, Analisa (#68)

- **Beranda (`web/features/dashboard/DashboardView.tsx`, `SmartInsightStrip.tsx`, `web/styles/components.css`, `v4.css`):** mempertahankan slot `.hero-safe-pill` (`.is-hidden` dengan `visibility: hidden` + `pointer-events: none`) dan `.hero-ratio-track` (`.is-empty` dengan `visibility: hidden`) agar tinggi kartu Hero tetap stabil saat berpindah siklus, serta menjaga label tombol `Simpan 1-Klik` tetap stabil saat `busy` dengan *spinner* + `aria-busy`.
- **Transaksi (`web/features/transactions/TransactionsToolbar.tsx`, `TransactionsView.tsx`, `web/styles/pages.css`):** mempertahankan tab `Kalender` & `Mingguan` dalam keadaan `disabled` saat `scope === "all"` agar tab `Tinjauan` tidak bergeser, memesan ruang tombol clear `X` (`.tx-search-clear.is-hidden`), menetapkan `min-width: 156px` pada `.tx-summary-count`, serta memesan ruang pesan error lintas siklus (`.tx-global-error` dengan `min-height: 20px` + `.is-empty`).
- **Analisa (`web/features/analytics/TrendsPanel.tsx`, `health/HealthPanel.tsx`, `SpendingPaceChart.tsx`, `web/styles/health.css`):** menyelaraskan tinggi status memuat tab Tren & Kesehatan lewat `.card.loading.analytics-panel-loading` (`min-height: 420px`), mempertahankan slot `.health-live-notice` (`min-height: 56px` + `.is-hidden`), serta memesan ruang baris `.pace-status` (`min-height: 19px` + `.is-empty`).
- **Tes unit & blueprint (`web/tests/layout-stability.test.ts`, `docs/plans/ui-konsistensi.md`):** menambahkan pengujian anti layout shift T4 (#68) dan menandai seluruh baris T4 pada tabel *Audit Layout Shift* serta Checklist Status selesai.

### Hilangkan pergeseran tata letak global (gutter, Bulan Ini, pil sinkron, kartu memuat) (#67)

- **Anti layout shift global (`web/styles/base.css`, `web/styles/components.css`, `web/components/layout/AppChrome.tsx`, `web/components/ui/FormControls.tsx`):** menetapkan `scrollbar-gutter: stable` pada `html` saja agar pembukaan `Modal` tidak menggeser lebar layar desktop, mempertahankan slot tombol `Bulan Ini` di `CyclePickerControl` dengan `.cycle-today-btn.is-hidden` (`visibility: hidden` + `pointer-events: none`, `aria-hidden="true"`, `tabIndex={-1}`), memberi `min-width: 104px` pada `.syncing-pill`, menetapkan `min-height: 240px` pada `.card.loading`, serta menambahkan prop opsional `reserveSpace` pada `ErrorNote`.
- **Tes unit & blueprint (`web/tests/layout-stability.test.ts`, `docs/plans/ui-konsistensi.md`):** menambahkan pengujian statis untuk seluruh aturan anti layout shift global dan menandai seluruh baris T3 pada tabel *Audit Layout Shift* serta Checklist Status selesai.

### Token kontrol: radius, target sentuh 44px, warna tanpa hardcode (#66)

- **Token kontrol & tema (`web/styles/tokens.css`, `components.css`, `base.css`, `pages.css`):** menambahkan token `--danger-bg`, `--danger-bg-hover`, `--danger-fg`, dan `--shadow-control` pada tema terang dan gelap; menyelaraskan radius `.btn`/`.month-btn` ke `var(--radius-control)`, `.btn.sm` ke `12px`, judul `.page-heading h1` ke `clamp(20px, 2.2vw, 24px)`, target sentuh mobile (`<= 768px`) minimal `44px` untuk `.btn`/`.btn.sm`/`.month-btn`/`.icon-btn`, serta mengganti warna/bayangan hardcode Tailwind Slate (`#dc2626`, `#b91c1c`, `rgba(15, 23, 42, ...)`).
- **Tes pemindai token CSS (`web/tests/design-tokens.test.ts`):** menambahkan tes unit yang memindai seluruh `web/styles/*.css` terhadap warna hardcode terlarang serta memverifikasi ketersediaan token di tema terang/gelap dan aturan kontrol utama.
- **Blueprint (`docs/plans/ui-konsistensi.md`):** memperbarui status Tahap T2 (#66) pada Checklist Status.

### Konvensi Pola Tombol, Anti Layout Shift, blueprint & audit semua halaman (#65)

- **Konstitusi UI/UX (`docs/UI_UX_RULES.md`):** menambahkan §10 *Pola Tombol & Anti Layout Shift* (urutan footer aksi destruktif di kiri, `Batal` lalu aksi utama paling kanan, tombol sama lebar di `<= 768px`, label stabil saat `busy` dengan *spinner* + `aria-busy`, konfirmasi hapus dua langkah dengan teks peringatan di baris sendiri, elemen kondisional wajib memesan ruang), menegaskan token radius `var(--radius-control)` / `.btn.sm` `12px`, target sentuh `44px` di `<= 768px` untuk `.btn`/`.icon-btn`/`.month-btn`, judul halaman `h1` `clamp(20px, 2.2vw, 24px)`, serta menyelaraskan §8 Catat Transaksi (urutan submit bar `Hapus` · `+ Simpan & Lagi` · `Simpan`, label `Simpan` tetap saat `busy`, segmen/kapsul `>= 44px`, dan pengecualian numpad `40px` di tinggi `<= 780px`).
- **Blueprint & Audit (`docs/plans/ui-konsistensi.md`):** membuat blueprint tahap T1–T10 beserta Checklist Status, tabel *Audit Layout Shift* terverifikasi untuk seluruh halaman dan form Catat Transaksi, bagian *Penyimpangan dari Rencana*, dan *Asumsi Belum Terverifikasi*.

---

## [4.2.0] — 2026-12-10

### Sheet rincian kategori di halaman Kategori (#58)

- **Sheet rincian di tempat (`web/features/categories/CategoryDetailSheet.tsx`, `CategoriesPage.tsx`, `web/styles/categories.css`):** mengetuk baris kategori kini membuka sheet rincian berbasis `Modal` (`variant="sheet"`, dimuat dengan `next/dynamic`) yang menampilkan ikon *squircle* + nama kategori, total siklus ini termasuk seluruh subkategori (`rollupStat`), selisih vs siklus lalu (`categoryCycleDelta`), ringkasan anggaran/terpakai/sisa bila ada, sifat (`NATURE_LABELS`), tombol `Ubah kategori` dan `Tambah subkategori`, serta daftar transaksi siklus ini memakai `TxList` tanpa request HTTP baru.
- **Penerusan detail transaksi (`web/components/layout/PageContent.tsx`):** meneruskan prop `onOpenTx` ke `CategoriesPage` agar mengetuk transaksi di sheet rincian langsung membuka detail transaksi yang sudah ada.
- **Helper filter & tes unit (`web/features/categories/categoryStats.ts`, `web/tests/categories-stats.test.ts`):** menambahkan helper murni `categoryTransactions` (mencakup turunan & split non-fee, mengabaikan `transfer` dan `pending`) beserta pengujian konsistensi nominal terhadap `rollupStat`.

### Header ringkasan siklus dan empty state halaman Kategori (#57)

- **Header ringkasan siklus (`web/features/categories/CategoriesPage.tsx`, `categoryStats.ts`, `web/styles/categories.css`):** mengganti teks kecil `Bulan ini <total>` menjadi blok ringkasan tanpa box-in-a-box berisi total siklus ini (`tabular-nums`), selisih vs siklus lalu memakai `categoryCycleDelta` (disembunyikan bila data siklus lalu belum ada), serta hitungan `N kategori aktif` dari helper murni `activeCategoryCount`.
- **Empty state & target sentuh mobile (`CategoriesPage.tsx`, `categories.css`):** bila jenis aktif belum punya kategori non-arsip, pohon diganti empty state ber-CTA `Tambah kategori` yang membuka `AddCategoryModal` tanpa tertukar dengan pesan pencarian kosong; kontrol header dan toolbar memenuhi `min-height`/`min-width` ≥ 44px pada layar ≤ 768px.
- **Tes unit (`web/tests/categories-stats.test.ts`):** menambahkan pengujian `activeCategoryCount` untuk kategori induk, subkategori, kategori arsip, dan jenis kosong.

### Baris pohon kategori: bar progres anggaran/porsi dan selisih vs siklus lalu (#56)

- **Bar progres & selisih siklus (`web/features/categories/CategoryTreeRow.tsx`, `categoryStats.ts`, `web/styles/categories.css`):** baris kategori dengan nominal > 0 kini menampilkan bar progres tipis di bawah nama (memakai persen & status anggaran bila beranggaran, atau porsi terhadap total jenis dengan warna netral bila tidak beranggaran) serta teks selisih dibanding siklus lalu (`▲`/`▼` + nominal ringkas atau `baru`, otomatis tersembunyi bila data siklus lalu belum tersedia, dengan warna semantik terbalik untuk pengeluaran vs pemasukan).
- **Modularisasi & performa (`web/features/categories/CategoriesPage.tsx`):** render baris pohon dipindah ke `CategoryTreeRow.tsx` dan rollup siklus lalu (`rollupPreviousByCategory`) dihitung sekali per render lewat `useMemo` tanpa request HTTP baru.
- **Tes unit (`web/tests/categories-stats.test.ts`):** menambahkan pengujian untuk porsi persen, batas persen anggaran, deteksi siklus lalu kosong/undefined, rollup induk + subkategori, dan arah warna `expense` vs `income`.

### Penutup Tahap 2B: alur rilis disederhanakan setelah uji v4.1.0

- **`.github/workflows/release.yml`:** pemicu CI manual (`workflow_dispatch` `verify.yml`) dan izin `actions: write` dihapus. Uji v4.1.0 menunjukkan PR buatan bot tetap memicu CI `pull_request` dalam status *menunggu persetujuan*, dan run itu menutupi run pemicu manual sehingga PR terblokir meski cek sudah hijau. Kini PO cukup menekan **Approve and run workflows**.
- **Teks PR rilis & PR balik (`.github/scripts/rilis.cjs`)**, **README** (*Merilis `develop → main`*), dan **AGENTS.md §5** menyebut langkah *Approve and run workflows* serta syarat pengaturan repo *Allow GitHub Actions to create and approve pull requests*.
- **Blueprint `docs/plans/ai-team-pipeline.md`:** Tahap 2B ditandai selesai; hasil uji A10–A12 dicatat.

---

## [4.1.0] — 2026-12-09

### Perbaikan workflow Release: dasar "sejak rilis terakhir"

- **`.github/workflows/release.yml`:** tiket untuk level `auto` kini dihitung sejak tag versi yang sedang berlaku (`v<VERSION>`), dengan `main` sebagai cadangan sebelum ada tag. Tombol Release tidak lagi gagal *"develop tidak punya commit baru"* setelah rilis manual memasukkan `develop` ke `main`; ada-tidaknya yang dirilis kini hanya ditentukan oleh entri `[Belum dirilis]` di CHANGELOG.

### Workflow rilis `develop → main` dengan tag & GitHub Release (Tahap 2B-2)

- **`.github/workflows/release.yml`:** tombol *Run workflow* (dari `develop`, level `auto`/`patch`/`minor`/`major`) menaikkan `VERSION`, mengompilasi CHANGELOG, mendorong branch `release/vX.Y.Z`, membuka PR ke `main`, dan memicu CI-nya lewat `workflow_dispatch` (PR buatan `GITHUB_TOKEN` tidak memicu CI sendiri). Setelah PO merge: tag `vX.Y.Z` + GitHub Release dari catatan CHANGELOG, lalu PR balik `main → develop`.
- **Level `auto`:** dihitung dari label `release:*` tiket yang ditautkan (`Closes #n`) PR yang masuk `develop` sejak rilis terakhir (major > minor > patch; tanpa label = patch).
- **Pengaman:** ditolak bila tidak dijalankan dari `develop`, tidak ada commit/entri `[Belum dirilis]` baru, tag atau branch rilis sudah ada (PR balik sebelumnya belum di-merge), atau nama branch rilis tidak cocok dengan `VERSION` saat penerbitan.
- **`.github/scripts/rilis.cjs` (+ `rilis.test.cjs`):** aturan level dan teks PR dites tanpa memanggil GitHub; ditambahkan ke daftar tes Node (CI, AGENTS.md §4, README, `docs/agents/dev.md`).
- **Dokumen:** panduan PO *Merilis `develop → main`* di README, aturan branch rilis di AGENTS.md §5, dan cek `VERSION`/`/health` di `docs/VPS_DEPLOYMENT.md`.

### Versi tunggal `VERSION` & penyusun CHANGELOG rilis (Tahap 2B-1)

- **`VERSION` = 4.0.6:** versi kini bersumber dari satu file di root dan disamakan dengan rilis terakhir di CHANGELOG. Sebelumnya backend/web/OpenAPI masih `4.0.0` dan Android `0.1`; kini semuanya `4.0.6` (Android `versionCode` 1 → 40006, tetap bisa upgrade dari APK lama).
- **`ops/version.py`:** `show`, `check`, `set <versi>`, `bump major|minor|patch`, `next <level>`; menyalin versi ke `backend/app/main.py`, `web/package.json`, `docs/openapi.json`, dan `android/app/build.gradle.kts`.
- **`ops/changelog.py`:** `pending`, `release <versi>` (menggabungkan semua `[Belum dirilis]` menjadi satu bagian `[<versi>] — <tanggal>`), dan `notes <versi>` (isi catatan rilis).
- **Tes `backend/tests/test_versioning.py`:** gagal bila versi di file mana pun berbeda dari `VERSION`; menguji kenaikan versi, `versionCode`, dan penggabungan CHANGELOG (termasuk CHANGELOG asli).
- **AGENTS.md §1.8:** versi dan judul `[Belum dirilis]` tidak boleh diubah manual; hanya lewat rilis.

### Pesan agen tim AI lebih rapi & mudah dibaca

- **Format seragam untuk PO:** komentar QA, CI gagal, rencana Planner, tiket dibuat, klaim/QA macet, dan penutupan tiket kini dimulai dengan judul status (✅/❌/🛑/⚠️) dan kutipan **Langkah Anda**, lalu tabel pemeriksaan dan temuan bernomor (*Masalah* / *Perbaikan* terpisah); saran opsional (NIT), rincian tiket, dan catatan BA dilipat.
- **`.github/scripts/pesan.cjs` (+ `pesan.test.cjs`):** penyusun komentar QA/CI dipindah dari `verify.yml` ke modul yang dites. Skema output QA dipecah (`kp`, `non_goals`, `dokumen`, `cek_po`, `tidak_dicek`, temuan `masalah` + `perbaikan`); `docs/agents/qa.md` diperbarui.
- **Penanda mesin tersembunyi:** `QA-VERDICT`, `CI-GAGAL`, `KLAIM-MACET`, `PLANNER-RENCANA`, dan lainnya dipindah ke komentar HTML; pemicu Dev, penghitung putaran revisi, dan gerbang Planner tetap membacanya.
- **Dev (`docs/agents/dev.md`):** template deskripsi PR (ringkasan, tabel bukti KP, checklist verifikasi) dan komentar revisi berbentuk tabel.

### Blueprint memakai nama label baru & nama CI profesional

- **`docs/plans/ai-team-pipeline.md`:** diagram alur, tabel label, serta kontrak Dev/QA, zona merah, dan pelepas klaim macet (§2–§11 dan seterusnya) kini memakai taksonomi label `ops/sync-labels.cjs` (`status:*`, `plan:*`, `type:epic`, `size:*`, `release:*`, `risk:high`, `review:visual`, `ops:quota-limit`). Catatan sejarah di *Penyimpangan dari Rencana* dan *Asumsi* tetap memakai nama lama sesuai kondisi saat itu.
- **Nama workflow & job CI (`.github/workflows/*.yml`):** `Verify SamSaku` → `CI`, `Klaim Macet` → `Stale Claims`, dan setiap job diberi nama tampilan berbahasa Inggris (mis. `Backend & Web`, `Android Build`, `QA Review`, `QA Verdict`). ID job tidak berubah; cek wajib ruleset `main`/`develop` kini `Backend & Web` + `Android Build`.

### Pemicu Dev: perbaikan pembaca dependensi & fail-closed

- **Dependensi tiket (`ops/dev-trigger.cjs`):** bagian `## Dependensi` kini dipotong per judul, bukan dengan regex `\z` (di JavaScript `\z` berarti huruf "z"), sehingga dependensi di baris yang memuat huruf "z" tidak lagi terlewat.
- **Fail-closed:** bila status sesi Dev di `ConversationService` tidak bisa diverifikasi (variabel Antigravity kosong atau layanan gagal), pemicu melewatkan poll itu alih-alih membuka sesi baru; dites dengan `fetch` tiruan.

### Kepala & toolbar halaman Kategori ringkas, Kamus Merchant dilipat (#36)

- **Kepala, Toolbar, & Kamus Merchant Terlipat (`web/features/categories/CategoriesPage.tsx`, `web/styles/categories.css`):** Memindahkan ringkasan `Bulan ini <total>` ke baris `section-title` dan memindahkan catatan kedalaman ke 1 baris kaki ringkas di bawah daftar; mengunci `.cat-tree-toolbar` tetap 1 baris (`flex-wrap: nowrap`) dengan pencarian fleksibel (`flex: 1; min-width: 0`) dan mengganti checkbox arsip menjadi tombol ikon `aria-label="Tampilkan arsip"` (`aria-pressed`); menampilkan pesan `'Tidak ada kategori yang cocok'` saat pencarian kosong hasil; serta melipat `<MerchantRulesPanel>` di dalam `<details>` bertajuk `'Kamus Merchant · N aturan'` dengan gaya terpadu tanpa kartu di dalam kartu.

### Baris pohon kategori ringkas + mode 'Atur' (#35)

- **Baris Pohon Kategori Ringkas & Mode Atur (`web/features/categories/CategoriesPage.tsx`, `web/features/categories/categoryStats.ts`, `web/styles/categories.css`, `web/tests/categories-row-meta.test.ts`):** Menghapus tombol pensil redundan di tiap baris (ketuk baris langsung membuka ubah kategori), memindahkan tombol tambah subkategori dan naik/turun ke mode lokal **Atur** / **Selesai** (tampil juga di mobile tanpa disembunyikan media query), mengekstrak helper murni `categoryRowMeta` tanpa teks `"Belum ada transaksi"`, memadatkan tinggi baris (`48px`) & indentasi (`6 + depth*16`), serta menambahkan elipsis pada nama kategori agar bebas scroll horizontal di layar `360px`.

### Penguatan Pipeline Tim AI, Taksonomi Label Profesional, & Pemicu Otomatis Dev

- **Taksonomi Label Ber-namespace (`ops/sync-labels.cjs`, `.github/**`, `AGENTS.md` §5, `README.md`):** Menyeragamkan seluruh 20 label pipeline menjadi format profesional ber-namespace Bahasa Inggris (`type:epic`, `plan:review|approved`, `status:ready|in-progress|in-review|changes-requested|approved|awaiting-merge|blocked|on-hold`, `ops:quota-limit`, `risk:high`, `review:visual`, `size:S|M|L`, `release:major|minor|patch`) lengkap dengan skrip migrasi in-place ber-unit test.
- **Pemicu Otomatis Dev Bebas-Kuota (`ops/dev-trigger.cjs`, `docs/agents/dev.md`):** Menambahkan skrip gatekeeper Node.js tanpa LLM untuk sidecar `SamSaku Dev` yang memantau `ConversationService` lokal dan antrean GitHub secara berkala, sehingga agen Dev otomatis mengambil revisi PR atau tiket `status:ready` begitu siap tanpa klik manual dan tanpa membakar kuota saat idle, disertai pemulihan otomatis working tree kotor via `git stash push -u`.
- **Penutupan Celah CI & QA (`.github/workflows/pr-lifecycle.yml`, `verify.yml`, `planner.yml`, `stale-claims.yml`, `docs/agents/qa.md`):** Menutup otomatis issue `Closes #<n>` saat PR Zona Merah di-merge manual ke `develop` (`pr-lifecycle.yml`), memperluas Zona Merah & `risk:high` ke `services/users.py`, `core/rate_limit.py`, dan `Dockerfile`, mewajibkan `Closes #<n>` pada branch `SAM-<n>`, menerima rujukan `Non-Goals`/`SPEC.md` pada `BLOCKER` QA, memasang `review:visual` otomatis dari output QA, mengaktifkan pemicu ulang `labeled` + `concurrency` + cache `pip`, serta menyertakan `npm test` di SOP verifikasi wajib.

### Perbaikan allowlist tiket buatan Planner

- **Pipeline (`.github/workflows/verify.yml`, `.github/workflows/planner.yml`, `docs/agents/dev.md`):** penulis tiket buatan Planner kini dikenali dengan benar (`gh --json` menulis `app/github-actions` untuk penulis issue, bukan `github-actions`). Sebelumnya QA mereview PR tiket Planner tanpa membaca KP dan tidak menutup issue setelah merge, sehingga tiket berikutnya terblokir dependensi.

### Pindahkan gaya pohon kategori ke web/styles/categories.css (#34)

- **Modularisasi CSS Kategori (`web/styles/categories.css`, `web/styles/planning.css`, `web/app/globals.css`, `docs/ARCHITECTURE.md`):** Memindahkan seluruh aturan `.cat-tree*` (termasuk aturan `@media (max-width: 768px)` untuk `.cat-tree-actions`) dari `planning.css` ke file baru `web/styles/categories.css` dan mengimpornya tepat setelah `planning.css` di `globals.css` tanpa perubahan nilai properti atau tampilan.

### Pipeline Tim AI Tahap 2A: Planner + BA

- **Planner otomatis (`.github/workflows/planner.yml`, `AGENTS.md` §5):** issue berlabel `kebutuhan` (template baru *Kebutuhan*) disusun Claude Opus menjadi rencana Epic berisi tiket ber-KP, setelah dikritik subagen BA (Sonnet, `.claude/agents/ba.md`). Keduanya hanya membaca repo; skrip tanpa LLM (`.github/scripts/planner.cjs`, dites di CI) memvalidasi rencana dan menulis komentar `PLANNER-RENCANA v<n>`.
- **Gerbang PO:** `/revisi <masukan>` meminta rencana baru; label `disetujui` membuat tiket `siap-dev` (+ `ukuran:*`, `rilis:*`, `sensitif`) persis dari rencana tersimpan dan menautkannya sebagai sub-issue Epic.
- **Allowlist:** Dev dan QA kini juga menerima tiket buatan `github-actions[bot]` (skrip Planner).
- **Blueprint:** Tahap 1C ditutup sebagian (KP-1 terbukti lewat #28 dan #30; KP-2–KP-4 ditunda PO) beserta data kuota Dev pertama.

### Profil menampilkan versi web & server (#29)

- **Versi Web & Server di Profil (`web/lib/serverHealth.ts`, `web/features/profile/ProfileView.tsx`, `web/styles/pages.css`):** Tab **Akun & Preferensi** pada halaman Profil kini menampilkan satu baris teks sekunder `SamSaku Web v<versi web> · Server v<versi server>` di bagian paling bawah. Versi web diambil langsung dari `web/package.json` saat build dan versi server diambil sekali dari `GET /health` tanpa header autentikasi (menampilkan status khusus `mode contoh`, `…`, atau `tidak terhubung` tanpa toast/error), dilengkapi unit test `web/tests/server-health.test.ts`.

### /health menampilkan versi API (#27)

- **Endpoint kesehatan (`backend/app/main.py`, `docs/API.md`):** `GET /health` kini menyertakan field `version` dari `app.version` FastAPI (`{"status": "ok", "version": "<versi>"}`), dilengkapi tes `backend/tests/test_health.py`.

### Pipeline Tim AI Tahap 1C: Dev Lokal Tanpa Isolasi Kredensial

- **Keputusan PO (`AGENTS.md` §5 butir 8, `docs/plans/ai-team-pipeline.md` §8):** Kewajiban token *fine-grained* untuk Dev lokal dicabut karena Antigravity lokal tidak menyediakan environment variable per project. Dev lokal memakai akun Windows dan kredensial GitHub pemilik di clone `SamSaku-bot`; risiko sisa dicatat sebagai risiko yang diterima sampai Fase 3.

### Pipeline Tim AI Tahap 1C: Hasil Uji Antigravity & Pagar Dev Lokal

- **Hasil uji kering (`docs/plans/ai-team-pipeline.md`):** Automation Antigravity terbukti bisa branch, commit, push, dan membuat PR tanpa campur tangan (A1, A7) bila project automation memakai preset Turbo; dengan sandbox Windows, git diblokir. Effort Dev ikut ID model; model Dev menjadi `gemini-4-neon-medium`.
- **Pagar Dev lokal tanpa sandbox (`docs/agents/dev.md` §0, `AGENTS.md` §5):** Larangan GitHub diperluas (`gh repo/secret/variable/ruleset/workflow/auth/release`), batas mesin lokal (hanya folder repo, tanpa membaca kredensial, tanpa instalasi global/skrip internet, tanpa perintah perusak massal), dan kewajiban token *fine-grained* khusus repo tanpa hak Administration.

### Pipeline Tim AI Tahap 1C: SOP Agen Dev

- **SOP Dev (`docs/agents/dev.md`, `AGENTS.md` §5):** Langkah per run untuk agen Dev (Antigravity): aturan keamanan, pemilihan pekerjaan dengan WIP limit, klaim tiket, implementasi dan verifikasi, format PR, serta mode revisi (ganti label sebelum push, hanya BLOCKER). Blueprint mencatat rilis pertama `develop → main` (#23) dan aktifnya `stale-claims.yml`.

### Pipeline Tim AI: Penutup Tahap 1B (Hasil Uji Siklus Penuh)

- **Perbaikan dari uji siklus penuh (`AGENTS.md`, `docs/agents/qa.md`, `.github/workflows/verify.yml`):** Dev mengganti label ke `review-qa` sebelum push revisi agar QA tidak terlewat; QA wajib memakai nomor baris file asli; `qa-putusan` menghapus branch tiket setelah merge karena pengaturan hapus-branch-otomatis tidak berlaku untuk merge oleh GitHub Actions.
- **Blueprint (`docs/plans/ai-team-pipeline.md`):** Tahap 1B ditandai selesai beserta bukti KP-1 sampai KP-4 dari PR #19 dan #21.

### Panduan PO "Bekerja dengan Tim AI" di README (#20)

- **Panduan PO (`README.md`, `backend/tests/test_readme_tim_ai.py`):** Bagian baru *Bekerja dengan Tim AI* berisi langkah menulis tiket dari template dan tindakan PO untuk label `qa-revisi`, `menunggu-merge-po`, dan `butuh-po`, dijaga oleh tes otomatis.

### Pipeline Tim AI Tahap 1B: QA Claude & Pelepas Klaim Macet

- **QA otomatis di CI (`.github/workflows/verify.yml`, `docs/agents/qa.md`):** Untuk PR ke `develop` berlabel `review-qa`, job `qa-review` menjalankan Claude (Sonnet; Opus untuk label `sensitif` atau diff migrasi/auth/backup/inti pembukuan) dengan akses GitHub hanya-baca dan hasil berupa structured output. Job `qa-putusan` (tanpa LLM) menegakkan kontrak `[BLOCKER]`/`[NIT]`, menulis komentar `QA-VERDICT`, memasang label, me-merge squash ke `develop` yang terkunci ke commit yang direview, lalu menutup issue tiket; PR zona merah diberi `menunggu-merge-po`. Job `ci-gagal` memasang `qa-revisi` saat CI merah tanpa memanggil Claude. Batas 3 putaran revisi, putaran ke-4 → `butuh-po`.
- **Pelepas klaim macet (`.github/workflows/stale-claims.yml`):** Workflow tiap jam tanpa LLM yang mengembalikan klaim `dev-dikerjakan` > 3 jam tanpa PR ke `siap-dev` (kedua kalinya → `butuh-po`) dan menandai PR `review-qa` tanpa verdict > 3 jam.
- **Aturan agen (`AGENTS.md` §5):** Alur label Dev saat membuat PR & revisi, mekanisme QA, klaim macet, dan `docs/agents/**` masuk zona merah.

### Pipeline Tim AI Tahap 1A: Fondasi Branch, CI & Aturan Agen

- **CI untuk `develop` + filter Android (`.github/workflows/verify.yml`):** Workflow kini berjalan pada `push`/`pull_request` ke `main` dan `develop`. Job baru `changes` membuat build APK dilewati (status *skipped*, tetap dihitung lulus) pada PR ke `develop` yang tidak menyentuh `android/` atau `verify.yml`; push dan PR ke `main` selalu membangun APK.
- **Template tiket (`.github/ISSUE_TEMPLATE/tiket.md`):** Format baku Tujuan, Kriteria Penerimaan (KP), Non-Goals, Konteks, dan Dependensi untuk tiket agen Dev.
- **Aturan agen (`AGENTS.md` §4 & §5):** Pengecualian `git push` khusus agen Dev ke branch tiketnya sendiri, catatan tes SQLite vs PostgreSQL di CI, serta §5 baru *Peran & Alur Tim AI* (strategi branch, allowlist akun, label, kontrak Dev & QA, zona merah).
- **Pengaturan repo GitHub:** Branch `develop` dibuat dari `main`; 11 label pipeline dibuat; ruleset `lindungi-main` & `lindungi-develop` aktif (wajib PR, wajib cek `application` + `android`, blokir force-push & hapus branch, tanpa approval wajib); hapus branch otomatis setelah merge dinyalakan.

### Blueprint Pipeline Tim AI (PO → Planner/BA → Dev → QA)

- **Blueprint `docs/plans/ai-team-pipeline.md`:** Rencana bertahap pipeline pengembangan otomatis berbasis GitHub (issue, label, PR) dengan Claude sebagai Planner/BA/QA dan Antigravity sebagai Dev: strategi branch `main`/`develop`, mesin status label, kontrak tiket (KP + Non-Goals), kontrak QA `[BLOCKER]`/`[NIT]` dengan batas 3 revisi, WIP limit 1, zona merah tanpa merge otomatis (pipeline, migrasi, auth, backup/deploy), model & effort per peran, serta versioning. Belum ada perubahan perilaku aplikasi maupun pengaturan repo.

### Penyempurnaan `Tren 6–12 Bulan` (4 Catatan Review Tahap 3)

- **Pohon `category_trends` Tahan Refund (`services/analytics.py`, `demoAnalytics.ts`):** Mempertahankan kategori/subkategori yang memiliki aktivitas non-nol di seri meskipun total bersih `≤ 0` (mis. refund lebih besar dari belanja) agar total induk tetap 100% akurat.
- **History Back Stack di `CategoryTrendSheet` (`CategoryTrendSheet.tsx`):** Menambahkan integrasi `window.history.pushState`/`popstate` saat masuk ke subkategori sehingga tombol Back Android naik satu level terlebih dahulu sebelum menutup sheet.
- **Petunjuk Klik Kolom & Privasi Persentase Kekayaan Bersih (`TrendsPanel.tsx`, `NetWorthTrendCard.tsx`):** Mengembalikan petunjuk *"Klik kolom untuk buka siklus"* pada grafik Arus Kas dan menyamarkan persentase pertumbuhan Kekayaan Bersih (`••%`) saat mode privasi saldo aktif.

### Enhancement Analisa Tahap 4: Interaktivitas & Transparansi Tab `Kesehatan`

- **Endpoint Tunggal & Live Selection Lintas Siklus (`services/transactions.py`, `routers/transactions.py`, `useLiveSelection.ts`, `demo.ts`):** Menambahkan `GET /v1/transactions/{key}` (read-only, bebas lock, 1 PK lookup) sehingga transaksi dari siklus lampau yang dibuka dari tab Kesehatan (*Langganan*, *Anomali*, *Belanja Kecil*) tetap tersinkronisasi saat ada pembaruan realtime dan menutup rapi pada 404.
- **Transparansi Rasio, CTA Aksi, Scrub Proyeksi 30 Hari & `SmallLeaksSheet` (`services/health.py`, `services/health_patterns.py`, `HealthScoreCard.tsx`, `NeedsWantsCard.tsx`, `ForecastCard.tsx`, `PatternsCard.tsx`, `SmallLeaksSheet.tsx`, `demoHealth.ts`):** Menambahkan `ratios[].breakdown` (patuh privasi saldo `fmtBalance` untuk Dana Darurat), `insights[].action_page`/`action_label` sebagai baris CTA yang dapat diketuk, tautan `Atur sifat di Kategori →` di kartu 50/30/20, *scrubbing* sentuh `pan-y` pada grafik proyeksi saldo 30 hari, serta *in-place drawer* `SmallLeaksSheet` untuk rincian belanja kecil 4 siklus terakhir (top merchant, top kategori, dan daftar transaksi terbaru).

### Enhancement Analisa Tahap 3: Pohon Kategori & Kekayaan Bersih di `Tren 6–12 Bulan`

- **Pohon Bersarang `category_trends` (`services/analytics.py`, `demoAnalytics.ts`):** `category_trends` kini mengembalikan seluruh kategori akar ter-rollup (termasuk kategori `archived` yang punya histori belanja `> 0`, bebas hitung ganda) dengan `children` bersarang serta node sintetis `${cat.id}:own` (`"(umum)"`) agar jumlah anak cocok 100% dengan total induk di setiap siklus.
- **Grafik Rata-rata, Scrub Kekayaan Bersih & `CategoryTrendSheet` (`TrendsPanel.tsx`, `CategoryTrendSheet.tsx`):** Menambahkan garis putus-putus rata-rata pengeluaran (`--brass`) pada grafik Arus Kas, delta pertumbuhan periode & *scrubbing* sentuh `pan-y` pada grafik Kekayaan Bersih (*Kas Likuid vs Nilai Pasar Aset*, patuh `fmtBalance`), serta daftar pohon tren kategori berikon yang dapat diketuk untuk melihat grafik batang 6–12 siklus kategori maupun subkategorinya.

### Enhancement Analisa Tahap 2: Kedalaman `Siklus Ini` & Pensiun 2 Kartu Sisa

- **Proyeksi Laju Bebas Distorsi Tagihan & Kurva Aktual Siklus Lalu (`SpendingPaceChart.tsx`, `analyticsCycle.ts`, `summary.py`):** Menambahkan `previous.daily_expense`, `previous.by_category_id`, dan `previous.income_by_category_id` pada `summary.previous` tanpa tambahan SQL query; `SpendingPaceChart` kini memisahkan tagihan rutin dari laju harian fleksibel, menampilkan kurva kumulatif aktual siklus lalu, dan mendukung *scrubbing* sentuh `touch-action: pan-y`.
- **Sinyal `habis ±tgl X` & Riwayat 3 Siklus On-Demand (`health_budgets.py`, `budgets.py`, `routers/budgets.py`, `CategoryDrillSheet.tsx`):** Menyatukan logika `compute_budget_overrun` (field baru `overrun_date`, `overrun_state`, `flexible_projected` di `list_budgets` tanpa mengubah arti field lama), menambahkan endpoint `GET /v1/budgets/{category_id}/history`, serta menghadirkan chip filter **Top Merchant & frekuensi** di dalam `CategoryDrillSheet`.
- **Rincian `Uang Masuk` & Tab `Kesehatan` Resmi 4 Kartu (`IncomeBreakdownSheet.tsx`, `AnalyticsView.tsx`, `HealthPanel.tsx`):** Mengetuk `Uang Masuk` pada *Cashflow Bridge* membuka *In-Place Sheet* pohon kategori pemasukan & `vs lalu`; memensiunkan `BudgetWatchCard` dan `CategoryGroupsCard` sehingga tab Kesehatan resmi menjadi 4 kartu diagnostik murni.

### Enhancement Analisa Tahap 1: Cleanup Kode Mati, Perampingan Kartu Kesehatan & Guard Proyeksi Siklus

- **Relokasi Modul & Pembersihan Dead Code (`web/features/analytics/TrendsPanel.tsx`, `web/features/assets/ValuationModal.tsx`):** Memindahkan `TrendsPanel` ke `features/analytics/` dan `ValuationModal` ke `features/assets/`, menghapus 4 komponen warisan mati di `features/statistics/` (`StatisticsView`, `DonutChart`, `CashflowChartCard`, `NetWorthPanel`), serta menghapus 3 kartu pasif duplikat di `HealthPanel` yang sudah memiliki halaman penuh (`CoverageCard`, `BillsOverviewCard`, `GoalsHealthCard`).
- **Dukungan Override Bulanan dari Analisa (`AnalyticsView.tsx`):** Meneruskan `cycleStart` dan `cycleEnd` ke `BudgetFormModal` serta `BudgetTransferModal` di halaman Analisa sehingga opsi anggaran *"Hanya bulan ini"* dan geser pos khusus bulan aktif berfungsi penuh.
- **Guard `is_current_cycle` pada Proyeksi Tren (`services/analytics.py`, `web/lib/demoAnalytics.ts`, `TrendsPanel.tsx`):** Memperbaiki bug di mana siklus lampau dan siklus masa depan tetap menempelkan `unpaid_bills_cycle` hari ini ke `projected_expense`; kini backend melewati query `list_recurring_bills` di luar siklus berjalan (`is_current_cycle = false`, hemat 1 SQL query) dan UI menampilkan realisasi pengeluaran & perbandingan rata-rata yang jujur.
- **Penanda Kontekstual Posisi Hari Ini di Tab Kesehatan (`HealthPanel.tsx`, `PageContent.tsx`):** Menambahkan strip tenang beserta tombol cepat **`Ke Siklus Ini`** ketika header `< Bulan >` berada di luar siklus aktif.

### Blueprint Multi-Tahap & Rencana Enhancement Analisa

- **Aturan baru `AGENTS.md` §1 — Blueprint Multi-Tahap:** pekerjaan multi-tahap/multi-PR (atau lintas AI agent) wajib punya blueprint di `docs/plans/`, dengan checklist status dan catatan penyimpangan yang diperbarui di setiap PR; blueprint bukan spec kedua (`SPEC.md` tetap acuan perilaku), dan klaim tentang kode wajib terverifikasi.
- **`docs/plans/analytics-enhancement.md`:** blueprint v3 enhancement Analisa (`Siklus Ini · Tren · Kesehatan`) dalam 4 tahap; belum ada perubahan kode.

### Analisa Kesehatan Keuangan Fase B: Anggaran per Kategori, Kelompok Kategori & 50/30/20

- **Jaga anggaran per kategori (`services/health_budgets.py`, `BudgetWatchCard.tsx`):** Perkiraan tanggal tiap anggaran habis dengan laju siklus ini (tagihan terjadwal tidak ikut diekstrapolasi), status lewat/berisiko/aman, dan riwayat berapa kali terlewati di 3 siklus terakhir. Insight baru: anggaran terlewati, diperkirakan habis, dan sering terlewati.
- **Pengeluaran per kelompok kategori (`CategoryGroupsCard.tsx`):** Belanja di-rollup ke kategori induk teratas, dibanding rata-rata 3 siklus, dan bisa dibuka untuk melihat subkategori.
- **Kebutuhan · Keinginan · Tabungan (`NeedsWantsCard.tsx`):** Pembagian 50/30/20 dari `categories.nature` (diwariskan dari induk); kebutuhan juga dipakai sebagai dasar rasio dana darurat.
- **Tab `Siklus Ini` (`SpendingPaceChart.tsx`, `AnalyticsView.tsx`, `lib/analyticsCycle.ts`):** Grafik laju kini bisa dipilih per pos anggaran (atau semua pos beranggaran / semua belanja vs siklus lalu), garis berhenti di hari ini dengan proyeksi akhir siklus dan kalimat status. Daftar *Pos Pengeluaran & Anggaran* kini bertingkat sesuai pohon kategori: induk memuat rollup subkategorinya, % porsi tidak lagi dobel (total 100%), dan nominal subkategori sebasis dengan % anggarannya.
- **Selaras dengan Rencana Bulan Ini:** Cakupan pemasukan kini memakai rencana pemasukan `month_plans` bila ada, `top_level_budgets`, `monthly_equivalent`, dan tagihan di dalam pohon anggaran tidak dihitung dua kali. Belanja per kategori kini dihitung per split (sebelumnya per transaksi).

### Review Ulang Feedback: Perbaikan Kecil

- **Jatah aman harian tidak lagi dobel memotong tagihan (`services/summary.py`, `services/bills.py`, `web/lib/demo.ts`):** Saat ada anggaran kategori, `pacing.safe_daily_allowance` kini = (sisa anggaran − tagihan belum dibayar **yang kategorinya termasuk pohon beranggaran**) / sisa hari. Sebelumnya semua tagihan (internet, cicilan, dll.) ikut memotong sisa anggaran kategori, padahal tagihan sudah disisihkan terpisah di Rencana Bulan Ini, sehingga angka "Aman Rp…/hari" di Beranda & Anggaran jauh terlalu kecil. Field baru `pacing.unpaid_bills_in_budget`.
- **Tagihan:** tombol cepat `Lunas` hanya muncul untuk tagihan terlambat/jatuh tempo siklus ini (tagihan bulan depan & seterusnya dibayar lewat sheet detail agar tidak tercatat tidak sengaja); label progres kini "x% dibayar bulan ini" agar tidak tertukar dengan sisa utang cicilan.
- **Input transaksi:** baris kalkulator tidak lagi menampilkan "=" menggantung sebelum angka kedua diketik; kolom cari di sheet kategori tidak lagi memunculkan keyboard otomatis di HP.
- **Tes:** `test_safe_daily_allowance_only_reserves_bills_inside_budgets`.

### Menu Fokus, Rencana Bulanan, Laju Anggaran per Kategori & Pohon Kategori

- **Menu terpisah per pekerjaan uang (`navigation.ts`, `AppChrome.tsx`, `MobileNav.tsx`, `PageContent.tsx`):** Anggaran, Tagihan, Tabungan, Dompet, Aset & Investasi, dan Kategori kini punya halaman sendiri. Sidebar desktop berkelompok (Rencana · Harta · Wawasan) dengan badge tagihan jatuh tempo; mobile memakai `Beranda · Transaksi · [+] · Anggaran · Menu`. Tombol `[+]` membuka aksi cepat termasuk **Beli aset / investasi**, Bayar tagihan, dan Sisihkan tabungan. Rute lama dialihkan otomatis.
- **Template anggaran + "hanya bulan ini" + rollover (Migrasi `0013`, `services/budgets.py`):** Anggaran berlaku otomatis tiap bulan; override per siklus di tabel `budget_months` (`PUT /v1/budgets/month`, `0` = jeda), `PATCH /v1/budgets/{key}`, opsi `rollover` sisa bulan lalu, `Geser Pos` bisa khusus bulan ini, dan saran batas dari rata-rata 3 bulan (`GET /v1/budgets/suggestions`). Hapus anggaran tersedia di form.
- **Laju per kategori:** Tiap pos punya penanda "seharusnya hari ini" di bar progres, proyeksi akhir bulan, dan jatah harian; form input menampilkan sisa anggaran kategori yang dipilih (`BudgetHint`).
- **Rencana Bulan Ini (`month_plans`, `GET`/`PUT /v1/month-plan`):** Pemasukan rencana/aktual dibagi ke tagihan, tabungan, dan anggaran kategori, lalu menampilkan sisa yang belum punya tujuan.
- **Tagihan lebih jelas:** `bills_overview` di bootstrap (total per bulan, sudah/belum dibayar siklus ini), linimasa jatuh tempo, dan sheet detail dengan Bayar/Lewati/Ubah/Jeda/Hapus.
- **Kategori pohon 3 tingkat:** Kolom `sort_order` & `nature` (Kebutuhan/Keinginan/Tabungan), `GET /v1/categories/tree`, `POST /v1/categories/reorder`; roll-up induk dipakai di anggaran, filter transaksi, statistik, dan Telegram. Halaman Kategori baru menggantikan tab di Profil; picker kategori berindentasi.
- **Tes:** `backend/tests/test_v36_budget_plan_tree.py` (override/rollover/pace, rencana bulan, pohon & reorder kategori).

### Analisa Kesehatan Keuangan (Fase A)

- **Endpoint baru `GET /v1/analytics/health` (`services/health.py`, `services/health_patterns.py`):** menghitung apakah pemasukan menutup tagihan, cicilan, anggaran, dan setoran target; 4 rasio kesehatan (tabungan, cicilan, biaya tetap, dana darurat) + skor 0–100; ringkasan tagihan (total bulanan, sisa utang cicilan & tanggal lunas, jatuh tempo 30 hari); status target tabungan; proyeksi saldo 30 hari; pola belanja (belanja kecil, akhir pekan, setelah gajian, kenaikan gaya hidup, langganan yang belum jadi tagihan, transaksi tidak biasa); dan daftar insight terurut. Read-only tanpa lock dengan jumlah query tetap.
- **Tab `Analisa → Kesehatan` (`web/features/analytics/health/*`, `web/lib/health.ts`, `web/styles/health.css`):** dimuat lazy, ikut ter-update live lewat `useRealtimeTopics` (transaksi, dompet, anggaran, tagihan, target, skema, kategori, pengaturan), mengikuti token *Warm Quiet Luxury*, saldo proyeksi tunduk pada mode privasi, plus versi sandbox demo (`web/lib/demoHealth.ts`).
- **Tes:** `backend/tests/test_financial_health.py` (angka cakupan, rasio, cicilan, proyeksi, langganan, anomali, gaya hidup, dan batas jumlah query).

---

## [4.0.6] — 2026-12-06 — Realtime Tanpa Refresh Manual: WebSocket Tangguh & Semua Layar Ikut Live

- **Koneksi WebSocket tidak lagi mati diam-diam (`useRealtimeSync.ts`, `realtime.py`):** Watchdog klien mengganti socket yang diam > 65 dtk, probe ping saat layar aktif/online/`pageshow`, server menutup socket half-open (`4408`) setelah 3 heartbeat. Batas koneksi per pemilik kini mengusir socket **tertua** (`4409`) alih-alih menolak koneksi baru, dan klien tidak lagi berhenti permanen pada `4401`/`4429` (hanya `4403`), sehingga tab yang lama terbuka atau HP yang baru bangun tidur tetap live.
- **Event realtime lengkap & ber-urutan (`realtime.py`, `routers/auth.py`, `routers/tools.py`, `services/jobs.py`, `services/telegram.py`):** Payload `sync` membawa `seq` per pemilik dan `origin` (header `X-Client-Id`); menambah event `profile:updated` (profil, tautan/lepas Telegram), `users:updated` (undangan & pengguna), `receipt:processed`, serta `import:done` dari job terjadwal.
- **Semua layar ikut ter-update (`useRealtimeDispatcher.ts`, `useRealtimeTopics.ts`, `useLiveSelection.ts`, `lib/realtimeBus.ts`):** Burst event digabung menjadi 1 silent `/v1/bootstrap`, panel yang memuat data sendiri (Tren, Laporan rentang kustom, Riwayat Impor, Akses Pengguna, Valuasi Aset) refetch per topik, detail transaksi yang terbuka ikut data terbaru (tutup otomatis bila dihapus di perangkat lain), profil diperbarui otomatis, dan toast hanya muncul untuk perubahan dari perangkat/tab lain. Rekonsiliasi saat tersambung ulang memakai `seq` agar tidak memanggil `/v1/bootstrap` sia-sia.

---

## [4.0.5] — 2026-12-06 — Input Transaksi Lebih Nyaman & Ubah Transaksi Jadi Tagihan Rutin

- **Form input tidak lagi "gerak-gerak" saat pakai kalkulator (`EntryForm.tsx`, `EntryNumpad.tsx`, `useEntryCalculator.ts`, `styles/entry.css`):** Sheet input di HP kini bertinggi tetap (`92dvh`) dengan numpad & tombol `Simpan` menempel di bawah; ekspresi kalkulator dipindah ke 1 baris status bertinggi tetap di bawah nominal (bar ekspresi di dalam numpad dihapus), nominal bertinggi tetap, grid kategori tidak lagi mengecil saat numpad dibuka, dan kapsul dompet tidak lagi berubah lebar per ketikan. Mengetuk nominal di HP membuka numpad (bukan keyboard sistem), fokus ke *Catatan* menutup numpad.
- **Penjaga saldo dompet (`EntryBalanceHint.tsx`, `EntryTransferFields.tsx`):** Saldo tidak lagi tampil terbuka di form; sisa saldo tampil `Rp ••••••` dengan ikon 👁 untuk mengintip, termasuk kartu dompet & simulasi transfer. Peringatan *Saldo tidak cukup* tetap muncul tanpa membuka angka.
- **Input beruntun lebih cepat:** Tombol `+ Simpan & Lagi` kini selalu ada di samping `Simpan` (sebelumnya tersembunyi di `⋯ Opsi`); grid kategori cepat di HP menjadi 1 baris (3 tersering + `Semua`) agar numpad muat tanpa scroll.
- **Ubah transaksi jadi tagihan rutin (`recurringFromTx.ts`, `EntryOptionsSheet.tsx`, `TransactionDetailModal.tsx`, `BillFormModal.tsx`):** Dari form input via `⋯ Opsi → Jadikan tagihan rutin` (Bulanan/Mingguan/Tahunan) atau dari *Detail Transaksi* via tombol `Jadikan tagihan rutin` (form tagihan terisi otomatis). Jatuh tempo berikutnya = tanggal transaksi + 1 periode; ada peringatan anti-duplikat bila tagihan bernama sama sudah ada. Tanpa endpoint/migrasi baru.

---

## [4.0.4] — 2026-12-06 — Perbaikan App Lock Saat Refresh & Tombol Aksi Detail Transaksi Mobile

- **App Lock tidak lagi meminta PIN/biometrik setiap refresh (`web/lib/appLock.ts`, `web/hooks/useAppLock.ts`, `core-utils.test.ts`):** Menambahkan sesi buka-kunci per tab di `sessionStorage` (`samsaku-app-lock-session-v1`) yang distempel saat `visibilitychange`/`pagehide`. Refresh di tab yang sama tetap terbuka selama masih dalam jendela kunci otomatis (atau 15 detik untuk opsi "segera"), sedangkan tab baru, PWA yang ditutup-buka ulang, atau aplikasi yang ditinggal melebihi batas kunci otomatis tetap meminta PIN/biometrik.
- **Tombol `Ubah transaksi` / `Hapus` di Detail Transaksi selalu terlihat di HP (`TransactionDetailModal.tsx`, `components.css`):** Baris aksi kini menempel (*sticky*) di dasar *bottom sheet* dengan ruang *safe-area*, sehingga tidak lagi terdorong ke bawah layar dan harus digeser manual pada transaksi berisi banyak baris (transfer + biaya admin, split kategori).
- **Tombol `Atur/Ubah Anggaran` di sheet kategori Analisa tidak lagi tersembunyi di HP (`AnalyticsView.tsx`, `components.css`):** Kolom grid sheet dikunci `minmax(0, 1fr)` agar daftar transaksi tidak melebarkan sheet melebihi layar (`360px`/`320px`), dan baris status anggaran kini boleh turun baris sehingga tombol selalu terlihat tanpa geser horizontal.

---

## [4.0.3] — 2026-12-06 — Perbaikan Layout Mobile Layar Sempit (`360px`), Toolbar Transaksi, Kalender & Badge Aset

- **Perbaikan Overflow Toolbar `Transaksi` di HP (`web/styles/v4.css`):** Mengunci `grid-template-columns: minmax(0, 1fr)` pada `.stack`, `.tx-slim-card`, dan panel filter agar tab `Harian | Kalender | Mingguan | Tinjauan`, pemilih bulan `< Bulan >`, pencarian, `Filter`, dan ringkasan `Masuk/Keluar/Selisih` tidak lagi meluber keluar kartu; memperbaiki selector `.tx-search-filter-row .search` agar kolom pencarian tampil penuh 1 baris di mobile (tidak terhimpit menjadi `"Ci"`).
- **Keterbacaan Kalender & Header Mingguan Mobile (`CalendarLedgerView.tsx`, `v4.css`):** Menghapus prefiks `"Rp"` pada angka ringkas sel kalender (`+8.5jt`, `−35rb`) dan memperhalus padding sel agar nominal terbaca utuh (tidak terpotong `−R...`), serta memisahkan jumlah transaksi ke baris tersendiri pada header `Mingguan`.
- **Perapian Header Seksi, Analisa, Grid Kategori 4 Kolom, & Badge `Reksadana` (`AnalyticsView.tsx`, `iconCatalog.ts`, `v4.css`, `core-utils.test.ts`):** Mencegah tombol aksi seksi (`Geser Pos`, `+ Dompet`, `+ Tambah Jadwal`) menghimpit judul di layar `360px`, menyatukan nominal `/ anggaran` di Analisa agar tidak patah di tanda `/`, memperhalus ukuran teks grid kategori 4 kolom, serta memprioritaskan jenis akun `investment`/`gold` & batas kata `\bdana\b` agar `Reksadana Pasar Uang` tampil sebagai badge `INV` (bukan `DNA`).

---

## [4.0.2] — 2026-12-06 — Polish Visual UI/UX: Ikon Kategori, Layar Kalkulator, Profil Mobile & Data Demo

- **Perbaikan Pencocokan Ikon Kategori (`web/lib/iconCatalog.ts`, `core-utils.test.ts`):** Menambahkan batas kata (`\b`) pada kata kunci pendek agar `Transportasi` tidak lagi salah terdeteksi sebagai pakaian (`tas` di dalam `transpor[tas]i`), begitu pula `Kosmetik`, `Investasi`, `Dompet`, dan `Perbankan`.
- **Panggung Nominal Kalkulator & Tombol `Simpan` Menempel (`web/features/transactions/EntryForm.tsx`, `web/styles/v4.css`):** Menyatukan prefiks `Rp` dan input nominal besar (`clamp(30px, 5vw, 40px)`, `tabular-nums`, otomatis menyusut untuk angka panjang) dalam satu wadah tanpa tabrakan *focus ring*, memadatkan jarak saat numpad aktif, dan menempelkan tombol `Simpan` (*sticky*) agar selalu terlihat di mobile & desktop.
- **Rapikan Tab & Layout `Profil & Pengaturan` Mobile (`ProfileView.tsx`, `SettingsView.tsx`, `v4.css`):** Menghapus duplikasi baris tab bertumpuk via `hideSubtabs`, menyembunyikan *native horizontal scrollbar* pada `.subtab-bar`, menjaga ikon judul seksi tetap sejajar satu baris, dan meringkas label pilihan tanggal siklus agar tidak terpotong di layar `390px`.
- **Kontras Badge Tab Aktif, Metadata 1 Baris, & Data Demo Realistis (`v4.css`, `demo.ts`, `demo-sandbox.test.ts`):** Memperbaiki kontras lencana angka `.subtab-pill` pada tab aktif (*Dompet → Tagihan Rutin*), menjaga metadata baris transaksi tetap 1 baris elipsis di mobile, serta menyesuaikan saldo awal `Tunai` dan ruang anggaran data demo agar saldo `Tunai` dan pill `Aman Rp.../hr` realistis positif.

---

## [4.0.1] — 2026-12-06 — Perbaikan Alur Aktivasi Admin & Tombol Keluar Sesi Lama

- **Wajib Tampil Halaman Aktivasi Admin Saat `needsSetup` (`web/app/page.tsx`):** Memastikan perangkat yang masih menyimpan cookie sesi v1 lama (`SAMSAKU_DEV_TOKEN`) tetap diarahkan ke `AuthScreen` untuk aktivasi akun Admin pertama saat belum ada user terdaftar di database, serta menunda pemuatan ledger hingga setup selesai.
- **Tombol Keluar untuk Sesi Token Lama (`web/features/profile/UserAccessPanel.tsx`):** Menampilkan kartu *Sesi Akses Server* dengan tombol **Keluar** di halaman Profil → Akun & Preferensi apabila pengguna masih masuk dengan sesi lama tanpa objek `user`.

---

## [4.0.0] — 2026-12-06 — Rombakan UI/UX *Warm Quiet Luxury*, 4 Pilar Navigasi, & Multi-User Mandiri

### Sistem Desain *Warm Quiet Luxury*, 42 Ikon *Squircle*, & Navigasi 4 Pilar (`web/`)
- **Konstitusi Desain & Palet Selaras Logo (`docs/UI_UX_RULES.md`, `tokens.css`, `v4.css`, `layout.tsx`, `manifest.webmanifest`):** Menghapus palet dingin *Tailwind Slate* dan kotak ber-border berlapis, menggantinya dengan *Warm Alabaster* (`#F7F5F0`) / *Obsidian Botanical Night* (`#0C1412`), *Deep Forest Pine* (`#183D35`), dan *Champagne Brass* (`#C8A96E`/`#E7D0A2`), kanvas tengah terfokus `max-width: 920px`, sudut kartu organik `22px`, serta *Mobile Bottom Sheet* & *Desktop Slide-over Drawer* pada `Modal.tsx`.
- **Katalog 42 Ikon *Squircle* & Identitas Dompet Indonesia (`iconCatalog.ts`, `Icons.tsx`, `TxList.tsx`, `AccountsSection.tsx`, `CategoryEdit.tsx`):** Menyediakan 42 ikon kategori terkurasi dengan 6 rona botanikal hangat (mendukung pilihan ikon kustom `category.icon`), badge identitas bank/e-wallet Indonesia (BCA, Mandiri, BRI, BNI, Jago, SeaBank, Blu, GoPay, OVO, DANA, ShopeePay, Tunai, Emas, Investasi), serta pembersihan baris transaksi dari lencana teks redundan.
- **4 Pilar Menyambung, *History Back Stack*, & Arah Tombol (`navigation.ts`, `useAppNavigation.ts`, `useBackStack.ts`, `AppChrome.tsx`, `DashboardView.tsx`, `AnalyticsView.tsx`, `SpendingPaceChart.tsx`, `WealthView.tsx`, `ProfileView.tsx`):**
  - Mengonsolidasikan 6 menu + 15 sub-tab menjadi 4 pilar kohesif (`Beranda · Transaksi · Analisa · Dompet`) + `Profil` di kanan atas; menghapus *hamburger menu* mobile diganti tombol kontekstual `← Kembali`.
  - Memasang *History Back Stack* (`pushState`/`popstate`) berlapis (Sub-Sheet → Sheet → Halaman Turunan → Beranda → toast pengaman *"Tekan kembali sekali lagi untuk keluar"*) agar tombol *Back* di HP tidak langsung menutup aplikasi.
  - Menyajikan **Beranda 3 fokus tenang**, halaman **Analisa Terpadu** dengan *Cashflow Bridge*, **Kurva Laju Pengeluaran Kumulatif (*Spending Pace*)** bebas skala gepeng, dan *Drawer* rincian kategori di tempat, serta **Dompet & Kekayaan** terpadu.
- **Input Transaksi *Clean Calculator Sheet* (`EntryForm.tsx`, `CategoryGridSheet.tsx`, `EntryTransferFields.tsx`):** Merampingkan layar catat menjadi 5 zona tenang dengan 1 baris 5 ikon kategori tersering + *Sub-Sheet* **Grid Kategori 4 Kolom seragam**, memisahkan fitur lanjutan ke menu `⋯ Opsi`, dan memperbaiki arah tombol tukar Transfer menjadi vertikal `⇅` (`ArrowUpDown`).

### Autentikasi Multi-User Mandiri & Keamanan Isolasi (`backend/`, `web/features/auth/`, `web/features/profile/`)
- **Migrasi `0012` (`users`, `invite_codes`, `categories.icon`):** Menambahkan tabel akun multi-user dan kode undangan lengkap PostgreSQL RLS + `REVOKE ALL`, serta kolom opsional `categories.icon` (0 container tambahan, hashing `PBKDF2-HMAC-SHA256` 260k iterasi).
- **Aktivasi Admin 1x, Sesi 90 Hari, & Kode Undangan (`services/users.py`, `core/auth.py`, `routers/auth.py`, `AuthScreen.tsx`, `UserAccessPanel.tsx`):** Halaman Login khusus di awal (dengan tautan tenang *Simulasi Demo*), aktivasi Admin pertama 1x via web yang otomatis mewarisi seluruh buku kas lama, pendaftaran anggota baru via kode undangan `SAKU-XXXX-XXXX` lengkap *starter* dompet & kategori berikon, penautan Bot Telegram per user (`/start <kode>`), isolasi cache offline IndexedDB per `user_id`, serta pemetaan ulang UUID otomatis pada pemulihan backup `.samsaku.enc` lintas user.

---

## [3.6.0] — 2026-12-03 — Hybrid Offline Resilience, Panduan Safari iOS & App Lock Lokal (Fase 8)

### Ketahanan Offline Hibrida: Read-Cache IndexedDB & Outbox `Pending` (`web/`)
- **Refaktor Struktur Data Hide Balance Khusus Saldo Dompet (`privacy.ts`, `usePrivacy.tsx`, `Money.tsx`, `DashboardView.tsx`, `AccountsSection.tsx`, `NetWorthPanel.tsx`, `TrendsPanel.tsx`, `EntryStandardFields.tsx`, `EntryTransferFields.tsx`, `AppChrome.tsx`):** Memisahkan tegas cakupan nominal `MoneyScope = "balance" | "activity"` (`fmtBalance` & `fmtScoped`) sehingga mode sembunyikan nominal hanya menyamarkan saldo dompet/aset, total kas/kekayaan bersih, proyeksi kas akhir siklus, dan sisa saldo dompet di form transaksi (transaksi, arus kas, anggaran, tagihan, target, grafik, wawasan, dan laporan tetap tampil normal), serta memindahkan tombol `BalancePrivacyToggle` menjadi murni inline di dekat angka saldo (menghapus ikon mata dari Topbar).
- **Read-Cache Snapshot `/v1/bootstrap` (`offlineDb.ts`, `useLedgerData.ts`, `useAuth.ts`, `api.ts`):** Menyimpan snapshot `/v1/bootstrap` per siklus bulan di IndexedDB lokal (`samsaku-offline-v1`) khusus untuk sesi terautentikasi agar cold launch instan dan aplikasi tetap dapat dibaca saat sinyal putus (`NetworkOfflineError`) tanpa jatuh ke mode Sandbox; cache dan outbox otomatis dibersihkan tuntas saat logout atau sesi ditolak server.
- **Offline Write Outbox `Pending` Ber-`Idempotency-Key` (`useOfflineOutbox.ts`, `offlineMerge.ts`, `EntryForm.tsx`, `TxList.tsx`, `TransactionDetailModal.tsx`, `AppStatusBanners.tsx`, `sw.js`):** Pencatatan transaksi baru saat offline otomatis tersimpan ke antrean lokal (termasuk alur **Simpan & Lagi**), tampil langsung di daftar transaksi dengan lencana `Pending` & garis putus-putus, serta dapat dikirim ulang atau dibatalkan dari modal detail. Sinkronisasi berjalan berurutan di *foreground* saat kembali `online`, kembali ke aplikasi (`visibilitychange`), atau klik manual — kompatibel penuh dengan Safari iOS tanpa *Background Sync* dan bebas duplikasi via header `Idempotency-Key`. Cache Service Worker diperbarui ke `samsaku-public-v5`.

### Panduan Safari iOS & Kunci Layar Lokal (App Lock) (`web/`)
- **Deteksi Safari iOS & Transparansi Platform (`pwaDetect.ts`, `AppStatusBanners.tsx`, `AppLockSection.tsx`):** Menampilkan banner panduan *Add to Home Screen* khusus pengguna tab Safari iOS/iPadOS (dapat disembunyikan 14 hari) untuk melindungi kuota penyimpanan lokal dari pembersihan Safari 7 hari, beserta ringkasan dukungan platform Android vs iOS di Pengaturan.
- **Kunci Layar Lokal PIN PBKDF2 + Biometrik WebAuthn (`appLock.ts`, `webauthnLock.ts`, `useAppLock.ts`, `AppLockOverlay.tsx`, `AppLockSection.tsx`, `AppChrome.tsx`):** Melindungi layar aplikasi di perangkat bersama melalui PIN 4/6 digit (`PBKDF2-HMAC-SHA256` 100.000 iterasi + salt acak 16 byte), penguncian sementara 30 detik setelah 5 gagal, kunci otomatis setelah ke latar belakang (`0`/`1`/`5`/`15` menit), tombol cepat kunci di Topbar, opsional buka biometrik lokal WebAuthn, dan tombol aman `"Lupa PIN? Keluar & Reset PIN"` tanpa risiko kehilangan data buku kas.
- **Modularisasi & Pengujian (`useAppNavigation.ts`, `useShareTarget.ts`, `test_phase8_offline_and_lock.py`, `core-utils.test.ts`):** Mengekstrak hook navigasi & share-target agar seluruh file modular tetap `< 400` baris, disertai uji replay `Idempotency-Key` backend serta unit test `offlineMerge`, `pwaDetect`, dan `appLock` (0 migrasi DB, 0 MB RAM VPS).

---

## [3.5.0] — 2026-12-03 — Mobile UX Polish, Input Cepat Lokal, Mode Privasi & FinPlan Compliance (Fase 7)

### Mode Privasi (*Hide Balance*), Quick Text Input Lokal & Custom Numpad Mobile (`web/`)
- **Mode Privasi di Level Komponen (`usePrivacy.tsx`, `privacy.ts`, `Money.tsx`, `AppChrome.tsx`, `DashboardView.tsx`):** Menambahkan tombol mata 1-klik di Topbar & Hero (shortcut `Alt+H`, tersimpan di `localStorage`) yang menyamarkan seluruh nominal saldo, transaksi, grafik, pratinjau laporan, hingga nominal di dalam kalimat `SmartInsightStrip` (`maskRupiahInText`) menjadi `Rp ••••••` / `•••` tanpa memengaruhi input form maupun ekspor CSV/PDF.
- **Mode `⚡ Ketik Cepat` Lokal (`quickParse.ts`, `EntryQuickTextBar.tsx`):** Pengurai kalimat deterministik 0 ms (offline, tanpa AI) di `EntryForm` untuk pengeluaran, pemasukan, dan transfer (`"kopi 35k gopay kemarin"`, `"tf 500rb dari bca ke gopay admin 2500"`, `"gaji 8,5jt bca"`) lengkap dengan pratinjau chip & integrasi `category_hints` auto-learn.
- **Custom Numpad + Kalkulator Integer (`calculator.ts`, `EntryNumpad.tsx`, `useEntryCalculator.ts`):** Papan angka 4×4 ergonomis (`000`, `+`, `−`, `=`, `C`, `⌫`) yang aktif otomatis di perangkat mobile/touch (`inputMode="none"` mencegah *layout jump* keyboard OS) dan tersedia sebagai kalkulator opsional di desktop.

### Penutupan Celah FinPlan, Safari iOS, Transfer NLP Telegram & Geser Pos Anggaran (`backend/`, `web/`)
- **Transfer NLP & Shorthand Desimal Eksak di Telegram (`calculations.py`, `intake.py`, `telegram.py`):** Memperluas `rupiah()` dengan aritmetika integer eksak untuk shorthand desimal (`1,5jt`, `2,5rb`, `1.25jt`) serta menambahkan deteksi otomatis transfer teks (`tf`/`transfer`/`topup`/`tarik tunai` + biaya admin) baik tunggal maupun batch multi-baris (transfer 1 dompet diarahkan aman ke `Tinjauan`).
- **Geser Dana Antar-Pos Anggaran (*Roll with the Punches*):** Menambahkan endpoint atomik `POST /v1/budgets/transfer` (`BudgetTransferIn`, `transfer_budget`, paritas penuh Sandbox `demo.ts`) dan modal `BudgetTransferModal.tsx` di **Perencanaan → Anggaran** (termasuk tombol cepat `Geser dana` pada pos berstatus `warning`/`over`).
- **Safari iOS, Donat Top-5 + Tabel, Hero Dinamis & *Guilt-Free UX* (`layout.tsx`, `DonutChart.tsx`, `charts.ts`, `EmptyState.tsx`, `summary.py`, `styles/`):** Menambahkan `viewportFit: "cover"` & `appleWebApp` untuk Safari iOS, membatasi Grafik Donat maksimal 5 irisan + `"Lainnya"` (dapat diperluas) dengan legenda `≥44px` & toggle **Grafik | Tabel**, skala font Hero dinamis untuk nominal panjang di layar `360px`, perbaikan kontras badge `.bottom-nav-dot` ke `#b45309`, stempel waktu kesegaran sinkronisasi (`lastSyncedAt`), `EmptyState` suportif, serta microcopy `smart_insights` bernada kolaboratif.

---

## [3.4.0] — 2026-12-03 — Optimasi Bundle PWA, UX Polish, Paritas Sandbox & Suite Unit Test Frontend

### Lazy Bundle, Autentikasi Cookie PWA & Pemulihan Backup di Browser (`web/lib/api.ts`, `useAuth.ts`, `useLedgerData.ts`, `useRealtimeSync.ts`, `BackupRestoreSection.tsx`)
- **Penghematan Bundle Awal −238 KB raw / −62 KB gzip:** Memindahkan `@supabase/supabase-js` ke *dynamic import* yang hanya dimuat saat env Supabase terkonfigurasi (`web/out/index.html` menyusut dari `914,3 KB` / `263,0 KB gzip` menjadi `675,9 KB` / `201,4 KB gzip`).
- **Sesi Cookie `HttpOnly` & Anti-Reconnect-Storm WS:** `useAuth.ts` & `api.ts` kini menggunakan cookie `HttpOnly` via `/v1/auth/session` (otomatis meningkatkan dan menghapus token `localStorage` lama), menghilangkan *double fetch* `/v1/bootstrap` pada custom `monthly_start_day`, dan menghentikan reconnect storm WebSocket pada close code fatal (`4401`/`4403`/`4429`).
- **UI Verifikasi & Pemulihan `.samsaku.enc` (`BackupRestoreSection.tsx`):** Menambahkan konfirmasi + toggle intip passphrase saat backup serta alur unggah → verifikasi pratinjau jumlah baris → modal konfirmasi `"PULIHKAN DATA"` langsung di **Pengaturan & Data → Impor & Data**.

### Perbaikan Akurasi Form, Filter, PWA Share Target, Aksesibilitas & Sandbox (`web/`)
- **Akurasi Input & Edit (`entryPayload.ts`, `EntryForm.tsx`, `useReceiptAutoFill.ts`, `ReconcileAccountModal.tsx`):** Memperbaiki indeks edit split agar mengabaikan `role="fee"` & mempertahankan 3+ baris split, membalik mutasi lama pada pratinjau saldo edit agar tidak terhitung ganda, membatasi fetch refund ke `?kind=expense&limit=200`, menghapus parser angka dari nama file struk (`IMG_20261201`), serta menambahkan toggle `+/−` & `parseSignedDigitsOrNull` pada modal opname saldo.
- **Filter, Konfirmasi Hapus & Visual (`TransactionsView.tsx`, `Modal.tsx`, `layout.tsx`, `sw.js`, `styles/`):** Menyelaraskan filter kategori induk di `Siklus Ini` agar mencakup subkategori (`categoryMatches`), konfirmasi pada seluruh aksi hapus permanen & kirim `expected_due_date` pada bayar/lewati tagihan, `useId()` ARIA + *ref-counted scroll lock* pada `Modal`, skrip anti-FOUC dark theme, Service Worker `samsaku-public-v4` dengan precache `/` + validasi share 6 MB, serta perbaikan kontras dark mode, responsif mobile, dan `@media print`.
- **Paritas Sandbox & Unit Test Frontend (`demo.ts`, `web/tests/`, `.github/workflows/verify.yml`):** Memperbaiki *route shadowing* `/accounts/:id/valuations` dan tie-break `created_at` valuasi, mempertahankan `opening_balance: null`, pembersihan referensi berantai saat hapus dompet/kategori, idempotensi `expected_due_date`, serta menambahkan **19 unit test frontend** (`npm test` via `node --test`) yang otomatis berjalan di CI.

---

## [3.3.0] — 2026-12-03 — Hardening Keamanan, Pemulihan Backup Atomik, Integritas Buku Kas & Stabilitas Telegram/VPS

### Keamanan Auth Cookie, WebSocket `/v1/ws`, Rate-Limit & Edge VPS (`auth.py`, `routers/auth.py`, `realtime.py`, `rate_limit.py`, `Caddyfile`, `compose.prod.yaml`)
- **Cookie Sesi `HttpOnly SameSite=Strict` (`/v1/auth/session`):** Menambahkan `GET`/`POST`/`DELETE /v1/auth/session` bertanda HMAC-SHA256 terikat `SAMSAKU_DEV_TOKEN` (`Path=/v1`, TTL 30 hari, `Secure` otomatis di HTTPS) sambil menjaga kompatibilitas penuh `X-Dev-Token` dan Supabase JWT.
- **Penutupan Celah Brute-Force & Origin `/v1/ws`:** Menerapkan `auth_fail_limiter` (`4429`) pada frame auth WebSocket, batas koneksi pra-auth (`SAMSAKU_WS_MAX_PREAUTH`), batas frame `8 KB`, dukungan auth cookie WS, penolakan ketat missing/mismatched `Origin` pada `production` (`4403`), dan `threading.Lock` pada `RealtimeHub`.
- **Rate-Limiter & Edge Hardening:** Pengelompokan IPv6 `/64`, parsing rightmost trusted-hop `X-Forwarded-For` (`SAMSAKU_TRUSTED_PROXY_HOPS`), pembersihan key kedaluwarsa sebelum eviksi, HSTS + CSP `connect-src` ketat + fallback `@share_target` + cap `16MB` restore di `ops/Caddyfile`, serta rotasi log Docker `10m × 3` & `shm_size: 128m` di `compose.prod.yaml`.

### Backup `.samsaku.enc` Verify & Atomic Restore, Excel 9-Sheet & PDF/Import (`backup_export.py`, `tools.py`, `reports.py`, `imports.py`, `ops/restore_snapshot.py`)
- **Snapshot `v3.3.0` + Verify & Restore Atomik:** Menyertakan `source_events` dan metadata `file_jobs`/`import_entries`, menambahkan `POST /v1/backups/verify`, `POST /v1/backups/restore` (dekripsi di luar `lock_owner`, urutan topologi FK atomik, wajib `"PULIHKAN DATA"`), semaphore `_BACKUP_SEMAPHORE`, serta CLI mandiri `ops/restore_snapshot.py`.
- **Arsip Excel 9-Sheet Streaming & Perbaikan PDF/Import:** Menambahkan sheet `Rincian_Split` dan `Kamus_Merchant` dengan `yield_per(500)` hemat RAM, menerima jenis akun `gold`/`deposit`/`asset` pada impor Excel, melepas koneksi DB sebelum render PDF (`db.rollback()`), memantau `proc.is_alive()` setiap 0,25 detik untuk deteksi dini OOMKill WeasyPrint, dan memindahkan `load_remote_file` ke luar `lock_owner`.

### Integritas Buku Kas, Tagihan Rutin, SQL Analytics, Telegram & Migrasi `0011` (`transactions.py`, `accounts.py`, `categories.py`, `bills.py`, `summary.py`, `analytics.py`, `telegram*.py`, `ocr.py`, `scheduler.py`, `0011`)
- **Integritas Reserve, Refund, Akun & Ringkasan:** Rekonsiliasi eksak `Reserve.remaining` (`amount - SUM(movements)`) pada edit/hapus refund & hapus kategori, pemblokiran ubah dompet pada pengeluaran yang sudah direfund, penyelarasan `GET /v1/summary` ↔ `/v1/bootstrap` (`reserved`, `market_value`, `unrealized_gain`, deduplikasi budget induk+anak, serta `unpaid_bills_cycle` sejajar siklus hari ini), validasi batas tanggal valuasi/opname & larangan alokasi amplop target pada akun aset, serta perlindungan saldo dompet tujuan saat `delete_account(transfer_to=...)`.
- **Tagihan Rutin & Optimasi SQL O(1):** Menambahkan `expected_due_date` idempoten pada `pay`/`skip`, perbaikan hitung kejadian tunggakan multi-bulan, agregasi `GROUP BY` untuk log tagihan, valuasi aset, dan analitik tren + `bisect` prefix sum, serta **Migrasi `0011_performance_indexes_v33.py`** (hapus index duplikat `ix_recurring_bill_logs_owner_bill_due` & tambah `ix_transaction_allocations_owner_cat`).
- **Modularisasi & Ketahanan Telegram, OCR & Scheduler:** Memecah `telegram.py` menjadi `telegram_api.py`, `telegram_callbacks.py` (aksi baca bebas `lock_owner`), dan `telegram.py`; menangani nominal ekstrem/error OCR dengan HTTP `200` + balasan ramah (anti *retry storm*), redaksi PII termasuk `rek`/`OTP` di deskripsi Telegram & token bot di log, skip blok `thought: true` Gemini + retry `429`/`503` + pemulihan *lease* `FileJob` macet `> 5` menit, serta melepas `lock_owner` sebelum enkripsi backup terjadwal + fallback pengingat saat `auto_post` tanpa dompet.

---

## [3.2.0] — 2026-12-01 — Analitik Tren 6–12 Siklus, Kekayaan Bersih (*Mark-to-Market*) & Backup Terenkripsi Mandiri (Fase 4)

### Akun Aset/Investasi & Valuasi *Mark-to-Market* (`0010`, `accounts.py`, `summary.py`, `NetWorthPanel.tsx`, `ValuationModal.tsx`, `MasterForm.tsx`)
- **Migrasi `0010_asset_valuations.py`:** Menambahkan tabel `asset_valuations` dengan `CHECK (market_value >= 0)`, composite index `ix_asset_valuations_owner_account_date`, dan RLS PostgreSQL, serta pembersihan FK aman pada hapus akun & `reset_owner_data`.
- **Pelacakan *Net Worth* Akurat Tanpa Mengotori Belanja Bulanan:** Menambahkan `/v1/accounts/{key}/valuations` (`GET`, `POST`, `DELETE`) dan kalkulasi batch `batch_asset_market_values()` (menjumlahkan otomatis mutasi `transfer` pasca-valuasi), sehingga `wealth_overview` menampilkan `asset_balance` (*mark-to-market*), `asset_cost_basis`, `unrealized_gain`, dan `net_worth` akurat.
- **UI Aset & Investasi:** Menambahkan pilihan akun **Investasi, Emas, Deposito** pada `MasterForm`, tampilan nilai pasar & imbal hasil pada `AccountsSection`, serta panel interaktif `NetWorthPanel` & `ValuationModal`.

### Analitik Tren 6–12 Siklus & Proyeksi (`analytics.py`, `routers/analytics.py`, `TrendsPanel.tsx`)
- **Endpoint `GET /v1/analytics/trends?cycles=6|12`:** Menggunakan 1 batch query `GROUP BY` terindeks (O(1) query, bebas lock) untuk mengembalikan seri Pemasukan/Pengeluaran/Rasio Tabungan (`%`), tren 5 kategori terbesar, riwayat pertumbuhan Kekayaan Bersih, rata-rata, dan proyeksi akhir siklus aktif (memperhitungkan laju harian + sisa `unpaid_bills_cycle`).
- **Grafik SVG Ringan (`TrendsPanel.tsx`):** Mengganti placeholder tab **Wawasan → Tren 6–12 Bulan** dengan grafik batang & garis SVG ringan interaktif + sparkline tren kategori dan paritas penuh di Sandbox (`demo.ts`).

### Backup Terenkripsi Mandiri & Pantauan Kesehatan Konektor (`backup_export.py`, `tools.py`, `scheduler.py`, `BackupCard.tsx`, `SettingsView.tsx`)
- **Unduh 1-Klik dari Browser:** Menambahkan `POST /v1/backups/encrypted` (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`, file `.samsaku.enc`), `GET /v1/backups/workbook` (arsip 7-sheet `.xlsx` mode `write_only` anti *formula injection*), dan komponen `BackupCard.tsx` pada **Pengaturan & Data → Impor & Data**.
- **Scheduler Telegram Backup & Kesehatan Konektor:** Menambahkan pengiriman cadangan terenkripsi terjadwal via `sendDocument` (`SAMSAKU_TELEGRAM_BACKUP_ENABLED=1`, `SAMSAKU_BACKUP_PASSPHRASE`, `SAMSAKU_TELEGRAM_BACKUP_DAYS`) dan pengingat mingguan jika konektor aktif `bca`/`gopay` pasif (`SAMSAKU_CONNECTOR_STALE_DAYS`), plus lencana status kesehatan konektor di `SettingsView`.

---

## [3.1.0] — 2026-12-01 — Auto-Learn Kamus Merchant, Input Multi-Baris Telegram & PWA Web Share Target (Fase 3)

### Auto-Learn Kategori & Kamus Merchant (`0009`, `merchants.py`, `receipt_text.py`, `MerchantRulesPanel.tsx`)
- **Migrasi `0009_merchant_default_category.py`:** Menambahkan kolom `merchants.default_category_id` (FK `categories.id`) beserta index `ix_merchants_owner_default_cat`, plus pembersihan FK aman saat kategori dihapus.
- **Pembelajaran Otomatis & Prioritas Tertinggi:** Koreksi kategori pemilik dari Telegram (`[Ganti Kategori]`), resolusi tab **Tinjauan**, simpan/konfirmasi struk AI (`learn_merchant`), maupun ubah kategori transaksi otomatis melatih `merchants` & `merchant_aliases`. Kamus hasil belajar diprioritaskan pertama oleh `infer_category()`, scan struk Gemini Vision (`ocr.py`), dan `category_hints` (`source="learned"`) di `GET /v1/bootstrap` (O(1) query).
- **Panel Kamus Merchant (`Dompet & Kategori → Kategori & Kamus`):** Menambahkan endpoint `/v1/merchants` (`GET`, `POST`, `PATCH`, `DELETE`) dan komponen modular `MerchantRulesPanel.tsx` (+ paritas penuh di Sandbox `demo.ts`) agar pemilik dapat meninjau, menambah, mengubah kategori/alias, atau menghapus aturan kamus.

### Input Chat Multi-Baris Telegram (`telegram.py`)
- Satu pesan berisi beberapa baris transaksi (mis. `parkir 5rb\nmakan siang 35k\nkopi 22k bca`, maks 20 baris) otomatis diparse, divalidasi, dan dicatat sekaligus dengan `source_ref` unik `{update_id}:{line_no}` dalam 1 balasan ringkas beserta saldo dompet terbaru (baris ambigu/duplikat masuk ke **Tinjauan** tanpa menggagalkan baris valid, dan idempoten saat retry).

### PWA Web Share Target (`manifest.webmanifest`, `sw.js`, `shareTarget.ts`, `EntryForm.tsx`)
- Menambahkan deklarasi `share_target` (`POST /?share-target=1`, `multipart/form-data`) yang diintersep Service Worker `samsaku-public-v3` ke Cache Storage lokal (`samsaku-share-v1`) lalu mengarahkan ke `/?shared=receipt` sehingga gambar bukti yang dibagikan dari aplikasi bank/e-wallet/galeri HP langsung membuka `EntryForm` dan memindai otomatis dengan Gemini Vision (`/v1/receipts/scan`) tanpa container tambahan.

---

## [3.0.0] — 2026-12-01 — Tagihan Rutin, Cicilan Tetap Ber-Tenor & In-Process `asyncio` Scheduler (Fase 2)

### Skema & API Tagihan Rutin / Cicilan Tetap (`0008`, `bills.py`, `routers/bills.py`, `summary.py`, `bootstrap.py`)
- **Migrasi `0008_recurring_bills.py`:** Menambahkan tabel `recurring_bills` & `recurring_bill_logs` lengkap dengan `CHECK` constraints moneter/frekuensi/tenor, composite index performa, dan RLS PostgreSQL, serta pembersihan FK aman pada `delete_account`, `delete_category`, `remove_transaction_records`, dan `reset_owner_data`.
- **CRUD, Konfirmasi 1-Klik & Cicilan Otomatis Selesai:** Menambahkan `/v1/recurring-bills` (`GET`, `POST`, `PATCH`, `DELETE`), `POST /v1/recurring-bills/{key}/pay` (idempoten per `(bill_id, due_date)`, mem-posting transaksi pengeluaran `source="recurring"`, memajukan jadwal dengan clamp akhir bulan, dan otomatis menutup cicilan saat `paid_installments == total_installments`), serta `POST /v1/recurring-bills/{key}/skip`.
- **Integrasi `wealth_overview`, `pacing`, `smart_insights` & `/v1/bootstrap`:** Sisa tagihan aktif siklus berjalan (`unpaid_bills_cycle`) otomatis mengurangi `free_liquid_balance` & `safe_daily_allowance` (invarian saat dibayar), muncul pada `smart_insights` terprioritas (`due-bills`), dan dikirim dalam 1 request `/v1/bootstrap` dengan jumlah query O(1).

### Scheduler `asyncio` Ringan & Telegram 1-Tap (`scheduler.py`, `telegram.py`, `main.py`, `jobs.py`)
- **In-Process `asyncio` Scheduler (`0 MB` Ekstra Container):** Menambahkan coroutine ringan pada `lifespan` FastAPI (default 15 menit via `SAMSAKU_SCHEDULER_INTERVAL_SECONDS`) dengan advisory lock singkat yang dilepas sebelum I/O HTTP untuk menjalankan item `auto_post`, mengirim pengingat Telegram H-N & Hari-H (idempoten tanpa spam), menjalankan Rekap Harian 21:00 WIB pada mode HTTPS webhook tanpa cron eksternal, dan membersihkan `FileJob` kedaluwarsa.
- **Tombol Inline Tagihan di Telegram:** Menambahkan handler callback `bpay|<prefix>|<due>` (`[✓ Tandai Lunas]`) & `bskip|<prefix>|<due>` (`[Lewati]`) yang idempoten pada webhook Telegram, serta menyertakan ringkasan tagihan segera jatuh tempo pada Rekap Harian.

### UI Perencanaan → Tagihan Rutin, Ringkasan & Paritas Sandbox (`BillsPanel.tsx`, `BillFormModal.tsx`, `BillPayModal.tsx`, `BudgetsView.tsx`, `DashboardView.tsx`, `demo.ts`)
- Mengganti placeholder tab **Perencanaan → Tagihan Rutin** dengan antarmuka lengkap (hero sisa tagihan siklus, konfirmasi 1-klik Lunas, modal bayar nominal kustom, Lewati, Jeda/Aktifkan, progress cicilan ber-tenor, dan toggle `auto_post`).
- Menambahkan blok ringkas **Tagihan Siklus Ini** dengan tombol Lunas 1-klik pada kartu *Fokus Siklus Ini* di **Ringkasan** serta paritas penuh fitur tagihan & cicilan pada mode Sandbox (`web/lib/demo.ts`), dengan seluruh file komponen `< 400` baris.

---

## [2.9.0] — 2026-12-01 — Amplop Tabungan Hibrida, Cari Lintas Siklus, Opname Saldo 2-Mode & Rate-Limit Events (Fase 1)

### Target & Amplop Tabungan Hibrida + Wizard Bagi Gaji (`0007`, `planning.py`, `accounts.py`, `GoalsPanel.tsx`, `GoalActionModal.tsx`, `SchemeWizardModal.tsx`)
- **Migrasi `0007_goals_target_date_and_direct_reserves.py`:** Menambahkan kolom persisten `goals.target_date`, mengizinkan *direct goal reserves* (`application_id`/`scheme_id`/`income_id` nullable pada `reserves`) dengan DB-level `CHECK` constraint `ck_reserves_origin`, serta memperbarui `batch_reserved_totals` & `active_reserves` ke `OUTER JOIN` agar cadangan langsung langsung mengurangi saldo bebas dompet & `wealth_overview`.
- **Aksi Langsung & Wizard Skema:** Menambahkan `PATCH /v1/goals/{key}`, `POST /v1/goals/{key}/allocate`, `POST /v1/goals/{key}/release`, `DELETE /v1/schemes/{key}`, saran setoran bulanan (`monthly_suggestion`) & rincian dompet (`allocations`) dari backend, modal **Sisihkan / Tarik Dana**, serta modal **Bagi Gaji Otomatis** (`/v1/schemes`) dengan paritas penuh di Sandbox (`demo.ts`).

### Pencarian Lintas Siklus, Opname Saldo 2-Mode & Hardening (`transactions.py`, `accounts.py`, `main.py`, `TransactionsView.tsx`, `ReconcileAccountModal.tsx`)
- **Pencarian Global `Semua Waktu`:** Memperluas `GET /v1/transactions` (bebas lock, O(1) query) dengan filter `q`, `account_id`, `category_id` (termasuk subkategori & `splits`), `kind`, `min_amount`, `max_amount`, `limit`, dan `offset`, terhubung langsung ke chip `Siklus Ini | Semua Waktu` pada halaman **Transaksi**.
- **Opname Saldo Dompet 2-Mode (`POST /v1/accounts/{key}/reconcile`):** Menambahkan modal `ReconcileAccountModal` pada kartu dompet dengan 2 mode pembukuan selisih: **Transaksi Penyesuaian** (*default*, `source="reconcile"`) atau **Koreksi Saldo Awal** (tanpa mengotori laporan pengeluaran bulan berjalan).
- **Hardening Rate-Limit Intake:** Menyelaraskan middleware rate-limit di `backend/app/main.py` agar seluruh rute konektor `/v1/events/*` tercakup oleh `webhook_limiter`.

---

## [2.8.0] — 2026-12-01 — Fondasi UI/UX Minimalis 6-Menu, Anti-Overlap Frontend–Backend & Gaya Flat-Clean (Fase 0)

### Kebenaran Tunggal Backend & Deduplikasi `/v1/bootstrap` (`summary.py`, `bootstrap.py`, `receipt_text.py`, `demo.ts`, `domain.ts`)
- **Pemangkasan Duplikasi Payload `/v1/bootstrap`:** Menghapus salinan kembar `transactions`, `budgets`, dan `accounts` di dalam `bootstrap.summary` (cukup sekali di root response untuk menghemat payload JSON), sembari menjaga endpoint mandiri `GET /v1/summary` tetap mengembalikan struktur penuh untuk laporan PDF/CSV dan kompatibilitas `/v1/*`.
- **Single Source of Truth Metrik WIB:** Menambahkan `compute_wealth_overview()` (`liquid_balance`, `reserved_balance`, `unpaid_bills_cycle`, `free_liquid_balance`, `asset_balance`, `net_worth`), `compute_unbudgeted_categories()` (akurat 100% terhadap transaksi `splits`), `compute_smart_insights()` (maks. 3 sorotan terprioritas), dan `build_category_hints()` (sumber tunggal aturan kategori backend & `EntryForm`), dengan paritas penuh di Sandbox (`web/lib/demo.ts`) dan penghapusan rumus *fallback* klien.

### Arsitektur Informasi 6-Menu, Gaya *Flat-Clean* & Modularisasi `< 400` Baris (`web/`)
- **Konsolidasi 9 Menu → 6 Menu Fokus:** Merampingkan navigasi Sidebar menjadi `Ringkasan`, `Transaksi` (+ tab kontekstual `Tinjauan (N)`), `Perencanaan` (tab `Anggaran | Tagihan Rutin | Target & Gaji` ber-form Modal *on-demand*), `Wawasan` (tab `Pola Siklus Ini | Tren 6–12 Bulan | Kekayaan Bersih`, menghapus pengulangan widget Anggaran), `Dompet & Kategori`, serta `Pengaturan & Data` (tab `Preferensi & Konektor | Laporan PDF/CSV | Impor & Data` dengan *Status Konektor* di 1 tempat tunggal).
- **Ringkasan 3-Lapis Tenang & Ergonomi Mobile 1-Tap:** Mengganti tumpukan banner atas dengan 1 `SmartInsightStrip` tunggal, menambahkan `WalletStrip` horizontal *flat-clean*, memperbarui `BottomNav` mobile ke 5 slot 1-tap (`Ringkasan · Transaksi · [+ Catat] · Rencana · Wawasan`), serta menghapus `QuickFab` desktop ganda.
- **Pembersihan Kode/CSS Mati & Modularisasi:** Memecah `TransactionsView.tsx` (687 → 5 modul), `ImporterView.tsx` (656 → 4 modul), dan `StatisticsView.tsx` (→ 3 modul) agar seluruh komponen `< 400` baris, menghapus komponen mati (`SpendingLine.tsx`, `PendingDraftsBanner.tsx`) beserta CSS yatim, serta menyelaraskan warna tema `web/public/manifest.webmanifest` (`#0f172a` / `#f4f6f9`) dengan `tokens.css`.
- **Dokumentasi & Roadmap Terpadu:** Menambahkan [docs/ROADMAP.md](ROADMAP.md) (`v2.8`–`v3.2`) dan menyinkronkan `SPEC.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, serta `test_docs_sync.py`.

---

## [2.7.0] — 2026-11-28 — Analitik Pacing & Target, Pengerasan Keamanan VPS & Modularisasi Frontend (Milestone 3)

### Analitik Pacing, Peringatan Proaktif & Target Tabungan (`summary.py`, `planning.py`, `bootstrap.py`, `BudgetsView.tsx`, `GoalsPanel.tsx`, `StatisticsView.tsx`)
- **Cycle Pacing & Batas Aman Harian:** Menambahkan `compute_cycle_pacing()` di backend dan Sandbox (`demo.ts`) untuk menghitung `% anggaran terpakai` vs `% waktu siklus berjalan`, *safe daily allowance* dengan fallback arus kas bersih saat belum beranggaran, dan penanganan siklus bulan pendek (`cycle_day=31` pada Februari) maupun kondisi nol-anggaran/nol-pemasukan.
- **Peringatan Anggaran 80%/100% & Delta Kategori:** Mengekspos `budget_alerts` dan `category_deltas` dalam batch query yang sama di `/v1/summary` dan `/v1/bootstrap`, serta menampilkannya sebagai banner proaktif di Dashboard & Anggaran dan daftar perubahan kategori lintas siklus di Statistik.
- **Target & Amplop Tabungan:** Menambahkan `DELETE /v1/goals/{key}` (aman melepas `Reserve.goal_id = NULL`), menyertakan `goals` di `/v1/bootstrap`, dan menghadirkan `GoalsPanel` pada halaman Anggaran maupun mode Sandbox.

### Pengerasan Keamanan VPS & Batas Sumber Daya (`ops/Caddyfile`, `rate_limit.py`, `config.py`, `reports.py`, `ops/backup.py`, `web/lib/csv.ts`)
- **Edge Security Headers & Body Caps:** Menambahkan header `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, dan batas `request_body` (`1MB` webhook / `8MB` API) pada `ops/Caddyfile`.
- **CORS Produksi & Rate Limit Per-IP:** Mewajibkan `CORS_ORIGINS` eksplisit (tanpa `*`) di `SAMSAKU_ENV=production` serta menambahkan `SlidingWindowLimiter` di `rate_limit.py` untuk webhook/intake dan kegagalan autentikasi (`429` + `Retry-After`).
- **Bounded PDF, Privilese Backup & CSV Client-Side:** Membatasi `report_pdf()` dengan semaphore tunggal (`429` bila sibuk), rentang maks 367 hari, dan maks 500 baris rincian; memperbarui `ops/backup.py` agar `restore` menerapkan ulang `REVOKE ALL` tabel `public`; serta menetralisir payload formula CSV (`=`, `+`, `-`, `@`, `\t`, `\r`) pada `web/lib/csv.ts` (`ReportsView.tsx`).

### Modularisasi Frontend & Reliabilitas Offline/Realtime (`EntryForm`, `page.tsx`, `realtime.py`, `useRealtimeSync.ts`, `sw.js`)
- **Modularisasi < 400 Baris:** Memecah `EntryForm.tsx` (946 → terbagi ke 9 modul `< 400` baris) dan `page.tsx` (620 → terbagi ke `PageContent.tsx`, `AppDialogs.tsx`, dan `page.tsx` `< 320` baris).
- **WebSocket & Service Worker `v2`:** Menambahkan batas koneksi per pemilik (`5`) / global (`50`) serta validasi `Origin` pada `/v1/ws`, *jittered exponential backoff* plus rekonsiliasi `/v1/bootstrap` otomatis saat tersambung ulang / kembali `online` tanpa mereset filter/Kalender, dan strategi *network-first* HTML dengan `skipWaiting()` + `clients.claim()` pada `web/public/sw.js`.

---

## [2.6.0] — 2026-11-28 — Telegram Instant Auto-Save, Rekap Harian 21:00 WIB & Pengerasan Impor Excel (Milestone 2)

### Telegram Chat-First Auto-Save & Rekap Harian (`telegram.py`, `intake.py`, `jobs.py`)
- **Simpan Otomatis Instan & Umpan Balik Kaya:** Catatan teks (`kopi 35k`, `gaji 8jt bca`) maupun foto struk/bukti transfer dengan nominal & dompet jelas (fallback `default_account_id` untuk non-transfer) langsung tersimpan otomatis, membalas dengan ringkasan transaksi, **sisa anggaran kategori** aktif, **saldo dompet terbaru**, dan tombol 1-klik `[Ganti Kategori]`, `[Ganti Dompet]`, serta `[Hapus]`.
- **Deteksi Duplikat & Antrean Tinjauan:** Bukti ambigu, dompet belum jelas, atau kandidat duplikat masuk ke `/v1/reviews` dengan alasan eksplisit; pengulangan `update_id` maupun foto ber-SHA-256 `digest` identik ditolak otomatis tanpa membuat transaksi ganda.
- **Rekap Harian 21:00 WIB & Guard `SAMSAKU_TELEGRAM_POLL`:** Menambahkan rekap harian idempoten 1x/hari dalam zona waktu `Asia/Jakarta` (`SAMSAKU_TELEGRAM_DAILY_RECAP=1`) serta menjaga mode webhook agar tidak terhapus oleh long-polling.

### Pengerasan Impor Excel & Penyimpanan Eksternal (`imports.py`, `xlsx.py`, `ocr.py`, `settings.py`)
- **Commit Atomik Tunggal & Deduplikasi Stabil:** Menggabungkan validasi persetujuan dan `evaluate(..., apply=True)` dalam satu transaksi database agar kegagalan tengah batch tidak membuat job tersangkut di status `"approved"`; menambahkan *content-hashed row fingerprints* untuk baris tanpa referensi serta pencocokan refund lintas dompet via `original_ref`.
- **Proteksi ZIP Bomb & Pembersihan Storage:** Menambahkan batas dekompresi stream aktual `32 MiB` di `xlsx.workbook()` (kebal terhadap `ZipInfo.file_size` palsu), menyelaraskan `Evidence.status` (`"posted"` vs `"linked"`), serta menghapus objek `FILE_STORAGE_BUCKET` saat `reset_owner_data` dan menahan `object_key` bila `purge_remote_file` gagal agar bisa diulang via `/v1/jobs/tick`.

---

## [2.5.0] — 2026-11-28 — Pembersihan Arsitektur Berlapis, Idempotensi Replay & Akurasi Kalender/Statistik (Milestone 1)

### Arsitektur & Idempotensi Backend (`backend/`)
- **Pemisahan Router & Service (`services/{accounts,categories,planning,reviews,bootstrap,imports,ocr,jobs,telegram}.py`):** Memindahkan seluruh query ORM, state machine, dan aturan bisnis keluar dari `backend/app/routers/` ke lapisan `services/`, memastikan `lock_owner` dipanggil sebelum query tulis dan tidak pernah dipakai pada rute `GET` maupun `POST /v1/schemes/{key}/preview`, serta menambah filter `owner_id` defense-in-depth pada tabel anak.
- **Header `Idempotency-Key` & Deteksi Konflik Replay (`transactions.py`, `reviews.py`, `imports.py`, `ocr.py`):** Menghubungkan header `Idempotency-Key` pada `POST /v1/transactions`, menekan siaran `realtime_notify` ganda pada retry idempoten, memvalidasi split pada retry `refund`, serta mengembalikan `409 Conflict` saat replay berbeda pada `/v1/transactions`, `/v1/reviews/{key}/resolve`, `/v1/imports/{job_id}/commit`, dan `/v1/receipts/{job_id}/confirm`.
- **Validasi Bootstrap & Konsistensi Anggaran (`bootstrap.py`, `settings.py`, `summary.py`):** Memvalidasi `month` (`01–12`) dengan HTTP `422`, menyamakan tanggal cutoff saldo `accounts[].balance` dan `summary.accounts[].balance` di `/v1/bootstrap`, dan mengganti ambang peringatan anggaran 80% menjadi aritmetika integer eksak (`spent * 5 >= b.amount * 4`).

### Akurasi Kalender, Statistik & UX (`web/`)
- **Kalender & Grafik Akurat Terhadap Refund (`lib/charts.ts`, `TransactionsView.tsx`, `StatisticsView.tsx`, `DonutChart.tsx`):** Menghapus clamp `Math.max(0, expense(tx))` per transaksi sehingga refund mengurangi total pengeluaran harian/kalender/mingguan agar konsisten dengan `summary.expense`, menambah filter jenis `refund` dan tombol lompat cepat `Hari ini`, serta mengamankan `DonutChart` dari nilai SVG negatif saat kategori bernilai kredit bersih lintas periode.

---

## [2.4.0] — 2026-11-28 — Stabilisasi Inti Buku Kas, Constraint DB, Keamanan & Konkurensi (Milestone 0)

### Integritas Pembukuan & Matematika Keuangan
- **Integritas Cadangan, Refund, Dompet & Kategori (`transactions.py`, `accounts.py`, `categories.py`):** Membalikkan `Reserve.remaining` sebelum menghapus `ReserveMovement` pada edit/hapus transaksi, memblokir edit/hapus pengeluaran induk yang melanggar batas refund tertaut atau pemasukan yang sudah dialokasikan ke pos cadangan, memperbaiki urutan penghapusan FK pada `delete_account(..., cascade=True)`, memblokir perubahan `Category.kind` setelah direferensikan, serta menangani `ReserveMovement` dan `category_ids` JSON saat `delete_category`.
- **Presisi Parsing & Saldo Awal (`xlsx.py`, `calculations.py`, `MasterForm.tsx`, `format.ts`):** Memperbaiki `xlsx.money()` agar pemisah ribuan koma seperti `"50,000"` tidak terbaca 1000x lebih kecil, mendukung `"IDR 50000.00"` pada `rupiah()`, serta mempertahankan saldo awal negatif (`−`) dan dompet tanpa tanggal acuan (`null`) di `MasterForm`.
- **Constraint Integritas Database (`0006_integrity_constraints.py`):** Menambahkan `CHECK` constraint pada `categories`, `transactions`, `goals`, `reserves`, dan `budgets` di PostgreSQL/SQLite.

### Keamanan, Konkurensi & Reliabilitas
- **Aturan Parser Linear-Time (`parser-rules*.json`, `intake.py`):** Mengganti pola berantai `.*?` menjadi ekstraksi field independen untuk mencegah ReDoS polinomial serta menangkap prefiks mata uang `IDR`/`Rp`.
- **Hardening Auth & Secret (`realtime.py`, `auth.py`, `db.py`, `telegram.py`, `ocr.py`):** Menghapus autentikasi token lewat query parameter WebSocket, memakai `secrets.compare_digest` untuk webhook Telegram, memakai helper `is_production()`/`app_env()`, dan mengirim `GEMINI_API_KEY` melalui header `x-goog-api-key`.
- **Dekopel Kunci DB dari HTTP Eksternal (`ocr.py`, `tools.py`, `telegram.py`, `jobs.py`):** Melepas `lock_owner()` dan transaksi database sebelum panggilan HTTP Gemini Vision / Telegram / Supabase Storage, serta memajukan `offset` long-polling Telegram hanya setelah update berhasil diproses.
- **Dukungan Non-HTTPS VPS (`EntryForm.tsx`, `format.ts`):** Menambahkan helper `generateUUID()` dengan fallback aman di luar Secure Context.

---

## [2.3.0] — 2026-11-27 — Perombakan UI/UX Input Cepat, Dashboard 3-Zona, Kalender Stabil & Realtime Instan

### Antarmuka Pengguna & Pengalaman Pemakaian (`web/`)
- **Form Input Cepat 1-Layar (`EntryForm.tsx` & `CategoryPicker.tsx`):** Menyederhanakan alur pencatatan ke 4 langkah inti (Nominal auto-fokus dengan tombol `.000` & preset → Kategori → Dompet utama terpilih dengan pratinjau sisa saldo → Catatan singkat), bar ringkas tanggal cepat (`Hari ini` / `Kemarin` / pilih tanggal) + tombol Scan Struk AI, menyembunyikan fitur lanjutan (Split kategori & Refund) ke panel lipat, serta menambahkan footer *sticky* dengan tombol **Simpan & Lagi** untuk pencatatan beruntun.
- **Pemilih Kategori Terkelompok & Anti Salah Tebak (`CategoryPicker.tsx`, `domain.ts`):** Menampilkan 6–7 kategori paling sering dipakai untuk 1-klik cepat, sub-bar otomatis untuk subkategori, serta panel pencarian yang mengelompokkan Induk → Subkategori dan pembuatan kategori baru instan. Memperbaiki `matchCategoryClient` agar tidak lagi memaksa kategori pertama saat teks catatan tidak cocok.
- **Hierarki Dashboard 3-Zona Bersih (`DashboardView.tsx`, `AccountsSection.tsx`):** Menghapus duplikasi tombol dan elemen analitik bising dari halaman utama; menyusun ulang menjadi (1) banner draf tinjauan + kartu ringkas total saldo & arus kas siklus ini, (2) grid kartu dompet sejajar yang ringkas, serta (3) dua kolom seimbang untuk Transaksi Terakhir dan Pantauan Anggaran / Pos Pengeluaran Terbesar.
- **Transaksi & Kalender Bebas Reset (`TransactionsView.tsx`, `useLedgerData.ts`):** Memperbaiki bug `setData(null)` saat ganti siklus bulan yang sebelumnya meng-unmount komponen dan mereset tampilan **Kalender** kembali ke **Harian**; kini perpindahan bulan berjalan *in-place* (mempertahankan mode Kalender/Mingguan), menyatukan pemilih `< Bulan >` + tombol `Hari Ini` di toolbar transaksi, dan melipat filter ke laci `Filter` yang rapi.
- **Sinkronisasi Realtime Instan & Persetujuan Draf 1-Klik (`useLedgerData.ts`, `useRealtimeSync.ts`, `PendingDraftsBanner.tsx`, `ReviewsView.tsx`, `AppChrome.tsx`):** Menambahkan urutan request & *cache-busting* pada *silent refresh*, efek *highlight* visual untuk transaksi/draf yang baru masuk, menu **Tinjauan** dengan badge jumlah antrean *live* di Sidebar/Topbar, tombol `+ Catat` terpusat di tengah navigasi bawah mobile, *toast* interaktif, serta tombol **Simpan 1-Klik** langsung pada draf masuk.

---

## [2.2.0] — 2026-11-27 — Fitur Reset Data Fleksibel & Wipe Semua Data

### Fitur & Keamanan Data
- **Endpoint `POST /v1/data/reset` (`routers/budgets.py`, `services/settings.py`):** Menambahkan dukungan reset data atomik dengan `lock_owner` dan validasi frasa konfirmasi di backend:
  - **Mode `partial` (konfirmasi `"RESET"`):** Opsi fleksibel untuk menghapus transaksi & mutasi saldo (termasuk cadangan), membersihkan antrean bukti/review & riwayat impor, menol-kan saldo awal dompet (`opening_balance → 0`), dan/atau menghapus anggaran bulanan.
  - **Mode `wipe` (konfirmasi `"WIPE SEMUA"`):** Menghapus seluruh data milik pemilik (dompet, kategori, transaksi, bukti, anggaran, merchant, skema, goal, pengaturan) hingga kondisi kosong total.
  - Mengirim event realtime `data:reset` via `WS /v1/ws` agar seluruh perangkat aktif langsung ter-refresh.
- **Zona Bahaya di Pengaturan (`web/features/settings/DangerZone.tsx`):** Menambahkan panel Zona Bahaya pada halaman Pengaturan (mode live) lengkap dengan checkbox pilihan fleksibel dan modal konfirmasi ketik frasa sebelum eksekusi.

---

## [2.1.0] — 2026-11-27 — Enhanced Scan Bukti BCA, Deteksi Sumber Dana & Transfer Antar Dompet Otomatis

### Fitur & Kecerdasan Bukti Transaksi
- **Identitas Dompet Opsional (`account_number`):** Menambahkan kolom opsional `account_number` (migrasi Alembic `0005_account_number.py`, non-unik agar 1 nomor HP bisa dipakai bersama di GoPay, OVO, DANA, ShopeePay) dengan tampilan tersamarkan (`•••• 7890`) di kartu dompet PWA dan input di Master Data.
- **Ekstraksi Gemini Vision Terstruktur (`ocr.py` & `receipt_matching.py`):** Membaca **jenis transaksi** (QRIS, Transfer ke BCA, BI-FAST, BCA Virtual Account, dll.), **berita transfer**, nominal pokok, biaya admin, total bayar, serta bank & nomor rekening asal/tujuan. Klasifikasi kategori memprioritaskan **Berita → Penerima/Merchant → Jenis Transaksi → histori** untuk pengeluaran maupun pemasukan.
- **Deteksi Otomatis Transfer Antar Dompet, Pemasukan & Sumber Dana:** Pencocokan nomor rekening dilakukan murni di backend (*exact*, *wildcard pattern match* untuk format tersamarkan tengah myBCA seperti `883 - 2** - **41` maupun tersamarkan depan m-BCA `***7890`, *suffix match*, dan peta prefix BCA VA `70001`/`39358`/`3901`/`122`/`09110` tanpa mengirim nomor rekening pemilik ke API AI; mengabaikan `Merchant PAN`, `Customer PAN`, dan `Pengakuisisi` pada bukti QRIS). Transfer antar dompet otomatis memisahkan `amount` dan `fee`; pengeluaran ke pihak luar memakai total bayar; nomor rekening mentah disamarkan (`****7890`) sebelum disimpan ke `source_events`.
- **Telegram & PWA Terpadu:** Bot Telegram kini mendukung simpan 1-klik untuk `transfer` (`Dari → Ke` + admin), `income`, dan `expense` serta memanfaatkan caption foto sebagai petunjuk dompet/berita. Form transaksi Web App (`EntryForm`) membuka auto-fill foto struk di semua tab dan otomatis berpindah tab sesuai hasil deteksi.

---

## [2.0.0] — 2026-11-26 — Refactor Arsitektur, Optimasi VPS Murah & Living Spec

### Arsitektur & Maintainability
- **Backend berlapis (`backend/app/`):** Memecah file datar/monolitik (`main.py`, `ledger.py`, `jobs.py`, `tools_api.py`) ke struktur `core/`, `models/`, `schemas/`, `services/`, dan `routers/` dengan seluruh model ORM diseragamkan ke SQLAlchemy 2.0 `Mapped` style.
- **Frontend modular (`web/`):** Memecah `page.tsx` (1.306 baris), `Entries.tsx` (1.081 baris), `Importer.tsx`, dan `globals.css` (2.680 baris) ke `hooks/`, `components/ui/`, `components/layout/`, `features/*`, `lib/format.ts`, dan `styles/{tokens,base,components,pages}.css`.
- **Pembersihan kode mati & dependency:** Menghapus Tailwind CSS v4 (tidak dipakai), `@fontsource/instrument-serif` (tidak dipakai), `postcss.config.mjs`, dan wrapper kosong `Receipt.tsx`.

### Performa & Efisiensi VPS Murah (512 MB – 2 GB RAM)
- **Single-request Bootstrap (`GET /v1/bootstrap`):** Memangkas pemuatan/refresh dashboard dari 7 HTTP request paralel/waterfall menjadi 1 HTTP request tunggal.
- **Eliminasi N+1 Query:** Batch query untuk `/v1/accounts` (3 query total), `/v1/transactions` (O(1) query), `/v1/summary`, `/v1/budgets`, dan `/v1/schemes`; menghapus `lock_owner` pada endpoint baca (`summary`); menambah SQL `SUM/GROUP BY` untuk agregasi; menambah shared `httpx.Client` dan cache `parser-rules.json`.
- **Migrasi Index Performa (`0004_performance_indexes.py`):** Menambahkan 7 index/composite index pada `transactions`, `account_entries`, `source_events`, dan `reserves`.
- **Hemat RAM OCR & PDF:** Menghapus `tesseract-ocr` & `pytesseract` (scan struk memakai Gemini Vision API saja) dan menjalankan WeasyPrint PDF dalam subprocess `spawn` terisolasi agar memori Pango/Cairo langsung dikembalikan ke OS.
- **Bundle & Sinkronisasi Frontend:** Menambahkan lazy-loading `next/dynamic` untuk seluruh halaman & modal sekunder, dynamic `import("./demo")` agar mode sandbox tidak ikut terunduh saat login, serta cooldown 30 detik pada `visibilitychange` saat WebSocket berstatus `live`.
- **Infrastruktur 3 Container (`compose.prod.yaml`):** Menggabungkan static build web langsung ke container `caddy` (menghapus container Nginx terpisah), menambahkan kompresi `zstd`/`gzip`, header cache `immutable` untuk `/_next/static/*`, tuning RAM PostgreSQL, dan batas memori per container.

### Dokumentasi Living Spec & Penjagaan 3 Lapis
- Menambahkan [AGENTS.md](../AGENTS.md), memperbarui [SPEC.md](../SPEC.md) & [README.md](../README.md), serta menyusun `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/VPS_DEPLOYMENT.md`, `docs/CHANGELOG.md`, dan `docs/openapi.json`.
- Menambahkan `ops/export_openapi.py` dan `backend/tests/test_docs_sync.py` + `test_performance.py`.
- Mengaktifkan GitHub Actions CI ([.github/workflows/verify.yml](../.github/workflows/verify.yml)) otomatis pada setiap `push` dan `pull_request` ke `main`.
