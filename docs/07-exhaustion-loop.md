# 07 — Exhaustion Loop v3 (True-Limit AI + Hardware Governor + Sprint/Marathon)

> **Alat pelaksana:** `tools/mf.mjs` (**v2.0.0** — Node 22 ESM stdlib-only, 0 `npm install`, 0 Python wajib).
> **Integrasi:** Soft-detect non-invasif (Zero-Touch) terhadap Muse Chiper, sekaligus berjalan 100% standalone.

---

## 1. Masalah yang Dipecahkan oleh v3

- **v1 (8 langkah linear):** berhenti di solusi pertama yang lolos (`satisficing`), sering kalah oleh peserta yang terus mengoptimasi.
- **v2 (ROI cap 15% + keep-best):** masih bisa berhenti prematur pada lomba flagship bernilai besar karena batas ROI token 15%, belum membaca skema API live (`entries[i].values`, `tie_break`, `blind_rounds`), belum memisahkan optimasi Stage A (skor primer) → Stage B (secondary tie-breaker), belum memiliki sensor RAM/disk/CPU/context-size/open-recordings, dan belum mendukung *marathon* multi-hari tanpa menabrak batas siklus 45 menit / `/tmp` 512 MB.

**Exhaustion Loop v3** menggabungkan:
1. **True-Limit AI (`mode: "exhaustion"`):** membebaskan ROI cap 15% pada estimasi token lokal dan memaksa eksplorasi lintas **6 kelas strategi** hingga target tercapai atau AI benar-benar mentok (`minReq` kelas unik gagal + plateau `stale`).
2. **Adaptive Hardware & Platform Limit Governor (`mf health` + `mf clean`):** menjaga stabilitas host (`3 → 2 → 1 → 0` workers) dan mencegah `409 OPEN_RECORDINGS_CAP` (`8`), pelampauan konteks `128 MiB`, OOM saat `record --finish`, dan `/tmp` `512 MB` penuh.
3. **Dual-Horizon (`sprint` vs `marathon`):** dukungan eksekusi rapat untuk bounty cepat maupun Batch-Handoff `35 menit / 20 iterasi` (`exit 5`) yang bersambung mulus lewat `HEARTBEAT.md` `active-goals`.
4. **Invarian Keamanan Mutlak:** `$0` platform cap, 4 Titik A5, `TAINT_EXTERNAL`, dan Zero-Touch Protected Zone Muse Chiper tetap 100% fail-closed.

---

## 2. Tiga Mode Operasi (`cfg.mode`) & Dual-Horizon (`cfg.horizon`)

| Mode | ROI Cap 15% | Minimal Kelas Unik Gagal (`minReq`) | Pemakaian |
|---|---|---|---|
| `"live"` *(default)* | Aktif (`<= 15%` target hadiah) | `Math.min(2, activeClasses.length)` | Bounty harian / Tier B & C |
| `"rd"` | Bebas | `Math.min(2, activeClasses.length)` | Latihan / benchmark offline |
| `"exhaustion"` | **Bebas** *(khusus token lokal)* | `Math.max(Math.min(2, activeClasses.length), Math.min(cfg.minExhaustedClasses ?? 4, activeClasses.length))` | Lomba Tier A / high-EV all-out sampai batas AI & hardware |

- **`horizon: 'sprint'` *(default)*:** Bounty cepat (`< 6` jam, `act/v1`, `desk/v1`, `code-first`). Tidak memicu batch-handoff otomatis kecuali dikonfigurasi manual.
- **`horizon: 'marathon'`:** Lomba multi-hari / flagship (`$400–$1,666`). Memakai Batch-Handoff default **`batchMaxMinutes: 35`** dan **`batchMaxIterations: 20`** (aman di bawah siklus `45m`/`40` langkah Muse Chiper dan ~1 jam batas sesi browser VM).

---

## 3. Arsitektur 9 Langkah Deterministik (`cmdLoop` + Langkah 0)

`node tools/mf.mjs loop <slug> <loop-config.json>` bertindak sebagai **outer controller murni** (tidak memanggil LLM) dan mengeksekusi urutan prioritas deterministik berikut:

### Langkah 0 — Emergency Brake Muse Chiper (`~/.muse-rsi/STOP`)
Mengecek `detectMuseChiper()`. Jika `STOP` file ditemukan (`$MUSE_CIPHER_HOME/STOP`, `$MUSE_RSI_HOME/STOP`, atau `~/.muse-rsi/STOP`), `cmdLoop` langsung menulis atomic checkpoint (`status: 'stopped-by-muse-chiper'`, `reasonCode: 'muse-chiper-stop-signal'`), menyinkronkan `goalFile` (jika ada), dan berhenti **`exit 5`**. *(Flag `MF_DISABLE_CHIPER_DETECT=1` hanya untuk isolasi test offline).*

### Langkah 1 — Intake Gate (`research/<slug>.json`)
Memvalidasi `validateResearch(research)`. Tanpa `research/<slug>.json` yang **VALID**, `cmdLoop` menolak jalan dengan **`exit 1`** (`reasonCode: 'research-invalid'`). Mendukung `leaderboard.cutoff: null` **hanya jika** `blindRounds: true` dengan `blindRoundsNote` non-kosong.

### Langkah 2 — Quota Gate (`evaluateQuota` Single Source of Truth)
Membaca `cfg.quota` atau `frontier/<slug>-quota.json` (mencatat warning `'stale-quota-file'` jika usia file `> quotaStaleMin` menit; warning `'quota-file-missing'` bila absen tanpa memblokir).
- Jika `entry_fee.due === true` → **`exit 2`** (`status: 'stopped-budget'`, `reasonCode: 'entry-fee-due'`).
- Jika `day.left === 0`, `hard_limit.left === 0`, `can_submit === false` (tanpa `blind_round_slot.available`), atau `effectiveLeft < 1` → **`exit 2`** (`status: 'stopped-budget'`, `reasonCode: 'quota-exhausted'`).

### Langkah 3 — Hardware Governor (`mf health`) & Aturan *"Sapu Sandbox Dulu, Baru Injak Rem"*
Memanggil `sampleSystemMetrics` + `evaluateHealth` dengan hysteresis deterministik (turun/darurat seketika `3 → 0`; pemulihan naik maks `+1` worker/tick dan wajib memenuhi deadband RAM `% >= thr + 5` DAN CPU `loadRatio <= thr - 0.15`; `ignoreMacOsFreemem` aktif otomatis di `darwin` bila tidak di-override):

| Metrik | `3` workers (`ok`) | `2` workers (`degraded`) | `1` worker (`degraded`) | `0` workers (`critical` → `exit 5`) |
|---|---|---|---|---|
| **Free RAM** | `>= 25%` & `>= 2048 MB` | `>= 15%` & `>= 1024 MB` | `>= 8%` & `>= 512 MB` | `< 8%` atau `< 512 MB` |
| **CPU Load Ratio** | `<= 0.85` | `> 0.85 .. 1.25` | `> 1.25 .. 2.50` | `> 2.50` |
| **Free Disk** | `>= 5120 MB` | `2048 .. < 5120 MB` | `1024 .. < 2048 MB` | `< 1024 MB` |
| **Context (`sessionBytes`)** | `< 75%` cap (`128 MiB`) | `75% .. < 85%` | `85% .. < 92%` | `>= 92%` |
| **Open Recordings** | `0 – 5` | `6` (`recordings-approaching-cap`) | `7` (sisa 1 slot) | `>= 8` (cegah `409`) |

- **Sapu Sandbox Dulu (Disk Recovery):** Saat disk mepet (`< diskMbTiers[1]` / `critical`), `cmdLoop` otomatis menjalankan `cleanSandbox(sandboxDir, { activeSlug: slug, aggressive: health.status === 'critical' })` lalu **re-sample 1×** (maks 1× per tick, anti-spin). Bila pulih, lanjut dengan warning `'sandbox-auto-cleaned'`; bila masih `critical`, tulis atomic checkpoint + **`exit 5`**.
- **RAM / Konteks Kritis:** **JANGAN pernah** membunuh proses OS atau Muse Chiper — turunkan worker (`3 → 2 → 1`) dan saat `critical` lakukan *early batch-handoff* (`exit 5`) agar sesi segar kembali di tick `HEARTBEAT` berikutnya.
- **Guard `record --finish`:** Jika `sessionBytes > 0 && freeRamBytes < 2 * sessionBytes`, `health` memancarkan warning `seal-oom-risk`.

### Langkah 4 — 2-Step Frontier Replay (Stage A → Stage B) & Unit-Mismatch Guard
1. **Stage A (`primary`):** Mem-replay seluruh baris `stage === 'primary'` pada `frontier/<slug>.jsonl` via `deriveFrontierState` sambil tetap menghitung `iterationsDone` **TOTAL lintas semua stage**.
2. **Transisi Inklusif ke Stage B (`tiebreak`):** Jika `meetsSaturation(primaryBest, cfg.primarySaturation, primaryMetric, primaryDirection)` terpenuhi, `activeStage` berpindah ke `'tiebreak'` dengan seed `primaryBest`. Stage B mengoptimalkan secondary tie-breaker (`size_compressed`, `perf_p50_us`, `spare_plies`, `bytes`) dan **menolak keras** setiap varian yang meregresikan skor primer!
3. **Unit-Mismatch Guard:** Membandingkan `metricClass(activeMetric)` dengan `metricClass(cutoffLine.cutoffMetric)`. Untuk `code-fastest` (mis. `diff-speed-01`), set `"primaryMetric": "cpu_us"` (`'time'` → `'min'`). Jika di Stage A kedua kelas dikenal namun berbeda → **`exit 1`** (`reasonCode: 'cutoff-metric-mismatch'`).

### Langkah 5 — Deadline Buffer, Marathon Batch-Handoff, & Budget
- **`deadlineBufferMin`:** Jika `hoursToDeadline * 60 <= deadlineBufferMin` (default `15`) → **`exit 2`** (`reasonCode: 'deadline-buffer-reached'`).
- **Marathon Batch-Handoff:** Jika `horizon === 'marathon'` (atau batas batch diset eksplisit) dan `batchElapsedMin >= 35 || batchIterationsDone >= 20`, tulis atomic checkpoint (`status: 'batch-handoff'`, `reasonCode: 'batch-handoff-checkpoint'`) + `syncGoalFile` ke `~/workspace/make-fun-goals.md` → **`exit 5`**. Pada tick `HEARTBEAT.md` `active-goals` berikutnya, batch otomatis reset ke `0` dengan konteks jendela segar!
- **`maxIterations` / `timeMinutes` / `roiExceeded`:** Habis = **`exit 2`** (`budget-iter-exhausted` / `budget-time-exhausted` / `budget-roi-exhausted`, di mana `roiExceeded` bebas untuk `'rd'` dan `'exhaustion'`).

### Langkah 6 — Target Reached (`exit 0`)
Jika target tercapai: bila `hardeningRequired && !hardeningPassed` → `exit 0` (`status: 'continue'`, `reasonCode: 'hardening-required'`); selain itu → `exit 0` (`status: 'target-reached'`).

### Langkah 7 — Cutoff Unreachable (`exit 4`)
Dievaluasi **hanya** jika `Number.isFinite(cfg.maxRemainingGain) && cutoffVal !== null` menggunakan formula non-strict:
- Minimisasi: `best - maxRemainingGain >= cutoff - margin` → **`exit 4`** (`cutoff-unreachable`)
- Maksimisasi: `best + maxRemainingGain <= cutoff + margin` → **`exit 4`** (`cutoff-unreachable`)

### Langkah 8 — AI True-Limit Plateau (`exit 3`)
Jika `activeClasses.length === 0` (warning `'no-active-strategy-classes'`) ATAU `stale >= maxStale` (default `5`) **DAN** `new Set(failedClasses).size >= minReq` → **`exit 3`** (`status: 'stopped-plateau'`, `reasonCode: 'plateau-exhausted'`).

### Langkah 9 — Continue & Forced Paradigm Shift (`exit 0`)
- Jika `staleInCurrentClass >= (cfg.shiftAfterStale ?? 3)`, `nextAction.strategyClass` dipaksa bergeser ke kelas berikutnya di `activeClasses` yang belum `exhausted` (memakai 6 kelas default untuk `'code'`: `algorithmic-rewrite` → `data-structure` → `compiled-native-wasm` → `domain-oracle-book` → `compression` → `syntax-golf`).
- Setiap keluar (`exit 0, 2, 3, 4, 5`) selalu menulis **atomic checkpoint** `frontier/<slug>.checkpoint.json` (`.tmp-<pid>` + `renameSync`) dan opsi `syncGoalFile` (dilindungi `realpathSync` Protected-Path Guard).

---

## 4. Ringkasan Exit Codes `mf.mjs loop`

| Exit | Status | `reasonCode` & Arti |
|---|---|---|
| `0` | `continue` / `target-reached` | Lanjutkan iterasi (`nextAction` termasuk `recommendedWorkers` & `stage`, atau `hardening-required`), atau target tercapai |
| `1` | `error` | Argumen/config rusak, `research-invalid`, atau `cutoff-metric-mismatch` |
| `2` | `stopped-budget` | `entry-fee-due`, `quota-exhausted`, `deadline-buffer-reached`, `budget-iter-exhausted`, `budget-time-exhausted`, atau `budget-roi-exhausted` |
| `3` | `stopped-plateau` | AI true-limit plateau tercapai (`plateau-exhausted`) atau `activeClasses.length === 0` |
| `4` | `stopped-unreachable` | Cutoff terbukti tak terjangkau secara matematis (`cutoff-unreachable`) |
| `5` | `halted-hardware` / `stopped-by-muse-chiper` / `batch-handoff` | `hardware-limit-reached`, `muse-chiper-stop-signal` (`~/.muse-rsi/STOP`), atau `batch-handoff-checkpoint` (`35m`/`20 iter`) |

---

## 5. Sandbox, Fase 5 Hardening, & Perintah Harian

- **Sandbox Wajib:** Simpan kit, build, dan file sementara di **`~/workspace/sandboxes/make-fun/<slug>/`** (hindari `/tmp` `512 MB` di VM Muse).
- **Fase 5 Hardening & Visual/Council:** Sebelum submit final, jalankan uji worst-case (`wall`, `RSS`), `--stress` (trading), `--replay` (`agent/v1`), 2× determinisme, `visual-check/check.mjs --strict` + `anti-slop-checklist` (UI/game), `council` (jika tersedia untuk pivot >= $1,000), lalu **`mf gate`** (memicu Layer-2 `scan-secrets.sh` + `gitleaks` jika terdeteksi) dan **`makefun check --dotenv .env`**.
- **Perintah CLI `tools/mf.mjs v2.0.0`:**
  ```bash
  node tools/mf.mjs ev [--allow-fee] [--min-hours 6] [--enrich 5]
  node tools/mf.mjs research <slug> [--fill @research-fill.json]
  node tools/mf.mjs poll <slug> [--places 10] [--metric <key>]
  node tools/mf.mjs track <slug> '<variant-json>' [--stage primary|tiebreak] [--primary-metric score]
  node tools/mf.mjs health [--json] [--session-bytes <n>] [--open-recordings <n>] [--context-limit-mib 128]
  node tools/mf.mjs clean [--dry-run] [--sandbox <dir>] [--active-slug <slug>] [--aggressive] [--json]
  node tools/mf.mjs loop <slug> <loop-config.json>
  node tools/mf.mjs gate <slug> '<variant-json>' --repo <dir> --starter <LICENSE> --quota <quota.json> --title "<judul>"
  ```

---

Sumber: `plan.md` (`S4`, `S5`, `S6`), `tools/mf.mjs`, `references/skill-upstream-v1.5.354.md`.
