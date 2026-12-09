'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('./pesan.cjs');

const SHA = 'abc1234def5678abc1234def5678abc1234def56';
const opsi = { model: 'sonnet', headSha: SHA, runUrl: 'https://example.invalid/run/1', zonaMerah: false, gagal: 0, adaTiket: true };
const hasil = (extra = {}) => ({
  verdict: 'PASS', ringkasan: 'Merapikan toolbar Kategori.', review_visual: false,
  kp: [{ id: 'KP-1', status: 'terpenuhi', catatan: 'state managing' }, { id: 'KP-2', status: 'terpenuhi', catatan: 'tes baru' }],
  non_goals: 'aman', dokumen: 'lengkap', cek_po: [], tidak_dicek: [], temuan: [], ...extra,
});
const blocker = (extra = {}) => ({ jenis: 'BLOCKER', rujukan: 'KP-2', lokasi: 'web/a.ts:3', masalah: 'Tes hilang.', perbaikan: 'Tambah tes.', ...extra });

// Readers that must keep working with the hidden markers.
const devTrigger = /^(?:CI-GAGAL|QA-VERDICT: FAIL) @ ([0-9a-f]{7,40})\b/m;
const hitungGagal = /^(QA-VERDICT: FAIL @|CI-GAGAL @)/m;

test('urutan bagian: judul, langkah Anda, lalu rincian; penanda di akhir tersembunyi', () => {
  const { body, lulus } = m.komentarQa(hasil(), opsi);
  assert.equal(lulus, true);
  const baris = body.split('\n');
  assert.match(baris[0], /^## ✅ QA lolos — di-merge otomatis/);
  assert.match(baris[2], /^> \*\*Langkah Anda:\*\* Tidak ada\./);
  assert.ok(body.trimEnd().endsWith(`<!--\nQA-VERDICT: PASS @ ${SHA}\n-->`));
  assert.ok(body.includes('| Kriteria penerimaan (KP) | ✅ 2 dari 2 terpenuhi |'));
});

test('FAIL: blocker bernomor dengan Masalah/Perbaikan, tetap terbaca pemicu Dev dan penghitung putaran', () => {
  const { body, lulus, blocked } = m.komentarQa(hasil({
    kp: [{ id: 'KP-1', status: 'terpenuhi', catatan: '' }, { id: 'KP-2', status: 'tidak', catatan: 'tes | hilang' }],
    temuan: [blocker()],
  }), { ...opsi, gagal: 1 });
  assert.equal(lulus, false);
  assert.equal(blocked, false);
  assert.match(body, /^## ❌ QA: perlu perbaikan — 1 blocker/);
  assert.ok(body.includes('putaran revisi 2 dari 3'));
  assert.ok(body.includes('**1. `web/a.ts:3`** · _KP-2_\n- **Masalah:** Tes hilang.\n- **Perbaikan:** Tambah tes.'));
  assert.ok(body.includes('<details open><summary>Rincian KP (2)</summary>'), 'rincian KP terbuka bila ada KP belum terpenuhi');
  assert.ok(body.includes('tes \\| hilang'), 'pipa di sel tabel di-escape');
  assert.equal(devTrigger.exec(body)[1], SHA);
  assert.ok(hitungGagal.test(body));
});

test('BLOCKER tanpa rujukan sah diturunkan menjadi NIT dan dilipat', () => {
  const { body, lulus } = m.komentarQa(hasil({ temuan: [blocker({ rujukan: 'selera' })] }), opsi);
  assert.equal(lulus, true);
  assert.ok(!body.includes('### Blocker'));
  assert.ok(body.includes('<details><summary>1 saran opsional (NIT) — tidak dikejar Dev</summary>'));
  assert.ok(body.includes('Diturunkan dari BLOCKER'));
});

test('batas revisi habis → butuh keputusan PO', () => {
  const { body, blocked } = m.komentarQa(hasil({ temuan: [blocker()] }), { ...opsi, gagal: 3 });
  assert.equal(blocked, true);
  assert.match(body, /^## 🛑 QA: butuh keputusan Anda/);
});

test('zona merah menyebut file dan meminta merge manual', () => {
  const { body } = m.komentarQa(hasil(), { ...opsi, zonaMerah: true, fileZonaMerah: ['.github/workflows/verify.yml'] });
  assert.match(body, /^## ✅ QA lolos — menunggu merge Anda/);
  assert.ok(body.includes('(`.github/workflows/verify.yml`)'));
  assert.ok(body.includes('| Zona merah | ⚠️ Ya — merge manual PO |'));
});

test('PR tanpa tiket dan output lama (uraian) tetap tampil', () => {
  const lama = { verdict: 'PASS', ringkasan: 'x', review_visual: true, temuan: [{ jenis: 'NIT', rujukan: 'AGENTS.md §1', lokasi: 'a.md', uraian: 'Urutan entri.' }] };
  const { body } = m.komentarQa(lama, { ...opsi, adaTiket: false });
  assert.ok(body.includes('| Kriteria penerimaan (KP) | — PR tanpa tiket |'));
  assert.ok(body.includes('- **Masalah:** Urutan entri.'));
  assert.ok(body.includes('👀 Perlu (`review:visual`)'));
  assert.ok(!body.includes('| Non-Goals |'), 'baris tanpa data tidak ditampilkan');
});

test('teks agen tidak bisa membuka tag HTML, kecuali di dalam code span', () => {
  const { body } = m.komentarQa(hasil({
    ringkasan: 'Membungkus panel dengan <details> dan `<summary>`.',
    kp: [{ id: 'KP-1', status: 'terpenuhi', catatan: 'Bulan ini <total> tampil' }],
    temuan: [blocker({ lokasi: 'web/<a>.tsx:1', masalah: 'Tag <b> tidak ditutup.' })],
  }), opsi);
  assert.ok(body.includes('**Isi PR:** Membungkus panel dengan &lt;details> dan `<summary>`.'));
  assert.ok(body.includes('| KP-1 | ✅ Terpenuhi | Bulan ini &lt;total> tampil |'));
  assert.ok(body.includes('**1. `web/<a>.tsx:1`**'), 'lokasi di code span tidak di-escape');
  assert.ok(body.includes('Tag &lt;b> tidak ditutup.'));
});

test('CI gagal: tabel nama job, langkah Anda, dan penanda', () => {
  const { body, blocked } = m.komentarCiGagal([
    { nama: 'Detect Changes', hasil: 'success' }, { nama: 'Backend & Web', hasil: 'failure' }, { nama: 'Android Build', hasil: 'skipped' },
  ], { headSha: SHA, runUrl: 'https://example.invalid/run/9', runId: 9, gagal: 0 });
  assert.equal(blocked, false);
  assert.match(body, /^## ❌ CI gagal — Dev perlu memperbaiki/);
  assert.ok(body.includes('| Backend & Web | ❌ Gagal |'));
  assert.ok(body.includes('| Android Build | ⏭️ Dilewati |'));
  assert.ok(body.includes('`gh run view 9 --log-failed`'));
  assert.equal(devTrigger.exec(body)[1], SHA);
  assert.ok(hitungGagal.test(body));
});

test('kontrak PR dan QA error memakai format yang sama', () => {
  const k = m.komentarKontrakPr('Wajib `Closes #5`.', { headSha: SHA, runUrl: 'u', gagal: 3 });
  assert.equal(k.blocked, true);
  assert.equal(devTrigger.exec(k.body)[1], SHA);
  const e = m.komentarQaError({ headSha: SHA, runUrl: 'u' });
  assert.match(e, /^## ⚠️ QA tidak berjalan/);
  assert.match(e, new RegExp(`^QA-ERROR @ ${SHA}$`, 'm'));
});
