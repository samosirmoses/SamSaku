# Aturan Desain UI/UX & Design System — SamSaku (*Warm Quiet Luxury*)

Dokumen ini adalah **Konstitusi Desain Wajib** untuk seluruh pengembangan antarmuka SamSaku (`web/`). Setiap perubahan komponen, halaman, warna, ikon, maupun alur interaksi **wajib** mematuhi aturan di bawah ini agar aplikasi selalu terasa bersih, tenang, berkarakter khas manusia (*human-crafted*), dan bebas dari kesan "template AI generik".

---

## 1. Filosofi Utama & Larangan Keras (*Anti-AI Aesthetic*)

SamSaku mengusung karakter **Warm Quiet Luxury / Editorial Personal Wealth** (sekelas *Copilot Money* & *Wise*): hangat di mata, jujur menyajikan angka, lega ruang napasnya, dan menyatu utuh dengan identitas logo [icon.svg](../web/public/icon.svg).

### DILARANG KERAS (Anti-Pola yang Membuat Aplikasi Terlihat Kaku / Buatan AI)
1. **Dilarang memakai palet biru-abu dingin *Tailwind Slate*** (`#0f172a`, `#1e293b`, `#f4f6f9`, `#f8fafc`, `#e2e8f0`) sebagai latar belakang atau warna identitas utama.
2. **Dilarang membuat *Box-in-a-Box*** (kotak ber-border di dalam kotak ber-border lainnya). Di dalam satu kartu/seksi, pisahkan item memakai ruang kosong (*whitespace*) atau garis pemisah tipis sangat lembut (*hairline*), **bukan** menumpuk kartu bergaris tepi berlapis-lapis.
3. **Dilarang menempelkan *badge/pill* teks redundan di setiap baris** (contoh: dilarang menaruh lencana teks `"Pengeluaran"` atau `"Pemasukan"` berulang-ulang di setiap baris transaksi ketika simbol `+`/`−`, ikon kategori, dan warna nominal sudah menjelaskan maknanya).
4. **Dilarang memakai warna pelangi tabrakan pada grafik** (biru sian menyala, ungu neon, oranye tajam). Seluruh warna visualisasi data wajib harmonis dengan palet botanikal hangat SamSaku.
5. **Dilarang menumpuk banner peringatan di atas layar.** Maksimal hanya boleh ada **1 kartu pengingat kontekstual**, dan kartu tersebut **wajib disembunyikan (`0px`)** apabila tidak ada aksi mendesak (tagihan jatuh tempo dekat / bukti menunggu tinjauan).
6. **Dilarang merentangkan konten memenuhi seluruh lebar monitor desktop** seperti dashboard admin pabrik.

---

## 2. Sistem Token Warna & Permukaan (`web/styles/tokens.css`)

Seluruh warna komponen **wajib** menggunakan CSS custom properties dari `web/styles/tokens.css` (dilarang menulis *hardcoded hex* sembarangan di komponen TSX/CSS fitur) dengan rasio harmoni **60% Kanvas Hangat · 30% Permukaan Bersih · 10% Aksen Pine, Brass & Semantik**:

### A. Palet Mode Terang (*Warm Alabaster*)
- **Kanvas Dasar (`--ivory` / `--bg-canvas`):** `#F7F5F0` *(krem kertas hangat lembut, tidak menyilaukan mata)*
- **Permukaan Kartu (`--paper` / `--bg-surface`):** `#FFFFFF`
- **Permukaan Tonal Sekunder (`--paper-subtle`):** `#EFECE4` *(untuk kapsul pasif, hover lembut, & grup latar tanpa border kaku)*
- **Teks Utama (`--ink`):** `#14231F` *(hijau-arang gelap hangat, bukan hitam `#000000`)*
- **Teks Sekunder (`--muted`):** `#61706B` *(kontras lolos WCAG AA `>= 4.5:1`)*
- **Garis Halus (`--line`):** `rgba(24, 61, 53, 0.08)`

### B. Palet Mode Gelap (*Obsidian Botanical Night*)
- **Kanvas Dasar (`--ivory` / `--bg-canvas`):** `#0C1412`
- **Permukaan Kartu (`--paper` / `--bg-surface`):** `#131F1C`
- **Permukaan Tonal Sekunder (`--paper-subtle`):** `#1B2B26`
- **Teks Utama (`--ink`):** `#F3F1EC`
- **Teks Sekunder (`--muted`):** `#95A7A1`
- **Garis Halus (`--line`):** `rgba(231, 208, 162, 0.09)`

### C. Aksen Brand & Semantik Finansial
- **Brand Utama (`--pine`):** `#183D35` (*Deep Forest Pine* sesuai logo; pada mode gelap tombol primer memakai aksen terang hangat `#E7D0A2` dengan teks `#112923` agar kontras tajam dan elegan).
- **Aksen Emas Kalem (`--brass`):** `#C8A96E` (terang) / `#E7D0A2` (gelap & di atas Hero Pine) — gunakan hemat (`<= 5%` area layar) untuk *focus ring*, aksen kartu Hero, dan penanda elemen terpilih.
- **Pemasukan (`--income-fg`):** `#1B7A4E` (terang) / `#52C48A` (gelap) — *Botanical Sage* yang menenangkan.
- **Pengeluaran (`--expense-fg`):** `#C24136` (terang) / `#F0756A` (gelap) — *Warm Terracotta* yang jelas namun tidak memicu kecemasan visual.
- **Transfer (`--transfer-fg`):** `#2B6478` (terang) / `#6DB4CC` (gelap) — *Muted Slate Teal*.
- **Peringatan (`--warn-fg`):** `#A86214` (terang) / `#E9B354` (gelap) — *Warm Ochre*.
- **Sinkronisasi PWA:** `theme_color` dan `background_color` pada `web/public/manifest.webmanifest` serta `viewport` di `web/app/layout.tsx` wajib selaras dengan palet ini.

---

## 3. Tipografi, Angka Rupiah, & Kepadatan Informasi

1. **Font Utama:** Gunakan keluarga font geometris hangat (*Plus Jakarta Sans* / *DM Sans* self-hosted dengan fallback sistem modern tanpa memuat font tak terpakai sesuai batas hemat performa).
2. **Kesejajaran Angka Wajib (`tabular-nums`):** Seluruh nominal Rupiah, persentase, tanggal, dan angka tabel **wajib** memakai `font-variant-numeric: tabular-nums` agar satuan dan titik ribuan sejajar vertikal.
3. **Skala & Kontras Ukuran Tegas:**
   - **Nominal Hero & Layar Kalkulator:** `clamp(30px, 5vw, 42px)`, `font-weight: 700`, `letter-spacing: -0.03em`. Wajib menyusutkan ukuran font otomatis untuk nominal panjang (`>= 12` dan `>= 15` karakter) agar tidak pernah terpotong (`...`) atau pecah ke baris baru.
   - **Judul Halaman (`h1`):** `clamp(20px, 2.2vw, 24px)`, `font-weight: 700`, `letter-spacing: -0.02em`.
   - **Judul Seksi:** `15px–16px`, `font-weight: 650`.
   - **Item Daftar Utama (Transaksi/Kategori/Dompet):** `14.5px`, `font-weight: 600`.
   - **Metadata Baris:** Maksimal **1 baris ringkas** (`12.5px`, warna `--muted`), dipisahkan dengan titik tengah (`Dompet · Kategori · 6 Des`).
4. **Privasi Saldo (`MoneyScope`):** Pertahankan pemisahan ketat `balance` (saldo dompet, kas bebas, kekayaan bersih → tersamar `Rp ••••••` saat mode privasi aktif) vs `activity` (transaksi, arus kas, anggaran, grafik → tetap terbaca).

---

## 4. Kanvas, Bentuk Kartu, & *Mobile Bottom Sheet*

1. **Kanvas Tengah Terfokus (Desktop/Tablet):** Konten halaman wajib dibatasi `max-width: 920px` di tengah area kerja dengan *padding* horizontal lega (`20px` di HP, `32px–44px` di desktop) dan jarak antar seksi utama `20px–24px`.
2. **Sudut Organik & Elevasi Lembut:**
   - Kartu utama & Hero: `border-radius: 22px`, bayangan halus `0 2px 14px rgba(20, 35, 31, 0.04)` (tanpa garis border tebal).
   - Tombol & input: memakai token `var(--radius-control)` (`13px`), dengan varian kecil `.btn.sm` memakai `border-radius: 12px`.
   - Wadah ikon (*squircle*): `border-radius: 13px–14px`.
3. **Wajib *Bottom Sheet* di Mobile (`<= 768px`):**
   - Seluruh dialog form, pemilih kategori, rincian transaksi, dan rincian kategori di HP **wajib** tampil sebagai *Bottom Sheet* yang meluncur mulus dari bawah layar (`border-radius: 24px 24px 0 0`), dilengkapi garis pegangan (*drag handle*) tipis di bagian atas serta ruang aman `env(safe-area-inset-bottom)`.
   - Di layar desktop (`> 768px`), komponen yang sama otomatis tampil sebagai dialog tengah bersudut lembut atau *slide-over panel* kanan.

---

## 5. Sistem Ikonografi (40+ *Squircle* Kurasi & Identitas Dompet)

1. **Katalog 40+ Ikon Kategori Spesifik:** Dilarang menjatuhkan mayoritas kategori ke satu ikon dompet generik. Sediakan minimal 40 ikon terkurasi yang relevan dengan keseharian di Indonesia (Makan, Kopi, Belanja Harian, Transport, Bensin, Parkir/Tol, Listrik/Air, Internet/Pulsa, Langganan, Kos/Rumah, Kesehatan, Olahraga, Pendidikan, Hiburan, Liburan, Keluarga, Hadiah, Donasi/Zakat, Cicilan, Gaji, Bonus, Freelance, Investasi, dll.) di dalam *tinted squircle* lembut, serta izinkan pemilihan ikon per kategori (`category.icon`).
2. **Baris Transaksi Wajib Menampilkan Ikon Kategori:** Sisi kiri setiap baris transaksi harus menampilkan ikon *squircle* kategorinya (atau ikon mutasi khusus untuk `transfer`), **bukan** ikon panah seragam di semua baris.
3. **Identitas Visual Dompet & Bank Indonesia:** Dompet populer (BCA, Mandiri, BRI, BNI, Jago, SeaBank, Blu, GoPay, OVO, DANA, ShopeePay, Tunai, Emas, Reksa Dana/ Saham) wajib memiliki aksen warna lembut dan badge/ikon pembeda yang dikenali dalam sekali lirik.

---

## 6. Arsitektur Navigasi Menu Fokus, Tombol *Back*, & Arah Tombol

### A. Menu Fokus: Satu Pekerjaan, Satu Halaman
Setiap pekerjaan uang yang berbeda punya halaman sendiri agar tidak terkubur di sub-tab. Struktur dikunci menjadi:
1. **Beranda (`home`):** Maksimal **3 fokus tenang** — (a) *Signature Pine & Brass Hero* (Uang Siap Pakai, Masuk vs Keluar, Jatah Aman Harian), (b) *1 Pengingat Kontekstual*, (c) *5 Aktivitas Terakhir*. Pil *jatah aman* membuka **Anggaran**, kekayaan bersih membuka **Aset & Investasi**.
2. **Transaksi (`transactions`):** Buku mutasi kronologis (*Harian*, *Kalender*, *Tinjauan*) dengan rekap hasil filter.
3. **Grup Rencana:** **Anggaran** (Rencana Bulan Ini: pemasukan → tagihan → tabungan → anggaran → sisa belum dialokasikan, lalu batas per kategori berkelompok induk dengan penanda laju), **Tagihan** (total per bulan, sudah/belum dibayar, linimasa jatuh tempo, detail CRUD), **Tabungan** (target & bagi gaji).
4. **Grup Harta:** **Dompet** (kas likuid saja) dan **Aset & Investasi** (nilai pasar, untung/rugi, tombol `Beli` / `Jual` yang jelas).
5. **Grup Wawasan:** **Analisa** (`Siklus Ini · Tren · Kesehatan`) dan **Kategori** (pohon maks. 3 tingkat, urutkan, sifat Kebutuhan/Keinginan/Tabungan, statistik siklus).
6. **Desktop:** Sidebar berkelompok (Beranda, Transaksi, lalu Rencana, Harta, Wawasan) dengan badge jumlah tagihan jatuh tempo; 1 aksi utama `+ Catat`.
7. **Mobile Bottom Nav 5 slot:** `Beranda · Transaksi · [+] · Anggaran · Menu`. **`[+]`** membuka *Quick Action Sheet* (Pengeluaran, Pemasukan, Transfer, Beli Aset/Investasi, Bayar Tagihan, Sisihkan ke Tabungan, Scan Struk). **`Menu`** membuka *Menu Sheet* berisi grid ikon Tagihan, Tabungan, Dompet, Aset & Investasi, Analisa, Kategori (badge tagihan ikut tampil).
8. **Avatar Profil di kanan atas** tetap berisi Laporan, Impor & Backup, Kunci PIN, Telegram, & Kelola User. Master Kategori **tidak lagi** di Profil (tombol di Profil mengarah ke halaman Kategori).
9. Rute lama (`wealth`, `budgets` bertab, `stats`, `masters`) wajib dialihkan ke halaman barunya (`resolveLegacyRoute`) agar tautan/bookmark lama tidak rusak.

### B. Hukum Wajib Tombol *Back* (Anti-Ketutup Mendadak)
1. Setiap pembukaan *Bottom Sheet*, sub-sheet pemilih kategori, *slide-over* rincian, dan perpindahan halaman dari Beranda **wajib** terintegrasi dengan *Browser History Stack* (`window.history.pushState` & event `popstate`).
2. Urutan respons saat pengguna menekan tombol *Back* fisik/gestur di HP wajib berlapis:
   `Tutup Sub-Sheet (Kategori/Opsi) → Tutup Bottom Sheet aktif → Keluar dari halaman turunan/filter → Kembali ke Beranda → Tampilkan toast pengaman "Tekan kembali sekali lagi untuk keluar"` (aplikasi dilarang langsung tertutup saat masih berada di dalam sheet atau tab selain Beranda).

### C. Hukum Kesesuaian *Direction Buttons*
1. **Tanpa *Hamburger Menu* (`☰`) di Mobile:** Navigasi utama memakai *Bottom Bar*; setiap masuk ke halaman turunan (seperti *Profil* atau filter rincian), pojok kiri atas Topbar wajib menampilkan tombol **`← Kembali`** yang eksplisit.
2. **Kesesuaian Sumbu Gerak:** Jika dua elemen tersusun vertikal atas–bawah (contoh: *Dompet Asal* di atas dan *Dompet Tujuan* di bawah pada form Transfer HP), tombol tukar wajib menggunakan ikon vertikal **`⇅`** (`ArrowUpDown`), **bukan** horizontal `↔`.
3. **Konsistensi Pemilih Siklus:** Kontrol geser periode `< Bulan >` selalu berada di posisi header yang konsisten dan tidak me-reset mode tampilan yang sedang aktif.

---

## 7. Aturan Penyajian Data & Visualisasi Analisa

1. **Larangan Skala Grafik Gepeng:** Grafik pengeluaran harian/mingguan **dilarang** memakai skala tinggi batang yang digabung mentah dengan pemasukan gaji bulanan (karena 1 transaksi gaji jutaan akan membuat seluruh batang belanja puluhan ribu gepeng tak terbaca). Gunakan **Kurva Laju Pengeluaran Kumulatif (*Spending Pace*)** terhadap patokan anggaran/siklus lalu atau pisahkan skala visualnya.
2. **Alur Analisa Hulu-ke-Hilir:** Halaman *Analisa* harus selalu terbaca berurutan dari makro ke mikro:
   - **Makro (*Cashflow Bridge*):** `Uang Masuk − Uang Keluar = Sisa Kas Bersih (% Ditabung)` + perbandingan siklus lalu.
   - **Meso (*Spending Pace & Pos Kategori Terpadu*):** Grafik laju dipilih per pos lewat chip (*Semua pos beranggaran* · tiap anggaran · *Semua belanja* vs siklus lalu), garis aktual berhenti di hari ini lalu dilanjutkan garis putus-putus proyeksi akhir siklus. Daftar kategori mengikuti pohon kategori: baris induk memuat total rollup + % porsi (seluruh induk = 100%), subkategori tampil menjorok tepat di bawahnya dengan nominal yang sama basisnya dengan % anggaran. Satu baris menggabungkan *ikon + nama + nominal & % porsi + bar progres anggaran (jika diatur) + selisih vs siklus lalu*.
   - **Mikro (*In-Place Drill-Down Sheet*):** Mengetuk kategori di halaman Analisa wajib membuka *Sheet* rincian transaksi & pengaturan anggaran kategori tersebut **di tempat**, tanpa melempar pengguna keluar ke tab lain dan merusak posisi baca.

---

## 8. Aturan Input Transaksi (*Clean Calculator Sheet — "3-Ketuk Selesai"*)

Form pencatatan transaksi harus bebas dari kesan rumit dan pusing:
1. **Maksimal 5 Elemen Tenang di Layar Utama Input:**
   - Segmen jenis (`Keluar · Masuk · Transfer`) + ikon ringkas `📷 Scan` & `⚡ Ketik Cepat` di sudut atas,
   - Tampilan **Nominal Besar** di tengah + input *Catatan singkat* 1 baris tepat di bawahnya,
   - Baris kapsul ringkas: `[Dompet] · [Tanggal] · [⋯ Opsi]`,
   - **1 baris rapi Ikon Kategori Tersering** + tombol `Semua` (5 ikon di desktop, 3 ikon di HP agar 1 baris 4 kolom),
   - Baris *Sisa saldo* tersamar (`Rp ••••••` + ikon 👁 untuk mengintip),
   - **Numpad kalkulator bersih** + baris aksi bawah berurutan `Hapus` (terpisah di kiri saat mode ubah), `+ Simpan & Lagi`, dan tombol utama `Simpan` paling kanan; label `Simpan` tetap saat `busy` (pakai indikator *spinner* + `aria-busy`, tidak berubah menjadi `"Menyimpan…"`).
2. **Pemilih Kategori Wajib *Grid Ikon 4 Kolom Seragam*:** Dilarang menumpuk puluhan *chip* teks panjang-pendek tidak rata di dalam form utama. Saat pengguna menekan `Semua` kategori, tampilkan *Sheet* khusus berisi kolom pencarian dan **Grid 4 Kolom sejajar** (ikon *squircle* di atas + nama pendek rapi di bawah, dengan subkategori yang muncul tenang tanpa membuat tinggi form melompat-lompat).
3. **Pemisahan Fitur Lanjutan (*Progressive Disclosure*):** Mode *Scan Struk AI*, *Ketik Kalimat Cepat*, *Split Kategori*, *Refund*, dan *Jadikan Tagihan Rutin* wajib dipisahkan ke *sheet* atau menu sekunder (`⋯ Opsi`) agar 95% pencatatan harian selesai dalam ~3 detik tanpa gangguan visual.
4. **Anti Layout Shift (*Stable Sheet*):** Di mobile, sheet input wajib bertinggi tetap (`92dvh`); numpad & tombol `Simpan` menempel di bawah. Elemen yang muncul saat mengetik (ekspresi kalkulator `25.000 + 15.000 =`, pesan *Tersimpan*, status scan) wajib memakai baris status bertinggi tetap di bawah nominal, nominal bertinggi tetap (perubahan ukuran font hanya horizontal), dan ukuran grid kategori tidak boleh berubah saat numpad dibuka/ditutup. Di HP, mengetuk nominal membuka numpad (bukan keyboard sistem) dan fokus ke *Catatan* menutup numpad. Segmen jenis (`Keluar · Masuk · Transfer`) dan kapsul `[Dompet] · [Tanggal] · [⋯ Opsi]` wajib bertinggi minimal `44px` di mobile (`<= 768px`) pada semua tinggi layar; pengecualian khusus hanya berlaku untuk tombol numpad yang boleh `40px` pada tinggi layar `<= 780px`.
5. **Penjaga Saldo di Form (*Balance Guard*):** Saldo dompet **tidak boleh** tampil terbuka secara default di form input (kapsul dompet hanya menampilkan nama). Sisa saldo tampil sebagai `Rp ••••••` dengan ikon 👁 untuk mengintip sementara (tidak disimpan); kartu dompet transfer & simulasi saldo transfer mengikuti status yang sama. Peringatan `Saldo tidak cukup` tetap tampil tanpa membuka angka.

---

## 9. Standar Login Multi-User, Onboarding, & Aksesibilitas Sentuh

1. **Halaman Masuk yang Tenang & Bermartabat:** Saat pengguna belum login, tampilkan **Halaman Login khusus** beridentitas logo SamSaku (mendukung *Aktivasi Admin 1x* saat server baru dipasang, *Masuk Email/Username + Password* bersesi 90 hari, *Daftar dengan Kode Undangan*, dan tautan kecil *Lihat Simulasi Demo* di bagian bawah) — **dilarang** langsung melempar pengguna yang belum login ke dashboard ramai berisi data palsu.
2. **Onboarding Akun Baru:** Setiap user baru yang mendaftar melalui Kode Undangan wajib langsung dibekali kategori awal berikon yang rapi dan dompet pertama sehingga halaman Beranda barunya tampak bersih, ramah, dan siap pakai.
3. **Ergonomi Sentuh & Aksesibilitas:**
   - Area sentuh seluruh tombol/kontrol di mobile (`<= 768px`), termasuk `.btn`, `.icon-btn`, dan `.month-btn`, minimal **`44 × 44 px`** dengan jarak aman antar target minimal `8 px`.
   - Hormati `prefers-reduced-motion: reduce` bagi pengguna yang sensitif terhadap animasi.
   - Setiap file komponen TSX wajib dijaga tetap modular dan fokus (`< 400` baris per file) sesuai standar arsitektur repositori.

---

## 10. Pola Tombol & Anti Layout Shift

Aturan ini menjamin setiap form, sheet, dan halaman terasa stabil (tidak bergeser saat interaksi atau memuat data) serta konsisten posisi tombolnya di seluruh aplikasi:

1. **Urutan Tombol Footer Form & Sheet:**
   - Aksi destruktif (`Hapus`) diletakkan **terpisah di sisi kiri**.
   - Tombol sekunder (`Batal`) berada di kiri tombol utama, dan **tombol aksi utama (`Simpan` / konfirmasi) selalu paling kanan**.
   - Pada layar mobile (`<= 768px`), tombol-tombol footer utama tampil **sama lebar** agar proporsional dan mudah dijangkau ibu jari.
2. **Label Tombol Stabil saat `busy`:**
   - Teks tombol **tidak boleh berubah** menjadi `"Menyimpan…"`, `"Memproses…"`, atau `"Menyiapkan…"` saat request berjalan karena mengubah lebar tombol dan menggeser elemen di sampingnya.
   - Pertahankan label asli tombol dan tampilkan indikator *spinner* ringkas bersama atribut `aria-busy="true"` serta `disabled`.
3. **Konfirmasi Hapus Dua Langkah:**
   - Mengetuk `Hapus` tidak boleh langsung mengganti teks tombol di tempat hingga lebarnya melonjak. Tampilkan baris konfirmasi dua langkah dengan **teks peringatan di baris sendiri**, diikuti tombol batal dan tombol konfirmasi hapus.
4. **Elemen Kondisional Wajib Memesan Ruang (Anti Layout Shift):**
   - Pesan error (`ErrorNote`), status sukses/tersimpan, tombol kondisional (mis. `Bulan Ini` di pemilih siklus, tombol clear `X`), pil sinkronisasi, dan kartu pemuatan (`.card.loading`) wajib memesan ruang (`visibility: hidden`, `min-height`, atau slot bertinggi tetap) — **bukan** *unmount* mendadak yang mendorong konten di bawah atau di sampingnya.
   - Pembukaan dialog/sheet tidak boleh menggeser lebar layar desktop akibat hilangnya scrollbar (gunakan `scrollbar-gutter: stable` atau kompensasi setara).
5. **Konsistensi Token Kontrol & Skala Judul:**
   - Radius tombol & input wajib memakai token `var(--radius-control)` (`13px`), dan varian kecil `.btn.sm` memakai `12px`.
   - Target sentuh `.btn`, `.icon-btn`, dan `.month-btn` pada layar `<= 768px` wajib minimal `44px`.
   - Judul halaman `h1` wajib memakai `clamp(20px, 2.2vw, 24px)`.
