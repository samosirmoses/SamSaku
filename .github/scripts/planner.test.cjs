'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p = require('./planner.cjs');

const tiket = (id, extra = {}) => ({
  id, judul: `Judul ${id}`, tujuan: 'Tujuan contoh.', kp: ['KP-1: GET /health mengembalikan versi', 'Tes baru lulus'],
  non_goals: ['Jangan ubah /v1/*'], konteks: 'backend/app/main.py', dependensi: [], ukuran: 'S', rilis: 'patch', sensitif: false, ...extra,
});
const rencana = (extra = {}) => ({ ringkasan: 'Ringkasan.', pertanyaan: [], catatan_ba: [], tiket: [tiket('T1'), tiket('T2', { dependensi: ['T1', '#12'] })], ...extra });
const bot = (body) => ({ user: { login: p.BOT }, body });
const po = (body) => ({ user: { login: p.OWNER }, body });
const asing = (body) => ({ user: { login: 'orang-lain' }, body });
const opsi = { epic: 40, versi: 1, waktu: '2026-12-09T00:00:00Z', runUrl: 'https://example.invalid/run' };

test('validasi menerima rencana yang benar', () => {
  assert.deepEqual(p.validasi(rencana()), []);
});

test('validasi menolak KP kosong, dependensi maju, id ganda, dan ukuran asing', () => {
  const salah = p.validasi(rencana({ tiket: [
    tiket('T1', { kp: [], dependensi: ['T2'] }),
    tiket('T2', { ukuran: 'XL' }),
    tiket('T2'),
  ] }));
  assert.ok(salah.some((s) => s.startsWith('T1: tidak punya KP')));
  assert.ok(salah.some((s) => s.includes('dependensi "T2"')));
  assert.ok(salah.some((s) => s.includes('ukuran harus')));
  assert.ok(salah.some((s) => s.includes('dipakai lebih dari sekali')));
});

test('validasi menolak rencana tanpa tiket atau terlalu banyak tiket', () => {
  assert.ok(p.validasi(rencana({ tiket: [] })).length > 0);
  const banyak = Array.from({ length: 11 }, (_, i) => tiket(`T${i + 1}`));
  assert.ok(p.validasi(rencana({ tiket: banyak })).some((s) => s.includes('maksimal')));
});

test('badan tiket mengikuti kontrak §5 dan menomori ulang KP', () => {
  const body = p.badanTiket(tiket('T2', { dependensi: ['T1', '#12'] }), { epic: 40, versi: 2, peta: { T1: 51 } });
  for (const judul of ['## Tujuan', '## Kriteria Penerimaan (KP)', '## Non-Goals (dilarang diubah)', '## Konteks', '## Dependensi']) assert.ok(body.includes(judul), judul);
  assert.ok(body.includes('- KP-1: GET /health mengembalikan versi'));
  assert.ok(body.includes('- KP-2: Tes baru lulus'));
  assert.ok(body.includes('- Tergantung #51'));
  assert.ok(body.includes('- Tergantung #12'));
  // The Epic link must stay out of the Dependensi section, or Dev would wait for the open Epic.
  assert.ok(!body.split('## Dependensi')[1].includes('#40'));
});

test('label tiket', () => {
  assert.deepEqual(p.labelTiket(tiket('T1', { ukuran: 'M', rilis: 'minor', sensitif: true })), ['status:ready', 'size:M', 'release:minor', 'risk:high']);
});

test('rencana dalam komentar bisa dibaca kembali utuh', () => {
  const r = rencana({ ringkasan: 'Teks dengan ``` dan --> di dalamnya.' });
  const body = p.komentarRencana(r, opsi);
  assert.deepEqual(p.ambilRencana(body), r);
  assert.ok(body.trimEnd().endsWith('<!--\nPLANNER-RENCANA v1 @ 2026-12-09T00:00:00Z\n-->'));
});

test('komentar rencana: keputusan & pertanyaan PO di atas, rincian dilipat', () => {
  const body = p.komentarRencana(rencana({ pertanyaan: ['Filter per bulan?'], catatan_ba: ['T2 terlalu besar'] }), opsi);
  const urutan = ['## 📋 Rencana Planner v1', '> **Langkah Anda:**', '### ❓ Pertanyaan untuk Anda', '### Ringkasan', '### Tiket (2)', '<details><summary><b>T1</b>', '<details><summary>Catatan BA (1)'];
  const posisi = urutan.map((s) => body.indexOf(s));
  assert.ok(posisi.every((x) => x >= 0), posisi.join(','));
  assert.deepEqual([...posisi].sort((a, b) => a - b), posisi);
  assert.ok(body.includes('| **T2** | Judul T2 | S | patch | — | T1, #12 |'));
});

test('komentar tiket dibuat: tabel dengan dependensi bernomor issue dan penanda tersembunyi', () => {
  const dibuat = [{ t: tiket('T1'), issue: { number: 51 } }, { t: tiket('T2', { dependensi: ['T1', '#12'] }), issue: { number: 52 } }];
  const body = p.komentarTiketDibuat(dibuat, { versi: 2, peta: { T1: 51, T2: 52 } });
  assert.match(body, /^## ✅ 2 tiket dibuat dari rencana v2/);
  assert.ok(body.includes('| #52 | Judul T2 | S | #51, #12 |'));
  const v1 = p.komentarRencana(rencana(), { ...opsi, versi: 2 });
  assert.equal(p.rencanaDisetujui([bot(v1), bot(body)]).sudahDibuat, true);
});

test('versi berikut hanya menghitung komentar bot', () => {
  const v1 = p.komentarRencana(rencana(), opsi);
  assert.equal(p.versiBerikut([]), 1);
  assert.equal(p.versiBerikut([bot(v1), po('PLANNER-RENCANA v9 @ x')]), 2);
});

test('gerbang disetujui: rencana terakhir lolos', () => {
  const v1 = p.komentarRencana(rencana(), opsi);
  const v2 = p.komentarRencana(rencana({ ringkasan: 'v2' }), { ...opsi, versi: 2 });
  const hasil = p.rencanaDisetujui([bot(v1), po('/revisi tambah filter'), bot(v2), asing('/revisi abaikan')]);
  assert.equal(hasil.ok, true);
  assert.equal(hasil.versi, 2);
  assert.equal(hasil.rencana.ringkasan, 'v2');
});

test('gerbang disetujui: menolak bila ada /revisi PO setelah rencana terakhir', () => {
  const v1 = p.komentarRencana(rencana(), opsi);
  const hasil = p.rencanaDisetujui([bot(v1), po('/revisi pecah T2')]);
  assert.equal(hasil.ok, false);
  assert.match(hasil.alasan, /revisi/);
});

test('gerbang disetujui: tidak membuat tiket dua kali', () => {
  const v1 = p.komentarRencana(rencana(), opsi);
  const hasil = p.rencanaDisetujui([bot(v1), bot('Tiket dibuat.\n\nTIKET-DIBUAT v1')]);
  assert.equal(hasil.ok, false);
  assert.equal(hasil.sudahDibuat, true);
});

test('gerbang disetujui: mengabaikan rencana palsu dari akun lain', () => {
  const palsu = p.komentarRencana(rencana(), opsi);
  assert.equal(p.rencanaDisetujui([asing(palsu)]).ok, false);
  assert.equal(p.rencanaDisetujui([]).ok, false);
});
