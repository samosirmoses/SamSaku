# Blueprint Pelunasan Pelanggaran UI/UX §10 — SamSaku

> **Status:** Selesai — T1–T10 selesai (#111–#120).
> **Epic:** #110 (rencana Planner v2)
> **Aturan pemakaian:** lihat [AGENTS.md §1 — Blueprint Multi-Tahap](../../../AGENTS.md). Blueprint ini adalah *rencana*; perilaku yang sudah berjalan tetap bersumber dari `SPEC.md` dan `docs/*`.

Tujuan: melunasi daftar pelanggaran lama pada tabel `docs/UI_UX_RULES.md` §10 secara bertahap dan aman — dimulai dari perbaikan aksesibilitas (kontras, fokus, *reduced motion*), pembersihan warna literal dan `rgba()`, perapian breakpoint baku / `money()` / komponen mati, hingga pemecahan file CSS `> 400` baris dan peleburan `v4.css` tanpa mengubah urutan cascade.

---

## Checklist Status

| Tahap | Tiket | Lingkup | Dependensi | Status | PR |
|---|---|---|---|---|---|
| T1 | #111 | Blueprint pelunasan pelanggaran UI/UX §10 | — | Selesai | PR ini |
| T2 | #112 | Aksesibilitas: kontras kode dompet, hover hapus gelap, fokus input, dan *reduced-motion* | #111 | Selesai | PR ini |
| T3 | #113 | Token permukaan pine untuk Hero | #112 | Selesai | PR ini |
| T4 | #114 | Ganti `rgba()` dan warna literal sisa dengan token | #113 | Selesai | PR ini |
| T5 | #115 | Perapian: breakpoint baku, tanda minus `money()`, hapus `WalletStrip` | #111 | Selesai | PR ini |
| T6 | #116 | Pecah `components.css` ke file per domain | #112, #113, #114 | Selesai | PR ini |
| T7 | #117 | Pecah `pages.css` ke file per domain | #115, #116 | Selesai | PR ini |
| T8 | #118 | Lebur `v4.css` ke file per domain dan hapus `v4.css` | #115, #117 | Selesai | PR ini |
| T9 | #119 | Pecah `health.css` | #118 | Selesai | PR ini |
| T10 | #120 | Rapikan `categories.css` di bawah 400 baris & tutup blueprint | #119 | Selesai | PR ini |

---

## Keputusan PO (Mengikat untuk T1–T10)

1. **`!important` di `v4.css` (67 buah) tidak wajib dihapus:** target T8 adalah memindahkan aturan `v4.css` ke file per domain dan menghapus `web/styles/v4.css` tanpa mengubah cascade. Jumlah total `!important` di `web/styles/` (terverifikasi saat ini **112**: `base.css` 1, `components.css` 19, `pages.css` 19, `v4.css` 67, `entry.css` 2, `planning.css` 1, `categories.css` 3) harus sama persis sebelum dan sesudah T8 (tidak boleh bertambah).
2. **`backend/tests/test_phase7_ux_and_quick_input.py` boleh diubah:** hanya file tes tersebut yang boleh disesuaikan (untuk assert `#b45309` pada T4 serta pembacaan `pages.css` / `v4.css` pada T7–T8). Kode produksi backend, API `/v1/*`, dan skema database tetap tidak disentuh.
3. **`web/lib/demo.ts` (2005 baris) dan `web/lib/domain.ts` (720 baris) ditunda ke Epic berikutnya:** agar Epic #110 muat dalam 10 tiket. Setelah T10 selesai, tabel `docs/UI_UX_RULES.md` §10 hanya menyisakan baris §9.3 untuk dua file ini dengan catatan *"ditunda ke Epic berikutnya"*.
4. **Larangan memperburuk file `>= 400` baris sebelum dipecah (T2–T5):** sesuai `UI_UX_RULES.md` §10, selama T2–T5 berjalan, jumlah baris `components.css` (2335), `pages.css` (1785), `v4.css` (1100), `health.css` (515), dan `categories.css` (404) tidak boleh bertambah. Aturan baru di T2–T4 boleh ditaruh di file `< 400` baris (`tokens.css` 119, `base.css` 362, `entry.css` 274, `planning.css` 398) selama urutan cascade tidak berubah.

---

## Peta Breakpoint Final (T5)

Sesuai `docs/UI_UX_RULES.md` §3.4, breakpoint baku adalah `440px`, `768px` (serta `min-width: 769px`), dan `1080px` (`max-height` boleh dengan komentar alasan). Keputusan PO untuk 5 blok non-baku yang ada saat ini:

| File & Baris (terverifikasi) | Breakpoint Lama | Breakpoint Final | Ringkasan Selektor di Dalam Blok |
|---|---|---|---|
| `web/styles/pages.css:328` | `@media (max-width: 630px)` | `440px` | `.scheme-rule-row` |
| `web/styles/pages.css:1250` | `@media (max-width: 630px)` | `440px` | `.topbar`, `.top-actions`, `.account-badge`, `.avatar`, `.page-body`, dll. |
| `web/styles/v4.css:988` | `@media (max-width: 640px)` | `440px` | `.cashflow-bridge`, `.entry-fav-cats`, `.tx-slim-card`, `.tx-unified-bar .view-switcher*`, `.tx-search-filter-row*`, `.tx-summary-compact`, `.calendar-*`, `.cal-*` |
| `web/styles/entry.css:250` | `@media (max-width: 640px)` | `440px` | `.quick-entry-form .entry-fav-cats`, `.quick-entry-form .entry-v4-amount-stage` |
| `web/styles/pages.css:1166` | `@media (max-width: 800px)` | `768px` | `.sidebar`, `.workspace`, `.mobile-menu`, `.desktop-crumb`, `.bottom-nav*`, `.toast` |

### Blok `440px` / `768px` yang Sudah Ada & Potensi Tabrakan

Saat mengubah breakpoint di atas pada T5, agen Dev wajib memeriksa urutan deklarasi terhadap blok berikut (seluruh nomor baris terverifikasi ke `develop`):

1. **`web/styles/v4.css:1069` (`@media (max-width: 440px)`):** berada tepat di bawah `v4.css:988` (`640px` → `440px`) dan menimpa selektor yang sama: `.tx-unified-bar .view-switcher button` (`:1007` vs `:1070`) serta `.tx-unified-bar .view-switcher button svg` (`:1015` vs `:1077`). Deklarasi `:1069` harus tetap berada sesudah aturan `:988` (atau menang bila digabung) agar ikon tab tetap tersembunyi dan tombol tetap `flex: 1 1 0` pada `<= 440px`.
2. **`web/styles/v4.css:988` vs `web/styles/entry.css:250` (keduanya `640px` → `440px`):** `v4.css:993` mengatur `.entry-fav-cats` (`repeat(3, ...)`), sedangkan `entry.css:252` mengatur `.quick-entry-form .entry-fav-cats` (`repeat(4, ...)`). Karena `entry.css` diimpor sesudah `v4.css`, aturan `entry.css` tetap menang selama urutan impor dijaga.
3. **`web/styles/v4.css:446` (`@media (max-width: 768px)`):** diimpor sesudah `pages.css:1166` (`800px` → `768px`) dan mengatur tata letak mobile yang tumpang tindih (`.sidebar`, `.bottom-nav`, `.mobile-menu`, `.page-body`, dll.). Pengubahan `800px` → `768px` menyelaraskan kedua blok ke ambang yang sama tanpa membalik urutan cascade.
4. **Blok `768px` lain yang sudah ada:** `web/styles/components.css:2212` dan `:2316` (sebelum `pages.css`), `web/styles/entry.css:172` dan `:261` (`max-width: 768px and max-height: 780px`), `web/styles/planning.css:360`, serta `web/styles/categories.css:381` (semuanya sesudah `pages.css`).
5. **Inventaris lengkap `@media` di `web/styles/v4.css` (acuan T5 & T8):** `:436` (`min-width: 769px`), `:446` (`max-width: 768px`), `:988` (`max-width: 640px`), `:1069` (`max-width: 440px`), dan `:1095` (`prefers-reduced-motion: reduce`).

---

## Urutan Impor Akhir `web/app/globals.css` (T6–T10)

Urutan impor saat ini di `web/app/globals.css` (terverifikasi baris 1–9):
`tokens.css` → `base.css` → `components.css` → `pages.css` → `v4.css` → `entry.css` → `health.css` → `planning.css` → `categories.css`.

Aturan baku urutan impor akhir: **setiap kelompok file hasil pecahan wajib diimpor tepat di posisi file sumber aslinya**, sehingga urutan cascade global tidak berubah sedikit pun:

1. `tokens.css` (`119` baris — tetap)
2. `base.css` (`362` baris — tetap)
3. **Pecahan `components.css`** (T6, menggantikan `components.css`, tiap file `< 400` baris)
4. **Pecahan `pages.css`** (T7, menggantikan `pages.css`, tiap file `< 400` baris)
5. **Hasil lebur `v4.css` per domain** (T8, menggantikan `v4.css`, tiap file `< 400` baris — **dilarang** memindah aturan `v4.css` ke file yang diimpor sebelum posisi ini)
6. `entry.css` (`274` baris — tetap)
7. **Pecahan `health.css`** (T9, menggantikan `health.css`, tiap file `< 400` baris)
8. `planning.css` (`398` baris — tetap)
9. `categories.css` (T10 — dirapikan `< 400` baris, atau digantikan pecahannya tepat di posisi terakhir ini)

---

## Metode Bukti Pemecahan CSS (Anti-Drift Cascade)

Setiap PR pemecahan CSS (T6, T7, T8, T9, serta T10 bila memecah file) **wajib** menyertakan bukti perintah `diff` antara file lama di `origin/develop` dan gabungan file baru sesuai urutan impor di `web/app/globals.css`. Keluaran `diff` harus **kosong** (setelah normalisasi spasi kosong / komentar pemisah bila diperlukan).

Contoh perintah verifikasi:

- **Bash / Linux (CI):**
  ```bash
  diff -u <(git show origin/develop:web/styles/<file-lama>.css) <(cat web/styles/<pecahan-1>.css web/styles/<pecahan-2>.css ...)
  ```
- **PowerShell 5.1 (mesin lokal Windows):**
  ```powershell
  $old = git show "origin/develop:web/styles/<file-lama>.css"
  $new = Get-Content web/styles/<pecahan-1>.css, web/styles/<pecahan-2>.css
  Compare-Object $old $new
  ```

Bila ada normalisasi baris kosong atau komentar batas bagian (misalnya menghapus baris kosong di batas potongan), sertakan perintah normalisasi yang persis di deskripsi PR agar QA dapat memverifikasi ulang bahwa tidak ada selektor maupun deklarasi yang berubah.

---

## Daftar Tes yang Membaca CSS per Nama File

Pemecahan atau penghapusan file CSS pada T6–T10 akan memengaruhi tes berikut yang membaca file CSS secara eksplisit berdasarkan nama file. Seluruh baris di bawah terverifikasi langsung terhadap `develop`:

| File Tes | Baris (terverifikasi) | File CSS yang Dibaca | Catatan Dampak |
|---|---|---|---|
| `web/tests/design-tokens.test.ts` | `76-77` | `components.css`, `base.css` | Memeriksa token kontrol & blok `@media (max-width: 768px)` (`:110`); perlu diperbarui saat `components.css` dipecah (T6). (`:63` membaca `tokens.css` yang tidak dipecah.) |
| `web/tests/layout-stability.test.ts` | `18`, `37` | `base.css` | Tidak dipecah. |
| `web/tests/layout-stability.test.ts` | `44`, `87`, `199`, `216` | `components.css` | Perlu diperbarui saat `components.css` dipecah (T6). |
| `web/tests/layout-stability.test.ts` | `108`, `196` | `pages.css` | Perlu diperbarui saat `pages.css` dipecah (T7). |
| `web/tests/layout-stability.test.ts` | `91`, `239` | `v4.css` | Perlu diperbarui saat `v4.css` dilebur & dihapus (T8). |
| `web/tests/layout-stability.test.ts` | `128` | `health.css` | Perlu diperbarui saat `health.css` dipecah (T9). |
| `web/tests/layout-stability.test.ts` | `161` | `categories.css` | Cek ulang bila `categories.css` dipecah (T10). |
| `web/tests/layout-stability.test.ts` | `224`, `244` | `entry.css` | Tidak dipecah (`:229`, `:236` memeriksa `@media` di `entry.css`). |
| `backend/tests/test_phase7_ux_and_quick_input.py` | `290-293` | `pages.css`, `v4.css` | Memeriksa `min-height: 44px;` di gabungan `pages.css + v4.css` (`:292`) dan `#b45309` di `pages.css` (`:293`). Boleh diubah sesuai keputusan PO (T4, T7, T8). |

---

## Penyimpangan dari Rencana

- **T5 (#115):** `backend/tests/test_phase0_ui_foundation.py` (baris 215) ternyata ikut meng-assert keberadaan `web/features/dashboard/WalletStrip.tsx` pada daftar pemeriksaan modularitas. Baris tersebut dihapus agar penghapusan komponen mati `WalletStrip.tsx` (KP-5) lulus `pytest`; tidak ada perubahan pada kode produksi backend.

---

## Asumsi Belum Terverifikasi

1. **Dampak visual perubahan breakpoint `630px`/`640px` → `440px` dan `800px` → `768px` pada lebar 441–640px dan 769–800px:** belum diverifikasi di browser nyata; PR T5 (dan T2) wajib diberi label `review:visual` bila tampilan berubah agar PO dapat meninjau di lebar ponsel besar/tablet kecil.
2. **Nama file pecahan per domain untuk T6–T9:** jumlah dan pembagian persis blok domain di dalam `components.css`, `pages.css`, `v4.css`, dan `health.css` akan ditetapkan saat masing-masing tiket dikerjakan (setiap file `< 400` baris, diimpor tepat di posisi file sumbernya, dan dicatat di `docs/ARCHITECTURE.md`).
