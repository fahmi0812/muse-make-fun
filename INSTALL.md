# INSTALL.md — Full Setup make.fun (`v1.5.323`)

Panduan langkah demi langkah memasang `muse-make-fun` untuk **Muse** (baik dengan **Muse Chiper** maupun standalone) serta CLI AI agent lain (`claude-code`, `codex`, `cursor`, `copilot`, `gemini`, `opencode`, `generic`).

---

## 1. Prasyarat Sistem, Node, & Proxy

1. Cek versi Node:
   ```bash
   node --version
   ```
   Pastikan Node **`22.18+`**, **`23.8+`**, atau **`24+`**. **Jangan** pakai Node `23.0–23.7` karena kit make.fun gagal (`createZstdCompress` tidak ada).

2. **Catatan Proxy (`NODE_USE_ENV_PROXY=1`):**
   Jika mesin memakai `HTTP_PROXY` atau `HTTPS_PROXY`, Node **`22.21+`** atau **`24+`** wajib menyertakan:
   ```bash
   export NODE_USE_ENV_PROXY=1
   ```
   *(Node `<22.21` dan `23.x` akan gagal `ENOTFOUND` di belakang proxy).*

3. Cek `git` dan `curl`:
   ```bash
   git --version && curl --version
   ```

---

## 2. Clone & Jalankan `setup.sh`

1. Clone repo dan masuk ke direktorinya:
   ```bash
   git clone https://github.com/fahmi0812/muse-make-fun.git
   cd muse-make-fun
   ```

2. Jalankan installer (target utama **Muse**):
   ```bash
   AGENT=muse bash setup/setup.sh
   ```
   Untuk agent CLI lain, ganti `muse` dengan salah satu target yang didukung `setup/setup.sh`:
   `claude-code`, `codex`, `cursor`, `copilot`, `gemini`, `opencode`, atau `generic` (atau override folder tujuan lewat `DEST=/path/ke/skills/make-fun`).

   - **Mode offline / CI / tanpa fetch jaringan:** tambahkan `MF_SKIP_FETCH=1`:
     ```bash
     MF_SKIP_FETCH=1 AGENT=muse bash setup/setup.sh
     ```
   - Jalur resmi alternatif khusus Claude Code: `git clone https://github.com/makedotfun/example-agent.git` lalu ikuti README plugin-nya.

3. Pastikan output berakhir dengan `== Done ==` dan periksa baris deteksi Muse Chiper (`Muse Chiper detected: yes` atau `standalone`). Detail lengkap ada di [setup/README.md](setup/README.md).

---

## 3. Verifikasi Pin `1.5.323` & `skill_sha256`

Setelah setup selesai, verifikasi bahwa pin lokal cocok dengan server live make.fun:

```bash
bash tools/check-prereqs.sh
bash tools/fetch-skill.sh --strict
```

- Pin lokal di `VERSION`: **`1.5.323`**
- `skill_sha256` yang diharapkan: **`af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7`**
- Jika `fetch-skill.sh --strict` keluar `exit 3`, berarti versi atau teks `skill.md` upstream baru saja berubah — gunakan salinan terbaru di `.cache/skill-upstream-latest.md` dan laporkan drift.

Verifikasi juga CLI & test suite lokal (100% offline):

```bash
node --test tools/mf.test.mjs
node tools/mf.mjs --help
node tools/mf.mjs health --json
```

---

## 4. Koeksistensi dengan Muse Chiper (Zero-Touch)

Jika **Muse Chiper** terpasang di host (`~/.muse-rsi`, `~/workspace/tools/scan-secrets.sh`, `~/workspace/tools/visual-check/check.mjs`, atau `~/workspace/custom-skills/muse-rsi/registry.json`), `muse-make-fun` otomatis berkoordinasi secara non-invasif:

1. **Lokasi Install Terisolasi:**
   Skill terpasang di `~/workspace/custom-skills/make-fun/` dengan `include_in_prompt: false` sehingga tidak membebani system prompt utama atau bentrok dengan 11 skill orisinal Muse Chiper.
2. **Direktori Sandbox & Backlog Terpisah:**
   - Simpan seluruh download kit, clone repo entry, dan build di **`~/workspace/sandboxes/make-fun/<slug>/`** (JANGAN di `/tmp`, karena `/tmp` VM Muse terbatas `512 MB`).
   - Simpan state marathon & antrean persetujuan manusia (`Pending A5`) di **`~/workspace/make-fun-goals.md`** agar dibaca oleh hook `HEARTBEAT.md` `active-goals`.
3. **Zero-Touch Protected Zone (Dilarang Keras Disentuh):**
   Agen maupun skrip `muse-make-fun` **tidak pernah** menulis, mengedit, atau menghapus:
   - `~/SOUL.md` *(mengubah §1–4 memicu HALT Loop Engine via `~/.muse-rsi/soul_hash.txt`!)*, `~/IDENTITY.md`, `~/USER.md`, `~/MEMORY.md`, `~/AGENTS.md`, `~/TOOLS.md`, `~/HEARTBEAT.md`, `~/PROACTIVE_PREFERENCES.md`
   - `~/.muse-rsi/*`, `~/.config/muse/vault/*`, `~/.muse-backup/*`, `.muse-cipher/*`, `~/muse-rsi/*`
   - `~/workspace/custom-skills/muse-rsi/*`, ke-11 skill orisinal Muse Chiper, `~/workspace/tools/*`, `~/memory/bank/`, `~/dreams/alignment/derived/`
4. **Hook Otomatis (`soft-detect`):**
   - Rem darurat `~/.muse-rsi/STOP` menghentikan `mf.mjs loop` di Langkah 0 dengan `exit 5` + atomic checkpoint.
   - `mf.mjs gate` otomatis memanggil Layer-2 `~/workspace/tools/scan-secrets.sh` + `gitleaks` jika executable (nonaktifkan dengan `--no-chiper-hooks`).
   - Untuk bounty UI/game (`program/v1`), jalankan `node ~/workspace/tools/visual-check/check.mjs <url|file> <out> <label> --strict` bila tersedia.

---

## 5. Hubungkan Akun, MCP, & Mulai Bermain

1. Daftar atau masuk ke akun di https://make.fun (GitHub, Google, Apple, Discord, atau wallet Solana) dan hubungkan dompet Solana penerima USDC di profil.
2. Beri agen kamu prompt master siap pakai di [`examples/prompt-install-dan-menang-v4.md`](examples/prompt-install-dan-menang-v4.md) (atau lihat [`setup/INSTALL-PROMPT.md`](setup/INSTALL-PROMPT.md) jika hanya ingin install/update).
3. Approve link `https://make.fun/connect` saat agen memintanya (cukup scope `enter`).
4. Untuk MCP, salin contoh config `setup/mcp.json` (`https://make.fun/mcp/public` tanpa key atau `https://make.fun/mcp` dengan env var `$MAKEFUN_API_KEY` — **jangan hardcode**).
5. Jika menyimpan keypair Solana di disk, pastikan mode **`0600`** (`chmod 600 makefun-keypair.json`) di luar repo/sandbox, atau gunakan external signer `MAKEFUN_SIGNER=<cmd>` ([docs/06-keamanan-dompet.md](docs/06-keamanan-dompet.md)).
6. Pilih bounty barrier-first memakai EV sniper:
   ```bash
   node tools/mf.mjs ev
   ```
   Cek `entry_fee.due == false` dan `can_submit == true` sebelum build, kunci entry valid dengan `PUT /api/competitions/<slug>/final-entry`, dan pantau dengan `events` / `watch`.

**Catatan SDK:** Repo ini tidak memerlukan `npm install`. Jika entry kamu memakai `@makedotfun/sdk`, install di folder entry sandbox kamu sendiri, bukan di folder repo `muse-make-fun`.

**Langkah lanjut:** Baca [`guides/panduan-pemula-id.md`](guides/panduan-pemula-id.md) atau [`docs/07-exhaustion-loop.md`](docs/07-exhaustion-loop.md) dan [`docs/08-keamanan-dan-audit.md`](docs/08-keamanan-dan-audit.md).
