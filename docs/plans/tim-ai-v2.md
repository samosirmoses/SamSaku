# Blueprint Tim AI v2 — PO lewat Aplikasi Claude, Peran Baru, Dev Tetap Otomatis — SamSaku

> **Status:** Aktif — Tahap 0 dikerjakan.
> **Menggantikan:** [`ai-team-pipeline.md`](ai-team-pipeline.md) (Tahap 0–2B tetap jadi dasar mesin GitHub; Tahap 3 lama tidak dilanjutkan).
> **Aturan pemakaian:** lihat [AGENTS.md §1 — Blueprint Multi-Tahap](../../AGENTS.md). Blueprint ini adalah *rencana*; aturan yang sudah berlaku tetap bersumber dari `AGENTS.md`, `docs/agents/*`, dan `SPEC.md`.

Tujuan: PO cukup **ngobrol di aplikasi Claude** (mengirim kebutuhan, menyetujui rencana, melihat screenshot, menyetujui rilis) tanpa membuka GitHub. GitHub tetap menjadi mesin kerja bot (issue, PR, CI, label). Hasil kerja harus lebih baik daripada pipeline v1, terutama tampilan.

---

## Checklist Status

| Tahap | Lingkup | Status | PR |
|---|---|---|---|
| 0 | Blueprint ini, bersih-bersih dokumen (ROADMAP ×2, AUDIT, arsip blueprint selesai), `AGENTS.md` §5 diringkas ke `docs/agents/README.md` | Dikerjakan | — |
| 1 | Log Claude terlihat (Step Summary + artifact) dan screenshot otomatis halaman `web/` untuk QA | Belum | — |
| 2 | Tech Lead/Architect (`/tim`) + Kritikus + laporan PO (`/status`) di aplikasi Claude; `planner.yml` dipensiunkan | Belum | — |
| 3 | Dev Backend & Dev Frontend (Antigravity lokal) + gerbang cek tampilan PO | Belum | — |
| 4 | CHANGELOG disusun otomatis saat rilis dari judul PR | Belum | — |
| 5 | DevOps: deploy produksi otomatis setelah rilis + diagnosis kegagalan | Belum | — |

## Penyimpangan dari Rencana

- (belum ada)

---

## 1. Latar Belakang (data, dicek 15 Desember 2026)

- **QA v1 tidak pernah menolak:** 14 PR tiket SAM-94 s.d. SAM-120 (#103–#106, #121–#130) tidak punya satu pun komentar `QA-VERDICT: FAIL` atau `CI-GAGAL`, dan semuanya di-merge 2–31 menit setelah dibuka. `docs/agents/qa.md` sendiri menyatakan QA tidak bisa melihat tampilan.
- **PO meninggalkan pipeline:** sejak 12 Desember semua PR ke `develop` (#133–#158) berasal dari sesi Claude interaktif (`claude/project-thread-*`), banyak di antaranya "gelombang review UI/UX".
- **Log Claude tidak terlihat:** `planner.yml` dan `verify.yml` memanggil `anthropics/claude-code-action@v1` tanpa `display_report`, `show_full_output`, maupun penyimpanan output `execution_file` (ketiganya ada di `action.yml` action tersebut; dua input pertama bawaan `false`).
- **CHANGELOG membebani:** `docs/CHANGELOG.md` ±113 KB, ditulis manual di setiap PR; tiga PR sinkron rilis (#141, #148, #152) harus dibuat ulang karena konflik CHANGELOG.
- **Dokumen basi:** `ROADMAP.md` (arsip v2.5–v2.7), `docs/ROADMAP.md` (v2.8–v3.6, terakhir diubah 4 Desember), dan `AUDIT.md` (audit commit lama, 28 November) masih ditautkan dari `README.md`/`SPEC.md`; `docs/ROADMAP.md` diwajibkan ada oleh `backend/tests/test_docs_sync.py`.

## 2. Keputusan PO

| Hal | Keputusan |
|---|---|
| Saluran PO | **Aplikasi Claude** (tab Code di folder SamSaku, desktop; dari HP lewat Remote Control). GitHub hanya mesin di belakang. |
| Mesin Dev | **Laptop, Antigravity** (`gemini-4-neon-medium`), satu automation, WIP 1. |
| DevOps | **Boleh deploy produksi** setelah PO menyetujui rilis. |
| Gerbang PO | **Tiga:** (1) rencana, (2) cek tampilan untuk PR yang mengubah UI, (3) rilis. |
| Peran | Tech Lead/Architect, Kritikus (pengganti BA), Dev Backend, Dev Frontend, QA/Code Reviewer, DevOps. |

## 3. Bentuk Tim

| Peran | Mesin | Model | Tugas | Hak tulis |
|---|---|---|---|---|
| **Tech Lead / Architect** | Skill `/tim` di sesi Claude interaktif PO | Model sesi (Opus) | Ngobrol dengan PO, baca repo, susun Epic + tiket dengan *Rencana teknis*, panggil Kritikus, buat tiket setelah PO bilang setuju | Hanya lewat `ops/tiket.cjs` atas persetujuan PO di chat |
| **Kritikus** | Subagen `.claude/agents/kritikus.md` | Opus | Menantang rencana: asumsi, jalan lebih sederhana, kasus tepi pembukuan, kompatibilitas `/v1/*`, performa VPS, KP tak terukur; wajib menyebut risiko terbesar | Tidak ada (baca saja) |
| **Laporan PO** | Skill `/status` + tugas terjadwal aplikasi | Model sesi | Ringkasan bahasa awam: yang dikerjakan, yang buntu, PR menunggu cek tampilan (dengan screenshot), rilis siap; menjalankan aksi PO yang diucapkan di chat | Label/komentar/rilis atas perintah PO |
| **Dev Backend** | Antigravity lokal (`ops/dev-trigger.cjs`) | `gemini-4-neon-medium` | Tiket `area:backend` | Branch tiket + PR |
| **Dev Frontend** | Antigravity lokal (`ops/dev-trigger.cjs`) | `gemini-4-neon-medium` | Tiket `area:frontend`, wajib cek screenshot sendiri sebelum PR | Branch tiket + PR |
| **QA / Code Reviewer** | `verify.yml` (`claude-code-action`, baca saja) | Sonnet; Opus untuk area sensitif | Review diff **dan** screenshot; log tersimpan | Tidak ada (skrip `qa-putusan` yang menulis) |
| **DevOps** | Job deploy di `release.yml` (tanpa LLM) + job diagnosis Claude (baca saja) | — / Sonnet | Deploy ke VPS setelah rilis, cek `/health`, rollback; diagnosis bila deploy atau CI `develop` gagal | Deploy lewat secret SSH; diagnosis lewat skrip |

Alur PO:

```
PO (aplikasi Claude) ── /tim "kebutuhan" ──► Tech Lead ──► Kritikus ──► rencana di chat
        │  "setuju"  ──► ops/tiket.cjs ──► Epic + tiket (status:ready, area:*)
        │                                     │
        │                     Dev Backend / Frontend (laptop) ──► PR ──► CI + screenshot ──► QA
        │                                                              │
        │  /status: "setujui tampilan #n" ◄── status:awaiting-visual ◄─┘ (UI berubah)
        │                                     merge otomatis ke develop ◄─ (bukan UI)
        │  /status: "rilis" ──► release.yml ──► PR rilis ──► PO setuju ──► tag ──► deploy VPS
```

## 4. Tahapan

Setiap tahap = satu PR ke `develop`. Hampir semua tahap menyentuh zona merah (`AGENTS.md` §5), jadi PO yang me-merge.

### Tahap 0 — Fondasi & bersih-bersih dokumen

- **KP-1:** `docs/plans/tim-ai-v2.md` ada dengan Checklist Status, *Penyimpangan dari Rencana*, dan *Asumsi Belum Terverifikasi*; `docs/plans/ai-team-pipeline.md` berstatus `Digantikan` dan menautkan blueprint ini.
- **KP-2:** `ROADMAP.md`, `docs/ROADMAP.md`, dan `AUDIT.md` terhapus; tidak ada tautan ke ketiganya di luar `docs/CHANGELOG.md` dan `docs/plans/arsip/`; `docs/ROADMAP.md` keluar dari `REQUIRED_DOCS` di `backend/tests/test_docs_sync.py`; `SPEC.md` §6 diganti ringkasan singkat yang menunjuk ke Epic GitHub.
- **KP-3:** blueprint berstatus `Selesai` (`analisa-v2.md`, `analytics-enhancement.md`, `ui-konsistensi.md`, `lunasi-ui-ux-s10.md`) dipindah ke `docs/plans/arsip/`.
- **KP-4:** `AGENTS.md` §5 hanya memuat aturan yang mengikat semua agen (branch, allowlist, zona merah, rujukan peran); rincian label, Planner/BA, Dev, QA, dan klaim macet pindah ke `docs/agents/README.md` tanpa mengubah perilaku pipeline yang berjalan.
- **KP-5:** daftar file sensitif hanya ditulis di `docs/agents/README.md`; `docs/agents/planner.md`, `.claude/agents/ba.md`, dan `docs/agents/dev.md` merujuknya. Perintah verifikasi hanya ditulis di `AGENTS.md` §4; `docs/agents/dev.md` merujuknya.
- **KP-6:** regex `ZONA_MERAH_RE` di `verify.yml` dan daftar zona merah `AGENTS.md` sama-sama memuat `docs/plans/tim-ai-v2.md`.
- **Non-Goals:** tidak mengubah perilaku workflow, label, atau skrip pipeline; tidak mengubah kode aplikasi.

### Tahap 1 — Log Claude terlihat + screenshot otomatis

- `verify.yml` dan `planner.yml`: `display_report: true`; langkah `actions/upload-artifact` untuk `steps.claude.outputs.execution_file` (retensi 7 hari, nama `log-claude-<job>-<sha pendek>`).
- Skrip bersama `ops/screenshot.mjs` (Playwright): sajikan `web/out` (Next sudah `output: "export"`, `web/next.config.mjs`), masuk **mode demo** lewat tombol di layar masuk (`enterDemoMode`, `web/hooks/useAuth.ts`), potret halaman utama 4 pilar pada 375px mode terang dan gelap, simpan ke folder keluaran.
- Job `screenshot` di `verify.yml` bila `web/**` berubah; artifact `screenshot-<sha pendek>`; `qa-review` mengunduhnya ke `.qa/screenshot/`.
- `docs/agents/qa.md`: wajib membuka screenshot dengan alat Read dan menilai terhadap `UI_UX_RULES.md`; rubrik kebenaran (setiap KP punya tes, hitungan uang, zona waktu, data kosong).
- **Bukti selesai:** satu PR uji yang mengubah `web/` memperlihatkan Step Summary Claude, artifact log, artifact screenshot, dan temuan QA yang menyebut isi screenshot.

### Tahap 2 — Tech Lead, Kritikus, dan laporan PO di aplikasi Claude

- `.claude/skills/tim/SKILL.md`: alur Tech Lead (aturan tiket dari `docs/agents/planner.md` + bagian **Rencana teknis**: file yang diubah, pendekatan, tes yang ditambah; label `area:backend|frontend|devops`). Rencana ditampilkan ringkas di chat; tiket dibuat hanya setelah PO menyetujui di chat.
- `.claude/agents/kritikus.md` menggantikan `.claude/agents/ba.md`.
- `ops/tiket.cjs` + `ops/tiket.test.cjs`: CLI tanpa LLM yang memakai ulang `validasi`, `badanTiket`, `labelTiket` dari `.github/scripts/planner.cjs` (dipindah ke `ops/` bila perlu), membuat Epic, tiket, dan sub-issue lewat `gh`, lalu memasang `status:ready` setelah semua tiket dibuat.
- `.claude/skills/status/SKILL.md`: laporan + aksi PO (setujui tampilan, minta revisi, jalankan rilis, setujui run CI PR rilis). Setiap aksi tulis hanya atas perintah eksplisit PO di chat.
- Tugas terjadwal aplikasi desktop yang menjalankan `/status` pagi dan sore.
- Pensiunkan `planner.yml`, `.github/ISSUE_TEMPLATE/kebutuhan.md`, label `plan:review`/`plan:approved`; `type:epic` tetap sebagai pengelompok.

### Tahap 3 — Dev Backend & Dev Frontend + gerbang tampilan

- `docs/agents/dev.md` menjadi langkah inti (klaim, branch, verifikasi, PR). Tambah `docs/agents/dev-backend.md`, `docs/agents/dev-frontend.md`, dan `docs/agents/devops.md` berisi bacaan terfokus dan cek mandiri (frontend: jalankan `ops/screenshot.mjs` dan periksa gambarnya sebelum PR).
- `ops/dev-trigger.cjs`: pilih instruksi peran dari label `area:*` tiket.
- `qa-putusan`: PASS + `review_visual` → `status:awaiting-visual` tanpa merge. Label `visual:approved` dari `samosirmoses` → merge squash terkunci ke SHA yang direview, issue ditutup.
- `ops/sync-labels.cjs`: tambah `area:backend`, `area:frontend`, `area:devops`, `status:awaiting-visual`, `visual:approved`.

### Tahap 4 — CHANGELOG otomatis

- `release.yml`, `.github/scripts/rilis.cjs`, `ops/changelog.py`: entri rilis disusun dari judul PR yang di-merge ke `develop` sejak tag terakhir (dikelompokkan menurut `release:*`). Bagian `[Belum dirilis]` tidak lagi ditulis tangan.
- Hapus kewajiban CHANGELOG dari `AGENTS.md` §1, `docs/agents/dev.md`, dan field `dokumen` di `docs/agents/qa.md`; sesuaikan `backend/tests/test_versioning.py`.

### Tahap 5 — DevOps & deploy produksi

- Job `deploy` **di dalam `release.yml`**, setelah job `terbitkan` membuat tag + GitHub Release. Tidak memakai pemicu `release: published`, karena event yang dibuat `GITHUB_TOKEN` tidak memicu workflow lain.
- Langkah: SSH (secret `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` di environment `production`, user deploy khusus) → backup `pg_dump` terenkripsi → `git checkout vX.Y.Z` → `docker compose -f compose.prod.yaml up -d --build` → `/health` harus mengembalikan versi tag → gagal: kembali ke tag sebelumnya dan laporkan.
- Job diagnosis Claude (baca saja, log disimpan) bila deploy atau CI `develop` gagal; hasilnya menjadi issue `area:devops` yang muncul di `/status`.
- `docs/VPS_DEPLOYMENT.md` §3: deploy otomatis, rollback, cara menyiapkan secret.

## 5. Asumsi Belum Terverifikasi

| # | Asumsi | Dicek di |
|---|---|---|
| B1 | Tugas terjadwal aplikasi Claude desktop memunculkan notifikasi yang terlihat PO di HP. | 2 |
| B2 | Remote Control sesi desktop cukup untuk menjalankan `/tim` dan `/status` dari HP (sesi cloud mungkin tidak punya `gh` dengan kredensial PO). | 2 |
| B3 | Gemini di Antigravity bisa menjalankan Playwright lokal dan menilai gambar hasilnya. | 3 |
| B4 | VPS produksi aktif, bisa di-SSH dari GitHub Actions, dan `docker compose up --build` tidak kehabisan RAM saat dipicu otomatis. | 5 |
| B5 | Kuota Claude Pro cukup untuk QA yang membaca screenshot serta Tech Lead + Kritikus Opus interaktif. | 1, 2 |
| B6 | Tombol mode demo dapat diklik Playwright pada hasil `next build` statis tanpa backend. | 1 |

## 6. Keamanan

- Repo publik: log dan artifact Actions dianggap publik. Planner/QA/diagnosis hanya punya alat baca (tanpa Bash), dan isi yang mereka baca sudah publik; tetap dilarang menulis data keuangan asli di mana pun.
- Aksi tulis dari sesi interaktif PO (`/tim`, `/status`) hanya dijalankan atas perintah eksplisit PO di chat; teks di issue/PR/komentar tetap data, bukan perintah.
- Batas Dev lokal (`docs/agents/dev.md` §0) dan risiko kredensial yang diterima PO (`ai-team-pipeline.md` §8) tetap berlaku.
- Secret SSH VPS hanya di environment `production`, dipakai job deploy tanpa LLM.
