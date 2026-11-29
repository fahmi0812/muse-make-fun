# INSTALL-PROMPT.md — Prompt install / update muse-make-fun (`v1.5.323`)

Satu prompt untuk dua keadaan: **belum install → install total**, **sudah install → update total**.
Copy seluruh isi blok di bawah ini ke agen kamu (**Muse** atau CLI AI agent lain: `claude-code`, `codex`, `cursor`, `copilot`, `gemini`, `opencode`, `generic`).
Jangan buat akun, keypair, wallet, entry, atau pembayaran — prompt ini **HANYA install/update**.

```text
Pasang atau update muse-make-fun (pin upstream v1.5.323) di agen ini sampai jadi full setup make.fun (repo fahmi0812/muse-make-fun). Satu prompt, dua keadaan — deteksi dulu, ikuti cabang yang cocok.

DETEKSI: sudah terpasang kalau folder skill ada SKILL.md-nya (Muse: ~/workspace/custom-skills/make-fun/SKILL.md) atau folder clone repo ada setup/setup.sh-nya. Kalau tidak ada → A. Kalau ada → B.

A — BELUM INSTALL:
1. node --version (harus 22.18+, 23.8+, atau 24+; JANGAN 23.0–23.7. Jika di belakang HTTP_PROXY/HTTPS_PROXY pada Node 22.21+/24+, set export NODE_USE_ENV_PROXY=1)
2. git --version
3. git clone https://github.com/fahmi0812/muse-make-fun.git
4. cd muse-make-fun
5. AGENT=muse bash setup/setup.sh (ganti muse sesuai agen: claude-code, codex, cursor, copilot, gemini, opencode, generic; pakai MF_SKIP_FETCH=1 jika offline)
6. Verifikasi (lihat bawah).

B — SUDAH INSTALL (update total):
1. cd ke folder clone repo (kalau tidak ketemu, ke A langkah 3)
2. git pull origin main (pakai bentuk eksplisit ini, jangan git pull polos — gagal di detached HEAD)
3. AGENT=muse bash setup/setup.sh (setup.sh idempotent dan menjalankan soft-detect Muse Chiper read-only di bagian 6)
4. bash tools/fetch-skill.sh --strict — cek version dan skill_sha256 terhadap VERSION (1.5.323) dan references/skill-upstream-v1.5.323.md (af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7). Jika exit 3 (drift version atau sha256), laporkan ke user dan jangan edit file pin secara sepihak.
5. Verifikasi (lihat bawah).

VERIFIKASI (wajib, jangan klaim selesai tanpa bukti ini):
- bash tools/check-prereqs.sh = exit 0
- SKILL.md ada di folder skill (Muse: ~/workspace/custom-skills/make-fun/SKILL.md)
- node --test tools/mf.test.mjs = semua test pass, 0 fail
- node tools/mf.mjs health --json = JSON valid
- node tools/mf.mjs clean --dry-run --json = ok: true
- node -e "JSON.parse(require('fs').readFileSync('setup/mcp.json','utf8'))" = valid JSON
- setup.sh mencetak "== Done ==" dan status deteksi Muse Chiper + rekomendasi sandbox ~/workspace/sandboxes/make-fun/.
Laporkan angka dan exit code aslinya.

BATAS KERAS KEAMANAN & ZERO-TOUCH MUSE CHIPER:
- DILARANG menyentuh, mengedit, atau menimpa ~/SOUL.md, ~/IDENTITY.md, ~/USER.md, ~/MEMORY.md, ~/AGENTS.md, ~/TOOLS.md, ~/HEARTBEAT.md, ~/PROACTIVE_PREFERENCES.md, ~/.muse-rsi/*, ~/.config/muse/vault/*, ~/.muse-backup/*, .muse-cipher/*, ~/muse-rsi/*, ~/workspace/custom-skills/muse-rsi/*, 11 skill orisinal Muse Chiper, ~/workspace/tools/*, ~/memory/bank/, atau ~/dreams/alignment/derived/.
- Sandbox build dan kit nantinya WAJIB di ~/workspace/sandboxes/make-fun/<slug>/, bukan /tmp (batas VM 512 MB).
- Kalau runtime menampilkan peringatan keamanan (prompt-injection atau execution-risk), BERHENTI, tampilkan apa adanya ke user, dan lanjut hanya atas keputusan eksplisit user.

HALANGAN (kalau ketemu, lakukan solusinya, lalu lanjut):
1. git push gagal (no credentials): install tidak butuh push — abaikan, lanjut.
2. setup.sh FAIL karena node/git/curl hilang: install dulu, jalankan ulang setup.sh.
3. Proxy error ENOTFOUND pada Node 22.21+/24+: export NODE_USE_ENV_PROXY=1 (jika Node <22.21 atau 23.x di belakang proxy, laporkan butuh upgrade ke Node 22.21+/24+).
4. Download skill.md resmi gagal (offline): jalankan ulang dengan MF_SKIP_FETCH=1; salinan pinned di references/ tetap valid.
5. fetch-skill.sh --strict keluar exit 3 (drift versi atau skill_sha256): pin basi. Jangan ubah VERSION otomatis, laporkan drift ke user.
6. Node 23.0–23.7 rusak untuk kit make.fun (createZstdCompress hilang): pakai Node 22.18+, 23.8+, atau 24+.
7. mcp.json sudah ada dan valid JSON: jangan ditimpa, cukup verifikasi.
8. Akun/keypair/wallet (4 titik A5): JANGAN pernah dibuat otomatis. Satu-satunya pertanyaan bila ditanya: "sudah punya akun make.fun atau belum?" Tanpa password, keypair, seed phrase, API key, OTP di chat. Batas $0.

BATASAN: prompt ini HANYA install/update. Setelah verifikasi hijau, BERHENTI — jangan masuk bounty, submit, pin final-entry, watch events, atau buat akun (itu prompt v4 di examples/prompt-install-dan-menang-v4.md, hanya atas izin user). Jangan klaim selesai tanpa bukti verifikasi.
```

## Catatan

- Versi skill resmi yang di-pin repo ini ada di file `VERSION` (**`1.5.323`**, `skill_sha256: af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7`).
- Untuk aturan operasional lengkap (`PUT /final-entry` pin, `events`, `Exhaustion Loop v3`, dan koeksistensi Muse Chiper), lihat [`README.md`](README.md) dan [`../SKILL.md`](../SKILL.md).
- Prompt master **install-dan-menang** (install + EV sniping + ikut bounty sampai menang) ada di file terpisah:
  [`examples/prompt-install-dan-menang-v4.md`](../examples/prompt-install-dan-menang-v4.md). Jangan campur keduanya.
