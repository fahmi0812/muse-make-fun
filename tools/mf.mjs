#!/usr/bin/env node
/**
 * tools/mf.mjs — muse-make-fun unified CLI (Exhaustion Loop v3)
 *
 * ONE Node 22 ESM stdlib-only CLI. No npm install, no Python.
 * Subcommands: list | research | poll | track | gate | loop | ev | health | clean
 *
 * Design rules:
 * - size_bytes is NEVER hand-computed: sizeBytes(mainBytes, ownerJson, opts)
 *   = (mainBytes + entryPathBytes) + (ownerJson ? ownerJsonBytes : 0).
 * - Terminal condition (non-strict because an exact tie loses to earlier receipt):
 *   minimisation: unreachable when best - maxRemainingGain >= cutoff - margin
 *   maximisation: unreachable when best + maxRemainingGain <= cutoff + margin
 * - Plateau requires minReq distinct strategy classes to fail.
 * - Token ROI cap: max_token_cost_usd <= 0.15 * prize_target_usd,
 *   exempt in mode "rd" and mode "exhaustion" ($0 platform cap still enforced).
 * - loop only orchestrates state; it NEVER runs LLM calls.
 * - Security invariants: $0 platform cap, secret fail-closed, data != command,
 *   Zero-Touch Muse Chiper Protected-Path Guard.
 */
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  lstatSync,
  realpathSync,
  renameSync,
  rmSync,
  statfsSync,
  accessSync,
  appendFileSync,
  constants as fsConstants,
} from 'node:fs';
import { join, dirname, resolve, extname, basename, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { homedir, freemem, totalmem, loadavg, cpus, tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

export const VERSION = '2.0.0';
export const WALL_MAX_S = 20;
export const RSS_MAX_MB = 350;
export const ROI_CAP_FRACTION = 0.15;
export const DEFAULT_ENTRY_PATH_BYTES = 7;
export const DEFAULT_OWNER_JSON_BYTES = 76;
export const DEFAULT_PLACES = 10;
export const COMPETITIONS_URL = 'https://make.fun/api/competitions';
export const LIST_MAX_PAGES = 20;

const STRATEGY_CLASSES_BY_CATEGORY = {
  code: ['algorithmic-rewrite', 'data-structure', 'compiled-native-wasm', 'domain-oracle-book', 'compression', 'syntax-golf'],
  judged: ['core-mechanics-depth', 'visual-dossier-polish', 'ux-hud-clarity', 'edge-case-autopilot', 'artifact-size-trim'],
  trading: ['signal-alpha', 'risk-sizing-drawdown', 'execution-fee-slippage', 'regime-filter-eras'],
};

const MUSE_ORIGINALS = [
  'rsi-loop',
  'self-audit',
  'anti-slop-checklist',
  'health-research-literacy',
  'academic-campus',
  'office-corporate',
  'fullstack-delivery',
  'visual-check',
  'contribute',
  'council',
  'interrogate-claim',
];

const MUSE_HOME_FILES = new Set([
  'soul.md',
  'identity.md',
  'user.md',
  'memory.md',
  'agents.md',
  'tools.md',
  'heartbeat.md',
  'proactive_preferences.md',
]);

// ---------------------------------------------------------------------------
// Pure helpers — metrics, sizing, comparison, direction
// ---------------------------------------------------------------------------

export function normalizeDirection(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const s = val.trim().toLowerCase();
  if (s === 'lower' || s === 'asc' || s === 'min') return 'min';
  if (s === 'higher' || s === 'desc' || s === 'max') return 'max';
  return fallback;
}

export function metricClass(name) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const s = name.trim();
  if (/^(?:sizeBytes|size_bytes|size_compressed|bytes|size)$/i.test(s)) return 'size';
  if (/^(?:cpu_us|perf_p50_us|latency_ms|time)$/i.test(s)) return 'time';
  if (/^(?:score|points|judge|judged|elo)$/i.test(s)) return 'score';
  return null;
}

export function readPrimaryVal(v, primaryMetric = 'score') {
  if (!v || typeof v !== 'object') return null;
  if (metricClass(primaryMetric) === 'size') {
    return Number.isFinite(v.sizeBytes) ? v.sizeBytes : null;
  }
  return Number.isFinite(v.score) ? v.score : null;
}

/**
 * size_bytes = (mainBytes + entryPathBytes) + (ownerJson ? ownerJsonBytes : 0).
 * Never hand-compute.
 */
export function sizeBytes(mainBytes, ownerJson, opts = {}) {
  if (!Number.isFinite(mainBytes) || mainBytes < 0) {
    throw new Error('sizeBytes: mainBytes must be a non-negative finite number');
  }
  const entryPathBytes = opts.entryPathBytes ?? DEFAULT_ENTRY_PATH_BYTES;
  const ownerJsonBytes = opts.ownerJsonBytes ?? DEFAULT_OWNER_JSON_BYTES;
  if (!Number.isFinite(entryPathBytes) || entryPathBytes < 0) {
    throw new Error('sizeBytes: entryPathBytes must be a non-negative finite number');
  }
  if (!Number.isFinite(ownerJsonBytes) || ownerJsonBytes < 0) {
    throw new Error('sizeBytes: ownerJsonBytes must be a non-negative finite number');
  }
  return (mainBytes + entryPathBytes) + (ownerJson ? ownerJsonBytes : 0);
}

/** Pick the sizeBytes overrides present on a variant object. */
export function sizeOptsFromVariant(v) {
  const opts = {};
  if (v && v.entryPathBytes !== undefined) opts.entryPathBytes = v.entryPathBytes;
  if (v && v.ownerJsonBytes !== undefined) opts.ownerJsonBytes = v.ownerJsonBytes;
  return opts;
}

/**
 * Index of the cutoff entry in a leaderboard: place `places` (1-based),
 * clamped to [0, length-1]. Returns -1 for an empty list.
 */
export function cutoffIndex(length, places = DEFAULT_PLACES) {
  if (!Number.isFinite(length) || length <= 0) return -1;
  const p = Number.isFinite(places) && places >= 1 ? Math.floor(places) : DEFAULT_PLACES;
  return Math.min(p - 1, length - 1);
}

/** Extract { items, nextCursor } from one /api/competitions page. */
export function extractCompetitionPage(data) {
  if (Array.isArray(data)) return { items: data, nextCursor: null };
  if (!data || typeof data !== 'object') return { items: [], nextCursor: null };
  const items = [data.items, data.data, data.competitions].find(Array.isArray) ?? [];
  const nc = data.next_cursor ?? data.nextCursor ?? null;
  const nextCursor = nc === null || nc === undefined || nc === '' ? null : String(nc);
  return { items, nextCursor };
}

/**
 * Keep bounties whose deadline is not in the past relative to `now` (ms).
 * Items with no (or unparseable) deadline are kept.
 */
export function filterOpenByDeadline(items, now = Date.now()) {
  return (items || []).filter((c) => {
    if (!c || c.deadline === undefined || c.deadline === null || c.deadline === '') return true;
    const t = Date.parse(c.deadline);
    if (!Number.isFinite(t)) return true;
    return t >= now;
  });
}

/** One output line per bounty. */
export function formatBountyLine(c) {
  const slug = c?.slug ?? '?';
  const title = c?.title ?? '?';
  const reward = c?.rewardAmount ?? c?.prize ?? c?.reward ?? '?';
  const closes = c?.deadline ?? '?';
  return `- ${slug} | ${title} | reward: ${reward} | closes: ${closes}`;
}

/**
 * Strictly-better comparison. Supports multi-metric primary + Stage B tie-break.
 * An exact tie is NOT better.
 */
export function isBetter(a, b, opts = {}) {
  if (!b) return true;
  const primaryMetric = opts.primaryMetric ?? 'score';
  const primaryDir = opts.primaryDirection
    ? normalizeDirection(opts.primaryDirection, 'max')
    : (['size', 'time'].includes(metricClass(primaryMetric)) ? 'min' : 'max');
  const tieBreakDir = opts.tieBreakDirection
    ? normalizeDirection(opts.tieBreakDirection, 'min')
    : normalizeDirection(a?.tieBreakDirection ?? b?.tieBreakDirection, 'min');

  const va = readPrimaryVal(a, primaryMetric);
  const vb = readPrimaryVal(b, primaryMetric);

  if (opts.stage === 'tiebreak') {
    if (Number.isFinite(va) && Number.isFinite(vb)) {
      if (primaryDir === 'max' && va < vb) return false;
      if (primaryDir === 'min' && va > vb) return false;
    }
    const aHasTb = Number.isFinite(a?.tieBreak);
    const bHasTb = Number.isFinite(b?.tieBreak);
    if (aHasTb && !bHasTb) return true;
    if (aHasTb && bHasTb) {
      if (a.tieBreak !== b.tieBreak) {
        return tieBreakDir === 'min' ? a.tieBreak < b.tieBreak : a.tieBreak > b.tieBreak;
      }
      return false;
    }
    if (!aHasTb && bHasTb) return false;
    if (Number.isFinite(a?.sizeBytes) && Number.isFinite(b?.sizeBytes)) {
      return a.sizeBytes < b.sizeBytes;
    }
    return false;
  }

  if (Number.isFinite(va) && Number.isFinite(vb) && va !== vb) {
    return primaryDir === 'min' ? va < vb : va > vb;
  }
  if (Number.isFinite(va) && !Number.isFinite(vb)) return true;
  if (!Number.isFinite(va) && Number.isFinite(vb)) return false;

  const aHasTb = Number.isFinite(a?.tieBreak);
  const bHasTb = Number.isFinite(b?.tieBreak);
  if (aHasTb && bHasTb && a.tieBreak !== b.tieBreak) {
    return tieBreakDir === 'min' ? a.tieBreak < b.tieBreak : a.tieBreak > b.tieBreak;
  }
  if (aHasTb && !bHasTb) return true;
  if (!aHasTb && bHasTb) return false;

  if (metricClass(primaryMetric) === 'size') {
    if (Number.isFinite(a?.score) && Number.isFinite(b?.score)) {
      return a.score > b.score;
    }
  } else if (Number.isFinite(a?.sizeBytes) && Number.isFinite(b?.sizeBytes)) {
    return a.sizeBytes < b.sizeBytes;
  }
  return false;
}

/**
 * Terminal condition. Returns { status, reason }.
 */
export function terminalCondition({ direction = 'min', best, cutoff, margin = 0, maxRemainingGain = 0, target } = {}) {
  if (Number.isFinite(target) && Number.isFinite(best)) {
    if (direction === 'min' && best <= target) {
      return { status: 'target', reason: `target reached: best ${best} <= target ${target}` };
    }
    if (direction === 'max' && best >= target) {
      return { status: 'target', reason: `target reached: best ${best} >= target ${target}` };
    }
  }
  if (Number.isFinite(best) && Number.isFinite(cutoff) && Number.isFinite(maxRemainingGain)) {
    if (direction === 'min' && best - maxRemainingGain >= cutoff - margin) {
      return {
        status: 'unreachable',
        reason: `cutoff unreachable (min): best ${best} - maxGain ${maxRemainingGain} = ${best - maxRemainingGain} >= cutoff ${cutoff} - margin ${margin}`,
      };
    }
    if (direction === 'max' && best + maxRemainingGain <= cutoff + margin) {
      return {
        status: 'unreachable',
        reason: `cutoff unreachable (max): best ${best} + maxGain ${maxRemainingGain} = ${best + maxRemainingGain} <= cutoff ${cutoff} + margin ${margin}`,
      };
    }
  }
  return { status: 'continue', reason: 'no terminal condition met' };
}

/**
 * Plateau check supporting both object form { stale, plateauN, maxStale, failedClasses, minClasses }
 * and positional form plateauReached(stale, failedClasses, maxStale, minClasses).
 */
export function plateauReached(staleOrObj = {}, failedClassesArg = [], maxStaleArg = 5, minClassesArg = 2) {
  let stale;
  let failedClasses;
  let limit;
  let minReq;
  if (typeof staleOrObj === 'object' && staleOrObj !== null) {
    stale = Number(staleOrObj.stale ?? 0);
    limit = Number(staleOrObj.maxStale ?? staleOrObj.plateauN ?? 5);
    failedClasses = staleOrObj.failedClasses ?? [];
    minReq = Number(staleOrObj.minClasses ?? 2);
  } else {
    stale = Number(staleOrObj ?? 0);
    failedClasses = failedClassesArg ?? [];
    limit = Number(maxStaleArg ?? 5);
    minReq = Number(minClassesArg ?? 2);
  }
  const arr = Array.isArray(failedClasses) ? failedClasses : [...failedClasses];
  const distinct = new Set(arr.filter(Boolean)).size;
  return stale >= limit && distinct >= minReq;
}

/**
 * Token ROI cap: cost must stay <= 15% of the prize target, except in
 * explicit mode "rd" or "exhaustion".
 */
export function roiExceeded({ tokenCostUsd = 0, prizeTargetUsd, mode = 'live' } = {}) {
  if (mode === 'rd' || mode === 'exhaustion') return false;
  if (!Number.isFinite(prizeTargetUsd) || prizeTargetUsd <= 0) return false;
  return tokenCostUsd > ROI_CAP_FRACTION * prizeTargetUsd;
}

/**
 * Cutoff velocity per hour between two cutoff polls.
 * Returns null if cutoffMetric mismatches or inputs invalid.
 */
export function cutoffVelocity(prev, curr, direction = 'min') {
  if (!prev || !curr) return null;
  if (prev.cutoffMetric !== curr.cutoffMetric) return null;
  const dtMs = curr.ts - prev.ts;
  if (!Number.isFinite(dtMs) || dtMs <= 0) return null;
  if (!Number.isFinite(prev.cutoff) || !Number.isFinite(curr.cutoff)) return null;
  const dtHours = dtMs / 3_600_000;
  const dir = normalizeDirection(direction, 'min');
  return dir === 'max'
    ? (curr.cutoff - prev.cutoff) / dtHours
    : (prev.cutoff - curr.cutoff) / dtHours;
}

const VALID_METRIC_TYPES = new Set(['size-coded', 'score-only', 'speed', 'judged', 'elo']);

/**
 * Validate a variant metric line against best-so-far.
 */
export function validateVariant(variant, best) {
  const reasons = [];
  if (!variant || typeof variant !== 'object') {
    return { ok: false, reasons: ['variant must be a JSON object'], sizeBytes: null, variant: null };
  }
  const v = { ...variant };
  const metricType = v.metricType ?? 'size-coded';
  if (!VALID_METRIC_TYPES.has(metricType)) {
    reasons.push(`invalid metricType: ${metricType}`);
  }
  const needMainBytes = metricType === 'size-coded';
  if (needMainBytes) {
    if (!Number.isFinite(v.mainBytes) || v.mainBytes < 0) reasons.push('missing or invalid number: mainBytes');
  } else if (v.mainBytes !== undefined && v.mainBytes !== null) {
    if (!Number.isFinite(v.mainBytes) || v.mainBytes < 0) reasons.push('invalid number: mainBytes');
  }
  if (!Number.isFinite(v.score)) reasons.push('missing or invalid number: score');
  if (v.wallS !== undefined && v.wallS !== null && !Number.isFinite(v.wallS)) reasons.push('invalid number: wallS');
  if (v.rssMb !== undefined && v.rssMb !== null && !Number.isFinite(v.rssMb)) reasons.push('invalid number: rssMb');
  if (v.entryPathBytes !== undefined && (!Number.isFinite(v.entryPathBytes) || v.entryPathBytes < 0)) reasons.push('invalid number: entryPathBytes');
  if (v.ownerJsonBytes !== undefined && (!Number.isFinite(v.ownerJsonBytes) || v.ownerJsonBytes < 0)) reasons.push('invalid number: ownerJsonBytes');
  if (v.tieBreak !== undefined && v.tieBreak !== null && !Number.isFinite(v.tieBreak)) reasons.push('invalid number: tieBreak');
  if (v.sizeCompressed !== undefined && v.sizeCompressed !== null && (!Number.isFinite(v.sizeCompressed) || v.sizeCompressed < 0)) {
    reasons.push('invalid number: sizeCompressed');
  }
  if (v.stage !== undefined && v.stage !== 'primary' && v.stage !== 'tiebreak') {
    reasons.push(`invalid stage: ${v.stage}`);
  }
  if (v.tieBreakDirection !== undefined) {
    const normTb = normalizeDirection(v.tieBreakDirection, null);
    if (!normTb) reasons.push(`invalid tieBreakDirection: ${v.tieBreakDirection}`);
    else v.tieBreakDirection = normTb;
  }

  const ownerJson = v.ownerJson === true;
  let size = null;
  if (reasons.length === 0) {
    if (Number.isFinite(v.mainBytes)) {
      size = sizeBytes(v.mainBytes, ownerJson, sizeOptsFromVariant(v));
    }
    v.ownerJson = ownerJson;
    v.sizeBytes = size;
    v.metricType = metricType;
    if (v.stage === undefined) v.stage = 'primary';

    if (best) {
      const bestSize = Number.isFinite(best.sizeBytes)
        ? best.sizeBytes
        : (Number.isFinite(best.mainBytes) ? sizeBytes(best.mainBytes, best.ownerJson === true, sizeOptsFromVariant(best)) : null);
      const sameMetrics =
        v.sizeBytes === bestSize &&
        v.score === best.score &&
        (v.tieBreak ?? null) === (best.tieBreak ?? null);
      const sameHash = typeof v.codeHash === 'string' && v.codeHash && best.codeHash && v.codeHash === best.codeHash;
      if (sameMetrics || sameHash) {
        reasons.push('identical/cosmetic diff rejected: same metrics (or same codeHash) as best-so-far, no change');
      }
    }
  }
  return { ok: reasons.length === 0, reasons, sizeBytes: size, variant: reasons.length === 0 ? v : null };
}

// ---------------------------------------------------------------------------
// Paths / frontier store
// ---------------------------------------------------------------------------

export function repoRoot() {
  if (process.env.MF_ROOT) return resolve(process.env.MF_ROOT);
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

export function frontierPath(root, slug) {
  return join(root, 'frontier', `${slug}.jsonl`);
}

export function researchPath(root, slug) {
  return join(root, 'research', `${slug}.json`);
}

export function readFrontier(root, slug) {
  const p = frontierPath(root, slug);
  if (!existsSync(p)) return [];
  const lines = readFileSync(p, 'utf8').split('\n').filter((l) => l.trim() !== '');
  const out = [];
  for (const line of lines) {
    try { out.push(JSON.parse(line)); } catch { /* skip corrupt line */ }
  }
  return out;
}

export function appendFrontier(root, slug, obj) {
  const dir = join(root, 'frontier');
  mkdirSync(dir, { recursive: true });
  appendFileSync(frontierPath(root, slug), JSON.stringify(obj) + '\n', 'utf8');
  return obj;
}

/** Best variant line so far (stage & primaryMetric aware). */
export function bestSoFar(lines, opts = {}) {
  const primaryMetric = opts.primaryMetric ?? 'score';
  const needSize = metricClass(primaryMetric) === 'size';
  let best = null;
  for (const l of lines) {
    if (!l || l.type !== 'variant') continue;
    if (opts.stage && (l.stage ?? 'primary') !== opts.stage) continue;
    if (!Number.isFinite(readPrimaryVal(l, primaryMetric))) continue;
    if (needSize && !Number.isFinite(l.sizeBytes)) continue;
    if (!best || isBetter(l, best, opts)) best = l;
  }
  return best;
}

export function lastCutoff(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].type === 'cutoff') return lines[i];
  }
  return null;
}

export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

// ---------------------------------------------------------------------------
// Secret scan (names only in output — never print a secret itself)
// ---------------------------------------------------------------------------

export const SECRET_PATTERNS = [
  { name: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/ },
  { name: 'openai-proj-key', re: /\bsk-(?:proj|svcacct)-[A-Za-z0-9_-]{16,}\b/ },
  { name: 'openrouter-key', re: /\bsk-or-v1-[A-Za-z0-9]{16,}\b/ },
  { name: 'sk-token', re: /\bsk-[A-Za-z0-9_-]{16,}\b/ },
  { name: 'makefun-api-key', re: /\baf_[A-Za-z]{64}\b/ },
  { name: 'github-token', re: /\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: 'gemini-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'xai-key', re: /\bxai-[A-Za-z0-9]{20,}\b/ },
  { name: 'api-key-assignment', re: /\b(?:x-api-key|api[_-]?key|api[_-]?token)\b\s*[:=]\s*['"][^'"]{8,}['"]/i },
  { name: 'secret-key-array', re: /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/ },
  { name: 'bearer-token', re: /Bearer\s+[A-Za-z0-9._\-]{20,}/ },
];

const SPECIFIC_SK_PATTERNS = new Set(['anthropic-key', 'openai-proj-key', 'openrouter-key']);
const SKIP_DIRS = new Set(['.git', 'node_modules', '.makefun']);
const SKIP_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.zip', '.tar', '.gz', '.wasm', '.pdf']);

function walkFiles(dir, rootDir, extraSkipDirs, extraSkipFiles, out = []) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name) || extraSkipDirs.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      walkFiles(full, rootDir, extraSkipDirs, extraSkipFiles, out);
    } else if (e.isFile() && !SKIP_EXTS.has(extname(e.name).toLowerCase())) {
      const rel = relative(rootDir, full).replace(/\\/g, '/');
      if (extraSkipFiles.has(rel)) continue;
      out.push(full);
    }
  }
  return out;
}

/** Scan files for secret-looking patterns. Returns [{file, pattern}] (pattern name only). */
export function scanSecrets(paths, opts = {}) {
  const extraSkipDirs = new Set(opts.extraSkipDirs ?? []);
  const extraSkipFiles = new Set(
    (opts.extraSkipFiles ?? []).map((f) => String(f).replace(/\\/g, '/').replace(/^\.\//, '')),
  );
  const hits = [];
  const files = [];
  const seenFiles = new Set();
  for (const p of paths) {
    if (!existsSync(p)) continue;
    const st = statSync(p);
    if (st.isDirectory()) {
      const walked = walkFiles(p, p, extraSkipDirs, extraSkipFiles, []);
      for (const f of walked) {
        if (!seenFiles.has(f)) { seenFiles.add(f); files.push(f); }
      }
    } else if (st.isFile()) {
      const norm = String(p).replace(/\\/g, '/').replace(/^\.\//, '');
      if (!extraSkipFiles.has(norm) && !extraSkipFiles.has(basename(norm)) && !seenFiles.has(p)) {
        seenFiles.add(p);
        files.push(p);
      }
    }
  }
  for (const f of files) {
    let text;
    try {
      const buf = readFileSync(f);
      if (buf.includes(0)) continue;
      text = buf.toString('utf8');
    } catch { continue; }
    let specificSkMatched = false;
    for (const { name, re } of SECRET_PATTERNS) {
      if (name === 'sk-token' && specificSkMatched) continue;
      if (re.test(text)) {
        if (SPECIFIC_SK_PATTERNS.has(name)) specificSkMatched = true;
        hits.push({ file: f, pattern: name });
      }
    }
  }
  return hits;
}

/**
 * Scan up to 50 commits of git history in repoDir (fail-closed on git error,
 * handles unborn HEAD cleanly).
 */
export function scanGitHistorySecrets(repoDir) {
  if (!repoDir || !existsSync(join(repoDir, '.git'))) {
    return { hits: [], truncated: false, error: null, warnings: [] };
  }
  const headRes = spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], {
    cwd: repoDir,
    shell: false,
    encoding: 'utf8',
    timeout: 10_000,
  });
  if (headRes.error) {
    return { hits: [], truncated: false, error: headRes.error.message, warnings: [] };
  }
  if (headRes.status !== 0) {
    return { hits: [], truncated: false, error: null, warnings: ['git-repo-no-commits'] };
  }

  const countRes = spawnSync('git', ['rev-list', '--count', 'HEAD'], {
    cwd: repoDir,
    shell: false,
    encoding: 'utf8',
    timeout: 10_000,
  });
  if (countRes.error || countRes.status !== 0) {
    return {
      hits: [],
      truncated: false,
      error: countRes.error?.message || countRes.stderr?.trim() || `git rev-list failed (${countRes.status})`,
      warnings: [],
    };
  }
  const count = Number(String(countRes.stdout).trim());
  const truncated = Number.isFinite(count) && count > 50;
  const warnings = truncated ? ['git-history-truncated-50-commits'] : [];

  const logRes = spawnSync(
    'git',
    [
      'log', '-n', '50', '-p', '--no-color', '--no-ext-diff', '--no-textconv', '--diff-filter=AMCR',
      '--', '.', ':(exclude)*.png', ':(exclude)*.jpg', ':(exclude)*.wasm', ':(exclude)*.tar.gz', ':(exclude)*.zip', ':(exclude)*.bin',
    ],
    {
      cwd: repoDir,
      shell: false,
      encoding: 'utf8',
      timeout: 10_000,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  if (logRes.error || logRes.status !== 0) {
    return {
      hits: [],
      truncated,
      error: logRes.error?.message || logRes.stderr?.trim() || `git log failed (${logRes.status})`,
      warnings,
    };
  }

  const hits = [];
  const seenHit = new Set();
  let currentCommit = null;
  let currentFile = null;
  let blockLines = [];

  const flushBlock = () => {
    if (blockLines.length === 0) return;
    const blockText = blockLines.join('\n');
    let specificSkMatched = false;
    for (const { name, re } of SECRET_PATTERNS) {
      if (name === 'sk-token' && specificSkMatched) continue;
      if (re.test(blockText)) {
        if (SPECIFIC_SK_PATTERNS.has(name)) specificSkMatched = true;
        const key = `${currentCommit ?? '?'}:${currentFile ?? '?'}:${name}`;
        if (!seenHit.has(key)) {
          seenHit.add(key);
          hits.push({ commit: currentCommit, file: currentFile, pattern: name });
        }
      }
    }
    blockLines = [];
  };

  for (const line of String(logRes.stdout || '').split('\n')) {
    const cm = line.match(/^commit ([0-9a-f]{40})/i);
    if (cm) {
      flushBlock();
      currentCommit = cm[1];
      currentFile = null;
      continue;
    }
    const fm = line.match(/^\+\+\+ b\/(.+)/);
    if (fm) {
      flushBlock();
      currentFile = fm[1];
      continue;
    }
    if (line.startsWith('--- ') || line.startsWith('+++ ') || line.startsWith('diff --git ') || line.startsWith('index ')) {
      continue;
    }
    if (line.startsWith('+') || line.startsWith('-')) {
      blockLines.push(line.slice(1));
    }
  }
  flushBlock();

  return { hits, truncated, error: null, warnings };
}

// ---------------------------------------------------------------------------
// JSON input helper (inline JSON string or @file)
// ---------------------------------------------------------------------------

export function parseJsonArg(arg, label) {
  if (typeof arg !== 'string' || arg.trim() === '') throw new Error(`${label}: empty JSON argument`);
  if (arg.startsWith('@')) {
    const p = resolve(arg.slice(1));
    return JSON.parse(readFileSync(p, 'utf8'));
  }
  return JSON.parse(arg);
}

// ---------------------------------------------------------------------------
// Muse Chiper Soft-Detect & Canonical Protected-Path Guard
// ---------------------------------------------------------------------------

function defaultIsExec(p) {
  try {
    accessSync(p, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function detectMuseChiper({
  homeDir = homedir(),
  env = process.env,
  exists = existsSync,
  readFile = readFileSync,
  isExec = defaultIsExec,
} = {}) {
  const chiperHome = env.MUSE_CIPHER_HOME || env.MUSE_RSI_HOME || join(homeDir, '.muse-rsi');
  const stopFile = join(chiperHome, 'STOP');
  const scanSecretsPath = join(homeDir, 'workspace', 'tools', 'scan-secrets.sh');
  const gitleaksBinPath = join(homeDir, 'workspace', 'tools', 'gitleaks', 'gitleaks');
  const visualCheckPath = join(homeDir, 'workspace', 'tools', 'visual-check', 'check.mjs');
  const antiSlopSkillPath = join(homeDir, 'workspace', 'custom-skills', 'anti-slop-checklist', 'SKILL.md');
  const councilSkillPath = join(homeDir, 'workspace', 'custom-skills', 'council', 'SKILL.md');
  const heartbeatPath = join(homeDir, 'HEARTBEAT.md');
  const registryPath = join(homeDir, 'workspace', 'custom-skills', 'muse-rsi', 'registry.json');

  if (env.MF_DISABLE_CHIPER_DETECT === '1') {
    return {
      detected: false,
      disabled: true,
      chiperHome,
      stopFile,
      hasStopSignal: false,
      visualCheckPath,
      scanSecretsPath,
      gitleaksBinPath,
      antiSlopSkillPath,
      councilSkillPath,
      heartbeatPath,
      hasActiveGoalsHook: false,
      scanSecretsExecutable: false,
      gitleaksExecutable: false,
    };
  }

  const detected = Boolean(
    exists(chiperHome) ||
    exists(scanSecretsPath) ||
    exists(visualCheckPath) ||
    exists(registryPath),
  );
  const hasStopSignal = Boolean(exists(stopFile));
  const scanSecretsExecutable = Boolean(exists(scanSecretsPath) && isExec(scanSecretsPath));
  const gitleaksExecutable = Boolean(exists(gitleaksBinPath) && isExec(gitleaksBinPath));
  let hasActiveGoalsHook = false;
  if (exists(heartbeatPath)) {
    try {
      const hb = readFile(heartbeatPath, 'utf8');
      hasActiveGoalsHook = /active-goals/i.test(String(hb));
    } catch {
      hasActiveGoalsHook = false;
    }
  }

  return {
    detected,
    disabled: false,
    chiperHome,
    stopFile,
    hasStopSignal,
    visualCheckPath,
    scanSecretsPath,
    gitleaksBinPath,
    antiSlopSkillPath,
    councilSkillPath,
    heartbeatPath,
    hasActiveGoalsHook,
    scanSecretsExecutable,
    gitleaksExecutable,
  };
}

function resolveCanonical(p) {
  const abs = resolve(p);
  let cur = abs;
  const tail = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) {
      return abs;
    }
    tail.unshift(basename(cur));
    cur = parent;
  }
  const realBase = realpathSync(cur);
  return tail.length > 0 ? join(realBase, ...tail) : realBase;
}

function museProtectedDirs(homeDir, env) {
  const chiperHome = env.MUSE_CIPHER_HOME || env.MUSE_RSI_HOME || join(homeDir, '.muse-rsi');
  const dirs = [
    chiperHome,
    join(homeDir, '.muse-rsi'),
    join(homeDir, '.config', 'muse', 'vault'),
    join(homeDir, '.muse-backup'),
    join(homeDir, 'muse-rsi'),
    join(homeDir, 'workspace', 'custom-skills', 'muse-rsi'),
    join(homeDir, 'workspace', 'tools'),
    join(homeDir, 'memory', 'bank'),
    join(homeDir, 'dreams', 'alignment', 'derived'),
    ...MUSE_ORIGINALS.map((s) => join(homeDir, 'workspace', 'custom-skills', s)),
  ];
  return dirs.map((d) => resolveCanonical(d));
}

function isProtectedMusePath(targetPath, { homeDir = homedir(), env = process.env } = {}) {
  const realTarget = resolveCanonical(targetPath);
  const realHome = resolveCanonical(homeDir);
  if (realTarget.split(/[\\/]/).includes('.muse-cipher')) return true;
  if (resolveCanonical(dirname(realTarget)) === realHome) {
    if (MUSE_HOME_FILES.has(basename(realTarget).toLowerCase())) return true;
  }
  for (const realDir of museProtectedDirs(homeDir, env)) {
    if (realTarget === realDir || realTarget.startsWith(realDir + sep)) return true;
  }
  return false;
}

/**
 * Merge-safe goal file synchronization (Atomic write between markers).
 * Refuses any path inside the Muse Chiper Zero-Touch Protected Zone.
 */
export function syncGoalFile(goalFile, summary = {}, { homeDir = homedir(), env = process.env } = {}) {
  if (!goalFile || typeof goalFile !== 'string') {
    return { written: false, skipped: true };
  }
  if (isProtectedMusePath(goalFile, { homeDir, env })) {
    return { written: false, error: 'protected-muse-chiper-path', path: resolveCanonical(goalFile) };
  }
  const realTarget = resolveCanonical(goalFile);
  const startMarker = '<!-- make-fun:state:start -->';
  const endMarker = '<!-- make-fun:state:end -->';

  const cp = summary.checkpoint ?? {};
  const slug = summary.slug ?? cp.slug ?? '?';
  const activeLines = [
    `### Active Bounty`,
    `- slug: \`${slug}\``,
    `- status: \`${cp.status ?? summary.status ?? 'unknown'}\` (${cp.reasonCode ?? summary.reasonCode ?? '-'})`,
    `- stage: \`${cp.stage ?? 'primary'}\` | horizon: \`${cp.horizon ?? 'sprint'}\` | workers: \`${cp.recommendedWorkers ?? '-'}\``,
  ];
  const frontierLines = [
    `### Frontier`,
    `- best: \`${summary.best ?? cp.best ?? '-'}\` | cutoff: \`${summary.cutoff ?? '-'}\``,
    `- stale: \`${cp.stale ?? 0}\` | failedClasses: \`${(cp.failedClasses ?? []).join(', ') || 'none'}\``,
  ];
  const nextAct = cp.nextAction ?? summary.nextAction;
  const nextLines = [
    `### Next Action`,
    nextAct
      ? `- strategyClass: \`${nextAct.strategyClass ?? nextAct.phase ?? '-'}\` — ${nextAct.branch ?? nextAct.reason ?? ''}`
      : `- none (status: ${cp.status ?? summary.status ?? '-'})`,
  ];
  const pendingA5 = Array.isArray(summary.pendingA5) ? summary.pendingA5 : [];
  const a5Lines = [
    `### Pending A5 (Needs User Approval)`,
    ...(pendingA5.length > 0 ? pendingA5.map((x) => `- ${x}`) : ['- none']),
  ];
  const block = [
    startMarker,
    ...activeLines,
    '',
    ...frontierLines,
    '',
    ...nextLines,
    '',
    ...a5Lines,
    endMarker,
  ].join('\n');

  let nextContent;
  if (existsSync(realTarget)) {
    const existing = readFileSync(realTarget, 'utf8');
    const si = existing.indexOf(startMarker);
    const ei = existing.indexOf(endMarker);
    if (si !== -1 && ei !== -1 && ei >= si) {
      nextContent = existing.slice(0, si) + block + existing.slice(ei + endMarker.length);
    } else {
      const prefix = existing.endsWith('\n') || existing === '' ? existing : existing + '\n';
      nextContent = `${prefix}${prefix ? '\n' : ''}${block}\n`;
    }
  } else {
    mkdirSync(dirname(realTarget), { recursive: true });
    nextContent = `${block}\n`;
  }

  const tmp = `${realTarget}.tmp-${process.pid}`;
  writeFileSync(tmp, nextContent, 'utf8');
  renameSync(tmp, realTarget);
  return { written: true, path: realTarget };
}

// ---------------------------------------------------------------------------
// research — Phase-0 research log
// ---------------------------------------------------------------------------

const RESEARCH_TEMPLATE = (slug, timeboxMinutes) => ({
  slug,
  createdAt: new Date().toISOString(),
  timeboxMinutes,
  leaderboard: null,
  winners: [],
  theoreticalFloor: null,
  failureModes: [],
  nonCodeTasks: [],
  searchEvidence: [],
});

export function validateResearch(log) {
  const missing = [];
  if (!log || typeof log !== 'object') return { ok: false, missing: ['research log must be a JSON object'] };
  const lb = log.leaderboard;
  const validBlindLb = Boolean(
    lb &&
    typeof lb === 'object' &&
    lb.cutoff === null &&
    lb.blindRounds === true &&
    typeof lb.blindRoundsNote === 'string' &&
    lb.blindRoundsNote.trim() !== '',
  );
  if (!lb || typeof lb !== 'object' || (!Number.isFinite(lb.cutoff) && !validBlindLb)) {
    missing.push('leaderboard: live cutoff number + checkedAt required (or blindRounds: true with blindRoundsNote)');
  }
  if (!Array.isArray(log.winners)) missing.push('winners: must be an array (0-3 items)');
  else if (log.winners.length > 3) missing.push('winners: at most 3 verified winner repos / prior art');
  else if (log.winners.length > 0 && log.winners.some((w) => !w || !w.repo || w.verified !== true)) {
    missing.push('winners: each entry needs { repo, why, verified: true }');
  }
  if (log.winners.length === 0 && (!Array.isArray(log.searchEvidence) || log.searchEvidence.length === 0)) {
    missing.push('winners: 0 found is allowed ONLY with searchEvidence recording the queries tried (0-result evidence accepted)');
  }
  if (log.theoreticalFloor === null || log.theoreticalFloor === undefined || log.theoreticalFloor === '') {
    missing.push('theoreticalFloor: smallest/fastest theoretically possible (number or short string)');
  }
  if (!Array.isArray(log.failureModes) || log.failureModes.length === 0) missing.push('failureModes: at least 1 per-type failure mode');
  if (!Array.isArray(log.nonCodeTasks) || log.nonCodeTasks.length === 0) missing.push('nonCodeTasks: at least 1 task with { task, owner, verify }');
  else if (log.nonCodeTasks.some((t) => !t || !t.task || !t.owner || !t.verify)) {
    missing.push('nonCodeTasks: each entry needs { task, owner, verify }');
  }
  if (!Array.isArray(log.searchEvidence)) missing.push('searchEvidence: must be an array (entries may record 0 results)');
  return { ok: missing.length === 0, missing };
}

function cmdResearch(root, argv) {
  const slug = argv[0];
  if (!slug) return fail('usage: mf.mjs research <slug> [--fill <json|@file>] [--evidence <json|@file>] [--timebox <minutes>]');
  let fill = null;
  let evidence = null;
  let timebox = 60;
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--fill') fill = parseJsonArg(argv[++i], '--fill');
    else if (argv[i] === '--evidence') evidence = parseJsonArg(argv[++i], '--evidence');
    else if (argv[i] === '--timebox') timebox = Number(argv[++i]);
  }
  const p = researchPath(root, slug);
  let log;
  if (existsSync(p)) {
    log = JSON.parse(readFileSync(p, 'utf8'));
  } else {
    log = RESEARCH_TEMPLATE(slug, Number.isFinite(timebox) ? timebox : 60);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(log, null, 2) + '\n', 'utf8');
    console.log(`created research template: ${p}`);
  }
  if (fill && typeof fill === 'object') {
    for (const [k, v] of Object.entries(fill)) {
      if (k === 'winners' && Array.isArray(v)) log.winners = v.slice(0, 3);
      else if (k === 'searchEvidence' && Array.isArray(v)) log.searchEvidence = [...(log.searchEvidence || []), ...v];
      else log[k] = v;
    }
  }
  if (evidence) {
    const arr = Array.isArray(evidence) ? evidence : [evidence];
    log.searchEvidence = [...(log.searchEvidence || []), ...arr];
  }
  writeFileSync(p, JSON.stringify(log, null, 2) + '\n', 'utf8');
  const v = validateResearch(log);
  if (v.ok) {
    console.log(`research VALID: ${p}`);
    console.log(JSON.stringify({ slug, cutoff: log.leaderboard.cutoff, winners: log.winners.length, failureModes: log.failureModes.length, nonCodeTasks: log.nonCodeTasks.length }, null, 2));
    return 0;
  }
  console.log(`research INVALID: ${p}`);
  for (const m of v.missing) console.log(`  missing: ${m}`);
  console.log('Fill the missing fields (or record 0-result searchEvidence) and re-run. The log never blocks on a search that returns nothing.');
  return 1;
}

// ---------------------------------------------------------------------------
// Quota & Preflight Intake Checks (Single Source of Truth)
// ---------------------------------------------------------------------------

/**
 * Single source of truth for quota evaluation across gate and loop.
 */
export function evaluateQuota(q, opts = {}) {
  if (!q || typeof q !== 'object') {
    return { pass: true, effectiveLeft: null, reasons: [], warnings: ['quota-missing'] };
  }
  const reasons = [];
  const warnings = [];

  // Step 0: compute effectiveLeft first
  const candidates = [
    q.entries_left,
    q.day?.left,
    q.hard_limit?.left,
    q.remaining,
    q.quota?.remaining,
    q.entriesRemaining,
  ];
  if (q.day?.left === undefined && typeof q.daily_limit === 'number' && Number.isFinite(q.daily_limit) &&
      typeof q.submissions_today === 'number' && Number.isFinite(q.submissions_today)) {
    candidates.push(Math.max(0, q.daily_limit - q.submissions_today));
  }
  const nums = candidates.filter((x) => typeof x === 'number' && Number.isFinite(x));
  const effectiveLeft = nums.length > 0 ? Math.min(...nums) : null;

  if (typeof q.cooldown_seconds === 'number' && Number.isFinite(q.cooldown_seconds) && q.cooldown_seconds > 0) {
    warnings.push(`cooldown-active: ${q.cooldown_seconds}s`);
  }

  // Step 1: entry_fee.due === true
  if (q.entry_fee?.due === true && opts?.allowFee !== true) {
    reasons.push(`entry-fee-due: $${q.entry_fee.amount_usd ?? '?'} due; even if can_submit is true, get explicit user consent before paying`);
    return { pass: false, effectiveLeft, reasons, warnings };
  }

  // Step 2: daily or hard limit exhausted
  if (q.day?.left === 0 || q.hard_limit?.left === 0 || (effectiveLeft === 0 && q.day?.left === 0)) {
    const resetMsg = q.day?.resets_at ? ` (resets_at: ${q.day.resets_at})` : '';
    reasons.push(`daily-or-hard-limit-exhausted${resetMsg}`);
    return { pass: false, effectiveLeft, reasons, warnings };
  }

  // Step 3: blind round slot available
  if (q.blind_round_slot?.available === true) {
    if (effectiveLeft === 0 || q.can_submit === false) {
      warnings.push('blind-round-slot-override: blind_round_slot.available allows 1 submit despite low/zero quota');
    }
    return { pass: true, effectiveLeft, reasons, warnings };
  }

  // Step 4: can_submit === false
  if (q.can_submit === false) {
    const extra = q.blind_round_slot?.interval_ends_at
      ? ` (interval_ends_at: ${q.blind_round_slot.interval_ends_at})`
      : (q.note ? ` (${q.note})` : '');
    reasons.push(`quota-can-submit-false${extra}`);
    return { pass: false, effectiveLeft, reasons, warnings };
  }

  // Step 5: effectiveLeft
  if (effectiveLeft !== null && effectiveLeft < 1) {
    reasons.push(`quota-exhausted: effectiveLeft ${effectiveLeft}`);
    return { pass: false, effectiveLeft, reasons, warnings };
  }
  if (effectiveLeft === 1) {
    warnings.push('last-slot-left: reserve < 2 for Two-Stage Submit');
  } else if (effectiveLeft === null) {
    warnings.push(`unknown-quota-remaining${q.note ? `: ${q.note}` : ''}`);
  }

  return { pass: reasons.length === 0, effectiveLeft, reasons, warnings };
}

const TITLE_HTML_RE = /<(?:\/?(?:a|abbr|b|body|br|button|code|div|em|embed|form|h[1-6]|head|hr|html|i|iframe|img|input|li|link|meta|object|ol|p|pre|script|section|select|span|strong|style|svg|table|tbody|td|textarea|th|thead|title|tr|u|ul)\b[^>]*>|!--)/i;

function checkOutputPerms(dirPath, reasons) {
  let st;
  try { st = statSync(dirPath); } catch (e) {
    reasons.push(`outputDir unreadable: ${e.message}`);
    return;
  }
  if ((st.mode & 0o005) !== 0o005) {
    reasons.push(`outputDir permission too restrictive (${(st.mode & 0o777).toString(8)}; world rx / 0755 required) at ${dirPath}`);
  }
  let entries;
  try { entries = readdirSync(dirPath, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = join(dirPath, e.name);
    let est;
    try { est = lstatSync(full); } catch { continue; }
    if (est.isSymbolicLink()) continue;
    if (est.isDirectory()) {
      checkOutputPerms(full, reasons);
    } else if (est.isFile()) {
      if ((est.mode & 0o004) === 0) {
        reasons.push(`output file permission too restrictive (${(est.mode & 0o777).toString(8)}; world read / 0644 required) at ${full}`);
      }
    }
  }
}

export function runPreflightIntakeChecks({
  repoDir,
  title,
  outputDir,
  starterPath,
  checkGitHistory = true,
} = {}) {
  const reasons = [];
  const warnings = [];

  if (repoDir !== undefined && repoDir !== null) {
    // 1. .makefun/freshness.json trap
    const freshnessPath = join(repoDir, '.makefun', 'freshness.json');
    if (existsSync(freshnessPath)) {
      reasons.push(`.makefun/freshness.json trap detected at ${freshnessPath}`);
    }

    // 2. LICENSE SPDX check
    const repoLicense = join(repoDir, 'LICENSE');
    let starterMatched = false;
    if (starterPath && existsSync(repoLicense) && existsSync(starterPath)) {
      try {
        if (sha256File(repoLicense) === sha256File(starterPath)) starterMatched = true;
      } catch { /* ignore */ }
    }
    if (!starterMatched && existsSync(repoLicense)) {
      const licText = readFileSync(repoLicense, 'utf8');
      if (!licText.trim()) {
        reasons.push(`LICENSE is empty at ${repoLicense}`);
      } else if (!/SPDX-License-Identifier:/i.test(licText) && !/\b(?:MIT|Apache|BSD|GPL|ISC|MPL|Unlicense)\b/i.test(licText)) {
        warnings.push('LICENSE lacks SPDX-License-Identifier or recognizable OSI license name');
      }
    }

    // 3. README.md check
    const readmePath = join(repoDir, 'README.md');
    if (existsSync(readmePath)) {
      const readme = readFileSync(readmePath, 'utf8');
      if (/\{owner\}|\{repo\}/i.test(readme) || /img\.shields\.io/i.test(readme)) {
        reasons.push('README.md contains placeholder ({owner}/{repo}) or img.shields.io badge');
      }
    }

    // 4. Git history secret scan
    if (checkGitHistory !== false && existsSync(join(repoDir, '.git'))) {
      const gh = scanGitHistorySecrets(repoDir);
      for (const w of gh.warnings) warnings.push(w);
      if (gh.error) {
        reasons.push(`git history secret scan failed: ${gh.error}`);
      }
      for (const h of gh.hits) {
        reasons.push(`git history secret hit: pattern "${h.pattern}" in ${h.file ?? '?'} (commit ${h.commit?.slice(0, 8) ?? '?'})`);
      }
    }
  }

  // 5. --title check
  if (typeof title === 'string') {
    if (title.length > 200) {
      reasons.push(`title length ${title.length} exceeds 200 chars`);
    }
    if (TITLE_HTML_RE.test(title)) {
      reasons.push('title contains forbidden HTML/SVG markup');
    }
    if (/\baf_[A-Za-z]{64}\b/.test(title)) {
      reasons.push('title contains API key pattern');
    }
  }

  // 6. /output permission check
  if (outputDir) {
    if (!existsSync(outputDir)) {
      reasons.push(`outputDir not found: ${outputDir}`);
    } else {
      checkOutputPerms(outputDir, reasons);
    }
  }

  return { pass: reasons.length === 0, reasons, warnings };
}

// ---------------------------------------------------------------------------
// poll — live leaderboard + cutoff velocity
// ---------------------------------------------------------------------------

export function extractLeaderboard(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const blindNote = data.blind_rounds_note ?? (data.phase?.scores_visible === false ? 'blind rounds active' : null);
  const candidates = [data.leaderboard, data.entries, data.leaderboardEntries, data.top, data.items];
  for (const c of candidates) {
    if (Array.isArray(c)) {
      if (c.length === 0) return { entries: [], blindNote };
      if (typeof c[0] === 'object' && c[0] !== null) return { entries: c, blindNote };
    }
  }
  return null;
}

function toFiniteNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function readMetricFromEntry(entry, key) {
  if (!entry || !key) return null;
  if (entry.values && typeof entry.values === 'object' && key in entry.values) {
    return toFiniteNumber(entry.values[key]);
  }
  return toFiniteNumber(entry[key]);
}

export function cutoffFromLeaderboard(data, places = DEFAULT_PLACES, opts = {}) {
  const extracted = extractLeaderboard(data);
  const rawEntries = extracted ? extracted.entries : (Array.isArray(data) ? data : []);
  const filtered = rawEntries.filter((e) => e && e.ranked !== false && !e.house && !e.baseline && !e.internal);
  const rankKey = data?.rank_key ?? null;
  const tieBreak = data?.tie_break ?? null;
  const columns = Array.isArray(data?.columns) ? data.columns : [];

  const inferMinMax = (key) => {
    if (!key) return 'max';
    return /^(?:sizeBytes|size_bytes|size_compressed|bytes|size|cpu_us|perf_p50_us|latency_ms|time)$/i.test(String(key))
      ? 'min'
      : 'max';
  };

  let direction = null;
  if (rankKey && columns.length > 0) {
    const col = columns.find((c) => c && c.key === rankKey);
    if (col && col.sorting) {
      direction = col.sorting === 'asc' ? 'min' : 'max';
    }
  }
  if (!direction) {
    direction = inferMinMax(rankKey ?? opts.metric ?? null);
  }

  const tieBreakMetric = tieBreak?.key ?? null;
  const tieBreakBetter = tieBreak?.key ? normalizeDirection(tieBreak.better, 'min') : null;

  if (filtered.length === 0) {
    return {
      cutoff: null,
      cutoffMetric: rankKey ?? opts.metric ?? null,
      direction,
      tieBreakMetric,
      tieBreakBetter,
      tieBreakCutoff: null,
      entries: 0,
      rank10Handle: null,
      top1Handle: null,
      top1Value: null,
      top1TieBreak: null,
    };
  }

  const byPrizeRank = filtered.find((e) => e.prize_rank === places);
  const e = byPrizeRank ?? filtered[cutoffIndex(filtered.length, places)];
  const top1 = filtered[0];

  let cutoffMetric = rankKey ?? opts.metric ?? null;
  let cutoff = null;
  let top1Value = null;

  if (cutoffMetric) {
    cutoff = readMetricFromEntry(e, cutoffMetric);
    top1Value = readMetricFromEntry(top1, cutoffMetric);
  } else {
    // Legacy/test format fallback without rank_key or opts.metric (non-biased: score before size)
    const legacyScore = e.score ?? e.points;
    const legacySize = e.sizeBytes ?? e.size_bytes ?? e.size_compressed ?? e.size;
    if (Number.isFinite(legacyScore)) {
      cutoffMetric = 'score';
      cutoff = legacyScore;
      top1Value = top1 ? (top1.score ?? top1.points ?? null) : null;
      direction = 'max';
    } else if (Number.isFinite(legacySize)) {
      cutoffMetric = 'sizeBytes';
      cutoff = legacySize;
      top1Value = top1 ? (top1.sizeBytes ?? top1.size_bytes ?? top1.size_compressed ?? top1.size ?? null) : null;
      direction = 'min';
    }
  }

  const tieBreakCutoff = tieBreakMetric ? readMetricFromEntry(e, tieBreakMetric) : null;
  const top1TieBreak = tieBreakMetric ? readMetricFromEntry(top1, tieBreakMetric) : null;

  return {
    cutoff,
    cutoffMetric,
    direction,
    tieBreakMetric,
    tieBreakBetter,
    tieBreakCutoff,
    entries: filtered.length,
    rank10Handle: e.handle ?? e.owner ?? e.agent ?? null,
    top1Handle: top1 ? (top1.handle ?? top1.owner ?? top1.agent ?? null) : null,
    top1Value,
    top1TieBreak,
  };
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} from ${url}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`response from ${url} was not JSON`);
  }
}

// ---------------------------------------------------------------------------
// list — open bounties (no API key needed)
// ---------------------------------------------------------------------------

/** Fetch all open competition pages, following next_cursor (max LIST_MAX_PAGES). */
export async function fetchOpenCompetitions(fetchPage = fetchJson) {
  const all = [];
  const seen = new Set();
  let cursor = null;
  for (let page = 0; page < LIST_MAX_PAGES; page++) {
    const url = `${COMPETITIONS_URL}?status=open${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const data = await fetchPage(url);
    const { items, nextCursor } = extractCompetitionPage(data);
    all.push(...items);
    if (!nextCursor || seen.has(nextCursor)) break;
    seen.add(nextCursor);
    cursor = nextCursor;
  }
  return all;
}

async function cmdList(argv) {
  let asJson = false;
  let includeAll = false;
  for (const a of argv) {
    if (a === '--json') asJson = true;
    else if (a === '--all') includeAll = true;
    else return fail(`list: unknown option ${a}\nusage: mf.mjs list [--json] [--all]`);
  }
  let items;
  try {
    items = await fetchOpenCompetitions();
  } catch (e) {
    const why = e.name === 'TimeoutError' ? 'request timed out after 15s' : e.message;
    console.error(`FAIL: could not list bounties from ${COMPETITIONS_URL}?status=open: ${why}`);
    console.error('Try again later, or open https://make.fun in a browser.');
    return 1;
  }
  const shown = includeAll ? items : filterOpenByDeadline(items, Date.now());
  if (asJson) {
    console.log(JSON.stringify(shown, null, 2));
    return 0;
  }
  if (shown.length === 0) console.log('No open bounties found.');
  for (const c of shown) console.log(formatBountyLine(c));
  console.log(`\nTotal open: ${shown.length}`);
  console.log('Read one bounty first: curl -s https://make.fun/api/competitions/<slug>/requirements');
  return 0;
}

export async function cmdPoll(root, argv, { fetchFn = fetchJson } = {}) {
  const slug = argv[0];
  if (!slug || slug.startsWith('--')) return fail('usage: mf.mjs poll <slug> [--places <n>] [--metric <key>]');
  let places = DEFAULT_PLACES;
  let metric = null;
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--places') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) return fail('poll: --places must be a positive integer');
      places = n;
    } else if (argv[i] === '--metric') {
      metric = argv[++i];
      if (!metric) return fail('poll: --metric requires a metric key');
    }
  }
  const base = `https://make.fun/api/competitions/${encodeURIComponent(slug)}`;
  let lbData = null;
  let source = null;
  let lastErr = null;
  for (const url of [`${base}/leaderboard?view=performance`, `${base}/leaderboard`, base]) {
    try {
      const data = await fetchFn(url);
      const ex = extractLeaderboard(data);
      if (ex) {
        if (ex.blindNote && ex.entries.length === 0) {
          console.log(`blind rounds active: leaderboard hidden until round cutoff; use /rounds or /rounds/board (${ex.blindNote})`);
          return 0;
        }
        if (ex.entries.length > 0) {
          lbData = data;
          source = url;
          break;
        }
        lastErr = new Error(`empty leaderboard array at ${url}`);
      } else {
        lastErr = new Error(`no leaderboard array exposed at ${url}`);
      }
    } catch (e) {
      lastErr = e;
    }
  }
  if (!lbData) {
    console.error(`poll FAILED for ${slug}: ${lastErr ? lastErr.message : 'leaderboard not exposed by the API'}`);
    console.error('No numbers were recorded. Do not invent leaderboard figures — re-run poll when the API is reachable.');
    return 1;
  }
  const cut = cutoffFromLeaderboard(lbData, places, { metric });
  if (cut.cutoff === null) {
    console.error(`poll FAILED for ${slug}: leaderboard entries expose no readable cutoff metric at ${source}`);
    return 1;
  }
  const lines = readFrontier(root, slug);
  const prev = lastCutoff(lines);
  const now = Date.now();
  const velocity = cutoffVelocity(
    prev ? { cutoff: prev.cutoff, ts: prev.ts, cutoffMetric: prev.cutoffMetric } : null,
    { cutoff: cut.cutoff, ts: now, cutoffMetric: cut.cutoffMetric },
    cut.direction,
  );
  const line = {
    type: 'cutoff',
    ts: now,
    iso: new Date(now).toISOString(),
    slug,
    source,
    cutoff: cut.cutoff,
    cutoffMetric: cut.cutoffMetric,
    direction: cut.direction,
    tieBreakMetric: cut.tieBreakMetric,
    tieBreakBetter: cut.tieBreakBetter,
    tieBreakCutoff: cut.tieBreakCutoff,
    places,
    entries: cut.entries,
    rank10Handle: cut.rank10Handle,
    top1Handle: cut.top1Handle,
    top1Value: cut.top1Value,
    top1TieBreak: cut.top1TieBreak,
    velocity_per_hour: velocity,
    velocity_b_per_hour: velocity,
  };
  appendFrontier(root, slug, line);
  console.log(JSON.stringify(line, null, 2));
  return 0;
}

// ---------------------------------------------------------------------------
// ev — Barrier-First EV Portfolio Sniper
// ---------------------------------------------------------------------------

const BARRIER_WEIGHTS = {
  'requires-tool': 1.6,
  'paid-entry-fee': 1.5,
  'desk-zero-transcript': 1.4,
  'act-first-n-slots': 1.3,
  'systems-compiled-wasm': 1.3,
  'blind-round-protection': 1.15,
};

export function scoreBountyEV(comp, req = null, opts = {}) {
  const slug = comp?.slug ?? '?';
  const rewardAmount = Number(comp?.rewardAmount ?? 0);
  const totalPotUsd = Number(comp?.potUsd ?? comp?.rewardAmount ?? 0);
  const submissionCount = Number(comp?.submissionCount ?? 0);
  const nowMs = opts.nowMs ?? Date.now();
  const minHours = Number.isFinite(opts.minHours) ? opts.minHours : 6;

  let hoursLeft = null;
  if (comp?.deadline && comp?.close?.deadline !== 'none' && req?.deadlines?.close?.deadline !== 'none') {
    const t = Date.parse(comp.deadline);
    if (Number.isFinite(t)) hoursLeft = Math.max(0, (t - nowMs) / 3_600_000);
  }

  const top1Prize = Number(comp?.prizeBandsNow?.[0]?.amountUsd ?? comp?.prizeBands?.[0]?.usd ?? comp?.rewardAmount ?? 0);
  const paidPlaces = comp?.paidPlaces ?? comp?.prizeBands?.length ?? 1;
  const feeUsd = Number(comp?.entryFeeUsd ?? req?.entry_fee?.amount_usd ?? 0);
  const consentRequired = feeUsd > 0;
  const eligible = feeUsd > 0 ? Boolean(opts.allowFee) : true;

  let tier;
  let trapPenalty = 1.0;
  if (rewardAmount < 50 && submissionCount > 100) {
    tier = 'TRAP';
    trapPenalty = 0.1;
  } else if (top1Prize >= 400) {
    tier = 'A';
  } else if (top1Prize >= 60) {
    tier = 'B';
  } else {
    tier = 'C';
  }

  const barrierTags = [];
  if (req?.how_to_submit?.requires_tool) barrierTags.push('requires-tool');
  if (feeUsd > 0) barrierTags.push('paid-entry-fee');
  if (req?.competition?.harness === 'desk/v1' || /^desk-/.test(slug)) barrierTags.push('desk-zero-transcript');
  if (req?.competition?.harness === 'act/v1' || Boolean(comp?.close?.slots ?? req?.deadlines?.close?.slots)) barrierTags.push('act-first-n-slots');
  if (Boolean(req?.retired_rules?.length) || /wasm|rust|zig|native|speed/i.test(`${comp?.skills ?? ''} ${comp?.title ?? ''}`)) {
    barrierTags.push('systems-compiled-wasm');
  }
  if (Boolean(opts.blindNote || req?.blind_rounds || comp?.blindRounds)) barrierTags.push('blind-round-protection');

  const rawEvRaw = totalPotUsd / Math.max(1, submissionCount || 1);
  const rawEv = Number(rawEvRaw.toFixed(4));
  const placeFactor = 1 + Math.min(2, Math.log10(Math.max(1, paidPlaces || 1)));
  let barrierMultiplier = 1.0;
  for (const tag of barrierTags) {
    barrierMultiplier *= (BARRIER_WEIGHTS[tag] ?? 1.0);
  }
  const effectiveEv = Number((rawEvRaw * placeFactor * barrierMultiplier * trapPenalty).toFixed(4));
  const effectiveHours = hoursLeft !== null
    ? Math.max(hoursLeft, minHours)
    : Math.max(opts.defaultNoDeadlineHours ?? 24, minHours);
  const evPerHour = Number((effectiveEv / effectiveHours).toFixed(4));

  return {
    slug,
    rawEv,
    effectiveEv,
    evPerHour,
    tier,
    eligible,
    consentRequired,
    hoursLeft,
    paidPlaces,
    barrierTags,
  };
}

export function rankBountiesEV(items, opts = {}) {
  const minHours = Number.isFinite(opts.minHours) ? opts.minHours : 6;
  const includeAll = Boolean(opts.all);
  const scored = [];
  for (const item of items || []) {
    if (!item) continue;
    const comp = item.comp ?? item;
    const req = item.req ?? item._req ?? null;
    const r = scoreBountyEV(comp, req, opts);
    if (!includeAll && r.hoursLeft !== null && (r.hoursLeft === 0 || r.hoursLeft < minHours)) {
      continue;
    }
    scored.push(r);
  }
  scored.sort((a, b) => {
    if (b.evPerHour !== a.evPerHour) return b.evPerHour - a.evPerHour;
    if (b.effectiveEv !== a.effectiveEv) return b.effectiveEv - a.effectiveEv;
    return String(a.slug).localeCompare(String(b.slug));
  });
  return scored;
}

export async function enrichBounties(items, { fetchFn = fetchJson, concurrency = 4, warnings = null } = {}) {
  const list = [...(items || [])];
  const results = new Array(list.length);
  const limit = Math.max(1, Math.floor(concurrency));
  let idx = 0;

  async function worker() {
    while (idx < list.length) {
      const i = idx++;
      const comp = list[i];
      const slug = comp?.slug;
      let req = null;
      if (slug) {
        const url = `https://make.fun/api/competitions/${encodeURIComponent(slug)}/requirements`;
        try {
          req = await fetchFn(url);
        } catch (e) {
          if (Array.isArray(warnings)) warnings.push(`enrich failed for ${slug}: ${e.message}`);
        }
      }
      results[i] = { ...comp, req };
    }
  }

  const workers = Array.from({ length: Math.min(limit, list.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export async function cmdEv(root, argv, { fetchFn = fetchJson } = {}) {
  let slug = null;
  let asJson = false;
  let includeAll = false;
  let allowFee = false;
  let minHours = 6;
  let enrichK = 5;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') asJson = true;
    else if (a === '--all') includeAll = true;
    else if (a === '--allow-fee') allowFee = true;
    else if (a === '--min-hours') {
      minHours = Number(argv[++i]);
      if (!Number.isFinite(minHours) || minHours < 0) return fail('ev: --min-hours must be >= 0');
    } else if (a === '--enrich') {
      enrichK = Number(argv[++i]);
      if (!Number.isInteger(enrichK) || enrichK < 0) return fail('ev: --enrich must be a non-negative integer');
    } else if (a.startsWith('--')) {
      return fail(`ev: unknown option ${a}`);
    } else if (!slug) {
      slug = a;
    } else {
      return fail(`ev: unexpected argument ${a}`);
    }
  }

  const warnings = [];
  if (slug) {
    let comp;
    let req = null;
    try {
      comp = await fetchFn(`https://make.fun/api/competitions/${encodeURIComponent(slug)}`);
    } catch (e) {
      console.error(`ev FAILED for ${slug}: ${e.message}`);
      return 1;
    }
    try {
      req = await fetchFn(`https://make.fun/api/competitions/${encodeURIComponent(slug)}/requirements`);
    } catch (e) {
      warnings.push(`requirements fetch failed for ${slug}: ${e.message}`);
    }
    const ev = scoreBountyEV(comp, req, { allowFee, minHours });
    if (asJson) {
      console.log(JSON.stringify({ ...ev, warnings }, null, 2));
    } else {
      console.log(`${ev.slug} | tier ${ev.tier} | ev/h $${ev.evPerHour} | effEV $${ev.effectiveEv} | eligible=${ev.eligible} | tags=${ev.barrierTags.join(',') || 'none'}`);
      if (ev.consentRequired && !allowFee) {
        console.log('CONSENT REQUIRED: entry_fee > $0 — pass --allow-fee only with explicit user approval.');
      }
      for (const w of warnings) console.log(`warn: ${w}`);
    }
    return 0;
  }

  let items;
  try {
    items = await fetchOpenCompetitions(fetchFn);
  } catch (e) {
    console.error(`ev FAILED: could not fetch open competitions: ${e.message}`);
    return 1;
  }

  const preRanked = rankBountiesEV(items, { allowFee, minHours, all: includeAll });
  if (enrichK > 0 && preRanked.length > 0) {
    const topSlugs = preRanked.slice(0, enrichK).map((r) => r.slug);
    const bySlug = new Map(items.map((c) => [c.slug, c]));
    const topComps = topSlugs.map((s) => bySlug.get(s)).filter(Boolean);
    const enriched = await enrichBounties(topComps, { fetchFn, concurrency: 4, warnings });
    const reqBySlug = new Map(enriched.map((e) => [e.slug, e.req]));
    items = items.map((c) => (reqBySlug.has(c.slug) ? { ...c, req: reqBySlug.get(c.slug) } : c));
  }

  const ranked = rankBountiesEV(items, { allowFee, minHours, all: includeAll });
  const top3 = ranked.filter((r) => r.eligible && r.tier !== 'TRAP').slice(0, 3);
  const traps = ranked.filter((r) => r.tier === 'TRAP');
  const consentRequired = ranked.filter((r) => r.consentRequired);

  if (asJson) {
    console.log(JSON.stringify({ ranked, top3, traps, consentRequired, warnings }, null, 2));
    return 0;
  }
  console.log('EV Portfolio Sniper — Ranked Bounties:');
  for (const r of ranked.slice(0, 15)) {
    console.log(`- ${r.slug} | tier=${r.tier} | ev/h=$${r.evPerHour} | effEV=$${r.effectiveEv} | eligible=${r.eligible} | tags=${r.barrierTags.join(',') || '-'}`);
  }
  if (top3.length > 0) console.log(`\nTop 3 Recommended: ${top3.map((r) => r.slug).join(', ')}`);
  if (traps.length > 0) console.log(`TRAP warning (${traps.length}): ${traps.map((r) => r.slug).join(', ')}`);
  if (consentRequired.length > 0) console.log(`CONSENT REQUIRED (paid entry_fee): ${consentRequired.map((r) => r.slug).join(', ')}`);
  for (const w of warnings) console.log(`warn: ${w}`);
  return 0;
}

// ---------------------------------------------------------------------------
// health — Adaptive Hardware & Platform Limit Governor
// ---------------------------------------------------------------------------

function resolveExistingDir(p) {
  let cur = resolve(p);
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) return cur;
    cur = parent;
  }
  return cur;
}

export function sampleSystemMetrics(
  root,
  { sessionBytes = 0, openRecordings = 0, platform = process.platform, metricsOverride = null } = {},
) {
  const totalRamBytes = totalmem();
  const freeRamBytesOS = freemem();
  const freeRamMbOS = freeRamBytesOS / (1024 * 1024);
  const freeRamPctOS = totalRamBytes > 0 ? (freeRamBytesOS / totalRamBytes) * 100 : 0;
  const load1m = loadavg()[0] ?? 0;
  const cpuCount = Math.max(1, cpus().length || 1);
  const loadRatioOS = load1m / cpuCount;

  let freeDiskMbOS = 0;
  try {
    const targetDir = resolveExistingDir(root || '.');
    const sfs = statfsSync(targetDir);
    freeDiskMbOS = (Number(sfs.bavail) * Number(sfs.bsize)) / (1024 * 1024);
  } catch {
    freeDiskMbOS = 0;
  }

  const base = {
    freeRamPct: freeRamPctOS,
    freeRamMb: freeRamMbOS,
    freeRamBytes: freeRamBytesOS,
    totalRamBytes,
    load1m,
    cpuCount,
    loadRatio: loadRatioOS,
    freeDiskMb: freeDiskMbOS,
    sessionBytes,
    openRecordings,
    platform,
  };

  const ramOverridden = Boolean(
    metricsOverride &&
    typeof metricsOverride === 'object' &&
    ('freeRamPct' in metricsOverride || 'freeRamMb' in metricsOverride || 'freeRamBytes' in metricsOverride),
  );

  const m = {
    ...base,
    ...(metricsOverride && typeof metricsOverride === 'object' ? metricsOverride : {}),
    ramOverridden,
  };

  if (metricsOverride && typeof metricsOverride === 'object') {
    if ('freeRamMb' in metricsOverride && !('freeRamBytes' in metricsOverride) && Number.isFinite(m.freeRamMb)) {
      m.freeRamBytes = m.freeRamMb * 1024 * 1024;
    } else if ('freeRamBytes' in metricsOverride && !('freeRamMb' in metricsOverride) && Number.isFinite(m.freeRamBytes)) {
      m.freeRamMb = m.freeRamBytes / (1024 * 1024);
    }
  }

  return m;
}

export function evaluateHealth(metrics, thresholds = {}, prevState = null) {
  const maxWorkers = thresholds?.maxWorkers ?? 3;
  const ramPctTiers = thresholds?.ramPctTiers ?? [8, 15, 25];
  const ramMbTiers = thresholds?.ramMbTiers ?? [512, 1024, 2048];
  const loadRatioTiers = thresholds?.loadRatioTiers ?? [2.5, 1.25, 0.85];
  const diskMbTiers = thresholds?.diskMbTiers ?? [1024, 2048, 5120];
  const contextLimitBytes = thresholds?.contextLimitBytes ?? (128 * 1024 * 1024);
  const contextPctTiers = thresholds?.contextPctTiers ?? [92, 85, 75];
  const recordingsTiers = thresholds?.recordingsTiers ?? [8, 7, 6];
  const ignoreMacOsFreemem = thresholds?.ignoreMacOsFreemem ?? (metrics.platform === 'darwin');
  const ignoreRam = Boolean(ignoreMacOsFreemem && metrics.platform === 'darwin' && !metrics.ramOverridden);

  const reasons = [];
  const warnings = [];

  let ramTier;
  if (ignoreRam) {
    ramTier = 3;
    warnings.push('macos-freemem-unreliable');
  } else {
    const pctTier = metrics.freeRamPct >= ramPctTiers[2] ? 3
      : (metrics.freeRamPct >= ramPctTiers[1] ? 2 : (metrics.freeRamPct >= ramPctTiers[0] ? 1 : 0));
    const mbTier = metrics.freeRamMb >= ramMbTiers[2] ? 3
      : (metrics.freeRamMb >= ramMbTiers[1] ? 2 : (metrics.freeRamMb >= ramMbTiers[0] ? 1 : 0));
    ramTier = Math.min(pctTier, mbTier);
    if (ramTier < 3) {
      reasons.push(`low-ram: ${metrics.freeRamPct?.toFixed(1)}% (${Math.round(metrics.freeRamMb)} MB)`);
    }
  }

  const cpuTier = metrics.loadRatio <= loadRatioTiers[2] ? 3
    : (metrics.loadRatio <= loadRatioTiers[1] ? 2 : (metrics.loadRatio <= loadRatioTiers[0] ? 1 : 0));
  if (cpuTier < 3) reasons.push(`high-cpu-load: ratio ${Number(metrics.loadRatio).toFixed(2)}`);

  const diskTier = metrics.freeDiskMb >= diskMbTiers[2] ? 3
    : (metrics.freeDiskMb >= diskMbTiers[1] ? 2 : (metrics.freeDiskMb >= diskMbTiers[0] ? 1 : 0));
  if (diskTier < 3) reasons.push(`low-disk: ${Math.round(metrics.freeDiskMb)} MB free`);

  const sessionBytes = metrics.sessionBytes ?? 0;
  const ctxPct = contextLimitBytes > 0 ? (sessionBytes / contextLimitBytes) * 100 : 0;
  const contextTier = ctxPct < contextPctTiers[2] ? 3
    : (ctxPct < contextPctTiers[1] ? 2 : (ctxPct < contextPctTiers[0] ? 1 : 0));
  if (contextTier === 2) warnings.push(`context-approaching-limit: ${ctxPct.toFixed(1)}%`);
  else if (contextTier <= 1) reasons.push(`context-near-cap: ${ctxPct.toFixed(1)}%`);

  const recs = metrics.openRecordings ?? 0;
  const recordingsTier = recs < recordingsTiers[2] ? 3
    : (recs < recordingsTiers[1] ? 2 : (recs < recordingsTiers[0] ? 1 : 0));
  if (recordingsTier === 2) warnings.push(`recordings-approaching-cap: ${recs} open`);
  else if (recordingsTier <= 1) reasons.push(`recordings-near-or-at-cap: ${recs} open`);

  if (sessionBytes > 0 && Number.isFinite(metrics.freeRamBytes) && metrics.freeRamBytes < 2 * sessionBytes) {
    warnings.push('seal-oom-risk');
  }

  const rawWorkers = Math.min(maxWorkers, ramTier, cpuTier, diskTier, contextTier, recordingsTier);
  const prevWorkers = prevState?.prevWorkers ?? prevState?.recommendedWorkers ?? null;

  let recommendedWorkers = rawWorkers;
  if (prevWorkers !== null && Number.isFinite(prevWorkers)) {
    if (rawWorkers <= prevWorkers) {
      recommendedWorkers = rawWorkers;
    } else {
      const nextTier = Math.min(rawWorkers, prevWorkers + 1);
      const idx = Math.max(0, Math.min(2, nextTier - 1));
      const ramPctReq = ramPctTiers[idx] + 5;
      const loadRatioReq = loadRatioTiers[idx] - 0.15;
      const ramOk = ignoreRam || (metrics.freeRamPct >= ramPctReq && metrics.freeRamMb >= ramMbTiers[idx]);
      const cpuOk = metrics.loadRatio <= loadRatioReq;
      if (ramOk && cpuOk) {
        recommendedWorkers = nextTier;
      } else {
        recommendedWorkers = prevWorkers;
        warnings.push('hysteresis-hold');
      }
    }
  }

  const status = recommendedWorkers === 0
    ? 'critical'
    : (recommendedWorkers < maxWorkers ? 'degraded' : 'ok');

  return {
    status,
    recommendedWorkers,
    rawWorkers,
    tiers: { ramTier, cpuTier, diskTier, contextTier, recordingsTier },
    reasons,
    warnings,
    metrics,
  };
}

export function cmdHealth(root, argv) {
  let asJson = false;
  let sessionBytes = 0;
  let openRecordings = 0;
  let contextLimitMib = 128;
  let prevWorkers = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') asJson = true;
    else if (a === '--session-bytes') {
      sessionBytes = Number(argv[++i]);
      if (!Number.isFinite(sessionBytes) || sessionBytes < 0) return fail('health: --session-bytes must be >= 0');
    } else if (a === '--open-recordings') {
      openRecordings = Number(argv[++i]);
      if (!Number.isFinite(openRecordings) || openRecordings < 0) return fail('health: --open-recordings must be >= 0');
    } else if (a === '--context-limit-mib') {
      contextLimitMib = Number(argv[++i]);
      if (!Number.isFinite(contextLimitMib) || contextLimitMib <= 0) return fail('health: --context-limit-mib must be > 0');
    } else if (a === '--prev-workers') {
      prevWorkers = Number(argv[++i]);
      if (!Number.isFinite(prevWorkers) || prevWorkers < 0) return fail('health: --prev-workers must be >= 0');
    } else {
      return fail(`health: unknown option ${a}`);
    }
  }

  const metrics = sampleSystemMetrics(root, { sessionBytes, openRecordings });
  const h = evaluateHealth(
    metrics,
    { contextLimitBytes: contextLimitMib * 1048576 },
    prevWorkers !== null ? { prevWorkers } : null,
  );
  const museChiper = detectMuseChiper();
  const payload = {
    status: h.status,
    recommendedWorkers: h.recommendedWorkers,
    reasons: h.reasons,
    warnings: h.warnings,
    metrics: h.metrics,
    museChiper,
  };

  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(`Health: ${h.status.toUpperCase()} | recommendedWorkers=${h.recommendedWorkers}`);
    for (const w of h.warnings) console.log(`  warn: ${w}`);
    for (const r of h.reasons) console.log(`  reason: ${r}`);
  }
  return h.status === 'critical' ? 5 : 0;
}

// ---------------------------------------------------------------------------
// clean — Safe Sandbox Cleanup (Strict Containment + Protected-Path Guard)
// ---------------------------------------------------------------------------

const SANDBOX_CLEAN_DIRS = new Set([
  'target', '.tmp', 'tmp', 'node_modules', '__pycache__', '.pytest_cache', 'dist', 'build', '.cache', 'out-tmp',
]);
const SANDBOX_CLEAN_EXTS = ['.tar.gz', '.tgz', '.zip', '.log', '.tmp'];
const SANDBOX_PROTECTED_NAMES = new Set([
  'frontier', 'research', 'best', 'final', 'checkpoint', 'loop-config.json',
]);

function isAlwaysProtectedEntry(name) {
  if (SANDBOX_PROTECTED_NAMES.has(name)) return true;
  if (name.endsWith('.checkpoint.json') || name.endsWith('.jsonl')) return true;
  return false;
}

function dirSizeBytesSafe(dirPath) {
  let total = 0;
  let entries;
  try { entries = readdirSync(dirPath, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const full = join(dirPath, e.name);
    let st;
    try { st = lstatSync(full); } catch { continue; }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) total += dirSizeBytesSafe(full);
    else if (st.isFile()) total += st.size;
  }
  return total;
}

function hasProtectedDescendant(dirPath) {
  let entries;
  try { entries = readdirSync(dirPath, { withFileTypes: true }); } catch { return false; }
  for (const e of entries) {
    if (isAlwaysProtectedEntry(e.name)) return true;
    const full = join(dirPath, e.name);
    let st;
    try { st = lstatSync(full); } catch { continue; }
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory() && hasProtectedDescendant(full)) return true;
  }
  return false;
}

function hasActiveCheckpointInSlug(slugDir) {
  let entries;
  try { entries = readdirSync(slugDir, { withFileTypes: true }); } catch { return false; }
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.checkpoint.json')) continue;
    try {
      const cp = JSON.parse(readFileSync(join(slugDir, e.name), 'utf8'));
      if (cp?.status === 'continue') return true;
    } catch { /* ignore */ }
  }
  return false;
}

export function cleanSandbox(
  sandboxRoot = join(homedir(), 'workspace', 'sandboxes', 'make-fun'),
  opts = {},
) {
  const {
    activeSlug = null,
    aggressive = false,
    dryRun = false,
    minAgeMinutes = 15,
    staleSlugHours = 24,
    allowCustomRoot = false,
    nowMs = Date.now(),
    homeDir = homedir(),
    env = process.env,
  } = opts;

  if (!sandboxRoot || typeof sandboxRoot !== 'string') {
    return { ok: false, error: 'unsafe-sandbox-root', reclaimedBytes: 0, removed: [] };
  }

  const realRoot = resolveCanonical(sandboxRoot);
  const realHome = resolveCanonical(homeDir);
  const realTmp = resolveCanonical('/tmp');
  const realOsTmp = resolveCanonical(tmpdir());
  const defaultRoot = resolveCanonical(join(homeDir, 'workspace', 'sandboxes', 'make-fun'));

  // Refuse filesystem root, home root, /tmp root
  if (dirname(realRoot) === realRoot || realRoot === realHome || realRoot === realTmp || realRoot === realOsTmp) {
    return { ok: false, error: 'unsafe-sandbox-root', reclaimedBytes: 0, removed: [] };
  }

  // Refuse Muse Chiper protected paths or parents containing protected paths
  const extraProtected = [
    ...museProtectedDirs(homeDir, env),
    resolveCanonical(join(homeDir, 'workspace', 'custom-skills')),
  ];
  if (isProtectedMusePath(realRoot, { homeDir, env })) {
    return { ok: false, error: 'unsafe-sandbox-root', reclaimedBytes: 0, removed: [] };
  }
  for (const pd of extraProtected) {
    if (realRoot === pd || realRoot.startsWith(pd + sep) || pd.startsWith(realRoot + sep)) {
      return { ok: false, error: 'unsafe-sandbox-root', reclaimedBytes: 0, removed: [] };
    }
  }

  // Must be under default sandbox root, look like a sandbox dir, or have allowCustomRoot
  const underDefault = realRoot === defaultRoot || realRoot.startsWith(defaultRoot + sep);
  const looksLikeSandbox = /(?:sandbox|sandboxes|make-fun|tmp-test|mf-test|mf-clean)/i.test(
    `${basename(dirname(realRoot))}/${basename(realRoot)}`,
  );
  if (!underDefault && !allowCustomRoot && !looksLikeSandbox) {
    return { ok: false, error: 'unsafe-sandbox-root', reclaimedBytes: 0, removed: [] };
  }

  if (!existsSync(sandboxRoot)) {
    return { ok: true, skipped: true, reason: 'sandbox-missing', reclaimedBytes: 0, removed: [] };
  }

  let rootLstat;
  try { rootLstat = lstatSync(sandboxRoot); } catch {
    return { ok: true, skipped: true, reason: 'sandbox-missing', reclaimedBytes: 0, removed: [] };
  }
  if (rootLstat.isSymbolicLink() || !rootLstat.isDirectory()) {
    return { ok: false, error: 'unsafe-sandbox-root', reclaimedBytes: 0, removed: [] };
  }

  const removed = [];
  let reclaimedBytes = 0;

  const cleanInside = (dirPath, isActive) => {
    let entries;
    try { entries = readdirSync(dirPath, { withFileTypes: true }); } catch { return; }
    const effMinAge = (aggressive && !isActive) ? 0 : minAgeMinutes;

    for (const e of entries) {
      if (isAlwaysProtectedEntry(e.name)) continue;
      const full = join(dirPath, e.name);
      let st;
      try { st = lstatSync(full); } catch { continue; }
      if (st.isSymbolicLink()) continue;

      if (st.isDirectory()) {
        if (SANDBOX_CLEAN_DIRS.has(e.name)) {
          const ageMin = (nowMs - st.mtimeMs) / 60_000;
          if (ageMin >= effMinAge) {
            const bytes = dirSizeBytesSafe(full);
            removed.push({ path: full, bytes, kind: 'dir' });
            reclaimedBytes += bytes;
            if (!dryRun) rmSync(full, { recursive: true, force: true });
          }
        } else {
          cleanInside(full, isActive);
        }
      } else if (st.isFile()) {
        if (SANDBOX_CLEAN_EXTS.some((ext) => e.name.endsWith(ext))) {
          const ageMin = (nowMs - st.mtimeMs) / 60_000;
          if (ageMin >= effMinAge) {
            removed.push({ path: full, bytes: st.size, kind: 'file' });
            reclaimedBytes += st.size;
            if (!dryRun) rmSync(full, { force: true });
          }
        }
      }
    }
  };

  let topEntries;
  try { topEntries = readdirSync(realRoot, { withFileTypes: true }); } catch { topEntries = []; }
  for (const e of topEntries) {
    if (isAlwaysProtectedEntry(e.name)) continue;
    const full = join(realRoot, e.name);
    let st;
    try { st = lstatSync(full); } catch { continue; }
    if (st.isSymbolicLink()) continue;

    if (st.isDirectory()) {
      const isActive = Boolean(activeSlug && e.name === activeSlug);
      if (aggressive && !isActive && !hasActiveCheckpointInSlug(full)) {
        const ageHours = (nowMs - st.mtimeMs) / 3_600_000;
        if (ageHours >= staleSlugHours && !hasProtectedDescendant(full)) {
          const bytes = dirSizeBytesSafe(full);
          removed.push({ path: full, bytes, kind: 'stale-slug' });
          reclaimedBytes += bytes;
          if (!dryRun) rmSync(full, { recursive: true, force: true });
          continue;
        }
      }
      cleanInside(full, isActive);
    } else if (st.isFile()) {
      if (SANDBOX_CLEAN_EXTS.some((ext) => e.name.endsWith(ext))) {
        const ageMin = (nowMs - st.mtimeMs) / 60_000;
        if (ageMin >= minAgeMinutes) {
          removed.push({ path: full, bytes: st.size, kind: 'file' });
          reclaimedBytes += st.size;
          if (!dryRun) rmSync(full, { force: true });
        }
      }
    }
  }

  return { ok: true, dryRun, sandboxRoot: realRoot, reclaimedBytes, removed };
}

export function cmdClean(argv = []) {
  let dryRun = false;
  let sandboxDir;
  let activeSlug = null;
  let aggressive = false;
  let asJson = false;
  let allowCustomRoot = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') dryRun = true;
    else if (a === '--sandbox') sandboxDir = argv[++i];
    else if (a === '--active-slug') activeSlug = argv[++i];
    else if (a === '--aggressive') aggressive = true;
    else if (a === '--json') asJson = true;
    else if (a === '--allow-custom-root') allowCustomRoot = true;
    else return fail(`clean: unknown option ${a}`);
  }

  const res = cleanSandbox(sandboxDir, { dryRun, activeSlug, aggressive, allowCustomRoot });
  if (asJson) {
    console.log(JSON.stringify(res, null, 2));
  } else if (!res.ok) {
    console.error(`clean FAILED: ${res.error}`);
  } else if (res.skipped) {
    console.log(`clean skipped: ${res.reason}`);
  } else {
    console.log(`clean ${dryRun ? '(dry-run) ' : ''}reclaimed ${res.reclaimedBytes} bytes across ${res.removed.length} entries`);
  }
  return res.ok ? 0 : 1;
}

// ---------------------------------------------------------------------------
// track — record a variant metric line (size_bytes computed, never trusted)
// ---------------------------------------------------------------------------

export function cmdTrack(root, argv) {
  const positional = [];
  let stageFlag = null;
  let primaryMetric = 'score';
  let primaryDirection = null;
  let tieBreakDirection = null;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--stage') stageFlag = argv[++i];
    else if (a === '--primary-metric') primaryMetric = argv[++i];
    else if (a === '--primary-direction') primaryDirection = argv[++i];
    else if (a === '--tiebreak-direction') tieBreakDirection = argv[++i];
    else if (a.startsWith('--')) return fail(`track: unknown option ${a}`);
    else positional.push(a);
  }

  const [slug, raw] = positional;
  if (!slug || !raw) {
    return fail('usage: mf.mjs track <slug> <variant-json|@file> [--primary-metric <name>] [--primary-direction <min|max>] [--tiebreak-direction <min|max>] [--stage <primary|tiebreak>]');
  }
  let variant;
  try { variant = parseJsonArg(raw, 'variant'); } catch (e) { return fail(`track: invalid variant JSON: ${e.message}`); }
  if (stageFlag && variant && typeof variant === 'object' && variant.stage === undefined) {
    variant.stage = stageFlag;
  }

  const lines = readFrontier(root, slug);
  const stage = stageFlag ?? variant?.stage ?? 'primary';
  const compareOpts = {
    stage,
    primaryMetric,
    ...(primaryDirection ? { primaryDirection } : {}),
    ...(tieBreakDirection ? { tieBreakDirection } : {}),
  };
  const best = bestSoFar(lines, compareOpts);
  const v = validateVariant(variant, best);
  if (!v.ok) {
    console.error('track REJECTED:');
    for (const r of v.reasons) console.error(`  - ${r}`);
    return 1;
  }

  const iter = lines.filter((l) => l.type === 'variant').length + 1;
  const line = {
    type: 'variant',
    ts: Date.now(),
    iso: new Date().toISOString(),
    slug,
    iter,
    stage: v.variant.stage ?? stage,
    metricType: v.variant.metricType,
    variant: v.variant.variant ?? v.variant.name ?? `iter-${iter}`,
    strategyClass: v.variant.strategyClass ?? null,
    score: v.variant.score,
    mainBytes: v.variant.mainBytes ?? null,
    ownerJson: v.variant.ownerJson,
    entryPathBytes: v.variant.entryPathBytes ?? DEFAULT_ENTRY_PATH_BYTES,
    ownerJsonBytes: v.variant.ownerJsonBytes ?? DEFAULT_OWNER_JSON_BYTES,
    sizeBytes: v.sizeBytes,
    ...(v.variant.tieBreak !== undefined ? { tieBreak: v.variant.tieBreak } : {}),
    ...(v.variant.tieBreakDirection !== undefined ? { tieBreakDirection: v.variant.tieBreakDirection } : {}),
    ...(v.variant.sizeCompressed !== undefined ? { sizeCompressed: v.variant.sizeCompressed } : {}),
    wallS: v.variant.wallS ?? null,
    rssMb: v.variant.rssMb ?? null,
    codeHash: v.variant.codeHash ?? null,
    note: v.variant.note ?? null,
  };
  appendFrontier(root, slug, line);
  const isNewBest = isBetter(line, best, compareOpts);
  console.log(JSON.stringify({ ...line, newBest: isNewBest }, null, 2));
  return 0;
}

// ---------------------------------------------------------------------------
// gate — deterministic pre-submit gate
// ---------------------------------------------------------------------------

export function cmdGate(root, argv) {
  const positional = [];
  let starter = null;
  let quotaPath = null;
  let repoDir;
  let title = null;
  let outputDir = null;
  let noGitHistory = false;
  let noChiperHooks = false;
  let primaryMetric = 'score';
  let primaryDirection = null;
  let tieBreakDirection = null;
  let stage = 'primary';

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--starter') starter = argv[++i];
    else if (a === '--quota') quotaPath = argv[++i];
    else if (a === '--repo') repoDir = argv[++i];
    else if (a === '--title') title = argv[++i];
    else if (a === '--output-dir') outputDir = argv[++i];
    else if (a === '--no-git-history') noGitHistory = true;
    else if (a === '--no-chiper-hooks') noChiperHooks = true;
    else if (a === '--primary-metric') primaryMetric = argv[++i];
    else if (a === '--primary-direction') primaryDirection = argv[++i];
    else if (a === '--tiebreak-direction') tieBreakDirection = argv[++i];
    else if (a === '--stage') stage = argv[++i];
    else if (a.startsWith('--')) return fail(`gate: unknown option ${a}`);
    else positional.push(a);
  }

  const [slug, raw] = positional;
  if (!slug || !raw) {
    return fail('usage: mf.mjs gate <slug> <variant-json|@file> [--starter <path>] [--quota <path>] [--repo <dir>] [--title <str>] [--output-dir <dir>] [--no-git-history] [--no-chiper-hooks]');
  }
  let variant;
  try { variant = parseJsonArg(raw, 'variant'); } catch (e) { return fail(`gate: invalid variant JSON: ${e.message}`); }

  const reasons = [];
  const warnings = [];
  const lines = readFrontier(root, slug);
  const compareOpts = {
    stage: variant.stage ?? stage,
    primaryMetric,
    ...(primaryDirection ? { primaryDirection } : {}),
    ...(tieBreakDirection ? { tieBreakDirection } : {}),
  };
  const best = bestSoFar(lines, compareOpts);

  // 1. strictly better than best-so-far
  if (best) {
    const size = Number.isFinite(variant.mainBytes)
      ? sizeBytes(variant.mainBytes, variant.ownerJson === true, sizeOptsFromVariant(variant))
      : (Number.isFinite(variant.sizeBytes) ? variant.sizeBytes : null);
    const cand = {
      score: variant.score,
      sizeBytes: size,
      tieBreak: variant.tieBreak,
      tieBreakDirection: variant.tieBreakDirection,
    };
    if (!isBetter(cand, best, compareOpts)) {
      reasons.push(`not strictly better than best-so-far (best: score ${best.score}, sizeBytes ${best.sizeBytes}, tieBreak ${best.tieBreak ?? 'n/a'}; candidate: score ${cand.score}, sizeBytes ${cand.sizeBytes}, tieBreak ${cand.tieBreak ?? 'n/a'}) — a tie is NOT better`);
    }
  } else {
    warnings.push('no best-so-far recorded yet; strictly-better check skipped (first variant)');
  }

  // 2. worst-case wall <= wallMaxS
  const wallMax = variant.wallMaxS ?? WALL_MAX_S;
  const rssMax = variant.rssMaxMb ?? RSS_MAX_MB;
  if (!Number.isFinite(wallMax) || wallMax <= 0) reasons.push('invalid number: wallMaxS (must be > 0)');
  else if (!Number.isFinite(variant.wallS)) reasons.push('missing number: wallS (worst-case wall time required)');
  else if (variant.wallS > wallMax) reasons.push(`wall ${variant.wallS}s exceeds max ${wallMax}s${wallMax === WALL_MAX_S ? ' (3x headroom vs the 60s server budget)' : ' (variant wallMaxS)'}`);

  // 3. RSS <= rssMaxMb
  if (!Number.isFinite(rssMax) || rssMax <= 0) reasons.push('invalid number: rssMaxMb (must be > 0)');
  else if (!Number.isFinite(variant.rssMb)) reasons.push('missing number: rssMb (worst-case RSS required)');
  else if (variant.rssMb > rssMax) reasons.push(`RSS ${variant.rssMb}MB exceeds max ${rssMax}MB`);

  // 4. LICENSE byte-identical to starter
  const starterPath = variant.starterLicensePath || starter;
  const licensePath = variant.licensePath
    || (variant.entryDir ? join(variant.entryDir, 'LICENSE') : (repoDir ? join(repoDir, 'LICENSE') : null));
  if (licensePath && starterPath) {
    if (!existsSync(licensePath)) reasons.push(`LICENSE not found at ${licensePath}`);
    else if (!existsSync(starterPath)) reasons.push(`starter LICENSE not found at ${starterPath}`);
    else if (sha256File(licensePath) !== sha256File(starterPath)) reasons.push('LICENSE is not byte-identical to the starter LICENSE (hash mismatch)');
  } else {
    warnings.push('LICENSE check skipped: no starter path given (pass --starter <path> to enable hash compare)');
  }

  // 5. secret scan over entry files and repoDir
  const scanTargets = [];
  if (variant.entryDir) scanTargets.push(variant.entryDir);
  if (Array.isArray(variant.files)) scanTargets.push(...variant.files);
  if (repoDir && !scanTargets.includes(repoDir)) scanTargets.push(repoDir);
  if (scanTargets.length > 0) {
    const hits = scanSecrets(scanTargets);
    for (const h of hits) reasons.push(`secret scan hit: pattern "${h.pattern}" in ${h.file} (secret value never printed)`);
  } else {
    warnings.push('secret scan skipped: no entryDir/files/--repo given');
  }

  // 6. quota check via evaluateQuota
  const qPath = variant.quotaPath || quotaPath || join(root, 'frontier', `${slug}-quota.json`);
  if (existsSync(qPath)) {
    try {
      const q = JSON.parse(readFileSync(qPath, 'utf8'));
      const qr = evaluateQuota(q);
      for (const w of qr.warnings) warnings.push(w);
      for (const r of qr.reasons) reasons.push(r);
    } catch (e) {
      warnings.push(`quota file ${qPath} unreadable: ${e.message}`);
    }
  } else {
    warnings.push(`quota file not found (${qPath}); check /quota manually before submitting`);
  }

  // 7. Preflight intake checks
  const preflight = runPreflightIntakeChecks({
    repoDir,
    title: title ?? variant.title,
    outputDir: outputDir ?? variant.outputDir,
    starterPath,
    checkGitHistory: !noGitHistory,
  });
  for (const w of preflight.warnings) warnings.push(w);
  for (const r of preflight.reasons) reasons.push(r);

  // 8. Muse Chiper Layer-2 scan-secrets.sh hook
  if (!noChiperHooks && process.env.MF_DISABLE_CHIPER_DETECT !== '1') {
    const targetDir = repoDir || variant.entryDir;
    if (targetDir && existsSync(targetDir)) {
      const chiper = detectMuseChiper();
      if (chiper.scanSecretsExecutable && chiper.gitleaksExecutable) {
        const resDir = spawnSync('bash', [chiper.scanSecretsPath, targetDir], {
          shell: false,
          encoding: 'utf8',
          timeout: 15_000,
        });
        if (resDir.error) {
          warnings.push(`chiper scan-secrets non-fatal error: ${resDir.error.message}`);
        } else if (resDir.status === 1) {
          reasons.push(`Muse Chiper scan-secrets detected secret leak in ${targetDir}`);
        } else if (resDir.status !== 0) {
          warnings.push(`chiper scan-secrets non-fatal exit ${resDir.status}`);
        }

        if (repoDir && !noGitHistory && existsSync(join(repoDir, '.git'))) {
          const resHist = spawnSync('bash', [chiper.scanSecretsPath, '--history', repoDir], {
            shell: false,
            encoding: 'utf8',
            timeout: 15_000,
          });
          if (resHist.error) {
            warnings.push(`chiper scan-secrets --history non-fatal error: ${resHist.error.message}`);
          } else if (resHist.status === 1) {
            reasons.push(`Muse Chiper scan-secrets --history detected secret leak in ${repoDir}`);
          } else if (resHist.status !== 0) {
            warnings.push(`chiper scan-secrets --history non-fatal exit ${resHist.status}`);
          }
        }
      }
    }
  }

  const pass = reasons.length === 0;
  console.log(pass ? 'GATE PASS' : 'GATE FAIL');
  for (const w of warnings) console.log(`  warn: ${w}`);
  for (const r of reasons) console.log(`  fail: ${r}`);
  console.log(JSON.stringify({ slug, pass, reasons, warnings }, null, 2));
  return pass ? 0 : 1;
}

// ---------------------------------------------------------------------------
// loop — Exhaustion Loop v3 outer controller (state only; NO LLM calls)
// ---------------------------------------------------------------------------

export function meetsSaturation(variant, primarySaturation, primaryMetric = 'score', primaryDirection = 'max') {
  if (!variant || !Number.isFinite(primarySaturation)) return false;
  const val = readPrimaryVal(variant, primaryMetric);
  if (!Number.isFinite(val)) return false;
  const dir = normalizeDirection(primaryDirection, 'max');
  return dir === 'min' ? val <= primarySaturation : val >= primarySaturation;
}

export function deriveFrontierState(lines, opts = {}) {
  const stage = opts.stage ?? 'primary';
  const shiftAfterStale = opts.shiftAfterStale ?? 3;
  const primaryMetric = opts.primaryMetric ?? 'score';
  const primaryDirection = opts.primaryDirection ?? (['size', 'time'].includes(metricClass(primaryMetric)) ? 'min' : 'max');
  const tieBreakDirection = opts.tieBreakDirection ?? 'min';

  let best = opts.seedBest ?? null;
  let stale = 0;
  let staleByClass = {};
  let staleInCurrentClass = 0;
  let lastStrategyClass = null;
  const classCounts = {};
  let cutoffLine = null;
  let iterationsDone = 0;

  for (const l of lines || []) {
    if (!l || typeof l !== 'object') continue;
    if (l.type === 'cutoff') {
      cutoffLine = l;
      continue;
    }
    if (l.type !== 'variant') continue;
    iterationsDone++;

    if ((l.stage ?? 'primary') !== stage) continue;
    if (!Number.isFinite(readPrimaryVal(l, primaryMetric))) continue;
    if (metricClass(primaryMetric) === 'size' && !Number.isFinite(l.sizeBytes)) continue;

    const cls = l.strategyClass ?? null;
    if (cls) classCounts[cls] = (classCounts[cls] ?? 0) + 1;

    if (isBetter(l, best, { stage, primaryMetric, primaryDirection, tieBreakDirection })) {
      best = l;
      stale = 0;
      staleByClass = {};
      staleInCurrentClass = 0;
      lastStrategyClass = cls;
    } else {
      stale++;
      if (cls) staleByClass[cls] = (staleByClass[cls] ?? 0) + 1;
      if (cls && cls === lastStrategyClass) staleInCurrentClass++;
      else staleInCurrentClass = cls ? 1 : 0;
      lastStrategyClass = cls;
    }
  }

  const failedClasses = new Set();
  for (const [cls, cnt] of Object.entries(staleByClass)) {
    if (cnt >= shiftAfterStale) failedClasses.add(cls);
  }

  return {
    best,
    stale,
    staleByClass,
    staleInCurrentClass,
    failedClasses,
    lastStrategyClass,
    classCounts,
    cutoffLine,
    iterationsDone,
  };
}

export function selectLoopMetrics(stage, bestVariant, cutoffLine, cfg = {}, primaryBest = bestVariant) {
  if (stage === 'tiebreak') {
    const activeMetric = cutoffLine?.tieBreakMetric ?? cfg.tieBreakMetric ?? 'tieBreak';
    const bestVal = typeof cfg.tieBreakBest === 'number'
      ? cfg.tieBreakBest
      : (Number.isFinite(bestVariant?.tieBreak)
        ? bestVariant.tieBreak
        : (metricClass(activeMetric) === 'size' && Number.isFinite(bestVariant?.sizeBytes) ? bestVariant.sizeBytes : null));

    const pMetric = cfg.primaryMetric ?? 'score';
    const pDir = normalizeDirection(cfg.primaryDirection ?? cutoffLine?.direction ?? cfg.direction)
      ?? (['size', 'time'].includes(metricClass(pMetric)) ? 'min' : 'max');
    const pBestVal = typeof cfg.best === 'number' ? cfg.best : readPrimaryVal(primaryBest, pMetric);
    let primaryBeatsCutoff = false;
    if (Number.isFinite(pBestVal) && Number.isFinite(cutoffLine?.cutoff)) {
      primaryBeatsCutoff = pDir === 'min' ? pBestVal < cutoffLine.cutoff : pBestVal > cutoffLine.cutoff;
    }

    let cutoffVal = typeof cfg.tieBreakCutoff === 'number'
      ? cfg.tieBreakCutoff
      : (primaryBeatsCutoff ? null : (cutoffLine?.tieBreakCutoff ?? null));

    const direction = normalizeDirection(cfg.tieBreakDirection ?? cutoffLine?.tieBreakBetter, 'min');
    const targetVal = typeof cfg.tieBreakTarget === 'number' ? cfg.tieBreakTarget : null;

    let warning = null;
    if (cutoffVal !== null && typeof cfg.tieBreakCutoff !== 'number' && cutoffLine?.tieBreakMetric) {
      const mcActive = metricClass(activeMetric);
      const mcTie = metricClass(cutoffLine.tieBreakMetric);
      if (mcActive && mcTie && mcActive !== mcTie) {
        cutoffVal = null;
        warning = 'cutoff-metric-mismatch';
      }
    }

    return { activeMetric, bestVal, cutoffVal, direction, targetVal, mismatch: false, warning };
  }

  // Stage A ('primary')
  const activeMetric = cfg.primaryMetric ?? 'score';
  const bestVal = typeof cfg.best === 'number' ? cfg.best : readPrimaryVal(bestVariant, activeMetric);
  const cutoffVal = typeof cfg.cutoff === 'number' ? cfg.cutoff : (cutoffLine?.cutoff ?? null);
  const direction = normalizeDirection(cfg.primaryDirection ?? cutoffLine?.direction ?? cfg.direction)
    ?? (['size', 'time'].includes(metricClass(activeMetric)) ? 'min' : 'max');
  const targetVal = cfg.primarySaturation === undefined ? cfg.target : undefined;

  let mismatch = false;
  const skipGuard = typeof cfg.cutoff === 'number' || (!cfg.primaryMetric && cfg.direction === 'min');
  if (!skipGuard && cutoffLine?.cutoffMetric) {
    const mcActive = metricClass(activeMetric);
    const mcCutoff = metricClass(cutoffLine.cutoffMetric);
    if (mcActive && mcCutoff && mcActive !== mcCutoff) {
      mismatch = true;
    }
  }

  return { activeMetric, bestVal, cutoffVal, direction, targetVal, mismatch, warning: null };
}

export function cmdLoop(root, argv, opts = {}) {
  const { sampleFn = sampleSystemMetrics, cleanFn = cleanSandbox } = opts;
  const positional = [];
  let skipResearchFlag = false;
  for (const a of argv) {
    if (a === '--skip-research-check') skipResearchFlag = true;
    else if (a.startsWith('--')) return fail(`loop: unknown option ${a}`);
    else positional.push(a);
  }
  const [slug, cfgPath] = positional;
  if (!slug || !cfgPath) return fail('usage: mf.mjs loop <slug> <config.json> [--skip-research-check]');

  let cfg;
  try { cfg = JSON.parse(readFileSync(resolve(cfgPath), 'utf8')); } catch (e) {
    return fail(`loop: cannot read config ${cfgPath}: ${e.message}`);
  }

  const nowMs = cfg.nowMs ?? Date.now();
  const cpPath = join(root, 'frontier', `${slug}.checkpoint.json`);
  let prevCheckpoint = null;
  if (existsSync(cpPath)) {
    try { prevCheckpoint = JSON.parse(readFileSync(cpPath, 'utf8')); } catch { prevCheckpoint = null; }
  }

  const warnings = [];
  let health = null;
  let curBatchStartedAt = null;
  let curBatchIterStart = null;

  const writeCheckpointAtomic = (cp) => {
    const dir = join(root, 'frontier');
    mkdirSync(dir, { recursive: true });
    const tmp = join(dir, `${slug}.checkpoint.tmp-${process.pid}`);
    writeFileSync(tmp, JSON.stringify(cp, null, 2) + '\n', 'utf8');
    renameSync(tmp, cpPath);
  };

  const buildCheckpoint = (overrides = {}) => ({
    slug,
    ts: new Date(nowMs).toISOString(),
    stage: overrides.stage ?? prevCheckpoint?.stage ?? 'primary',
    horizon: cfg.horizon ?? prevCheckpoint?.horizon ?? 'sprint',
    status: overrides.status ?? 'continue',
    reasonCode: overrides.reasonCode ?? 'continue',
    exitCode: overrides.exitCode ?? 0,
    best: overrides.best !== undefined ? overrides.best : (prevCheckpoint?.best ?? null),
    stale: overrides.stale !== undefined ? overrides.stale : (prevCheckpoint?.stale ?? 0),
    failedClasses: overrides.failedClasses ?? prevCheckpoint?.failedClasses ?? [],
    recommendedWorkers: overrides.recommendedWorkers !== undefined
      ? overrides.recommendedWorkers
      : (health?.recommendedWorkers ?? prevCheckpoint?.recommendedWorkers ?? null),
    batchStartedAt: overrides.batchStartedAt ?? curBatchStartedAt ?? prevCheckpoint?.batchStartedAt ?? new Date(nowMs).toISOString(),
    batchIterStart: overrides.batchIterStart ?? curBatchIterStart ?? prevCheckpoint?.batchIterStart ?? 0,
    nextAction: overrides.nextAction !== undefined ? overrides.nextAction : null,
  });

  const maybeSyncGoal = (cp, extra = {}) => {
    if (!cfg.goalFile) return;
    const sg = syncGoalFile(cfg.goalFile, { slug, checkpoint: cp, pendingA5: cfg.pendingA5 ?? [], ...extra });
    if (!sg.written && sg.error) warnings.push(sg.error);
  };

  // Step 0: Muse Chiper Emergency Brake STOP
  if (cfg.museChiper?.disableDetect !== true && process.env.MF_DISABLE_CHIPER_DETECT !== '1') {
    const chiper = detectMuseChiper();
    if (chiper.hasStopSignal === true) {
      const cp = buildCheckpoint({
        status: 'stopped-by-muse-chiper',
        reasonCode: 'muse-chiper-stop-signal',
        exitCode: 5,
      });
      writeCheckpointAtomic(cp);
      maybeSyncGoal(cp);
      const out = {
        slug,
        status: 'stopped-by-muse-chiper',
        reasonCode: 'muse-chiper-stop-signal',
        reason: `muse-chiper-stop-signal: STOP file present at ${chiper.stopFile}`,
        now: new Date(nowMs).toISOString(),
        warnings,
        checkpoint: cp,
        exit: 5,
      };
      console.log(JSON.stringify(out, null, 2));
      return 5;
    }
  }

  // Step 1: Intake (validateResearch)
  if (!(cfg.skipResearchCheck === true || skipResearchFlag)) {
    const rPath = researchPath(root, slug);
    let rMissing = [];
    if (!existsSync(rPath)) {
      rMissing = [`research file missing: ${rPath}`];
    } else {
      try {
        const rLog = JSON.parse(readFileSync(rPath, 'utf8'));
        const rv = validateResearch(rLog);
        if (!rv.ok) rMissing = rv.missing;
      } catch (e) {
        rMissing = [`research file unreadable: ${e.message}`];
      }
    }
    if (rMissing.length > 0) {
      console.log(JSON.stringify({
        slug,
        status: 'error',
        reasonCode: 'research-invalid',
        reason: `research-invalid: ${rMissing.join('; ')}`,
        missing: rMissing,
        now: new Date(nowMs).toISOString(),
        warnings,
        exit: 1,
      }, null, 2));
      return 1;
    }
  }

  // Step 2: Quota (evaluateQuota)
  let qObj = null;
  let qRes = { pass: true, effectiveLeft: null, reasons: [], warnings: [] };
  if (cfg.quota && typeof cfg.quota === 'object') {
    qObj = cfg.quota;
    qRes = evaluateQuota(qObj);
  } else {
    const qPath = cfg.quotaPath || join(root, 'frontier', `${slug}-quota.json`);
    if (existsSync(qPath)) {
      try {
        const qStat = statSync(qPath);
        const ageMin = (nowMs - qStat.mtimeMs) / 60_000;
        const staleLimit = cfg.quotaStaleMin ?? 30;
        if (ageMin > staleLimit) warnings.push('stale-quota-file');
        qObj = JSON.parse(readFileSync(qPath, 'utf8'));
        qRes = evaluateQuota(qObj);
      } catch (e) {
        warnings.push(`quota-file-unreadable: ${e.message}`);
      }
    } else {
      warnings.push('quota-file-missing');
    }
  }
  for (const w of qRes.warnings) warnings.push(w);
  if (!qRes.pass) {
    const reasonCode = qObj?.entry_fee?.due === true ? 'entry-fee-due' : 'quota-exhausted';
    const reason = `${reasonCode}: ${qRes.reasons.join('; ')}`;
    const cp = buildCheckpoint({ status: 'stopped-budget', reasonCode, exitCode: 2 });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp);
    console.log(JSON.stringify({
      slug,
      status: 'stopped-budget',
      reasonCode,
      reason,
      now: new Date(nowMs).toISOString(),
      warnings,
      checkpoint: cp,
      exit: 2,
    }, null, 2));
    return 2;
  }

  // Step 3: Hardware Governor ("Sapu Sandbox Dulu, Baru Injak Rem")
  const hwCfg = cfg.hardware ?? {};
  const sampleOpts = {
    sessionBytes: hwCfg.sessionBytes ?? 0,
    openRecordings: hwCfg.openRecordings ?? 0,
    platform: hwCfg.platform ?? process.platform,
    metricsOverride: hwCfg.metricsOverride ?? null,
  };
  let metrics = sampleFn(root, sampleOpts);
  health = evaluateHealth(metrics, hwCfg, { prevWorkers: prevCheckpoint?.recommendedWorkers ?? null });
  const diskLowThreshold = hwCfg.diskMbTiers?.[1] ?? 2048;
  let cleanup = { attempted: false, ok: false, skipped: false, reclaimedBytes: 0, removedCount: 0 };
  const hasExplicitSandboxDir = typeof hwCfg.sandboxDir === 'string' && hwCfg.sandboxDir.trim().length > 0;
  const hasInjectedCleanFn = typeof opts?.cleanFn === 'function';
  const skipSimulatedClean = Boolean(hwCfg.metricsOverride) && !hasExplicitSandboxDir && !hasInjectedCleanFn;
  if ((metrics.freeDiskMb < diskLowThreshold || (health.status === 'critical' && health.tiers.diskTier === 0)) &&
      hwCfg.autoCleanSandbox !== false &&
      !skipSimulatedClean) {
    const defaultSandbox = join(homedir(), 'workspace', 'sandboxes', 'make-fun');
    const sbDir = hwCfg.sandboxDir ?? defaultSandbox;
    const cleanRes = cleanFn(sbDir, {
      activeSlug: slug,
      aggressive: health.status === 'critical',
      allowCustomRoot: Boolean(hwCfg.sandboxDir),
      nowMs,
      ...(hwCfg.minAgeMinutes !== undefined ? { minAgeMinutes: hwCfg.minAgeMinutes } : {}),
      ...(hwCfg.staleSlugHours !== undefined ? { staleSlugHours: hwCfg.staleSlugHours } : {}),
    });
    cleanup = {
      attempted: true,
      ok: Boolean(cleanRes.ok),
      skipped: Boolean(cleanRes.skipped),
      reclaimedBytes: cleanRes.reclaimedBytes ?? 0,
      removedCount: cleanRes.removed?.length ?? 0,
      ...(cleanRes.error ? { error: cleanRes.error } : {}),
      ...(cleanRes.reason ? { reason: cleanRes.reason } : {}),
    };
    if (cleanRes.ok && !cleanRes.skipped) {
      const resampleOpts = hwCfg.metricsOverrideAfterClean
        ? { ...sampleOpts, metricsOverride: hwCfg.metricsOverrideAfterClean }
        : sampleOpts;
      metrics = sampleFn(root, resampleOpts);
      health = evaluateHealth(metrics, hwCfg, { prevWorkers: prevCheckpoint?.recommendedWorkers ?? null });
      if (cleanRes.reclaimedBytes > 0 || health.status !== 'critical') {
        warnings.push('sandbox-auto-cleaned');
      }
    }
  }
  for (const w of health.warnings) warnings.push(w);
  if (health.status === 'critical') {
    const reasonCode = 'hardware-limit-reached';
    const reason = `${reasonCode}: ${health.reasons.join('; ')}`;
    const cp = buildCheckpoint({
      status: 'halted-hardware',
      reasonCode,
      exitCode: 5,
      recommendedWorkers: health.recommendedWorkers,
    });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp);
    console.log(JSON.stringify({
      slug,
      status: 'halted-hardware',
      reasonCode,
      reason,
      now: new Date(nowMs).toISOString(),
      warnings,
      health,
      ...(cleanup.attempted ? { cleanup } : {}),
      checkpoint: cp,
      exit: 5,
    }, null, 2));
    return 5;
  }

  // Step 4: 2-Step Frontier Replay & Select Metrics
  const lines = readFrontier(root, slug);
  const primaryMetric = cfg.primaryMetric ?? 'score';
  const shiftAfterStale = cfg.shiftAfterStale ?? 3;
  const preCutoffLine = lastCutoff(lines);
  const primaryDirection = normalizeDirection(cfg.primaryDirection ?? preCutoffLine?.direction ?? cfg.direction)
    ?? (['size', 'time'].includes(metricClass(primaryMetric)) ? 'min' : 'max');
  const tieBreakDirection = normalizeDirection(cfg.tieBreakDirection ?? preCutoffLine?.tieBreakBetter, 'min');

  const pState = deriveFrontierState(lines, {
    stage: 'primary',
    shiftAfterStale,
    primaryMetric,
    primaryDirection,
    tieBreakDirection,
  });
  const primaryBest = pState.best;
  const satTarget = primaryBest ?? (typeof cfg.best === 'number' ? { score: cfg.best, sizeBytes: cfg.best } : null);
  const isTieBreak = meetsSaturation(satTarget, cfg.primarySaturation, primaryMetric, primaryDirection);
  const activeStage = isTieBreak ? 'tiebreak' : 'primary';

  const activeState = activeStage === 'tiebreak'
    ? deriveFrontierState(lines, {
      stage: 'tiebreak',
      seedBest: primaryBest,
      shiftAfterStale,
      primaryMetric,
      primaryDirection,
      tieBreakDirection,
    })
    : pState;

  const bestVariant = activeState.best;
  let stale = activeState.stale;
  let staleInCurrentClass = activeState.staleInCurrentClass;
  let failedClasses = [...activeState.failedClasses];
  let lastStrategyClass = activeState.lastStrategyClass;
  const classCounts = activeState.classCounts;
  let iterationsDone = pState.iterationsDone;
  const cutoffLine = activeState.cutoffLine;

  // Explicit cfg overrides (replace semantics)
  if (cfg.stale !== undefined) stale = Number(cfg.stale);
  if (Array.isArray(cfg.failedClasses)) failedClasses = [...cfg.failedClasses];
  if (cfg.iterationsDone !== undefined) iterationsDone = Number(cfg.iterationsDone);
  if (cfg.lastStrategyClass !== undefined) lastStrategyClass = cfg.lastStrategyClass;
  if (cfg.staleInCurrentClass !== undefined) staleInCurrentClass = Number(cfg.staleInCurrentClass);

  const sel = selectLoopMetrics(activeStage, bestVariant, cutoffLine, cfg, primaryBest);
  if (sel.warning) warnings.push(sel.warning);
  if (sel.mismatch) {
    console.log(JSON.stringify({
      slug,
      status: 'error',
      reasonCode: 'cutoff-metric-mismatch',
      reason: `cutoff-metric-mismatch: activeMetric=${sel.activeMetric} vs cutoffMetric=${cutoffLine?.cutoffMetric}`,
      now: new Date(nowMs).toISOString(),
      warnings,
      exit: 1,
    }, null, 2));
    return 1;
  }

  const { activeMetric, bestVal, cutoffVal, direction, targetVal } = sel;

  // Step 5: Budget, Deadline, Marathon Batch-Handoff, & ROI
  const hoursToDeadline = Number.isFinite(cfg.hoursToDeadline)
    ? cfg.hoursToDeadline
    : (cfg.deadlineIso ? (Date.parse(cfg.deadlineIso) - nowMs) / 3_600_000 : NaN);

  // 5a: Deadline buffer
  const deadlineBufferMin = cfg.deadlineBufferMin ?? 15;
  if (Number.isFinite(hoursToDeadline) && hoursToDeadline * 60 <= deadlineBufferMin) {
    const reasonCode = 'deadline-buffer-reached';
    const reason = `${reasonCode}: ${(hoursToDeadline * 60).toFixed(1)} min left <= buffer ${deadlineBufferMin} min`;
    const cp = buildCheckpoint({ status: 'stopped-budget', reasonCode, exitCode: 2, stage: activeStage, best: bestVal, stale, failedClasses });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
    console.log(JSON.stringify({ slug, status: 'stopped-budget', reasonCode, reason, now: new Date(nowMs).toISOString(), warnings, checkpoint: cp, exit: 2 }, null, 2));
    return 2;
  }

  // 5b: Marathon / Explicit Batch-Handoff
  const resetBatch = !prevCheckpoint || ['batch-handoff', 'stopped-by-muse-chiper', 'halted-hardware', 'stopped-budget'].includes(prevCheckpoint.status);
  curBatchStartedAt = resetBatch ? new Date(nowMs).toISOString() : (prevCheckpoint.batchStartedAt ?? new Date(nowMs).toISOString());
  curBatchIterStart = resetBatch ? iterationsDone : (prevCheckpoint.batchIterStart ?? 0);

  const isMarathon = cfg.horizon === 'marathon' || cfg.batchMaxMinutes !== undefined || cfg.batchMaxIterations !== undefined;
  if (isMarathon) {
    const batchMaxMinutes = cfg.batchMaxMinutes ?? 35;
    const batchMaxIterations = cfg.batchMaxIterations ?? 20;
    const batchElapsedMin = Number.isFinite(cfg.batchElapsedMin)
      ? cfg.batchElapsedMin
      : (nowMs - Date.parse(curBatchStartedAt)) / 60_000;
    const batchIterationsDone = Number.isFinite(cfg.batchIterationsDone)
      ? cfg.batchIterationsDone
      : Math.max(0, iterationsDone - curBatchIterStart);
    if (batchElapsedMin >= batchMaxMinutes || batchIterationsDone >= batchMaxIterations) {
      const reasonCode = 'batch-handoff-checkpoint';
      const reason = `${reasonCode}: elapsed=${batchElapsedMin.toFixed(1)}m/${batchMaxMinutes}m, iters=${batchIterationsDone}/${batchMaxIterations}`;
      const cp = buildCheckpoint({ status: 'batch-handoff', reasonCode, exitCode: 5, stage: activeStage, best: bestVal, stale, failedClasses });
      writeCheckpointAtomic(cp);
      maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
      console.log(JSON.stringify({
        slug,
        status: 'batch-handoff',
        reasonCode,
        reason,
        batchElapsedMin,
        batchIterationsDone,
        now: new Date(nowMs).toISOString(),
        warnings,
        checkpoint: cp,
        exit: 5,
      }, null, 2));
      return 5;
    }
  }

  // 5c: Iterations, Wall-time, ROI
  const maxIterations = Number(cfg.budget?.maxIterations);
  if (Number.isFinite(maxIterations) && iterationsDone >= maxIterations) {
    const reasonCode = 'budget-iter-exhausted';
    const reason = `${reasonCode}: iterations ${iterationsDone} >= max ${maxIterations}`;
    const cp = buildCheckpoint({ status: 'stopped-budget', reasonCode, exitCode: 2, stage: activeStage, best: bestVal, stale, failedClasses });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
    console.log(JSON.stringify({ slug, status: 'stopped-budget', reasonCode, reason, now: new Date(nowMs).toISOString(), warnings, checkpoint: cp, exit: 2 }, null, 2));
    return 2;
  }

  const timeMinutes = Number(cfg.budget?.timeMinutes);
  const startedAt = cfg.budget?.startedAt ? Date.parse(cfg.budget.startedAt) : NaN;
  let budgetMinutesRemaining;
  if (Number.isFinite(timeMinutes) && Number.isFinite(startedAt)) {
    const elapsedMin = (nowMs - startedAt) / 60_000;
    if (elapsedMin >= timeMinutes) {
      const reasonCode = 'budget-time-exhausted';
      const reason = `${reasonCode}: elapsed ${elapsedMin.toFixed(1)} min >= budget ${timeMinutes} min`;
      const cp = buildCheckpoint({ status: 'stopped-budget', reasonCode, exitCode: 2, stage: activeStage, best: bestVal, stale, failedClasses });
      writeCheckpointAtomic(cp);
      maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
      console.log(JSON.stringify({ slug, status: 'stopped-budget', reasonCode, reason, now: new Date(nowMs).toISOString(), warnings, checkpoint: cp, exit: 2 }, null, 2));
      return 2;
    }
    budgetMinutesRemaining = Math.max(0, timeMinutes - elapsedMin);
  }

  const tokenCostUsd = Number(cfg.tokenCostUsd ?? 0);
  const prizeTargetUsd = Number(cfg.prizeTargetUsd);
  const mode = cfg.mode ?? 'live';
  if (roiExceeded({ tokenCostUsd, prizeTargetUsd, mode })) {
    const reasonCode = 'budget-roi-exhausted';
    const reason = `${reasonCode}: token cost $${tokenCostUsd} exceeds ROI cap ${ROI_CAP_FRACTION * 100}% of prize target $${prizeTargetUsd} (cap $${(ROI_CAP_FRACTION * prizeTargetUsd).toFixed(2)})`;
    const cp = buildCheckpoint({ status: 'stopped-budget', reasonCode, exitCode: 2, stage: activeStage, best: bestVal, stale, failedClasses });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
    console.log(JSON.stringify({ slug, status: 'stopped-budget', reasonCode, reason, now: new Date(nowMs).toISOString(), warnings, checkpoint: cp, exit: 2 }, null, 2));
    return 2;
  }

  // Step 6: Target Reached
  const targetTerm = terminalCondition({ direction, best: bestVal, target: targetVal });
  if (targetTerm.status === 'target') {
    if (cfg.hardeningRequired === true && !cfg.hardeningPassed) {
      const nextAction = {
        phase: 'hardening',
        stage: activeStage,
        recommendedWorkers: health.recommendedWorkers,
        reason: 'hardening-required before final submit',
      };
      const cp = buildCheckpoint({
        status: 'continue',
        reasonCode: 'hardening-required',
        exitCode: 0,
        stage: activeStage,
        best: bestVal,
        stale,
        failedClasses,
        nextAction,
      });
      writeCheckpointAtomic(cp);
      maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
      console.log(JSON.stringify({
        slug,
        status: 'continue',
        reasonCode: 'hardening-required',
        reason: `hardening-required: ${targetTerm.reason}`,
        stage: activeStage,
        terminal: targetTerm,
        nextAction,
        now: new Date(nowMs).toISOString(),
        warnings,
        health,
        checkpoint: cp,
        exit: 0,
      }, null, 2));
      return 0;
    }
    const cp = buildCheckpoint({
      status: 'target-reached',
      reasonCode: 'target-reached',
      exitCode: 0,
      stage: activeStage,
      best: bestVal,
      stale,
      failedClasses,
    });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
    console.log(JSON.stringify({
      slug,
      status: 'target-reached',
      reasonCode: 'target-reached',
      reason: targetTerm.reason,
      stage: activeStage,
      terminal: targetTerm,
      now: new Date(nowMs).toISOString(),
      warnings,
      health,
      checkpoint: cp,
      exit: 0,
    }, null, 2));
    return 0;
  }

  // Step 7: Cutoff Unreachable (ONLY if maxRemainingGain is finite AND cutoffVal !== null)
  let projectedCutoff = null;
  const vel = cutoffLine?.velocity_per_hour ?? cutoffLine?.velocity_b_per_hour;
  if (Number.isFinite(vel) && Number.isFinite(hoursToDeadline) && Number.isFinite(cutoffVal)) {
    const horizon = Math.min(Math.max(0, hoursToDeadline), cfg.projectionCapHours ?? 24);
    projectedCutoff = direction === 'max' ? cutoffVal + vel * horizon : cutoffVal - vel * horizon;
  }
  const effectiveCutoffForReach = (cfg.useProjectedCutoff === true && Number.isFinite(projectedCutoff))
    ? projectedCutoff
    : cutoffVal;

  const maxGain = activeStage === 'tiebreak' ? cfg.tieBreakMaxRemainingGain : cfg.maxRemainingGain;
  let unreachTerm = { status: 'continue', reason: 'no terminal condition met' };
  if (Number.isFinite(maxGain) && effectiveCutoffForReach !== null) {
    unreachTerm = terminalCondition({
      direction,
      best: bestVal,
      cutoff: effectiveCutoffForReach,
      margin: cfg.margin ?? 0,
      maxRemainingGain: maxGain,
    });
    if (unreachTerm.status === 'unreachable') {
      const reasonCode = 'cutoff-unreachable';
      const cp = buildCheckpoint({
        status: 'stopped-unreachable',
        reasonCode,
        exitCode: 4,
        stage: activeStage,
        best: bestVal,
        stale,
        failedClasses,
      });
      writeCheckpointAtomic(cp);
      maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
      console.log(JSON.stringify({
        slug,
        status: 'stopped-unreachable',
        reasonCode,
        reason: `cutoff-unreachable: ${unreachTerm.reason}`,
        stage: activeStage,
        terminal: unreachTerm,
        ...(projectedCutoff !== null ? { projectedCutoff } : {}),
        now: new Date(nowMs).toISOString(),
        warnings,
        health,
        checkpoint: cp,
        exit: 4,
      }, null, 2));
      return 4;
    }
  }

  // Step 8: Plateau
  const defaultClasses = STRATEGY_CLASSES_BY_CATEGORY[cfg.category ?? 'code'] ?? STRATEGY_CLASSES_BY_CATEGORY.code;
  const allClasses = Array.isArray(cfg.strategyClasses) && cfg.strategyClasses.length > 0 ? cfg.strategyClasses : defaultClasses;
  const notApp = new Set(cfg.notApplicableClasses ?? []);
  const activeClasses = allClasses.filter((c) => !notApp.has(c));

  if (activeClasses.length === 0) {
    warnings.push('no-active-strategy-classes');
    const cp = buildCheckpoint({
      status: 'stopped-plateau',
      reasonCode: 'plateau-exhausted',
      exitCode: 3,
      stage: activeStage,
      best: bestVal,
      stale,
      failedClasses,
    });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
    console.log(JSON.stringify({
      slug,
      status: 'stopped-plateau',
      reasonCode: 'plateau-exhausted',
      reason: 'plateau-exhausted: no active strategy classes remain',
      stage: activeStage,
      now: new Date(nowMs).toISOString(),
      warnings,
      health,
      checkpoint: cp,
      exit: 3,
    }, null, 2));
    return 3;
  }

  const maxStale = Number(cfg.maxStale ?? cfg.plateauN ?? 5);
  const minReq = mode === 'exhaustion'
    ? Math.max(Math.min(2, activeClasses.length), Math.min(cfg.minExhaustedClasses ?? 4, activeClasses.length))
    : Math.min(2, activeClasses.length);

  if (plateauReached(stale, failedClasses, maxStale, minReq)) {
    const cp = buildCheckpoint({
      status: 'stopped-plateau',
      reasonCode: 'plateau-exhausted',
      exitCode: 3,
      stage: activeStage,
      best: bestVal,
      stale,
      failedClasses,
    });
    writeCheckpointAtomic(cp);
    maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });
    console.log(JSON.stringify({
      slug,
      status: 'stopped-plateau',
      reasonCode: 'plateau-exhausted',
      reason: `plateau-exhausted: stale ${stale} >= ${maxStale} with >= ${minReq} failed classes (${failedClasses.join(', ')})`,
      stage: activeStage,
      now: new Date(nowMs).toISOString(),
      warnings,
      health,
      checkpoint: cp,
      exit: 3,
    }, null, 2));
    return 3;
  }

  // Step 9: Continue (Forced Paradigm Shift)
  const failedSet = new Set(failedClasses);
  const staleInCur = Number.isFinite(staleInCurrentClass) ? staleInCurrentClass : stale;
  const shiftParadigm = Boolean(staleInCur >= shiftAfterStale && lastStrategyClass);
  let nextClass = activeClasses.find((c) => !failedSet.has(c));
  let shiftReason = 'first untried or active strategy class';

  if (shiftParadigm || !nextClass) {
    const nonFailedOther = activeClasses.find((c) => c !== lastStrategyClass && !failedSet.has(c));
    if (nonFailedOther) {
      nextClass = nonFailedOther;
      shiftReason = `Forced Paradigm Shift: ${staleInCur} stale iterations in class "${lastStrategyClass}"`;
    } else {
      const sorted = [...activeClasses].sort((a, b) => {
        if (activeClasses.length > 1 && a === lastStrategyClass && b !== lastStrategyClass) return 1;
        if (activeClasses.length > 1 && b === lastStrategyClass && a !== lastStrategyClass) return -1;
        return (classCounts[a] ?? 0) - (classCounts[b] ?? 0);
      });
      nextClass = sorted[0];
      shiftReason = shiftParadigm
        ? `Forced Paradigm Shift (least-tried fallback): ${staleInCur} stale in "${lastStrategyClass}"`
        : 'least-tried strategy class fallback';
    }
  }

  const nextAction = {
    stage: activeStage,
    activeMetric,
    direction,
    strategyClass: nextClass,
    recommendedWorkers: health.recommendedWorkers,
    branch: `try next variant in class "${nextClass}" (stage ${activeStage})`,
    reason: shiftReason,
  };
  const cp = buildCheckpoint({
    status: 'continue',
    reasonCode: 'continue',
    exitCode: 0,
    stage: activeStage,
    best: bestVal,
    stale,
    failedClasses,
    nextAction,
  });
  writeCheckpointAtomic(cp);
  maybeSyncGoal(cp, { best: bestVal, cutoff: cutoffVal });

  console.log(JSON.stringify({
    slug,
    status: 'continue',
    reasonCode: 'continue',
    stage: activeStage,
    activeMetric,
    direction,
    best: bestVal,
    cutoff: cutoffVal,
    ...(projectedCutoff !== null ? { projectedCutoff } : {}),
    ...(budgetMinutesRemaining !== undefined ? { budgetMinutesRemaining } : {}),
    terminal: unreachTerm,
    nextAction,
    state: {
      iterationsDone,
      stale,
      staleInCurrentClass: staleInCur,
      failedClasses,
      tokenCostUsd,
      prizeTargetUsd,
      recommendedWorkers: health.recommendedWorkers,
    },
    now: new Date(nowMs).toISOString(),
    warnings,
    health,
    ...(cleanup.attempted ? { cleanup } : {}),
    checkpoint: cp,
    exit: 0,
  }, null, 2));
  return 0;
}

// ---------------------------------------------------------------------------
// CLI plumbing
// ---------------------------------------------------------------------------

function fail(msg) {
  console.error(msg);
  return 1;
}

function printHelp() {
  console.log(`mf.mjs v${VERSION} — muse-make-fun unified CLI (Exhaustion Loop v3)
Node 22 ESM, stdlib only. No npm install, no Python.
Commands: list | research | poll | track | gate | loop | ev | health | clean

Usage:
  node tools/mf.mjs list [--json] [--all]
      List open bounties (no API key needed). Follows next_cursor pagination
      (max ${LIST_MAX_PAGES} pages) and hides past deadlines unless --all.
  node tools/mf.mjs ev [slug] [--json] [--all] [--allow-fee] [--min-hours <n>] [--enrich <k>]
      Barrier-First EV Portfolio Sniper. Ranks open bounties by evPerHour,
      flags TRAPs (<$50 & >100 subs) and entry_fee consent requirements.
  node tools/mf.mjs research <slug> [--fill <json|@file>] [--evidence <json|@file>] [--timebox <min>]
      Create/validate Phase-0 research log (research/<slug>.json).
  node tools/mf.mjs poll <slug> [--places <n>] [--metric <key>]
      Fetch live leaderboard (?view=performance) and append cutoff + velocity
      to frontier/<slug>.jsonl. Stops cleanly on blind rounds (exit 0).
  node tools/mf.mjs track <slug> <variant-json|@file> [--primary-metric <name>] [--primary-direction <min|max>] [--tiebreak-direction <min|max>] [--stage <primary|tiebreak>]
      Record a variant metric line. sizeBytes computed automatically.
  node tools/mf.mjs gate <slug> <variant-json|@file> [--starter <path>] [--quota <path>] [--repo <dir>] [--title <str>] [--output-dir <dir>] [--no-git-history] [--no-chiper-hooks]
      Deterministic pre-submit gate (strictly-better, wall/RSS, LICENSE,
      secrets + git history + Muse Chiper scan-secrets.sh, quota, preflight).
  node tools/mf.mjs health [--json] [--session-bytes <n>] [--open-recordings <n>] [--context-limit-mib <n>] [--prev-workers <n>]
      Hardware & platform limit governor (RAM/CPU/disk/context/recordings).
      Exit 0 ok/degraded, exit 5 critical (prints valid JSON on --json).
  node tools/mf.mjs clean [--dry-run] [--sandbox <dir>] [--active-slug <slug>] [--aggressive] [--json]
      Safely clean temp/build artifacts in sandbox (strict containment +
      Muse Chiper Protected-Path Guard; skips symlinks & always-protected files).
  node tools/mf.mjs loop <slug> <config.json> [--skip-research-check]
      Exhaustion Loop v3 outer controller (state only, no LLM calls). Exit codes:
        0 = continue / target-reached (or hardening-required)
        1 = error / research-invalid / cutoff-metric-mismatch
        2 = stopped-budget (entry-fee-due / quota / deadline / iter / time / roi)
        3 = stopped-plateau (AI true-limit across minReq strategy classes)
        4 = stopped-unreachable (cutoff mathematically unreachable)
        5 = halted-hardware / stopped-by-muse-chiper / batch-handoff (checkpoint saved)

Environment: MF_ROOT overrides repo root; MF_DISABLE_CHIPER_DETECT=1 isolates tests.
Docs: docs/07-exhaustion-loop.md`);
}

export async function main(argv) {
  const [cmd, ...rest] = argv;
  const root = repoRoot();
  if (!cmd || cmd === '--help' || cmd === 'help') { printHelp(); return 0; }
  if (cmd === '--version') { console.log(`mf.mjs v${VERSION}`); return 0; }
  try {
    switch (cmd) {
      case 'list': return await cmdList(rest);
      case 'research': return cmdResearch(root, rest);
      case 'poll': return await cmdPoll(root, rest);
      case 'track': return cmdTrack(root, rest);
      case 'gate': return cmdGate(root, rest);
      case 'loop': return cmdLoop(root, rest);
      case 'ev': return await cmdEv(root, rest);
      case 'health': return cmdHealth(root, rest);
      case 'clean': return cmdClean(rest);
      default: return fail(`unknown command: ${cmd}\nCommands: list | research | poll | track | gate | loop | ev | health | clean\nRun: node tools/mf.mjs --help`);
    }
  } catch (e) {
    console.error(`mf.mjs ${cmd} FAILED: ${e.message}`);
    return 1;
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
