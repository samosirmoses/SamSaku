# Panduan Deploy & Operasional VPS Murah (Docker Compose)

Panduan step-by-step menjalankan SamSaku secara mandiri di VPS Linux murah (512 MB – 2 GB RAM, 1 vCPU) menggunakan [compose.prod.yaml](../compose.prod.yaml).

---

## 1. Alokasi Memori Target (3 Container)

| Service | Batas RAM (`mem_limit`) | Peran |
| --- | --- | --- |
| `db` (`postgres:16-alpine`) | `256 MB` | Database buku kas (`shared_buffers=64MB`, `work_mem=2MB`, `max_connections=25`) |
| `api` (FastAPI + Uvicorn) | `384 MB` | API REST + WebSocket + Gemini Vision + subprocess PDF WeasyPrint |
| `caddy` (`caddy:2-alpine`) | `128 MB` | HTTPS otomatis + serve static PWA `/srv/web` + reverse proxy `/v1/*` |
| **Total batas** | **768 MB** | Nyaman di VPS 1 GB RAM (atau VPS 512 MB dengan swap 1 GB) |

> [!TIP]
> Pada VPS 512 MB – 1 GB RAM, **sangat disarankan mengaktifkan swap 1 GB** agar proses `docker compose build` (terutama build Next.js) tidak kehabisan memori.

---

## 2. Persiapan Awal di VPS (Ubuntu/Debian)

1. Pasang Docker Engine & Docker Compose plugin.
2. (Jika RAM VPS <= 1 GB) Aktifkan swap 1 GB:
   ```bash
   sudo fallocate -l 1G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
3. Clone repositori dan siapkan `.env`:
   ```bash
   git clone <URL_REPO_ANDA> samsaku
   cd samsaku
   cp .env.example .env
   nano .env
   ```

### Isi Minimal `.env` untuk VPS Mandiri
```env
LOCAL_DB_PASSWORD=<string-acak-panjang-alfanumerik>
SAMSAKU_DEV_TOKEN=<password-akses-dashboard-anda>
SAMSAKU_DOMAIN=keuangan.domainanda.com
CORS_ORIGINS=https://keuangan.domainanda.com
PUBLIC_API_URL=https://keuangan.domainanda.com
GEMINI_API_KEY=<api-key-google-ai-studio-anda>
GEMINI_MODEL=gemini-3.5-flash-lite
# Opsional: pakai Antigravity CLI (default model ringan gemini-4-hydrogen) tanpa GEMINI_API_KEY
# Pasang & login langsung dari Profil Admin → AI & Pemindai Struk (volume persisten sudah terpasang di compose.prod.yaml)
# SAMSAKU_AI_PROVIDER=auto
# ANTIGRAVITY_MODEL=gemini-4-hydrogen
# SAMSAKU_API_MEM_LIMIT=1g
```
- Jika belum memakai domain (akses via IP), biarkan `SAMSAKU_DOMAIN=:80` dan isi `CORS_ORIGINS=http://<IP-VPS-ANDA>`.
- **CORS Produksi Wajib Eksplisit:** Saat `SAMSAKU_ENV=production`, `CORS_ORIGINS` **wajib** diisi domain origin asli (misalnya `CORS_ORIGINS=https://keuangan.domainanda.com`) tanpa wildcard `*`; API akan menolak startup jika kosong atau memakai `*`.
- **Sesi Browser HttpOnly Cookie & Multi-User Mandiri:** Saat pertama kali dipasang di VPS (tabel `users` kosong), buka halaman web untuk **Aktivasi Akun Admin Utama 1x** menggunakan Email/Username & Password baru + 1x `SAMSAKU_DEV_TOKEN` (seluruh data buku kas lama otomatis terikat ke akun Admin Anda). Selanjutnya cukup login menggunakan Email/Username & Password (cookie `samsaku_session` `HttpOnly`, `SameSite=Strict`, `Secure` otomatis di HTTPS, `Path=/v1`, masa berlaku **90 hari**). Admin dapat membuat Kode Undangan sekali pakai dari menu **Profil → Kelola User & Kode Undangan** tanpa tambahan container maupun RAM ekstra.
- **Pertahanan Edge (`ops/Caddyfile`, `compose.prod.yaml` & FastAPI Rate Limiter):**
  - Caddy menambahkan security headers (`Content-Security-Policy` ketat `connect-src 'self' {$SAMSAKU_CSP_CONNECT_EXTRA:}`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`), batas ukuran body (`1MB` pada `/v1/webhooks/*`, `16MB` pada `/v1/backups/verify` & `/v1/backups/restore`, `8MB` pada `/v1/*`), serta fallback `303 /?share-fallback=1` untuk *Web Share Target*. Bila memakai Supabase Auth, tambahkan origin Supabase ke `SAMSAKU_CSP_CONNECT_EXTRA`.
  - `compose.prod.yaml` mengaktifkan rotasi log Docker `json-file` (`10m × 3`) di semua container (`db`, `api`, `caddy`) agar disk VPS tidak pernah penuh, serta `shm_size: 128m` pada `db`.
  - Rate limit in-memory berbatas memori di FastAPI (pengelompokan IPv6 `/64` + `SAMSAKU_TRUSTED_PROXY_HOPS`) melindungi endpoint webhook/intake (`SAMSAKU_RATE_LIMIT_WEBHOOK_PER_MIN`, default `60/menit`), kegagalan autentikasi HTTP & WebSocket `/v1/ws` (`SAMSAKU_RATE_LIMIT_AUTH_FAIL_PER_MIN`, default `30/menit`), serta batas koneksi WebSocket (`SAMSAKU_WS_MAX_PER_OWNER=5`, `SAMSAKU_WS_MAX_GLOBAL=50`, `SAMSAKU_WS_MAX_PREAUTH=20`).
  - Render PDF WeasyPrint dilindungi semaphore konkurensi tunggal (`429` bila sibuk), batas rentang `<= 366` selisih hari, batas `500` baris rincian (`422`), pelepasan koneksi DB sebelum render, dan pemantauan dini OOMKill subprocess.
- Jika memakai domain, arahkan DNS A-record ke IP VPS dan buka port TCP `80` serta `443` di firewall — Caddy akan mengurus sertifikat TLS Let's Encrypt otomatis.
- Jika ingin memakai Google/Email Login via Supabase, isi juga `OWNER_ID`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dan `SAMSAKU_CSP_CONNECT_EXTRA=https://<project>.supabase.co`.
- **Bot Telegram (Webhook vs Polling, Pengingat Tagihan & Rekap Harian):**
  - Di VPS HTTPS berdomain, isi `PUBLIC_API_URL=https://<domain-anda>` (**tanpa akhiran `/v1`**, meski backend kini otomatis menormalisasi akhiran `/v1` bila terisi) dan biarkan `SAMSAKU_TELEGRAM_POLL=0`/kosong agar mode webhook aktif tanpa menghapus webhook lewat polling.
  - Untuk pengujian lokal/IP tanpa HTTPS publik, set `SAMSAKU_TELEGRAM_POLL=1` agar long-polling aktif.
  - **In-Process `asyncio` Scheduler (aktif otomatis, `0 MB` ekstra container):** FastAPI menjalankan 1 coroutine ringan setiap `SAMSAKU_SCHEDULER_INTERVAL_SECONDS` (default `900` detik / 15 menit; dapat dimatikan dengan `SAMSAKU_SCHEDULER_ENABLED=0`) untuk mengeksekusi tagihan `auto_post` jatuh tempo, mengirim pengingat Telegram H-3/Hari-H (`[✓ Tandai Lunas]` / `[Lewati]`), mengirim Rekap Harian pukul 21:00 WIB saat `SAMSAKU_TELEGRAM_DAILY_RECAP=1` (berjalan mandiri pada mode HTTPS webhook maupun polling tanpa cron eksternal), mengirim **Backup Terenkripsi AES-256 terjadwal** ke Telegram (`SAMSAKU_TELEGRAM_BACKUP_ENABLED=1`, `SAMSAKU_BACKUP_PASSPHRASE` min 8 karakter, `SAMSAKU_TELEGRAM_BACKUP_DAYS=7`), dan membersihkan `FileJob` kedaluwarsa.

---

## 3. Menjalankan & Memperbarui Aplikasi

### Build & Start Pertama Kali
```bash
docker compose -f compose.prod.yaml up -d --build
```
Container `api` otomatis menjalankan `alembic upgrade head` saat startup sebelum Uvicorn menerima trafik.

### Cek Kesehatan Container & Penggunaan RAM
```bash
docker compose -f compose.prod.yaml ps
docker stats --no-stream
curl -i http://localhost/health
```

### Update ke Versi Baru
Setiap rilis menghasilkan tag `vX.Y.Z` + GitHub Release di `main` (workflow `Release`, lihat README *Bekerja dengan Tim AI*). Deploy tetap manual:
```bash
git pull origin main
cat VERSION   # pastikan sama dengan rilis yang ingin dipasang
docker compose -f compose.prod.yaml up -d --build
docker image prune -f
```
Setelah container berjalan, `curl -s https://<domain-anda>/health` harus mengembalikan `"version"` yang sama dengan isi `VERSION`.

---

## 4. Backup & Restore Database Terenkripsi

Skrip [ops/backup.py](../ops/backup.py) menghasilkan cadangan PostgreSQL terenkripsi GnuPG (`.gpg`).

### Backup dari Host VPS
```bash
docker compose -f compose.prod.yaml exec -T db \
  pg_dump -U samsaku -d samsaku -Fc \
  | gpg --symmetric --cipher-algo AES256 --output "samsaku-$(date +%F).dump.gpg"
```
Simpan file `.dump.gpg` di penyimpanan terpisah (Google Drive / laptop pribadi) dan simpan passphrase terpisah dari file cadangan.

### Uji Restore Snapshot Aplikasi (`.samsaku.enc`)
Selain tombol **Verifikasi & Pulihkan** langsung di UI PWA (**Pengaturan & Data → Impor & Data**), pemulihan arsip `.samsaku.enc` juga dapat dijalankan secara non-interaktif lewat CLI [ops/restore_snapshot.py](../ops/restore_snapshot.py):
```bash
# 1. Verifikasi integritas & jumlah baris tanpa menyentuh DB
python ops/restore_snapshot.py verify SamSaku_backup_2026-12-03.samsaku.enc

# 2. Pulihkan secara atomik ke database aktif
DATABASE_URL=postgresql+psycopg://samsaku:<pass>@localhost:5432/samsaku \
  python ops/restore_snapshot.py restore SamSaku_backup_2026-12-03.samsaku.enc
```

### Uji Restore Dump PostgreSQL (`.dump.gpg`)
```bash
gpg --decrypt samsaku-2026-11-26.dump.gpg \
  | docker compose -f compose.prod.yaml exec -T db \
    pg_restore -U samsaku -d samsaku --single-transaction --exit-on-error --clean --if-exists --no-owner --no-privileges
```
Setelah `pg_restore --no-privileges` manual, terapkan ulang pencabutan hak akses publik:
```bash
docker compose -f compose.prod.yaml exec -T db \
  psql -U samsaku -d samsaku -c "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;"
```
Jika memakai skrip terpadu `python ops/backup.py restore <arsip.dump.gpg>`, skrip otomatis memanggil `reapply_table_privilege_hardening()` untuk menerapkan ulang `REVOKE ALL ON TABLE public.* FROM PUBLIC` (dan role `anon` / `authenticated` jika ada) setelah `pg_restore --no-privileges` selesai.

---

## 5. Troubleshooting Umum

| Gejala | Penyebab Umum | Solusi |
| --- | --- | --- |
| Scan struk error `503` | `GEMINI_API_KEY` belum diisi di `.env` | Isi `GEMINI_API_KEY`, lalu `docker compose -f compose.prod.yaml up -d api` |
| Build Next.js terhenti (`Killed`) | RAM VPS terlalu kecil tanpa swap | Aktifkan swap 1 GB (Langkah 2) lalu jalankan ulang build |
| PDF gagal atau `504` | Rentang tanggal sangat besar / CPU VPS sibuk | Pilih rentang 1 bulan atau nonaktifkan opsi rincian transaksi |
| Dashboard tidak konek ke API | Token `SAMSAKU_DEV_TOKEN` salah atau `OWNER_ID` terisi tanpa Supabase | Cek `.env`, lalu lihat log via `docker compose -f compose.prod.yaml logs --tail=80 api` |
