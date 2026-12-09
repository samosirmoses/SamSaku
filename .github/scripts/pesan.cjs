// AI team pipeline: renders the comments that the QA and CI scripts in
// .github/workflows/verify.yml post on pull requests. Pure functions (no LLM, no
// GitHub calls) so the layout and the BLOCKER rules can be unit-tested.
//
// Layout for every comment, so the PO can read it top-down:
//   1. one heading that states the outcome,
//   2. a "Langkah Anda" quote that says whether the PO must act,
//   3. details (table, numbered findings), optional parts folded in <details>,
//   4. machine markers hidden in an HTML comment. Scripts read them from the raw
//      body with line-anchored regexes, so each marker stays on its own line.
'use strict';

// Agent text is shown as Markdown: escape `<` outside code spans so text such as
// "<details>" or "<total>" cannot open HTML tags and break the comment layout.
const amankan = (s) => s.split(/(`[^`\n]*`)/).map((b, i) => (i % 2 ? b : b.replace(/</g, '&lt;'))).join('');
const teks = (v) => (typeof v === 'string' ? amankan(v.trim()) : '');
const daftar = (v) => (Array.isArray(v) ? v.map(teks).filter(Boolean) : []);
const sel = (v) => teks(String(v ?? '')).replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|');
const pendek = (sha) => String(sha || '').slice(0, 7);

/** Hidden machine markers; each line stays line-anchored for `^...` regexes with the m flag. */
const penanda = (...baris) => `<!--\n${baris.join('\n')}\n-->`;

const langkah = (isi) => `> **Langkah Anda:** ${isi}`;

const kaki = ({ model, headSha, runUrl }) =>
  `<sub>${model ? `Claude ${model} · ` : ''}commit \`${pendek(headSha)}\` · [log run](${runUrl})</sub>`;

const susun = (bagian) => bagian.filter(Boolean).join('\n\n');

// Contract (AGENTS.md §5): a BLOCKER must cite KP-n, Non-Goals, or a governing doc; otherwise it becomes a NIT.
const RUJUKAN_SAH = /(KP-\d+|Non-Goals|AGENTS\.md|UI_UX_RULES\.md|SPEC\.md)/i;

/** Applies the BLOCKER contract and splits the findings. */
function pilahTemuan(temuan) {
  const semua = (Array.isArray(temuan) ? temuan : []).map((t) =>
    t && t.jenis === 'BLOCKER' && !RUJUKAN_SAH.test(t.rujukan || '') ? { ...t, jenis: 'NIT', diturunkan: true } : t);
  return {
    blocker: semua.filter((t) => t && t.jenis === 'BLOCKER'),
    nit: semua.filter((t) => t && t.jenis === 'NIT'),
  };
}

function barisTemuan(t, i) {
  // Older structured outputs only had `uraian`; show it as the problem.
  const masalah = teks(t.masalah) || teks(t.uraian);
  const perbaikan = teks(t.perbaikan);
  return [
    // `lokasi` is rendered inside a code span, where escaping would show literally.
    `**${i + 1}. \`${String(t.lokasi || '').trim().replace(/`/g, "'") || '-'}\`** · _${teks(t.rujukan) || 'tanpa rujukan'}_`,
    `- **Masalah:** ${masalah || '-'}`,
    perbaikan ? `- **Perbaikan:** ${perbaikan}` : '',
    t.diturunkan ? '- _Diturunkan dari BLOCKER karena rujukannya tidak sah._' : '',
  ].filter(Boolean).join('\n');
}

const STATUS_KP = {
  terpenuhi: '✅ Terpenuhi',
  sebagian: '⚠️ Sebagian',
  tidak: '❌ Belum',
  'tidak-dicek': '❔ Tidak dicek',
};

function barisKp(kp, adaTiket) {
  if (!adaTiket) return '| Kriteria penerimaan (KP) | — PR tanpa tiket |';
  const isi = Array.isArray(kp) ? kp : [];
  if (!isi.length) return '| Kriteria penerimaan (KP) | ❔ Tidak dirinci |';
  const ok = isi.filter((k) => k && k.status === 'terpenuhi').length;
  const ikon = ok === isi.length ? '✅' : isi.some((k) => k && k.status === 'tidak') ? '❌' : '⚠️';
  return `| Kriteria penerimaan (KP) | ${ikon} ${ok} dari ${isi.length} terpenuhi |`;
}

const NON_GOALS = { aman: '✅ Aman', dilanggar: '❌ Dilanggar', 'tidak-ada': '— Tiket tanpa Non-Goals' };
const DOKUMEN = { lengkap: '✅ Lengkap', kurang: '❌ Kurang', 'tidak-perlu': '— Tidak perlu' };

/**
 * QA review comment. `hasil` is Claude's structured output (docs/agents/qa.md).
 * Returns { body, lulus, blocked }.
 */
function komentarQa(hasil, { model, headSha, runUrl, zonaMerah, fileZonaMerah = [], gagal = 0, adaTiket }) {
  const { blocker, nit } = pilahTemuan(hasil.temuan);
  const lulus = blocker.length === 0;
  const blocked = !lulus && gagal >= 3;
  const visual = hasil.review_visual === true;
  const cekPo = daftar(hasil.cek_po);

  let judul;
  let aksi;
  if (blocked) {
    judul = `## 🛑 QA: butuh keputusan Anda — ${blocker.length} blocker, batas revisi habis`;
    aksi = 'Dev sudah 3 kali revisi (`status:blocked`). Baca blocker di bawah, lalu putuskan: perjelas tiket, perbaiki sendiri, atau tutup PR.';
  } else if (!lulus) {
    judul = `## ❌ QA: perlu perbaikan — ${blocker.length} blocker`;
    aksi = `Tidak ada. Dev memperbaiki blocker (putaran revisi ${gagal + 1} dari 3).`;
  } else if (zonaMerah) {
    judul = '## ✅ QA lolos — menunggu merge Anda';
    const file = fileZonaMerah.length ? ` (${fileZonaMerah.map((f) => `\`${f}\``).join(', ')})` : '';
    aksi = `PR menyentuh zona merah${file}. Periksa diff, lalu merge manual ke \`develop\`.`;
  } else {
    judul = '## ✅ QA lolos — di-merge otomatis ke `develop`';
    aksi = cekPo.length || visual ? 'Cek tampilan di bawah sebelum rilis berikutnya.' : 'Tidak ada.';
  }

  const tabel = [
    '| Pemeriksaan | Hasil |',
    '|---|---|',
    barisKp(hasil.kp, adaTiket),
    adaTiket && NON_GOALS[hasil.non_goals] ? `| Non-Goals | ${NON_GOALS[hasil.non_goals]} |` : '',
    DOKUMEN[hasil.dokumen] ? `| Dokumen wajib (AGENTS.md §1) | ${DOKUMEN[hasil.dokumen]} |` : '',
    `| Zona merah | ${zonaMerah ? '⚠️ Ya — merge manual PO' : 'Tidak'} |`,
    `| Cek visual | ${visual ? '👀 Perlu (`review:visual`)' : 'Tidak perlu'} |`,
  ].filter(Boolean).join('\n');

  const kp = Array.isArray(hasil.kp) ? hasil.kp.filter(Boolean) : [];
  const kpBelum = kp.some((k) => k.status !== 'terpenuhi');
  const rincianKp = adaTiket && kp.length ? [
    `<details${kpBelum ? ' open' : ''}><summary>Rincian KP (${kp.length})</summary>`,
    '',
    '| KP | Status | Catatan |',
    '|---|---|---|',
    ...kp.map((k) => `| ${sel(k.id)} | ${STATUS_KP[k.status] || sel(k.status)} | ${sel(k.catatan) || '-'} |`),
    '',
    '</details>',
  ].join('\n') : '';

  const tidakDicek = daftar(hasil.tidak_dicek);
  const body = susun([
    judul,
    langkah(aksi),
    teks(hasil.ringkasan) ? `**Isi PR:** ${teks(hasil.ringkasan)}` : '',
    tabel,
    rincianKp,
    cekPo.length ? `### 👀 Perlu Anda cek\n${cekPo.map((c) => `- ${c}`).join('\n')}` : '',
    blocker.length ? `### Blocker (wajib diperbaiki)\n\n${blocker.map(barisTemuan).join('\n\n')}` : '',
    nit.length ? `<details><summary>${nit.length} saran opsional (NIT) — tidak dikejar Dev</summary>\n\n${nit.map(barisTemuan).join('\n\n')}\n\n</details>` : '',
    tidakDicek.length ? `<details><summary>Tidak diverifikasi QA (${tidakDicek.length})</summary>\n\n${tidakDicek.map((c) => `- ${c}`).join('\n')}\n\n</details>` : '',
    kaki({ model, headSha, runUrl }),
    penanda(`QA-VERDICT: ${lulus ? 'PASS' : 'FAIL'} @ ${headSha}`),
  ]);
  return { body, lulus, blocked };
}

/** Deterministic rejection when a SAM-<n> branch does not link its ticket (no LLM). */
function komentarKontrakPr(masalah, { headSha, runUrl, gagal = 0 }) {
  const blocked = gagal >= 3;
  return {
    blocked,
    body: susun([
      blocked ? '## 🛑 QA: butuh keputusan Anda — tiket PR tidak tertaut' : '## ❌ QA: perlu perbaikan — tiket PR tidak tertaut',
      langkah(blocked
        ? 'Batas 3 putaran revisi habis (`status:blocked`). Perbaiki deskripsi PR atau tutup PR.'
        : `Tidak ada. Dev memperbaiki deskripsi PR (putaran revisi ${gagal + 1} dari 3). Claude QA tidak dipanggil.`),
      `### Blocker (wajib diperbaiki)\n\n${barisTemuan({ lokasi: 'Deskripsi PR', rujukan: 'AGENTS.md §5', masalah }, 0)}`,
      kaki({ headSha, runUrl }),
      penanda(`QA-VERDICT: FAIL @ ${headSha}`),
    ]),
  };
}

function komentarQaError({ headSha, runUrl }) {
  return susun([
    '## ⚠️ QA tidak berjalan',
    langkah(`Kemungkinan kuota Claude habis atau run gagal. Setelah kuota pulih, buka [run ini](${runUrl}) → **Re-run failed jobs**, atau lepas lalu pasang ulang label \`status:in-review\`.`),
    kaki({ headSha, runUrl }),
    penanda(`QA-ERROR @ ${headSha}`),
  ]);
}

const HASIL_JOB = { success: '✅ Lulus', failure: '❌ Gagal', skipped: '⏭️ Dilewati', cancelled: '⏹️ Dibatalkan' };

/** `jobs`: [{ nama, hasil }] with GitHub job results (success/failure/skipped/cancelled). */
function komentarCiGagal(jobs, { headSha, runUrl, runId, gagal = 0 }) {
  const blocked = gagal >= 3;
  const tabel = ['| Job | Hasil |', '|---|---|', ...jobs.map((j) => `| ${sel(j.nama)} | ${HASIL_JOB[j.hasil] || sel(j.hasil)} |`)].join('\n');
  return {
    blocked,
    body: susun([
      blocked ? '## 🛑 CI gagal — butuh keputusan Anda' : '## ❌ CI gagal — Dev perlu memperbaiki',
      langkah(blocked
        ? 'Batas 3 putaran revisi habis (`status:blocked`). Baca log, lalu putuskan: perjelas tiket, perbaiki sendiri, atau tutup PR.'
        : `Tidak ada. Dev memperbaiki lalu push ulang (putaran revisi ${gagal + 1} dari 3). QA belum dijalankan.`),
      tabel,
      `**Log:** [buka run](${runUrl}) · \`gh run view ${runId} --log-failed\``,
      kaki({ headSha, runUrl }),
      penanda(`CI-GAGAL @ ${headSha}`),
    ]),
  };
}

module.exports = {
  RUJUKAN_SAH, penanda, langkah, pilahTemuan,
  komentarQa, komentarKontrakPr, komentarQaError, komentarCiGagal,
};
