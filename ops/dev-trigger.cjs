// Zero-LLM gatekeeper poller for the Antigravity `SamSaku Dev` automation.
// Polls GitHub via `gh` and checks local Antigravity `ConversationService` so an
// LLM session (`agentapi new-conversation`) is spawned ONLY when actionable
// Dev work exists (a `status:changes-requested` PR or an unblocked `status:ready`
// ticket) and WIP = 1 is clear. Costs 0 LLM tokens while idle.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const OWNER = 'samosirmoses';
const TRUSTED_AUTHORS = new Set(['samosirmoses', 'app/github-actions', 'github-actions', 'github-actions[bot]']);
const BOT_LOGINS = new Set(['app/github-actions', 'github-actions', 'github-actions[bot]']);
const DEFAULT_REPO = 'samosirmoses/SamSaku';
const DEFAULT_BOT_DIR = 'E:\\Career\\Projects\\SamSaku-bot';
const DEFAULT_MODEL = 'gemini-4-neon-medium';
const LOCK_TTL_MS = 15 * 60 * 1000;

function namaLabel(item) {
  return Array.isArray(item && item.labels)
    ? item.labels.map((l) => (typeof l === 'string' ? l : l && l.name)).filter(Boolean)
    : [];
}

/**
 * Extracts `#<number>` issue dependencies from the `## Dependensi` section only.
 * HTML comments (`<!-- ... -->`) are stripped first so template examples like
 * `<!-- Contoh: "Tergantung #12" -->` are never treated as real dependencies.
 */
function ekstrakDependensi(body) {
  const bersih = String(body || '').replace(/<!--[\s\S]*?-->/g, '');
  // Slice by headings instead of one regex: JavaScript has no `\z` anchor
  // (it matches a literal "z"), which used to cut the section at the first "z".
  const idx = bersih.search(/^##\s+Dependensi\b/im);
  if (idx < 0) return [];
  const sisa = bersih.slice(idx).replace(/^##\s+Dependensi\b[^\n]*\n?/i, '');
  const batasBerikut = sisa.search(/^##\s+/m);
  const bagian = batasBerikut >= 0 ? sisa.slice(0, batasBerikut) : sisa;
  const nomor = [...bagian.matchAll(/#(\d+)\b/g)].map((m) => Number(m[1]));
  return [...new Set(nomor)];
}

/**
 * Checks whether a PR is ready for Dev revision mode (`docs/agents/dev.md` §2.1 & §5.2):
 * authored by owner, labeled `status:changes-requested` (not `status:on-hold`), and the
 * latest bot `CI-GAGAL @ <sha>` or `QA-VERDICT: FAIL @ <sha>` matches `headRefOid`.
 */
function umpanBalikSiap(pr) {
  const penulis = pr && pr.author && pr.author.login;
  if (penulis !== OWNER) return false;
  const labels = namaLabel(pr);
  if (!labels.includes('status:changes-requested') || labels.includes('status:on-hold')) return false;
  const headSha = String(pr.headRefOid || '').trim();
  if (!headSha) return false;
  const komentar = Array.isArray(pr.comments) ? pr.comments : [];
  const umpanBalik = komentar
    .filter((c) => BOT_LOGINS.has(c && c.author ? c.author.login : c && c.user && c.user.login))
    .map((c) => /^(?:CI-GAGAL|QA-VERDICT: FAIL) @ ([0-9a-f]{7,40})\b/m.exec(String(c.body || '')))
    .filter(Boolean);
  if (!umpanBalik.length) return false;
  return umpanBalik[umpanBalik.length - 1][1] === headSha;
}

/**
 * Deterministic work selector mirroring `docs/agents/dev.md` §2.
 * @param {object} input
 * @param {Array<object>} input.prs Open PRs targeting `develop`
 * @param {Array<object>} input.inProgressIssues Open issues labeled `status:in-progress`
 * @param {Array<object>} input.readyIssues Open issues labeled `status:ready`
 * @param {(issueNumber: number) => boolean} input.isIssueClosed Callback returning true when dependency `#n` is closed
 */
function pilihPekerjaan({ prs, inProgressIssues, readyIssues, isIssueClosed }) {
  const urutWaktu = (a, b) => Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0);
  const revisi = [...(prs || [])].filter(umpanBalikSiap).sort(urutWaktu);
  if (revisi.length > 0) {
    const target = revisi[0];
    return { aksi: 'jalankan', jenis: 'revisi', nomor: target.number, judul: String(target.title || '').trim() };
  }

  if ((prs || []).length > 0) {
    return { aksi: 'lewati', alasan: `WIP penuh: masih ada ${prs.length} PR terbuka ke develop.` };
  }
  if ((inProgressIssues || []).length > 0) {
    return { aksi: 'lewati', alasan: `WIP penuh: issue #${inProgressIssues[0].number} masih berlabel status:in-progress.` };
  }

  const kandidat = [...(readyIssues || [])]
    .filter((iss) => {
      const login = iss && iss.author && iss.author.login;
      const labels = namaLabel(iss);
      return TRUSTED_AUTHORS.has(login) && labels.includes('status:ready') && !labels.includes('status:on-hold');
    })
    .sort(urutWaktu);

  for (const iss of kandidat) {
    const deps = ekstrakDependensi(iss.body);
    const semuaSelesai = deps.every((nomorDep) => Boolean(isIssueClosed(nomorDep)));
    if (semuaSelesai) {
      return { aksi: 'jalankan', jenis: 'tiket', nomor: iss.number, judul: String(iss.title || '').trim() };
    }
  }

  return { aksi: 'idle', alasan: 'Tidak ada revisi PR atau tiket status:ready yang siap diambil.' };
}

function judulPercakapan(pekerjaan) {
  if (pekerjaan.jenis === 'revisi') {
    return `Revisi PR #${pekerjaan.nomor}: ${pekerjaan.judul}`.slice(0, 100);
  }
  const bersih = pekerjaan.judul.replace(/^SAM-\d+\s*:\s*/i, '');
  return `SAM-${pekerjaan.nomor}: ${bersih}`.slice(0, 100);
}

function susunPromptDev(botDir = DEFAULT_BOT_DIR) {
  return [
    `Kamu adalah agen Dev SamSaku. Folder kerja: ${botDir}.`,
    '',
    '1. Jalankan `git status --porcelain`. Bila tidak kosong, batalkan merge yang menggantung (`git merge --abort` bila sedang konflik) lalu amankan perubahan ke stash (`git stash push -u -m "dev-auto-recovery"`). Pastikan `git status --porcelain` kini kosong; bila masih tidak kosong, berhenti dan laporkan.',
    '2. Jalankan `git switch develop` lalu `git pull --ff-only origin develop`, supaya aturan yang kamu baca adalah versi terbaru.',
    '3. Baca seluruh `AGENTS.md` dan `docs/agents/dev.md`, lalu ikuti `docs/agents/dev.md` langkah demi langkah mulai §1.',
    '',
    'Kerjakan paling banyak satu hal (satu revisi PR atau satu tiket), lalu berhenti.',
    'Jangan meminta konfirmasi kepada siapa pun; bila ragu, pilih tindakan paling aman sesuai dev.md.',
    'Akhiri dengan laporan 1–3 baris sesuai dev.md §6.',
  ].join('\n');
}

function temukanGh() {
  if (process.env.GH_EXE) return process.env.GH_EXE;
  const winPath = 'C:\\Program Files\\GitHub CLI\\gh.exe';
  if (process.platform === 'win32' && fs.existsSync(winPath)) return winPath;
  return 'gh';
}

function temukanLanguageServerExe() {
  if (process.env.ANTIGRAVITY_LANGUAGE_SERVER_EXE && fs.existsSync(process.env.ANTIGRAVITY_LANGUAGE_SERVER_EXE)) {
    return { exe: process.env.ANTIGRAVITY_LANGUAGE_SERVER_EXE, subcommandPrefix: ['agentapi'] };
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const winLs = path.join(localAppData, 'Programs', 'antigravity', 'resources', 'bin', 'language_server.exe');
  if (process.platform === 'win32' && fs.existsSync(winLs)) {
    return { exe: winLs, subcommandPrefix: ['agentapi'] };
  }
  if (process.env.ANTIGRAVITY_AGENTAPI_EXE) {
    return { exe: process.env.ANTIGRAVITY_AGENTAPI_EXE, subcommandPrefix: [] };
  }
  return { exe: 'agentapi', subcommandPrefix: [] };
}

function ambilKunci(lockPath) {
  try {
    if (fs.existsSync(lockPath)) {
      const stat = fs.statSync(lockPath);
      if (Date.now() - stat.mtimeMs < LOCK_TTL_MS) return false;
      fs.unlinkSync(lockPath);
    }
    fs.writeFileSync(lockPath, `${process.pid}\n${new Date().toISOString()}\n`, { flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the id of a running Dev conversation, or null when none is running.
 * Fail-closed: throws when the state cannot be verified (variables missing,
 * ConversationService unreachable), so the caller skips this poll instead of
 * risking a second session in the same clone.
 */
async function adaPercakapanAktif({ env = process.env, fetchFn = fetch } = {}) {
  const addr = env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = env.ANTIGRAVITY_CSRF_TOKEN;
  if (!addr || !csrf) throw new Error('ANTIGRAVITY_LS_ADDRESS/ANTIGRAVITY_CSRF_TOKEN tidak tersedia');
  const body = { pageSize: 25, includeArchived: false };
  if (env.ANTIGRAVITY_PROJECT_ID) body.projectId = env.ANTIGRAVITY_PROJECT_ID;
  const res = await fetchFn(`http://${addr}/product.v1.ConversationService/ListConversations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': csrf,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ListConversations HTTP ${res.status}`);
  const data = await res.json();
  const aktif = (data.conversations || []).find((c) => {
    const st = c && c.state && c.state.runState;
    return st === 'RUN_STATE_RUNNING' || st === 'RUN_STATE_CANCELLING';
  });
  return aktif ? aktif.id : null;
}

async function mulaiPercakapan({ title, model, prompt }) {
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  const projectId = process.env.ANTIGRAVITY_PROJECT_ID;
  if (addr && csrf && projectId) {
    const res = await fetch(`http://${addr}/product.v1.ConversationService/CreateConversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrf,
      },
      body: JSON.stringify({
        projectId,
        title,
        model,
        tags: ['automation', 'samsaku-dev'],
        prompt: [{ text: prompt }],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return `ConversationService (${data.conversation && data.conversation.id ? data.conversation.id : 'ok'})`;
    }
  }

  const { exe, subcommandPrefix } = temukanLanguageServerExe();
  const isBat = /\.(bat|cmd)$/i.test(exe);
  execFileSync(
    exe,
    [...subcommandPrefix, 'new-conversation', `--model=${model}`, `--title=${title}`, '--', prompt],
    { stdio: ['ignore', 'pipe', 'pipe'], shell: isBat },
  );
  return `agentapi (${path.basename(exe)})`;
}

function ghJson(ghExe, args) {
  const out = execFileSync(ghExe, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return out.trim() ? JSON.parse(out) : null;
}

async function jalankanCli(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const repo = process.env.SAMSAKU_REPO || DEFAULT_REPO;
  const botDir = process.env.SAMSAKU_BOT_DIR || DEFAULT_BOT_DIR;
  const model = process.env.SAMSAKU_DEV_MODEL || DEFAULT_MODEL;
  const lockPath = path.join(os.tmpdir(), 'samsaku-dev-trigger.lock');

  if (!ambilKunci(lockPath)) {
    console.log('[skip] Pemicu Dev lain masih berjalan.');
    return;
  }

  try {
    if (!dryRun) {
      let sedangJalan;
      try {
        sedangJalan = await adaPercakapanAktif();
      } catch (err) {
        console.log(`[skip] Status sesi Dev tidak bisa diverifikasi (${err.message}); tidak membuka sesi baru.`);
        return;
      }
      if (sedangJalan) {
        console.log(`[skip] Percakapan Dev masih berjalan (${sedangJalan}).`);
        return;
      }
    }

    const ghExe = temukanGh();
    const prs = ghJson(ghExe, [
      'pr', 'list', '--repo', repo, '--base', 'develop', '--state', 'open', '--limit', '50',
      '--json', 'number,title,author,labels,headRefOid,createdAt,comments',
    ]) || [];
    const inProgressIssues = ghJson(ghExe, [
      'issue', 'list', '--repo', repo, '--state', 'open', '--label', 'status:in-progress', '--limit', '10',
      '--json', 'number',
    ]) || [];
    const readyIssues = ghJson(ghExe, [
      'issue', 'list', '--repo', repo, '--state', 'open', '--label', 'status:ready', '--limit', '50',
      '--json', 'number,title,createdAt,labels,body,author',
    ]) || [];

    const cacheDep = new Map();
    const isIssueClosed = (nomorDep) => {
      if (cacheDep.has(nomorDep)) return cacheDep.get(nomorDep);
      try {
        const data = ghJson(ghExe, ['issue', 'view', String(nomorDep), '--repo', repo, '--json', 'state']);
        const tertutup = String(data && data.state || '').toUpperCase() === 'CLOSED';
        cacheDep.set(nomorDep, tertutup);
        return tertutup;
      } catch {
        cacheDep.set(nomorDep, false);
        return false;
      }
    };

    const keputusan = pilihPekerjaan({ prs, inProgressIssues, readyIssues, isIssueClosed });
    if (keputusan.aksi !== 'jalankan') {
      console.log(`[${keputusan.aksi}] ${keputusan.alasan}`);
      return;
    }

    const title = judulPercakapan(keputusan);
    const prompt = susunPromptDev(botDir);
    if (dryRun) {
      console.log(`[dry-run] Akan memulai sesi Dev (${model}): "${title}"`);
      return;
    }

    const jalur = await mulaiPercakapan({ title, model, prompt });
    console.log(`[started] "${title}" via ${jalur}`);
  } finally {
    try { fs.unlinkSync(lockPath); } catch { /* ignore */ }
  }
}

if (require.main === module) {
  jalankanCli().catch((err) => {
    console.error(`[error] ${err && err.message ? err.message : err}`);
    process.exitCode = 1;
  });
}

module.exports = {
  adaPercakapanAktif,
  ekstrakDependensi,
  umpanBalikSiap,
  pilihPekerjaan,
  judulPercakapan,
  susunPromptDev,
};
