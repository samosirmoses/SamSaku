'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('./rilis.cjs');

test('tiketDariBody: Closes/Fixes/Resolves, unik, tanpa nomor palsu', () => {
  assert.deepEqual(r.tiketDariBody('Closes #34\nfixes: #35\nResolves #34\nLihat #99'), [34, 35]);
  assert.deepEqual(r.tiketDariBody(null), []);
  assert.deepEqual(r.tiketDariBody('closes#12 disclosesss #3'), []);
});

test('levelDariLabel: ambil level tertinggi, abaikan label lain', () => {
  assert.equal(r.levelDariLabel([{ name: 'size:S' }, { name: 'release:patch' }]), 'patch');
  assert.equal(r.levelDariLabel(['release:minor', 'release:patch']), 'minor');
  assert.equal(r.levelDariLabel(['release:major', 'release:minor']), 'major');
  assert.equal(r.levelDariLabel(['size:L', 'patch']), null);
  assert.equal(r.levelDariLabel([]), null);
});

test('tentukanLevel auto: major > minor > patch, default patch', () => {
  const tiket = [
    { nomor: 34, labels: ['release:patch'] },
    { nomor: 35, labels: ['release:minor'] },
    { nomor: 36, labels: ['size:S'] },
  ];
  const hasil = r.tentukanLevel('auto', tiket);
  assert.equal(hasil.level, 'minor');
  assert.match(hasil.alasan, /#35 `release:minor`/);
  assert.doesNotMatch(hasil.alasan, /#36/);

  assert.equal(r.tentukanLevel('auto', [...tiket, { nomor: 40, labels: ['release:major'] }]).level, 'major');
  const kosong = r.tentukanLevel('auto', []);
  assert.equal(kosong.level, 'patch');
  assert.match(kosong.alasan, /tidak ada tiket/);
});

test('tentukanLevel manual mengalahkan label; pilihan asing ditolak', () => {
  const hasil = r.tentukanLevel('minor', [{ nomor: 1, labels: ['release:major'] }]);
  assert.equal(hasil.level, 'minor');
  assert.match(hasil.alasan, /manual/);
  assert.throws(() => r.tentukanLevel('huge', []), /tidak dikenal/);
});

test('bodyPrRilis: langkah PO, merge commit, versi, dan catatan dipotong bila panjang', () => {
  const body = r.bodyPrRilis({
    versi: '4.1.0', versiLama: '4.0.6', level: 'minor', alasan: 'dipilih manual', prs: [45, 47],
    catatan: '### Fitur A\n\n- a',
  });
  assert.match(body, /Rilis v4\.1\.0/);
  assert.match(body, /Create a merge commit/);
  assert.match(body, /Approve and run workflows/);
  assert.match(body, /`4\.0\.6` → \*\*`4\.1\.0`\*\* \(minor\)/);
  assert.match(body, /#45, #47/);
  assert.match(body, /### Fitur A/);
  assert.match(body, /<!-- RILIS v4\.1\.0 -->$/);

  const panjang = r.bodyPrRilis({ versi: '4.1.1', versiLama: '4.1.0', level: 'patch', alasan: 'x', prs: [], catatan: 'x'.repeat(r.BATAS_CATATAN + 10) });
  assert.ok(panjang.length < 65536);
  assert.match(panjang, /dipotong/);
});

test('bodyPrBalik & cekBranchRilis', () => {
  const body = r.bodyPrBalik('4.1.0');
  assert.match(body, /main` ke `develop`|kembali ke `develop`/);
  assert.match(body, /\[4\.1\.0\]/);
  assert.match(body, /Approve and run workflows/);
  assert.ok(r.cekBranchRilis('release/v4.1.0', '4.1.0'));
  assert.ok(!r.cekBranchRilis('release/v4.1.0', '4.1.1'));
  assert.ok(!r.cekBranchRilis('develop', '4.1.0'));
});
