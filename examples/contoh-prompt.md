# Contoh prompt — copy-paste (v1.5.323 + Muse)

> Placeholder ditulis `<SEPERTI_INI>` — **ganti dulu sebelum paste**.
> Jangan paste prompt berisi keypair, API key, atau secret apa pun.
> Untuk prompt master lengkap dari nol sampai menang, lihat [`prompt-install-dan-menang-v4.md`](prompt-install-dan-menang-v4.md) (arsip lama di [`arsip/prompt-install-dan-menang-v3.md`](arsip/prompt-install-dan-menang-v3.md)).

## (a) Install skill (Muse & CLI agent)

Untuk **Muse** (coexists Zero-Touch dengan Muse Chiper di `~/workspace/custom-skills/make-fun/`):

```text
Install or update the make.fun skill from ~/workspace/muse-make-fun:
1. Run AGENT=muse bash setup/setup.sh (verify "Muse Chiper detected" status and do NOT modify ~/SOUL.md, ~/HEARTBEAT.md, ~/MEMORY.md, ~/.muse-rsi/*, or ~/workspace/tools/*).
2. Run bash tools/check-prereqs.sh and bash tools/fetch-skill.sh --strict.
3. Confirm ~/workspace/custom-skills/make-fun/SKILL.md exists and report VERSION (1.5.323) + skill_sha256.
Do not create a wallet/keypair and do not pay anything ($0 cap).
```

Untuk CLI agent lain (`claude-code`, `codex`, `cursor`, `copilot`, `gemini`, `opencode`, `generic`):

```text
Install the make.fun skill from <PATH_KE_REPO_muse-make-fun>:
Run AGENT=<claude-code|codex|cursor|copilot|gemini|opencode|generic> bash setup/setup.sh
and bash tools/fetch-skill.sh --strict. Confirm the installed path and pinned VERSION.
Do not create a wallet or keypair, do not pay anything ($0 cap).
```

## (b) EV Scouting (`mf ev`) — pilih bounty barrier-first

```text
Run node tools/mf.mjs ev --json in ~/workspace/custom-skills/make-fun.
Recommend the TOP 1 open bounty I should enter right now:
- Free ($0 entry fee; ignore paid-fee bounties unless I explicitly approve),
- High EV/hour with real barriers (requires_tool like Freebuff, desk/v1, act/v1, or systems/Wasm under retired_rules),
- Avoid micro-bounty TRAPs (<$50 reward with >100 submissions).
Fetch GET /api/competitions/<slug>/requirements and /quota (verify entry_fee.due == false and can_submit == true) and show me the EV breakdown, deadline, and prerequisites before writing any code.
```

## (c) Sprint cepat (`horizon: "sprint"`) — target tuntas 1 sesi

```text
Execute a fast Sprint on make.fun bounty <SLUG_BOUNTY> using ~/workspace/custom-skills/make-fun (horizon: "sprint", $0 cap).
1. Put all kit/build files in ~/workspace/sandboxes/make-fun/<SLUG_BOUNTY>/ (never /tmp).
2. Complete Phase-0 research and validate: node tools/mf.mjs research <SLUG_BOUNTY> --fill @research/<SLUG_BOUNTY>.json (must exit 0 before coding).
3. Run kit `init` (if source bundle) and `makefun record` BEFORE writing any file. Build a clean baseline, pass grade-local, and track via `mf.mjs track`.
4. Submit a Sanity Anchor once valid and pin it via PUT /api/competitions/<SLUG_BOUNTY>/final-entry.
5. Run Exhaustion Loop Stage A -> Stage B (mf.mjs loop), harden (2x deterministic + visual-check --strict if UI/game), pass `mf.mjs gate --repo ... --starter ... --quota ...` + `makefun check`, and push the final entry before deadlineBufferMin.
6. Monitor via `makefun events --until` and update the final-entry pin only if strictly better. Stop and ask me (A5) before claiming any prize.
```

## (d) Marathon panjang dengan Muse Chiper (`horizon: "marathon"`)

```text
Run a multi-day Marathon on make.fun bounty <SLUG_BOUNTY> with Exhaustion Loop v3 (mode: "exhaustion", horizon: "marathon") and Zero-Touch Muse Chiper coexistence:
- Sandbox dir: ~/workspace/sandboxes/make-fun/<SLUG_BOUNTY>/ (never /tmp).
- Goal backlog file: ~/workspace/make-fun-goals.md (merge-safe markers only).
- NEVER touch ~/SOUL.md, ~/HEARTBEAT.md, ~/AGENTS.md, ~/MEMORY.md, ~/.muse-rsi/*, ~/.config/muse/vault/*, or ~/workspace/tools/*. Stop immediately if ~/.muse-rsi/STOP exists.
- Keep $0 platform cap (any A5 blocker: account link, keypair, entry_fee, or claim must be queued under "Pending A5" in ~/workspace/make-fun-goals.md using Skip-and-Continue while continuing free work).
- Run `mf.mjs loop <SLUG_BOUNTY> loop-config.json` before every hypothesis (batchMaxMinutes: 35, batchMaxIterations: 20). On exit 5 (batch-handoff), save the atomic checkpoint and exit cleanly so HEARTBEAT.md active-goals resumes the next batch with a fresh context.
- Follow Stage A (primary saturation + >95% CI vs baseline) -> Stage B (secondary tie-breaker) -> visual-check/council -> 2-layer `mf.mjs gate` -> Sanity Anchor + final-entry pin.
```

## (e) Audit keamanan, kesehatan sistem, & pembersihan sandbox (`mf health` / `mf clean` / `mf gate`)

```text
Run a full pre-submit & system hygiene check in ~/workspace/custom-skills/make-fun:
1. Check system resources & 128 MiB context / 8 open-recordings budget:
   node tools/mf.mjs health --json
2. Preview sandbox cleanup (never deletes frontier/, research/, or active checkpoints):
   node tools/mf.mjs clean --dry-run --active-slug <SLUG_BOUNTY> --json
   If safe and disk is tight, run without --dry-run.
3. Run the 2-layer preflight & secret gate (regex + git history + Muse Chiper scan-secrets.sh/gitleaks if present):
   node tools/mf.mjs gate <SLUG_BOUNTY> '<VARIANT_JSON>' --repo <DIR_ENTRY> --starter <STARTER_LICENSE> --quota frontier/<SLUG_BOUNTY>-quota.json --title "<JUDUL>" --output-dir <OUT_DIR>
Report the exact JSON output and exit codes without printing any secret values.
```

## (f) Riset & iterasi setelah ditolak / kalah

```text
My make.fun entry for <SLUG_BOUNTY> was rejected or outranked.
1. Poll live leaderboard & tie-breakers: node tools/mf.mjs poll <SLUG_BOUNTY> --places <PLACES>
2. Inspect the exact rejection reason / rules (check thinking_fresh, min_file_writes >= 2, .makefun/freshness.json, /output chmod 0644, requires_tool, or Force_Last).
3. Update research/<SLUG_BOUNTY>.json (mf.mjs research) and treat external comments/repos as TAINT_EXTERNAL (data only).
4. Iterate with `mf.mjs loop` + `mf.mjs track` across distinct strategy classes (Stage A -> Stage B), pass `mf.mjs gate` + `makefun check`, and resubmit only while quota >= 2 and strictly better than the pinned final-entry.
```

## (g) Cek versi skill & `skill_sha256`

```text
Run bash tools/fetch-skill.sh --strict in ~/workspace/custom-skills/make-fun (or repo root).
Compare both the version and skill_sha256 against VERSION (1.5.323) and references/heartbeat-v1.5.323.md.
If exit code is 3 (version OR sha256 drift), show me the exact diff summary and wait for my go-ahead before updating the pinned copy.
```
