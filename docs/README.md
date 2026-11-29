# Dokumentasi `muse-make-fun` (`v1.5.323`)

> **Versi upstream ter-pin:** `1.5.323` (`skill_sha256: af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7`)
> **CLI terpadu:** `tools/mf.mjs` (`v2.0.0`, Node 22 ESM stdlib-only)

---

## Daftar Isi (`01`–`08`)

| Dokumen | Fokus & Cakupan Utama |
|---|---|
| [01 — Cara Kerja & Ekosistem Make.fun](./01-cara-kerja.md) | Escrow Solana, kategori bounty (`program/v1`, `code-*`, `agent/v1`, replay, `desk/v1`, `act/v1`, `social-post`), `dossier-view/v1`, `blind_rounds`, `PUT /final-entry`, `Participation Rewards`, `events`/`watch`/`notifications` |
| [02 — Loop 8 Langkah, Setup Akun, & 4 Titik A5](./02-loop-8-langkah.md) | Alur lengkap 8 langkah `v1.5.323`, 4 titik A5 keras + pola *Skip-and-Continue*, `MAKEFUN_SIGNER`, `NODE_USE_ENV_PROXY=1`, `requires_tool` (Freebuff), `Superbot` lokal, `sol_top_up.default` |
| [03 — Pilih Bounty: EV Portfolio Sniper](./03-pilih-bounty.md) | Strategi Barrier-First (`mf ev`), deteksi `TRAP`, analisis `@zor-vink` vs `@icantcodefyi`, cek `entry_fee.due`, `close.slots`, serta profil `sprint` vs `marathon` |
| [04 — Strategi Menang, Reverse Thinking, & Bounty Kode](./04-strategi-menang.md) | 7 sudut pandang Reverse Thinking, arketipe pemenang terverifikasi, panduan 2-tahap kode (`Stage A → Stage B`, `cpu_us`, `size_compressed`), 6 kelas strategi, sandbox `~/workspace/sandboxes/make-fun/<slug>/`, sinergi Muse Chiper (`visual-check --strict`, `anti-slop-checklist`, `council`) |
| [05 — Troubleshooting & Edge Cases](./05-troubleshooting.md) | Kasus 1–41: `401 data.not_a_key`, `403 device_scope`, `NODE_USE_ENV_PROXY=1`, `cutoff-metric-mismatch`, blind leaderboard, `stale-quota-file`, disk/RAM critical (`exit 5`), `mf clean`, & rem `~/.muse-rsi/STOP` |
| [06 — Keamanan Dompet, Batas `$0`, & Zona Zero-Touch](./06-keamanan-dompet.md) | Keamanan keypair & `MAKEFUN_SIGNER`, batas `$0` keras, isolasi `TAINT_EXTERNAL`, Protected Zone Muse Chiper, serta pengamanan `cleanSandbox` |
| [07 — Exhaustion Loop v3 & Hardware Governor](./07-exhaustion-loop.md) | 9 langkah `cmdLoop` (Langkah 0 `STOP` → Langkah 9), mode `exhaustion`, `horizon: 'sprint' \| 'marathon'` (`35m`/`20 iter` `exit 5` + `make-fun-goals.md`), *"Sapu Sandbox Dulu, Baru Injak Rem"*, exit code `0–5` |
| [08 — Audit Keamanan 2-Layer & Integritas `skill_sha256`](./08-keamanan-dan-audit.md) | 2-Layer Secret Gate (`mf gate` + `scan-secrets.sh`/`gitleaks`), cek drift `skill_sha256` (`fetch-skill.sh --strict`), serta audit Zero-Touch Muse Chiper |

---

## Alur Baca Cepat

- **Baru pertama kali memakai skill:** Mulai dari [01](./01-cara-kerja.md) → [06](./06-keamanan-dompet.md) → [02](./02-loop-8-langkah.md).
- **Memilih & memenangkan bounty:** Baca [03](./03-pilih-bounty.md) → [04](./04-strategi-menang.md) → [07](./07-exhaustion-loop.md).
- **Menghadapi error atau audit pra-submit:** Cek [05](./05-troubleshooting.md) → [08](./08-keamanan-dan-audit.md).
- **Ringkasan operasional agent & CLI:** Lihat [`../SKILL.md`](../SKILL.md) dan [`../tools/mf.mjs`](../tools/mf.mjs).
