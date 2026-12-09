'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  adaPercakapanAktif,
  ekstrakDependensi,
  umpanBalikSiap,
  pilihPekerjaan,
  judulPercakapan,
  susunPromptDev,
} = require('./dev-trigger.cjs');

test('ekstrakDependensi hanya membaca bagian Dependensi dan mengabaikan komentar HTML maupun Epic di Konteks', () => {
  const body = [
    '## Tujuan',
    'Merapikan #10.',
    '## Konteks',
    'Bagian dari Epic #33 (rencana Planner v1).',
    '## Dependensi',
    '<!-- Opsional. Contoh: "Tergantung #12". -->',
    '- Tergantung #34',
    '- Tergantung #35 dan #34',
    '## Catatan Lain',
    'Lihat #99',
  ].join('\n');
  assert.deepEqual(ekstrakDependensi(body), [34, 35]);
  assert.deepEqual(ekstrakDependensi('## Dependensi\n- Tidak ada\n'), []);
});

test('umpanBalikSiap memvalidasi penulis, label status:changes-requested, dan kesesuaian SHA umpan balik bot', () => {
  const basePr = {
    number: 41,
    title: 'SAM-40: Tambah filter',
    author: { login: 'samosirmoses' },
    labels: [{ name: 'status:changes-requested' }],
    headRefOid: 'abc1234def',
    comments: [
      { author: { login: 'github-actions[bot]' }, body: '## Review QA\n\nQA-VERDICT: FAIL @ abc1234def' },
    ],
  };
  assert.equal(umpanBalikSiap(basePr), true);
  assert.equal(umpanBalikSiap({ ...basePr, labels: [{ name: 'status:changes-requested' }, { name: 'status:on-hold' }] }), false);
  assert.equal(umpanBalikSiap({ ...basePr, headRefOid: 'commitbaru99' }), false);
  assert.equal(umpanBalikSiap({ ...basePr, author: { login: 'orang-lain' } }), false);
});

test('pilihPekerjaan memprioritaskan revisi PR di atas tiket baru', () => {
  const hasil = pilihPekerjaan({
    prs: [{
      number: 38,
      title: 'SAM-35: Perbaiki tombol',
      createdAt: '2026-12-09T10:00:00Z',
      author: { login: 'samosirmoses' },
      labels: [{ name: 'status:changes-requested' }],
      headRefOid: 'deadbeef',
      comments: [{ author: { login: 'github-actions' }, body: 'CI-GAGAL @ deadbeef' }],
    }],
    inProgressIssues: [],
    readyIssues: [{
      number: 36,
      title: 'Tiket berikutnya',
      createdAt: '2026-12-09T09:00:00Z',
      author: { login: 'github-actions' },
      labels: [{ name: 'status:ready' }],
      body: '## Dependensi\n- Tidak ada',
    }],
    isIssueClosed: () => true,
  });
  assert.deepEqual(hasil, { aksi: 'jalankan', jenis: 'revisi', nomor: 38, judul: 'SAM-35: Perbaiki tombol' });
});

test('pilihPekerjaan menahan klaim baru saat WIP penuh (ada PR terbuka atau issue status:in-progress)', () => {
  const wipPr = pilihPekerjaan({
    prs: [{ number: 39, labels: [{ name: 'status:in-review' }], author: { login: 'samosirmoses' } }],
    inProgressIssues: [],
    readyIssues: [{ number: 40, author: { login: 'samosirmoses' }, labels: [{ name: 'status:ready' }], body: '' }],
    isIssueClosed: () => true,
  });
  assert.equal(wipPr.aksi, 'lewati');

  const wipIssue = pilihPekerjaan({
    prs: [],
    inProgressIssues: [{ number: 40 }],
    readyIssues: [{ number: 41, author: { login: 'samosirmoses' }, labels: [{ name: 'status:ready' }], body: '' }],
    isIssueClosed: () => true,
  });
  assert.equal(wipIssue.aksi, 'lewati');
});

test('pilihPekerjaan melewati tiket dari akun asing, tiket on-hold, dan tiket yang dependensinya masih terbuka', () => {
  const readyIssues = [
    {
      number: 50,
      title: 'Dari akun asing',
      createdAt: '2026-12-09T01:00:00Z',
      author: { login: 'penyerang' },
      labels: [{ name: 'status:ready' }],
      body: '## Dependensi\n- Tidak ada',
    },
    {
      number: 51,
      title: 'Masih menunggu #49',
      createdAt: '2026-12-09T02:00:00Z',
      author: { login: 'github-actions' },
      labels: [{ name: 'status:ready' }],
      body: '## Dependensi\n- Tergantung #49',
    },
    {
      number: 52,
      title: 'Sedang ditahan PO',
      createdAt: '2026-12-09T03:00:00Z',
      author: { login: 'samosirmoses' },
      labels: [{ name: 'status:ready' }, { name: 'status:on-hold' }],
      body: '## Dependensi\n- Tidak ada',
    },
    {
      number: 53,
      title: 'Dependensi #48 sudah selesai',
      createdAt: '2026-12-09T04:00:00Z',
      author: { login: 'app/github-actions' },
      labels: [{ name: 'status:ready' }],
      body: '## Dependensi\n- Tergantung #48',
    },
  ];
  const hasil = pilihPekerjaan({
    prs: [],
    inProgressIssues: [],
    readyIssues,
    isIssueClosed: (n) => n === 48,
  });
  assert.deepEqual(hasil, { aksi: 'jalankan', jenis: 'tiket', nomor: 53, judul: 'Dependensi #48 sudah selesai' });
  assert.equal(judulPercakapan(hasil), 'SAM-53: Dependensi #48 sudah selesai');
  assert.match(susunPromptDev('E:\\Career\\Projects\\SamSaku-bot'), /git stash push -u/);
});

test('ekstrakDependensi tidak berhenti di huruf "z" (JavaScript tidak punya jangkar \z)', () => {
  assert.deepEqual(ekstrakDependensi('## Konteks\nx\n\n## Dependensi\n\n- Menunggu zona baru, tergantung #51\n'), [51]);
  assert.deepEqual(ekstrakDependensi('## Dependensi\n- Tergantung #7 (zip)\n\n## Catatan\n- #99 bukan dependensi\n'), [7]);
});

test('adaPercakapanAktif bersifat fail-closed bila status sesi tidak bisa diverifikasi', async () => {
  const env = { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:1', ANTIGRAVITY_CSRF_TOKEN: 'uji' };
  const balas = (ok, data) => async () => ({ ok, status: ok ? 200 : 503, json: async () => data });
  await assert.rejects(adaPercakapanAktif({ env: {}, fetchFn: balas(true, {}) }), /tidak tersedia/);
  await assert.rejects(adaPercakapanAktif({ env, fetchFn: balas(false, {}) }), /HTTP 503/);
  await assert.rejects(adaPercakapanAktif({ env, fetchFn: async () => { throw new Error('ECONNREFUSED'); } }), /ECONNREFUSED/);
  const berjalan = { conversations: [{ id: 'a', state: { runState: 'RUN_STATE_DONE' } }, { id: 'b', state: { runState: 'RUN_STATE_RUNNING' } }] };
  assert.equal(await adaPercakapanAktif({ env, fetchFn: balas(true, berjalan) }), 'b');
  assert.equal(await adaPercakapanAktif({ env, fetchFn: balas(true, { conversations: [] }) }), null);
});
