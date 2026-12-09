# SamSaku

Aplikasi keuangan pribadi berbahasa Indonesia untuk mencatat transaksi, memindai struk dengan Gemini Vision AI, mengimpor Excel, memantau anggaran & statistik, serta menarik laporan PDF/CSV. Dirancang **ringan, cepat, dan hemat RAM** untuk berjalan mandiri di VPS murah (512 MB – 2 GB RAM) via Docker Compose.

## Peta Dokumentasi

Semua spesifikasi, arsitektur, kontrak API, skema database, dan panduan operasional VPS terdokumentasi rapi di repositori ini:

| Dokumen | Isi |
| --- | --- |
| [SPEC.md](SPEC.md) | **Living Spec** — seluruh aturan pembukuan, fitur produk, dan ringkasan roadmap. |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Roadmap terpadu UI/UX minimalis 6-menu, penyelarasan anti-overlap Frontend ↔ Backend, dan tahapan fitur (`v2.8`–`v3.2`). |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Struktur folder berlapis (Backend & Frontend), diagram alur data, dan strategi efisiensi RAM/CPU. |
| [docs/DATABASE.md](docs/DATABASE.md) | Diagram ERD PostgreSQL, penjelasan tabel, constraint, dan index performa. |
| [docs/API.md](docs/API.md) | Ringkasan endpoint `/v1/*` dan WebSocket + snapshot otomatis [docs/openapi.json](docs/openapi.json). |
| [docs/VPS_DEPLOYMENT.md](docs/VPS_DEPLOYMENT.md) | Panduan step-by-step deploy ke VPS murah (3 container), HTTPS Caddy, backup/restore, dan troubleshooting. |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Riwayat perubahan versi aplikasi. |
| [AGENTS.md](AGENTS.md) | Aturan wajib bagi AI agent agar struktur kode, efisiensi VPS, dan dokumen selalu sinkron. |

---

## Menjalankan Secara Lokal

Prasyarat: Docker Desktop (Linux containers). Dari PowerShell di root repositori:

```powershell
.\ops\init-local.ps1
docker compose up --build
```

- Dashboard lokal: `http://localhost:3000` (pilih hubungkan server lalu masukkan nilai `SAMSAKU_DEV_TOKEN` dari `.env`).
- Dokumentasi API interaktif: `http://localhost:8000/docs`.
- Untuk produksi di VPS murah (3 container: `db`, `api`, `caddy`), ikuti panduan lengkap di [docs/VPS_DEPLOYMENT.md](docs/VPS_DEPLOYMENT.md).

---

## Ringkasan Stack Teknologi

| Bagian | Implementasi |
| --- | --- |
| **Frontend PWA** | `web/` — Next.js 16 static export, React 19, TypeScript, CSS modular (`styles/`), lazy-loading per fitur (`next/dynamic`), DM Sans. |
| **Backend API** | `backend/` — FastAPI berlapis (`core/`, `models/`, `schemas/`, `services/`, `routers/`), SQLAlchemy 2.0, Alembic, PostgreSQL 16. |
| **Dokumen & AI** | `openpyxl` (Excel), Gemini Vision API (scan struk, tanpa Tesseract lokal), Jinja2 + WeasyPrint dalam subprocess terisolasi (PDF). |
| **Edge & Proxy** | Caddy 2 (`ops/Caddyfile`) — HTTPS otomatis, kompresi `zstd`/`gzip`, melayani static PWA + reverse proxy `/v1/*`. |
| **Konektor** | `connectors/gmail/` (Apps Script mutasi BCA), `android/` (APK notifikasi GoPay/Gojek), Webhook/Poller Telegram. |

---

## Perintah Verifikasi

```text
backend/   python -m pytest
repo/      python ops/export_openapi.py --check
repo/      python ops/version.py check
web/       npm run typecheck && npm test && npm run build
repo/      node --test connectors/gmail/tests/sync.test.cjs .github/scripts/planner.test.cjs .github/scripts/pesan.test.cjs .github/scripts/rilis.test.cjs ops/dev-trigger.test.cjs ops/sync-labels.test.cjs
android/   gradle :app:assembleDebug
```

Workflow GitHub Actions [verify.yml](.github/workflows/verify.yml) berjalan otomatis pada setiap `push` dan `pull_request` ke `main` dan `develop` untuk memverifikasi migrasi PostgreSQL, pengujian backend & sinkronisasi OpenAPI, uji backup/restore, konektor Gmail, build PWA, dan build APK Android. Pada PR ke `develop`, build APK hanya dijalankan bila PR menyentuh `android/` (atau `verify.yml`); push dan PR ke `main` selalu membangun APK.

Alur kerja tim AI (PO → Planner/BA → Dev → QA) dan strategi branch `main`/`develop` dijelaskan di [AGENTS.md §5](AGENTS.md) dan [docs/plans/ai-team-pipeline.md](docs/plans/ai-team-pipeline.md).

---

## Bekerja dengan Tim AI

Pemilik berperan sebagai **Product Owner (PO)**. Agen Planner, BA, Dev, dan QA berkoordinasi lewat issue, label ber-namespace, dan PR; aturan lengkapnya ada di [AGENTS.md §5](AGENTS.md).

**1. Menyerahkan kebutuhan produk (Epic lewat Planner & BA — disarankan)**

1. Buat issue baru dengan template **"Kebutuhan (untuk Planner)"** ([`.github/ISSUE_TEMPLATE/kebutuhan.md`](.github/ISSUE_TEMPLATE/kebutuhan.md)); label `type:epic` terpasang otomatis.
2. Planner (Claude Opus) + BA (Sonnet) menyusun rencana tiket dan memasang label `plan:review`.
3. Balas komentar diawali `/revisi <masukan>` bila ingin penyesuaian, atau pasang label `plan:approved` untuk membuat seluruh tiket `status:ready` secara otomatis.
4. Pemicu lokal bebas-kuota (`ops/dev-trigger.cjs` pada automation `SamSaku Dev`) mendeteksi tiket `status:ready` dan menjalankan agen Dev secara berurutan tanpa perlu klik manual.

**2. Menulis tiket tunggal secara langsung (opsional)**

1. Buat issue baru dengan template **"Tiket Dev"** ([`.github/ISSUE_TEMPLATE/tiket.md`](.github/ISSUE_TEMPLATE/tiket.md)).
2. Isi Tujuan, **Kriteria Penerimaan (KP)** yang bisa dicek, dan **Non-Goals** (tanpa data keuangan asli).
3. Pasang label `status:ready` (tambahkan `risk:high` bila menyentuh migrasi, pembukuan, auth, atau backup).

**3. Merilis `develop → main`**

1. Buka tab **Actions → Release → Run workflow**, pilih branch `develop`, lalu pilih level: `auto` (dari label `release:*` tiket sejak rilis terakhir), atau `patch` / `minor` / `major` bila ingin menentukan sendiri.
2. Workflow menaikkan `VERSION`, menggabungkan entri `[Belum dirilis]` di CHANGELOG, lalu membuka PR **Rilis vX.Y.Z** ke `main`.
3. PR itu dibuat bot, jadi CI-nya menunggu persetujuan: klik **Approve and run workflows** di bagian bawah PR. Setelah cek hijau, merge dengan **Create a merge commit**.
4. Workflow otomatis membuat tag `vX.Y.Z` + GitHub Release, lalu membuka PR **Sinkron rilis vX.Y.Z: main → develop**. Lakukan hal yang sama: **Approve and run workflows**, tunggu hijau, merge dengan **Create a merge commit** (tombol Release berikutnya ditolak sebelum PR ini di-merge).
5. Deploy ke VPS secara manual ([docs/VPS_DEPLOYMENT.md](docs/VPS_DEPLOYMENT.md) §3).

Syarat pengaturan repo: *Settings → Actions → General → Workflow permissions →* **Allow GitHub Actions to create and approve pull requests** harus menyala (izin default token tetap *Read*).

**Saat label ini muncul**

| Label | Artinya | Yang dilakukan PO |
|---|---|---|
| `plan:review` | Rencana Epic dari Planner siap ditinjau | Balas `/revisi <masukan>` atau pasang `plan:approved`. |
| `status:changes-requested` | QA atau CI menemukan BLOCKER; Dev memperbaiki otomatis | Tidak perlu apa-apa. Pantau saja bila ingin. |
| `status:awaiting-merge` | QA lolos (`status:approved`), tetapi PR menyentuh zona merah | Review tab *Files changed*, lalu klik **Merge**. Workflow `pr-lifecycle.yml` otomatis menutup tiketnya agar tiket berikutnya lanjut berjalan. |
| `review:visual` | Perubahan antarmuka `web/` berarti | Cek tampilan aplikasi secara visual sebelum merilis `develop → main`. |
| `ops:quota-limit` | Run Planner atau QA gagal karena kuota LLM habis | Setelah kuota pulih, klik *Re-run failed jobs* atau pasang ulang `status:in-review` (PR) / kirim `/revisi` (Epic). |
| `status:blocked` | Agen buntu (> 3 putaran revisi, klaim macet 2×, atau KP ambigu) | Baca komentar terakhir, perjelas tiket atau perbaiki hambatan, lepas `status:blocked`, lalu pasang ulang `status:ready` (issue) atau `status:in-review` (PR). |
| `status:on-hold` | Tiket/PR ditahan sementara oleh PO | Selama terpasang, agen maupun pelepas klaim macet tidak akan menyentuh item tersebut. |
