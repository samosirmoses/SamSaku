# Referensi API SamSaku

Semua endpoint aplikasi memakai awalan `/v1` (kecuali `/health`), mengembalikan `Cache-Control: private, no-store`, dan memakai kompresi `GZip` untuk respons besar.

> **Kontrak Mesin (Auto-Synced):** Snapshot OpenAPI lengkap yang diverifikasi otomatis oleh `pytest` dan CI tersedia di [docs/openapi.json](openapi.json). Jika ada perubahan endpoint atau schema, jalankan `python ops/export_openapi.py`.

---

## 1. Autentikasi

| Mode | Header / Kredensial | Dipakai Oleh |
| --- | --- | --- |
| **Pemilik (Supabase JWT)** | `Authorization: Bearer <access_token>` | PWA produksi dengan Supabase Auth (`OWNER_ID` terisi) |
| **Pemilik (Self-Hosted Session Cookie)** | Cookie `samsaku_session` (`HttpOnly`, `SameSite=Strict`, `Path=/v1`, bertanda HMAC-SHA256) | PWA produksi VPS mandiri (diterbitkan oleh `POST /v1/auth/session`) |
| **Pemilik (Self-Hosted Token)** | `X-Dev-Token: <SAMSAKU_DEV_TOKEN>` | Skrip otomasi, CLI, tes, atau klien API langsung tanpa cookie |
| **Intake Generik** | `Authorization: Bearer <BCA_TOKEN \| GOPAY_TOKEN \| TELEGRAM_TOKEN>` | Tanpa klien resmi saat ini; tertutup bila token kosong |
| **Webhook Telegram** | `X-Telegram-Bot-Api-Secret-Token: <secret>` | Server Telegram |
| **Job Runner** | `X-Job-Token: <JOB_RUNNER_TOKEN>` | Cron / pemicu berkala `POST /v1/jobs/tick` |

---

## 2. Daftar Endpoint Utama

### Kesehatan, Sesi & Bootstrap
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` | `/health` | Cek status server dan versi API (`{"status": "ok", "version": "<versi>"}`) |
| `GET` / `POST` / `DELETE` | `/v1/auth/session` | Cek status sesi (`{"authenticated", "mode", "needs_setup", "user"}`), tukar `SAMSAKU_DEV_TOKEN` menjadi cookie `HttpOnly SameSite=Strict` (`samsaku_session`, TTL 90 hari, `Path=/v1`), atau keluar & hapus cookie sesi |
| `POST` | `/v1/auth/setup-admin`, `/v1/auth/login`, `/v1/auth/register` | Aktivasi 1x Admin utama (mewarisi seluruh buku kas lama), login Email/Username + Password (sesi cookie 90 hari), atau daftar akun baru dengan Kode Undangan (otomatis *seed* dompet & kategori berikon) |
| `GET` / `PATCH` | `/v1/auth/me` | Baca atau perbarui profil (`display_name`, ganti password dengan kenaikan `session_version`) |
| `POST` / `DELETE` | `/v1/auth/telegram/link-code` & `/v1/auth/telegram/link` | Buat kode tautan Telegram 6 digit (berlaku 10 menit untuk `/start <kode>`) atau lepas tautan Telegram pribadi |
| `GET` / `POST` / `DELETE` / `PATCH` | `/v1/auth/invites`, `/v1/auth/invites/{id}`, `/v1/auth/users`, `/v1/auth/users/{id}` | Khusus Admin: buat/daftar/hapus kode undangan sekali pakai serta kelola status aktif atau reset password anggota |
| `GET` / `PATCH` / `POST` | `/v1/admin/antigravity/status`, `/config`, `/install`, `/login/start`, `/login/code`, `/login/cancel`, `/logout`, `/test` | Khusus Admin: cek status & atur mesin AI (`auto`/`antigravity`/`gemini`/`disabled`, model default `gemini-4-hydrogen`, fallback teks Telegram), pasang Antigravity CLI dari UI tanpa SSH, login akun Google via kode otorisasi (`--no-browser`), uji koneksi, atau putuskan akun |
| `GET` | `/v1/bootstrap` | **Endpoint gabungan utama PWA.** Parameter opsional `month=YYYY-MM` (bulan `01–12`, `422` jika tidak valid) atau `start` & `end`. Mengembalikan `month`, `settings`, `accounts`, `categories`, `transactions`, `reviews`, `budgets`, `unbudgeted_categories`, `goals`, `recurring_bills`, `merchants`, `wealth_overview` (dengan `unpaid_bills_cycle` selalu sejajar siklus aktif hari ini), `smart_insights`, `category_hints` (diprioritaskan aturan `learned` di depan `default`), `summary` ringkas (tanpa duplikasi array `transactions`/`budgets`/`accounts`), dan `connections` dalam 1 request bebas lock dengan cutoff saldo seragam (`today`). |
| `WS` | `/v1/ws` | WebSocket realtime (auth wajib lewat pesan pertama `{"type":"auth", ...}` maksimal `8 KB` atau cookie `samsaku_session`; token query parameter ditolak). Menerapkan `auth_fail_limiter` (`4429`), batas koneksi pra-auth (`SAMSAKU_WS_MAX_PREAUTH`), validasi `Origin` ketat di produksi (`4403`), batas koneksi per pemilik & global (`4429`), dan mendorong event `{"type":"sync","event":"...","message":"...","seq":N,"origin":"tab-..."}` setelah setiap mutasi ter-commit (termasuk profil/Telegram `profile:updated`, undangan/pengguna `users:updated`, `receipt:processed`, dan job terjadwal). `connected` membawa `seq` terkini untuk rekonsiliasi; `origin` adalah header `X-Client-Id` milik tab pemicu. Pada batas per pemilik, socket **tertua** ditutup `4409` (bukan menolak yang baru); socket tanpa frame masuk selama 3 heartbeat (~75 dtk) ditutup `4408`. |

### Dompet, Kategori & Transaksi
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` / `POST` | `/v1/accounts` | Daftar dompet (termasuk `account_number`, `balance`, `reserved`, `free_balance`, `tx_count` via batch query) / tambah dompet |
| `PATCH` / `DELETE` | `/v1/accounts/{key}` | Ubah dompet / hapus dompet (`?transfer_to=<id>` atau `?cascade=true`) |
| `POST` | `/v1/accounts/{key}/reconcile` | Opname / sesuaikan saldo aktual dompet dalam 2 mode: `transaction` (catat transaksi penyesuaian `source="reconcile"`) atau `opening_balance` (koreksi saldo awal tanpa masuk laporan pengeluaran) |
| `GET` / `POST` / `DELETE` | `/v1/accounts/{key}/valuations` & `/{valuation_id}` | Riwayat, catat, atau hapus valuasi nilai pasar (*mark-to-market*) khusus akun aset/investasi (`investment`, `gold`, `deposit`, `asset`) untuk memperbarui `market_value`, `unrealized_gain`, dan `net_worth` |
| `GET` / `POST` | `/v1/categories` | Daftar kategori terurut pohon (`sort_order`) / tambah kategori (mendukung `parent_id` hingga 3 tingkat, `icon` dari katalog 42 ikon, `nature` `need`/`want`/`saving`, `sort_order`) |
| `GET` | `/v1/categories/tree` | Pohon kategori bertingkat (`children`) per jenis, siap dipakai picker & halaman Kategori |
| `POST` | `/v1/categories/reorder` | Simpan urutan kategori bersaudara (`ids` berurutan) |
| `PATCH` / `DELETE` | `/v1/categories/{key}` | Ubah kategori (validasi induk: jenis sama, aktif, tanpa siklus, kedalaman ≤ 3) / hapus kategori (`?transfer_to=<id>`; subkategori dipindah ke pengganti bila kedalaman muat, selain itu ke induk kategori yang dihapus) |
| `GET` / `POST` | `/v1/merchants` | Daftar kamus merchant *auto-learn* beserta alias (O(1) batch query bebas lock) / tambah atau perbarui aturan merchant → kategori default |
| `PATCH` / `DELETE` | `/v1/merchants/{key}` | Ubah nama, kategori default, atau alias merchant / hapus aturan kamus merchant |
| `GET` / `POST` | `/v1/transactions` | Daftar & pencarian lintas siklus (`start`, `end`, `q`, `account_id`, `category_id` termasuk subkategori/`splits`, `kind`, `min_amount`, `max_amount`, `limit`, `offset`) bebas lock dengan serialisasi batch / catat transaksi baru (mendukung header `Idempotency-Key`, menolak replay berbeda dengan `409 Conflict`, dan menekan siaran WS ganda saat retry) |
| `GET` / `PUT` / `PATCH` / `DELETE` | `/v1/transactions/{key}` | Baca 1 transaksi milik pengguna (read-only, bebas lock — dipakai untuk rincian lintas siklus dari tab Kesehatan), ubah, atau hapus transaksi |

### Ringkasan, Anggaran & Pengaturan
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` | `/v1/summary` | Ringkasan arus kas lengkap, kategori pengeluaran/pemasukan, anggaran, `budget_alerts`, `unbudgeted_categories` (akurat terhadap `splits`), `pacing` siklus, `wealth_overview` (termasuk `asset_cost_basis` & `unrealized_gain`), `smart_insights`, `category_deltas`, periode pembanding `previous` (termasuk `income_same_period`, `expense_same_period`, dan `by_category_id_same_period` s.d. hari ke-`min(N, panjang siklus lalu)` WIB saat siklus aktif; sama dengan total penuh di luar siklus aktif), daftar transaksi, dan saldo per dompet |
| `GET` | `/v1/analytics/health` | Kesehatan Keuangan siklus aktif (read-only, bebas lock, query tetap ≤ 16; mengecualikan transaksi `source="reconcile"`): `coverage`, `ratios` + `score` (`null` bila `< 2` rasio selain `unknown`) + `breakdown` (`numerator_scope` `"balance"`/`"activity"`), `bills` (`monthly_installments`/`monthly_total` mengecualikan cicilan `remaining_installments == 0`), `goals` (`on_track` hanya bila rata-rata sisa bersih ≥ total `monthly_suggestion` semua goal `remaining > 0`), `forecast` (saldo 30 hari: `avg_daily_spend` memakai pembagi `min(hari penuh jendela, max(14, hari sejak transaksi pertama di jendela))`, `payday_day` melebihi panjang bulan dipicu pada akhir bulan), `budgets`, `category_groups`, `needs_wants` (50/30/20), `patterns` (`small_leaks` 4 siklus terakhir — 3 siklus lengkap + siklus berjalan — dengan `top_merchants`, `top_categories`, `recent_items`; akhir pekan, gajian, gaya hidup, langganan, anomali), `insights` (dengan `action_page`/`action_label` untuk CTA lintas halaman; tanggal pada `forecast-negative` & `budget-overrun-soon` berformat Indonesia `15 Des` / `15 Des 2027`) |
| `GET` | `/v1/analytics/trends` | Analitik tren multi-siklus (`cycles=3..12`, `month` opsional) berbasis 1 batch query `GROUP BY` bebas lock: seri Pemasukan/Pengeluaran/Rasio Tabungan, pohon bersarang `category_trends` (akar ter-rollup + `children` + node `(umum)` + kategori arsip berhistori; `change_percent` hanya dari siklus lengkap), riwayat Kekayaan Bersih, `averages` (`income`, `expense`, `saving_rate` tertimbang, `cycles_counted` — hanya dari siklus lengkap `end < hari ini WIB` yang berisi transaksi), dan `projection` (`is_current_cycle=true` hanya pada siklus aktif hari ini) |
| `GET` / `POST` | `/v1/budgets` | Daftar anggaran efektif siklus (`month`): `amount` efektif, `template_amount`, `override_amount`, `carry_in` (rollover), `spent`, `remaining`, `status` (`safe`/`warning`/`over`/`paused`), `pace` (`on_track`/`fast`/`over`/`paused`), `expected_to_date`, `projected`, `daily_allowance`, `covered_by_parent`, `child_category_ids` / buat atau ubah template anggaran (`rollover` opsional) |
| `PATCH` | `/v1/budgets/{key}` | Ubah template anggaran (`amount`, `rollover`) |
| `PUT` | `/v1/budgets/month` | Override batas 1 siklus saja (`category_id`, `cycle_start`, `amount`; `0` = jeda, `null` = kembali ke template) |
| `GET` | `/v1/budgets/suggestions` | Saran batas per kategori dari rata-rata 3 siklus lengkap terakhir |
| `GET` | `/v1/budgets/{category_id}/history` | Riwayat 1–6 siklus lengkap terakhir (default 3) belanja subtree (termasuk kategori arsip) & batas anggaran efektif (termasuk override bulanan) untuk 1 kategori, dipanggil *on-demand* saat `CategoryDrillSheet` dibuka |
| `GET` / `PUT` | `/v1/month-plan` | Rencana Bulan Ini: pemasukan rencana/aktual vs tagihan (yang sudah masuk anggaran tidak dihitung dobel), tabungan siklus ini (`savings_total`: per target setoran siklus ini atau saran setoran sebelum setoran itu, mana yang lebih besar; `savings_set_aside`: setoran nyata siklus ini), anggaran kategori, dan sisa belum dialokasikan / simpan rencana pemasukan siklus (`cycle_start`, `expected_income`; `null` menghapus) |
| `POST` | `/v1/budgets/transfer` | Geser batas anggaran secara atomik antar dua kategori pengeluaran (*Roll with the Punches*; `from_category_id`, `to_category_id`, `amount`, `cycle_start` opsional untuk menggeser hanya di siklus itu lewat override; pos asal wajib tersisa minimal `Rp1`, pos tujuan otomatis dibuat bila belum beranggaran) |
| `DELETE` | `/v1/budgets/{key}` | Hapus anggaran beserta seluruh override bulanannya |
| `GET` / `PUT` | `/v1/settings` | Baca atau simpan `monthly_start_day`, `weekly_start_day`, `default_account_id` |
| `POST` | `/v1/data/reset` | Reset data secara fleksibel (`mode="partial"`, konfirmasi `"RESET"`) atau hapus seluruh data pemilik hingga kosong total (`mode="wipe"`, konfirmasi `"WIPE SEMUA"`) |

### Bukti Otomatis, Tinjauan & Telegram
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` | `/v1/reviews` | Daftar bukti berstatus `review` |
| `POST` | `/v1/reviews/{key}/resolve` | Selesaikan bukti: `link`, `post`, atau `ignore` (`409 Conflict` jika replay berbeda setelah selesai) |
| `GET` | `/v1/connections` | Waktu terakhir menerima bukti dari `telegram` |
| `POST` | `/v1/events/{source}` | API intake generik untuk bukti mentah (`bca`, `gopay`, `telegram`); konektor Gmail & Android sudah dihapus sehingga saat ini tanpa klien resmi |
| `POST` | `/v1/webhooks/telegram` | Terima update pesan/foto/callback tombol inline Telegram (instant auto-save tunggal & **batch multi-baris** `{update_id}:{line_no}`, tombol `[Ganti Kategori]` yang otomatis melatih kamus merchant / `[Ganti Dompet]` / `[Hapus]`, tombol pengingat tagihan `[✓ Tandai Lunas]` `bpay|...` & `[Lewati]` `bskip|...`, dedup `update_id` & SHA-256 foto, atau antrean `review` bila ambigu/duplikat) |

### Impor Excel, Scan Struk AI & Laporan
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` | `/v1/imports/template` | Unduh template `.xlsx` (`kind=transactions\|masters`) |
| `POST` | `/v1/imports/upload` | Unggah workbook `.xlsx` (maks 6 MB) & baca daftar sheet |
| `GET` | `/v1/imports` & `/v1/imports/mappings` | Riwayat batch impor & pemetaan kolom tersimpan |
| `GET` | `/v1/imports/{job_id}` & `/v1/imports/{job_id}/errors` | Status batch & ekspor CSV baris bermasalah |
| `POST` | `/v1/imports/{job_id}/preview` | Pratinjau dampak impor (savepoint rollback, tidak mengubah buku kas) |
| `POST` | `/v1/imports/{job_id}/commit` | Publikasi atomik satu transaksi database batch yang sudah ditinjau (`409 Conflict` pada replay persetujuan berbeda) |
| `POST` | `/v1/receipts/scan` | Scan struk & bukti transfer via **Antigravity CLI (`gemini-4-hydrogen`)** atau **Gemini Vision AI** untuk auto-fill form (otomatis deteksi `expense`/`income`/`transfer`, dompet asal/tujuan, biaya admin, jenis transaksi, berita & kategori) |
| `POST` | `/v1/receipts`, `/v1/receipts/{job_id}/process`, `/v1/receipts/{job_id}/confirm` | Alur unggah → proses AI → konfirmasi struk berbasis job (`Evidence.status` konsisten `"posted"` vs `"linked"`, `409 Conflict` pada replay konfirmasi berbeda) |
| `GET` | `/v1/reports/{format}` | Unduh laporan `csv` (dengan proteksi *formula injection*) atau `pdf` (`start`, `end`, `details=true\|false`) — PDF dirender di subprocess terisolasi dengan semaphore tunggal (`429` bila sibuk), batas rentang `<= 366` selisih hari, dan maks `500` baris rincian (`422`) |
| `POST` | `/v1/backups/encrypted` | Unduh snapshot buku kas lengkap terenkripsi `AES-256-GCM` (`PBKDF2-HMAC-SHA256`, versi `3.3.0`, body `passphrase` min 8 karakter → file `.samsaku.enc`, mencakup `source_events` & metadata `file_jobs`/`import_entries`) |
| `POST` | `/v1/backups/verify` | Verifikasi & pratinjau isi arsip `.samsaku.enc` (`multipart/form-data`: `file` maks 15 MB, `passphrase`) tanpa mengubah database (`422` jika passphrase salah / arsip rusak) |
| `POST` | `/v1/backups/restore` | Pemulihan atomik buku kas dari arsip `.samsaku.enc` (`multipart/form-data`: `file` maks 15 MB, `passphrase`, `confirmation="PULIHKAN DATA"`). Dekripsi dijalankan sebelum `lock_owner`; isi terdekompresi dibatasi 64 MB dan foreign key yang menunjuk ke luar snapshot ditolak `422`; kegagalan apapun me-rollback total tanpa merusak data berjalan |
| `GET` | `/v1/backups/workbook` | Unduh arsip buku kas lengkap multi-sheet Excel (`.xlsx`, **9 sheet** termasuk `Rincian_Split` & `Kamus_Merchant`, streaming `yield_per(500)` mode `write_only` hemat RAM, proteksi *formula injection*) |
| `POST` | `/v1/jobs/tick` | Bersihkan file sementara kedaluwarsa, proses tagihan rutin jatuh tempo (`auto_post`/pengingat), lanjutkan job tertunda, dan kirim rekap harian Telegram pukul 21:00 WIB (bila diaktifkan) |

### Tagihan Rutin & Cicilan Tetap
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` / `POST` | `/v1/recurring-bills` | Daftar jadwal tagihan rutin (`monthly`/`weekly`/`yearly`) & cicilan ber-tenor (`include_inactive`, `period_end`, O(1) batch query bebas lock; tiap tagihan membawa `monthly_equivalent`, `paid_cycle_count`, `paid_cycle_amount`; `GET /v1/bootstrap` menambah `bills_overview` berisi total bulanan, sudah/belum dibayar siklus ini, dan jumlah jatuh tempo) / tambah jadwal baru (menolak kategori terarsip) |
| `PATCH` / `DELETE` | `/v1/recurring-bills/{key}` | Ubah nominal, jatuh tempo, tenor, `auto_post`, status `active` (jeda/aktifkan) / hapus jadwal beserta log pengingat (transaksi lunas tetap aman) |
| `POST` | `/v1/recurring-bills/{key}/pay` | Tandai lunas 1-klik secara idempoten (mendukung `expected_due_date` anti double-click, mem-posting transaksi pengeluaran `source="recurring"`, memajukan `next_due_date`, dan otomatis menutup cicilan saat tenor penuh; opsional ubah `account_id`/`amount`/`date`) |
| `POST` | `/v1/recurring-bills/{key}/skip` | Lewati jatuh tempo periode berjalan secara idempoten (mendukung `expected_due_date`) tanpa mencatat transaksi dan tanpa menambah `paid_installments` |

### Target & Skema Alokasi
| Method | Path | Deskripsi |
| --- | --- | --- |
| `GET` / `POST` | `/v1/goals` | Daftar target tabungan (`target_date`, `reserved`, `remaining_target`, `percent`, `monthly_suggestion`, `allocations`; di `/v1/bootstrap` juga `set_aside_cycle` dan `cycle_plan` untuk siklus yang dimuat) / buat target |
| `PATCH` / `DELETE` | `/v1/goals/{key}` | Perbarui nama/nominal/`target_date` target / hapus target (`204`, menghapus cadangan langsung & melepas `goal_id = NULL` pada cadangan skema) |
| `POST` | `/v1/goals/{key}/allocate` & `/release` | Sisihkan saldo bebas dompet langsung ke amplop target atau tarik kembali ke saldo bebas |
| `GET` / `POST` | `/v1/schemes` | Daftar skema & pos cadangan (batch query) / buat skema |
| `PUT` / `DELETE` | `/v1/schemes/{key}` | Perbarui aturan skema / hapus skema yang belum pernah diterapkan (`409` bila sudah diterapkan) |
| `POST` | `/v1/schemes/{key}/preview` & `/apply` | Pratinjau & terapkan pembagian pemasukan ke pos cadangan |

> **Rate Limiting (`/v1/*`):** Webhook Telegram & intake dibatasi per IP (`SAMSAKU_RATE_LIMIT_WEBHOOK_PER_MIN`, default `60/menit`), dan lonjakan kegagalan autentikasi `401`/`403` dibatasi sementara (`SAMSAKU_RATE_LIMIT_AUTH_FAIL_PER_MIN`, default `30/menit`), mengembalikan HTTP `429` dengan header `Retry-After`.
