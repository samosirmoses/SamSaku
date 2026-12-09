// AI team pipeline Tahap 2A (docs/plans/ai-team-pipeline.md): pure helpers for
// .github/workflows/planner.yml. No LLM and no GitHub calls here, so the rules
// (plan validation, ticket body, approval gate) can be unit-tested.
'use strict';

const OWNER = 'samosirmoses';
const BOT = 'github-actions[bot]';
const MAKS_TIKET = 10;
const PENANDA_RENCANA = 'PLANNER-RENCANA';
const PENANDA_DIBUAT = 'TIKET-DIBUAT';
const JSON_BUKA = '<!-- RENCANA-JSON';
const JSON_TUTUP = '-->';
const BATAS_KOMENTAR = 60000;

const teks = (v) => (typeof v === 'string' ? v.trim() : '');
const daftar = (v) => (Array.isArray(v) ? v.map(teks).filter(Boolean) : []);
// The Planner may number KPs itself; the script owns the numbering.
const tanpaNomorKp = (s) => s.replace(/^KP-\d+\s*[:.)-]\s*/i, '');

/** Returns a list of problems; an empty list means the plan can be shown to the PO. */
function validasi(rencana) {
  const salah = [];
  if (!rencana || typeof rencana !== 'object') return ['Hasil Planner bukan objek JSON.'];
  if (!teks(rencana.ringkasan)) salah.push('`ringkasan` kosong.');
  const tiket = Array.isArray(rencana.tiket) ? rencana.tiket : [];
  if (tiket.length === 0) salah.push('Rencana tidak berisi tiket.');
  if (tiket.length > MAKS_TIKET) salah.push(`Rencana berisi ${tiket.length} tiket; maksimal ${MAKS_TIKET}. Pecah kebutuhan menjadi beberapa issue.`);
  const terlihat = new Set();
  tiket.forEach((t, i) => {
    const id = teks(t && t.id);
    const label = id || `tiket ke-${i + 1}`;
    if (!/^T\d+$/.test(id)) salah.push(`${label}: id harus berbentuk T<angka>.`);
    else if (terlihat.has(id)) salah.push(`${id}: id dipakai lebih dari sekali.`);
    if (!teks(t && t.judul)) salah.push(`${label}: judul kosong.`);
    if (!teks(t && t.tujuan)) salah.push(`${label}: tujuan kosong.`);
    if (daftar(t && t.kp).length === 0) salah.push(`${label}: tidak punya KP.`);
    if (daftar(t && t.non_goals).length === 0) salah.push(`${label}: tidak punya Non-Goals.`);
    if (!['S', 'M', 'L'].includes(t && t.ukuran)) salah.push(`${label}: ukuran harus S, M, atau L.`);
    if (!['major', 'minor', 'patch'].includes(t && t.rilis)) salah.push(`${label}: rilis harus major, minor, atau patch.`);
    for (const d of daftar(t && t.dependensi)) {
      if (/^#\d+$/.test(d)) continue;
      // Dependencies may only point backwards, so tickets can be created in order.
      if (!/^T\d+$/.test(d) || !terlihat.has(d)) salah.push(`${label}: dependensi "${d}" harus #<nomor> atau id tiket sebelumnya.`);
    }
    if (/^T\d+$/.test(id)) terlihat.add(id);
  });
  return salah;
}

function rujukan(dep, peta) {
  if (/^#\d+$/.test(dep)) return dep;
  return peta && peta[dep] ? `#${peta[dep]}` : `${dep} (nomor diisi saat tiket dibuat)`;
}

/** Ticket body in the §5 contract format; `peta` maps T-ids to created issue numbers. */
function badanTiket(t, { epic, versi, peta }) {
  const kp = daftar(t.kp).map((k, i) => `- KP-${i + 1}: ${tanpaNomorKp(k)}`);
  const ng = daftar(t.non_goals).map((n) => `- ${n}`);
  const dep = daftar(t.dependensi).map((d) => `- Tergantung ${rujukan(d, peta)}`);
  return [
    '## Tujuan', '', teks(t.tujuan), '',
    '## Kriteria Penerimaan (KP)', '', ...kp, '',
    '## Non-Goals (dilarang diubah)', '', ...ng, '',
    '## Konteks', '', teks(t.konteks) || '-', '',
    `Bagian dari Epic #${epic} (rencana Planner v${versi}).`, '',
    '## Dependensi', '', ...(dep.length ? dep : ['- Tidak ada']), '',
  ].join('\n');
}

function labelTiket(t) {
  const label = ['status:ready', `size:${t.ukuran}`, `release:${t.rilis}`];
  if (t.sensitif === true) label.push('risk:high');
  return label;
}

const kodekan = (rencana) => Buffer.from(JSON.stringify(rencana), 'utf8').toString('base64');

/** Plan comment shown to the PO; the plan itself is stored base64 in a hidden HTML comment. */
const sel = (v) => teks(String(v ?? '')).replace(/\r?\n+/g, ' ').replace(/\|/g, '\|');
// Machine markers stay on their own line inside an HTML comment: hidden for the PO,
// still matched by the line-anchored regexes below.
const tersembunyi = (baris) => `<!--\n${baris}\n-->`;

/** Plan comment for the PO: decision first, then summary, tickets, and folded details. */
function komentarRencana(rencana, { epic, versi, waktu, runUrl }) {
  const tiket = rencana.tiket;
  const tabel = [
    '| | Judul | Ukuran | Rilis | Risiko | Bergantung pada |',
    '|---|---|---|---|---|---|',
    ...tiket.map((t) => `| **${t.id}** | ${sel(t.judul)} | ${t.ukuran} | ${t.rilis} | ${t.sensitif ? '⚠️ Tinggi' : '—'} | ${daftar(t.dependensi).join(', ') || '—'} |`),
  ].join('\n');
  const rinci = tiket.map((t) => `<details><summary><b>${t.id}</b> · ${teks(t.judul)} — KP, Non-Goals, konteks</summary>\n\n${badanTiket(t, { epic, versi, peta: null })}\n</details>`).join('\n');
  const pertanyaan = daftar(rencana.pertanyaan);
  const ba = daftar(rencana.catatan_ba);
  const bagian = (detail) => [
    `## 📋 Rencana Planner v${versi} — menunggu keputusan Anda`,
    [
      '> **Langkah Anda:**',
      '> - **Setuju** → pasang label `plan:approved`. Tiket dibuat persis seperti di bawah.',
      `> - **Ingin mengubah${pertanyaan.length ? ' / menjawab pertanyaan' : ''}** → balas komentar yang diawali \`/revisi\`, lalu tulis masukan Anda.`,
    ].join('\n'),
    pertanyaan.length ? `### ❓ Pertanyaan untuk Anda\n${pertanyaan.map((p, i) => `${i + 1}. ${p}`).join('\n')}${'\n\n'}_Tanpa jawaban, Planner memakai asumsi yang tertulis di tiket._` : '',
    `### Ringkasan\n${teks(rencana.ringkasan)}`,
    `### Tiket (${tiket.length})\n${tabel}`,
    detail,
    ba.length ? `<details><summary>Catatan BA (${ba.length})</summary>\n\n${ba.map((c) => `- ${c}`).join('\n')}\n\n</details>` : '',
    `<sub>[log run](${runUrl})</sub>`,
    `${JSON_BUKA}\n${kodekan(rencana)}\n${JSON_TUTUP}`,
    tersembunyi(`${PENANDA_RENCANA} v${versi} @ ${waktu}`),
  ].filter(Boolean).join('\n\n');
  const lengkap = bagian(rinci);
  return lengkap.length <= BATAS_KOMENTAR ? lengkap : bagian('_Rincian tiket tidak ditampilkan karena komentar terlalu panjang; tabel di atas tetap sesuai rencana._');
}

/** Confirmation after tickets are created; `dibuat` is [{ t, issue }] in plan order. */
function komentarTiketDibuat(dibuat, { versi, peta }) {
  const tabel = [
    '| Tiket | Judul | Ukuran | Bergantung pada |',
    '|---|---|---|---|',
    ...dibuat.map(({ t, issue }) => `| #${issue.number} | ${sel(t.judul)} | ${t.ukuran} | ${daftar(t.dependensi).map((d) => rujukan(d, peta)).join(', ') || '—'} |`),
  ].join('\n');
  return [
    `## ✅ ${dibuat.length} tiket dibuat dari rencana v${versi}`,
    '> **Langkah Anda:** tidak ada sekarang. Dev mengerjakan tiket satu per satu sesuai urutan dependensi. Tutup Epic ini setelah semua tiket selesai.',
    tabel,
    tersembunyi(`${PENANDA_DIBUAT} v${versi}`),
  ].join('\n\n');
}

const versiDari = (body) => {
  const m = new RegExp(`^${PENANDA_RENCANA} v(\\d+) @`, 'm').exec(body || '');
  return m ? Number(m[1]) : null;
};

function ambilRencana(body) {
  const awal = body.indexOf(JSON_BUKA);
  if (awal < 0) return null;
  const akhir = body.indexOf(JSON_TUTUP, awal + JSON_BUKA.length);
  if (akhir < 0) return null;
  try { return JSON.parse(Buffer.from(body.slice(awal + JSON_BUKA.length, akhir).trim(), 'base64').toString('utf8')); }
  catch { return null; }
}

/** Next plan version: one more than the highest PLANNER-RENCANA written by the bot. */
function versiBerikut(komentar) {
  const ada = komentar.filter((c) => c.user && c.user.login === BOT).map((c) => versiDari(c.body)).filter((v) => v !== null);
  return ada.length ? Math.max(...ada) + 1 : 1;
}

/**
 * Approval gate for the `plan:approved` label. Comments must be in creation order.
 * Returns { ok: true, rencana, versi } or { ok: false, alasan, sudahDibuat }.
 */
function rencanaDisetujui(komentar) {
  const bot = komentar.filter((c) => c.user && c.user.login === BOT);
  const terakhir = [...bot].reverse().find((c) => versiDari(c.body) !== null);
  if (!terakhir) return { ok: false, alasan: 'Belum ada rencana Planner pada issue ini.' };
  const versi = versiDari(terakhir.body);
  if (bot.some((c) => new RegExp(`^${PENANDA_DIBUAT} v${versi}\\b`, 'm').test(c.body))) {
    return { ok: false, sudahDibuat: true, alasan: `Tiket untuk rencana v${versi} sudah dibuat.` };
  }
  const sesudah = komentar.slice(komentar.indexOf(terakhir) + 1);
  if (sesudah.some((c) => c.user && c.user.login === OWNER && /^\/revisi\b/.test(teks(c.body)))) {
    return { ok: false, alasan: `Ada \`/revisi\` setelah rencana v${versi}; tunggu rencana baru, lalu pasang \`plan:approved\` lagi.` };
  }
  const rencana = ambilRencana(terakhir.body);
  if (!rencana) return { ok: false, alasan: `Data rencana v${versi} tidak terbaca.` };
  const salah = validasi(rencana);
  if (salah.length) return { ok: false, alasan: `Rencana v${versi} tidak valid: ${salah.join(' ')}` };
  return { ok: true, rencana, versi };
}

module.exports = {
  OWNER, BOT, PENANDA_RENCANA, PENANDA_DIBUAT, komentarTiketDibuat,
  validasi, badanTiket, labelTiket, komentarRencana, ambilRencana, versiBerikut, rencanaDisetujui,
};
