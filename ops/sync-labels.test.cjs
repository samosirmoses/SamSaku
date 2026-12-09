'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LABELS, rencanakanSinkron } = require('./sync-labels.cjs');

test('daftar label mencakup 20 label unik ber-namespace profesional', () => {
  assert.equal(LABELS.length, 20);
  const namaBaru = new Set(LABELS.map((l) => l.name));
  const namaLama = new Set(LABELS.map((l) => l.oldName));
  assert.equal(namaBaru.size, 20);
  assert.equal(namaLama.size, 20);
  for (const l of LABELS) {
    assert.match(l.name, /^[a-z]+:[A-Za-z-]+$/);
    assert.match(l.color, /^[0-9A-F]{6}$/);
    assert.ok(l.description.length > 0 && l.description.length <= 100, l.name);
  }
});

test('rencanakanSinkron me-rename label lama, membuat yang belum ada, dan melewati yang sudah sinkron', () => {
  const sample = [
    LABELS.find((l) => l.name === 'status:ready'),
    LABELS.find((l) => l.name === 'status:in-review'),
    LABELS.find((l) => l.name === 'type:epic'),
    LABELS.find((l) => l.name === 'risk:high'),
  ];
  const existing = [
    { name: 'siap-dev', color: '0e8a16', description: 'lama' },
    { name: 'status:in-review', color: sample[1].color.toLowerCase(), description: sample[1].description },
    { name: 'type:epic', color: '000000', description: 'warna beda' },
    { name: 'sensitif', color: 'd93f0b', description: 'lama' },
    { name: 'risk:high', color: 'd93f0b', description: 'sudah ada keduanya' },
  ];
  const hasil = rencanakanSinkron(existing, sample);
  assert.equal(hasil[0].aksi, 'rename');
  assert.equal(hasil[0].dari, 'siap-dev');
  assert.equal(hasil[0].ke, 'status:ready');
  assert.equal(hasil[1].aksi, 'noop');
  assert.equal(hasil[2].aksi, 'update');
  assert.equal(hasil[3].aksi, 'migrate-duplicate');
});

test('rencanakanSinkron membuat label baru saat repo kosong', () => {
  const hasil = rencanakanSinkron([], LABELS.slice(0, 2));
  assert.deepEqual(hasil.map((h) => h.aksi), ['create', 'create']);
});
