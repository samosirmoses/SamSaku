# Aturan Desain UI/UX & Design System — SamSaku (*Warm Quiet Luxury*)

Dokumen ini adalah **konstitusi desain** untuk seluruh antarmuka SamSaku (`web/`): tampilan, warna, tipografi, ikon, navigasi, dan pola interaksi. **Apa** yang ditampilkan tiap halaman (isi fitur, data, alur bisnis) diatur di [`SPEC.md` §4–§5](../SPEC.md); bila keduanya berbeda soal isi fitur, `SPEC.md` yang benar. Dokumen ini yang benar soal tampilan dan interaksi.

## 0. Cara Membaca Dokumen Ini

- **WAJIB** — aturan terukur yang bisa dicek dari kode (sebagian disertai perintah *Cek*). Pelanggarannya boleh menjadi `[BLOCKER]` QA dengan rujukan `UI_UX_RULES.md §n`.
- *Panduan* — arah rasa desain yang tidak bisa diukur pasti. Pelanggarannya hanya boleh menjadi `[NIT]`, tidak pernah `[BLOCKER]`.
- **Utang yang diketahui (§10)** — pelanggaran yang sudah ada sebelum aturan ini ditegakkan. PR **tidak wajib** melunasi utang di bagian yang tidak disentuhnya, tetapi **dilarang memperparahnya** (lihat §10).
- Semua angka kontras di dokumen ini dihitung dengan rumus WCAG 2.2 dan sudah dicek ke nilai token di `web/styles/tokens.css`.

---

## 1. Karakter & Larangan Anti-AI Aesthetic

*Panduan:* SamSaku berkarakter **Warm Quiet Luxury / Editorial Personal Wealth**: hangat di mata, jujur menyajikan angka, lega ruang napasnya, dan menyatu dengan logo [icon.svg](../web/public/icon.svg). Hindari kesan "template AI generik" atau dashboard admin.

**WAJIB:**
1. **Warna hanya lewat token.** Nilai warna literal (hex, `rgb()`, `rgba()`, `hsl()`) hanya boleh ditulis di `web/styles/tokens.css`. Komponen TSX dan CSS fitur wajib memakai `var(--…)`. Transparansi dibuat dengan `color-mix(in srgb, var(--token) N%, transparent)`, bukan `rgba()` baru. Pengecualian: identitas dompet di `web/lib/iconCatalog.ts` (§5.3) dan blok `@media print` yang memaksa palet terang. Aturan ini otomatis melarang palet bawaan Tailwind (Slate, Gray, Red, Amber, Green, dll.; contoh `#0f172a`, `#cbd5e1`, `#dc2626`, `#4ade80`) dan biru-abu dingin sebagai identitas.
   *Cek:* `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(" web/styles --include=*.css | grep -v tokens.css` dan `grep -rnE "#[0-9a-fA-F]{6}\b|rgba?\(" web/app web/components web/features web/hooks` — tidak boleh ada temuan baru di luar daftar §10.
2. **Tanpa *Box-in-a-Box*.** Elemen di dalam `.card` (atau kartu lain yang punya border/bayangan) tidak boleh punya border penuh atau bayangan sendiri. Pisahkan item dengan ruang kosong, latar tonal `--paper-subtle`, atau garis tipis `1px solid var(--line)` di satu sisi.
3. **Tanpa *badge* teks redundan per baris.** Jangan menaruh lencana `"Pengeluaran"`/`"Pemasukan"` di tiap baris transaksi bila tanda `+`/`−`, ikon kategori, dan warna nominal sudah menjelaskannya. Lencana status yang benar-benar menambah informasi (mis. `Pending` offline) boleh.
4. **Grafik hanya memakai palet §7.3.** Tidak ada warna pelangi atau neon.
5. **Maksimal 1 kartu pengingat kontekstual** di satu layar. Bila tidak ada aksi mendesak (tagihan jatuh tempo dekat / bukti menunggu tinjauan), kartu itu tidak dirender sama sekali, bukan sekadar disembunyikan dengan sisa ruang kosong.
6. **Konten tidak merentang penuh di desktop** (lihat §4.1).

---

## 2. Token Warna & Permukaan (`web/styles/tokens.css`)

### A. Mode Terang (*Warm Alabaster*)

| Peran | Token | Nilai |
|---|---|---|
| Kanvas dasar | `--ivory` / `--bg-canvas` | `#F7F5F0` |
| Permukaan kartu | `--paper` / `--bg-surface` | `#FFFFFF` |
| Permukaan tonal | `--paper-subtle` / `--bg-subtle` | `#EFECE4` |
| Teks utama | `--ink` | `#14231F` |
| Teks sekunder | `--muted` | `#5B6A65` |
| Garis halus | `--line` | `rgba(24, 61, 53, 0.08)` |
| Cincin fokus | `--focus-ring` | `#183D35` |

### B. Mode Gelap (*Obsidian Botanical Night*)

| Peran | Token | Nilai |
|---|---|---|
| Kanvas dasar | `--ivory` / `--bg-canvas` | `#0C1412` |
| Permukaan kartu | `--paper` / `--bg-surface` | `#131F1C` |
| Permukaan tonal | `--paper-subtle` / `--bg-subtle` | `#1B2B26` |
| Teks utama | `--ink` | `#F3F1EC` |
| Teks sekunder | `--muted` | `#95A7A1` |
| Garis halus | `--line` | `rgba(231, 208, 162, 0.09)` |
| Cincin fokus | `--focus-ring` | `#E7D0A2` |

### C. Aksen Brand & Semantik Finansial

| Peran | Token | Terang | Gelap |
|---|---|---|---|
| Brand / tombol primer | `--pine` (teks `--btn-fg`) | `#183D35` (teks `#F9F7F2`) | `#E7D0A2` (teks `#112923`) |
| Aksen emas | `--brass` | `#C8A96E` | `#E7D0A2` |
| Pemasukan | `--income-fg` | `#1B7A4E` | `#52C48A` |
| Pengeluaran | `--expense-fg` | `#C24136` | `#F0756A` |
| Transfer | `--transfer-fg` | `#2B6478` | `#6DB4CC` |
| Peringatan | `--warn-fg` | `#9E5B12` | `#E9B354` |

**WAJIB:**
1. **Kontras teks kecil (WCAG AA ≥ 4,5:1).** `--ink`, `--muted`, dan seluruh `--*-fg` semantik lolos AA di atas `--bg-canvas` dan `--bg-surface` di kedua mode (terendah: `--expense-fg` terang di kanvas 4,70). Di atas `--paper-subtle` mode terang, teks kecil hanya boleh `--ink` atau `--muted` (4,82); `--expense-fg` (4,34) dan `--warn-fg` (4,49) di sana hanya untuk teks ≥ 18,66px tebal atau ikon. Warna atau kombinasi baru wajib dihitung kontrasnya dan dicantumkan di PR.
2. **`--brass` bukan warna teks atau penanda tunggal di mode terang** (kontras 2,06:1 di kanvas). Pakai hanya untuk aksen dekoratif, garis patokan grafik, dan elemen di atas latar Pine.
3. **Cincin fokus** memakai `--focus-ring` (terang 10,97:1, gelap 12,40:1 di kanvas). Di dalam Hero berlatar Pine memakai `--brass-bright` (7,93:1).
4. **Tombol destruktif** (Hapus, Reset, Zona Bahaya) memakai latar `var(--expense-fg)` dan teks `var(--btn-fg)` (terang 4,78:1, gelap 5,46:1). Dilarang memakai merah literal.
5. **Sinkronisasi PWA.** `themeColor` di `viewport` (`web/app/layout.tsx`) mengikuti kanvas per mode (`#f7f5f0` / `#0c1412`). Di `web/public/manifest.webmanifest`, `background_color` = kanvas terang dan `theme_color` = `--pine` terang (warna splash dan jendela aplikasi terpasang). Mengganti token kanvas/pine wajib ikut mengganti ketiga nilai ini.

*Panduan:* proporsi kira-kira 60% kanvas hangat · 30% permukaan bersih · 10% aksen; `--brass` dipakai hemat (sekitar ≤ 5% layar).

---

## 3. Tipografi, Angka Rupiah, & Kepadatan Informasi

**WAJIB:**
1. **Satu keluarga font: DM Sans** (self-hosted via `@fontsource/dm-sans` bobot 400–700 di `web/app/layout.tsx`) dengan fallback font sistem. Dilarang menambah font lain atau mencantumkan font yang tidak dimuat di `--body`.
2. **`font-variant-numeric: tabular-nums`** pada seluruh nominal Rupiah, persentase, tanggal, dan angka tabel.
3. **Format uang hanya lewat `web/lib/format.ts`** (`money()`, `compactMoney()`, `formatDots()`). Dilarang memformat Rupiah manual. Tanda arah di baris transaksi: `+` pemasukan, `−` (U+2212, bukan tanda hubung) pengeluaran, `⇄` transfer.
4. **Nominal Hero dan layar kalkulator** tidak pernah terpotong (`…`) atau pecah baris. Ukurannya wajib menyusut bertahap untuk teks ≥ 12 dan ≥ 15 karakter (acuan: `web/features/dashboard/DashboardView.tsx`).
5. **Metadata baris** maksimal 1 baris, warna `--muted`, dipisah titik tengah (`Dompet · Kategori · 6 Des`).
6. **Privasi saldo (`MoneyScope`).** `balance` (saldo dompet, kas bebas, kekayaan bersih, proyeksi kas) tersamar `Rp ••••••` saat mode privasi aktif. `activity` (transaksi, arus kas, anggaran, grafik) tetap terbaca. Rincian cakupan di `SPEC.md` §4.

*Panduan skala:* nominal Hero terbesar di layar (bobot 700, `letter-spacing` sekitar `-0.03em`, maks. ±48px); judul halaman 20–24px/700; judul seksi 15–16px/650; item daftar utama ±14,5px/600; metadata ±12,5px.

---

## 4. Kanvas, Bentuk, & *Bottom Sheet*

**WAJIB:**
1. **Kanvas tengah:** area konten halaman (`.page-body`) dibatasi `max-width: 920px` di tengah.
2. **Radius dari token:** kartu `--radius-card` (22px), tombol/input `--radius-control` (13px), wadah ikon *squircle* `--radius-squircle` (14px). Bayangan kartu memakai `--card-shadow`, tanpa border tebal.
3. **Semua dialog memakai `web/components/ui/Modal.tsx`.** Komponen ini sudah menyediakan `<dialog>` modal bawaan (fokus terkunci, `Esc`), *drag handle*, dan integrasi tombol *Back* (`useBackLayer`). Di mobile (`≤ 768px`) varian `sheet` tampil sebagai *Bottom Sheet* (sudut atas 24px, ruang aman `env(safe-area-inset-bottom)`). Di desktop (`≥ 769px`) tampil sebagai dialog tengah atau *drawer* kanan. Dilarang membuat overlay/dialog buatan sendiri.
4. **Breakpoint baku:** `440px` (HP kecil), `768px` / `769px` (batas mobile–desktop), `1080px` (desktop lebar). Breakpoint lain hanya boleh untuk kasus tinggi layar (`max-height`) dan wajib diberi komentar alasan.

*Panduan:* padding horizontal ±20px di HP dan ±32–44px di desktop; jarak antar seksi utama 20–24px.

---

## 5. Ikonografi & Identitas Dompet

**WAJIB:**
1. **Katalog ikon kategori ≥ 40** (`CATEGORY_ICON_CATALOG` di `web/lib/iconCatalog.ts`, saat ini 43) yang relevan dengan keseharian Indonesia, tampil di *tinted squircle*, dan dapat dipilih per kategori (`category.icon`). Jangan menjatuhkan mayoritas kategori ke satu ikon generik.
2. **Baris transaksi menampilkan ikon kategori** (atau ikon mutasi khusus untuk `transfer`) di sisi kiri, bukan panah seragam.
3. **Identitas dompet** (BCA, Mandiri, BRI, BNI, Jago, SeaBank, blu, GoPay, OVO, DANA, ShopeePay, Tunai, Emas, Investasi, dll.) memakai **kode huruf + aksen warna lembut** dari `resolveWalletBrand()`. **Dilarang memakai logo, glyph, atau aset merek resmi** bank/e-wallet. Teks kode wajib lolos kontras 4,5:1 di **kedua** mode.

---

## 6. Navigasi, Tombol *Back*, & Arah Tombol

### A. Struktur Navigasi (*Menu Fokus*)

**WAJIB** (isi tiap halaman di `SPEC.md` §4):
1. Satu pekerjaan uang = satu halaman, tidak dikubur di sub-tab: **Beranda**, **Transaksi**, **Rencana** (Anggaran, Tagihan, Tabungan), **Harta** (Dompet, Aset & Investasi), **Wawasan** (Analisa, Kategori).
2. **Beranda maksimal 3 fokus:** Hero → 1 pengingat kontekstual (§1.5) → 5 aktivitas terakhir.
3. **Desktop:** sidebar berkelompok sesuai urutan di atas, badge jumlah tagihan jatuh tempo, dan tepat 1 aksi utama `+ Catat`.
4. **Mobile:** *Bottom Nav* 5 slot `Beranda · Transaksi · [+] · Anggaran · Menu`. `[+]` membuka *Quick Action Sheet* dan `Menu` membuka *Menu Sheet* (grid halaman lain + badge tagihan).
5. **Avatar profil (kanan atas)** berisi Laporan, Impor & Backup, Kunci PIN, Telegram, dan Kelola User. Master Kategori ada di halaman Kategori.
6. Rute lama (`wealth`, `budgets` bertab, `stats`, `masters`) dialihkan lewat `resolveLegacyRoute` (`web/components/layout/navigation.ts`).

### B. Tombol *Back* (Anti-Tertutup Mendadak)

**WAJIB:**
1. Setiap sheet, sub-sheet, *slide-over*, dan halaman turunan dari Beranda terdaftar di *history stack* lewat `useBackLayer` (`web/hooks/useBackStack.ts`); `Modal.tsx` sudah melakukannya otomatis.
2. Urutan respons tombol *Back* fisik/gestur: tutup sub-sheet → tutup sheet aktif → keluar dari halaman turunan/filter → kembali ke Beranda → toast `"Tekan kembali sekali lagi untuk keluar"`. Aplikasi tidak boleh tertutup selama masih di dalam sheet atau di luar Beranda.

### C. Arah Tombol

**WAJIB:**
1. Tidak ada *hamburger* (`☰`) di mobile. Halaman turunan (Profil, filter rincian) menampilkan tombol **`← Kembali`** di kiri atas Topbar.
2. Tombol tukar mengikuti sumbu susunan: susunan atas–bawah (mis. dompet asal/tujuan Transfer di HP) memakai `ArrowUpDown` (`⇅`), bukan `↔`.
3. Pemilih siklus `< Bulan >` berada di posisi header yang sama di setiap halaman dan tidak mereset mode tampilan aktif.

---

## 7. Penyajian Data & Visualisasi

**WAJIB:**
1. **Tanpa grafik gepeng.** Belanja harian/mingguan tidak boleh berbagi skala tinggi dengan pemasukan gaji bulanan. Pakai kurva kumulatif (*Spending Pace*) terhadap patokan, atau pisahkan skalanya.
2. **Analisa terbaca makro → meso → mikro:** *Cashflow Bridge* → laju belanja & daftar kategori → rincian kategori. Mengetuk kategori membuka *sheet* rincian **di tempat**, tidak pindah halaman. Isi tiap lapis ada di `SPEC.md` §4 butir 5.
3. **Palet grafik** (sesuai pemakaian di `web/features/analytics/`):
   - garis/seri utama: `--pine`;
   - patokan, rata-rata, dan siklus lalu: `--brass`, garis putus-putus;
   - proyeksi: warna seri yang sama, putus-putus, opasitas lebih rendah;
   - pemasukan / pengeluaran: `--income-fg` / `--expense-fg`;
   - status laju: `--warn-fg` (akan lewat batas), `--expense-fg` (lewat batas);
   - grid dan sumbu: `--line`; label: `--muted`;
   - lebih dari 3 seri kategori: `--tone-{sage,terra,ochre,teal,plum,brass}-fg` sesuai urutan itu.

---

## 8. Form Input Transaksi (*Clean Calculator Sheet*)

**WAJIB:**
1. **Layar utama input tepat 6 zona** (fitur baru masuk ke `⋯ Opsi`, bukan zona ke-7):
   1. segmen jenis `Keluar · Masuk · Transfer` + ikon `📷 Scan` dan `⚡ Ketik Cepat` di sudut atas;
   2. **nominal besar** + input *Catatan* 1 baris tepat di bawahnya;
   3. kapsul `[Dompet] · [Tanggal] · [⋯ Opsi]`;
   4. 1 baris ikon kategori tersering + tombol `Semua` (5 ikon di desktop, 3 ikon di HP sehingga 4 kolom);
   5. baris *Sisa saldo* tersamar (`Rp ••••••` + ikon 👁);
   6. numpad kalkulator + tombol `Simpan` dan `+ Simpan & Lagi`.
2. **Pemilih kategori `Semua`** berupa *sheet* berisi pencarian + **grid 4 kolom seragam** (ikon di atas, nama pendek di bawah). Dilarang menumpuk *chip* teks di form utama. Subkategori muncul tanpa membuat tinggi form melompat.
3. **Fitur lanjutan terpisah:** Scan Struk AI, Ketik Cepat, Split Kategori, Refund, dan Jadikan Tagihan Rutin berada di *sheet* atau `⋯ Opsi`.
4. **Tanpa *layout shift*:** di mobile, sheet input bertinggi tetap `92dvh`, numpad dan `Simpan` menempel di bawah. Ekspresi kalkulator, pesan *Tersimpan*, dan status scan memakai baris status bertinggi tetap di bawah nominal. Nominal bertinggi tetap (font menyusut horizontal saja). Grid kategori tidak berubah ukuran saat numpad dibuka/ditutup. Di HP, mengetuk nominal membuka numpad (bukan keyboard sistem) dan fokus ke *Catatan* menutup numpad.
5. **Penjaga saldo:** kapsul dompet hanya menampilkan nama. Sisa saldo tampil `Rp ••••••` dengan 👁 untuk mengintip sementara (tidak disimpan). Kartu dompet transfer dan simulasi saldo mengikuti status yang sama. Peringatan `Saldo tidak cukup` tampil tanpa membuka angka.

---

## 9. Login, Aksesibilitas, & Struktur File

**WAJIB:**
1. **Halaman login khusus yang tenang** beridentitas logo SamSaku, dengan tautan kecil *Lihat Simulasi Demo* di bawah. Pengguna yang belum login tidak boleh langsung dilempar ke dashboard berisi data contoh. Alur aktivasi admin, kode undangan, sesi, dan *seed* data pengguna baru diatur di `SPEC.md` §5.
2. **Target sentuh mobile** minimal `44 × 44px` dengan jarak antar target minimal `8px`.
3. **Fokus terlihat:** setiap elemen interaktif punya indikator `:focus-visible` (§2 WAJIB 3). `outline: none` hanya boleh bila ada pengganti yang terlihat (border atau `box-shadow` warna `--focus-ring`) pada selektor yang sama.
4. **Gerak dikurangi:** setiap `animation` yang berulang (`infinite`) atau lebih dari 1 detik, serta animasi masuk sheet/dialog, wajib dimatikan di blok `@media (prefers-reduced-motion: reduce)`. Spinner pemuatan boleh tetap berputar.
5. **Ukuran file** (sama dengan `AGENTS.md` §2): setiap file di `web/app`, `web/components`, `web/features`, `web/hooks`, `web/lib`, dan `web/styles` **< 400 baris**. File baru dilarang monolitik. Styling ditaruh di file modular per domain di `web/styles/`, bukan di file bernama versi/override.

*Panduan:* pengguna baru hasil kode undangan sebaiknya langsung melihat Beranda yang rapi (kategori berikon dan dompet pertama sudah tersedia).

---

## 10. Utang Kepatuhan yang Diketahui (audit 2026-12-11)

Pelanggaran di bawah ini sudah ada sebelum aturan ditegakkan dan dilunasi lewat tiket tersendiri. Aturan main:

- PR yang **tidak menyentuh** baris/file di daftar ini tidak boleh di-`[BLOCKER]` karena utang ini.
- PR yang **menyentuh** baris berutang wajib membuatnya patuh, atau setidaknya tidak memperparahnya (warna literal baru, `!important` baru, atau baris tambahan di file yang sudah ≥ 400 baris = `[BLOCKER]`).
- Butir yang sudah lunas dihapus dari daftar di PR yang melunasinya.

| Aturan | Lokasi | Masalah |
|---|---|---|
| §1.1 | `web/styles/components.css:45-52` | tombol bahaya `#dc2626`/`#b91c1c` (Tailwind) → §2 WAJIB 4 |
| §1.1 | `web/styles/components.css:224` | `#cbd5e1` (Tailwind Slate-300) |
| §1.1 | `web/styles/components.css:296-300` | Hero masuk/keluar `#4ade80`/`#f87171` (Tailwind) |
| §1.1 | `web/styles/components.css:104-105`, `web/styles/v4.css:145-146` | gradien Hero ditulis literal dan dobel di dua file |
| §1.1 | `web/styles/pages.css:83-89`, `:165`, `:1198` (badge `#b45309`), `:1507-1508`; `web/styles/base.css:277` | warna amber/green Tailwind dan putih literal |
| §1.1 | `web/styles/v4.css:165-219`, `web/styles/components.css:142-272` | warna teks Hero literal (perlu token khusus permukaan Pine) |
| §1.1 | `base.css` (7), `components.css` (26), `pages.css` (8), `planning.css` (2), `v4.css` (17) | 60 `rgba()` literal; prioritas: `rgba(217, 119, 6, …)` dan `rgba(21, 128, 61, …)` (Tailwind amber-600/green-700) |
| §5.3 | `web/lib/iconCatalog.ts:80-108` | teks kode dompet hanya punya warna mode terang; di mode gelap kontrasnya 1,42–3,29:1 |
| §9.3 | `web/styles/v4.css:602`, `web/styles/components.css:982` | input nominal `outline: none` tanpa pengganti fokus |
| §9.4 | `web/styles/base.css:290` (`livePulse` infinite), `web/styles/components.css:788` (`freshHighlight` 3,2 dtk) | tidak dimatikan saat *reduced motion* |
| §4.4 | `web/styles/*.css` | breakpoint di luar baku: `630px`, `640px`, `800px` |
| §9.5 | `web/styles/components.css` (2159), `pages.css` (1687), `v4.css` (1060, 67 `!important`), `health.css` (453); `web/lib/demo.ts` (2006), `domain.ts` (716), `analyticsCycle.ts` (400) | melebihi batas 400 baris; `v4.css` adalah lapisan override bernama versi |
| §3.3 | `web/lib/format.ts` `money()` | angka negatif memakai `-` (tanda hubung) dari `Intl`, sedangkan `compactMoney()` memakai `−` |
| — | `web/features/dashboard/WalletStrip.tsx` | komponen tidak dipakai lagi sejak Beranda 3 fokus (kode mati) |
