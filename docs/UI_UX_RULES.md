# Aturan UI/UX SamSaku

Berlaku untuk semua kode di `web/`. Isi fitur tiap halaman diatur `SPEC.md` §4 dan §5. Dokumen ini mengatur tampilan dan interaksi.

Setiap bagian punya dua daftar:

- **Wajib**: bisa dicek dari kode. Pelanggarannya boleh menjadi `[BLOCKER]` dengan rujukan `UI_UX_RULES.md §n`.
- **Panduan**: soal rasa desain. Pelanggarannya paling berat `[NIT]`.

Pelanggaran lama yang sudah diketahui dicatat di §10.

---

## 1. Warna

Sistem desain SamSaku bernama Warm Quiet Luxury: hijau pine tua dan emas kalem di atas krem hangat (mode terang) atau hijau kehitaman (mode gelap). Semua nilai ada di `web/styles/tokens.css`.

| Peran | Token | Terang | Gelap |
|---|---|---|---|
| Kanvas | `--ivory` | `#F7F5F0` | `#0C1412` |
| Kartu | `--paper` | `#FFFFFF` | `#131F1C` |
| Latar tonal | `--paper-subtle` | `#EFECE4` | `#1B2B26` |
| Teks utama | `--ink` | `#14231F` | `#F3F1EC` |
| Teks sekunder | `--muted` | `#5B6A65` | `#95A7A1` |
| Garis | `--line` | `rgba(24, 61, 53, 0.08)` | `rgba(231, 208, 162, 0.09)` |
| Tombol primer | `--pine` / teks `--btn-fg` | `#183D35` / `#F9F7F2` | `#E7D0A2` / `#112923` |
| Tombol hapus | `--danger-bg` / hover `--danger-bg-hover` / teks `--danger-fg` | `#C24136` / `#A6342A` / `#FFFFFF` | `#C9463B` / `#B33A30` / `#FFFFFF` |
| Emas | `--brass` | `#C8A96E` | `#E7D0A2` |
| Fokus | `--focus-ring` | `#183D35` | `#E7D0A2` |
| Pemasukan | `--income-fg` | `#1B7A4E` | `#52C48A` |
| Pengeluaran | `--expense-fg` | `#C24136` | `#F0756A` |
| Transfer | `--transfer-fg` | `#2B6478` | `#6DB4CC` |
| Peringatan | `--warn-fg` (latar `--warn-bg`, garis `--warn-border`) | `#9E5B12` | `#E9B354` |
| Lencana peringatan penuh | `--warn-solid-bg` / teks `--warn-solid-fg` | `#9E5B12` / `#FFFFFF` | `#E9B354` / `#1A1205` |

**Wajib**

1. Warna literal (hex, `rgb()`, `rgba()`, `hsl()`) hanya boleh ditulis di `tokens.css`. Transparansi memakai `color-mix(in srgb, var(--token) N%, transparent)`. Pengecualian: `resolveWalletBrand()` di `web/lib/iconCatalog.ts`, `themeColor` di `web/app/layout.tsx`, dan blok `@media print`.
   Cek: `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(" web/styles --include=*.css | grep -v tokens.css` dan `grep -rnE "#[0-9a-fA-F]{6}\b|rgba?\(" web/app web/components web/features web/hooks`. Tidak boleh ada temuan di luar §10.
2. Teks kecil wajib kontras minimal 4,5:1 (WCAG AA). Semua token teks di tabel lolos di atas `--ivory` dan `--paper`. Di atas `--paper-subtle` mode terang, teks kecil hanya boleh `--ink` atau `--muted`. Kombinasi warna baru wajib dihitung kontrasnya di PR.
3. `--brass` tidak dipakai untuk teks, garis fokus, atau penanda tunggal di mode terang, karena kontrasnya hanya 2:1.
4. Indikator fokus memakai `outline: 2px solid var(--focus-ring)`. Di dalam `.hero` memakai `--brass-bright`. `outline: none` hanya boleh bila diganti border atau `box-shadow` berwarna `--focus-ring` pada selektor yang sama atau pada `:focus-within` wadahnya.
5. Tombol destruktif (hapus, reset) memakai kelas `.btn.danger`, yang membaca token `--danger-*`.
6. `themeColor` di `web/app/layout.tsx` mengikuti kanvas tiap mode. Di `web/public/manifest.webmanifest`, `background_color` sama dengan kanvas terang dan `theme_color` sama dengan `--pine` terang. Bila token itu berubah, ketiga nilai ini ikut diubah.
7. Pengeluaran biasa (baris transaksi, total hari/minggu, rekap Transaksi, detail transaksi, nominal kategori) memakai `--ink` dengan tanda `−`. `--expense-fg` dipakai untuk yang perlu perhatian: lewat batas anggaran, saldo atau proyeksi minus, tagihan terlambat, error, serta angka `Uang Keluar` di ringkasan arus kas (Hero, Analisa) yang berpasangan dengan `Uang Masuk`.
8. Grafik memakai `web/components/charts` (visx) dan warna seri `--chart-1` sampai `--chart-5` dalam urutan tetap: seri pertama hijau, kedua kuningan, lalu biru, zaitun, ungu. Pasangan ini lolos uji buta warna (protan/deutan ΔE ≥ 8) dan kontras ≥ 3:1 di `--paper` terang dan gelap. Warna ikut entitas, bukan peringkat; lebih dari 5 seri dilipat ke `Lainnya` dengan `--muted`. Uang masuk vs keluar di grafik memakai seri 1 dan 2, bukan `--income-fg`/`--expense-fg`, karena merah disimpan untuk peringatan (butir 7). Grafik digambar pada lebar wadahnya (`useChartWidth`), bukan SVG ber-`viewBox` tetap, supaya teks sumbu tetap `--fs-2xs` (11px) di semua layar. Grafik ≥2 seri punya legenda; kisi dan sumbu memakai `--line` dan `--muted`; nilai tidak ditulis di setiap batang.

**Panduan**

- Sebagian besar layar berupa kanvas dan kartu. Pine dan emas hanya untuk hal yang perlu dilihat.
- Permukaan pine gelap (Hero) hanya ada di Beranda, supaya tetap terasa sebagai pusat. Halaman lain (Tagihan, Dompet, Aset & Investasi, Tabungan) dibuka `PageSummary` terang di atas kanvas.
- Hindari palet biru-abu dingin dan warna neon.

---

## 2. Huruf dan Angka

**Wajib**

1. Font teks: DM Sans dari `@fontsource/dm-sans` (bobot 400 sampai 700), dengan cadangan font sistem. Paling banyak satu font tampilan tambahan (judul atau angka besar) boleh dipakai bila tercatat di daftar aset §11 dan di-host sendiri lewat Fontsource.
2. Nominal, persentase, tanggal, dan angka tabel memakai `font-variant-numeric: tabular-nums`.
3. Rupiah diformat hanya lewat `web/lib/format.ts` (`money()`, `compactMoney()`, `formatDots()`). Bentuk ringkas memakai koma desimal Indonesia: `Rp2,6jt`, `Rp1,3M`, bukan `Rp2.6jt` (titik adalah pemisah ribuan).
4. Tanda arah di baris transaksi: `+` untuk pemasukan, `−` (U+2212, bukan tanda hubung) untuk pengeluaran, `⇄` untuk transfer.
5. Nominal di Hero, `PageSummary`, dan kalkulator tidak boleh terpotong atau pindah baris. Ukurannya mengecil bertahap mulai 12 dan 15 karakter (lihat `DashboardView.tsx` dan `PageSummary.tsx`).
6. Judul halaman (`h1`) memakai `--fs-display-sm` (`clamp(20px, 2.2vw, 24px)`), tebal `--fw-bold`.
7. Keterangan di bawah item daftar maksimal satu baris, warna `--muted`, dipisah titik tengah. Contoh: `BCA · Makan · 6 Des`.
8. Mode privasi menyamarkan saldo (`MoneyScope` `balance`: saldo dompet, kas bebas, kekayaan bersih, proyeksi kas) menjadi `Rp ••••••`. Transaksi, arus kas, anggaran, dan grafik (`activity`) tetap terbaca.
9. Ukuran dan bobot huruf hanya memakai token di `tokens.css`: `--fs-3xs` 10px, `--fs-2xs` 11px, `--fs-xs` 12px, `--fs-sm` 13px, `--fs-md` 14px (teks badan), `--fs-lg` 15px, `--fs-xl` 16px, `--fs-2xl` 18px, `--fs-3xl` 20px, `--fs-4xl` 22px, `--fs-5xl` 24px, `--fs-6xl` 28px, `--fs-7xl` 32px; ukuran cair `--fs-display-xs` sampai `--fs-display-xl` untuk judul dan nominal, `--fs-hero-sm` dan `--fs-hero` untuk nominal utama; bobot `--fw-medium` 500, `--fw-semibold` 600, `--fw-bold` 700. Tidak ada ukuran setengah piksel. Berlaku juga untuk `fontSize`/`fontWeight` di `style={{}}`. Dijaga `web/tests/design-scale.test.ts`.

**Panduan**

- Nominal Hero adalah teks terbesar di layar, tebal 700, paling besar sekitar 48px.
- Judul seksi `--fs-lg` sampai `--fs-xl`, item daftar `--fs-md` sampai `--fs-lg`, keterangan `--fs-xs` sampai `--fs-sm`.
- Label kecil di atas nominal Hero ditulis kalimat biasa (`Uang siap pakai`), bukan huruf kapital renggang.

---

## 3. Tata Letak

**Wajib**

1. Konten halaman (`.page-body`) paling lebar `920px` dan berada di tengah. Pengecualian: Beranda di layar `1080px` ke atas (`.page-body.is-home`) melebar sampai `1200px` untuk kolom kanan `300px` (§5.2).
2. Radius memakai token: kartu `--radius-card`, tombol dan input `--radius-control` (12px, termasuk `.btn.sm`), wadah ikon `--radius-squircle`, sheet `--radius-sheet`. Kartu memakai bayangan `--card-shadow`, bukan border tebal.
3. Tidak ada kotak bergaris di dalam kotak bergaris. Item di dalam kartu dipisah jarak, latar `--paper-subtle`, atau satu garis `1px solid var(--line)`.
4. Breakpoint yang dipakai: `440px`, `768px` (dan `769px` untuk `min-width`), `1080px`. Media query `max-height` boleh, dengan komentar alasannya.
5. Semua dialog memakai `web/components/ui/Modal.tsx`. Di layar `768px` ke bawah, varian `sheet` tampil dari bawah layar dengan pegangan di atas dan jarak `env(safe-area-inset-bottom)`. Di layar lebih lebar tampil di tengah atau sebagai panel kanan. Jangan membuat overlay sendiri.
6. Membuka dialog tidak boleh menggeser lebar halaman di desktop. `html` memakai `scrollbar-gutter: stable`.
7. Paling banyak satu kartu pengingat per layar. Bila tidak ada yang mendesak (tagihan dekat jatuh tempo atau bukti menunggu tinjauan), kartu itu tidak dirender.
8. Jarak, radius, dan lapisan memakai skala di `tokens.css`, juga di `style={{}}`:
   - Jarak (`padding`, `margin`, `gap`): `--space-2` sampai `--space-32`, kelipatan 2px (nama = nilai px). Nilai px mentah hanya boleh `1px` (garis) atau di atas `32px` (ukuran tata letak, mis. ruang bebas di atas bottom nav). Margin negatif ditulis `calc(-1 * var(--space-N))`.
   - Radius: `--radius-2xs` 2px, `--radius-xs` 4px, `--radius-sm` 6px, `--radius-md` 8px, `--radius-lg` 10px, `--radius-control` 12px, `--radius-squircle` 14px, `--radius-xl` 16px, `--radius-2xl` 20px, `--radius-card` 22px, `--radius-sheet` 24px, `--radius-pill` (pil), `--radius-round` (lingkaran). Selain itu hanya `0` atau `inherit`.
   - Lapisan (`z-index`): `--z-below`, `--z-base`, `--z-raised`, `--z-float`, `--z-sticky` untuk tumpukan di dalam komponen; `--z-inline-bar`, `--z-topbar`, `--z-sidebar`, `--z-bottom-nav`, `--z-toast`, `--z-lock` untuk lapisan aplikasi. Lapisan baru ditambahkan ke `tokens.css`, bukan angka di tempat.
   - Dijaga `web/tests/design-scale.test.ts`, yang juga memastikan setiap `var(--token)` terdefinisi dan setiap kelas pada tombol `.btn` punya gaya.

**Panduan**

- Jarak tepi sekitar `--space-20` di HP dan 32 sampai 44px di desktop. Jarak antar seksi `--space-20` sampai `--space-24`.

---

## 4. Ikon

**Wajib**

1. Ikon antarmuka dari `lucide-react`. Satu set ikon tambahan untuk peran tertentu (mis. ikon kategori berwarna) boleh dipakai bila tercatat di §11; satu peran memakai satu set saja. Ikon kategori (`CatIcon`) memakai Phosphor bobot *duotone* yang disalin jadi teks SVG oleh `web/scripts/gen-category-glyphs.mjs` ke `web/components/ui/categoryGlyphs.ts`; lapisan latarnya ikut `currentColor` dengan opasitas 0,34. Ikon kategori baru ditambahkan lewat skrip itu, bukan dengan mengimpor Phosphor di kode aplikasi. Antarmuka tidak memakai emoji. Karakter `+`, `−`, `⇄`, dan `↳` boleh dipakai sebagai teks.
2. Katalog ikon kategori (`CATEGORY_ICON_CATALOG` di `web/lib/iconCatalog.ts`) berisi minimal 40 ikon yang sesuai kebutuhan sehari-hari di Indonesia. Ikon bisa dipilih per kategori (`category.icon`).
3. Baris transaksi menampilkan ikon kategorinya di kiri, atau ikon transfer untuk transfer.
4. Jangan menaruh label seperti "Pengeluaran" atau "Pemasukan" di setiap baris bila tanda, ikon, dan warna nominal sudah menjelaskannya. Label yang menambah informasi, misalnya `Pending`, boleh.
5. Dompet ditandai dengan kode huruf dan warna lembut dari `resolveWalletBrand()`. Logo resmi bank atau e-wallet dilarang. Teks kode wajib kontras minimal 4,5:1 di mode terang dan gelap.
6. Ilustrasi, pola dekoratif, dan animasi vektor (SVG, Lottie/dotLottie, Rive) boleh dipakai bila tercatat di §11 dan warnanya mengikuti token (SVG `currentColor` atau tema Lottie per mode). Pola yang digambar dari kode, seperti roset guilloche di `web/components/ui/Guilloche.tsx`, tidak perlu dicatat. Paling banyak satu dekorasi besar per halaman. Dekorasi di layar kerja harian membawa informasi (medali Tabungan sekaligus progres total target); ilustrasi murni hanya untuk keadaan kosong, onboarding, login, dan momen selesai (target tercapai). Komponen yang tersedia: `Medallion` (medali guilloche berisi progres; Tabungan dan skor Kesehatan), `EngravedArt` (5 ilustrasi garis ukir: `receipt`, `envelope`, `wallet`, `chart`, `calendar`, dipakai lewat `EmptyState art`), `Stamp` (cap `Lunas`/`Tercapai`), dan roset besar di belakang kartu layar Masuk. Kalender 30 hari di Tagihan adalah dekorasi besar halaman itu dan membawa informasi (hari jatuh tempo dan totalnya).

---

## 5. Navigasi

**Wajib**

1. Satu pekerjaan, satu halaman. Urutannya: Beranda, Transaksi, Rencana (Anggaran, Tagihan, Tabungan), Harta (Dompet, Aset & Investasi), Wawasan (Analisa, Kategori).
2. Beranda berisi tiga bagian saja: Hero, satu kartu pengingat (§3.7), dan 5 transaksi terakhir. Hero berisi nominal utama, paling banyak satu tautan di bawahnya, pita jatah harian siklus (`HeroPace`, selalu dirender bila ada `pacing` supaya tinggi Hero tetap), lalu `Uang masuk` dan `Uang keluar`. Di HP (`440px` ke bawah) Hero memakai jarak ringkas supaya kartu berikutnya ikut terlihat di layar pertama. Di desktop `1080px` ke atas Beranda boleh punya kolom kanan berisi tagihan jatuh tempo 7 hari dan 3 anggaran paling rawan; kolom ini tidak dirender di bawah `1080px` dan bukan kartu pengingat kedua.
3. Desktop memakai sidebar berkelompok dengan badge jumlah tagihan jatuh tempo dan satu tombol utama `+ Catat`.
4. Mobile memakai bar bawah lima slot: `Beranda`, `Transaksi`, `Catat` (tombol bulat `Plus` di tengah), `Anggaran`, `Menu`. Mengetuk `Catat` langsung membuka form Catat pada `Keluar`; tekan-lama (500ms) atau klik kanan membuka sheet aksi cepat (Scan, Beli aset, Bayar tagihan, Sisihkan tabungan, dan tiga jenis transaksi). Tombol `+ Catat` di sidebar desktop juga langsung membuka form. `Menu` membuka grid halaman lainnya dengan badge tagihan.
5. Mobile tidak memakai menu hamburger. Halaman turunan seperti Profil menampilkan tombol `Kembali` dengan ikon `ArrowLeft` di kiri atas.
6. Menu avatar di kanan atas berisi Laporan, Impor & Backup, Kunci PIN, Telegram, dan Kelola User.
7. Rute lama (`wealth`, `budgets` bertab, `stats`, `masters`) dialihkan oleh `resolveLegacyRoute`.
8. Setiap sheet, sub-sheet, panel, dan halaman turunan didaftarkan ke riwayat browser lewat `useBackLayer` (`Modal.tsx` sudah melakukannya). Tombol kembali menutup lapisan dengan urutan: sub-sheet, sheet, halaman turunan atau filter, lalu kembali ke Beranda. Di Beranda muncul toast `Tekan kembali sekali lagi untuk keluar`.
9. Tombol tukar mengikuti arah susunan. Dua kolom yang bertumpuk atas-bawah (dompet asal dan tujuan di HP) memakai `ArrowUpDown`.
10. Pemilih bulan berada di posisi header yang sama di semua halaman dan tidak mengubah mode tampilan yang sedang aktif. Di layar `440px` ke bawah, pemilih bulan ringkas (`Des 2026`, tanpa ikon kalender dan tanpa tombol `Bulan Ini`) duduk di baris yang sama dengan `h1`; keterangan siklus di bawah `h1` tanpa tahun. Di Transaksi pemilih tetap di toolbar.
11. Topbar HP tidak mengulang judul halaman: judul di samping logo baru muncul setelah `h1` tergulir (scroll-driven animation, `web/styles/motion.css`). Browser tanpa dukungan tetap menampilkannya seperti biasa.

---

## 6. Tombol dan Elemen yang Muncul-Hilang

**Wajib**

1. Footer form dan sheet memakai `web/components/ui/FormActions.tsx` (form catat transaksi memakai `EntryFormFooter.tsx`). Urutannya: tombol hapus terpisah di kiri, tombol sekunder (`Batal`), lalu tombol utama paling kanan. Di layar `768px` ke bawah, tombol footer sama lebar.
2. Label tombol tidak berubah saat memproses. Jangan mengganti teks menjadi `Menyimpan…` atau sejenisnya. Tombol diberi `disabled`, `aria-busy="true"`, dan spinner kecil.
3. Menghapus selalu dua langkah. `Hapus` membuka baris konfirmasi berisi teks peringatan di baris sendiri, lalu tombol batal dan tombol konfirmasi.
4. Elemen yang bisa muncul atau hilang memesan ruangnya sendiri (`visibility: hidden`, `min-height`, atau slot bertinggi tetap) supaya konten lain tidak bergeser. Ini berlaku untuk pesan error (`ErrorNote`), status tersimpan, tombol kondisional (`Bulan Ini`, tombol hapus isian), pil sinkronisasi, dan kartu memuat (`.card.loading`).
5. Di layar `768px` ke bawah, `.btn`, `.icon-btn`, dan `.month-btn` minimal `44 × 44px`, dengan jarak antar area sentuh minimal `8px`.

---

## 7. Grafik dan Analisa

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
   - selisih `vs lalu` memakai `--muted`; merah hanya untuk yang sudah lewat batas;
   - bila lebih dari tiga kategori, pakai `--tone-sage-fg`, `--tone-terra-fg`, `--tone-ochre-fg`, `--tone-teal-fg`, `--tone-plum-fg`, `--tone-brass-fg` sesuai urutan ini.
4. Warna status anggaran (bar, persen, kalimat laju) di Anggaran, Analisa, Kategori, dan sheet rincian diambil dari satu fungsi `budgetTone()` di `web/lib/budgetTone.ts`: `over` (lewat batas) `--expense-fg`, `warn` (status warning, laju `fast`, atau proyeksi `will_overrun`) `--warn-fg`, `ok` `--income-fg`, `muted` (dijeda). Jangan menghitung ulang aturan ini di komponen.

---

## 8. Form Catat Transaksi

**Wajib**

1. Layar utama form berisi enam bagian, berurutan dari atas:
   1. pilihan `Keluar`, `Masuk`, `Transfer`, ditambah tombol ikon Scan Struk (`Camera`) dan Ketik Cepat (`Zap`);
   2. nominal besar dan kolom catatan satu baris;
   3. tombol dompet, tanggal, dan opsi lain;
   4. satu baris kategori yang sering dipakai ditambah tombol `Semua` (5 ikon di desktop, 3 di HP);
   5. sisa saldo yang disamarkan, dengan tombol `Eye` untuk melihat sebentar;
   6. tombol angka (numpad) dan baris tombol: `Hapus` di kiri (hanya saat mengubah), `Simpan & Lagi` (hanya saat mencatat baru), lalu `Simpan` paling kanan.

   Fitur baru masuk ke opsi lain, bukan menjadi bagian ketujuh.
2. Tombol `Semua` membuka sheet berisi pencarian dan grid kategori 4 kolom yang sama lebar, dengan ikon di atas dan nama di bawah.
3. Scan Struk, Ketik Cepat, Split Kategori, Refund, dan Jadikan Tagihan Rutin dibuka dari sheet atau menu opsi, tidak tampil di layar utama.
4. Tata letak tidak boleh bergeser saat mengetik:
   - di HP tinggi sheet tetap `92dvh`, numpad dan tombol simpan menempel di bawah; di HP pendek (tinggi layar `700px` ke bawah, mis. 360×640 dan iPhone SE) sheet setinggi layar dikurangi `8px` dan jarak vertikal dipadatkan (`web/styles/entry-compact.css`) sehingga seluruh numpad dan tombol simpan tetap terlihat tanpa scroll;
   - ekspresi kalkulator, pesan tersimpan, dan status scan tampil di satu baris bertinggi tetap di bawah nominal;
   - ukuran grid kategori tidak berubah saat numpad dibuka atau ditutup;
   - di HP, mengetuk nominal membuka numpad (bukan keyboard sistem), dan mengetuk catatan menutup numpad.
5. Di layar `768px` ke bawah, pilihan jenis dan tombol dompet, tanggal, opsi minimal setinggi `44px`. Satu-satunya pengecualian: tombol numpad boleh `40px` bila tinggi layar `780px` ke bawah.
6. Tombol dompet hanya menampilkan nama. Sisa saldo tampil `Rp ••••••` sampai `Eye` diketuk, dan tidak diingat setelahnya. Kartu dompet di form transfer mengikuti aturan yang sama. Peringatan `Saldo tidak cukup` tetap muncul tanpa membuka angkanya.

---

## 9. Login, Aksesibilitas, dan Struktur File

**Wajib**

1. Pengguna yang belum login melihat halaman login dengan logo SamSaku dan tautan kecil `Lihat Simulasi Demo` di bawah. Jangan langsung membuka dashboard berisi data contoh. Alur akun diatur `SPEC.md` §5.
2. Animasi yang berulang terus, yang lebih dari 1 detik, dan animasi muncul sheet dimatikan di dalam `@media (prefers-reduced-motion: reduce)`. Spinner pemuatan boleh tetap berputar.
3. Setiap file di `web/app`, `web/components`, `web/features`, `web/hooks`, `web/lib`, dan `web/styles` kurang dari 400 baris (sama dengan `AGENTS.md` §2). CSS ditaruh di file per domain, bukan file penimpa bernama versi.
4. Gerak (animasi dan transisi) memakai token di `tokens.css`: kurva `--ease-out` (masuk), `--ease-in` (keluar), `--ease-standard` (perubahan warna), durasi interaksi `--dur-fast` (140ms), `--dur-base` (220ms), `--dur-slow` (320ms), dan durasi koreografi `--dur-enter` (420ms), `--dur-stage` (560ms), `--dur-reveal` (640ms), `--dur-draw` (900ms). Transisi memakai token, bukan `0.15s ease`. Pengecualian: jeda bertingkat (`calc(... * 45ms + 80ms)`) dan putaran berulang (`spin360`, `livePulse`, `freshHighlight`). Animasi masuk dan keluar dikumpulkan di `web/styles/motion.css`; koreografi halaman, grafik, dan momen Hero di `web/styles/choreography.css` (diimpor tepat sebelum `motion.css`).
   - Yang dianimasikan hanya `transform`, `opacity`, dan warna. Lebar bar progres boleh bertransisi. Jangan menganimasikan `height`, `margin`, `padding`, atau posisi yang menggeser konten lain (sejalan dengan §6.4).
   - `transition: all` dilarang. Sebutkan propertinya satu per satu.
   - Tanpa pantulan atau *overshoot*: kurva tidak boleh melewati nilai akhirnya. Respons UI paling lama `--dur-slow`; bar progres yang terisi saat tampil paling lama 700ms.
   - Dialog dan sheet: masuk dengan `--dur-base` (dialog tengah) atau `--dur-slow` (sheet dari bawah, drawer dari kanan), keluar dengan `--dur-fast`. Animasi keluar dijalankan `Modal.tsx` untuk tombol tutup, `Esc`, klik backdrop, dan tombol kembali.
   - Pindah halaman: panggung (`PageStage`, `.page-stage`) memudar masuk `--dur-base` tanpa transform (supaya elemen sticky/fixed tetap di tempatnya). Sidebar, topbar, dan bar bawah tidak ikut bergerak.
   - Koreografi halaman (`web/components/layout/PageStage.tsx`): ringkasan, Hero, dan kartu tingkat atas naik 18px dari skala 0,985 sambil muncul (560ms, `--ease-out`), berurutan dari atas dengan jeda 70ms, paling banyak 6 langkah. Kartu di bawah lipatan baru muncul saat digulir masuk layar. Gerak di dalam kartu (baris `.cascade`, bar progres, cincin) ditahan sampai kartunya tampil, dan grafik baru tergambar saat ±45% grafiknya terlihat. Tanpa JS atau dengan `prefers-reduced-motion` semua blok langsung tampil.
   - Grafik tergambar sekali saat tampil atau saat datanya diganti pengguna: batang naik dari garis dasar (620ms, tunda 45ms per kolom, paling banyak 12 langkah), garis ditarik dari kiri (`pathLength={1}`, 900ms), area memudar sesudahnya, cincin Sebaran aset berputar masuk dengan potongan muncul berurutan. Paling lama 900ms per elemen.
   - Cincin dan medali progres (`.dial-arc`) diperlakukan seperti bar progres: `stroke-dashoffset` boleh bertransisi, tergambar sekali saat tampil, paling lama 700ms.
   - Nominal utama yang bisa berubah (angka besar `PageSummary`, Hero Beranda dan arus kasnya, arus kas Analisa, rencana bulan, nominal target tabungan) memakai `web/components/ui/RollingMoney.tsx` (NumberFlow): digit bergulir 640ms dengan kurva `--ease-out`, tanpa pantulan. Saat pertama tampil angka langsung benar; yang bergulir hanya perubahan nilai. Saldo di mode privasi tetap `Rp ••••••` statis.
   - Daftar buku besar boleh memakai `.cascade` (baris muncul berurutan, tunda 36ms per baris, paling banyak 7 langkah) sebagai satu-satunya gerak masuk di dalam halaman. Baris memberi indeks lewat `--i`.
   - Gerak berbasis JS memakai Motion (`motion/react`) lewat `MotionProvider` (`LazyMotion` + `MotionConfig`): fitur dimuat lambat, hanya komponen `m.*`, transisi *tween* dengan kurva `--ease-out` (`MOTION_EASE_OUT`), tanpa pegas, paling lama 0,7 detik, dan gerak transform mati di `prefers-reduced-motion` (`reducedMotion="user"`).
   - Tab bergaya pil dalam wadah `.is-glide` meluncur lewat `SegInk` (Motion `layoutId`, `--dur-slow`): tinta tab aktif pindah ke tab baru di semua browser. Wadah jadi konteks tumpukan supaya tinta selalu di bawah label. Dipakai di tab Analisa, mode tampilan Transaksi, jenis transaksi di form Catat, dan tab Masuk/Kode Undangan.
   - `TxList`: transaksi baru masuk turun 6px sambil muncul, transaksi terhapus memudar (`--dur-fast`) lalu baris di bawahnya merapat lewat transform (`layout="position"`). Bila lebih dari 3 baris berubah sekaligus (ganti bulan, filter), daftar tampil langsung tanpa gerak per baris.
   - Sheet dan drawer di layar ≤768px bisa diseret turun dari pegangan atau judulnya. Dilepas setelah 120px atau cukup cepat, sheet meluncur keluar dari posisi jari (`--dur-fast`); selain itu kembali ke tempatnya tanpa pantulan.
   - Cap `Stamp` (`Lunas`, `Tercapai`) dicap sekali saat muncul: dari skala 1,35 ke 1 sambil muncul, `--dur-slow`, tanpa pantulan. Mati di `prefers-reduced-motion`.
   - Momen pembuka, sekali per sesi tab (`useSessionIntro`, `sessionStorage`): angka utama yang diberi `intro` (Hero Beranda dan arus kasnya, ringkasan Dompet, Aset, Tabungan, Tagihan, arus kas Analisa) bergulir dari nol 900ms setelah bloknya mulai naik; Hero Beranda dilewati kilau kuningan sekali (900ms). Pita jatah harian naik per hari (tunda 14ms per hari). Kunjungan berikutnya di sesi yang sama menampilkan angka langsung benar.
   - Bar bawah HP: garis kuningan meluncur ke tab aktif (`SegInk id="bottom-nav"`), ikon tab baru membesar dari 0,82 (`--dur-slow`). Baris transaksi, baris kategori Analisa, dan baris aksi mengecil ke 0,985 saat ditekan.

**Panduan**

- Gerak menjawab aksi pengguna, bukan hiasan. Satu hal bergerak dalam satu waktu. Nominal tidak dihitung naik dari nol saat halaman dibuka (*count-up*), kecuali momen pembuka sekali per sesi di atas; selebihnya yang bergerak hanya perubahan nilai lewat `RollingMoney`. Koreografi tetap satu urutan dari atas ke bawah: jangan menambah gerak masuk sendiri di dalam kartu yang sudah ikut `PageStage`. Jangan memakai `RollingMoney` di baris daftar panjang (transaksi, kategori), cukup di angka utama.
- Elemen yang tergulir boleh memakai *scroll-driven animation* sebagai peningkatan progresif, misalnya judul topbar desktop yang baru muncul setelah `h1` tergulir. Tanpa dukungan browser, tampilan tetap seperti biasa.

---

## 10. Pelanggaran Lama (audit 11 Desember 2026)

Aturan main:

- PR yang tidak menyentuh lokasi di bawah tidak boleh diblokir karena pelanggaran ini.
- PR yang menyentuh lokasi di bawah tidak boleh memperburuknya. Warna literal baru, `!important` baru, atau baris tambahan di file yang sudah 400 baris atau lebih adalah `[BLOCKER]`.
- Butir yang sudah diperbaiki dihapus dari tabel di PR yang memperbaikinya.

| Aturan | Lokasi | Masalah |
|---|---|---|
| §9.3 | `lib/demo.ts` (2001), `lib/domain.ts` (720) | melebihi 400 baris (ditunda ke Epic berikutnya) |

---

## 11. Aset dan Pustaka Pihak Ketiga

Aset (font, set ikon, ilustrasi, animasi) dan pustaka UI dari luar boleh dipakai. Setiap yang dipakai dicatat di tabel di bawah dalam PR yang menambahkannya.

**Wajib**

1. Lisensi mengizinkan penggunaan komersial dan disertakan dalam aplikasi (MIT, ISC, Apache-2.0, OFL, CC0, atau lisensi pembuat yang setara). Lisensi yang meminta atribusi dicantumkan di halaman Profil & Pengaturan.
2. Di-host sendiri: dipasang lewat npm atau disimpan di `web/public/`. Tidak memuat dari CDN atau situs pihak ketiga saat aplikasi berjalan, supaya PWA tetap jalan offline dan data pemakaian tidak bocor.
3. Ukuran: tambahan JS di muatan awal paling banyak 15 KB (gzip) per pustaka. Yang lebih besar dimuat malas (`next/dynamic` atau `import()`) di halaman yang memakainya. File aset (gambar, Lottie) paling besar 60 KB per berkas.
4. Warna mengikuti token mode terang dan gelap (§1). Aset yang warnanya tidak bisa diatur tidak dipakai.
5. Animasi dari pustaka mengikuti §9.4 (kurva tanpa pantulan, durasi) dan mati di `prefers-reduced-motion`.
6. Satu pekerjaan, satu pustaka: misalnya satu pustaka animasi, satu set ilustrasi. Pustaka kedua untuk pekerjaan yang sama perlu menggantikan yang lama.
7. Logo resmi bank, e-wallet, atau merek lain tetap dilarang (§4.5).

| Aset / pustaka | Versi | Lisensi | Peran | Muatan |
|---|---|---|---|---|
| `lucide-react` | 0.562 | ISC | ikon antarmuka | per ikon |
| `@fontsource/dm-sans` | 5.2 | OFL | font teks | awal |
| `@number-flow/react` | 0.6 | MIT | angka bergulir (`RollingMoney`) | awal, ±6 KB |
| `motion` | 15.0 | MIT | gerak JS: tab meluncur, baris keluar-masuk, sheet diseret (`MotionProvider`) | awal ±12 KB; fitur drag dan layout ±38 KB dimuat lambat |
| `@visx/scale`, `@visx/shape`, `@visx/group`, `@visx/curve` | 4.0 | MIT | grafik (`web/components/charts`, Analisa, Aset) | dimuat lambat bersama halaman Analisa dan Aset, ±11 KB |
| `@phosphor-icons/react` | 2.1 | MIT | sumber ikon kategori duotone, hanya dipakai skrip saat pengembangan | ±9 KB glyph di `categoryGlyphs.ts` |
