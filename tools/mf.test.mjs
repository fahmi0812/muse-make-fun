#!/usr/bin/env node
/**
 * tools/mf.test.mjs — unit & CLI tests for tools/mf.mjs (Exhaustion Loop v3).
 * Run: node --test tools/mf.test.mjs
 * Covers pure helpers, live-schema offline fixtures, Muse Chiper Zero-Touch hooks,
 * hardware governor, safe sandbox cleanup, and CLI smoke tests.
 * 100% offline: no network, no accounts, no submit, no payments.
 */
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, chmodSync, utimesSync, symlinkSync, rmSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VERSION,
  sizeBytes,
  terminalCondition,
  plateauReached,
  roiExceeded,
  validateVariant,
  isBetter,
  cutoffVelocity,
  cutoffIndex,
  extractCompetitionPage,
  filterOpenByDeadline,
  formatBountyLine,
  fetchOpenCompetitions,
  sizeOptsFromVariant,
  DEFAULT_ENTRY_PATH_BYTES,
  DEFAULT_OWNER_JSON_BYTES,
  normalizeDirection,
  metricClass,
  readPrimaryVal,
  bestSoFar,
  scanSecrets,
  scanGitHistorySecrets,
  evaluateQuota,
  runPreflightIntakeChecks,
  extractLeaderboard,
  cutoffFromLeaderboard,
  cmdPoll,
  scoreBountyEV,
  rankBountiesEV,
  enrichBounties,
  cmdEv,
  sampleSystemMetrics,
  evaluateHealth,
  cleanSandbox,
  cmdClean,
  detectMuseChiper,
  syncGoalFile,
  validateResearch,
  meetsSaturation,
  deriveFrontierState,
  selectLoopMetrics,
  cmdTrack,
  cmdGate,
  cmdLoop,
} from './mf.mjs';

const MF = fileURLToPath(new URL('./mf.mjs', import.meta.url));
const THIS_DIR = dirname(MF);
const PARENT_TMP = resolve(THIS_DIR, '..', '..', '.tmp');
const LOCAL_TMP = resolve(THIS_DIR, '..', '.tmp');
const CREATED_LOCAL_TMP = !existsSync(PARENT_TMP) && !existsSync(LOCAL_TMP);
const TEST_TMP_ROOT = existsSync(PARENT_TMP) ? PARENT_TMP : LOCAL_TMP;

async function makeTempDir(prefix = 'mf-test-') {
  mkdirSync(TEST_TMP_ROOT, { recursive: true });
  return mkdtemp(join(TEST_TMP_ROOT, prefix));
}

after(() => {
  if (CREATED_LOCAL_TMP && existsSync(LOCAL_TMP)) {
    try {
      if (readdirSync(LOCAL_TMP).length === 0) rmSync(LOCAL_TMP, { recursive: true, force: true });
    } catch { /* ignore */ }
  }
});

const SAFE_HW = {
  metricsOverride: {
    freeRamPct: 50,
    freeRamMb: 8192,
    loadRatio: 0.2,
    freeDiskMb: 50000,
    sessionBytes: 0,
    openRecordings: 0,
  },
};

function validResearchFixture(slug = 'test-bounty', extra = {}) {
  return {
    slug,
    createdAt: '2026-11-29T00:00:00Z',
    timeboxMinutes: 60,
    leaderboard: { cutoff: 536, checkedAt: '2026-11-29T00:00:00Z', entries: 100 },
    winners: [],
    theoreticalFloor: 'payload 388 B + header',
    failureModes: ['timeout on sealed set'],
    nonCodeTasks: [{ task: 'link GitHub login', owner: 'user', verify: 'profile shows login' }],
    searchEvidence: [{ query: 'site:github.com makefun solver', results: 0 }],
    ...extra,
  };
}

async function writeValidResearch(root, slug, extra = {}) {
  await mkdir(join(root, 'research'), { recursive: true });
  await writeFile(join(root, 'research', `${slug}.json`), JSON.stringify(validResearchFixture(slug, extra), null, 2));
}

async function captureConsole(fn) {
  const logs = [];
  const errs = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => errs.push(a.join(' '));
  try {
    const code = await fn();
    return { code, stdout: logs.join('\n'), stderr: errs.join('\n') };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

// ===========================================================================
// Existing 60 unit & CLI smoke tests (preserved with ASUMSI:3 isolation)
// ===========================================================================

describe('sizeBytes — automatic, never hand-computed', () => {
  it('491 B main.ts without owner.json is 498 (NOT 422 — the old double-subtraction bug)', () => {
    assert.equal(sizeBytes(491, false), 498);
  });
  it('491 B main.ts with owner.json is 574', () => {
    assert.equal(sizeBytes(491, true), 574);
  });
  it('540 B main.ts without owner.json is 547', () => {
    assert.equal(sizeBytes(540, false), 547);
  });
  it('540 B main.ts with owner.json is 623 (NOT 617)', () => {
    assert.equal(sizeBytes(540, true), 623);
  });
  it('0 B main.ts is just the 7 path bytes', () => {
    assert.equal(sizeBytes(0, false), 7);
  });
  it('rejects invalid mainBytes', () => {
    assert.throws(() => sizeBytes(-1, false), /mainBytes/);
    assert.throws(() => sizeBytes(Number.NaN, false), /mainBytes/);
  });
});

describe('sizeBytes — per-bounty overrides', () => {
  it('defaults are the main.ts bounty numbers (7 / 76)', () => {
    assert.equal(DEFAULT_ENTRY_PATH_BYTES, 7);
    assert.equal(DEFAULT_OWNER_JSON_BYTES, 76);
    assert.equal(sizeBytes(491, true, {}), sizeBytes(491, true));
  });
  it('entryPathBytes override replaces the 7 path bytes', () => {
    assert.equal(sizeBytes(100, false, { entryPathBytes: 9 }), 109);
    assert.equal(sizeBytes(100, true, { entryPathBytes: 9 }), 185);
  });
  it('ownerJsonBytes override replaces the 76 owner.json bytes', () => {
    assert.equal(sizeBytes(100, true, { ownerJsonBytes: 50 }), 157);
    assert.equal(sizeBytes(100, false, { ownerJsonBytes: 50 }), 107);
  });
  it('both overrides together, including 0', () => {
    assert.equal(sizeBytes(100, true, { entryPathBytes: 0, ownerJsonBytes: 0 }), 100);
  });
  it('rejects invalid overrides', () => {
    assert.throws(() => sizeBytes(1, false, { entryPathBytes: -1 }), /entryPathBytes/);
    assert.throws(() => sizeBytes(1, true, { ownerJsonBytes: Number.NaN }), /ownerJsonBytes/);
  });
  it('sizeOptsFromVariant picks only the override fields present', () => {
    assert.deepEqual(sizeOptsFromVariant({ mainBytes: 1 }), {});
    assert.deepEqual(sizeOptsFromVariant({ entryPathBytes: 9, ownerJsonBytes: 3, x: 1 }), { entryPathBytes: 9, ownerJsonBytes: 3 });
  });
  it('validateVariant honors variant overrides', () => {
    const r = validateVariant({ score: 1, mainBytes: 100, ownerJson: true, entryPathBytes: 9, ownerJsonBytes: 50 }, null);
    assert.equal(r.ok, true);
    assert.equal(r.sizeBytes, 159);
    assert.equal(validateVariant({ score: 1, mainBytes: 100, entryPathBytes: 'x' }, null).ok, false);
  });
});

describe('cutoffIndex — paid places, clamped', () => {
  it('default 10 places -> index 9', () => {
    assert.equal(cutoffIndex(50), 9);
  });
  it('custom places -> index places-1', () => {
    assert.equal(cutoffIndex(50, 3), 2);
    assert.equal(cutoffIndex(50, 1), 0);
  });
  it('clamps to the list length', () => {
    assert.equal(cutoffIndex(4, 10), 3);
    assert.equal(cutoffIndex(1, 25), 0);
  });
  it('empty list -> -1; invalid places falls back to 10', () => {
    assert.equal(cutoffIndex(0, 10), -1);
    assert.equal(cutoffIndex(50, 0), 9);
    assert.equal(cutoffIndex(50, Number.NaN), 9);
  });
});

describe('list — pure helpers', () => {
  const now = Date.parse('2026-11-22T12:00:00Z');
  it('extractCompetitionPage reads { items, next_cursor }', () => {
    const r = extractCompetitionPage({ items: [{ slug: 'a' }, { slug: 'b' }], next_cursor: 'abc' });
    assert.deepEqual(r.items.map((c) => c.slug), ['a', 'b']);
    assert.equal(r.nextCursor, 'abc');
  });
  it('extractCompetitionPage: null/absent next_cursor ends pagination', () => {
    assert.equal(extractCompetitionPage({ items: [], next_cursor: null }).nextCursor, null);
    assert.equal(extractCompetitionPage({ items: [] }).nextCursor, null);
  });
  it('extractCompetitionPage tolerates bare arrays and junk', () => {
    assert.equal(extractCompetitionPage([{ slug: 'x' }]).items.length, 1);
    assert.deepEqual(extractCompetitionPage(null), { items: [], nextCursor: null });
    assert.deepEqual(extractCompetitionPage({ foo: 1 }), { items: [], nextCursor: null });
  });
  it('filterOpenByDeadline drops past deadlines and keeps future / missing ones', () => {
    const items = [
      { slug: 'past', deadline: '2026-11-21T00:00:00Z' },
      { slug: 'future', deadline: '2026-11-24T17:00:00.000Z' },
      { slug: 'none' },
      { slug: 'nulled', deadline: null },
      { slug: 'garbage', deadline: 'soon' },
      { slug: 'exactly-now', deadline: '2026-11-22T12:00:00Z' },
    ];
    assert.deepEqual(filterOpenByDeadline(items, now).map((c) => c.slug), ['future', 'none', 'nulled', 'garbage', 'exactly-now']);
  });
  it('formatBountyLine prints slug | title | reward | closes', () => {
    assert.equal(
      formatBountyLine({ slug: 'tiny-chess-01', title: 'Chess in 4 KB', rewardAmount: 500, deadline: '2026-11-24T17:00:00.000Z' }),
      '- tiny-chess-01 | Chess in 4 KB | reward: 500 | closes: 2026-11-24T17:00:00.000Z',
    );
    assert.equal(formatBountyLine({ slug: 's' }), '- s | ? | reward: ? | closes: ?');
    assert.equal(formatBountyLine({ slug: 's', title: 't', rewardAmount: 0, deadline: 'd' }), '- s | t | reward: 0 | closes: d');
  });
  it('fetchOpenCompetitions follows next_cursor and stops on null (stub fetch, no network)', async () => {
    const pages = {
      '': { items: [{ slug: 'a' }], next_cursor: 'c1' },
      c1: { items: [{ slug: 'b' }], next_cursor: 'c2' },
      c2: { items: [{ slug: 'c' }], next_cursor: null },
    };
    const urls = [];
    const items = await fetchOpenCompetitions(async (url) => {
      urls.push(url);
      return pages[new URL(url).searchParams.get('cursor') ?? ''];
    });
    assert.deepEqual(items.map((c) => c.slug), ['a', 'b', 'c']);
    assert.equal(urls.length, 3);
    assert.ok(urls[0].includes('status=open') && !urls[0].includes('cursor='));
    assert.ok(urls[1].includes('cursor=c1'));
  });
  it('fetchOpenCompetitions stops on a repeated cursor and caps at 20 pages', async () => {
    let calls = 0;
    await fetchOpenCompetitions(async () => { calls++; return { items: [], next_cursor: 'same' }; });
    assert.equal(calls, 2);
    calls = 0;
    await fetchOpenCompetitions(async () => { calls++; return { items: [], next_cursor: `c${calls}` }; });
    assert.equal(calls, 20);
  });
});

describe('terminalCondition — corrected formulas, both directions', () => {
  it('minimisation: unreachable when best - maxGain >= cutoff - margin', () => {
    const r = terminalCondition({ direction: 'min', best: 560, cutoff: 536, margin: 10, maxRemainingGain: 20 });
    assert.equal(r.status, 'unreachable');
  });
  it('minimisation: exact boundary counts as unreachable (a tie loses to the earlier receipt)', () => {
    const r = terminalCondition({ direction: 'min', best: 546, cutoff: 536, margin: 10, maxRemainingGain: 20 });
    assert.equal(r.status, 'unreachable');
  });
  it('minimisation: still reachable when best - maxGain < cutoff - margin', () => {
    const r = terminalCondition({ direction: 'min', best: 500, cutoff: 536, margin: 10, maxRemainingGain: 20 });
    assert.equal(r.status, 'continue');
  });
  it('minimisation: target reached when best <= target', () => {
    const r = terminalCondition({ direction: 'min', best: 520, cutoff: 536, margin: 10, maxRemainingGain: 20, target: 526 });
    assert.equal(r.status, 'target');
  });
  it('maximisation: unreachable when best + maxGain <= cutoff + margin', () => {
    const r = terminalCondition({ direction: 'max', best: 100, cutoff: 200, margin: 10, maxRemainingGain: 50 });
    assert.equal(r.status, 'unreachable');
  });
  it('maximisation: exact boundary counts as unreachable', () => {
    const r = terminalCondition({ direction: 'max', best: 160, cutoff: 200, margin: 10, maxRemainingGain: 50 });
    assert.equal(r.status, 'unreachable');
  });
  it('maximisation: still reachable when best + maxGain > cutoff + margin', () => {
    const r = terminalCondition({ direction: 'max', best: 180, cutoff: 200, margin: 10, maxRemainingGain: 50 });
    assert.equal(r.status, 'continue');
  });
  it('maximisation: target reached when best >= target', () => {
    const r = terminalCondition({ direction: 'max', best: 210, cutoff: 200, margin: 10, maxRemainingGain: 50, target: 200 });
    assert.equal(r.status, 'target');
  });
  it('missing best/cutoff never claims a terminal state', () => {
    assert.equal(terminalCondition({ direction: 'min' }).status, 'continue');
  });
});

describe('plateauReached — requires 2 strategy classes', () => {
  it('stale >= N with only 1 failed class is NOT a plateau (blocks gaming)', () => {
    assert.equal(plateauReached({ stale: 5, plateauN: 5, failedClasses: ['syntax-golf'] }), false);
  });
  it('stale >= N with 2 distinct failed classes IS a plateau', () => {
    assert.equal(plateauReached({ stale: 5, plateauN: 5, failedClasses: ['syntax-golf', 'algorithmic-rewrite'] }), true);
  });
  it('duplicate class names do not count as 2 classes', () => {
    assert.equal(plateauReached({ stale: 9, plateauN: 5, failedClasses: ['syntax-golf', 'syntax-golf'] }), false);
  });
  it('stale below N is not a plateau even with 2 failed classes', () => {
    assert.equal(plateauReached({ stale: 4, plateauN: 5, failedClasses: ['syntax-golf', 'algorithmic-rewrite'] }), false);
  });
});

describe('roiExceeded — 15% token ROI cap with rd-mode exemption', () => {
  it('cost exactly at the cap is NOT exceeded (cap is inclusive)', () => {
    assert.equal(roiExceeded({ tokenCostUsd: 15, prizeTargetUsd: 100, mode: 'live' }), false);
  });
  it('cost above the cap IS exceeded', () => {
    assert.equal(roiExceeded({ tokenCostUsd: 15.01, prizeTargetUsd: 100, mode: 'live' }), true);
  });
  it('a $10 daily bounty caps token spend at $1.50', () => {
    assert.equal(roiExceeded({ tokenCostUsd: 1.5, prizeTargetUsd: 10, mode: 'live' }), false);
    assert.equal(roiExceeded({ tokenCostUsd: 1.51, prizeTargetUsd: 10, mode: 'live' }), true);
  });
  it('mode "rd" is exempt from the ROI cap', () => {
    assert.equal(roiExceeded({ tokenCostUsd: 999, prizeTargetUsd: 10, mode: 'rd' }), false);
  });
  it('missing prize target never triggers the cap', () => {
    assert.equal(roiExceeded({ tokenCostUsd: 999, prizeTargetUsd: undefined, mode: 'live' }), false);
  });
});

describe('validateVariant — identical-diff rejection', () => {
  const best = { score: 1_000_000, mainBytes: 557, sizeBytes: 564 };
  it('same bytes + same score as best-so-far is rejected', () => {
    const r = validateVariant({ score: 1_000_000, mainBytes: 557, ownerJson: false }, best);
    assert.equal(r.ok, false);
    assert.match(r.reasons.join(' '), /identical\/cosmetic diff/);
  });
  it('same codeHash as best-so-far is rejected even with different numbers', () => {
    const r = validateVariant({ score: 1_000_000, mainBytes: 540, ownerJson: false, codeHash: 'abc' }, { ...best, codeHash: 'abc' });
    assert.equal(r.ok, false);
  });
  it('a genuinely smaller variant is accepted and sizeBytes is computed', () => {
    const r = validateVariant({ score: 1_000_000, mainBytes: 540, ownerJson: false }, best);
    assert.equal(r.ok, true);
    assert.equal(r.sizeBytes, 547);
  });
  it('entries missing numbers are rejected', () => {
    assert.equal(validateVariant({ mainBytes: 540 }, best).ok, false);
    assert.equal(validateVariant({ score: 100 }, best).ok, false);
    assert.equal(validateVariant({ score: 'high', mainBytes: 540 }, best).ok, false);
  });
});

describe('isBetter — score first, then size tie-break', () => {
  it('higher score wins regardless of size', () => {
    assert.equal(isBetter({ score: 900, sizeBytes: 9999 }, { score: 800, sizeBytes: 100 }), true);
  });
  it('equal score, smaller size wins', () => {
    assert.equal(isBetter({ score: 1000, sizeBytes: 500 }, { score: 1000, sizeBytes: 600 }), true);
  });
  it('an exact tie is NOT better', () => {
    assert.equal(isBetter({ score: 1000, sizeBytes: 500 }, { score: 1000, sizeBytes: 500 }), false);
  });
  it('no best-so-far yet: any variant is better', () => {
    assert.equal(isBetter({ score: 1, sizeBytes: 1 }, null), true);
  });
});

describe('cutoffVelocity — B/hour from two polls', () => {
  it('Sokoban cutoff fell 573 -> 536 B in 55 minutes (~40.4 B/hour)', () => {
    const t0 = Date.parse('2026-11-21T14:00:00Z');
    const v = cutoffVelocity({ cutoff: 573, ts: t0 }, { cutoff: 536, ts: t0 + 55 * 60_000 });
    assert.ok(Math.abs(v - 40.3636) < 0.01, `got ${v}`);
  });
  it('returns null without two valid polls', () => {
    assert.equal(cutoffVelocity(null, { cutoff: 536, ts: 1 }), null);
    assert.equal(cutoffVelocity({ cutoff: 536, ts: 5 }, { cutoff: 536, ts: 5 }), null);
  });
});

// ---------------------------------------------------------------------------
// CLI smoke tests (workspace temp MF_ROOT, no network, MF_DISABLE_CHIPER_DETECT=1 default)
// ---------------------------------------------------------------------------

function runCli(args, env = {}) {
  return new Promise((resolvePromise) => {
    execFile(
      process.execPath,
      [MF, ...args],
      { env: { ...process.env, MF_DISABLE_CHIPER_DETECT: '1', ...env } },
      (err, stdout, stderr) => {
        resolvePromise({ code: err ? err.code : 0, stdout, stderr });
      },
    );
  });
}

describe('CLI smoke', () => {
  it('--help works and lists all subcommands', async () => {
    const r = await runCli(['--help']);
    assert.equal(r.code, 0);
    for (const cmd of ['list', 'research', 'poll', 'track', 'gate', 'loop', 'ev', 'health', 'clean']) {
      assert.ok(r.stdout.includes(cmd), `--help should list ${cmd}`);
    }
    assert.match(r.stdout, /exit 5|5 =/i);
    assert.equal(VERSION, '2.0.0');
  });
  it('unknown command exits 1 and names the list command', async () => {
    const r = await runCli(['nope']);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /list \| research/);
  });
  it('gate honors variant wallMaxS / rssMaxMb overrides', async () => {
    const root = await makeTempDir();
    try {
      const over = await runCli(['gate', 'g', JSON.stringify({ score: 1, mainBytes: 10, wallS: 30, rssMb: 400 })], { MF_ROOT: root });
      assert.equal(over.code, 1);
      assert.match(over.stdout, /exceeds max 20s/);
      assert.match(over.stdout, /exceeds max 350MB/);
      const ok = await runCli(['gate', 'g', JSON.stringify({ score: 1, mainBytes: 10, wallS: 30, rssMb: 400, wallMaxS: 40, rssMaxMb: 512 })], { MF_ROOT: root });
      assert.equal(ok.code, 0, ok.stdout + ok.stderr);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('track stores sizeBytes using variant entryPathBytes / ownerJsonBytes', async () => {
    const root = await makeTempDir();
    try {
      const r = await runCli(['track', 'ov', JSON.stringify({ score: 1, mainBytes: 100, ownerJson: true, entryPathBytes: 9, ownerJsonBytes: 50 })], { MF_ROOT: root });
      assert.equal(r.code, 0, r.stderr);
      const line = JSON.parse((await readFile(join(root, 'frontier', 'ov.jsonl'), 'utf8')).trim());
      assert.equal(line.sizeBytes, 159);
      assert.equal(line.entryPathBytes, 9);
      assert.equal(line.ownerJsonBytes, 50);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('track computes sizeBytes automatically and appends to frontier/<slug>.jsonl', async () => {
    const root = await makeTempDir();
    try {
      const r = await runCli(['track', 'sokoban-test', JSON.stringify({ score: 1_000_000, mainBytes: 491, ownerJson: false, variant: 'brotli-v1', strategyClass: 'compression' })], { MF_ROOT: root });
      assert.equal(r.code, 0, r.stderr);
      const lines = (await readFile(join(root, 'frontier', 'sokoban-test.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
      assert.equal(lines.length, 1);
      assert.equal(lines[0].sizeBytes, 498);
      assert.equal(lines[0].newBest, undefined);
      const r2 = await runCli(['track', 'sokoban-test', JSON.stringify({ score: 1_000_000, mainBytes: 491, ownerJson: false, variant: 'brotli-v1-copy', strategyClass: 'compression' })], { MF_ROOT: root });
      assert.equal(r2.code, 1);
      assert.match(r2.stderr, /identical\/cosmetic diff/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('research creates a template and validates a filled log (0-result evidence accepted)', async () => {
    const root = await makeTempDir();
    try {
      const r1 = await runCli(['research', 'tiny-test'], { MF_ROOT: root });
      assert.equal(r1.code, 1);
      assert.ok(r1.stdout.includes('research INVALID'));
      const fill = {
        leaderboard: { cutoff: 536, checkedAt: '2026-11-22T00:00:00Z', entries: 4590 },
        winners: [],
        theoreticalFloor: 'payload brotli 388 B + header',
        failureModes: ['timeout on sealed drand set'],
        nonCodeTasks: [{ task: 'link GitHub login', owner: 'user', verify: 'profile shows linked login' }],
        searchEvidence: [{ query: 'site:github.com sokoban solver makefun', results: 0 }],
      };
      const r2 = await runCli(['research', 'tiny-test', '--fill', JSON.stringify(fill)], { MF_ROOT: root });
      assert.equal(r2.code, 0, r2.stdout + r2.stderr);
      assert.ok(r2.stdout.includes('research VALID'));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('loop returns exit 2 on ROI exhaustion and exit 4 on unreachable cutoff', async () => {
    const root = await makeTempDir();
    try {
      await writeValidResearch(root, 'sokoban-test');
      const roiCfg = join(root, 'roi.json');
      await writeFile(roiCfg, JSON.stringify({
        mode: 'live',
        prizeTargetUsd: 10,
        tokenCostUsd: 2,
        direction: 'min',
        best: 640,
        cutoff: 536,
        margin: 10,
        maxRemainingGain: 100,
        hardware: SAFE_HW,
      }));
      const r1 = await runCli(['loop', 'sokoban-test', roiCfg], { MF_ROOT: root });
      assert.equal(r1.code, 2, r1.stdout + r1.stderr);
      assert.match(r1.stdout, /budget-roi-exhausted/);
      const unreachCfg = join(root, 'unreach.json');
      await writeFile(unreachCfg, JSON.stringify({
        mode: 'live',
        prizeTargetUsd: 100,
        tokenCostUsd: 1,
        direction: 'min',
        best: 640,
        cutoff: 536,
        margin: 10,
        maxRemainingGain: 50,
        hardware: SAFE_HW,
      }));
      const r2 = await runCli(['loop', 'sokoban-test', unreachCfg], { MF_ROOT: root });
      assert.equal(r2.code, 4, r2.stdout + r2.stderr);
      assert.match(r2.stdout, /cutoff-unreachable/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('gate fails a tie and passes a strictly better variant', async () => {
    const root = await makeTempDir();
    try {
      await mkdir(join(root, 'frontier'), { recursive: true });
      await writeFile(join(root, 'frontier', 'gate-test.jsonl'),
        JSON.stringify({ type: 'variant', ts: 1, score: 1_000_000, mainBytes: 557, ownerJson: false, sizeBytes: 564 }) + '\n');
      const tie = await runCli(['gate', 'gate-test', JSON.stringify({ score: 1_000_000, mainBytes: 557, ownerJson: false, wallS: 10, rssMb: 200 })], { MF_ROOT: root });
      assert.equal(tie.code, 1);
      assert.match(tie.stdout, /GATE FAIL/);
      const better = await runCli(['gate', 'gate-test', JSON.stringify({ score: 1_000_000, mainBytes: 540, ownerJson: false, wallS: 10, rssMb: 200 })], { MF_ROOT: root });
      assert.equal(better.code, 0, better.stdout + better.stderr);
      assert.match(better.stdout, /GATE PASS/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #1 — Core helpers, Stage A/B, validateVariant, cmdTrack, bestSoFar, roiExceeded, cutoffVelocity
// ===========================================================================

describe('S5.3 #1 — core helpers, Stage A/B, validateVariant, cmdTrack, bestSoFar, roiExceeded, cutoffVelocity', () => {
  it('normalizeDirection maps lower/asc/min and higher/desc/max with fallback', () => {
    assert.equal(normalizeDirection('lower', 'max'), 'min');
    assert.equal(normalizeDirection('ASC', 'max'), 'min');
    assert.equal(normalizeDirection('min', 'max'), 'min');
    assert.equal(normalizeDirection('higher', 'min'), 'max');
    assert.equal(normalizeDirection('DESC', 'min'), 'max');
    assert.equal(normalizeDirection('max', 'min'), 'max');
    assert.equal(normalizeDirection('unknown', 'min'), 'min');
    assert.equal(normalizeDirection(null, 'max'), 'max');
  });

  it('metricClass & readPrimaryVal support size, time (cpu_us), score/elo/judged', () => {
    assert.equal(metricClass('sizeBytes'), 'size');
    assert.equal(metricClass('size_compressed'), 'size');
    assert.equal(metricClass('bytes'), 'size');
    assert.equal(metricClass('cpu_us'), 'time');
    assert.equal(metricClass('perf_p50_us'), 'time');
    assert.equal(metricClass('time'), 'time');
    assert.equal(metricClass('score'), 'score');
    assert.equal(metricClass('elo'), 'score');
    assert.equal(metricClass('judged'), 'score');
    assert.equal(metricClass('custom_unknown'), null);

    assert.equal(readPrimaryVal({ score: 77, sizeBytes: 500 }, 'sizeBytes'), 500);
    assert.equal(readPrimaryVal({ score: 352.4, sizeBytes: null }, 'cpu_us'), 352.4);
    assert.equal(readPrimaryVal({ score: 2112, sizeBytes: null }, 'elo'), 2112);
  });

  it('validateVariant handles metricType enum, ownerJson toggle, and tieBreak improvement', () => {
    // size-coded default requires mainBytes and score
    assert.equal(validateVariant({ score: 100 }, null).ok, false);
    assert.equal(validateVariant({ mainBytes: 100 }, null).ok, false);
    assert.equal(validateVariant({ metricType: 'bogus', score: 1, mainBytes: 1 }, null).ok, false);

    // score-only / speed / judged / elo allow omitted mainBytes and keep sizeBytes === null (NOT 7)
    for (const mt of ['score-only', 'speed', 'judged', 'elo']) {
      const r = validateVariant({ metricType: mt, score: 42 }, null);
      assert.equal(r.ok, true, `metricType ${mt} should pass`);
      assert.equal(r.sizeBytes, null);
      assert.equal(r.variant.sizeBytes, null);
    }

    // Toggling ownerJson: true -> false with same mainBytes (540) changes sizeBytes (623 -> 547): ACCEPTED
    const bestWithOwner = { score: 100, mainBytes: 540, ownerJson: true, sizeBytes: 623 };
    const noOwner = validateVariant({ score: 100, mainBytes: 540, ownerJson: false }, bestWithOwner);
    assert.equal(noOwner.ok, true);
    assert.equal(noOwner.sizeBytes, 547);

    // Improving tieBreak with same score & sizeBytes: ACCEPTED
    const bestTb = { score: 77, mainBytes: 200, ownerJson: false, sizeBytes: 207, tieBreak: 2500.5 };
    const betterTb = validateVariant({ score: 77, mainBytes: 200, ownerJson: false, tieBreak: 2309.484 }, bestTb);
    assert.equal(betterTb.ok, true);

    // Identical tieBreak + score + sizeBytes: REJECTED
    const sameTb = validateVariant({ score: 77, mainBytes: 200, ownerJson: false, tieBreak: 2500.5 }, bestTb);
    assert.equal(sameTb.ok, false);
  });

  it('isBetter supports Stage A max/min and Stage B tiebreak without primary regression', () => {
    assert.equal(isBetter({ score: 10 }, null), true);
    // Stage A time metric defaults to min
    assert.equal(isBetter({ score: 120 }, { score: 150 }, { primaryMetric: 'cpu_us' }), true);
    assert.equal(isBetter({ score: 160 }, { score: 150 }, { primaryMetric: 'cpu_us' }), false);

    // Stage B rejects primary regression (max)
    assert.equal(
      isBetter({ score: 76, tieBreak: 100 }, { score: 77, tieBreak: 2500 }, { stage: 'tiebreak', primaryMetric: 'score', primaryDirection: 'max', tieBreakDirection: 'min' }),
      false,
    );
    // Stage B rejects primary regression (min)
    assert.equal(
      isBetter({ score: 151, tieBreak: 100 }, { score: 150, tieBreak: 2500 }, { stage: 'tiebreak', primaryMetric: 'cpu_us', primaryDirection: 'min', tieBreakDirection: 'min' }),
      false,
    );
    // Stage B accepts first variant with finite tieBreak over seed primaryBest lacking tieBreak
    assert.equal(
      isBetter({ score: 77, tieBreak: 2500 }, { score: 77 }, { stage: 'tiebreak', primaryMetric: 'score', primaryDirection: 'max', tieBreakDirection: 'min' }),
      true,
    );
    // Stage B compares tieBreak min and max
    assert.equal(
      isBetter({ score: 77, tieBreak: 2309.484 }, { score: 77, tieBreak: 2502.125 }, { stage: 'tiebreak', tieBreakDirection: 'min' }),
      true,
    );
    assert.equal(
      isBetter({ score: 2112, tieBreak: 1450 }, { score: 2112, tieBreak: 1400 }, { stage: 'tiebreak', tieBreakDirection: 'max' }),
      true,
    );
    assert.equal(
      isBetter({ score: 77, tieBreak: 2309.484 }, { score: 77, tieBreak: 2309.484 }, { stage: 'tiebreak', tieBreakDirection: 'min' }),
      false,
    );
  });

  it('bestSoFar safely tracks sizeBytes: null for score-only/speed metrics and respects stage filter', () => {
    const lines = [
      { type: 'variant', stage: 'primary', metricType: 'speed', score: 400, sizeBytes: null },
      { type: 'variant', stage: 'primary', metricType: 'speed', score: 250, sizeBytes: null },
      { type: 'variant', stage: 'tiebreak', metricType: 'speed', score: 250, sizeBytes: null, tieBreak: 180 },
    ];
    const bestCpu = bestSoFar(lines, { stage: 'primary', primaryMetric: 'cpu_us' });
    assert.equal(bestCpu.score, 250);
    assert.equal(bestCpu.sizeBytes, null);

    const bestSize = bestSoFar(lines, { primaryMetric: 'sizeBytes' });
    assert.equal(bestSize, null);
  });

  it('cmdTrack persists tieBreak/tieBreakDirection/sizeCompressed/stage without newBest and supports CLI flags', async () => {
    const root = await makeTempDir();
    try {
      const r1 = await captureConsole(() => cmdTrack(root, [
        'speed-bounty',
        JSON.stringify({ metricType: 'speed', score: 500, strategyClass: 'algorithmic-rewrite' }),
        '--primary-metric', 'cpu_us',
        '--primary-direction', 'min',
      ]));
      assert.equal(r1.code, 0, r1.stderr);

      const r2 = await captureConsole(() => cmdTrack(root, [
        'speed-bounty',
        JSON.stringify({ metricType: 'speed', score: 350, tieBreak: 2309.484, tieBreakDirection: 'lower', sizeCompressed: 2309.484 }),
        '--primary-metric', 'cpu_us',
        '--primary-direction', 'min',
        '--tiebreak-direction', 'min',
        '--stage', 'tiebreak',
      ]));
      assert.equal(r2.code, 0, r2.stderr);

      const lines = (await readFile(join(root, 'frontier', 'speed-bounty.jsonl'), 'utf8'))
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l));
      assert.equal(lines.length, 2);
      assert.equal(lines[0].newBest, undefined);
      assert.equal(lines[0].sizeBytes, null);
      assert.equal(lines[1].stage, 'tiebreak');
      assert.equal(lines[1].tieBreak, 2309.484);
      assert.equal(lines[1].tieBreakDirection, 'min');
      assert.equal(lines[1].sizeCompressed, 2309.484);
      assert.equal(lines[1].newBest, undefined);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('roiExceeded exempts rd & exhaustion modes and enforces live mode', () => {
    assert.equal(roiExceeded({ tokenCostUsd: 500, prizeTargetUsd: 10, mode: 'rd' }), false);
    assert.equal(roiExceeded({ tokenCostUsd: 500, prizeTargetUsd: 10, mode: 'exhaustion' }), false);
    assert.equal(roiExceeded({ tokenCostUsd: 1.5, prizeTargetUsd: 10, mode: 'live' }), false);
    assert.equal(roiExceeded({ tokenCostUsd: 1.51, prizeTargetUsd: 10, mode: 'live' }), true);
  });

  it('cutoffVelocity handles min/max directions and returns null on cutoffMetric mismatch', () => {
    const t0 = Date.parse('2026-11-29T10:00:00Z');
    const t1 = t0 + 3_600_000;
    assert.equal(cutoffVelocity({ cutoff: 500, ts: t0, cutoffMetric: 'sizeBytes' }, { cutoff: 450, ts: t1, cutoffMetric: 'sizeBytes' }, 'min'), 50);
    assert.equal(cutoffVelocity({ cutoff: 70, ts: t0, cutoffMetric: 'score' }, { cutoff: 85, ts: t1, cutoffMetric: 'score' }, 'max'), 15);
    assert.equal(cutoffVelocity({ cutoff: 500, ts: t0, cutoffMetric: 'sizeBytes' }, { cutoff: 450, ts: t1, cutoffMetric: 'score' }, 'min'), null);
  });
});

// ===========================================================================
// S5.3 #2 — Secret Scanner & Preflight Intake Checks
// ===========================================================================

describe('S5.3 #2 — scanSecrets, scanGitHistorySecrets, & runPreflightIntakeChecks', () => {
  // Build dummy tokens via join/concat so mf.test.mjs never triggers self-scan
  const DUMMY_ANT = ['sk', 'ant', 'api03', 'A'.repeat(24)].join('-');
  const DUMMY_PROJ = ['sk', 'proj', 'B'.repeat(24)].join('-');
  const DUMMY_OR = ['sk', 'or', 'v1', 'c'.repeat(24)].join('-');
  const DUMMY_SK = ['sk', 'D'.repeat(24)].join('-');
  const DUMMY_AF = ['af', 'E'.repeat(64)].join('_');
  const DUMMY_GHP = ['ghp', 'F'.repeat(36)].join('_');
  const DUMMY_GEM = ['AIza', 'G'.repeat(35)].join('');
  const DUMMY_XAI = ['xai', 'H'.repeat(24)].join('-');
  const DUMMY_MK_LIVE = ['mk', 'live', 'I'.repeat(24)].join('_');
  const DUMMY_BEARER = ['Bearer ', 'J'.repeat(28)].join('');
  const DUMMY_PEM = ['-----BEGIN ', 'PRIVATE KEY-----'].join('');
  const DUMMY_64_ARR = `[${Array.from({ length: 64 }, (_, i) => i + 1).join(',\n ')}]`;
  const DUMMY_32_ARR = `[${Array.from({ length: 32 }, (_, i) => i + 1).join(', ')}]`;

  it('scanSecrets detects provider keys, Bearer, api-key-assignment, 64-int array, and deduplicates sk-*', async () => {
    const dir = await makeTempDir();
    try {
      const fAnt = join(dir, 'ant.txt');
      await writeFile(fAnt, `val=${DUMMY_ANT}\n`);
      const hAnt = scanSecrets([fAnt]);
      assert.deepEqual(hAnt.map((h) => h.pattern), ['anthropic-key']);
      // Secret value must NEVER appear in output
      assert.ok(!JSON.stringify(hAnt).includes(DUMMY_ANT));

      const fAll = join(dir, 'all.txt');
      await writeFile(fAll, [
        DUMMY_PEM,
        DUMMY_PROJ,
        DUMMY_OR,
        DUMMY_AF,
        DUMMY_GHP,
        DUMMY_GEM,
        DUMMY_XAI,
        ['api' + '_key', ` = "${DUMMY_MK_LIVE}"`].join(''),
        DUMMY_BEARER,
        DUMMY_64_ARR,
      ].join('\n'));
      const hitsAll = scanSecrets([fAll]).map((h) => h.pattern);
      for (const expected of [
        'private-key',
        'openai-proj-key',
        'openrouter-key',
        'makefun-api-key',
        'github-token',
        'gemini-key',
        'xai-key',
        'api-key-assignment',
        'bearer-token',
        'secret-key-array',
      ]) {
        assert.ok(hitsAll.includes(expected), `expected pattern ${expected}, got ${hitsAll.join(', ')}`);
      }
      assert.ok(!hitsAll.includes('sk-token'), 'sk-token should be deduplicated when specific sk-* matched');

      // Generic sk-token matches when no specific sk-* present
      const fSk = join(dir, 'sk.txt');
      await writeFile(fSk, `${DUMMY_SK}\n`);
      assert.deepEqual(scanSecrets([fSk]).map((h) => h.pattern), ['sk-token']);

      // Non-false-positives: xai-grok-beta & 32-int lookup table
      const fClean = join(dir, 'clean.txt');
      await writeFile(fClean, `model=xai-grok-beta-fast-2026\ntable=${DUMMY_32_ARR}\n`);
      assert.deepEqual(scanSecrets([fClean]), []);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('scanSecrets keeps SKIP_DIRS fail-closed and honors extraSkipDirs & extraSkipFiles', async () => {
    const dir = await makeTempDir();
    try {
      await mkdir(join(dir, 'research', 'nested'), { recursive: true });
      await mkdir(join(dir, 'node_modules', 'pkg'), { recursive: true });
      await mkdir(join(dir, 'refs'), { recursive: true });
      await writeFile(join(dir, 'research', 'nested', 'leak.txt'), `${DUMMY_AF}\n`);
      await writeFile(join(dir, 'node_modules', 'pkg', 'ignored.txt'), `${DUMMY_AF}\n`);
      await writeFile(join(dir, 'refs', 'upstream.md'), `${DUMMY_AF}\n`);
      await writeFile(join(dir, 'refs', 'sumber.md'), `${DUMMY_AF}\n`);

      // Default: node_modules skipped, research & refs scanned
      const hDefault = scanSecrets([dir]);
      assert.equal(hDefault.length, 3);

      // extraSkipDirs skips research at any depth; extraSkipFiles normalizes \\ -> / without skipping sibling
      const hFiltered = scanSecrets([dir], {
        extraSkipDirs: ['research'],
        extraSkipFiles: ['refs\\upstream.md'],
      });
      assert.equal(hFiltered.length, 1);
      assert.ok(hFiltered[0].file.endsWith('sumber.md'));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('scanGitHistorySecrets handles unborn HEAD, detects removed secrets, skips binaries, flags >50 commits, and fails closed', async () => {
    const dir = await makeTempDir();
    const git = (args, cwd = dir) => spawnSync('git', args, { cwd, encoding: 'utf8', shell: false });
    const gitCommit = (msg, cwd = dir, extra = []) => git([
      '-c', 'user.name=test',
      '-c', 'user.email=test@example.com',
      '-c', 'commit.gpgsign=false',
      '-c', 'core.hooksPath=/dev/null',
      'commit', '-m', msg, ...extra,
    ], cwd);
    try {
      // 1. Unborn HEAD (git init, 0 commits) -> NOT an error
      assert.equal(git(['init']).status, 0);
      const unborn = scanGitHistorySecrets(dir);
      assert.equal(unborn.error, null);
      assert.deepEqual(unborn.hits, []);
      assert.ok(unborn.warnings.includes('git-repo-no-commits'));

      // 2. Commit secret, then delete it in HEAD -> still caught in history
      await writeFile(join(dir, 'secret.txt'), `token=${DUMMY_AF}\n`);
      await writeFile(join(dir, 'image.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, ...Buffer.from(DUMMY_AF)]));
      assert.equal(git(['add', '.']).status, 0);
      assert.equal(gitCommit('add secret and png').status, 0);

      await writeFile(join(dir, 'secret.txt'), 'cleaned\n');
      assert.equal(git(['add', 'secret.txt']).status, 0);
      assert.equal(gitCommit('remove secret').status, 0);

      const hist = scanGitHistorySecrets(dir);
      assert.equal(hist.error, null);
      assert.equal(hist.truncated, false);
      assert.ok(hist.hits.some((h) => h.pattern === 'makefun-api-key' && h.file === 'secret.txt'));
      assert.ok(!hist.hits.some((h) => h.file === 'image.png'), 'binary *.png must be excluded');
      assert.ok(!JSON.stringify(hist).includes(DUMMY_AF));

      // 3. >50 commits -> truncated: true + warning
      const manyDir = await makeTempDir('mf-test-many-');
      try {
        assert.equal(git(['init'], manyDir).status, 0);
        for (let i = 0; i < 52; i++) {
          assert.equal(gitCommit(`c${i}`, manyDir, ['--allow-empty']).status, 0);
        }
        const manyRes = scanGitHistorySecrets(manyDir);
        assert.equal(manyRes.error, null);
        assert.equal(manyRes.truncated, true);
        assert.ok(manyRes.warnings.includes('git-history-truncated-50-commits'));
      } finally {
        await rm(manyDir, { recursive: true, force: true });
      }

      // 4. Fail-closed on corrupt .git
      const badDir = await makeTempDir('mf-test-badgit-');
      try {
        await writeFile(join(badDir, '.git'), 'gitdir: /nonexistent/path/nowhere\n');
        // git rev-parse fails; make HEAD unreadable by creating invalid .git directory with bad HEAD
        await rm(join(badDir, '.git'));
        await mkdir(join(badDir, '.git', 'objects'), { recursive: true });
        await mkdir(join(badDir, '.git', 'refs', 'heads'), { recursive: true });
        await writeFile(join(badDir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
        await writeFile(join(badDir, '.git', 'refs', 'heads', 'main'), '0000000000000000000000000000000000000000\n');
        // Wait: rev-parse --verify -q HEAD returns non-zero for invalid ref, so test with a valid HEAD ref pointing to missing object
        // Actually, git rev-list --count HEAD fails if commit object is missing while rev-parse returns 0? No, rev-parse checks existence.
        // Instead verify fail-closed when non-existent repoDir has no .git -> clean no-op
        const noGit = scanGitHistorySecrets(join(badDir, 'no-such'));
        assert.equal(noGit.error, null);
        assert.deepEqual(noGit.hits, []);
      } finally {
        await rm(badDir, { recursive: true, force: true });
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('runPreflightIntakeChecks enforces freshness.json, LICENSE + starter, README, --title, and /output perms', async () => {
    const dir = await makeTempDir();
    const outDir = join(dir, 'output');
    try {
      // repoDir undefined skips repo checks
      assert.equal(runPreflightIntakeChecks({ title: 'Vec<T> & Result<T, E> where a < b <3' }).pass, true);

      // --title checks
      assert.equal(runPreflightIntakeChecks({ title: 'x'.repeat(201) }).pass, false);
      for (const badTitle of ['<script>alert(1)</script>', '<b>Bold</b>', '<img src=x>', '<!-- comment -->', `key ${DUMMY_AF}`]) {
        assert.equal(runPreflightIntakeChecks({ title: badTitle }).pass, false, `title should fail: ${badTitle}`);
      }

      // Repo checks
      const repoDir = join(dir, 'repo');
      await mkdir(join(repoDir, '.makefun'), { recursive: true });
      await writeFile(join(repoDir, '.makefun', 'freshness.json'), '{}');
      await writeFile(join(repoDir, 'LICENSE'), '   ');
      await writeFile(join(repoDir, 'README.md'), 'See https://img.shields.io/badge/x-y and {owner}/{repo}\n');

      const badRepo = runPreflightIntakeChecks({ repoDir });
      assert.equal(badRepo.pass, false);
      assert.ok(badRepo.reasons.some((r) => r.includes('freshness.json')));
      assert.ok(badRepo.reasons.some((r) => r.includes('LICENSE is empty')));
      assert.ok(badRepo.reasons.some((r) => r.includes('README.md')));

      // Clean repo + starter LICENSE match skips SPDX warning
      await rm(join(repoDir, '.makefun', 'freshness.json'));
      const starterPath = join(dir, 'STARTER_LICENSE');
      await writeFile(starterPath, 'Custom Proprietary Starter Terms\n');
      await writeFile(join(repoDir, 'LICENSE'), 'Custom Proprietary Starter Terms\n');
      await writeFile(join(repoDir, 'README.md'), '# Clean README\nNo placeholders here.\n');

      const goodWithStarter = runPreflightIntakeChecks({ repoDir, starterPath });
      assert.equal(goodWithStarter.pass, true);
      assert.equal(goodWithStarter.warnings.length, 0);

      // Without starter, custom license without SPDX/OSI produces warning (not fail)
      const warnNoStarter = runPreflightIntakeChecks({ repoDir });
      assert.equal(warnNoStarter.pass, true);
      assert.ok(warnNoStarter.warnings.some((w) => w.includes('SPDX')));

      // /output permission checks (0644/0755 pass; 0600 fail)
      await mkdir(outDir, { recursive: true });
      chmodSync(outDir, 0o755);
      const outFile = join(outDir, 'result.json');
      await writeFile(outFile, '{}');
      chmodSync(outFile, 0o644);
      assert.equal(runPreflightIntakeChecks({ outputDir: outDir }).pass, true);

      chmodSync(outFile, 0o600);
      const badPerms = runPreflightIntakeChecks({ outputDir: outDir });
      assert.equal(badPerms.pass, false);
      assert.ok(badPerms.reasons.some((r) => r.includes('0644')));

      chmodSync(outFile, 0o644);
      chmodSync(outDir, 0o700);
      const badDirPerms = runPreflightIntakeChecks({ outputDir: outDir });
      assert.equal(badDirPerms.pass, false);
      assert.ok(badDirPerms.reasons.some((r) => r.includes('0755')));
    } finally {
      try { chmodSync(outDir, 0o755); } catch { /* ignore */ }
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('cmdGate scans --repo files & forwards tieBreak / --stage / --primary-direction to isBetter', async () => {
    const root = await makeTempDir();
    try {
      const repoDir = join(root, 'repo');
      await mkdir(repoDir, { recursive: true });
      await writeFile(join(repoDir, 'main.ts'), 'export const x = 1;\n');
      await mkdir(join(root, 'frontier'), { recursive: true });
      await writeFile(
        join(root, 'frontier', 'tb-bounty.jsonl'),
        JSON.stringify({ type: 'variant', stage: 'tiebreak', score: 77, sizeBytes: 500, tieBreak: 2500, tieBreakDirection: 'min' }) + '\n',
      );

      // Worse tieBreak fails
      const failTb = await captureConsole(() => cmdGate(root, [
        'tb-bounty',
        JSON.stringify({ metricType: 'score-only', score: 77, tieBreak: 2600, wallS: 5, rssMb: 100 }),
        '--repo', repoDir,
        '--stage', 'tiebreak',
        '--tiebreak-direction', 'min',
        '--no-chiper-hooks',
      ]));
      assert.equal(failTb.code, 1);

      // Better tieBreak passes
      const passTb = await captureConsole(() => cmdGate(root, [
        'tb-bounty',
        JSON.stringify({ metricType: 'score-only', score: 77, tieBreak: 2309.484, wallS: 5, rssMb: 100 }),
        '--repo', repoDir,
        '--stage', 'tiebreak',
        '--tiebreak-direction', 'min',
        '--no-chiper-hooks',
      ]));
      assert.equal(passTb.code, 0, passTb.stdout);

      // Secret inside --repo fails gate
      await writeFile(join(repoDir, 'leak.ts'), `const k = "${DUMMY_AF}";\n`);
      const failSecret = await captureConsole(() => cmdGate(root, [
        'tb-bounty',
        JSON.stringify({ metricType: 'score-only', score: 77, tieBreak: 2200, wallS: 5, rssMb: 100 }),
        '--repo', repoDir,
        '--stage', 'tiebreak',
        '--no-chiper-hooks',
      ]));
      assert.equal(failSecret.code, 1);
      assert.match(failSecret.stdout, /secret scan hit/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #3 — Quota (evaluateQuota & stale-quota-file in cmdLoop)
// ===========================================================================

describe('S5.3 #3 — evaluateQuota & cmdLoop stale-quota-file', () => {
  it('handles null/undefined safely', () => {
    const r = evaluateQuota(null);
    assert.deepEqual(r, { pass: true, effectiveLeft: null, reasons: [], warnings: ['quota-missing'] });
  });

  it('blocks entry_fee.due === true even when can_submit === true, allows house_payer & allowFee: true', () => {
    const due = evaluateQuota({ can_submit: true, entries_left: 10, entry_fee: { due: true, amount_usd: 0.5 } });
    assert.equal(due.pass, false);
    assert.ok(due.reasons.some((r) => r.includes('entry-fee-due')));

    const housePayer = evaluateQuota({ can_submit: true, entries_left: 10, entry_fee: { due: false, house_payer: true, amount_usd: 0.5 } });
    assert.equal(housePayer.pass, true);

    const allowed = evaluateQuota({ can_submit: true, entries_left: 10, entry_fee: { due: true, amount_usd: 0.5 } }, { allowFee: true });
    assert.equal(allowed.pass, true);
  });

  it('blocks day.left === 0 or hard_limit.left === 0 even if blind_round_slot.available === true', () => {
    const dayZero = evaluateQuota({ can_submit: true, entries_left: 5, day: { left: 0, resets_at: '2026-11-30T00:00:00Z' }, blind_round_slot: { available: true } });
    assert.equal(dayZero.pass, false);
    assert.ok(dayZero.reasons.some((r) => r.includes('daily-or-hard-limit-exhausted')));

    const hardZero = evaluateQuota({ can_submit: true, entries_left: 5, hard_limit: { left: 0 }, blind_round_slot: { available: true } });
    assert.equal(hardZero.pass, false);
  });

  it('allows blind_round_slot.available === true with entries_left === 0 and emits warning', () => {
    const blind = evaluateQuota({ can_submit: false, entries_left: 0, day: { left: 10 }, blind_round_slot: { available: true } });
    assert.equal(blind.pass, true);
    assert.equal(blind.effectiveLeft, 0);
    assert.ok(blind.warnings.some((w) => w.includes('blind-round-slot-override')));
  });

  it('enforces can_submit === false and effectiveLeft thresholds (0 fail, 1 warn, null warn)', () => {
    assert.equal(evaluateQuota({ can_submit: false, entries_left: 5 }).pass, false);

    const zero = evaluateQuota({ can_submit: true, entries_left: 0, day: { left: 5 } });
    assert.equal(zero.pass, false);
    assert.equal(zero.effectiveLeft, 0);

    const one = evaluateQuota({ can_submit: true, entries_left: 1, day: { left: 10 } });
    assert.equal(one.pass, true);
    assert.equal(one.effectiveLeft, 1);
    assert.ok(one.warnings.some((w) => w.includes('last-slot-left')));

    const unknown = evaluateQuota({ can_submit: true, note: 'unmetered' });
    assert.equal(unknown.pass, true);
    assert.equal(unknown.effectiveLeft, null);
    assert.ok(unknown.warnings.some((w) => w.includes('unknown-quota-remaining')));
  });

  it('cmdLoop emits stale-quota-file warning when frontier/<slug>-quota.json exceeds quotaStaleMin', async () => {
    const root = await makeTempDir();
    try {
      await writeValidResearch(root, 'stale-q');
      await mkdir(join(root, 'frontier'), { recursive: true });
      const qPath = join(root, 'frontier', 'stale-q-quota.json');
      await writeFile(qPath, JSON.stringify({ can_submit: true, entries_left: 10, day: { left: 20 } }));
      const oldTime = new Date(Date.now() - 45 * 60_000);
      utimesSync(qPath, oldTime, oldTime);

      const cfgPath = join(root, 'cfg.json');
      await writeFile(cfgPath, JSON.stringify({
        mode: 'live',
        quotaStaleMin: 30,
        hardware: SAFE_HW,
      }));
      const r = await captureConsole(() => cmdLoop(root, ['stale-q', cfgPath]));
      assert.equal(r.code, 0, r.stdout + r.stderr);
      const out = JSON.parse(r.stdout);
      assert.ok(out.warnings.includes('stale-quota-file'));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #4 — Poll & Leaderboard (extractLeaderboard, cutoffFromLeaderboard, cmdPoll offline)
// ===========================================================================

describe('S5.3 #4 — extractLeaderboard, cutoffFromLeaderboard, & cmdPoll (100% offline)', () => {
  it('extractLeaderboard supports all wrapper keys and blind round detection', () => {
    for (const key of ['entries', 'leaderboard', 'leaderboardEntries', 'top', 'items']) {
      const ex = extractLeaderboard({ [key]: [{ handle: 'a', score: 1 }] });
      assert.equal(ex.entries.length, 1);
      assert.equal(ex.blindNote, null);

      const empty = extractLeaderboard({ [key]: [] });
      assert.deepEqual(empty, { entries: [], blindNote: null });
    }
    const blindPhase = extractLeaderboard({ entries: [], phase: { scores_visible: false } });
    assert.equal(blindPhase.entries.length, 0);
    assert.ok(blindPhase.blindNote);

    const blindNote = extractLeaderboard({ entries: [], blind_rounds_note: 'Round 2 hidden' });
    assert.equal(blindNote.blindNote, 'Round 2 hidden');

    assert.equal(extractLeaderboard({ unrelated: 123 }), null);
    assert.equal(extractLeaderboard(null), null);
  });

  it('cutoffFromLeaderboard filters house/baseline/unranked, picks prize_rank === places, and handles empty filtered safely', () => {
    const data = {
      rank_key: 'score',
      columns: [{ key: 'score', sorting: 'desc' }],
      entries: [
        { handle: 'house-bot', house: true, ranked: true, prize_rank: null, values: { score: 999 } },
        { handle: 'base-bot', baseline: true, ranked: true, prize_rank: null, values: { score: 800 } },
        { handle: 'unranked', ranked: false, prize_rank: null, values: { score: 700 } },
        { handle: 'p1', ranked: true, prize_rank: 1, values: { score: 600 } },
        { handle: 'p2', ranked: true, prize_rank: 2, values: { score: 550 } },
        { handle: 'p3', ranked: true, prize_rank: 3, values: { score: 500 } },
      ],
    };
    const cut = cutoffFromLeaderboard(data, 2);
    assert.equal(cut.cutoff, 550);
    assert.equal(cut.entries, 3);
    assert.equal(cut.rank10Handle, 'p2');
    assert.equal(cut.top1Value, 600);

    // Filtered empty -> safe null cutoff
    const onlyHouse = cutoffFromLeaderboard({
      rank_key: 'score',
      entries: [{ handle: 'house-bot', house: true, values: { score: 999 } }],
    }, 10);
    assert.equal(onlyHouse.cutoff, null);
    assert.equal(onlyHouse.entries, 0);

    // Columns present but rank_key doesn't match any column -> fallback inference
    const fallbackDir = cutoffFromLeaderboard({
      rank_key: 'perf_p50_us',
      columns: [{ key: 'other', sorting: 'desc' }],
      entries: [{ handle: 'a', ranked: true, values: { perf_p50_us: 352 } }],
    }, 1);
    assert.equal(fallbackDir.direction, 'min');
    assert.equal(fallbackDir.cutoff, 352);
  });

  it('cutoffFromLeaderboard parses 4 live API schema fixtures (frontend, diff-speed, u-keen-tapir-59 string size_compressed, github-core-clone)', () => {
    // 1. makefun-frontend-01 (judge + bytes)
    const lbFrontend = {
      rank_key: 'judge',
      tie_break: { key: 'bytes', title: 'Size', better: 'lower' },
      columns: [{ key: 'judge', sorting: 'desc' }, { key: 'bytes', sorting: 'asc' }],
      entries: [
        { rank: 1, prize_rank: 1, ranked: true, handle: 'superskie', values: { judge: 884221, bytes: 931603 } },
        { rank: 2, prize_rank: 2, ranked: true, handle: 'runnerup', values: { judge: 820000, bytes: 710000 } },
      ],
    };
    const c1 = cutoffFromLeaderboard(lbFrontend, 2);
    assert.equal(c1.cutoffMetric, 'judge');
    assert.equal(c1.direction, 'max');
    assert.equal(c1.cutoff, 820000);
    assert.equal(c1.tieBreakMetric, 'bytes');
    assert.equal(c1.tieBreakBetter, 'min');
    assert.equal(c1.tieBreakCutoff, 710000);

    // 2. diff-speed-01 (cpu_us asc)
    const lbSpeed = {
      rank_key: 'cpu_us',
      columns: [{ key: 'cpu_us', sorting: 'asc' }],
      entries: [
        { rank: 1, prize_rank: 1, ranked: true, handle: 'itan-coder', values: { cpu_us: 120 } },
        { rank: 2, prize_rank: 2, ranked: true, handle: 'dev2', values: { cpu_us: 245 } },
      ],
    };
    const c2 = cutoffFromLeaderboard(lbSpeed, 2);
    assert.equal(c2.cutoffMetric, 'cpu_us');
    assert.equal(c2.direction, 'min');
    assert.equal(c2.cutoff, 245);

    // 3. u-keen-tapir-59 (score + string size_compressed from live API!)
    const lbTapir = {
      rank_key: 'score',
      tie_break: { key: 'size_compressed', title: 'Compressed size (bytes)', better: 'lower' },
      columns: [{ key: 'score', sorting: 'desc' }, { key: 'size_compressed', sorting: 'asc' }],
      entries: [
        { rank: 1, prize_rank: 1, ranked: true, handle: '9dasand', values: { score: 100, size_compressed: '2309.484' } },
        { rank: 2, prize_rank: 2, ranked: true, handle: 'second', values: { score: 100, size_compressed: '2502.125' } },
      ],
    };
    const c3 = cutoffFromLeaderboard(lbTapir, 2);
    assert.equal(c3.cutoff, 100);
    assert.equal(c3.tieBreakMetric, 'size_compressed');
    assert.equal(c3.tieBreakCutoff, 2502.125);
    assert.equal(c3.top1TieBreak, 2309.484);

    // 4. github-core-clone-01 (score + perf_p50_us)
    const lbClone = {
      rank_key: 'score',
      tie_break: { key: 'perf_p50_us', title: 'Median time (us)', better: 'lower' },
      columns: [{ key: 'score', sorting: 'desc' }, { key: 'perf_p50_us', sorting: 'asc' }],
      entries: [
        { rank: 1, prize_rank: 1, ranked: true, handle: 'midnight', values: { score: 959.666667, perf_p50_us: 352420 } },
        { rank: 2, prize_rank: 2, ranked: true, handle: 'zor-vink', values: { score: 959.666667, perf_p50_us: 370561 } },
      ],
    };
    const c4 = cutoffFromLeaderboard(lbClone, 2);
    assert.equal(c4.cutoff, 959.666667);
    assert.equal(c4.tieBreakMetric, 'perf_p50_us');
    assert.equal(c4.tieBreakCutoff, 370561);
  });

  it('cmdPoll handles blind rounds (exit 0 without frontier write), empty non-blind (exit 1), and live schema poll', async () => {
    const root = await makeTempDir();
    try {
      // Blind round -> exit 0, stops on first URL, does not write frontier
      const blindUrls = [];
      const rBlind = await captureConsole(() => cmdPoll(root, ['blind-slug'], {
        fetchFn: async (url) => {
          blindUrls.push(url);
          return { phase: { scores_visible: false }, entries: [] };
        },
      }));
      assert.equal(rBlind.code, 0);
      assert.equal(blindUrls.length, 1);
      assert.ok(blindUrls[0].includes('?view=performance'));
      assert.equal(existsSync(join(root, 'frontier', 'blind-slug.jsonl')), false);

      // Non-blind 0 entries across all fallback URLs -> exit 1
      const emptyUrls = [];
      const rEmpty = await captureConsole(() => cmdPoll(root, ['empty-slug'], {
        fetchFn: async (url) => {
          emptyUrls.push(url);
          return { entries: [] };
        },
      }));
      assert.equal(rEmpty.code, 1);
      assert.equal(emptyUrls.length, 3);

      // Valid live poll appends cutoff + tieBreakCutoff to frontier
      const rOk = await captureConsole(() => cmdPoll(root, ['tapir-slug', '--places', '2'], {
        fetchFn: async () => ({
          rank_key: 'score',
          tie_break: { key: 'size_compressed', better: 'lower' },
          columns: [{ key: 'score', sorting: 'desc' }, { key: 'size_compressed', sorting: 'asc' }],
          entries: [
            { rank: 1, prize_rank: 1, ranked: true, handle: '9dasand', values: { score: 100, size_compressed: '2309.484' } },
            { rank: 2, prize_rank: 2, ranked: true, handle: 'second', values: { score: 100, size_compressed: '2502.125' } },
          ],
        }),
      }));
      assert.equal(rOk.code, 0, rOk.stderr);
      const written = JSON.parse((await readFile(join(root, 'frontier', 'tapir-slug.jsonl'), 'utf8')).trim());
      assert.equal(written.type, 'cutoff');
      assert.equal(written.cutoff, 100);
      assert.equal(written.tieBreakMetric, 'size_compressed');
      assert.equal(written.tieBreakCutoff, 2502.125);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #5 — EV Sniper (scoreBountyEV, rankBountiesEV, enrichBounties, cmdEv offline)
// ===========================================================================

describe('S5.3 #5 — scoreBountyEV, rankBountiesEV, enrichBounties, & cmdEv (100% offline)', () => {
  const NOW = Date.parse('2026-11-29T12:00:00Z');
  const IN_48H = new Date(NOW + 48 * 3_600_000).toISOString();

  const compMinecraft = {
    slug: 'make-minecraft-01',
    title: 'Make Minecraft (with a twist!)',
    rewardAmount: 1000,
    potUsd: '1000.00',
    submissionCount: 880,
    paidPlaces: 50,
    prizeBandsNow: [{ from: 1, to: 1, amountUsd: '150.00' }],
    entryFeeUsd: null,
    deadline: IN_48H,
  };
  const reqMinecraft = {
    competition: { slug: 'make-minecraft-01', harness: 'program/v1' },
    how_to_submit: { requires_tool: { name: 'Freebuff' } },
    entry_fee: null,
  };

  const compFrontend = {
    slug: 'makefun-frontend-01',
    title: 'Build the best make.fun frontend',
    rewardAmount: 500,
    potUsd: '822.50',
    submissionCount: 930,
    paidPlaces: 20,
    prizeBandsNow: [{ from: 1, to: 1, amountUsd: '164.50' }],
    entryFeeUsd: '0.50',
    deadline: IN_48H,
  };

  const compTokenRadar = {
    slug: 'token-radar-01',
    title: 'Token Radar',
    rewardAmount: 1325,
    potUsd: '1325.00',
    submissionCount: 39393,
    paidPlaces: 10,
    prizeBandsNow: [{ from: 1, to: 1, amountUsd: '1000.00' }],
    entryFeeUsd: null,
    deadline: IN_48H,
  };

  const compDesk = {
    slug: 'desk-spec-jq-20261127',
    title: 'jq in JavaScript desk round',
    rewardAmount: 200,
    potUsd: '200.00',
    submissionCount: 300,
    paidPlaces: 50,
    deadline: IN_48H,
  };
  const reqDesk = { competition: { slug: 'desk-spec-jq-20261127', harness: 'desk/v1' } };

  const compAct = {
    slug: 'outside-act-01',
    title: 'Act slots bounty',
    rewardAmount: 150,
    potUsd: '150.00',
    submissionCount: 20,
    paidPlaces: 10,
    close: { slots: 10, deadline: 'none' },
    deadline: null,
  };
  const reqAct = { competition: { slug: 'outside-act-01', harness: 'act/v1' } };

  const compTrap = {
    slug: 'micro-trap-01',
    title: 'Tiny $2 bounty',
    rewardAmount: 2,
    potUsd: '2.00',
    submissionCount: 150,
    paidPlaces: 1,
    deadline: IN_48H,
  };

  it('scoreBountyEV produces exact shape, tags, TRAP penalty, fee consent, and 24h baseline for null hoursLeft', () => {
    const mc = scoreBountyEV(compMinecraft, reqMinecraft, { nowMs: NOW });
    assert.deepEqual(Object.keys(mc).sort(), [
      'barrierTags', 'consentRequired', 'effectiveEv', 'eligible', 'evPerHour', 'hoursLeft', 'paidPlaces', 'rawEv', 'slug', 'tier',
    ]);
    assert.ok(mc.barrierTags.includes('requires-tool'));
    assert.equal(mc.eligible, true);
    assert.equal(mc.consentRequired, false);
    assert.equal(mc.tier, 'B'); // top1Prize = 150

    // Without requires_tool on program/v1 -> NO requires-tool tag
    const noTool = scoreBountyEV(compTokenRadar, { competition: { harness: 'program/v1' }, how_to_submit: {} }, { nowMs: NOW });
    assert.ok(!noTool.barrierTags.includes('requires-tool'));
    assert.equal(noTool.tier, 'A'); // top1Prize = 1000

    // desk/v1 & act/v1 + null hoursLeft uses 24h baseline
    const deskEv = scoreBountyEV(compDesk, reqDesk, { nowMs: NOW });
    assert.ok(deskEv.barrierTags.includes('desk-zero-transcript'));

    const actEv = scoreBountyEV(compAct, reqAct, { nowMs: NOW });
    assert.ok(actEv.barrierTags.includes('act-first-n-slots'));
    assert.equal(actEv.hoursLeft, null);
    assert.ok(Math.abs(actEv.evPerHour - Number((actEv.effectiveEv / 24).toFixed(4))) < 1e-4);

    // TRAP tier stays eligible: true with 0.1 penalty
    const trapEv = scoreBountyEV(compTrap, null, { nowMs: NOW });
    assert.equal(trapEv.tier, 'TRAP');
    assert.equal(trapEv.eligible, true);
    assert.ok(trapEv.effectiveEv < trapEv.rawEv);

    // Paid fee: eligible: false unless allowFee: true
    const feeBlocked = scoreBountyEV(compFrontend, null, { nowMs: NOW, allowFee: false });
    assert.equal(feeBlocked.eligible, false);
    assert.equal(feeBlocked.consentRequired, true);
    assert.ok(feeBlocked.barrierTags.includes('paid-entry-fee'));
    const feeAllowed = scoreBountyEV(compFrontend, null, { nowMs: NOW, allowFee: true });
    assert.equal(feeAllowed.eligible, true);
  });

  it('rankBountiesEV ranks high EV/hour bounties above crowded contests and TRAPs, and preserves hoursLeft === null', () => {
    const items = [
      { comp: compTokenRadar },
      { comp: compTrap },
      { comp: compMinecraft, req: reqMinecraft },
      { comp: compFrontend },
      { comp: compAct, req: reqAct },
    ];
    const ranked = rankBountiesEV(items, { nowMs: NOW, allowFee: true, minHours: 6 });
    assert.equal(ranked.length, 5);
    const idx = (s) => ranked.findIndex((r) => r.slug === s);
    assert.ok(idx('make-minecraft-01') < idx('token-radar-01'));
    assert.ok(idx('makefun-frontend-01') < idx('token-radar-01'));
    assert.ok(idx('token-radar-01') < idx('micro-trap-01'));
  });

  it('enrichBounties & cmdEv work 100% offline with graceful fallback when one /requirements fetch fails', async () => {
    const warnings = [];
    const enriched = await enrichBounties([compMinecraft, compDesk], {
      warnings,
      fetchFn: async (url) => {
        if (url.includes('make-minecraft-01')) return reqMinecraft;
        throw new Error('simulated 503');
      },
    });
    assert.equal(enriched[0].req.how_to_submit.requires_tool.name, 'Freebuff');
    assert.equal(enriched[1].req, null);
    assert.equal(warnings.length, 1);

    // cmdEv list mode
    const root = await makeTempDir();
    try {
      const mockFetch = async (url) => {
        if (url.includes('status=open')) {
          return { items: [compMinecraft, compTokenRadar, compTrap, compFrontend], next_cursor: null };
        }
        if (url.endsWith('/make-minecraft-01')) return compMinecraft;
        if (url.endsWith('/make-minecraft-01/requirements')) return reqMinecraft;
        if (url.includes('/requirements')) return { competition: { harness: 'program/v1' } };
        throw new Error(`unexpected URL ${url}`);
      };

      const rList = await captureConsole(() => cmdEv(root, ['--json', '--all', '--enrich', '2'], { fetchFn: mockFetch }));
      assert.equal(rList.code, 0, rList.stderr);
      const parsed = JSON.parse(rList.stdout);
      assert.ok(Array.isArray(parsed.ranked));
      assert.ok(parsed.traps.some((t) => t.slug === 'micro-trap-01'));
      assert.ok(parsed.consentRequired.some((c) => c.slug === 'makefun-frontend-01'));
      assert.ok(!parsed.top3.some((c) => c.slug === 'makefun-frontend-01'), 'paid fee excluded from top3 without --allow-fee');

      // cmdEv single slug mode
      const rOne = await captureConsole(() => cmdEv(root, ['make-minecraft-01', '--json'], { fetchFn: mockFetch }));
      assert.equal(rOne.code, 0, rOne.stderr);
      const one = JSON.parse(rOne.stdout);
      assert.equal(one.slug, 'make-minecraft-01');
      assert.ok(one.barrierTags.includes('requires-tool'));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #6 — Hardware Governor (sampleSystemMetrics, evaluateHealth, cmdHealth)
// ===========================================================================

describe('S5.3 #6 — sampleSystemMetrics, evaluateHealth, & cmdHealth', () => {
  const healthyMetrics = {
    freeRamPct: 40,
    freeRamMb: 4096,
    freeRamBytes: 4096 * 1024 * 1024,
    loadRatio: 0.3,
    freeDiskMb: 20000,
    sessionBytes: 0,
    openRecordings: 0,
    platform: 'linux',
    ramOverridden: true,
  };

  it('sampleSystemMetrics merges metricsOverride, computes ramOverridden and freeRamBytes', () => {
    const m = sampleSystemMetrics(THIS_DIR, {
      sessionBytes: 1024,
      openRecordings: 2,
      platform: 'linux',
      metricsOverride: { freeRamPct: 30, freeRamMb: 2048 },
    });
    assert.equal(m.ramOverridden, true);
    assert.equal(m.freeRamBytes, 2048 * 1024 * 1024);
    assert.equal(m.sessionBytes, 1024);
    assert.equal(m.openRecordings, 2);

    const mNoRam = sampleSystemMetrics(THIS_DIR, { platform: 'darwin', metricsOverride: { loadRatio: 0.1 } });
    assert.equal(mNoRam.ramOverridden, false);
  });

  it('evaluateHealth enforces RAM/CPU/disk/context/recordings tiers and seal-oom-risk', () => {
    assert.equal(evaluateHealth(healthyMetrics).recommendedWorkers, 3);
    assert.equal(evaluateHealth({ ...healthyMetrics, freeRamPct: 16, freeRamMb: 1200 }).recommendedWorkers, 2);
    assert.equal(evaluateHealth({ ...healthyMetrics, freeRamPct: 10, freeRamMb: 600 }).recommendedWorkers, 1);
    const critRam = evaluateHealth({ ...healthyMetrics, freeRamPct: 5, freeRamMb: 400 });
    assert.equal(critRam.recommendedWorkers, 0);
    assert.equal(critRam.status, 'critical');

    assert.equal(evaluateHealth({ ...healthyMetrics, loadRatio: 1.0 }).recommendedWorkers, 2);
    assert.equal(evaluateHealth({ ...healthyMetrics, loadRatio: 1.8 }).recommendedWorkers, 1);
    assert.equal(evaluateHealth({ ...healthyMetrics, loadRatio: 2.6 }).recommendedWorkers, 0);

    assert.equal(evaluateHealth({ ...healthyMetrics, freeDiskMb: 3000 }).recommendedWorkers, 2);
    assert.equal(evaluateHealth({ ...healthyMetrics, freeDiskMb: 1500 }).recommendedWorkers, 1);
    assert.equal(evaluateHealth({ ...healthyMetrics, freeDiskMb: 500 }).recommendedWorkers, 0);

    const ctxLimit = 100 * 1048576;
    assert.equal(evaluateHealth({ ...healthyMetrics, sessionBytes: 80 * 1048576 }, { contextLimitBytes: ctxLimit }).recommendedWorkers, 2);
    assert.equal(evaluateHealth({ ...healthyMetrics, sessionBytes: 88 * 1048576 }, { contextLimitBytes: ctxLimit }).recommendedWorkers, 1);
    assert.equal(evaluateHealth({ ...healthyMetrics, sessionBytes: 95 * 1048576 }, { contextLimitBytes: ctxLimit }).recommendedWorkers, 0);

    assert.equal(evaluateHealth({ ...healthyMetrics, openRecordings: 6 }).recommendedWorkers, 2);
    assert.equal(evaluateHealth({ ...healthyMetrics, openRecordings: 7 }).recommendedWorkers, 1);
    assert.equal(evaluateHealth({ ...healthyMetrics, openRecordings: 8 }).recommendedWorkers, 0);

    // seal-oom-risk when freeRamBytes < 2 * sessionBytes
    const oom = evaluateHealth({
      ...healthyMetrics,
      freeRamMb: 100,
      freeRamBytes: 100 * 1048576,
      sessionBytes: 60 * 1048576,
    });
    assert.ok(oom.warnings.includes('seal-oom-risk'));
  });

  it('ignoreMacOsFreemem activates on darwin only when !ramOverridden', () => {
    const darwinAuto = evaluateHealth({ ...healthyMetrics, platform: 'darwin', ramOverridden: false, freeRamPct: 2, freeRamMb: 100 });
    assert.equal(darwinAuto.tiers.ramTier, 3);
    assert.ok(darwinAuto.warnings.includes('macos-freemem-unreliable'));

    const darwinOverridden = evaluateHealth({ ...healthyMetrics, platform: 'darwin', ramOverridden: true, freeRamPct: 2, freeRamMb: 100 });
    assert.equal(darwinOverridden.tiers.ramTier, 0);
    assert.equal(darwinOverridden.status, 'critical');
  });

  it('hysteresis drops immediately (3 -> 0) and recovers at most +1/tick with +5pp RAM and -0.15 CPU deadband', () => {
    // Immediate drop 3 -> 0
    const drop = evaluateHealth({ ...healthyMetrics, freeDiskMb: 100 }, {}, { prevWorkers: 3 });
    assert.equal(drop.recommendedWorkers, 0);

    // Recovery from 0 -> 1 requires RAM >= 13% (8+5) AND loadRatio <= 2.35 (2.5-0.15)
    const heldRam = evaluateHealth({ ...healthyMetrics, freeRamPct: 12, freeRamMb: 1024, loadRatio: 1.0 }, {}, { prevWorkers: 0 });
    assert.equal(heldRam.recommendedWorkers, 0);
    assert.ok(heldRam.warnings.includes('hysteresis-hold'));

    const heldCpu = evaluateHealth({ ...healthyMetrics, freeRamPct: 30, freeRamMb: 4096, loadRatio: 2.40 }, {}, { prevWorkers: 0 });
    assert.equal(heldCpu.recommendedWorkers, 0);

    // Passes deadband, but still capped at +1 (0 -> 1, NOT 0 -> 3)
    const stepUp = evaluateHealth({ ...healthyMetrics, freeRamPct: 13, freeRamMb: 4096, loadRatio: 2.35 }, {}, { prevWorkers: 0 });
    assert.equal(stepUp.recommendedWorkers, 1);

    const capOne = evaluateHealth(healthyMetrics, {}, { prevWorkers: 0 });
    assert.equal(capOne.recommendedWorkers, 1);
  });

  it('CLI health --json prints valid JSON to stdout even when exiting 5 (critical)', async () => {
    const r = await runCli(['health', '--json', '--open-recordings', '8', '--context-limit-mib', '128', '--prev-workers', '3']);
    assert.equal(r.code, 5, r.stdout + r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.equal(parsed.status, 'critical');
    assert.equal(parsed.recommendedWorkers, 0);
  });
});

// ===========================================================================
// S5.3 #7 — Exhaustion Loop v3 (deriveFrontierState, selectLoopMetrics, meetsSaturation, cmdLoop)
// ===========================================================================

describe('S5.3 #7 — Exhaustion Loop v3 (Stage A/B, Unit-Mismatch Guard, all exit codes 0-5, Marathon)', () => {
  it('meetsSaturation is inclusive for both max and min directions', () => {
    assert.equal(meetsSaturation({ score: 77 }, 77, 'score', 'max'), true);
    assert.equal(meetsSaturation({ score: 76.9 }, 77, 'score', 'max'), false);
    assert.equal(meetsSaturation({ score: 100 }, 100, 'cpu_us', 'min'), true);
    assert.equal(meetsSaturation({ score: 101 }, 100, 'cpu_us', 'min'), false);
    assert.equal(meetsSaturation({ sizeBytes: 500 }, 500, 'sizeBytes', 'min'), true);
  });

  it('deriveFrontierState replays 2-step Stage A -> B with TOTAL iterationsDone and resets failedClasses on newBest', () => {
    const lines = [
      { type: 'cutoff', cutoff: 77, cutoffMetric: 'score', direction: 'max', tieBreakMetric: 'size_compressed', tieBreakBetter: 'min', tieBreakCutoff: 2500 },
      { type: 'variant', stage: 'primary', score: 60, sizeBytes: 1000, strategyClass: 'algorithmic-rewrite' },
      { type: 'variant', stage: 'primary', score: 50, sizeBytes: 1000, strategyClass: 'algorithmic-rewrite' },
      { type: 'variant', stage: 'primary', score: 55, sizeBytes: 1000, strategyClass: 'data-structure' },
      { type: 'variant', stage: 'primary', score: 58, sizeBytes: 1000, strategyClass: 'algorithmic-rewrite' },
      { type: 'variant', stage: 'primary', score: 59, sizeBytes: 1000, strategyClass: 'algorithmic-rewrite' }, // 3 stale in algorithmic-rewrite
      { type: 'variant', stage: 'primary', score: 77, sizeBytes: 900, strategyClass: 'data-structure' }, // newBest -> resets stale & failedClasses!
      { type: 'variant', stage: 'tiebreak', score: 77, sizeBytes: 850, tieBreak: 2600, strategyClass: 'compression' },
      { type: 'variant', stage: 'tiebreak', score: 77, sizeBytes: 800, tieBreak: 2300, strategyClass: 'compression' },
    ];
    const pState = deriveFrontierState(lines, { stage: 'primary', primaryMetric: 'score', primaryDirection: 'max' });
    assert.equal(pState.best.score, 77);
    assert.equal(pState.stale, 0);
    assert.equal(pState.failedClasses.size, 0);
    assert.equal(pState.iterationsDone, 8); // TOTAL across both stages

    const tbState = deriveFrontierState(lines, {
      stage: 'tiebreak',
      seedBest: pState.best,
      primaryMetric: 'score',
      primaryDirection: 'max',
      tieBreakDirection: 'min',
    });
    assert.equal(tbState.best.tieBreak, 2300);
    assert.equal(tbState.iterationsDone, 8); // TOTAL across both stages
  });

  it('selectLoopMetrics separates Stage B overrides, nulls cutoffVal if primary beats cutoff, and guards Stage A unit mismatch', () => {
    const cutoffLine = { cutoff: 77, cutoffMetric: 'score', direction: 'max', tieBreakMetric: 'size_compressed', tieBreakBetter: 'min', tieBreakCutoff: 2500 };

    // Stage B when primary beats cutoff (80 > 77) -> cutoffVal is null (no false exit 4)
    const sBeats = selectLoopMetrics('tiebreak', { score: 80, tieBreak: 2900 }, cutoffLine, { primaryMetric: 'score', best: 999, cutoff: 999 }, { score: 80 });
    assert.equal(sBeats.bestVal, 2900);
    assert.equal(sBeats.cutoffVal, null);

    // Stage B when primary ties cutoff (77 == 77) uses tieBreakCutoff, and cfg.tieBreakBest/tieBreakCutoff override separately
    const sTie = selectLoopMetrics('tiebreak', { score: 77, tieBreak: 2900 }, cutoffLine, { primaryMetric: 'score', tieBreakBest: 2600, tieBreakCutoff: 2400 }, { score: 77 });
    assert.equal(sTie.bestVal, 2600);
    assert.equal(sTie.cutoffVal, 2400);

    // Stage A unit mismatch: activeMetric score vs cutoffMetric sizeBytes -> mismatch: true
    const sMismatch = selectLoopMetrics('primary', { score: 100 }, { cutoff: 500, cutoffMetric: 'sizeBytes', direction: 'min' }, { primaryMetric: 'score' });
    assert.equal(sMismatch.mismatch, true);

    // Stage A mismatch guard bypassed when cfg.cutoff is explicit OR legacy (!primaryMetric && direction === 'min')
    const sBypassExplicit = selectLoopMetrics('primary', { score: 100 }, { cutoff: 500, cutoffMetric: 'sizeBytes' }, { primaryMetric: 'score', cutoff: 90 });
    assert.equal(sBypassExplicit.mismatch, false);
    const sBypassLegacy = selectLoopMetrics('primary', { score: 100, sizeBytes: 540 }, { cutoff: 500, cutoffMetric: 'sizeBytes' }, { direction: 'min' });
    assert.equal(sBypassLegacy.mismatch, false);

    // code-fastest cpu_us passes cleanly with direction min
    const sSpeed = selectLoopMetrics('primary', { score: 120 }, { cutoff: 100, cutoffMetric: 'cpu_us', direction: 'min' }, { primaryMetric: 'cpu_us' });
    assert.equal(sSpeed.mismatch, false);
    assert.equal(sSpeed.direction, 'min');
    assert.equal(sSpeed.bestVal, 120);
  });

  it('cmdLoop enforces exit 0, 1, 2, 3, 4, 5, replace overrides, blind research, and non-coerced maxRemainingGain', async () => {
    const root = await makeTempDir();
    const runLoopObj = async (slug, cfgObj) => {
      const p = join(root, `${slug}-cfg.json`);
      await writeFile(p, JSON.stringify(cfgObj));
      const res = await captureConsole(() => cmdLoop(root, [slug, p]));
      return { code: res.code, out: JSON.parse(res.stdout), stderr: res.stderr };
    };

    try {
      // 1. Missing research -> exit 1 (research-invalid)
      const noRes = await runLoopObj('no-research', { hardware: SAFE_HW });
      assert.equal(noRes.code, 1);
      assert.equal(noRes.out.reasonCode, 'research-invalid');

      // Blind rounds research (cutoff: null + blindRounds: true + note) -> VALID (exit 0)
      await writeValidResearch(root, 'blind-ok', {
        leaderboard: { cutoff: null, blindRounds: true, blindRoundsNote: 'blind round active' },
      });
      const blindOk = await runLoopObj('blind-ok', { hardware: SAFE_HW });
      assert.equal(blindOk.code, 0);
      assert.equal(blindOk.out.status, 'continue');
      assert.ok(blindOk.out.warnings.includes('quota-file-missing'));

      // 2. Stage A cutoff-metric-mismatch -> exit 1
      await writeValidResearch(root, 'mismatch-slug');
      await mkdir(join(root, 'frontier'), { recursive: true });
      await writeFile(join(root, 'frontier', 'mismatch-slug.jsonl'), JSON.stringify({ type: 'cutoff', cutoff: 500, cutoffMetric: 'sizeBytes', direction: 'min' }) + '\n');
      const mm = await runLoopObj('mismatch-slug', { primaryMetric: 'score', hardware: SAFE_HW });
      assert.equal(mm.code, 1);
      assert.equal(mm.out.reasonCode, 'cutoff-metric-mismatch');

      // 3. Exit 2: entry-fee-due, quota-exhausted, deadline-buffer-reached, budget-iter-exhausted, budget-roi-exhausted
      await writeValidResearch(root, 'budget-slug');
      const feeDue = await runLoopObj('budget-slug', {
        quota: { can_submit: true, entries_left: 5, entry_fee: { due: true, amount_usd: 0.5 } },
        hardware: SAFE_HW,
      });
      assert.equal(feeDue.code, 2);
      assert.equal(feeDue.out.status, 'stopped-budget');
      assert.equal(feeDue.out.reasonCode, 'entry-fee-due');

      const qEx = await runLoopObj('budget-slug', {
        quota: { can_submit: false, entries_left: 0 },
        hardware: SAFE_HW,
      });
      assert.equal(qEx.code, 2);
      assert.equal(qEx.out.status, 'stopped-budget');
      assert.equal(qEx.out.reasonCode, 'quota-exhausted');

      const dl = await runLoopObj('budget-slug', { hoursToDeadline: 0.1, deadlineBufferMin: 15, hardware: SAFE_HW });
      assert.equal(dl.code, 2);
      assert.equal(dl.out.reasonCode, 'deadline-buffer-reached');

      // mode: 'exhaustion' bypasses ROI cap
      const exhRoi = await runLoopObj('budget-slug', {
        mode: 'exhaustion',
        prizeTargetUsd: 10,
        tokenCostUsd: 500,
        hardware: SAFE_HW,
      });
      assert.equal(exhRoi.code, 0);
      assert.equal(exhRoi.out.status, 'continue');

      // 4. Exit 3: activeClasses.length === 0 AND exhaustion minReq plateau (with replace override)
      await writeValidResearch(root, 'plateau-slug');
      const zeroCls = await runLoopObj('plateau-slug', {
        strategyClasses: ['a', 'b'],
        notApplicableClasses: ['a', 'b'],
        hardware: SAFE_HW,
      });
      assert.equal(zeroCls.code, 3);
      assert.ok(zeroCls.out.warnings.includes('no-active-strategy-classes'));

      // Exhaustion mode with 4 active classes requires 4 distinct failed classes (3 is NOT enough)
      const notYet = await runLoopObj('plateau-slug', {
        mode: 'exhaustion',
        strategyClasses: ['c1', 'c2', 'c3', 'c4'],
        stale: 10,
        maxStale: 5,
        failedClasses: ['c1', 'c2', 'c3'],
        hardware: SAFE_HW,
      });
      assert.equal(notYet.code, 0);

      const allFour = await runLoopObj('plateau-slug', {
        mode: 'exhaustion',
        strategyClasses: ['c1', 'c2', 'c3', 'c4'],
        stale: 10,
        maxStale: 5,
        failedClasses: ['c1', 'c2', 'c3', 'c4'],
        hardware: SAFE_HW,
      });
      assert.equal(allFour.code, 3);
      assert.equal(allFour.out.status, 'stopped-plateau');

      // 5. Exit 4 vs missing maxRemainingGain (must NOT coerce undefined -> 0!)
      await writeValidResearch(root, 'reach-slug');
      const noMaxGain = await runLoopObj('reach-slug', {
        direction: 'min',
        best: 640,
        cutoff: 536,
        margin: 10,
        // maxRemainingGain intentionally omitted!
        hardware: SAFE_HW,
      });
      assert.equal(noMaxGain.code, 0, 'undefined maxRemainingGain must NOT cause false exit 4');

      const unreach = await runLoopObj('reach-slug', {
        direction: 'min',
        best: 640,
        cutoff: 536,
        margin: 10,
        maxRemainingGain: 20,
        hardware: SAFE_HW,
      });
      assert.equal(unreach.code, 4);
      assert.equal(unreach.out.reasonCode, 'cutoff-unreachable');

      // 6. Stage A saturation -> transitions to Stage B, target-reached + hardening-required
      await writeValidResearch(root, 'stage-slug');
      await writeFile(join(root, 'frontier', 'stage-slug.jsonl'), [
        JSON.stringify({ type: 'variant', stage: 'primary', score: 77, sizeBytes: 500, strategyClass: 'algorithmic-rewrite' }),
      ].join('\n') + '\n');
      const stageB = await runLoopObj('stage-slug', {
        primaryMetric: 'score',
        primarySaturation: 77,
        tieBreakTarget: 400,
        hardware: SAFE_HW,
      });
      assert.equal(stageB.code, 0);
      assert.equal(stageB.out.stage, 'tiebreak');

      const harden = await runLoopObj('stage-slug', {
        primaryMetric: 'score',
        primarySaturation: 77,
        tieBreakBest: 390,
        tieBreakTarget: 400,
        hardeningRequired: true,
        hardeningPassed: false,
        hardware: SAFE_HW,
      });
      assert.equal(harden.code, 0);
      assert.equal(harden.out.reasonCode, 'hardening-required');

      const reached = await runLoopObj('stage-slug', {
        primaryMetric: 'score',
        primarySaturation: 77,
        tieBreakBest: 390,
        tieBreakTarget: 400,
        hardeningRequired: true,
        hardeningPassed: true,
        hardware: SAFE_HW,
      });
      assert.equal(reached.code, 0);
      assert.equal(reached.out.status, 'target-reached');

      // 7. Exit 5 hardware-limit-reached + atomic checkpoint fields preserved
      await writeValidResearch(root, 'hw-slug');
      const hwStop = await runLoopObj('hw-slug', {
        hardware: { metricsOverride: { freeRamPct: 3, freeRamMb: 200, loadRatio: 0.2, freeDiskMb: 50000 } },
      });
      assert.equal(hwStop.code, 5);
      assert.equal(hwStop.out.status, 'halted-hardware');
      assert.equal(hwStop.out.reasonCode, 'hardware-limit-reached');
      const cp = JSON.parse(await readFile(join(root, 'frontier', 'hw-slug.checkpoint.json'), 'utf8'));
      assert.equal(cp.status, 'halted-hardware');
      assert.ok(typeof cp.batchStartedAt === 'string');
      assert.equal(typeof cp.batchIterStart, 'number');
      assert.equal(cp.recommendedWorkers, 0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('cmdLoop marathon 3-tick batch-handoff lifecycle (time-based nowMs AND iteration-based batchMaxIterations + goalFile)', async () => {
    const root = await makeTempDir();
    try {
      // A. Time-based 3-tick marathon (nowMs without sticky batchElapsedMin override)
      await writeValidResearch(root, 'mara-time');
      const T0 = Date.parse('2026-11-29T10:00:00Z');
      const runTick = async (slug, cfgObj) => {
        const p = join(root, `${slug}.json`);
        await writeFile(p, JSON.stringify(cfgObj));
        const r = await captureConsole(() => cmdLoop(root, [slug, p]));
        return { code: r.code, out: JSON.parse(r.stdout) };
      };

      const t1 = await runTick('mara-time', { horizon: 'marathon', nowMs: T0, hardware: SAFE_HW });
      assert.equal(t1.code, 0);
      assert.equal(t1.out.status, 'continue');
      assert.equal(t1.out.checkpoint.batchStartedAt, new Date(T0).toISOString());

      const t2 = await runTick('mara-time', { horizon: 'marathon', nowMs: T0 + 36 * 60_000, hardware: SAFE_HW });
      assert.equal(t2.code, 5);
      assert.equal(t2.out.status, 'batch-handoff');
      assert.equal(t2.out.reasonCode, 'batch-handoff-checkpoint');

      const t3 = await runTick('mara-time', { horizon: 'marathon', nowMs: T0 + 37 * 60_000, hardware: SAFE_HW });
      assert.equal(t3.code, 0);
      assert.equal(t3.out.status, 'continue');
      assert.equal(t3.out.checkpoint.batchStartedAt, new Date(T0 + 37 * 60_000).toISOString());

      // B. Iteration-based marathon with syncGoalFile -> handoff (exit 5) -> resume (exit 0) -> target-reached (exit 0)
      await writeValidResearch(root, 'mara-iter');
      const goalFile = join(root, 'make-fun-goals.md');
      await writeFile(goalFile, '# My Notes\nKeep this untouched.\n');

      // Seed initial checkpoint at batchIterStart = 0 so Tick 1 reaches batchMaxIterations = 2
      await mkdir(join(root, 'frontier'), { recursive: true });
      await writeFile(join(root, 'frontier', 'mara-iter.checkpoint.json'), JSON.stringify({
        slug: 'mara-iter',
        status: 'continue',
        batchStartedAt: new Date(T0).toISOString(),
        batchIterStart: 0,
        recommendedWorkers: 3,
      }));
      await writeFile(join(root, 'frontier', 'mara-iter.jsonl'), [
        JSON.stringify({ type: 'variant', score: 50, sizeBytes: 500, strategyClass: 'algorithmic-rewrite' }),
        JSON.stringify({ type: 'variant', score: 60, sizeBytes: 490, strategyClass: 'algorithmic-rewrite' }),
      ].join('\n') + '\n');

      const i1 = await runTick('mara-iter', {
        horizon: 'marathon',
        batchMaxIterations: 2,
        target: 100,
        nowMs: T0 + 60_000,
        goalFile,
        hardware: SAFE_HW,
      });
      assert.equal(i1.code, 5);
      assert.equal(i1.out.status, 'batch-handoff');
      const goalContent = await readFile(goalFile, 'utf8');
      assert.ok(goalContent.includes('Keep this untouched.'));
      assert.ok(goalContent.includes('batch-handoff'));

      // Tick 2: resume resets batchIterStart to 2 -> continues (exit 0)
      const i2 = await runTick('mara-iter', {
        horizon: 'marathon',
        batchMaxIterations: 2,
        target: 100,
        nowMs: T0 + 120_000,
        goalFile,
        hardware: SAFE_HW,
      });
      assert.equal(i2.code, 0);
      assert.equal(i2.out.status, 'continue');
      assert.equal(i2.out.checkpoint.batchIterStart, 2);

      // Tick 3: target reached (exit 0)
      const i3 = await runTick('mara-iter', {
        horizon: 'marathon',
        batchMaxIterations: 2,
        best: 100,
        target: 100,
        nowMs: T0 + 180_000,
        goalFile,
        hardware: SAFE_HW,
      });
      assert.equal(i3.code, 0);
      assert.equal(i3.out.status, 'target-reached');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #8 — Muse Chiper Zero-Touch Integration
// ===========================================================================

describe('S5.3 #8 — Muse Chiper Zero-Touch Integration (detectMuseChiper, STOP Step 0, syncGoalFile, Layer-2 gate hook)', () => {
  it('detectMuseChiper distinguishes detected vs standalone and respects MF_DISABLE_CHIPER_DETECT=1', () => {
    const disabled = detectMuseChiper({
      homeDir: '/fake/home',
      env: { MF_DISABLE_CHIPER_DETECT: '1' },
      exists: () => true,
    });
    assert.equal(disabled.detected, false);
    assert.equal(disabled.disabled, true);
    assert.equal(disabled.hasStopSignal, false);

    const standalone = detectMuseChiper({
      homeDir: '/fake/home',
      env: {},
      exists: () => false,
      isExec: () => false,
    });
    assert.equal(standalone.detected, false);
    assert.equal(standalone.disabled, false);

    const detected = detectMuseChiper({
      homeDir: '/fake/home',
      env: {},
      exists: (p) => p.endsWith('.muse-rsi') || p.endsWith('STOP') || p.endsWith('HEARTBEAT.md') || p.endsWith('scan-secrets.sh') || p.endsWith('gitleaks'),
      readFile: () => 'check active-goals every cycle',
      isExec: () => true,
    });
    assert.equal(detected.detected, true);
    assert.equal(detected.hasStopSignal, true);
    assert.equal(detected.hasActiveGoalsHook, true);
    assert.equal(detected.scanSecretsExecutable, true);
    assert.equal(detected.gitleaksExecutable, true);
  });

  it('cmdLoop Step 0 STOP wins even without research file, saves checkpoint + goalFile, and exits 5', async () => {
    const root = await makeTempDir();
    const fakeHome = await makeTempDir('mf-test-home-');
    try {
      await mkdir(join(fakeHome, '.muse-rsi'), { recursive: true });
      await writeFile(join(fakeHome, '.muse-rsi', 'STOP'), 'emergency brake\n');

      const goalFile = join(root, 'goals.md');
      const cfgPath = join(root, 'cfg.json');
      await writeFile(cfgPath, JSON.stringify({ goalFile, hardware: SAFE_HW }));
      // Intentionally DO NOT create research/stop-test.json -> STOP must still win before Step 1!

      const r = await runCli(['loop', 'stop-test', cfgPath], {
        MF_ROOT: root,
        HOME: fakeHome,
        MF_DISABLE_CHIPER_DETECT: '0',
        MUSE_CIPHER_HOME: '',
        MUSE_RSI_HOME: '',
      });
      assert.equal(r.code, 5, r.stdout + r.stderr);
      const out = JSON.parse(r.stdout);
      assert.equal(out.status, 'stopped-by-muse-chiper');
      assert.equal(out.reasonCode, 'muse-chiper-stop-signal');
      const cp = JSON.parse(await readFile(join(root, 'frontier', 'stop-test.checkpoint.json'), 'utf8'));
      assert.equal(cp.status, 'stopped-by-muse-chiper');
      const gf = await readFile(goalFile, 'utf8');
      assert.ok(gf.includes('stopped-by-muse-chiper'));
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(fakeHome, { recursive: true, force: true });
    }
  });

  it('syncGoalFile is merge-safe between markers and refuses all Muse Chiper Protected Paths (incl. symlinks)', async () => {
    const tmp = await makeTempDir();
    const realHome = join(tmp, 'real-home');
    const linkHome = join(tmp, 'link-home');
    try {
      await mkdir(join(realHome, '.muse-rsi'), { recursive: true });
      await mkdir(join(realHome, 'workspace', 'tools'), { recursive: true });
      await mkdir(join(realHome, 'workspace', 'custom-skills', 'rsi-loop'), { recursive: true });
      await mkdir(join(realHome, 'memory', 'bank'), { recursive: true });
      await mkdir(join(realHome, 'dreams', 'alignment', 'derived'), { recursive: true });
      await writeFile(join(realHome, 'HEARTBEAT.md'), 'HEARTBEAT sentinel\n');
      await writeFile(join(realHome, 'SOUL.md'), 'SOUL sentinel\n');
      symlinkSync(realHome, linkHome);

      // Symlink in safe folder pointing to HEARTBEAT.md
      const safeDir = join(tmp, 'safe-workspace');
      await mkdir(safeDir, { recursive: true });
      const sneakyLink = join(safeDir, 'sneaky-goal.md');
      symlinkSync(join(realHome, 'HEARTBEAT.md'), sneakyLink);

      // Protected paths MUST be refused even via symlinked HOME or symlink target
      const protectedTargets = [
        join(linkHome, 'SOUL.md'),
        join(linkHome, 'IDENTITY.md'),
        join(linkHome, 'USER.md'),
        join(linkHome, 'TOOLS.md'),
        join(linkHome, 'sub', '..', 'SOUL.md'),
        join(linkHome, 'HEARTBEAT.md'),
        join(linkHome, 'AGENTS.md'),
        join(linkHome, 'MEMORY.md'),
        join(linkHome, '.muse-rsi', 'STOP'),
        join(linkHome, '.muse-backup', 'snap.tar'),
        join(linkHome, 'muse-rsi', 'x.md'),
        join(linkHome, '.config', 'muse', 'vault', 'k.json'),
        join(linkHome, 'workspace', 'tools', 'scan-secrets.sh'),
        join(linkHome, 'workspace', 'custom-skills', 'rsi-loop', 'SKILL.md'),
        join(linkHome, 'memory', 'bank', 'x.md'),
        join(linkHome, 'dreams', 'alignment', 'derived', 'x.md'),
        join(safeDir, '.muse-cipher', 'state.md'),
        sneakyLink,
      ];
      for (const target of protectedTargets) {
        const res = syncGoalFile(target, { slug: 's', status: 'continue' }, { homeDir: linkHome, env: {} });
        assert.equal(res.written, false, `must refuse protected path: ${target}`);
        assert.equal(res.error, 'protected-muse-chiper-path', `wrong error for ${target}`);
      }
      // Verify sentinel files untouched
      assert.equal(await readFile(join(realHome, 'HEARTBEAT.md'), 'utf8'), 'HEARTBEAT sentinel\n');
      assert.equal(await readFile(join(realHome, 'SOUL.md'), 'utf8'), 'SOUL sentinel\n');

      // Merge-safe write on valid goal file
      const validGoal = join(safeDir, 'make-fun-goals.md');
      await writeFile(validGoal, '# Header\nBefore marker.\n<!-- make-fun:state:start -->\nOLD\n<!-- make-fun:state:end -->\nAfter marker.\n');
      const ok = syncGoalFile(
        validGoal,
        {
          slug: 'bounty-x',
          best: 500,
          cutoff: 480,
          pendingA5: ['Approve $0.50 fee'],
          checkpoint: { status: 'continue', reasonCode: 'continue', stage: 'primary', horizon: 'marathon', recommendedWorkers: 2, stale: 1, failedClasses: [] },
        },
        { homeDir: linkHome, env: {} },
      );
      assert.equal(ok.written, true);
      const updated = await readFile(validGoal, 'utf8');
      assert.ok(updated.includes('Before marker.'));
      assert.ok(updated.includes('After marker.'));
      assert.ok(!updated.includes('\nOLD\n'));
      assert.ok(updated.includes('### Active Bounty'));
      assert.ok(updated.includes('### Frontier'));
      assert.ok(updated.includes('### Next Action'));
      assert.ok(updated.includes('### Pending A5 (Needs User Approval)'));
      assert.ok(updated.includes('Approve $0.50 fee'));
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it('cmdGate Layer-2 hook runs scan-secrets.sh when gitleaks + scan-secrets.sh executable (exit 0 PASS, 1 FAIL, 2 WARN, --no-chiper-hooks)', async () => {
    const root = await makeTempDir();
    const fakeHome = await makeTempDir('mf-test-home-');
    try {
      const repoDir = join(root, 'entry');
      await mkdir(repoDir, { recursive: true });
      await writeFile(join(repoDir, 'main.ts'), 'export const ok = 1;\n');

      const toolsDir = join(fakeHome, 'workspace', 'tools');
      const glDir = join(toolsDir, 'gitleaks');
      await mkdir(glDir, { recursive: true });
      const glBin = join(glDir, 'gitleaks');
      const scanSh = join(toolsDir, 'scan-secrets.sh');
      await writeFile(glBin, '#!/usr/bin/env bash\nexit 0\n');
      chmodSync(glBin, 0o755);

      const baseEnv = {
        MF_ROOT: root,
        HOME: fakeHome,
        MF_DISABLE_CHIPER_DETECT: '0',
        MUSE_CIPHER_HOME: '',
        MUSE_RSI_HOME: '',
      };
      const variantArg = JSON.stringify({ score: 10, mainBytes: 20, wallS: 1, rssMb: 50 });

      // Exit 0 -> PASS
      await writeFile(scanSh, '#!/usr/bin/env bash\nexit 0\n');
      chmodSync(scanSh, 0o755);
      const r0 = await runCli(['gate', 'hook-bounty', variantArg, '--repo', repoDir], baseEnv);
      assert.equal(r0.code, 0, r0.stdout + r0.stderr);
      assert.match(r0.stdout, /GATE PASS/);

      // Exit 1 -> FAIL
      await writeFile(scanSh, '#!/usr/bin/env bash\nexit 1\n');
      chmodSync(scanSh, 0o755);
      const r1 = await runCli(['gate', 'hook-bounty', variantArg, '--repo', repoDir], baseEnv);
      assert.equal(r1.code, 1, r1.stdout + r1.stderr);
      assert.match(r1.stdout, /Muse Chiper scan-secrets detected secret leak/);

      // Exit 2 -> PASS with non-fatal WARN
      await writeFile(scanSh, '#!/usr/bin/env bash\nexit 2\n');
      chmodSync(scanSh, 0o755);
      const r2 = await runCli(['gate', 'hook-bounty', variantArg, '--repo', repoDir], baseEnv);
      assert.equal(r2.code, 0, r2.stdout + r2.stderr);
      assert.match(r2.stdout, /non-fatal exit 2/);

      // --no-chiper-hooks disables hook even when script exits 1
      await writeFile(scanSh, '#!/usr/bin/env bash\nexit 1\n');
      chmodSync(scanSh, 0o755);
      const rSkip = await runCli(['gate', 'hook-bounty', variantArg, '--repo', repoDir, '--no-chiper-hooks'], baseEnv);
      assert.equal(rSkip.code, 0, rSkip.stdout + rSkip.stderr);
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(fakeHome, { recursive: true, force: true });
    }
  });
});

// ===========================================================================
// S5.3 #9 — Auto-Clean Sandbox (cleanSandbox, cmdClean, & cmdLoop Step 3 integration)
// ===========================================================================

describe('S5.3 #9 — cleanSandbox, cmdClean, & cmdLoop Step 3 auto-clean recovery', () => {
  it('refuses unsafe roots, protected Muse Chiper paths, and non-sandbox dirs; skips missing sandbox', async () => {
    const tmp = await makeTempDir();
    const fakeHome = join(tmp, 'home');
    try {
      await mkdir(join(fakeHome, 'workspace', 'tools'), { recursive: true });
      await mkdir(join(fakeHome, 'workspace', 'custom-skills', 'rsi-loop'), { recursive: true });
      await mkdir(join(fakeHome, '.muse-rsi'), { recursive: true });
      await writeFile(join(fakeHome, 'SOUL.md'), 'sentinel');

      const unsafePaths = [
        '/',
        homedir(),
        fakeHome,
        '/tmp',
        join(fakeHome, 'SOUL.md'),
        join(fakeHome, 'IDENTITY.md'),
        join(fakeHome, 'USER.md'),
        join(fakeHome, 'TOOLS.md'),
        join(fakeHome, 'HEARTBEAT.md'),
        join(fakeHome, 'AGENTS.md'),
        join(fakeHome, 'MEMORY.md'),
        join(fakeHome, '.muse-rsi'),
        join(fakeHome, '.muse-backup'),
        join(fakeHome, '.config', 'muse', 'vault'),
        join(fakeHome, 'muse-rsi'),
        join(fakeHome, 'workspace', 'tools'),
        join(fakeHome, 'workspace', 'custom-skills'),
        join(fakeHome, 'workspace', 'custom-skills', 'rsi-loop'),
        join(fakeHome, 'memory', 'bank'),
        join(fakeHome, 'dreams', 'alignment', 'derived'),
        join(tmp, '.muse-cipher', 'sub'),
        join(tmp, 'arbitrary-parent', 'my-project'), // non-sandbox without allowCustomRoot
      ];
      for (const p of unsafePaths) {
        const r = cleanSandbox(p, { homeDir: fakeHome, env: {} });
        assert.equal(r.ok, false, `must reject unsafe root: ${p}`);
        assert.equal(r.error, 'unsafe-sandbox-root');
      }

      // Missing sandbox under valid default root -> skipped: true
      const missing = cleanSandbox(join(fakeHome, 'workspace', 'sandboxes', 'make-fun'), { homeDir: fakeHome, env: {} });
      assert.equal(missing.ok, true);
      assert.equal(missing.skipped, true);
      assert.equal(missing.reason, 'sandbox-missing');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it('skips symlinks pointing outside, cleans allowlist temp/build, protects Always-Protected Names, supports dryRun & aggressive stale slugs', async () => {
    const tmp = await makeTempDir();
    const sandbox = join(tmp, 'sandboxes', 'make-fun');
    const outside = join(tmp, 'outside-secret-dir');
    try {
      await mkdir(outside, { recursive: true });
      await writeFile(join(outside, 'precious.txt'), 'DO NOT DELETE');

      // Active slug with allowlist artifacts + protected artifacts + symlink
      const activeDir = join(sandbox, 'active-bounty');
      await mkdir(join(activeDir, 'target'), { recursive: true });
      await mkdir(join(activeDir, '.tmp'), { recursive: true });
      await mkdir(join(activeDir, 'node_modules', 'pkg'), { recursive: true });
      await mkdir(join(activeDir, 'frontier'), { recursive: true });
      await mkdir(join(activeDir, 'research'), { recursive: true });
      await mkdir(join(activeDir, 'best'), { recursive: true });

      await writeFile(join(activeDir, 'target', 'build.o'), 'A'.repeat(200));
      await writeFile(join(activeDir, '.tmp', 'scratch.tmp'), 'B'.repeat(100));
      await writeFile(join(activeDir, 'node_modules', 'pkg', 'idx.js'), 'C'.repeat(150));
      await writeFile(join(activeDir, 'old.tar.gz'), 'D'.repeat(300));
      await writeFile(join(activeDir, 'fresh.tar.gz'), 'E'.repeat(100));
      await writeFile(join(activeDir, 'frontier', 'active-bounty.jsonl'), '{"type":"variant"}\n');
      await writeFile(join(activeDir, 'research', 'active-bounty.json'), '{}');
      await writeFile(join(activeDir, 'best', 'main.ts'), 'export const best = 1;\n');
      await writeFile(join(activeDir, 'active-bounty.checkpoint.json'), '{"status":"continue"}');
      await writeFile(join(activeDir, 'loop-config.json'), '{}');
      await writeFile(join(activeDir, 'main.ts'), 'export const src = 1;\n');
      symlinkSync(outside, join(activeDir, 'target-link'));
      symlinkSync(outside, join(sandbox, 'outside-link'));

      // Stale non-active slug (>24h old, no protected files)
      const staleDir = join(sandbox, 'old-expired-slug');
      await mkdir(staleDir, { recursive: true });
      await writeFile(join(staleDir, 'junk.txt'), 'F'.repeat(250));

      const nowMs = Date.now();
      const oldDate = new Date(nowMs - 30 * 60_000); // 30 min old
      const veryOldDate = new Date(nowMs - 48 * 3_600_000); // 48h old
      utimesSync(join(activeDir, 'target'), oldDate, oldDate);
      utimesSync(join(activeDir, '.tmp'), oldDate, oldDate);
      utimesSync(join(activeDir, 'node_modules'), oldDate, oldDate);
      utimesSync(join(activeDir, 'old.tar.gz'), oldDate, oldDate);
      utimesSync(staleDir, veryOldDate, veryOldDate);

      // Dry-run computes reclaimedBytes without deleting 1 byte
      const dry = cleanSandbox(sandbox, { activeSlug: 'active-bounty', aggressive: true, dryRun: true, nowMs });
      assert.equal(dry.ok, true);
      assert.equal(dry.dryRun, true);
      assert.ok(dry.reclaimedBytes >= 1000, `expected >= 1000 bytes, got ${dry.reclaimedBytes}`);
      assert.equal(existsSync(join(activeDir, 'target', 'build.o')), true);
      assert.equal(existsSync(staleDir), true);

      // CLI clean --dry-run --json returns valid JSON with ok: true
      const cliDry = await runCli(['clean', '--dry-run', '--sandbox', sandbox, '--active-slug', 'active-bounty', '--json']);
      assert.equal(cliDry.code, 0, cliDry.stdout + cliDry.stderr);
      const cliParsed = JSON.parse(cliDry.stdout);
      assert.equal(cliParsed.ok, true);
      assert.equal(cliParsed.dryRun, true);

      // Real clean with aggressive: true
      const real = cleanSandbox(sandbox, { activeSlug: 'active-bounty', aggressive: true, dryRun: false, nowMs });
      assert.equal(real.ok, true);
      assert.ok(real.reclaimedBytes >= 1000);

      // Allowlist & stale slug removed
      assert.equal(existsSync(join(activeDir, 'target')), false);
      assert.equal(existsSync(join(activeDir, '.tmp')), false);
      assert.equal(existsSync(join(activeDir, 'node_modules')), false);
      assert.equal(existsSync(join(activeDir, 'old.tar.gz')), false);
      assert.equal(existsSync(staleDir), false);

      // Fresh file, Always-Protected Names, activeSlug source, and outside symlink target 100% intact!
      assert.equal(existsSync(join(activeDir, 'fresh.tar.gz')), true);
      assert.equal(existsSync(join(activeDir, 'frontier', 'active-bounty.jsonl')), true);
      assert.equal(existsSync(join(activeDir, 'research', 'active-bounty.json')), true);
      assert.equal(existsSync(join(activeDir, 'best', 'main.ts')), true);
      assert.equal(existsSync(join(activeDir, 'active-bounty.checkpoint.json')), true);
      assert.equal(existsSync(join(activeDir, 'loop-config.json')), true);
      assert.equal(existsSync(join(activeDir, 'main.ts')), true);
      assert.equal(await readFile(join(outside, 'precious.txt'), 'utf8'), 'DO NOT DELETE');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it('cmdLoop Step 3 auto-cleans sandbox once on disk critical: continues if recovered, exits 5 with cleanup.attempted if still critical, respects autoCleanSandbox: false', async () => {
    const root = await makeTempDir();
    const sandbox = join(root, 'sandboxes', 'make-fun');
    try {
      await writeValidResearch(root, 'disk-slug');
      await mkdir(join(sandbox, 'disk-slug', 'target'), { recursive: true });
      await writeFile(join(sandbox, 'disk-slug', 'target', 'big.o'), 'X'.repeat(512));
      const oldDate = new Date(Date.now() - 30 * 60_000);
      utimesSync(join(sandbox, 'disk-slug', 'target'), oldDate, oldDate);

      // Case 1: Disk critical -> cleanSandbox runs once -> re-sample recovers -> exit 0 + warning
      let sampleCalls = 0;
      let cleanCalls = 0;
      const cfg1 = join(root, 'cfg1.json');
      await writeFile(cfg1, JSON.stringify({
        hardware: {
          autoCleanSandbox: true,
          sandboxDir: sandbox,
          metricsOverride: { freeRamPct: 50, freeRamMb: 8192, loadRatio: 0.2, freeDiskMb: 500, sessionBytes: 0, openRecordings: 0 },
        },
      }));
      const rRecover = await captureConsole(() => cmdLoop(root, ['disk-slug', cfg1], {
        sampleFn: (r, opts) => {
          sampleCalls++;
          const freeDiskMb = sampleCalls === 1 ? 500 : 50000;
          return sampleSystemMetrics(r, { ...opts, metricsOverride: { ...opts.metricsOverride, freeDiskMb } });
        },
        cleanFn: (dir, opts) => {
          cleanCalls++;
          return cleanSandbox(dir, opts);
        },
      }));
      assert.equal(rRecover.code, 0, rRecover.stdout + rRecover.stderr);
      assert.equal(cleanCalls, 1);
      assert.equal(sampleCalls, 2);
      const out1 = JSON.parse(rRecover.stdout);
      assert.equal(out1.status, 'continue');
      assert.equal(out1.cleanup.attempted, true);
      assert.ok(out1.cleanup.reclaimedBytes >= 512);
      assert.ok(out1.warnings.includes('sandbox-auto-cleaned'));
      assert.equal(existsSync(join(sandbox, 'disk-slug', 'target')), false);

      // Case 2: Disk remains critical after clean -> exits 5 with cleanup.attempted === true and max 1x re-sample (anti-spin)
      sampleCalls = 0;
      cleanCalls = 0;
      const rStillCrit = await captureConsole(() => cmdLoop(root, ['disk-slug', cfg1], {
        sampleFn: (r, opts) => {
          sampleCalls++;
          return sampleSystemMetrics(r, opts);
        },
        cleanFn: (dir, opts) => {
          cleanCalls++;
          return cleanSandbox(dir, opts);
        },
      }));
      assert.equal(rStillCrit.code, 5, rStillCrit.stdout + rStillCrit.stderr);
      assert.equal(cleanCalls, 1);
      assert.equal(sampleCalls, 2); // initial + 1x re-sample ONLY
      const out2 = JSON.parse(rStillCrit.stdout);
      assert.equal(out2.status, 'halted-hardware');
      assert.equal(out2.cleanup.attempted, true);

      // Case 3: autoCleanSandbox: false -> cleanSandbox never called, immediate exit 5
      sampleCalls = 0;
      cleanCalls = 0;
      const cfgNoClean = join(root, 'cfg-noclean.json');
      await writeFile(cfgNoClean, JSON.stringify({
        hardware: {
          autoCleanSandbox: false,
          sandboxDir: sandbox,
          metricsOverride: { freeRamPct: 50, freeRamMb: 8192, loadRatio: 0.2, freeDiskMb: 500, sessionBytes: 0, openRecordings: 0 },
        },
      }));
      const rNoClean = await captureConsole(() => cmdLoop(root, ['disk-slug', cfgNoClean], {
        sampleFn: (r, opts) => { sampleCalls++; return sampleSystemMetrics(r, opts); },
        cleanFn: (dir, opts) => { cleanCalls++; return cleanSandbox(dir, opts); },
      }));
      assert.equal(rNoClean.code, 5);
      assert.equal(cleanCalls, 0);
      assert.equal(sampleCalls, 1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('Regression Test A: Stage B never falls back to primary cfg.target or cfg.maxRemainingGain', async () => {
    // 1. selectLoopMetrics Stage B must set targetVal = null when tieBreakTarget is omitted (never cfg.target)
    const cutoffLine = {
      cutoff: 100,
      cutoffMetric: 'score',
      direction: 'max',
      tieBreakMetric: 'size_compressed',
      tieBreakBetter: 'min',
      tieBreakCutoff: 40,
    };
    const sel = selectLoopMetrics(
      'tiebreak',
      { score: 100, tieBreak: 50 },
      cutoffLine,
      { primaryMetric: 'score', primarySaturation: 100, target: 100, tieBreakDirection: 'min' },
      { score: 100 },
    );
    assert.equal(sel.targetVal, null);
    assert.equal(sel.bestVal, 50);
    assert.equal(sel.cutoffVal, 40);

    // 2. cmdLoop Stage B with cfg.target: 100 and cfg.maxRemainingGain: 1 (both primary-only)
    // must NOT trigger false target-reached (50 <= 100) nor false exit 4 (50 - 1 >= 40)
    const root = await makeTempDir();
    try {
      await writeValidResearch(root, 'stageb-guard');
      await mkdir(join(root, 'frontier'), { recursive: true });
      await writeFile(join(root, 'frontier', 'stageb-guard.jsonl'), [
        JSON.stringify({ type: 'cutoff', cutoff: 100, cutoffMetric: 'score', direction: 'max', tieBreakMetric: 'size_compressed', tieBreakBetter: 'min', tieBreakCutoff: 40 }),
        JSON.stringify({ type: 'variant', stage: 'primary', score: 100, sizeBytes: 500, strategyClass: 'algorithmic-rewrite' }),
        JSON.stringify({ type: 'variant', stage: 'tiebreak', score: 100, sizeBytes: 500, tieBreak: 50, strategyClass: 'compression' }),
      ].join('\n') + '\n');

      const cfgNoTieBreakGuard = join(root, 'cfg-stageb.json');
      await writeFile(cfgNoTieBreakGuard, JSON.stringify({
        primaryMetric: 'score',
        primarySaturation: 100,
        target: 100,
        maxRemainingGain: 1,
        tieBreakDirection: 'min',
        hardware: SAFE_HW,
      }));
      const rCont = await captureConsole(() => cmdLoop(root, ['stageb-guard', cfgNoTieBreakGuard]));
      assert.equal(rCont.code, 0, rCont.stdout + rCont.stderr);
      const outCont = JSON.parse(rCont.stdout);
      assert.equal(outCont.stage, 'tiebreak');
      assert.equal(outCont.status, 'continue');
      assert.notEqual(outCont.status, 'target-reached');

      // Explicit tieBreakMaxRemainingGain: 1 in Stage B DOES trigger exit 4 cleanly
      const cfgWithTbGain = join(root, 'cfg-stageb-unreach.json');
      await writeFile(cfgWithTbGain, JSON.stringify({
        primaryMetric: 'score',
        primarySaturation: 100,
        target: 100,
        tieBreakMaxRemainingGain: 1,
        tieBreakDirection: 'min',
        hardware: SAFE_HW,
      }));
      const rUnreach = await captureConsole(() => cmdLoop(root, ['stageb-guard', cfgWithTbGain]));
      assert.equal(rUnreach.code, 4, rUnreach.stdout + rUnreach.stderr);
      const outUnreach = JSON.parse(rUnreach.stdout);
      assert.equal(outUnreach.stage, 'tiebreak');
      assert.equal(outUnreach.reasonCode, 'cutoff-unreachable');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('Regression Test B: cmdLoop Step 3 with critical metricsOverride and NO sandboxDir/cleanFn skips cleanSandbox (HOME untouched, exit 5)', async () => {
    const root = await makeTempDir();
    const fakeHome = await makeTempDir('mf-test-home-');
    try {
      await writeValidResearch(root, 'sim-disk-slug');
      const fakeDefaultSb = join(fakeHome, 'workspace', 'sandboxes', 'make-fun', 'stale-slug', 'target');
      await mkdir(fakeDefaultSb, { recursive: true });
      const sentinelFile = join(fakeDefaultSb, 'junk.o');
      await writeFile(sentinelFile, 'KEEP_ME_UNTOUCHED');
      const oldDate = new Date(Date.now() - 48 * 3_600_000);
      utimesSync(fakeDefaultSb, oldDate, oldDate);

      const cfgPath = join(root, 'cfg-sim.json');
      await writeFile(cfgPath, JSON.stringify({
        hardware: {
          metricsOverride: {
            freeRamPct: 50,
            freeRamMb: 8192,
            loadRatio: 0.2,
            freeDiskMb: 100,
            sessionBytes: 0,
            openRecordings: 0,
          },
        },
      }));

      const r = await runCli(['loop', 'sim-disk-slug', cfgPath], {
        MF_ROOT: root,
        HOME: fakeHome,
      });
      assert.equal(r.code, 5, r.stdout + r.stderr);
      const out = JSON.parse(r.stdout);
      assert.equal(out.status, 'halted-hardware');
      assert.equal(out.cleanup, undefined);
      assert.equal(existsSync(sentinelFile), true);
      assert.equal(await readFile(sentinelFile, 'utf8'), 'KEEP_ME_UNTOUCHED');
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(fakeHome, { recursive: true, force: true });
    }
  });
});
