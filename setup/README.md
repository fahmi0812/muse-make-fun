# Setup — muse-make-fun (full setup make.fun `v1.5.323`)

Repo ini adalah **full setup make.fun** untuk **Muse** (coexists Zero-Touch dengan Muse Chiper maupun standalone) serta agent berbasis CLI lain (`claude-code`, `codex`, `cursor`, `copilot`, `gemini`, `opencode`, `generic`).

## Apa yang dilakukan `setup/setup.sh`

`setup/setup.sh` bersifat idempotent dan aman diulang kapan saja:

1. **Cek prasyarat** lewat [`../tools/check-prereqs.sh`](../tools/check-prereqs.sh): `git`, `curl`, dan `node`.
   - Node wajib **`22.18+`**, **`23.8+`**, atau **`24+`** (gagal di `23.0–23.7` karena `createZstdCompress` tidak ada).
   - Jika `HTTP_PROXY`/`HTTPS_PROXY` terdeteksi, `check-prereqs.sh` memeriksa apakah Node mendukung `NODE_USE_ENV_PROXY=1` (`22.21+`/`24+`) dan mencetak `WARN` bila `NODE_USE_ENV_PROXY=1` belum aktif.
2. **Tentukan folder skill** berdasarkan `AGENT=...` (default `generic`, atau override lewat `DEST=/path/tujuan`):

   | `AGENT` | Folder skill tujuan (`$DEST`) |
   |---|---|
   | `muse` | `~/workspace/custom-skills/make-fun` |
   | `claude-code` | `~/.claude/skills/make-fun` |
   | `codex` | `~/.codex/skills/make-fun` |
   | `cursor` | `~/.cursor/skills/make-fun` |
   | `copilot` | `~/.copilot/skills/make-fun` |
   | `gemini` | `~/.gemini/skills/make-fun` |
   | `opencode` | `~/.config/opencode/skills/make-fun` |
   | `generic` | `~/.config/agent-skills/make-fun` |

3. **Pasang berkas skill ke `$DEST`:** `SKILL.md`, `skill.yaml`, `VERSION`, dan folder `references/`, `docs/`, `tools/` (mengganti salinan pin versi sebelumnya).
4. **Cek upstream (kecuali `MF_SKIP_FETCH=1`):**
   - Secara default menjalankan `MF_CACHE_DIR="$DEST/.cache" bash tools/fetch-skill.sh` (non-fatal bila offline).
   - Set **`MF_SKIP_FETCH=1`** untuk melewati unduhan jaringan (berguna untuk CI, test deterministik, atau lingkungan offline).
5. **Salin contoh MCP config:** `setup/mcp.json` → `$DEST/mcp.json.example` (isi `$MAKEFUN_API_KEY` lewat environment variable, jangan hardcode).
6. **Bagian 6 — Read-Only Soft-Detect Muse Chiper:**
   - Memeriksa keberadaan `$MUSE_CIPHER_HOME` / `$MUSE_RSI_HOME` / `~/.muse-rsi`, `~/workspace/tools/scan-secrets.sh`, `~/workspace/tools/visual-check/check.mjs`, atau `~/workspace/custom-skills/muse-rsi/registry.json` (dapat dimatikan saat test dengan `MF_DISABLE_CHIPER_DETECT=1`).
   - Hanya mencetak status (`Muse Chiper detected: yes` atau `standalone`) beserta path rekomendasi (`~/workspace/sandboxes/make-fun/` dan `~/workspace/make-fun-goals.md`) tanpa pernah menulis 1 byte pun di luar `$DEST`.

## Apa yang TIDAK dilakukan `setup.sh`

- **Tidak membuat wallet / keypair.** Itu salah satu dari 4 titik persetujuan **A5** pemilik akun ([../docs/06-keamanan-dompet.md](../docs/06-keamanan-dompet.md)).
- **Tidak membayar apa pun (`$0` cap).**
- **Tidak menyimpan secret** ke file mana pun.
- **Tidak menyentuh Protected Zone Muse Chiper** (`~/SOUL.md`, `~/HEARTBEAT.md`, `~/MEMORY.md`, `~/.muse-rsi/*`, `~/.config/muse/vault/*`, `~/workspace/tools/*`, dll.).

## 4 cara install

### 1. One-liner (cepat)

```bash
git clone https://github.com/fahmi0812/muse-make-fun.git && cd muse-make-fun && AGENT=muse bash setup/setup.sh
```

Untuk lingkungan offline / CI:

```bash
MF_SKIP_FETCH=1 AGENT=muse bash setup/setup.sh
```

### 2. Clone + setup (disarankan)

```bash
git clone https://github.com/fahmi0812/muse-make-fun.git
cd muse-make-fun
AGENT=muse bash setup/setup.sh
```

### 3. ZIP (tanpa git)

1. Unduh ZIP repo dari halaman GitHub → Code → Download ZIP, lalu ekstrak dan masuk ke foldernya.
2. Jalankan `AGENT=generic bash setup/setup.sh` (atau `AGENT=muse` bila memakai Muse).

### 4. Skill-only

Salin `SKILL.md` saja ke folder skill agent kamu sesuai tabel di atas, lalu gunakan prompt di [`../examples/prompt-install-dan-menang-v4.md`](../examples/prompt-install-dan-menang-v4.md).

## Verifikasi pasca-setup & cek drift `skill_sha256`

```bash
bash tools/check-prereqs.sh
bash tools/fetch-skill.sh --strict
node --test tools/mf.test.mjs
```

- `fetch-skill.sh --strict` memeriksa **`version`** (`1.5.323`) sekaligus **`skill_sha256`** (`af301a5f553a858a72ebac2a67fb9254a87201aa05465d2038ff8dc1914288f7`) dan keluar `exit 3` jika ada drift di upstream.
- Untuk melihat daftar bounty dengan ranking EV:
  ```bash
  node tools/mf.mjs ev
  ```
- Untuk mengecek kesehatan RAM/CPU/disk/konteks/open recordings:
  ```bash
  node tools/mf.mjs health --json
  ```

## Dokumentasi & langkah lanjut

- Prompt install/update saja (tanpa masuk bounty): [`INSTALL-PROMPT.md`](INSTALL-PROMPT.md)
- Prompt master install + ikut bounty sampai menang: [`../examples/prompt-install-dan-menang-v4.md`](../examples/prompt-install-dan-menang-v4.md)
- Panduan pemula: [`../guides/panduan-pemula-id.md`](../guides/panduan-pemula-id.md)
- Dokumentasi lengkap (`01`–`08`): [`../docs/README.md`](../docs/README.md) dan [`../docs/08-keamanan-dan-audit.md`](../docs/08-keamanan-dan-audit.md)
- Panduan setup lengkap: [`../INSTALL.md`](../INSTALL.md) dan [`../SKILL.md`](../SKILL.md)
