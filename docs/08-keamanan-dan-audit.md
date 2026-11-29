# 08 — Audit Keamanan 2-Layer, Integritas `skill_sha256`, & Zero-Touch

Dokumen ini merangkum prosedur audit deterministik agar tidak ada secret bocor ke GitHub/transkrip, aturan upstream selalu sinkron, dan komponen **Muse Chiper** tetap 100% tidak tersentuh.

---

## 1. 2-Layer Secret Gate (`mf gate` + `makefun check`)

Sebelum melakukan `git push` atau `submit`, jalankan pemeriksaan 2 lapis:

### Layer 1: Scanner Bawaan `tools/mf.mjs` (Always-On, Fail-Closed)
`node tools/mf.mjs gate <slug> <variant> --repo <dir> ...` menjalankan:
1. **`scanSecrets` pada working tree & `--repo`:**
   - Memindai semua file non-biner (dengan `SKIP_DIRS` minimal: `.git`, `node_modules`, `.makefun` — folder `research/`, `.cache/`, `frontier/` di dalam repo kandidat **tetap dipindai**!).
   - Mendeteksi pola: `private-key`, `anthropic-key`, `openai-proj-key`, `openrouter-key`, `sk-token`, `makefun-api-key` (`af_` + 64 huruf), `github-token` (`ghp_` / `github_pat_`), `gemini-key` (`AIza...`), `xai-key`, `api-key-assignment`, `secret-key-array` (64-integer keypair Solana), dan `bearer-token`.
   - **Never print secret value:** output hanya mencetak nama file dan nama pola.
2. **`scanGitHistorySecrets` (otomatis ON bila `<repo>/.git` ada):**
   - Memindai hingga **50 commit terakhir** memakai `git log -n 50 -p --no-color --no-ext-diff --no-textconv` (menghindari binary).
   - Repo git baru tanpa commit (*unborn HEAD* via `git rev-parse --verify -q HEAD`) aman tanpa false fail (`git-repo-no-commits`), sedangkan error eksekusi git bersifat fail-closed.
3. **Preflight Intake Checks:** memblokir `.makefun/freshness.json`, mengecek `LICENSE` (`SPDX-License-Identifier` / SHA-256 `--starter`), menolak placeholder `{owner}`/`{repo}` dan `img.shields.io` di `README.md`, memvalidasi `--title` (`<= 200` char, bebas HTML/API key), dan memverifikasi permission `/output` (`0644` file, `0755` folder).

### Layer 2: Hook Soft-Detect Muse Chiper (`scan-secrets.sh` + `gitleaks`)
Jika `detectMuseChiper()` menemukan `~/workspace/tools/scan-secrets.sh` **dan** `~/workspace/tools/gitleaks/gitleaks` dalam keadaan executable (dan flag `--no-chiper-hooks` / `MF_DISABLE_CHIPER_DETECT=1` tidak aktif):
- `mf gate` menjalankan `bash ~/workspace/tools/scan-secrets.sh <dir>` (plus `--history <repo>` bila `.git` tersedia).
- Exit `0` → **PASS**.
- Exit `1` → **FAIL** (fail-closed, membatalkan gate).
- Exit `2` / error eksekusi binary → **WARN** non-fatal (tetap terlindungi oleh Layer 1).

Setelah `mf gate` lulus, tetap jalankan verifier resmi kit:
```bash
node cli/makefun.mjs check --kit . --repo "$BOT" --transcripts transcripts.tar.gz --dotenv .env
```

---

## 2. Verifikasi Integritas `skill_sha256`

Sejak `v1.5.323`, `https://make.fun/heartbeat.md` menyertakan field **`skill_sha256`** (nilai SHA-256 mentah dari `https://make.fun/skill.md`, sama dengan ETag-nya) karena make.fun bisa mengubah isi teks aturan di bawah nomor versi yang sama.

- **Pin lokal (`VERSION`: `1.5.323`):**
  - `references/skill-upstream-v1.5.323.md` SHA-256: `af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7`
  - `references/heartbeat-v1.5.323.md` SHA-256: `def31ea23f0e86e0c411b075f2312e6e500564d4d35f750dd2a41f610913d98e`
- **Deteksi drift otomatis:**
  ```bash
  bash tools/fetch-skill.sh          # mode info (selalu exit 0, cetak DRIFT: version / sha256)
  bash tools/fetch-skill.sh --strict # mode CI / ketat (exit 3 jika versi ATAU sha256 drift)
  ```
- Jangan pernah menghitung hash dari tautan `skill.md?ga=...` karena memiliki tambahan satu kalimat pelacakan.

---

## 3. Audit Zero-Touch Muse Chiper

Pastikan seluruh operasi agen dan CLI mematuhi batas perlindungan berikut:

1. **Protected-Path Guard (`syncGoalFile` & `cleanSandbox`):**
   - Menormalisasi target **dan** seluruh prefix terlindungi memakai **`path.resolve` + `realpathSync` dua sisi** (menangani `..` traversal maupun symlink lintas direktori).
   - Menolak mutasi ke `SOUL.md` (`soul_hash.txt` guard), `IDENTITY.md`, `USER.md`, `MEMORY.md`, `AGENTS.md`, `TOOLS.md`, `HEARTBEAT.md`, `PROACTIVE_PREFERENCES.md`, `~/.muse-rsi/*`, `~/.config/muse/vault/*`, `~/.muse-backup/*`, `.muse-cipher/*`, `~/muse-rsi/*`, `~/workspace/custom-skills/muse-rsi/`, 11 skill orisinal Muse Chiper, `~/workspace/tools/*`, `~/memory/bank/`, dan `~/dreams/alignment/derived/`.
2. **Symlink & Allowlist Guard pada `cleanSandbox` (`mf clean`):**
   - Menggunakan `lstatSync` untuk melewati setiap symlink.
   - Hanya menghapus folder/file temp sesuai allowlist dan selalu mempertahankan `frontier/`, `research/`, `best/`, `final/`, `checkpoint/`, `*.jsonl`, `*.checkpoint.json`, `loop-config.json`, serta sumber aktif.
3. **Audit Mandiri Zero-Leakage pada Repo Dokumentasi:**
   Semua contoh di dokumentasi wajib memakai placeholder pendek (`$MAKEFUN_API_KEY`, `af_...`, `<KEY>`, `Bearer <JWT>`) dan bebas dari token asli maupun array 64-angka dummy agar `scanSecrets` selalu keluar `0` temuan.

---

Sumber: `SKILL.md`, `docs/06-keamanan-dompet.md`, `docs/07-exhaustion-loop.md`, `references/heartbeat-v1.5.323.md`.
