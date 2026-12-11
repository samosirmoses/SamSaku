// AI team pipeline Tahap 2B (docs/plans/ai-team-pipeline.md §13): pure helpers for
// .github/workflows/release.yml. No GitHub calls here, so the version-bump rule and
// the PR texts can be unit-tested.
'use strict';

const LEVEL = ['patch', 'minor', 'major'];
const PILIHAN = ['auto', ...LEVEL];
// GitHub refuses PR bodies over 65536 characters; release notes go in full to the
// GitHub Release, the PR only needs enough to review.
const BATAS_CATATAN = 50000;

/** Ticket numbers a PR body links with `Closes #n` (also Fixes/Resolves). */
function tiketDariBody(body) {
  const nomor = new Set();
  for (const m of String(body || '').matchAll(/\b(?:closes|fixes|resolves):?\s+#(\d+)/gi)) nomor.add(Number(m[1]));
  return [...nomor];
}

/** Highest `release:*` level among the labels of one ticket, or null. */
function levelDariLabel(labels) {
  let terbaik = -1;
  for (const label of labels || []) {
    const nama = typeof label === 'string' ? label : label && label.name;
    const i = LEVEL.indexOf(String(nama || '').replace(/^release:/, ''));
    if (String(nama || '').startsWith('release:') && i > terbaik) terbaik = i;
  }
  return terbaik < 0 ? null : LEVEL[terbaik];
}

/**
 * pilihan: workflow input (auto|patch|minor|major).
 * tiket: [{ nomor, labels }] for tickets merged into develop since the last release.
 * Rule §13: any release:major → major; any release:minor → minor; otherwise patch.
 */
function tentukanLevel(pilihan, tiket) {
  if (!PILIHAN.includes(pilihan)) throw new Error(`Pilihan level tidak dikenal: ${pilihan}`);
  if (pilihan !== 'auto') return { level: pilihan, alasan: `dipilih manual oleh PO (\`${pilihan}\`)` };
  let terbaik = 0;
  const bukti = [];
  for (const t of tiket || []) {
    const level = levelDariLabel(t.labels);
    if (!level) continue;
    bukti.push(`#${t.nomor} \`release:${level}\``);
    terbaik = Math.max(terbaik, LEVEL.indexOf(level));
  }
  const level = LEVEL[terbaik];
  const alasan = bukti.length
    ? `otomatis dari label tiket: ${bukti.join(', ')}`
    : 'otomatis: tidak ada tiket berlabel `release:*`, jadi `patch`';
  return { level, alasan };
}

function potong(catatan) {
  const isi = String(catatan || '').trim();
  if (isi.length <= BATAS_CATATAN) return isi;
  return `${isi.slice(0, BATAS_CATATAN)}\n\n…(dipotong; isi lengkap ada di \`docs/CHANGELOG.md\` dan GitHub Release)`;
}

function bodyPrRilis({ versi, versiLama, level, alasan, prs, catatan }) {
  const daftarPr = (prs || []).length ? prs.map((n) => `#${n}`).join(', ') : '—';
  return [
    `## ✅ Rilis v${versi} siap di-merge ke \`main\``,
    '',
    '> **Langkah Anda**',
    '> 1. PR ini dibuat bot, jadi CI-nya menunggu persetujuan: klik **Approve and run workflows** di bagian bawah PR, lalu tunggu cek **Backend & Web** dan **Android Build** hijau.',
    '> 2. Merge dengan **Create a merge commit** (jangan *Squash*/*Rebase*, agar riwayat `main` dan `develop` tetap satu garis).',
    '> 3. Setelah merge, workflow membuat tag + GitHub Release dan PR balik `main → develop`; merge PR balik itu juga.',
    '> 4. Deploy ke VPS tetap manual (`docs/VPS_DEPLOYMENT.md`).',
    '',
    '| | |',
    '|---|---|',
    `| Versi | \`${versiLama}\` → **\`${versi}\`** (${level}) |`,
    `| Dasar kenaikan | ${alasan} |`,
    `| PR sejak rilis terakhir | ${daftarPr} |`,
    '',
    '<details><summary>Catatan rilis (CHANGELOG)</summary>',
    '',
    potong(catatan),
    '',
    '</details>',
    '',
    `<!-- RILIS v${versi} -->`,
  ].join('\n');
}

function bodyPrBalik(versi) {
  return [
    `## 🔁 Sinkronkan rilis v${versi} kembali ke \`develop\``,
    '',
    '> **Langkah Anda**',
    '> 1. Klik **Approve and run workflows** di bagian bawah PR (PR buatan bot), lalu tunggu cek hijau.',
    '> 2. Merge dengan **Create a merge commit**. Sebelum PR ini di-merge, tombol Release berikutnya akan ditolak.',
    '> 3. Bila konflik di `docs/CHANGELOG.md` (ada entri baru masuk `develop` selama rilis): pertahankan bagian',
    `>    \`[${versi}]\` dari \`main\` dan letakkan entri \`[Belum dirilis]\` baru di atasnya.`,
    '',
    `PR ini membawa commit versi (\`VERSION\` = \`${versi}\`) dan CHANGELOG yang sudah dikompilasi dari \`main\` ke \`develop\`.`,
    '',
    `<!-- RILIS-BALIK v${versi} -->`,
  ].join('\n');
}

/** The merged PR into main is a release only if its branch name matches VERSION. */
function cekBranchRilis(headRef, versi) {
  return headRef === `release/v${versi}`;
}

module.exports = {
  LEVEL, PILIHAN, BATAS_CATATAN,
  tiketDariBody, levelDariLabel, tentukanLevel, bodyPrRilis, bodyPrBalik, cekBranchRilis,
};
