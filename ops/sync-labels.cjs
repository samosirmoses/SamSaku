// Declarative synchronization & in-place migration for SamSaku AI team labels.
// Renaming existing labels via PATCH preserves label attachments on open/closed
// issues and PRs. Run with `--dry-run` to preview changes without writing.
'use strict';

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const DEFAULT_REPO = 'samosirmoses/SamSaku';

const LABELS = [
  { oldName: 'kebutuhan', name: 'type:epic', color: '5319E7', description: 'Kebutuhan produk dari PO untuk dipecah Planner & BA menjadi tiket' },
  { oldName: 'menunggu-persetujuan', name: 'plan:review', color: 'FBCA04', description: 'Rencana Epic dari Planner menunggu persetujuan atau /revisi PO' },
  { oldName: 'disetujui', name: 'plan:approved', color: '0E8A16', description: 'Rencana Epic disetujui PO; memicu pembuatan tiket status:ready' },
  { oldName: 'siap-dev', name: 'status:ready', color: '0E8A16', description: 'Tiket siap diambil oleh agen Dev' },
  { oldName: 'dev-dikerjakan', name: 'status:in-progress', color: '1D76DB', description: 'Tiket sedang diklaim dan dikerjakan oleh agen Dev' },
  { oldName: 'review-qa', name: 'status:in-review', color: 'FBCA04', description: 'PR menunggu verifikasi CI dan review agen QA' },
  { oldName: 'qa-revisi', name: 'status:changes-requested', color: 'D93F0B', description: 'CI gagal atau QA menemukan BLOCKER; menunggu perbaikan Dev' },
  { oldName: 'qa-lolos', name: 'status:approved', color: '0E8A16', description: 'PR dinyatakan PASS oleh agen QA' },
  { oldName: 'menunggu-merge-po', name: 'status:awaiting-merge', color: 'B60205', description: 'Lolos QA tetapi menyentuh zona merah; menunggu merge manual PO' },
  { oldName: 'butuh-po', name: 'status:blocked', color: 'B60205', description: 'Pipeline tertahan dan membutuhkan keputusan PO' },
  { oldName: 'hold', name: 'status:on-hold', color: '6E7781', description: 'Ditahan sementara oleh PO; tidak disentuh agen maupun klaim macet' },
  { oldName: 'kuota-habis', name: 'ops:quota-limit', color: 'E99695', description: 'Run agen gagal atau kosong karena batas kuota LLM' },
  { oldName: 'sensitif', name: 'risk:high', color: 'D93F0B', description: 'Menyentuh area berisiko tinggi (migrasi, ledger, auth, backup) -> QA Opus' },
  { oldName: 'butuh-cek-visual', name: 'review:visual', color: 'C5DEF5', description: 'Perubahan UI berarti; PO cek visual sebelum rilis' },
  { oldName: 'ukuran:S', name: 'size:S', color: 'BFDADC', description: 'Estimasi perubahan kecil (<= ~100 baris, satu area)' },
  { oldName: 'ukuran:M', name: 'size:M', color: 'BFDADC', description: 'Estimasi perubahan sedang (<= ~400 baris)' },
  { oldName: 'ukuran:L', name: 'size:L', color: 'F9D0C4', description: 'Estimasi perubahan besar (> ~400 baris; sebaiknya dipecah)' },
  { oldName: 'rilis:major', name: 'release:major', color: 'B60205', description: 'Perubahan merusak kompatibilitas (kenaikan versi MAJOR)' },
  { oldName: 'rilis:minor', name: 'release:minor', color: '1D76DB', description: 'Fitur baru yang terlihat pengguna (kenaikan versi MINOR)' },
  { oldName: 'rilis:patch', name: 'release:patch', color: '0E8A16', description: 'Perbaikan bug, dokumen, atau refaktor (kenaikan versi PATCH)' },
];

function temukanGh() {
  if (process.env.GH_EXE) return process.env.GH_EXE;
  const winPath = 'C:\\Program Files\\GitHub CLI\\gh.exe';
  if (process.platform === 'win32' && fs.existsSync(winPath)) return winPath;
  return 'gh';
}

function samaMetadata(labelAda, spec) {
  const warnaAda = String(labelAda.color || '').toUpperCase();
  const warnaTarget = String(spec.color || '').toUpperCase();
  const deskAda = String(labelAda.description || '').trim();
  const deskTarget = String(spec.description || '').trim();
  return warnaAda === warnaTarget && deskAda === deskTarget;
}

/**
 * Computes idempotent label migration operations from existing GitHub labels.
 * @param {Array<{name: string, color?: string, description?: string}>} existing
 */
function rencanakanSinkron(existing, daftarSpec = LABELS) {
  const peta = new Map(existing.map((l) => [l.name, l]));
  return daftarSpec.map((spec) => {
    const adaBaru = peta.get(spec.name);
    const adaLama = spec.oldName ? peta.get(spec.oldName) : null;
    if (adaLama && !adaBaru) {
      return { aksi: 'rename', dari: spec.oldName, ke: spec.name, color: spec.color, description: spec.description };
    }
    if (adaLama && adaBaru) {
      return { aksi: 'migrate-duplicate', dari: spec.oldName, ke: spec.name, color: spec.color, description: spec.description };
    }
    if (adaBaru) {
      return samaMetadata(adaBaru, spec)
        ? { aksi: 'noop', ke: spec.name }
        : { aksi: 'update', ke: spec.name, color: spec.color, description: spec.description };
    }
    return { aksi: 'create', ke: spec.name, color: spec.color, description: spec.description };
  });
}

function ghJson(ghExe, args) {
  const out = execFileSync(ghExe, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return out.trim() ? JSON.parse(out) : null;
}

function jalankanCli(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const idxRepo = argv.indexOf('--repo');
  const repo = idxRepo >= 0 && argv[idxRepo + 1] ? argv[idxRepo + 1] : (process.env.SAMSAKU_REPO || DEFAULT_REPO);
  const ghExe = temukanGh();

  const existing = ghJson(ghExe, ['api', `repos/${repo}/labels`, '--paginate']) || [];
  const rencana = rencanakanSinkron(existing);

  for (const item of rencana) {
    if (item.aksi === 'noop') {
      console.log(`[ok]      ${item.ke}`);
      continue;
    }
    if (item.aksi === 'rename') {
      console.log(`[rename]  ${item.dari} -> ${item.ke}`);
      if (!dryRun) {
        execFileSync(ghExe, [
          'api', '-X', 'PATCH', `repos/${repo}/labels/${encodeURIComponent(item.dari)}`,
          '-f', `new_name=${item.ke}`, '-f', `color=${item.color}`, '-f', `description=${item.description}`,
        ], { stdio: ['ignore', 'ignore', 'pipe'] });
      }
      continue;
    }
    if (item.aksi === 'create') {
      console.log(`[create]  ${item.ke}`);
      if (!dryRun) {
        execFileSync(ghExe, [
          'api', '-X', 'POST', `repos/${repo}/labels`,
          '-f', `name=${item.ke}`, '-f', `color=${item.color}`, '-f', `description=${item.description}`,
        ], { stdio: ['ignore', 'ignore', 'pipe'] });
      }
      continue;
    }
    if (item.aksi === 'update') {
      console.log(`[update]  ${item.ke}`);
      if (!dryRun) {
        execFileSync(ghExe, [
          'api', '-X', 'PATCH', `repos/${repo}/labels/${encodeURIComponent(item.ke)}`,
          '-f', `color=${item.color}`, '-f', `description=${item.description}`,
        ], { stdio: ['ignore', 'ignore', 'pipe'] });
      }
      continue;
    }
    if (item.aksi === 'migrate-duplicate') {
      console.log(`[merge]   ${item.dari} -> ${item.ke}`);
      if (!dryRun) {
        const issues = ghJson(ghExe, [
          'api', `repos/${repo}/issues?state=all&labels=${encodeURIComponent(item.dari)}&per_page=100`, '--paginate',
        ]) || [];
        for (const iss of issues) {
          execFileSync(ghExe, [
            'api', '-X', 'POST', `repos/${repo}/issues/${iss.number}/labels`,
            '-f', `labels[]=${item.ke}`,
          ], { stdio: ['ignore', 'ignore', 'pipe'] });
        }
        execFileSync(ghExe, [
          'api', '-X', 'PATCH', `repos/${repo}/labels/${encodeURIComponent(item.ke)}`,
          '-f', `color=${item.color}`, '-f', `description=${item.description}`,
        ], { stdio: ['ignore', 'ignore', 'pipe'] });
        execFileSync(ghExe, [
          'api', '-X', 'DELETE', `repos/${repo}/labels/${encodeURIComponent(item.dari)}`,
        ], { stdio: ['ignore', 'ignore', 'pipe'] });
      }
    }
  }
  console.log(dryRun ? 'Selesai (dry-run, tidak ada perubahan dikirim ke GitHub).' : 'Selesai menyinkronkan seluruh label pipeline.');
}

if (require.main === module) {
  jalankanCli();
}

module.exports = { LABELS, rencanakanSinkron };
