# Tim AI SamSaku — Peran & Alur Kerja

Dokumen ini merinci pipeline tim AI yang **sedang berjalan**. Aturan yang mengikat semua agen (branch, allowlist, zona merah) ada di [`AGENTS.md` §5](../../AGENTS.md); bila keduanya berbeda, `AGENTS.md` yang benar. Perombakan menuju Tim AI v2 direncanakan di [`docs/plans/tim-ai-v2.md`](../plans/tim-ai-v2.md).

| Peran | Mesin | Instruksi |
|---|---|---|
| PO | Pemilik (`samosirmoses`) | — |
| Planner | Claude Opus di `planner.yml` (baca saja) | [`planner.md`](planner.md) |
| BA | Subagen Claude Sonnet (baca saja) | [`../../.claude/agents/ba.md`](../../.claude/agents/ba.md) |
| Dev | Antigravity lokal (`ops/dev-trigger.cjs`) | [`dev.md`](dev.md) |
| QA | Claude di `verify.yml` (baca saja) | [`qa.md`](qa.md) |
| Rilis | `release.yml` (tanpa LLM) | `AGENTS.md` §5 *Branch* |

---

## File sensitif

Satu-satunya daftar file sensitif. Tiket atau PR yang menyentuhnya diberi label `risk:high`, dan QA memakai Opus. Daftar ini harus sama dengan regex `SENSITIF_RE` di `.github/workflows/verify.yml`.

- Migrasi Alembic: `backend/alembic/versions/**`
- Auth: `backend/app/core/auth.py`, `backend/app/core/rate_limit.py`, `backend/app/routers/auth.py`, `backend/app/schemas/auth.py`, `backend/app/services/users.py`
- Backup: `ops/backup.py`, `ops/restore_snapshot.py`, `backend/app/services/backup_export.py`
- Inti pembukuan: `backend/app/models/ledger.py`, `backend/app/schemas/ledger.py`, `backend/app/services/{transactions,accounts,calculations,intake,imports}.py`

Perubahan perilaku refund atau transfer juga dianggap sensitif walau tidak menyentuh file di atas.

---

## Label
`status:ready` (tiket siap diambil) · `status:in-progress` (kunci klaim Dev) · `status:in-review` · `status:changes-requested` · `status:approved` · `status:awaiting-merge` (lolos QA tapi zona merah) · `status:blocked` (agen buntu, butuh keputusan PO) · `status:on-hold` (ditahan PO, jangan disentuh agen maupun klaim macet) · `ops:quota-limit` · `review:visual` · `risk:high` · `type:epic` / `plan:review` / `plan:approved` (gerbang Planner) · `size:S|M|L` · `release:major|minor|patch`. Definisi deklaratif dan migrasi label dikelola lewat `ops/sync-labels.cjs`.

## Planner & BA
- PO membuat issue dengan template *Kebutuhan* (label `type:epic`) → workflow `planner.yml` menjalankan Claude **Opus** (Planner) yang berkonsultasi dengan subagen **BA** (Sonnet, `.claude/agents/ba.md`). Keduanya hanya punya akses **baca**; instruksi Planner di [`planner.md`](planner.md).
- Skrip tanpa LLM memvalidasi rencana (KP, Non-Goals, ukuran, dependensi hanya ke tiket sebelumnya, maksimal 10 tiket), lalu menulis komentar `PLANNER-RENCANA v<n>` + label `plan:review`. Rencana tidak valid → `status:blocked`.
- PO membalas `/revisi <masukan>` untuk rencana baru, atau memasang `plan:approved`. Skrip lalu membuat seluruh tiket (`size:*`, `release:*`, `risk:high`) **persis dari rencana terakhir yang tersimpan** tanpa memanggil LLM lagi, menautkannya sebagai sub-issue Epic, memasang `status:ready` setelah seluruh tiket Epic selesai dibuat, dan menulis `TIKET-DIBUAT v<n>`. `plan:approved` ditolak bila ada `/revisi` setelah rencana terakhir.
- Issue kebutuhan menjadi **Epic**; PO menutupnya setelah semua tiket selesai.

## Dev
Langkah konkret per run (perintah `gh`/`git`, verifikasi, format PR) ada di [`dev.md`](dev.md). Pemicu lokal bebas-kuota `ops/dev-trigger.cjs` dijalankan sidecar `SamSaku Dev` tiap beberapa menit: memeriksa `ConversationService` lokal (agar sesi tidak tumpang-tindih) dan antrean GitHub via `gh`, lalu hanya membuka sesi LLM baru bila ada revisi PR atau tiket `status:ready` yang siap dikerjakan.

1. Prioritas: PR sendiri berlabel `status:changes-requested` → issue `status:ready` tertua yang dependensinya sudah tertutup → berhenti.
2. **WIP limit 1:** jangan klaim tiket baru bila masih ada issue `status:in-progress` atau PR terbuka ke `develop`.
3. Klaim: pasang `status:in-progress` (lepas `status:ready`) + komentar `DEV-CLAIM <timestamp UTC>`, lalu baca ulang; bila ada `DEV-CLAIM` lain yang lebih awal, berhenti.
4. Tiket tanpa KP terukur → pasang `status:blocked`, jangan dikerjakan.
5. Kerjakan sesuai §1–§4 (termasuk CHANGELOG `[Belum dirilis]`), buka PR berisi `Closes #<n>` + bukti per KP + checklist `docs/UI_UX_RULES.md` bila menyentuh `web/`, dengan label `status:in-review` sejak dibuat (`gh pr create --label status:in-review`), lalu lepas `status:in-progress` dari issue.
6. Revisi: baca komentar `CI gagal` (log: `gh run view <id> --log-failed`) atau komentar QA terakhir, lalu perbaiki hanya bagian *Blocker*; saran opsional (NIT) tidak dikejar. Ganti label PR `status:changes-requested` → `status:in-review` dulu, baru push ke branch yang sama (`verify.yml` juga memantau event `labeled` sebagai pengaman pemulihan manual PO).
7. Dilarang: push ke `main`/`develop`, merge PR, memasang `status:approved`/`status:awaiting-merge`/`plan:approved`, mengubah zona merah pipeline kecuali tiket memintanya secara eksplisit, serta semua larangan GitHub dan **batas mesin lokal** di [`dev.md` §0](dev.md) (Dev lokal berjalan tanpa sandbox).
8. Dev lokal berjalan di akun Windows pemilik dan memakai kredensial GitHub pemilik (SSH + login `gh`), di clone terpisah `SamSaku-bot`. Kredensial ini punya hak admin repo, jadi larangan §0 `docs/agents/dev.md` (terutama `gh api`/`gh ruleset`/`gh repo`) adalah satu-satunya pagar terhadap perubahan ruleset dan pengaturan repo dari mesin Dev (risiko diterima PO, lihat [`docs/plans/ai-team-pipeline.md`](../plans/ai-team-pipeline.md) §8).

## QA
- Berjalan otomatis di `verify.yml` setelah CI hijau (pada event `opened`, `synchronize`, `reopened`, dan `labeled`), hanya untuk PR ke `develop` dari branch repo ini, dibuat `samosirmoses`, berlabel `status:in-review`, tanpa `status:on-hold`. Bila branch berpola `SAM-<n>` tidak menyertakan `Closes #<n>` yang sah, PR langsung ditolak deterministik (`status:changes-requested`) tanpa memanggil Claude. Bila CI merah, job `ci-gagal` memasang `status:changes-requested` tanpa memanggil Claude.
- Claude (`qa-review`) hanya punya akses **baca**; instruksinya di [`qa.md`](qa.md) dan hasilnya berupa structured output (termasuk flag `review_visual`). Semua tindakan tulis (komentar, label, merge, menutup issue) dilakukan skrip `qa-putusan` tanpa LLM.
- Model: Sonnet; Opus bila label `risk:high` atau diff menyentuh [file sensitif](#file-sensitif).
- `[BLOCKER]` wajib merujuk `KP-n`, `Non-Goals`, `AGENTS.md`, `UI_UX_RULES.md`, atau `SPEC.md`; tanpa rujukan sah otomatis diturunkan menjadi `[NIT]`. Verdict dihitung skrip dari BLOCKER yang tersisa.
- Komentar QA/CI disusun skrip `.github/scripts/pesan.cjs` (format: judul status → *Langkah Anda* → tabel pemeriksaan → temuan bernomor *Masalah/Perbaikan*, NIT dilipat). Penanda mesin `QA-VERDICT: PASS @ <sha>` / `QA-VERDICT: FAIL @ <sha>` / `CI-GAGAL @ <sha>` ada di komentar HTML tersembunyi di akhir badan komentar. Maksimal 3 putaran revisi (kegagalan CI ikut dihitung), putaran ke-4 → `status:blocked`.
- PASS di luar zona merah → `status:approved` (+ `review:visual` bila relevan), merge squash ke `develop` (terkunci ke commit yang direview), branch tiket dihapus, issue tiket ditutup. PASS di zona merah → `status:approved` + `status:awaiting-merge`; saat PO me-merge manual ke `develop`, workflow `pr-lifecycle.yml` otomatis menutup issue `Closes #<n>` agar tiket dependen berikutnya tidak tertahan.

## Klaim macet
Workflow `stale-claims.yml` (tiap jam, tanpa LLM, melewati item berlabel `status:on-hold`): klaim `status:in-progress` diam > 3 jam tanpa PR → kembali ke `status:ready`; kedua kalinya → `status:blocked`. PR `status:in-review` (tanpa `ops:quota-limit`) tanpa verdict untuk commit terbarunya > 3 jam → `status:blocked`.
