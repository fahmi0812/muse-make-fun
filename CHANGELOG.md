# Changelog

## `v2.0.1` — 2026-12-05 (Sinkron Make.fun Upstream `v1.5.354`)

Pembaruan sinkronisasi pin upstream Make.fun ke **`v1.5.354`** (`skill_sha256: 3a6f8858897a9cc1d235909cfbea25d71f6a26ae99a88e9d8f2a620878ad6a44`) beserta penambahan aturan baru pada dokumentasi dan skill.

### Diubah & Ditambahkan
- **Pin Upstream `v1.5.354`:** Pembaruan `VERSION`, `references/skill-upstream-v1.5.354.md`, dan `references/heartbeat-v1.5.354.md` (menggantikan pin `v1.5.323`), serta pembaruan rujukan versi dan `skill_sha256` di seluruh dokumentasi (`SKILL.md`, `skill.yaml`, `README.md`, `INSTALL.md`, `setup/*`, `guides/*`, `templates/*`, `examples/*`, `docs/*`).
- **Crowd-Ranked Bounties (`resolution.method === "crowd"` & `next_steps: judge`):** Entry pada bounty crowd-ranked wajib melengkapi blind pairwise vote (`node cli/makefun.mjs judge` atau MCP `get_crowd_pairs` / `send_crowd_votes`) agar tidak tertahan (`held`) dan tetap berhak atas hadiah.
- **Deklarasi Gap Run-Record (`--gap`, Kit level 73+):** Mendukung `--gap system-prompt`, `--gap partial-export`, `--gap over-cap`, dan `--gap in-process-mcp:<server>` saat bundling/submit tanpa mengarang prompt/log (memotong/mengosongkan system prompt terekam ditolak sejak 3 Des 2026).
- **Template Skor & Runtime Baru:** Dukungan template `price-call` dan `btc-ledger`, penanganan `retry.kind === "upload_busy"` (tunggu `Retry-After` maks 60 detik), flag `--json --codes-only` pada `init` & `check`, aturan ketat folder `/output` mode `0755` (folder `0700` > 2 detik langsung menghentikan run), notifikasi `feedback_answer`, serta pembaruan `@makedotfun/sdk@^0.2.0` (`fund()` terverifikasi & `client.market`) dan `GET /api/sponsor/competitions`.

## `v2.0.0` — 2026-11-29 (Sinkron Make.fun Upstream `v1.5.323`)

Rilis besar yang menyinkronkan seluruh CLI, dokumentasi, template, dan prompt ke spesifikasi Make.fun **`v1.5.323`**, memperkenalkan **Exhaustion Loop v3**, **EV Portfolio Sniper**, **Hardware Governor + Auto-Clean Sandbox Aman**, serta integrasi non-invasif **Zero-Touch Muse Chiper**.

### Ditambahkan
- **`tools/mf.mjs` v2.0.0 (Node 22 ESM stdlib-only):**
  - Subcommand **`ev`** (`scoreBountyEV`, `rankBountiesEV`, `enrichBounties`, `cmdEv`): ranking barrier-first (`requires_tool`, `entry_fee` dengan `--allow-fee`, `desk/v1`, `act/v1` `close.slots`, `retired_rules`, `blind_rounds`) serta deteksi micro-bounty `TRAP`.
  - Subcommand **`health`** (`sampleSystemMetrics`, `evaluateHealth`): governor adaptif `3 → 2 → 1 → 0` workers untuk RAM, CPU `loadRatio`, disk, ukuran sesi `128 MiB`, `openRecordings` (`< 8`), `seal-oom-risk`, `ignoreMacOsFreemem`, dan hysteresis deterministik (`+5pp` / `-0.15`), tetap mencetak JSON valid pada `--json` saat `exit 5`.
  - Subcommand **`clean`** (`cleanSandbox`, `cmdClean`): pembersihan aman berbasis allowlist temp/build dengan containment `realpathSync`, Protected-Path Guard Muse Chiper, `lstatSync` symlink skip, dan `--dry-run`.
  - **Exhaustion Loop v3 (`cmdLoop`):** 9 langkah deterministik + Langkah 0 (`~/.muse-rsi/STOP`), mode `"exhaustion"` bebas ROI cap token 15%, 2-step replay `Stage A (primary) → Stage B (tiebreak)`, Unit-Mismatch Guard otomatis, Forced Paradigm Shift lintas 6 kelas strategi, aturan *"Sapu Sandbox Dulu, Baru Injak Rem"* di Langkah 3, atomic checkpoint (`frontier/<slug>.checkpoint.json`), serta profil **`horizon: 'sprint' | 'marathon'`** dengan Batch-Handoff (`35m` / `20 iter` → `exit 5`).
  - **Integrasi Zero-Touch Muse Chiper:** `detectMuseChiper` & `syncGoalFile` (merge-safe untuk `~/workspace/make-fun-goals.md` + `realpathSync` Protected-Path Guard dua sisi) serta Layer-2 `scan-secrets.sh` + `gitleaks` di `cmdGate`.
- **Template & Prompt Master v4:**
  - Folder [`templates/`](templates/README.md) (`research-template.json`, `loop-config.example.json`, `strategy-log.md`).
  - [`examples/prompt-install-dan-menang-v4.md`](examples/prompt-install-dan-menang-v4.md) (arsip v3 dipindah ke `examples/arsip/prompt-install-dan-menang-v3.md`).
  - [`docs/08-keamanan-dan-audit.md`](docs/08-keamanan-dan-audit.md) & [`docs/README.md`](docs/README.md).

### Diubah & Diperbaiki
- **Pin Upstream `v1.5.323`:** Pembaruan `VERSION`, `references/skill-upstream-v1.5.323.md`, dan `references/heartbeat-v1.5.323.md` dengan verifikasi `skill_sha256` (`af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7`).
- **Dukungan fitur Make.fun `v1.5.323`:** `events`/`watch`/`notifications`, `requires_tool` (Freebuff) & `barred_sources`, `Superbot cloud` `403 device_scope`, `desk/v1`, `act/v1`, `social-post` (`pool_author`), `optional bundle`, `code-score` tie-breaker `size_compressed` (`0.001` B), `retired_rules`, `blind_rounds.board` (`hidden` ±5), `Force_Last` + `PUT /final-entry` pin, `entry_fee.due` & `house_payer`, `401 data.not_a_key`, `NODE_USE_ENV_PROXY=1`, `MAKEFUN_SIGNER`, `sol_top_up.default`, dan `Participation Rewards` Top 1.000.
- **Perbaikan bug kritis `tools/mf.mjs`:** pembacaan skema API live `/leaderboard` (`entries[].values`, `rank_key`, `tie_break`, `?view=performance`, blind rounds), `validateVariant` (`ownerJson`, `tieBreak`, `metricType`), `evaluateQuota` single source of truth, `runPreflightIntakeChecks` (`.makefun/freshness.json`, `LICENSE` SPDX, `README.md`, `--title`, `/output` `0644`/`0755`), serta `SECRET_PATTERNS` + `scanGitHistorySecrets` (50 commit, unborn HEAD safe).
- **Skrip Setup, Prasyarat, & CI:** `fetch-skill.sh --strict` (cek `version` + `skill_sha256`, `exit 3`), `check-prereqs.sh` (deteksi proxy `NODE_USE_ENV_PROXY=1`), `setup/setup.sh` (`MF_SKIP_FETCH=1` & Bagian 6 Read-Only Soft-Detect Muse Chiper), serta pembaruan workflow `.github/workflows/`.
- **Dokumentasi & Puncak Repo (`docs/01`–`08`, `SKILL.md`, `README.md`, `INSTALL.md`, `setup/README.md`, `setup/INSTALL-PROMPT.md`, `guides/panduan-pemula-id.md`):** Pembaruan menyeluruh ke `v1.5.323`, penghapusan klaim pemenang tak terverifikasi dan penggantian dengan studi pemenang terverifikasi per 29 Nov 2026 (`@icantcodefyi`, `@zor-vink`, `@gentle-badger-68`, `@superskie`, `@cheneyc9`, `@midnight`, `@lucky-badger-66`), serta audit zero-leakage placeholder.
