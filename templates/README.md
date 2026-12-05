# Templates `muse-make-fun` (`v1.5.354` + `mf.mjs` v2.0.0)

Folder ini berisi 3 template operasional untuk menjalankan **Exhaustion Loop v3** bersama `tools/mf.mjs` v2.0.0 dan koeksistensi **Muse Chiper**.

## Daftar Template

1. **`research-template.json`** — Template log Fase 0 (wajib VALID sebelum menulis kode):
   - Salin ke `research/<slug>.json` lalu isi field hasil inspeksi live (`/requirements`, `/leaderboard`, `mf ev`), `theoreticalFloor`, `failureModes`, `nonCodeTasks`, dan `winners` (atau `searchEvidence` 0-hasil).
   - Terapkan `taintPolicy: "TAINT_EXTERNAL"` untuk seluruh data API publik/komentar.
   - Validasi dengan:
     ```bash
     node tools/mf.mjs research <slug> --fill @research/<slug>.json
     ```
     *(Untuk bounty blind rounds, set `leaderboard.cutoff: null`, `leaderboard.blindRounds: true`, dan isi `leaderboard.blindRoundsNote`.)*

2. **`loop-config.example.json`** — Template konfigurasi `mf.mjs loop`:
   - Salin ke `loop-config.json` (file ini di-ignore `.gitignore`) dan sesuaikan `slug`, `horizon` (`"sprint"` atau `"marathon"`), `mode` (`"exhaustion"`, `"live"`, atau `"rd"`), `primaryMetric` / `primarySaturation`, `tieBreakMetric` / `tieBreakTarget`, `deadlineIso`, dan `prizeTargetUsd`.
   - Untuk **Marathon** bersama Muse Chiper, pertahankan `batchMaxMinutes: 35`, `batchMaxIterations: 20`, `goalFile: "~/workspace/make-fun-goals.md"`, dan `hardware.sandboxDir: "~/workspace/sandboxes/make-fun"` (menghindari batas `/tmp` 512 MB dan selaras batas 45m/40 langkah Muse Chiper).
   - Jalankan sebelum tiap hipotesis:
     ```bash
     node tools/mf.mjs loop <slug> loop-config.json
     ```

3. **`strategy-log.md`** — Catatan iterasi & handoff per bounty:
   - Salin ke `~/workspace/sandboxes/make-fun/<slug>/strategy-log.md` untuk mencatat status Stage A (`primary`) → Stage B (`tiebreak`), `batchId`, peristiwa **Forced Paradigm Shift** / reroute, serta antrean **`Pending A5`** (*Skip-and-Continue*).

## Catatan Keamanan

- Jangan pernah memasukkan API key, keypair, atau token asli ke dalam template atau `loop-config.json`.
- `mf.mjs loop` tidak pernah memanggil LLM dan menolak menulis `goalFile` ke **Zero-Touch Protected Zone** Muse Chiper (`~/SOUL.md`, `~/HEARTBEAT.md`, `~/MEMORY.md`, `~/.muse-rsi/*`, `~/workspace/tools/*`, dll.).
