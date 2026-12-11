# Aturan UI/UX SamSaku

Berlaku untuk semua kode di `web/`. Isi fitur tiap halaman diatur `SPEC.md` §4 dan §5. Dokumen ini mengatur tampilan dan interaksi.

Setiap bagian punya dua daftar:

- **Wajib**: bisa dicek dari kode. Pelanggarannya boleh menjadi `[BLOCKER]` dengan rujukan `UI_UX_RULES.md §n`.
- **Panduan**: soal rasa desain. Pelanggarannya paling berat `[NIT]`.

Pelanggaran lama yang sudah diketahui dicatat di §9.

---

## 1. Warna

Sistem desain SamSaku bernama Warm Quiet Luxury: hijau pine tua dan emas kalem di atas krem hangat (mode terang) atau hijau kehitaman (mode gelap). Semua nilai ada di `web/styles/tokens.css`.

| Peran | Token | Terang | Gelap |
|---|---|---|---|
| Kanvas | `--bg-canvas` (`--ivory`) | `#F7F5F0` | `#0C1412` |
| Kartu | `--bg-surface` (`--paper`) | `#FFFFFF` | `#131F1C` |
| Latar tonal | `--paper-subtle` | `#EFECE4` | `#1B2B26` |
| Teks utama | `--ink` | `#14231F` | `#F3F1EC` |
| Teks sekunder | `--muted` | `#5B6A65` | `#95A7A1` |
| Garis | `--line` | `rgba(24, 61, 53, 0.08)` | `rgba(231, 208, 162, 0.09)` |
| Tombol primer | `--pine` / teks `--btn-fg` | `#183D35` / `#F9F7F2` | `#E7D0A2` / `#112923` |
| Emas | `--brass` | `#C8A96E` | `#E7D0A2` |
| Fokus | `--focus-ring` | `#183D35` | `#E7D0A2` |
| Pemasukan | `--income-fg` | `#1B7A4E` | `#52C48A` |
| Pengeluaran | `--expense-fg` | `#C24136` | `#F0756A` |
| Transfer | `--transfer-fg` | `#2B6478` | `#6DB4CC` |
| Peringatan | `--warn-fg` | `#9E5B12` | `#E9B354` |

**Wajib**

1. Warna literal (hex, `rgb()`, `rgba()`, `hsl()`) hanya boleh ditulis di `tokens.css`. Transparansi memakai `color-mix(in srgb, var(--token) N%, transparent)`. Pengecualian: `resolveWalletBrand()` di `web/lib/iconCatalog.ts` dan blok `@media print`.
   Cek: `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(" web/styles --include=*.css | grep -v tokens.css` dan `grep -rnE "#[0-9a-fA-F]{6}\b|rgba?\(" web/app web/components web/features web/hooks`. Tidak boleh ada temuan di luar §9.
2. Teks kecil wajib kontras minimal 4,5:1 (WCAG AA). Semua token teks di tabel lolos di atas `--bg-canvas` dan `--bg-surface`. Di atas `--paper-subtle` mode terang, teks kecil hanya boleh `--ink` atau `--muted`. Kombinasi warna baru wajib dihitung kontrasnya di PR.
3. `--brass` tidak dipakai untuk teks atau penanda tunggal di mode terang, karena kontrasnya hanya 2:1.
4. Indikator fokus memakai `outline: 2px solid var(--focus-ring)`. Di dalam `.hero` memakai `--brass-bright`. `outline: none` hanya boleh bila diganti border atau `box-shadow` berwarna `--focus-ring` pada selektor yang sama.
5. Tombol destruktif (hapus, reset) memakai latar `var(--expense-fg)` dan teks `var(--btn-fg)`.
6. `themeColor` di `web/app/layout.tsx` mengikuti kanvas tiap mode. Di `web/public/manifest.webmanifest`, `background_color` sama dengan kanvas terang dan `theme_color` sama dengan `--pine` terang. Bila token itu berubah, ketiga nilai ini ikut diubah.

**Panduan**

- Sebagian besar layar berupa kanvas dan kartu. Pine dan emas hanya untuk hal yang perlu dilihat.
- Hindari palet biru-abu dingin dan warna neon.

---

## 2. Huruf dan Angka

**Wajib**

1. Satu font: DM Sans dari `@fontsource/dm-sans` (bobot 400 sampai 700), dengan cadangan font sistem. Jangan menambah font lain.
2. Nominal, persentase, tanggal, dan angka tabel memakai `font-variant-numeric: tabular-nums`.
3. Rupiah diformat hanya lewat `web/lib/format.ts` (`money()`, `compactMoney()`, `formatDots()`).
4. Tanda arah di baris transaksi: `+` untuk pemasukan, `−` (U+2212, bukan tanda hubung) untuk pengeluaran, `⇄` untuk transfer.
5. Nominal di Hero dan kalkulator tidak boleh terpotong atau pindah baris. Ukurannya mengecil bertahap mulai 12 dan 15 karakter (lihat `DashboardView.tsx`).
6. Keterangan di bawah item daftar maksimal satu baris, warna `--muted`, dipisah titik tengah. Contoh: `BCA · Makan · 6 Des`.
7. Mode privasi menyamarkan saldo (`MoneyScope` `balance`: saldo dompet, kas bebas, kekayaan bersih, proyeksi kas) menjadi `Rp ••••••`. Transaksi, arus kas, anggaran, dan grafik (`activity`) tetap terbaca.

**Panduan**

- Nominal Hero adalah teks terbesar di layar, tebal 700, paling besar sekitar 48px.
- Judul halaman 20 sampai 24px, judul seksi 15 sampai 16px, item daftar sekitar 14,5px, keterangan sekitar 12,5px.

---

## 3. Tata Letak

**Wajib**

1. Konten halaman (`.page-body`) paling lebar `920px` dan berada di tengah.
2. Radius memakai token: kartu `--radius-card`, tombol dan input `--radius-control`, wadah ikon `--radius-squircle`. Kartu memakai bayangan `--card-shadow`, bukan border tebal.
3. Tidak ada kotak bergaris di dalam kotak bergaris. Item di dalam kartu dipisah jarak, latar `--paper-subtle`, atau satu garis `1px solid var(--line)`.
4. Breakpoint yang dipakai: `440px`, `768px` (dan `769px` untuk `min-width`), `1080px`. Media query `max-height` boleh, dengan komentar alasannya.
5. Semua dialog memakai `web/components/ui/Modal.tsx`. Di layar `768px` ke bawah, varian `sheet` tampil dari bawah layar dengan pegangan di atas dan jarak `env(safe-area-inset-bottom)`. Di layar lebih lebar tampil di tengah atau sebagai panel kanan. Jangan membuat overlay sendiri.
6. Paling banyak satu kartu pengingat per layar. Bila tidak ada yang mendesak (tagihan dekat jatuh tempo atau bukti menunggu tinjauan), kartu itu tidak dirender.

**Panduan**

- Jarak tepi sekitar 20px di HP dan 32 sampai 44px di desktop. Jarak antar seksi 20 sampai 24px.

---

## 4. Ikon

**Wajib**

1. Ikon hanya dari `lucide-react`. Antarmuka tidak memakai emoji. Karakter `+`, `−`, `⇄`, dan `↳` boleh dipakai sebagai teks.
2. Katalog ikon kategori (`CATEGORY_ICON_CATALOG` di `web/lib/iconCatalog.ts`) berisi minimal 40 ikon yang sesuai kebutuhan sehari-hari di Indonesia. Ikon bisa dipilih per kategori (`category.icon`).
3. Baris transaksi menampilkan ikon kategorinya di kiri, atau ikon transfer untuk transfer.
4. Jangan menaruh label seperti "Pengeluaran" atau "Pemasukan" di setiap baris bila tanda, ikon, dan warna nominal sudah menjelaskannya. Label yang menambah informasi, misalnya `Pending`, boleh.
5. Dompet ditandai dengan kode huruf dan warna lembut dari `resolveWalletBrand()`. Logo resmi bank atau e-wallet dilarang. Teks kode wajib kontras minimal 4,5:1 di mode terang dan gelap.

---

## 5. Navigasi

**Wajib**

1. Satu pekerjaan, satu halaman. Urutannya: Beranda, Transaksi, Rencana (Anggaran, Tagihan, Tabungan), Harta (Dompet, Aset & Investasi), Wawasan (Analisa, Kategori).
2. Beranda berisi tiga bagian saja: Hero, satu kartu pengingat (§3.6), dan 5 transaksi terakhir.
3. Desktop memakai sidebar berkelompok dengan badge jumlah tagihan jatuh tempo dan satu tombol utama `+ Catat`.
4. Mobile memakai bar bawah lima slot: `Beranda`, `Transaksi`, `Catat` (tombol bulat `Plus` di tengah), `Anggaran`, `Menu`. `Catat` membuka pilihan aksi cepat. `Menu` membuka grid halaman lainnya dengan badge tagihan.
5. Mobile tidak memakai menu hamburger. Halaman turunan seperti Profil menampilkan tombol `Kembali` dengan ikon `ArrowLeft` di kiri atas.
6. Menu avatar di kanan atas berisi Laporan, Impor & Backup, Kunci PIN, Telegram, dan Kelola User.
7. Rute lama (`wealth`, `budgets` bertab, `stats`, `masters`) dialihkan oleh `resolveLegacyRoute`.
8. Setiap sheet, sub-sheet, panel, dan halaman turunan didaftarkan ke riwayat browser lewat `useBackLayer` (`Modal.tsx` sudah melakukannya). Tombol kembali menutup lapisan dengan urutan: sub-sheet, sheet, halaman turunan atau filter, lalu kembali ke Beranda. Di Beranda muncul toast `Tekan kembali sekali lagi untuk keluar`.
9. Tombol tukar mengikuti arah susunan. Dua kolom yang bertumpuk atas-bawah (dompet asal dan tujuan di HP) memakai `ArrowUpDown`.
10. Pemilih bulan berada di posisi header yang sama di semua halaman dan tidak mengubah mode tampilan yang sedang aktif.

---

## 6. Grafik dan Analisa

**Wajib**

1. Belanja harian atau mingguan tidak boleh satu skala dengan gaji bulanan. Pakai kurva kumulatif terhadap patokan, atau skala terpisah.
2. Halaman Analisa dibaca dari besar ke kecil: arus kas, lalu laju belanja dan daftar kategori, lalu rincian kategori. Mengetuk kategori membuka sheet rincian di halaman yang sama.
3. Warna grafik:
   - seri utama `--pine`;
   - patokan, rata-rata, dan siklus lalu `--brass` putus-putus;
   - proyeksi memakai warna serinya, putus-putus dan lebih pudar;
   - pemasukan `--income-fg`, pengeluaran `--expense-fg`;
   - laju yang akan melewati batas `--warn-fg`, yang sudah lewat `--expense-fg`;
   - grid dan sumbu `--line`, label `--muted`;
   - bila lebih dari tiga kategori, pakai `--tone-sage-fg`, `--tone-terra-fg`, `--tone-ochre-fg`, `--tone-teal-fg`, `--tone-plum-fg`, `--tone-brass-fg` sesuai urutan ini.

---

## 7. Form Catat Transaksi

**Wajib**

1. Layar utama form berisi enam bagian, berurutan dari atas:
   1. pilihan `Keluar`, `Masuk`, `Transfer`, ditambah tombol ikon Scan Struk (`Camera`) dan Ketik Cepat (`Zap`);
   2. nominal besar dan kolom catatan satu baris;
   3. tombol dompet, tanggal, dan opsi lain;
   4. satu baris kategori yang sering dipakai ditambah tombol `Semua` (5 ikon di desktop, 3 di HP);
   5. sisa saldo yang disamarkan, dengan tombol `Eye` untuk melihat sebentar;
   6. tombol angka (numpad), tombol `Simpan`, dan `Simpan & Lagi`.

   Fitur baru masuk ke opsi lain, bukan menjadi bagian ketujuh.
2. Tombol `Semua` membuka sheet berisi pencarian dan grid kategori 4 kolom yang sama lebar, dengan ikon di atas dan nama di bawah.
3. Scan Struk, Ketik Cepat, Split Kategori, Refund, dan Jadikan Tagihan Rutin dibuka dari sheet atau menu opsi, tidak tampil di layar utama.
4. Tata letak tidak boleh bergeser saat mengetik:
   - di HP tinggi sheet tetap `92dvh`, numpad dan tombol simpan menempel di bawah;
   - ekspresi kalkulator, pesan tersimpan, dan status scan tampil di satu baris bertinggi tetap di bawah nominal;
   - ukuran grid kategori tidak berubah saat numpad dibuka atau ditutup;
   - di HP, mengetuk nominal membuka numpad (bukan keyboard sistem), dan mengetuk catatan menutup numpad.
5. Tombol dompet hanya menampilkan nama. Sisa saldo tampil `Rp ••••••` sampai `Eye` diketuk, dan tidak diingat setelahnya. Kartu dompet di form transfer mengikuti aturan yang sama. Peringatan `Saldo tidak cukup` tetap muncul tanpa membuka angkanya.

---

## 8. Login, Aksesibilitas, dan Struktur File

**Wajib**

1. Pengguna yang belum login melihat halaman login dengan logo SamSaku dan tautan kecil `Lihat Simulasi Demo` di bawah. Jangan langsung membuka dashboard berisi data contoh. Alur akun diatur `SPEC.md` §5.
2. Area sentuh di mobile minimal `44 × 44px`, dengan jarak antar area minimal `8px`.
3. Animasi yang berulang terus, yang lebih dari 1 detik, dan animasi muncul sheet dimatikan di dalam `@media (prefers-reduced-motion: reduce)`. Spinner pemuatan boleh tetap berputar.
4. Setiap file di `web/app`, `web/components`, `web/features`, `web/hooks`, `web/lib`, dan `web/styles` kurang dari 400 baris (sama dengan `AGENTS.md` §2). CSS ditaruh di file per domain, bukan file penimpa bernama versi.

---

## 9. Pelanggaran Lama (audit 11 Desember 2026)

Aturan main:

- PR yang tidak menyentuh lokasi di bawah tidak boleh diblokir karena pelanggaran ini.
- PR yang menyentuh lokasi di bawah tidak boleh memperburuknya. Warna literal baru, `!important` baru, atau baris tambahan di file yang sudah 400 baris atau lebih adalah `[BLOCKER]`.
- Butir yang sudah diperbaiki dihapus dari tabel di PR yang memperbaikinya.

| Aturan | Lokasi | Masalah |
|---|---|---|
| §1.1, §1.5 | `web/styles/components.css:45-52` | tombol bahaya memakai `#dc2626` dan `#b91c1c` |
| §1.1 | `web/styles/components.css:224` | `#cbd5e1` (abu-biru Tailwind) |
| §1.1 | `web/styles/components.css:296-300` | angka masuk dan keluar di Hero memakai `#4ade80` dan `#f87171` |
| §1.1 | `web/styles/components.css:104-105`, `web/styles/v4.css:145-146` | gradien Hero ditulis literal di dua file |
| §1.1 | `web/styles/components.css:142-272`, `web/styles/v4.css:165-219` | warna teks Hero literal, perlu token untuk permukaan pine |
| §1.1 | `web/styles/pages.css:83-89`, `:165`, `:1198`, `:1507-1508`; `web/styles/base.css:277` | warna amber, hijau, dan putih literal |
| §1.1 | `base.css` (7), `components.css` (26), `pages.css` (8), `planning.css` (2), `v4.css` (17) | 60 `rgba()` literal. Dahulukan `rgba(217, 119, 6, …)` dan `rgba(21, 128, 61, …)` |
| §4.5 | `web/lib/iconCatalog.ts:80-108` | warna kode dompet hanya untuk mode terang, kontrasnya 1,4 sampai 3,3:1 di mode gelap |
| §1.4 | `web/styles/v4.css:602`, `web/styles/components.css:982` | input nominal memakai `outline: none` tanpa pengganti |
| §8.3 | `web/styles/base.css:290`, `web/styles/components.css:788` | animasi `livePulse` dan `freshHighlight` tidak dimatikan |
| §3.4 | `web/styles/*.css` | breakpoint `630px`, `640px`, `800px` |
| §8.4 | `components.css` (2159), `pages.css` (1687), `v4.css` (1060, 67 `!important`), `health.css` (453), `lib/demo.ts` (2006), `lib/domain.ts` (716), `lib/analyticsCycle.ts` (400) | melebihi 400 baris |
| §2.4 | `web/lib/format.ts` | `money()` menulis negatif dengan tanda hubung, `compactMoney()` dengan `−` |
| | `web/features/dashboard/WalletStrip.tsx` | tidak dipakai lagi |
