# Blueprint Pipeline Tim AI (PO → Planner/BA → Dev → QA) — SamSaku

> **Status:** Digantikan oleh [`tim-ai-v2.md`](tim-ai-v2.md) (15 Desember 2026). Tahap 0–2B tetap menjadi dasar mesin GitHub yang berjalan; Tahap 3 (Dev cloud + akun bot) tidak dilanjutkan. Dokumen ini tidak diperbarui lagi.
> **Aturan pemakaian:** lihat [AGENTS.md §1 — Blueprint Multi-Tahap](../../AGENTS.md). Blueprint ini adalah *rencana*; aturan kerja yang sudah berlaku tetap bersumber dari `AGENTS.md` dan `docs/*`. Bagian yang sudah berjalan wajib dipindahkan ke `AGENTS.md` (§5 baru) pada tahap yang mengimplementasikannya.

Tujuan: pemilik proyek cukup berperan sebagai **Product Owner (PO)**: mendefinisikan kebutuhan/masalah, menyetujui rencana, dan menyetujui rilis. Sisanya, yaitu memecah rencana menjadi tiket, mengerjakan tiket, mereview, dan merge ke `develop`, berjalan otomatis oleh agen AI yang berkomunikasi **hanya lewat GitHub** (issue, label, PR, komentar).

Riwayat: disusun dari diskusi desain dengan Claude Code, lalu direview Antigravity (7 masukan: allowlist penulis, WIP limit + stale lock, celah `verify.yml`, blindspot visual, zona merah migrasi, kontrak `[BLOCKER]`/`[NIT]`, *start thin*). Masukan sudah dilebur ke dokumen ini.

---

## Checklist Status

| Tahap | Lingkup | Status | PR |
|---|---|---|---|
| 0 | Blueprint ini | Selesai | #16 |
| 1A | Fondasi: branch `develop`, ruleset, `verify.yml` untuk `develop` + filter Android, label, template tiket, AGENTS.md §5 | Selesai | #17 + pengaturan repo |
| 1B | Workflow QA Claude (setelah CI hijau) + merge otomatis + zona merah + pelepas klaim macet | Selesai | #19, uji #21, penutup #22, rilis #23 |
| 1C | Pilot Dev Antigravity **lokal** (`E:\Career\Projects\SamSaku-bot`), 2–3 tiket manual | Selesai sebagian: KP-1 ✓, KP-5 sebagian; KP-2–KP-4 ditunda PO | #24, #25, #26; tiket #27 → #28, #29 → #30 |
| 2A | Planner + BA (Claude) membuat Epic & tiket dari kebutuhan PO + penguatan pipeline & taksonomi label | Selesai sebagian: KP-1–KP-4 ✓ (Epic #33); KP-5 belum diuji dengan akun lain, KP-6 belum dicatat | #31, rilis #32, perbaikan #38, penguatan #39, #42, #44, #45; Epic #33 → tiket #34 → #37, #35 → #40, #36 → #41 |
| 2B | Versioning (`VERSION`) + rilis `develop → main` + kompilasi CHANGELOG | Selesai: rilis pertama lewat workflow = v4.1.0 (tag + GitHub Release), A10–A12 terbukti | 2B-1 #47, 2B-2 #48, perbaikan #50, rilis manual terakhir #49, rilis #52, PR balik #53, penutup #54 |
| 3 | Dev Antigravity pindah ke **Remote Agents (cloud)** + akun bot terpisah | Belum | — |

## Penyimpangan dari Rencana

- **Pasca Tahap 2B — Android & Gmail dihapus (permintaan PO):** folder `android/` dan `connectors/gmail/` dihapus karena belum bisa digunakan; job CI `changes` (*Detect Changes*) dan `android` (*Android Build*) ikut dihapus, `qa-review` dan `ci-gagal` kini hanya bergantung pada `application`. Cek wajib ruleset `lindungi-main`/`lindungi-develop` harus disisakan `Backend & Web` saja; bila `Android Build` masih terdaftar, PR tidak bisa di-merge karena cek itu tidak pernah dilaporkan lagi.
- **Tahap 1A (PR #17 + pengaturan repo):**
  - Ruleset dibuat via REST API dengan nama `lindungi-main` dan `lindungi-develop`, tanpa *bypass actor* (pemilik pun wajib lewat PR). Cek wajib: `application` + `android`; job `changes` sengaja tidak diwajibkan.
  - Pengaturan repo `delete_branch_on_merge` dinyalakan atas permintaan PO, sehingga branch tiket terhapus otomatis juga saat PO merge manual.
  - Label bawaan GitHub (`bug`, `enhancement`, dst.) dibiarkan; tidak dipakai pipeline.
  - KP-2 (push langsung ditolak) tidak diuji dengan push sungguhan karena sesi agen memblokir aksi itu; sebagai gantinya aturan aktif diverifikasi via `GET /repos/{repo}/rules/branches/{main,develop}` (deletion, non_fast_forward, pull_request, required_status_checks). KP-1 terbukti di PR #18 (`android` *skipped*, merge berhasil).
- **Tahap 1B:**
  - QA dipecah menjadi **dua job**: `qa-review` (Claude, token GitHub **hanya baca**, alat Claude dibatasi `Read,Glob,Grep`, hasil lewat `--json-schema` structured output) dan `qa-putusan` (skrip `github-script` tanpa LLM yang memasang komentar, label, merge, dan menutup issue). Alasan: dokumentasi `claude-code-action` menyebut action dapat commit/push ke branch PR dan alat komentar GitHub selalu aktif; dengan pemisahan ini prompt injection di diff tidak bisa menghasilkan merge atau push.
  - Verdict tidak diambil mentah dari model: skrip menurunkan BLOCKER tanpa rujukan sah menjadi NIT, lalu PASS bila tidak ada BLOCKER tersisa.
  - QA hanya berjalan bila PR berlabel `review-qa` saat CI selesai (label dibaca ulang lewat API, bukan dari payload event), dan hanya bila head PR masih sama dengan commit yang dites.
  - Kegagalan CI (`CI-GAGAL @ sha`) ikut dihitung dalam batas 3 putaran revisi agar loop CI merah tidak berputar tanpa akhir.
  - Merge ke `develop` tidak menutup issue otomatis (GitHub hanya melakukannya untuk branch default), sehingga `qa-putusan` menutup issue tiket setelah merge.
  - `docs/agents/**` (instruksi agen) ditambahkan ke zona merah.
  - Merge memakai REST `pulls.merge` dengan parameter `sha` (setara `--match-head-commit`), bukan `gh pr merge --auto`.
  - **Hasil uji (PR #19 dan tiket uji #20 → PR #21):**
    - KP-1 (CI merah → `qa-revisi` tanpa Claude): terbukti di putaran 1 PR #21; `qa-review` *skipped*.
    - KP-3 (BLOCKER disengaja): terbukti di putaran 2 PR #21; QA menemukan sendiri label `butuh-po` yang hilang dan merujuk KP-2, serta menilai saran tes di luar KP-4 sebagai NIT.
    - KP-2 (PR bersih → merge otomatis): terbukti di putaran 3 PR #21; di-merge squash oleh `app/github-actions` meskipun ruleset `lindungi-develop` tanpa *bypass actor*; issue #20 tertutup otomatis.
    - KP-4 (zona merah tidak di-merge otomatis): terbukti di PR #19 (`qa-lolos` + `menunggu-merge-po`).
    - KP-5 (allowlist): dijamin kondisi job (`user.login == 'samosirmoses'`, head dari repo yang sama); belum diuji dengan PR dari akun lain.
  - Temuan uji yang diperbaiki di PR penutup 1B:
    - Dev wajib mengganti label `qa-revisi` → `review-qa` **sebelum** push revisi (temuan NIT QA di PR #19): bila label diganti setelah CI selesai, QA terlewat.
    - Pengaturan repo *delete head branch* tidak berlaku untuk merge oleh `GITHUB_TOKEN` (branch PR #21 tertinggal), sehingga `qa-putusan` menghapus branch tiket sendiri setelah merge.
    - QA sempat menulis nomor baris dari posisi diff, bukan file asli; `docs/agents/qa.md` kini mewajibkan nomor baris dari file asli atau path saja.
  - `stale-claims.yml` belum pernah berjalan: workflow terjadwal dan `workflow_dispatch` hanya berjalan dari branch default (`main`), jadi baru aktif setelah rilis `develop → main` pertama.
  - "Klaim macet kedua kalinya" dihitung dari **komentar `KLAIM-MACET` mana pun** pada issue tersebut, termasuk dari klaim sebelumnya (disengaja; temuan NIT QA di PR #19).
  - Rilis pertama `develop → main` lewat PR #23 (merge commit, tanpa tag versi karena Tahap 2B belum dikerjakan). Setelahnya `stale-claims.yml` terdaftar aktif dan run manual `workflow_dispatch` pertama sukses.
- **Tahap 1C:**
  - SOP langkah per run untuk Dev ditulis di `docs/agents/dev.md` (zona merah) dan ditautkan dari `AGENTS.md` §5. Tambahan dibanding §6 blueprint: cek ulang klaim hanya menghitung `DEV-CLAIM` setelah `KLAIM-MACET` terakhir; mode revisi berhenti bila umpan balik bukan untuk commit terakhir; konflik dengan `develop` diselesaikan dengan `git merge origin/develop` (tanpa rebase/force push) atau `butuh-po`; kegagalan `test_capture_to_report` (PDF 503 tanpa Pango) di Windows lokal adalah satu-satunya pengecualian verifikasi.
  - **Uji kering di repo privat `samsaku-uji-agen` (8 Desember 2026):**
    - Run terjadwal #1 & #2 (preset *Inherit Global*) gagal di langkah pertama `git switch`: sandbox menolak menulis `.git/index.lock`, eksekusi di luar sandbox ditolak otomatis. Menambah grant `unsandboxed(...)` lewat agen tidak tersimpan (Terminal commands tetap 13 aturan *Allow*), dan UI hanya menawarkan Allow/Ask/Deny.
    - Run terjadwal #3 dengan preset project automation **Turbo** berhasil penuh: switch, pull, branch, edit, commit, push (SSH), `gh pr create` → PR #2 tanpa campur tangan. A1 & A7 terbukti.
    - Agen memasang `gemini-4-neon-medium` padahal diminta Carbon low, tanpa menjelaskan alasannya, dan grant `unsandboxed(...)` yang diminta tidak tersimpan di Terminal commands. Pelajaran: konfigurasi yang dibuat agen untuk dirinya sendiri wajib diverifikasi PO di UI.
    - PO memutuskan model Dev `gemini-4-neon-medium` dan preset Turbo untuk Dev lokal. Sebagai penopang, `docs/agents/dev.md` §0 ditambah larangan GitHub (`gh repo/secret/variable/ruleset/workflow/auth/release`) dan batas mesin lokal, `AGENTS.md` §5 Dev butir 7–8 menautkannya, dan Dev lokal wajib memakai token *fine-grained* tanpa hak Administration (§8).
    - **Revisi keputusan (setelah #25):** token *fine-grained* ternyata tidak bisa dipasang khusus untuk satu project Antigravity lokal (tidak ada environment variable per project; field `env` di `sidecar.json` tidak terdokumentasi sampai ke terminal agen dan tersimpan plaintext; `gh` menyimpan token per akun sehingga login kedua untuk akun yang sama menimpa login utama). PO memutuskan Dev tetap lokal **tanpa isolasi** memakai kredensial pemilik; kewajiban token dicabut dari `AGENTS.md` §5 butir 8 dan §8 mencatat risiko yang diterima.
  - **Hasil pilot di repo ini (9 Desember 2026):** automation `SamSaku Dev` (project `samsaku-dev`, folder `SamSaku-bot`, preset Turbo, `gemini-4-neon-medium`, *New conversation each run*) menyelesaikan dua tiket tanpa campur tangan: #27 → PR #28 (`/health` mengembalikan versi) dan #29 → PR #30 (versi app/server di tab akun Profil, bergantung pada #27). Keduanya PASS QA pada putaran pertama dan di-merge otomatis. Pemeriksaan dependensi berjalan (#29 baru diambil setelah #27 tertutup).
  - Jadwal automation **sekali sehari 11:00 WIB** (bukan tiap jam 08:00–23:00 seperti rencana) selama pilot; dinaikkan setelah data kuota cukup.
  - **KP-2, KP-3, KP-4 ditunda PO** ("peran Dev dan QA sudah oke"): jalur revisi oleh Dev, WIP limit, dan pelepasan klaim macet belum dibuktikan dengan tiket nyata. Jalur `qa-revisi` dari sisi CI/QA sudah terbukti di 1B; yang belum adalah Dev memperbaikinya. Diuji saat kesempatan alami muncul.
- **Tahap 2A:**
  - Planner dipecah seperti QA menjadi tiga job di `.github/workflows/planner.yml`: `rencana` (Claude Opus + subagen BA, token hanya baca, alat `Read,Glob,Grep,Task,Agent`, hasil lewat `--json-schema`), `rencana-putusan` (skrip: validasi + komentar + label), dan `buat-tiket` (skrip, **tanpa LLM**). Logika skrip ada di `.github/scripts/planner.cjs` dan dites `planner.test.cjs` (ikut job `application` di CI).
  - Saat `disetujui`, tiket dibuat dari **rencana yang tersimpan** di komentar Planner terakhir (JSON base64 di komentar HTML tersembunyi), bukan dengan menjalankan Planner lagi, sehingga yang dibuat persis yang dilihat PO. `id` sementara `T1`, `T2`, ... diganti nomor issue asli saat dibuat; dependensi hanya boleh ke tiket sebelumnya.
  - Epic = issue `kebutuhan` itu sendiri (tiket ditautkan sebagai sub-issue + checklist), bukan issue Epic terpisah. Blueprint `docs/plans/<fitur>.md` untuk Epic besar dibuat sebagai tiket `docs` pertama (`T1`), karena Planner tidak menulis file.
  - Pertanyaan Planner untuk PO ditulis di komentar rencana; PO menjawab lewat `/revisi`, atau memasang `disetujui` untuk menerima asumsi Planner.
  - Tiket buatan skrip tercatat atas nama `github-actions[bot]`, sehingga allowlist §6.1 diperluas: issue buatan `samosirmoses` **atau** `github-actions[bot]` (`AGENTS.md` §5, `docs/agents/dev.md` §0/§2, QA di `verify.yml`). Akun bot hanya bisa dipakai workflow repo ini.
  - **Temuan uji pertama (Epic #33):** `gh --json` menulis akun bot sebagai `app/github-actions` untuk penulis issue, tetapi `github-actions` untuk penulis komentar (REST: `github-actions[bot]`). Pengecekan di `verify.yml` dan `planner.yml` membandingkan penulis issue dengan `github-actions`, sehingga tiket #34 dianggap bukan dari allowlist: QA mereview PR #37 tanpa membaca KP, `qa-putusan` tidak menutup #34, dan Dev menganggap #35 terblokir. #34 ditutup manual setelah KP dicek ulang terhadap diff #37. Perbaikan: `verify.yml` membaca penulis lewat REST (`github-actions[bot]`), `planner.yml` dan `docs/agents/dev.md` memakai `app/github-actions`.
  - Label `rilis:*` (rencana 2B) sudah dipasang Planner mulai 2A agar data kenaikan versi terkumpul sejak tiket pertama.
  - Effort Planner/BA memakai bawaan (A5: effort belum bisa diatur lewat action).
  - Workflow event `issues`/`issue_comment` berjalan dari branch default, jadi `planner.yml` baru aktif setelah rilis `develop → main` (#32). Setelah aktif, tiket pertama dari Epic Planner (#34 → PR #37) berhasil dikerjakan Dev dan di-merge otomatis oleh QA.
  - **Hasil uji KP (Epic #33, 9 Desember 2026):**
    - KP-1: komentar *Rencana Planner v1* + `plan:review` terbit di #33.
    - KP-2: balasan `/revisi` PO (menjawab 3 pertanyaan Planner) menghasilkan *Rencana Planner v2* yang memakai jawaban tersebut.
    - KP-3: `plan:approved` membuat tiket #34, #35, #36 dari rencana v2 dan komentar *Tiket dibuat dari rencana v2*. Pemasangan `plan:approved` ulang (uji anti-ganda) belum diuji sungguhan; hanya dijamin tes `planner.test.cjs`.
    - KP-4: ketiga tiket dikerjakan Dev lalu di-merge oleh `app/github-actions` (#37, #40, #41); Epic #33 kini tertutup.
    - KP-5: dijamin kondisi job (penulis issue/komentar), belum diuji dengan akun lain.
    - KP-6: pemakaian kuota Opus per rencana belum dicatat (A6 tetap terbuka).
- **Penguatan Pipeline, Taksonomi Label Profesional, & Pemicu Otomatis Dev (pasca-2A, atas permintaan PO):**
  - **Taksonomi label baru ber-namespace Bahasa Inggris (`ops/sync-labels.cjs` + tes):** seluruh 20 label lama diganti in-place via REST `PATCH` agar issue/PR yang sudah ada tetap membawa labelnya (`kebutuhan` → `type:epic`, `menunggu-persetujuan` → `plan:review`, `disetujui` → `plan:approved`, `siap-dev` → `status:ready`, `dev-dikerjakan` → `status:in-progress`, `review-qa` → `status:in-review`, `qa-revisi` → `status:changes-requested`, `qa-lolos` → `status:approved`, `menunggu-merge-po` → `status:awaiting-merge`, `butuh-po` → `status:blocked`, `hold` → `status:on-hold`, `kuota-habis` → `ops:quota-limit`, `sensitif` → `risk:high`, `butuh-cek-visual` → `review:visual`, `ukuran:S|M|L` → `size:S|M|L`, `rilis:major|minor|patch` → `release:major|minor|patch`). Aturan aktif mengacu ke `AGENTS.md` §5.
    - Isi rencana (§2 dan seterusnya: diagram, tabel label, kontrak Dev/QA, zona merah, klaim macet) ikut diganti ke nama label baru agar agen yang membaca blueprint tidak melihat dua set nama; isi *Penyimpangan* dan *Asumsi* sengaja dibiarkan memakai nama lama karena mencatat kejadian sebelum migrasi.
  - **Nama workflow & job CI profesional:** workflow `Verify SamSaku` → `CI`, `Klaim Macet` → `Stale Claims`; setiap job diberi `name:` tampilan berbahasa Inggris (`Backend & Web`, `Android Build`, `Detect Changes`, `QA Review`, `QA Verdict`, `Report CI Failure`, `Draft Plan`, `Publish Plan`, `Create Tickets`, `Close Linked Ticket`, `Release Stale Claims`). ID job (`application`, `android`, `qa-review`, dst.) **tidak diubah** agar `needs.*`, dokumen, dan `AGENTS.md` tetap berlaku. Karena nama cek GitHub mengikuti `name:` job, cek wajib ruleset `lindungi-main`/`lindungi-develop` diganti dari `application` + `android` menjadi `Backend & Web` + `Android Build`.
  - **Pesan agen mudah dibaca (permintaan PO):** komentar QA, CI gagal, Planner, tiket dibuat, klaim/QA macet, dan penutupan tiket memakai satu format: judul yang langsung menyatakan status (✅/❌/🛑/⚠️) → kutipan *Langkah Anda* → tabel/rincian → bagian opsional dilipat `<details>`. Penyusunan komentar QA/CI dipindah dari YAML ke `.github/scripts/pesan.cjs` (+ tes). Skema structured output QA dipecah: `ringkasan` 1–2 kalimat, `kp[]` (status per KP), `non_goals`, `dokumen`, `cek_po[]`, `tidak_dicek[]`, dan temuan `masalah` + `perbaikan` (menggantikan `uraian`; output lama tetap dirender). Penanda mesin (`QA-VERDICT`, `CI-GAGAL`, `QA-ERROR`, `QA-MACET`, `KLAIM-MACET`, `PLANNER-RENCANA`, `TIKET-DIBUAT`, `PLANNER-ERROR`) dipindah ke komentar HTML tersembunyi; semua pembacanya memakai regex berjangkar baris atau `includes`, jadi tetap berfungsi (dites). Template deskripsi PR dan komentar revisi Dev di `docs/agents/dev.md` ikut diringkas.
  - **Pemicu otomatis bebas-kuota untuk Dev lokal (`ops/dev-trigger.cjs` + tes):** menggantikan jadwal 1× sehari `0 11 * * *` yang memaksa PO menekan *Run* manual. Sidecar `SamSaku Dev` menjalankan `ops/dev-trigger.cjs` tiap beberapa menit tanpa LLM: memeriksa `ConversationService/ListConversations` lokal (mencegah dua sesi Dev berjalan tumpang-tindih, menutup A8 secara deterministik) serta antrean GitHub via `gh`, lalu hanya membuka percakapan `gemini-4-neon-medium` baru bila ada revisi PR `status:changes-requested` atau tiket `status:ready` yang dependensinya sudah tertutup (dengan komentar HTML template di `## Dependensi` dibersihkan dulu). Saat antrean kosong atau WIP penuh, pemakaian kuota LLM = 0.
  - **Penutup tiket Zona Merah (`pr-lifecycle.yml`):** ketika PO me-merge manual PR ke `develop` (mis. `status:awaiting-merge`), GitHub tidak menutup issue `Closes #<n>` karena bukan default branch, yang sebelumnya membuat tiket berikutnya (`Tergantung #<n>`) tertahan selamanya. Workflow `pr-lifecycle.yml` (`pull_request: closed` pada `develop`) kini menutup issue tiket yang sah secara otomatis setelah merge.
  - **Penguatan `verify.yml`, `planner.yml`, `stale-claims.yml`, & SOP Dev:**
    - `verify.yml` merespons event `labeled` (sehingga pemasangan ulang `status:in-review` oleh PO langsung memicu verifikasi), memiliki `concurrency` pembatal run PR usang, memakai `cache: "pip"`, menandai job gagal (`core.setFailed`) pada `QA-ERROR` (`ops:quota-limit`) agar tombol *Re-run failed jobs* tersedia, menolak PR branch `SAM-<n>` yang lupa menyertakan `Closes #<n>` tanpa memanggil Claude, menerima `Non-Goals` dan `SPEC.md` sebagai rujukan sah `BLOCKER`, serta memasang `review:visual` otomatis dari field `review_visual` pada structured output QA.
    - Zona merah & deteksi `risk:high` diperluas mencakup `backend/app/services/users.py`, `backend/app/core/rate_limit.py`, `backend/Dockerfile`, `web/Dockerfile`, `ops/sync-labels*.cjs`, dan `ops/dev-trigger*.cjs`.
    - `planner.yml` memasang `status:ready` setelah seluruh tiket dalam satu Epic selesai dibuat agar pemicu cepat Dev tidak mengambil Epic yang baru separuh terbuat.
    - `stale-claims.yml` kini menghormati `status:on-hold` (serta `ops:quota-limit` pada PR).
    - Review pasca-merge (#39): `ekstrakDependensi` memakai `\z` yang di JavaScript berarti huruf "z", dan pengecekan sesi aktif bersifat *fail-open* bila variabel Antigravity kosong (sesi revisi bisa ganda lalu `git stash` menyimpan pekerjaan sesi yang masih berjalan). Log sidecar membuktikan `ANTIGRAVITY_LS_ADDRESS`/`ANTIGRAVITY_CSRF_TOKEN`/`ANTIGRAVITY_PROJECT_ID` disuntikkan runtime dan `[skip] Percakapan Dev masih berjalan` bekerja; meski begitu pemicu dibuat *fail-closed* dan pembaca dependensi diperbaiki (PR perbaikan setelah #41).
    - `docs/agents/dev.md` memulihkan working tree kotor di awal run dengan `git stash push -u` (tanpa kehilangan data) agar clone `SamSaku-bot` tidak terkunci diam-diam bila run sebelumnya terputus, serta menyertakan `npm test` dan seluruh tes Node dalam verifikasi wajib (`AGENTS.md` §4).
- **Tahap 2B:**
  - **Versi dasar 4.0.6, bukan 4.0.0 (keputusan PO, 9 Desember 2026):** §13 merencanakan tag pertama `v4.0.0`, padahal `docs/CHANGELOG.md` sudah mencatat rilis `[4.0.1]`–`[4.0.6]` (6 Desember 2026) sementara kode masih `4.0.0` dan Android `0.1`, serta repo belum punya tag sama sekali. `VERSION` dimulai di `4.0.6` agar kode cocok dengan CHANGELOG; tidak ada tag historis. Rilis pertama lewat alur baru = `v4.1.0` (29 entri `[Belum dirilis]` berisi fitur baru).
  - **Dipecah dua PR:** 2B-1 = `VERSION` + `ops/version.py` + `ops/changelog.py` + tes (tanpa workflow); 2B-2 = workflow rilis.
  - **2B-2 = tombol *Run workflow* `release.yml`** di tab Actions (pilihan PO, bukan skrip lokal), dua job tanpa LLM: `siapkan` (dari `develop`: level → `ops/version.py set` → `ops/changelog.py release` → push `release/vX.Y.Z` → PR ke `main`) dan `terbitkan` (PR `release/v*` di-merge ke `main`: tag + GitHub Release dari `ops/changelog.py notes`, lalu PR balik `main → develop`). Logika murni di `.github/scripts/rilis.cjs` (+ tes).
  - **CI branch rilis (versi awal #48, dicabut di PR penutup):** semula `siapkan` memanggil `workflow_dispatch` `verify.yml` pada branch rilis dengan anggapan PR buatan `GITHUB_TOKEN` tidak memicu CI sama sekali. Uji v4.1.0 membuktikan sebaliknya (lihat temuan di bawah), jadi pemicu manual dan izin `actions: write` dihapus; PO cukup menyetujui run `pull_request`.
  - **"Sejak rilis terakhir" = commit `v<VERSION>...develop`** (tag versi yang sedang berlaku); sebelum ada tag sama sekali, dasarnya `main`. PR ke `develop` yang terkait commit-commit itu → `Closes #n` → label `release:*`. Untuk v4.1.0 PO memilih level `minor` secara manual karena CHANGELOG mencakup semua sejak 4.0.6.
  - **Temuan uji pertama (run Release #2, 9 Desember 2026):** versi awal 2B-2 memakai `main...develop` dan gagal bila `develop` tidak punya commit baru. Setelah rilis manual bootstrap #49 (merge commit), `develop` tertinggal 0 commit dari `main`, sehingga tombol Release menolak dengan *"develop tidak punya commit baru"* padahal ada 31 entri `[Belum dirilis]`. Perbaikan: dasar perbandingan memakai tag `v<VERSION>` bila ada, dan 0 commit tidak lagi gagal; penentu "ada yang dirilis" hanya pemeriksaan CHANGELOG di langkah berikutnya.
  - **PR balik di-merge PO, bukan otomatis:** menunggu CI `push` ke `main` selesai di dalam job hanya membuang menit runner; tombol Release berikutnya menolak berjalan selama tag versi berikutnya sudah ada (tanda PR balik belum di-merge).
  - **Temuan uji kedua (run Release #3):** branch `release/v4.1.0` terbuat, tetapi pembuatan PR ditolak 403 *"GitHub Actions is not permitted to create or approve pull requests."* Pengaturan repo `can_approve_pull_request_reviews` bernilai `false` dan tidak diperiksa saat merancang 2B-2. PO memilih menyalakannya (*Allow GitHub Actions to create and approve pull requests*; izin default token tetap `read`), dinyalakan via API atas permintaan PO. Branch `release/v4.1.0` lalu dihapus agar workflow bisa dijalankan ulang; penghapusan itu ikut menutup PR #51 yang sudah dibuka PO secara manual dari branch tersebut (belum di-merge, tanpa dampak; isinya dibuat ulang identik).
  - **Temuan uji ketiga (run Release #5 → PR #52; run #6 → tag, Release, PR balik #53):** PR buatan bot **tetap** memicu CI `pull_request`, tetapi run-nya berstatus `action_required` (menunggu persetujuan, tanpa job). Meski run `workflow_dispatch` hijau dan cek-nya tertaut ke PR, PR tetap `BLOCKED` dan `gh pr checks` melaporkan tidak ada cek: run `action_required` yang lebih baru menutupinya. Setelah PO menekan *Approve and run workflows*, run itu hijau dan PR bisa di-merge **tanpa review approval** (PR #52 tanpa review). Pola sama di PR balik #53. Karena itu pemicu manual dihapus di PR penutup; langkah *Approve and run workflows* masuk teks PR, README, dan AGENTS.md §5.
  - **Bootstrap:** tombol *Run workflow* hanya muncul bila `release.yml` sudah ada di branch default (`main`). Setelah PR 2B-2 masuk `develop`, PO membuat satu rilis manual terakhir `develop → main` (seperti #43, tanpa kenaikan versi); setelah itu v4.1.0 lewat tombol.
  - **Risiko konflik CHANGELOG di PR balik:** bila entri `[Belum dirilis]` baru masuk `develop` selama PR rilis terbuka, PR balik bisa konflik di `docs/CHANGELOG.md` (bagian yang sama diganti di `main` dan disisipi di `develop`). Ditangani manual sesuai petunjuk di badan PR balik; diterima karena merge rilis biasanya segera.

## Asumsi Belum Terverifikasi

Hal berikut **belum dicek** dan wajib dibuktikan di tahap yang disebut sebelum dianggap fakta:

Sumber "jawaban Antigravity" = jawaban agen Antigravity yang mengutip dokumentasi `antigravity.google/docs` (Desember 2026); belum dicek langsung oleh Claude.

| # | Asumsi | Yang sudah diketahui | Diuji di |
|---|---|---|---|
| A1 | *Scheduled automation* Antigravity dapat menjalankan `git push` dan `gh pr create` tanpa klik persetujuan. | Jawaban Antigravity: mekanismenya ada. Mode *unattended* menolak otomatis setiap command yang belum diizinkan; izin diberikan per prefix command di `agent_permissions.access_grants` pada `sidecar.json` (wildcard `command(*)` tidak boleh), plus kebijakan Tool Execution, Internet Access, dan Sandbox di Settings. Perlu 1× run interaktif untuk merekam izin. **Terbukti di repo uji privat `samsaku-uji-agen` (PR #2, 2026-12-08), dengan syarat preset project automation = Turbo.** Dengan preset bawaan (*Inherit Global*), run terjadwal gagal: di dalam sandbox (Windows AppContainer) git tidak bisa menulis `.git/index.lock`, SSH dan config `gh` diblokir; di luar sandbox perintah ditolak otomatis karena aturan *Allow* di Terminal commands hanya berlaku untuk eksekusi di dalam sandbox. UI hanya menyediakan Allow/Ask/Deny (tanpa opsi *unsandboxed*), dan grant `unsandboxed(...)` yang disebut dokumentasi tidak tersimpan lewat agen. | 1C ✓ |
| A2 | Model & effort Dev dapat dipilih per automation. | Jawaban Antigravity: **model** bisa per automation (`--model` di `sidecar.json` / pilihan di UI Automations). **Effort** per automation tidak terdokumentasi; yang ada pengaturan effort di Settings > Models. **Temuan 1C:** effort menjadi bagian ID model (mis. `gemini-4-neon-medium`), jadi model + effort dipilih per automation lewat ID. Model wajib ditulis eksplisit: tanpa itu automation berjalan dengan *Model Selection* bawaan (None). Model yang benar-benar dipakai tidak terlihat dari dalam run; cek di dashboard Automations. | 1C (sebagian) |
| A3 | Dev bisa berjalan di cloud saat laptop mati, dengan waktu/RAM/disk cukup untuk `apt + pip + npm install`, `pytest`, `next build`. | Jawaban Antigravity: sesi Remote Agents berjalan di cloud saat laptop mati. Tetapi automation terjadwal yang terdokumentasi (`sidecar.json`) bersifat **lokal**; apakah jadwal bisa jalan di cloud belum diketahui. Batas waktu/RAM/disk tidak dipublikasikan. | 3 |
| A4 | Antigravity dapat dihubungkan ke GitHub memakai akun bot. | Jawaban Antigravity: koneksi cloud lewat GitHub OAuth; dukungan akun kedua tidak disebut. Lokal bergantung pada kredensial `git`/`gh` di OS. | 3 |
| A5 | Model & effort QA di `anthropics/claude-code-action` dapat diatur. | **Dicek ke README/`action.yml`/`docs/configuration.md`:** model via `claude_args: --model <alias>` (input `model` sudah usang); token via input `claude_code_oauth_token`. **Effort tidak terdokumentasi** (input `settings` hanya mencontohkan `model`, `env`, `permissions`, `hooks`); Tahap 1B memakai effort bawaan. | 1B |
| A10 | `claude-code-action@v1` berjalan dengan `github_token` hanya-baca (tanpa GitHub App Claude) dan mengembalikan `structured_output` dari `--json-schema` dalam mode otomatis (`prompt` + event `pull_request`). | Dokumentasi: `github_token` menggantikan GitHub App; mode otomatis tidak membuat komentar pelacak; output `structured_output` tersedia bila `--json-schema` dipakai. **Terbukti di PR #19 dan #21:** `qa-review` berjalan dengan token hanya-baca tanpa GitHub App dan mengembalikan `structured_output` yang valid. | 1B ✓ |
| A6 | Kuota Claude Pro cukup untuk QA 1–3× per tiket + Planner per Epic lewat `claude_code_oauth_token`. | Dokumentasi action tidak membahas kuota langganan. Data awal 1B: 3 run QA Sonnet (PR #19, #21 ×2), masing-masing ±1 menit, tanpa kendala kuota. Belum ada data Opus maupun beban harian. 1C: QA Sonnet untuk PR #28 dan #30 masing-masing satu putaran tanpa kendala. Planner Opus: diukur di uji 2A. | 1C, 2A |
| A7 | `gh` CLI tersedia dan sudah login di lingkungan automation. | Jawaban Antigravity (diuji lokal): `gh.exe` terpasang di `C:\Program Files\GitHub CLI\` tetapi **tidak ada di PATH sandbox**, dan sandbox **ditolak** membaca config `gh` (`Access is denied`). Automation lokal butuh path lengkap `gh.exe` + izin keluar sandbox/jaringan. **Terbukti 1C:** di luar sandbox (Turbo), `& "C:\Program Files\GitHub CLI\gh.exe"` login sebagai `samosirmoses` dan `gh pr create` berhasil. Cloud: tidak diketahui. | 1C ✓, 3 |
| A8 | Perilaku bila run automation sebelumnya belum selesai saat jadwal berikutnya tiba. | Tidak terdokumentasi. Dimitigasi oleh WIP limit + cek ulang klaim (§6.4). | 1C |
| A9 | Kuota Google AI Pro cukup untuk Dev. | Jawaban Antigravity: kuota berbasis beban kerja (langkah agen, tool call, konteks, multiplier model), *refill* bergulir tiap 5 jam + batas mingguan, dipantau via `/usage`; tidak ada angka pasti. AI Credit Overages wajib `Never`. Diukur empiris di pilot. **Data 1C:** satu tiket ukuran sedang (#29 → #30, satu putaran) memakai ±4% meter `/usage` (100% → 96%); periode meter belum diketahui. | 1C (sebagian) |
| A10 | Ruleset `main` mengizinkan merge PR rilis yang berisi commit buatan `github-actions[bot]` tanpa approval tambahan. | Ruleset `lindungi-main` memuat `require_extra_approval_for_unattributed_changes: true` (dibaca via `GET /repos/{repo}/rules/branches/main`, 9 Desember 2026); perilakunya untuk commit bot belum terdokumentasi di repo ini. **Terbukti (v4.1.0):** PR #52 (commit `chore(rilis): v4.1.0` oleh `github-actions[bot]`) di-merge PO tanpa review approval apa pun. | 2B ✓ |
| A11 | Cek CI dari run `workflow_dispatch` pada branch rilis memenuhi cek wajib PR ke `main`. | Ruleset tidak *strict* dan cek wajib dicocokkan per nama (`Backend & Web`, `Android Build`) pada commit head. **Gugur (v4.1.0):** cek dari run `workflow_dispatch` tertaut ke PR #52 dan hijau, tetapi PR tetap `BLOCKED` karena run `pull_request` `action_required` menutupinya; yang memenuhi cek wajib adalah run `pull_request` setelah disetujui PO. Pemicu manual dihapus. | 2B ✓ |
| A12 | `GITHUB_TOKEN` (`contents: write`) boleh membuat tag + GitHub Release dan PR `main → develop`. | **Terbukti (v4.1.0)** dengan syarat pengaturan repo *Allow GitHub Actions to create and approve pull requests* menyala: tag `v4.1.0` di commit merge `30e945d`, GitHub Release *SamSaku v4.1.0*, PR balik #53 dibuat `app/github-actions`. | 2B ✓ |

---

## 1. Fakta Repo yang Menjadi Titik Awal (sudah dicek)

- Repo `samosirmoses/SamSaku` **publik**; `allow_auto_merge: false`, `allow_squash_merge: true`, `allow_merge_commit: true`, `delete_branch_on_merge: false`.
- Hanya ada branch `main`; belum ada tag versi.
- `.github/workflows/verify.yml` hanya berjalan pada `push`/`pull_request` ke `main` (+ `workflow_dispatch`). Job `application` (ubuntu-24.04, service `postgres:16`, `alembic upgrade head`, `pytest`, tes Gmail connector, uji backup/restore terenkripsi, `npm run typecheck && npm test && npm run build`) dan job `android` (`gradle :app:assembleDebug`).
- Tes backend default memakai SQLite (`backend/tests/conftest.py:3`); tes Postgres sungguhan (`test_postgres.py`, `test_http_journey.py`) hanya aktif bila `SAMSAKU_TEST_POSTGRES` di-set, yang saat ini hanya terjadi di CI.
- `.agents/environment.json` sudah ada (install lib Pango/HarfBuzz, `requirements-dev.txt`, `npm install` web) dan **tidak** menyiapkan Postgres.
- Versi tersebar: `backend/app/main.py:53` (`4.0.0`), `web/package.json` (`4.0.0`), `android/app/build.gradle.kts` (`versionCode = 1`, `versionName = "0.1"`).

## 2. Peran, Mesin, dan Akun

| Peran | Mesin | Akun | Tugas |
|---|---|---|---|
| **PO** | Manusia | `samosirmoses` | Menulis kebutuhan, menyetujui Epic (label `plan:approved`), merge PR zona merah, merge rilis ke `main`, deploy VPS manual. |
| **Planner** | Claude (GitHub Actions) | Claude Pro | Mengubah kebutuhan menjadi Epic + tiket berisi KP & Non-Goals. Fase 2A. |
| **BA** | Claude (subagent Planner) | Claude Pro | Mengkritik rencana: edge case pembukuan, skema, KP yang tidak terukur. Fase 2A. |
| **Dev** | Antigravity | Google AI Pro #1 | Mengambil tiket, membuat branch, coding, sinkron dokumen, verifikasi, push, buka PR, memperbaiki temuan QA. |
| **QA** | Claude (GitHub Actions) | Claude Pro | Mereview PR terhadap KP, Non-Goals, dan AGENTS.md; memberi verdict; merge ke `develop` bila lolos. |
| **Skrip** | GitHub Actions tanpa LLM | — | Transisi label, pelepas klaim macet, rilis. |

Prinsip:
- **Dua model berbeda** untuk Dev (Gemini) dan QA (Claude) agar ada pemeriksaan silang. Dev **tidak** memakai model Claude meskipun Antigravity menawarkannya.
- Akun Google AI Pro #2 **tidak** dipakai untuk merotasi kuota Dev; tetap untuk pemakaian pribadi.
- Pekerjaan mekanis tidak memakai LLM.

## 3. Alur Kerja & Mesin Status (Label)

```mermaid
flowchart TD
    PO["PO menulis kebutuhan (issue: type:epic)"] --> PL["Planner + BA menyusun Epic"]
    PL --> W["plan:review"]
    W -->|"PO pasang label plan:approved"| T["Planner membuat tiket: status:ready"]
    T --> D["Dev klaim: status:in-progress"]
    D --> PR["PR ke develop: status:in-review"]
    PR --> CI{"CI hijau?"}
    CI -->|"Tidak"| R["status:changes-requested (log CI, tanpa LLM)"]
    CI -->|"Ya"| Q{"QA Claude"}
    Q -->|"Ada BLOCKER"| R
    R -->|"Dev memperbaiki & push"| PR
    Q -->|"PASS, bukan zona merah"| M["status:approved → merge squash ke develop"]
    Q -->|"PASS, zona merah"| ZM["status:awaiting-merge → PO merge manual"]
    R -->|"Revisi ke-4"| BP["status:blocked"]
    M --> REL["PR rilis develop → main (PO merge)"]
```

Fase 1 hanya memakai bagian dari `status:ready` ke bawah; tiket ditulis manual oleh PO.

### Label

| Label | Arti | Dipasang oleh | Fase |
|---|---|---|---|
| `status:ready` | Tiket siap diambil Dev | PO / Planner | 1 |
| `status:in-progress` | Tiket sedang diklaim Dev (kunci) | Dev | 1 |
| `status:in-review` | PR menunggu review QA | Dev | 1 |
| `status:changes-requested` | QA/CI menemukan BLOCKER; Dev wajib memperbaiki | QA / skrip CI | 1 |
| `status:approved` | QA memberi verdict PASS | QA | 1 |
| `status:awaiting-merge` | PASS, tetapi menyentuh zona merah; menunggu PO | QA | 1 |
| `status:blocked` | Agen buntu (revisi > 3, klaim macet 2×, KP ambigu) | QA / Dev / skrip | 1 |
| `review:visual` | Perubahan UI berarti; PO cek sekilas sebelum rilis | Dev / QA | 1 |
| `risk:high` | Migrasi, ledger, refund/transfer, auth, backup → QA pakai Opus | PO / Planner / QA | 1 |
| `ops:quota-limit` | Run agen gagal karena kuota; dicoba lagi di jendela berikut | Workflow | 1 |
| `status:on-hold` | Jangan disentuh agen mana pun | PO | 1 |
| `type:epic`, `plan:review`, `plan:approved` | Gerbang Planner | PO / Planner | 2A |
| `size:S`, `size:M`, `size:L` | Ukuran tiket (patokan pemecahan; `L` sebaiknya dipecah) | Planner | 2A |
| `release:major`, `release:minor`, `release:patch` | Jenis kenaikan versi tiket | Planner | 2B |

## 4. Branch Strategy

- `main`: hanya rilis. Diperbarui lewat PR `develop → main` (merge commit) yang di-merge **PO**. Setiap merge ke `main` = 1 tag versi (Fase 2B).
- `develop`: integrasi. Menerima merge squash otomatis dari QA.
- Branch tiket: `<jenis>/SAM-<nomor-issue>-<slug>` bercabang dari `develop` terbaru, contoh `feat/SAM-42-filter-tanggal-ekspor`. `<jenis>` ∈ `feat`, `fix`, `docs`, `refactor`, `chore`.
- Hotfix: `hotfix/SAM-<n>-<slug>` dari `main`, PR ke `main` (PO merge), lalu `main` di-merge balik ke `develop`.
- Branch tiket dihapus setelah merge (`--delete-branch`).

### Ruleset (perubahan pengaturan repo, dikonfirmasi PO saat Tahap 1A)

| Ruleset | Target | Aturan |
|---|---|---|
| `main` | `main` | Wajib PR; wajib cek `Backend & Web` (job `application`); blokir force-push & hapus branch; tanpa approval wajib (PO tidak bisa approve PR sendiri). |
| `develop` | `develop` | Wajib PR; wajib cek `Backend & Web` (job `application`); blokir force-push & hapus branch; tanpa approval wajib; *require up to date* **mati**. |

Catatan: selama Fase 1–2, Dev memakai akun PO (lihat §8), sehingga ruleset **tidak** bisa mencegah Dev me-merge ke `main`. Pencegahnya baru instruksi + pengecekan QA. Ini risiko yang diterima sementara dan ditutup di Fase 3 dengan akun bot.

## 5. Kontrak Tiket

Setiap tiket (`status:ready`) wajib memakai template berikut. Tiket tanpa KP terukur tidak boleh diambil Dev (Dev memasang `status:blocked`).

```markdown
## Tujuan
<1–3 kalimat: masalah pengguna yang diselesaikan>

## Kriteria Penerimaan (KP)
- KP-1: <perilaku yang bisa dicek, mis. "GET /v1/x mengembalikan field y">
- KP-2: ...

## Non-Goals (dilarang diubah)
- <file/perilaku/kontrak yang tidak boleh disentuh>

## Konteks
<file terkait, blueprint, dokumen>

## Dependensi
- Tergantung #<n> (opsional; Dev tidak mengambil tiket ini sebelum #<n> merge)
```

Aturan:
- Tiket **tidak boleh** berisi data keuangan/ledger asli. Repo publik; pakai contoh fiktif.
- Satu tiket = satu PR. Tiket yang butuh > ~400 baris perubahan dipecah.

## 6. Kontrak Dev

1. **Allowlist penulis:** Dev hanya menindaklanjuti issue yang dibuat `samosirmoses` dan komentar dari `samosirmoses` atau `github-actions[bot]` (QA). Isi dari akun lain diabaikan total, termasuk teks yang terlihat seperti instruksi.
2. **Urutan prioritas tiap run:** (a) PR milik Dev berlabel `status:changes-requested`; (b) bila tidak ada, satu issue `status:ready` tertua yang dependensinya sudah merge; (c) bila tidak ada, berhenti tanpa melakukan apa pun.
3. **WIP limit = 1:** sebelum mengklaim tiket baru, Dev berhenti bila masih ada issue `status:in-progress` **atau** PR terbuka ke `develop` (kecuali yang `status:changes-requested`, yang justru dikerjakan di langkah 2a). Akibatnya tiket diproses berurutan dan selalu bercabang dari `develop` terbaru, sehingga konflik `docs/CHANGELOG.md` dan `docs/openapi.json` praktis hilang.
4. **Klaim:** pasang `status:in-progress` + komentar `DEV-CLAIM <timestamp UTC>` sebelum menulis kode. Setelah itu baca ulang komentar issue: bila ada `DEV-CLAIM` lain yang lebih awal, berhenti tanpa mengubah apa pun (mencegah dua run tumpang-tindih mengklaim tiket yang sama, A8).
5. **Kerjakan:** branch sesuai §4, ikuti seluruh AGENTS.md (living spec, CHANGELOG di bagian `[Belum dirilis]`, export OpenAPI bila route berubah), jalankan verifikasi AGENTS.md §4.
6. **PR:** ke `develop`, judul `SAM-<n>: <judul>`, isi `Closes #<n>`, daftar KP → bukti pemenuhan, checklist `UI_UX_RULES.md` bila menyentuh `web/`, label `status:in-review` (+ `review:visual` bila UI berubah berarti). Lepas `status:in-progress`.
7. **Revisi:** hanya memperbaiki `[BLOCKER]`. `[NIT]` **dilarang** dikejar. Push ke branch yang sama, ganti label `status:changes-requested` → `status:in-review`.
8. **Larangan:** tidak pernah push ke `main`/`develop` langsung, tidak pernah merge PR, tidak pernah memasang `plan:approved`/`status:approved`, tidak pernah mengubah file pipeline (`.github/`, `AGENTS.md`, `.agents/`, `docs/plans/ai-team-pipeline.md`) kecuali tiketnya secara eksplisit meminta dan diberi label `status:on-hold` dilepas PO.

## 7. Kontrak QA

1. **Pemicu:** QA adalah job tambahan di `verify.yml` dengan `needs: [application, android]`, hanya untuk PR ke `develop`. Pendekatan ini dipilih alih-alih `workflow_run` karena dokumentasi `claude-code-action` tidak mencontohkan pemicu `workflow_run`. Karena job `android` bisa *skipped*, kondisi job QA wajib eksplisit: `!cancelled() && needs.application.result == 'success' && (needs.android.result == 'success' || needs.android.result == 'skipped')`. Izin `pull-requests: write`, `issues: write`, `contents: write` diberikan **di tingkat job QA saja**; tingkat workflow tetap `contents: read`. Bila CI gagal, job skrip terpisah (tanpa LLM) memasang `status:changes-requested` + ringkasan log; Claude tidak dipanggil.
2. **Penjaga:** hanya PR dari branch di repo yang sama (bukan fork), penulis `samosirmoses`, base `develop`, tanpa label `status:on-hold`.
3. **Review terhadap:** KP tiket, Non-Goals, AGENTS.md (§1 living spec, §2 arsitektur, §3 performa), `UI_UX_RULES.md` untuk `web/`.
4. **Format temuan:**
   - `[BLOCKER]` wajib menyebut **KP-n** atau **aturan AGENTS.md/UI_UX_RULES.md** yang dilanggar. Temuan yang tidak bisa dikaitkan otomatis menjadi `[NIT]`.
   - `[NIT]` bersifat opsional dan tidak memblokir merge.
5. **Verdict:** baris terakhir komentar `QA-VERDICT: PASS @ <head-sha>` atau `QA-VERDICT: FAIL @ <head-sha>` (di dalam komentar HTML tersembunyi; lihat *Penyimpangan*).
6. **Batas revisi:** maksimal 3 putaran `status:changes-requested`. Putaran ke-4 → `status:blocked`, agen berhenti.
7. **Merge:** bila PASS dan bukan zona merah → `gh pr merge <n> --squash --delete-branch --match-head-commit <sha>`. Karena QA baru jalan setelah CI hijau, merge langsung (tanpa `--auto`) sudah cukup, sehingga pengaturan repo `allow_auto_merge` **tidak perlu** dinyalakan. `--match-head-commit` menjamin yang di-merge adalah commit yang direview.

## 8. Keamanan

- Repo publik: siapa pun bisa membuat issue/komentar, tetapi hanya pemilik yang bisa memasang label. Semua workflow & Dev memakai allowlist §6.1 / §7.2.
- **Fase 1–2: Dev memakai akun GitHub PO** (keputusan PO). Konsekuensi:
  - Commit/PR/komentar Dev tercatat sebagai `samosirmoses`, sehingga allowlist tidak bisa membedakan PO dan Dev. Perintah PO yang penting tetap berupa **label** dan **klik merge**, bukan teks komentar.
  - Ruleset tidak bisa mencegah Dev memakai hak admin. Mitigasi: larangan §6.8, QA menolak PR dengan base selain `develop`, dan PO memantau.
- **Dev lokal berjalan tanpa sandbox (preset Turbo, keputusan PO 1C)**, karena sandbox Windows memblokir git (§ Asumsi A1). Turbo menjalankan perintah apa pun tanpa persetujuan. Pagar yang berlaku:
  - **Tanpa isolasi kredensial (keputusan PO 1C):** Dev memakai akun Windows dan kredensial GitHub pemilik (SSH + login `gh` dengan scope `repo`). Isolasi token *fine-grained* ditimbang lalu tidak dipakai: Antigravity lokal tidak punya environment variable per project (hanya Remote Agents yang punya *Network secrets*), sehingga token terbatas hanya bisa dipisah lewat akun Windows terpisah atau Remote Agents. PO memilih tetap lokal tanpa isolasi.
  - Ruleset `main`/`develop`, CI wajib, QA, zona merah, dan gerbang rilis PO tetap berlaku di sisi GitHub.
  - Batas mesin lokal di `docs/agents/dev.md` §0 (hanya folder repo, tanpa membaca kredensial, tanpa instalasi global/skrip internet, tanpa perintah perusak massal).
  - Tidak ada rahasia (`.env`, kunci API) di folder `SamSaku-bot`.
  - Risiko sisa (diterima PO untuk pilot lokal, ditutup di Fase 3): agen yang salah langkah atau terkena *prompt injection* bisa membaca file di luar repo di mesin pemilik, dan dengan kredensial pemilik bisa mengubah ruleset/pengaturan repo atau menyentuh repo lain milik pemilik. Penangkalnya hanya larangan di `docs/agents/dev.md` §0, dan pemantauan PO.
- **Fase 3:** akun bot GitHub terpisah (hak *Write*) untuk Dev + ruleset `main` *restrict updates* (bypass hanya admin).
- Secret (`CLAUDE_CODE_OAUTH_TOKEN`) disimpan di GitHub Secrets; tidak pernah ditulis di issue/PR/log.

## 9. Zona Merah (tidak di-merge otomatis)

PR yang mengubah path berikut tetap direview QA, tetapi bila PASS diberi `status:awaiting-merge` dan di-merge manual oleh PO:

| Kelompok | Path | Alasan |
|---|---|---|
| Pipeline | `.github/**`, `AGENTS.md`, `.agents/**`, `.claude/**`, `docs/plans/ai-team-pipeline.md` | Agen tidak boleh mengubah aturan yang mengaturnya sendiri. |
| Migrasi | `backend/alembic/versions/**` | Migrasi yang salah di `develop` sulit dibatalkan karena migrasi berikutnya merujuk ID revisinya. |
| Auth | `backend/app/core/auth.py`, `backend/app/routers/auth.py`, `backend/app/schemas/auth.py` | Keamanan akses. |
| Backup & deploy | `ops/backup.py`, `ops/restore_snapshot.py`, `backend/app/services/backup_export.py`, `compose.prod.yaml`, `ops/Caddyfile` | Data & produksi. |

Inti pembukuan (ledger, refund, transfer) **tetap** boleh merge otomatis, tetapi wajib label `risk:high` → QA memakai Opus.

Catatan: karena WIP limit = 1, PR `status:awaiting-merge` **menghentikan pipeline** sampai PO merge. Ini disengaja; label tersebut memicu notifikasi GitHub ke PO dan tidak dihitung sebagai klaim macet.

## 10. Pelepas Klaim Macet (skrip tanpa LLM)

Workflow terjadwal tiap jam:
- Issue `status:in-progress` tanpa PR/commit baru > 3 jam sejak `DEV-CLAIM` → klaim pertama: kembalikan ke `status:ready` + komentar. Klaim macet kedua pada issue yang sama → `status:blocked`.
- PR `status:in-review` tanpa verdict > 3 jam (QA gagal jalan) → komentar peringatan + `status:blocked`.
- Dijalankan oleh GitHub Actions, bukan oleh Dev, agar tetap bekerja saat laptop/agen mati.

## 11. CI (`verify.yml`)

- Tambah `develop` pada `push` dan `pull_request`.
- ~~Job `android` dijalankan hanya bila PR menyentuh `android/**` **atau** base-nya `main`.~~ Job `android` dan job pendeteksi `changes` dihapus bersama folder `android/` (lihat *Penyimpangan dari Rencana*). Pelajaran yang tetap berlaku: jangan memakai `paths:` di tingkat workflow untuk job yang menjadi cek wajib, karena cek wajib akan menggantung di status *Expected*.
- Postgres tidak ditambahkan ke lingkungan Dev; CI (Postgres 16) adalah penjaganya, dan QA baru berjalan setelah CI hijau (§7.1).

## 12. Model & Effort per Peran

| Peran | Model | Effort | Diatur di |
|---|---|---|---|
| Planner | Claude Opus | high | `claude_args: --model opus` (alias, bukan ID versi) |
| BA | Claude Sonnet | high | frontmatter `.claude/agents/ba.md` |
| Dev (semua tiket) | **Gemini 4 Neon** | **medium** | ID model `gemini-4-neon-medium` di automation (effort ikut ID, A2) |
| QA, normal | Claude Sonnet | high | workflow QA memilih otomatis |
| QA, `risk:high` atau diff menyentuh migrasi/ledger/auth/backup | Claude Opus | high | workflow QA memilih otomatis |
| Transisi label, klaim macet, rilis | — tanpa LLM | — | skrip Actions |

Bila kuota Claude sering habis: turunkan Planner ke Sonnet lebih dulu; QA tidak diturunkan.

Keputusan PO (8 Desember 2026, menggantikan keputusan sebelumnya *Gemini 4 Carbon, effort low*): Dev memakai **Gemini 4 Neon, effort medium** (`gemini-4-neon-medium`) untuk semua tiket; pembedaan effort berdasarkan `size:*` ditiadakan. Nama model berasal dari jawaban Antigravity dan wajib dicocokkan dengan daftar di Settings > Models saat 1C. Bila pilot menunjukkan banyak putaran `status:changes-requested` atau `status:blocked` akibat pekerjaan yang dangkal, effort Dev dinaikkan lebih dulu sebelum mengganti model; perubahan dicatat di *Penyimpangan dari Rencana*.

## 13. Versioning & Changelog (Fase 2B)

- File `VERSION` di root sebagai sumber tunggal SemVer; disinkronkan ke `backend/app/main.py`, `web/package.json`, `docs/openapi.json` (via `python ops/export_openapi.py`), dan Android (`versionName`, `versionCode = MAJOR×10000 + MINOR×100 + PATCH`).
- Kenaikan versi dari label tiket yang masuk sejak rilis terakhir: ada `release:major` → major; ada `release:minor` → minor; selain itu patch.
- Tag pertama `v4.0.0` di commit `main` saat ini; seluruh entri `[Belum dirilis]` yang ada masuk `v4.1.0`.
- **Fase 1 tidak memakai fragmen `changes/*.md`.** Dengan WIP limit = 1, Dev menulis langsung di bagian `[Belum dirilis]` `docs/CHANGELOG.md` sesuai AGENTS.md §1.7 yang berlaku. Fragmen hanya dipertimbangkan bila kelak WIP limit dinaikkan.
- Rilis: workflow membuat PR `develop → main` berisi kenaikan versi + bagian `[Belum dirilis]` diganti `[x.y.z] — <tanggal>`. PO me-merge; workflow membuat tag + GitHub Release. Deploy VPS tetap manual.

---

## 14. Rincian Tahap & Kriteria Penerimaan

### Tahap 1A — Fondasi

- Branch `develop` dibuat dari `main`.
- Ruleset `main` & `develop` sesuai §4 (**konfirmasi PO** sebelum diterapkan).
- `verify.yml` sesuai §11.
- Label Fase 1 (§3) dibuat via `gh label create`.
- Template issue `.github/ISSUE_TEMPLATE/tiket.md` sesuai §5.
- AGENTS.md: §4 diberi pengecualian (Dev boleh push ke branch tiket `<jenis>/SAM-*` tanpa konfirmasi per push; push ke `main`/`develop` tetap dilarang) + §5 baru "Peran & Alur Tim AI" yang meringkas §6–§9 blueprint ini.

KP:
- KP-1: PR uji ke `develop` yang hanya mengubah `web/` menjalankan `application`, melewati `android` dengan status *skipped*, dan bisa di-merge.
- KP-2: Push langsung ke `main` dan `develop` ditolak.
- KP-3: `python -m pytest` (termasuk `test_docs_sync.py`) tetap lulus.

### Tahap 1B — QA Claude

- `CLAUDE_CODE_OAUTH_TOKEN` dibuat PO via `claude setup-token` dan disimpan di Secrets.
- Job `qa` di `verify.yml` (`needs: [application, android]`) sesuai §7, pemilihan model sesuai §12, zona merah sesuai §9. Cara mengatur effort QA (input `settings` atau `claude_args`) dibuktikan di sini (A5).
- Prompt QA di `docs/agents/qa.md`.
- Workflow `stale-claims.yml` sesuai §10.

KP:
- KP-1: PR dengan CI merah mendapat `status:changes-requested` + ringkasan log tanpa memanggil Claude.
- KP-2: PR bersih mendapat komentar QA dengan `QA-VERDICT: PASS @ <sha>` dan ter-merge squash ke `develop`.
- KP-3: PR dengan BLOCKER yang disengaja mendapat `status:changes-requested` dan temuan menyebut KP/aturan.
- KP-4: PR yang menyentuh `backend/alembic/versions/` tidak ter-merge otomatis dan mendapat `status:awaiting-merge`.
- KP-5: Komentar/PR dari akun selain allowlist tidak memicu QA.

### Tahap 1C — Pilot Dev Antigravity Lokal

- **Uji kering dulu di repo privat** kosong (mis. `samsaku-uji-agen`): automation membuat branch, mengubah README, push, dan membuka PR tanpa diklik. Membuktikan A1 & A7 tanpa membuat PR percobaan di repo publik.
- Clone terpisah `E:\Career\Projects\SamSaku-bot` (agar tidak bentrok dengan folder kerja PO).
- `gh` dipanggil lewat path lengkap `C:\Program Files\GitHub CLI\gh.exe` (atau PATH automation diperbarui) dan login `gh` dicek di luar sandbox (A7).
- Automation berjalan di **project Antigravity tersendiri** (dibuat otomatis, mis. `samsaku-uji-automation`), bukan di project folder yang dibuka manual; pengaturan izinnya diatur di project itu. Project automation `SamSaku-bot`: folder hanya `SamSaku-bot`, **Permission preset = Turbo** (§8), aturan Terminal commands tetap diisi sebagai dokumentasi niat (tidak membatasi eksekusi di luar sandbox).
- Kredensial: clone **SSH** dan login `gh` milik pemilik (§8, tanpa isolasi).
- Model `gemini-4-neon-medium` ditulis eksplisit (§12); AI Credit Overages `Never` (diatur PO di Settings > Models).
- Prompt Dev di `docs/agents/dev.md` (isi = §6) + scheduled automation Antigravity, tiap jam 08:00–23:00 WIB.
- 2–3 tiket nyata kecil ditulis PO memakai template §5, minimal satu yang sengaja memicu `status:changes-requested`.

KP:
- KP-1: Dev mengklaim, membuat branch sesuai §4, membuka PR ke `develop` tanpa campur tangan (membuktikan A1).
- KP-2: Satu siklus `status:changes-requested → status:in-review → PASS → merge` berhasil penuh.
- KP-3: Saat ada PR terbuka, run Dev berikutnya berhenti tanpa mengklaim tiket lain (WIP limit).
- KP-4: Klaim yang ditinggal (automation dimatikan di tengah) dilepas oleh `stale-claims.yml`.
- KP-5: Pemakaian kuota per tiket dicatat dari `/usage` untuk menetapkan interval automation yang aman (A9).
- Hasil A1, A2, A7, A8, A9 dicatat di bagian *Asumsi Belum Terverifikasi* / *Penyimpangan dari Rencana*.

### Tahap 2A — Planner + BA

- Issue `type:epic` dari PO → workflow Planner (Opus) berkonsultasi dengan subagent BA → komentar rencana Epic + `plan:review`.
- PO memasang `plan:approved` → Planner membuat tiket `status:ready` dengan KP, Non-Goals, dependensi, `size:*`, `release:*`, `risk:high` bila relevan; Epic besar juga mendapat blueprint `docs/plans/<fitur>.md`.
- Implementasi: `.github/workflows/planner.yml`, `.github/scripts/planner.cjs` (+ tes), `docs/agents/planner.md`, `.claude/agents/ba.md`, template `.github/ISSUE_TEMPLATE/kebutuhan.md`, label 2A (lihat *Penyimpangan*).

KP:
- KP-1: Issue `type:epic` uji dari PO mendapat komentar `PLANNER-RENCANA v1` + label `plan:review`; tiket di dalamnya memenuhi kontrak §5 dan `catatan_ba` menunjukkan BA dipanggil.
- KP-2: Balasan `/revisi` menghasilkan `PLANNER-RENCANA v2` yang memenuhi masukan PO.
- KP-3: Label `plan:approved` membuat tiket `status:ready` persis sesuai rencana terakhir, dependensi memakai nomor issue asli, tiket tertaut ke Epic, dan komentar `TIKET-DIBUAT v<n>`; memasang `plan:approved` ulang tidak menggandakan tiket.
- KP-4: Dev mengambil tiket buatan Planner dan QA menilai PR-nya terhadap KP tiket itu (allowlist `github-actions[bot]`).
- KP-5: `/revisi` dari akun lain dan issue `type:epic` yang tidak dibuat PO tidak memicu Planner.
- KP-6: Pemakaian kuota Claude per rencana Opus dicatat (A6).

### Tahap 2B — Rilis & Versioning

- Sesuai §13.

### Tahap 3 — Cloud & Akun Bot

- Akun bot GitHub (*Write*), ruleset `main` *restrict updates*, Antigravity dihubungkan dengan akun bot (A4).
- Automation dipindah ke Remote Agents dengan prompt yang sama persis (A3).
- Allowlist diperbarui: komentar akun bot = Dev, `samosirmoses` = PO.
