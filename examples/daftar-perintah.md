# Daftar Perintah `tools/mf.mjs` (v2.0.0) & CLI Pendamping

> Semua subcommand `tools/mf.mjs` berjalan dengan **Node 22.18+ / 24+ ESM stdlib-only** (0 `npm install`, 0 Python).
> Gunakan `MF_ROOT=<dir>` untuk mengubah root kerja (default: parent dari `tools/`).

## 1. Ringkasan 9 Subcommand `tools/mf.mjs`

| Subcommand | Fungsi Utama | Exit Code |
|---|---|---|
| `list` | Daftar bounty open (mengikuti `next_cursor`, filter deadline lewat) | `0` sukses, `1` error/network |
| `ev` | Skor EV/jam & ranking barrier-first (`--allow-fee`, `--enrich`) | `0` sukses, `1` error/network |
| `research` | Buat & validasi `research/<slug>.json` (Fase 0 wajib sebelum coding) | `0` VALID, `1` INVALID/missing |
| `poll` | Ambil leaderboard live (`?view=performance`), catat cutoff + velocity ke `frontier/<slug>.jsonl` | `0` sukses / blind round aktif, `1` error/kosong |
| `track` | Catat varian ke `frontier/<slug>.jsonl`, hitung `sizeBytes` otomatis, tolak diff identik | `0` tersimpan, `1` ditolak/invalid |
| `gate` | Preflight gate deterministik (strictly-better, wall/RSS, `LICENSE`, secret 2-layer, git history, quota, `/output` mode, `--title`) | `0` PASS, `1` FAIL |
| `loop` | Outer controller Exhaustion Loop v3 (9 langkah, Stage A→B, Sprint/Marathon, Muse Chiper hooks, atomic checkpoint) | `0`–`5` (lihat tabel §3) |
| `health` | Sensor RAM, CPU load ratio, disk, context `128 MiB`, `openRecordings` vs cap `8`, hysteresis `3→2→1→0` | `0` ok/degraded, `5` critical |
| `clean` | Pembersihan sandbox aman berbasis allowlist (skip symlink, jaga `frontier/`/`research/`/checkpoint & Protected Zone) | `0` sukses, `1` root tidak aman |

---

## 2. Referensi Sintaks & Opsi Lengkap

### `list`
```bash
node tools/mf.mjs list [--json] [--all]
```
- `--json`: keluarkan array JSON mentah.
- `--all`: tampilkan juga bounty yang deadline-nya sudah lewat.

### `ev`
```bash
node tools/mf.mjs ev [slug] [--json] [--all] [--allow-fee] [--min-hours <n>] [--enrich <k>]
```
- Tanpa `<slug>`: ambil `/api/competitions?status=open`, pre-rank, lalu enrich `/requirements` untuk Top `k` (default `5`; `--enrich 0` tanpa fetch tambahan).
- Dengan `<slug>`: skor satu bounty beserta `/requirements`.
- `--allow-fee`: izinkan bounty ber-`entry_fee` masuk kandidat `eligible: true` (tetap menandai `consentRequired: true` — butuh izin A5 user!).
- `--min-hours <n>`: saring bounty ber-deadline dengan sisa waktu `< n` jam (default `6`; bounty tanpa deadline tetap dipertahankan).
- Menandai micro-bounty `<$50` dengan `>100` submissions sebagai tier `TRAP`.

### `research`
```bash
node tools/mf.mjs research <slug> [--fill <json|@file>] [--evidence <json|@file>] [--timebox <min>]
```
- Membuat `research/<slug>.json` bila belum ada, lalu memvalidasi seluruh field wajib (`leaderboard` dengan `cutoff` atau `blindRounds: true` + `blindRoundsNote`, `winners` 0–3, `theoreticalFloor`, `failureModes`, `nonCodeTasks`, `searchEvidence`).

### `poll`
```bash
node tools/mf.mjs poll <slug> [--places <n>] [--metric <key>]
```
- Memanggil `${base}/leaderboard?view=performance` terlebih dulu (fallback `${base}/leaderboard`, `${base}`).
- `--places <n>`: peringkat hadiah terakhir untuk menghitung cutoff (default `10`).
- `--metric <key>`: hint metrik bila API tidak mengekspos `rank_key`.
- Jika `blindRounds` aktif dengan `entries: []`, berhenti bersih (`exit 0`) tanpa menulis cutoff `null`.

### `track`
```bash
node tools/mf.mjs track <slug> <variant-json|@file> \
  [--primary-metric <name>] [--primary-direction <min|max>] \
  [--tiebreak-direction <min|max>] [--stage <primary|tiebreak>]
```
- `--primary-metric <name>`: metrik primer (mis. `score`, `sizeBytes`, `cpu_us`, `perf_p50_us`, `time`, `elo`, `judged`).
- `--primary-direction <min|max>`: arah optimasi primer (default otomatis: `min` untuk kelas `size`/`time`, `max` untuk lainnya).
- `--tiebreak-direction <min|max>`: arah secondary tie-breaker (default `min`).
- `--stage <primary|tiebreak>`: tahap optimasi (Stage A primer atau Stage B tie-break).
- Field `metricType`: `'size-coded'` (default, `mainBytes` wajib) atau `'score-only' | 'speed' | 'judged' | 'elo'` (`mainBytes` opsional).
- Menghitung `sizeBytes` otomatis dan menolak varian identik (`sameMetrics` atau `sameHash`).

### `gate`
```bash
node tools/mf.mjs gate <slug> <variant-json|@file> \
  [--starter <path>] [--quota <path>] [--repo <dir>] [--title <str>] \
  [--output-dir <dir>] [--no-git-history] [--no-chiper-hooks] \
  [--primary-metric <name>] [--primary-direction <min|max>] \
  [--tiebreak-direction <min|max>] [--stage <primary|tiebreak>]
```
- Cek `strictly-better` vs best-so-far, `wallS <= wallMaxS` (default `20`), `rssMb <= rssMaxMb` (default `350`), hash `LICENSE` vs `--starter`, secret scan file & git history 50 commit (plus Layer 2 `~/workspace/tools/scan-secrets.sh` + `gitleaks` bila tersedia; matikan via `--no-chiper-hooks` atau `--no-git-history`), `.makefun/freshness.json` forbidden, `README.md` bebas `{owner}`/`{repo}`/`img.shields.io`, `--title` `<= 200` char bebas HTML/`af_`, `/output` berizin `0644`/`0755`, dan `evaluateQuota` (`entry_fee.due`, `day.left`, `blind_round_slot`).

### `loop`
```bash
node tools/mf.mjs loop <slug> <config.json> [--skip-research-check]
```
- Menjalankan 9 langkah deterministik: (0) cek `~/.muse-rsi/STOP`, (1) `validateResearch` (lewati hanya via `--skip-research-check`), (2) `evaluateQuota`, (3) `health` governor + auto-clean sandbox 1× bila disk kritis, (4) 2-step replay `primary → tiebreak` + Unit-Mismatch Guard, (5) `deadlineBufferMin`, `horizon: "sprint" | "marathon"` (`batchMaxMinutes: 35`, `batchMaxIterations: 20`), budget & ROI cap (bebas di `"rd"`/`"exhaustion"`), (6) target reached / `hardening-required`, (7) `cutoff-unreachable`, (8) `plateau`, (9) `continue` + Forced Paradigm Shift + atomic `frontier/<slug>.checkpoint.json` + merge-safe `goalFile`.
- Konfigurasi `--horizon` (`"sprint"` / `"marathon"`), `--stage` (`"primary"` / `"tiebreak"` via `primarySaturation`), `--primary-metric` (`primaryMetric`), dan `museChiper.disableDetect` (`--no-chiper-hooks` di `gate`) dibaca langsung dari `loop-config.json` (lihat `templates/loop-config.example.json`).

### `health`
```bash
node tools/mf.mjs health [--json] [--session-bytes <n>] [--open-recordings <n>] [--context-limit-mib <n>] [--prev-workers <n>]
```
- `--context-limit-mib <n>`: batas konteks MiB (default `128`).
- `--session-bytes <n>`: ukuran sesi aktif (warning `seal-oom-risk` bila `freeRamBytes < 2 * sessionBytes`).
- `--open-recordings <n>`: jumlah recording terbuka (cap akun `8`).
- `--prev-workers <n>`: status worker sebelumnya untuk hysteresis (`+5pp` RAM & `-0.15` CPU load ratio, naik maks `+1`/tick).
- Selalu mencetak JSON valid saat `--json`, bahkan ketika keluar `exit 5` (`critical`).

### `clean`
```bash
node tools/mf.mjs clean [--dry-run] [--sandbox <dir>] [--active-slug <slug>] [--aggressive] [--json]
```
- `--dry-run`: simulasi daftar file/folder yang akan dibersihkan tanpa menghapus apa pun.
- `--sandbox <dir>`: path sandbox (default `~/workspace/sandboxes/make-fun`; menolak `/`, `HOME`, `/tmp`, dan seluruh Muse Chiper Protected Paths).
- `--active-slug <slug>`: lindungi file sumber di slug aktif.
- `--aggressive`: hapus juga slug non-aktif kadaluarsa (`>= 24` jam) di luar nama terlindungi (`frontier`, `research`, `best`, `final`, `checkpoint`, `*.checkpoint.json`, `*.jsonl`, `loop-config.json`).

---

## 3. Tabel Exit Code `0–5` (`mf.mjs loop` & Subcommand Lain)

| Exit Code | Status (`loop`) | `reasonCode` / Arti |
|---|---|---|
| `0` | `continue` / `target-reached` | Lanjut iterasi (`nextAction` + `recommendedWorkers`), `hardening-required`, atau target tercapai; pada `list`/`ev`/`research`/`poll`/`track`/`gate`/`health`/`clean` = sukses / `ok` / `degraded` |
| `1` | `error` | Argumen/config invalid, `research-invalid`, `cutoff-metric-mismatch`; pada subcommand lain = validasi/gate gagal atau API tidak terjangkau |
| `2` | `stopped-budget` | `entry-fee-due`, `quota-exhausted`, `deadline-buffer-reached`, `budget-iter-exhausted`, `budget-time-exhausted`, atau `budget-roi-exhausted` (mode `"live"`) |
| `3` | `stopped-plateau` | `plateau-exhausted` (AI true-limit terverifikasi lintas `minReq` kelas strategi unik, atau `activeClasses.length === 0`); pada `fetch-skill.sh --strict` = versi atau `skill_sha256` drift |
| `4` | `stopped-unreachable` | `cutoff-unreachable` (hanya bila `maxRemainingGain` finite dan cutoff terbukti tak terjangkau secara matematis) |
| `5` | `halted-hardware` / `stopped-by-muse-chiper` / `batch-handoff` | `hardware-limit-reached` (RAM/disk/context 128 MiB/8 open recordings kritis), `muse-chiper-stop-signal` (`~/.muse-rsi/STOP`), atau `batch-handoff-checkpoint` (batch marathon `35m`/`20 iter`); atomic checkpoint tersimpan; pada `health` = status `critical` (`0` workers) |

---

## 4. Perintah Pendamping Repo & Upstream (`v1.5.354`)

```bash
# Setup & verifikasi pin v1.5.354 + skill_sha256
AGENT=muse bash setup/setup.sh
bash tools/check-prereqs.sh
bash tools/fetch-skill.sh --strict

# Kit Make.fun (di dalam folder kit sandbox)
node cli/makefun.mjs init --competition <slug> --source <dir-entry>
node cli/makefun.mjs record --competition <slug> --source <dir-entry>
node cli/makefun.mjs record --stop --competition <slug>
node cli/makefun.mjs grade-local --kit . --bot <dir-entry> --driver process
node cli/makefun.mjs bundle --repo <dir-entry> --dry-run
node cli/makefun.mjs bundle --repo <dir-entry> --out transcripts.tar.gz
node cli/makefun.mjs check --kit . --repo <dir-entry> --transcripts transcripts.tar.gz
node cli/makefun.mjs final <slug> <entry_id>   # pin Force_Last (PUT /final-entry)
node cli/makefun.mjs events --until entry:<id>:leaves:submitted
node cli/makefun.mjs watch --exec '<wake-cmd>'

# Visual check (jika Muse Chiper terpasang)
node ~/workspace/tools/visual-check/check.mjs <url|file> <out-dir> <label> --strict
```

> Catatan auth header: gunakan `x-api-key: af_<TOKEN>` lewat environment variable atau file vault `chmod 600` (atau `MAKEFUN_SIGNER=<cmd>` untuk external signer), jangan pernah hardcode token di repo atau prompt.
