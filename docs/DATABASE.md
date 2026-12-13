# Skema Database & Index PostgreSQL

SamSaku menggunakan PostgreSQL 16 (dengan SQLite in-memory khusus untuk unit test cepat). Seluruh perubahan skema dikelola secara deterministik melalui Alembic (`backend/alembic/versions/`).

---

## 1. Diagram Relasi Entitas (ERD)

```mermaid
erDiagram
    accounts ||--o{ transactions : "account_id / to_account_id"
    accounts ||--o{ account_entries : "account_id"
    accounts ||--o{ reserves : "account_id"
    accounts ||--o{ user_settings : "default_account_id"
    accounts ||--o{ recurring_bills : "account_id"
    accounts ||--o{ asset_valuations : "account_id"

    categories ||--o{ categories : "parent_id"
    categories ||--o{ transactions : "category_id"
    categories ||--o{ transaction_allocations : "category_id"
    categories ||--o| budgets : "category_id"
    categories ||--o{ budget_months : "category_id"
    categories ||--o{ recurring_bills : "category_id"
    categories ||--o{ merchants : "default_category_id"

    merchants ||--o{ merchant_aliases : "merchant_id"
    merchants ||--o{ transactions : "merchant_id"

    transactions ||--o{ account_entries : "transaction_id"
    transactions ||--o{ transaction_allocations : "transaction_id"
    transactions ||--o{ transactions : "original_id (refund)"
    transactions ||--o{ source_events : "transaction_id"
    transactions ||--o{ reserves : "income_id"
    transactions ||--o{ reserve_movements : "transaction_id"
    transactions ||--o{ recurring_bill_logs : "transaction_id"

    recurring_bills ||--o{ recurring_bill_logs : "bill_id"

    schemes ||--o{ scheme_applications : "scheme_id"
    schemes ||--o{ reserves : "scheme_id"
    scheme_applications ||--o{ reserves : "application_id"
    goals ||--o{ reserves : "goal_id"
    reserves ||--o{ reserve_movements : "reserve_id"
```

---

## 2. Daftar Tabel Utama

| Tabel | Model ORM | Fungsi | Constraint Unik |
| --- | --- | --- | --- |
| `accounts` | `Account` | Dompet/rekening, identitas opsional (`account_number` non-unik untuk pencocokan bukti transfer), dan titik saldo awal (`opening_date`, `opening_balance`) | `(owner_id, code)` |
| `categories` | `Category` | Kategori pemasukan/pengeluaran berbentuk pohon (maksimal 3 tingkat via `parent_id`), ikon kustom `icon`, urutan `sort_order`, dan sifat opsional `nature` (`need`/`want`/`saving`) — Migrasi `0013` | `(owner_id, code)` |
| `merchants` | `Merchant` | Master toko/merchant & kategori default hasil *auto-learn* (`default_category_id`) | `(owner_id, code)` |
| `merchant_aliases` | `Alias` | Nama alias/kata kunci merchant untuk pencocokan otomatis & impor | `(owner_id, name)` |
| `transactions` | `Transaction` | Header transaksi (`income`, `expense`, `transfer`, `refund`) | `(owner_id, source, source_ref)` |
| `account_entries` | `Entry` | Baris mutasi saldo per dompet (`delta` bertanda +/-) | — |
| `transaction_allocations` | `Split` | Rincian nominal pelaporan per kategori atau biaya admin (`role`: `income`/`expense`/`fee`) | — |
| `source_events` | `Evidence` | Bukti mentah (teredaksi) dari Telegram dan struk (baris lama `bca`/`gopay` tetap tersimpan) | `(owner_id, source, external_id, digest)` |
| `user_settings` | `UserSettings` | Pengaturan `monthly_start_day`, `weekly_start_day`, `default_account_id` | `(owner_id)` |
| `budgets` | `Budget` | Template batas anggaran bulanan per kategori pengeluaran (berlaku tiap bulan) + opsi `rollover` sisa bulan lalu | `(owner_id, category_id)` |
| `budget_months` | `BudgetMonth` | Override batas anggaran khusus 1 siklus (`cycle_start`, `amount >= 0`; `0` = pos dijeda bulan itu) — Migrasi `0013` | `(owner_id, category_id, cycle_start)` |
| `month_plans` | `MonthPlan` | Rencana pemasukan per siklus (`expected_income >= 0`); siklus tanpa baris memakai rencana terakhir sebelumnya sebagai template — Migrasi `0013` | `(owner_id, cycle_start)` |
| `users` | `User` | Akun multi-user mandiri (`email`, `username`, `display_name`, `password_hash` PBKDF2, `role`, `session_version`, `telegram_chat_id`, `active`, RLS aktif — Migrasi `0012`) | `(email)`, `(username)`, `(telegram_chat_id)` |
| `invite_codes` | `InviteCode` | Kode undangan sekali pakai buatan Admin untuk pendaftaran user baru (`code`, `created_by`, `used_by`, `expires_at`, RLS aktif — Migrasi `0012`) | `(code)` |
| `recurring_bills` | `RecurringBill` | Jadwal tagihan rutin (`monthly`/`weekly`/`yearly`) & cicilan tetap ber-tenor (`total_installments`, `paid_installments`, `auto_post`) | — |
| `recurring_bill_logs` | `RecurringBillLog` | Jejak pengingat, pembayaran, atau lewati per jatuh tempo tagihan secara idempoten | `(owner_id, bill_id, due_date)` |
| `asset_valuations` | `AssetValuation` | Riwayat valuasi nilai pasar (*mark-to-market*) untuk akun aset & investasi tanpa mengotori laporan bulanan | — |
| `goals` | `Goal` | Target tabungan untuk alokasi pos & amplop langsung (termasuk `target_date` opsional) | — |
| `schemes` | `Scheme` | Definisi aturan pembagian pemasukan | `(owner_id, code)` |
| `scheme_applications` | `Allocation` | Snapshot penerapan skema (idempoten via `request_id`) | `(owner_id, request_id)` |
| `reserves` | `Reserve` | Dana tercadang per pos & dompet (baik dari skema pemasukan maupun alokasi langsung ke target tabungan), dengan tanggal dibuat `created_on` (WIB; `NULL` untuk alokasi langsung sebelum migrasi `0014`) untuk menghitung setoran tabungan siklus berjalan — Migrasi `0014` | — |
| `reserve_movements` | `ReserveMovement` | Pemakaian/pengembalian dana cadangan oleh transaksi | — |
| `file_jobs` | `FileJob` | Status pekerjaan sementara unggahan `.xlsx` dan foto struk | — |
| `import_entries` | `ImportEntry` | Jejak asal baris Excel ke record buku kas | `(job_id, sheet, row)` |

---

## 3. Riwayat Migrasi Alembic & Index Performa

| Revisi | File | Deskripsi |
| --- | --- | --- |
| `0001` | `0001_core.py` | Tabel inti buku kas, bukti, skema/cadangan, RLS PostgreSQL, pencabutan akses role publik. |
| `0002` | `0002_tools.py` | Tabel `file_jobs` dan `import_entries` + RLS PostgreSQL. |
| `0003` | `0003_budgets_and_settings.py` | Tabel `user_settings` dan `budgets` + RLS PostgreSQL. |
| `0004` | `0004_performance_indexes.py` | Composite index performa untuk query cepat pada VPS rendah RAM. |
| `0005` | `0005_account_number.py` | Menambahkan kolom opsional `account_number VARCHAR(32)` pada tabel `accounts` untuk deteksi otomatis sumber dana & transfer antar dompet. |
| `0006` | `0006_integrity_constraints.py` | Menambahkan DB-level `CHECK` constraints pada `categories`, `transactions`, `goals`, `reserves`, dan `budgets` (`amount > 0`, `fee >= 0`, `0 <= remaining <= amount`, enum `kind`, transfer dua dompet berbeda, dan anti self-parent). |
| `0007` | `0007_goals_target_date_and_direct_reserves.py` | Menambahkan kolom opsional `goals.target_date (DATE)`, menjadikan `reserves.application_id`, `scheme_id`, dan `income_id` nullable untuk alokasi target langsung, serta menambahkan `CHECK` constraint `ck_reserves_origin`. |
| `0008` | `0008_recurring_bills.py` | Menambahkan tabel `recurring_bills` & `recurring_bill_logs` lengkap dengan `CHECK` constraints moneter/tenor, composite index `(owner_id, active, next_due_date)` & `(owner_id, bill_id, due_date)`, serta RLS PostgreSQL. |
| `0009` | `0009_merchant_default_category.py` | Menambahkan kolom opsional `merchants.default_category_id (VARCHAR(36), FK categories.id)` dan index `ix_merchants_owner_default_cat` untuk kamus kategori *auto-learn*. |
| `0010` | `0010_asset_valuations.py` | Menambahkan tabel `asset_valuations` dengan `CHECK (market_value >= 0)`, composite index `ix_asset_valuations_owner_account_date`, dan RLS PostgreSQL untuk pelacakan *Net Worth* aset/investasi. |
| `0011` | `0011_performance_indexes_v33.py` | Menghapus index duplikat `ix_recurring_bill_logs_owner_bill_due` (sudah dicakup oleh `uq_recurring_bill_logs_occurrence`) dan menambahkan composite index `ix_transaction_allocations_owner_cat` pada `transaction_allocations (owner_id, category_id)`. |
| `0012` | `0012_multi_user_and_category_icons.py` | Tabel `users` & `invite_codes` untuk multi-user mandiri + RLS PostgreSQL. |
| `0013` | `0013_budget_months_plans_category_tree.py` | Kolom `categories.sort_order` (default `0`) & `categories.nature` (`CHECK` `need`/`want`/`saving`), `budgets.rollover` (default `false`), tabel `budget_months` (override anggaran per siklus, `CHECK amount >= 0`) dan `month_plans` (rencana pemasukan per siklus, `CHECK expected_income >= 0`) lengkap dengan constraint unik & RLS PostgreSQL. |
| `0014` | `0014_reserves_created_on.py` | Kolom `reserves.created_on DATE NULL` (diisi dari `scheme_applications.date` untuk amplop Bagi Gaji lama; alokasi langsung lama tetap `NULL`) dan index `ix_reserves_owner_goal_created (owner_id, goal_id, created_on)`. Dipakai `GET /v1/bootstrap` dan `GET /v1/month-plan` untuk `savings_set_aside` dan jatah tabungan siklus (`cycle_plan`). |

### Index Performa (Migrasi `0004` & `0011`)
- `ix_transactions_owner_date` pada `transactions (owner_id, date)` — mempercepat filter rentang siklus di `/v1/bootstrap`, `/v1/summary`, `/v1/transactions`.
- `ix_transactions_owner_account` & `ix_transactions_owner_to_account` — mempercepat mutasi & hapus dompet.
- `ix_transactions_original_id` — mempercepat validasi refund.
- `ix_account_entries_owner_account` — mempercepat agregasi saldo & jumlah transaksi semua dompet sekaligus.
- `ix_transaction_allocations_owner_cat` (Migrasi `0011`) pada `transaction_allocations (owner_id, category_id)` — mempercepat filter kategori pada pencarian `Semua Waktu`, agregasi anggaran, dan pengecekan referensi hapus kategori.
- `ix_source_events_owner_status_occurred` — mempercepat antrean `/v1/reviews`.
- `ix_reserves_owner_account` — mempercepat agregasi saldo tercadang per dompet.
- `ix_reserves_owner_goal_created` — agregasi setoran target per siklus (`created_on`) dalam satu query `GROUP BY` yang sama dengan saldo amplop.

### Constraint Integritas Moneter (Migrasi `0006`)
- `categories`: `ck_categories_kind_valid` (`income`/`expense`), `ck_categories_no_self_parent` (`parent_id IS NULL OR parent_id <> id`).
- `transactions`: `ck_transactions_amount_positive` (`amount > 0`), `ck_transactions_fee_nonnegative` (`fee >= 0`), `ck_transactions_kind_valid`, `ck_transactions_transfer_accounts` (`to_account_id` wajib terisi dan berbeda dari `account_id` untuk `transfer`).
- `goals`: `ck_goals_target_positive` (`target > 0`).
- `reserves`: `ck_reserves_amount_positive` (`amount > 0`), `ck_reserves_remaining_bounds` (`remaining >= 0 AND remaining <= amount`), `ck_reserves_origin` (wajib terikat lengkap ke `application_id`/`scheme_id`/`income_id` ATAU cadangan langsung target dengan `goal_id IS NOT NULL`).
- `budgets`: `ck_budgets_amount_positive` (`amount > 0`).
- `recurring_bills` (Migrasi `0008`): `ck_recurring_bills_amount_positive`, `ck_recurring_bills_frequency_valid` (`monthly`/`weekly`/`yearly`), `ck_recurring_bills_kind_valid` (`bill`/`installment`), `ck_recurring_bills_due_day_bounds` (`1..31`), `ck_recurring_bills_remind_bounds` (`0..14`), `ck_recurring_bills_installments_valid`, serta index `ix_recurring_bills_owner_active_due`.
- `recurring_bill_logs` (Migrasi `0008`, dibersihkan di `0011`): `uq_recurring_bill_logs_occurrence` (`owner_id, bill_id, due_date`, sekaligus berperan sebagai unique index), `ck_recurring_bill_logs_status_valid` (`reminded`/`paid`/`skipped`), dan `ck_recurring_bill_logs_amount_positive`.

---

## 4. Keamanan Database (Row Level Security)

Pada PostgreSQL, setiap tabel memiliki:
- `ALTER TABLE "<name>" ENABLE ROW LEVEL SECURITY`
- `REVOKE ALL ON TABLE "<name>" FROM PUBLIC` (serta role `anon` dan `authenticated` bila tersedia).

Data hanya bisa diakses melalui backend FastAPI yang memverifikasi identitas pemilik dan memfilter semua query berdasarkan `owner_id`. Saat pemulihan cadangan lewat `python ops/backup.py restore`, skrip otomatis memanggil `reapply_table_privilege_hardening()` (`REVOKE_PRIVILEGES_SQL`) setelah `pg_restore --no-privileges` agar pencabutan hak akses tingkat tabel tetap terjaga.
