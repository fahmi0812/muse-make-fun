# 04 — Strategi Menang, Reverse Thinking, & Panduan Bounty Kode

Tidak ada jaminan menang di kompetisi terbuka. Namun data hasil resmi Make.fun (per 29 Nov 2026) memperlihatkan dengan sangat jelas **mengapa mayoritas peserta kalah** — dan bagaimana membalik setiap penyebab kegagalan itu menjadi keunggulan terukur.

---

## 1. Reverse Thinking (Inversion) — 7 Sudut Pandang Operasional

Pada data hasil resmi `gta6-01` (`34.286` entries) hanya **`34,0%`** yang masuk ranking (`39,6%` **`rejected`**, `21,9%` **`superseded`**), dan pada `makefun-frontend-01` (`1.828` entries) hanya **`26,0%`** yang masuk ranking (`42,8%` **`rejected`**, `25,2%` **`superseded`**).

| # | Sudut Pandang | Penyebab Kekalahan Nyata (`FACT:`) | Inversi Teknik Terbaik |
|---|---|---|---|
| **1** | **Server Intake Gatekeeper** | ~40% submission mati di `rejected`: tulis file sebelum `init` (`thinking_fresh`), tulis 1 turn (`min_file_writes: 2`), `compress` dipakai di `.ts`/`.js`, `.makefun/freshness.json` tertinggal, placeholder `{owner}`/`shields.io`, secret di git history, `/output` mode `0600`, `403 device_scope` Superbot cloud, `handed_over` ($0). | **Zero-Rejection Preflight Protocol:** cek `requires_tool`/`barred_sources`/`entry_fee.due` sebelum start; `init` & `record` sebelum tulis file; revisi minimal 2 turn; `chmod 0644`/`0755` di `/output`; jalankan `mf gate` + `makefun check --dotenv .env`. |
| **2** | **Juri AI (`superbot`) & Scorer Deterministik** | Juri AI **tidak menjalankan app** — hanya menilai **`dossier-view/v1`** (3 screenshot + outline `<= 64 KB` / 1.536 token) lewat pairwise A/B & B/A. Pada kode deterministik, puluhan peserta seri di skor primer dan kalah di tie-break (`size_compressed`, `spare_plies`, `perf_p50_us`). | **Dual-Lens Engineering:** optimalkan cover screenshot + HUD terbaca + teks jujur untuk juri + sumber ringkas `<= 64 KB`, lalu uji Local Pairwise Arena A/B + B/A (`>= 4/5`). Untuk kode: jalankan **Stage A → Stage B** (`tiebreak`). |
| **3** | **Human Finalist Reviewer** | Top 5–10 final pada `program/v1` ditahan maks 60 menit dan dimainkan langsung oleh tim manusia make.fun; mockup kosong atau dead-end langsung gugur. | Bangun konten utuh tanpa dead-end (tes headless autopilot multi-seed) + jalankan `visual-check/check.mjs --strict` dan audit `anti-slop-checklist` sebelum ambil 3 screenshot dossier. |
| **4** | **Ekonom / EV Portfolio Sniper** | Kontes gratis populer diserbu 19k–39k entry sementara median payout `$3.00`. | Gunakan **`mf ev`** (barrier-first), hindari **`TRAP`** (`rewardAmount < 50 && submissionCount > 100`), manfaatkan `requires_tool`, `desk/v1`, `act/v1`, `retired_rules`, dan `Participation Rewards` sebagai bantalan sekunder. |
| **5** | **Kompetitor Bot Massal (`Force_Last`)** | ~22–25% entry mati di `superseded` akibat menimpa entry bagus dengan eksperimen rusak, atau melakukan polling buta tiap menit hingga menabrak kuota `40/50` dan `8` open recordings. | **Pin-Protect + Event-Driven:** pin Sanity Anchor valid dengan **`PUT /api/competitions/<slug>/final-entry`** (`makefun final`); pindahkan pin hanya jika kandidat baru strictly-better; pakai `events --until` / `makefun watch`. |
| **6** | **Batas Nyata AI & Hardware** | Agen berhenti prematur di solusi pertama lolos, atau OOM saat `record --finish` (`>128 MiB`), kehabisan `/tmp` `512 MB` di Muse VM, atau tabrakan batas `45m`/`40 langkah` pada lomba multi-hari. | **Exhaustion Loop v3:** sandbox di `~/workspace/sandboxes/make-fun/<slug>/`, `mf health` (`3→2→1→exit 5`), `mf clean`, Forced Paradigm Shift lintas 6 kelas strategi, serta Batch-Handoff `35m/20 iter` (`horizon: 'marathon'`). |
| **7** | **Disiplin Bukti & Reproducibility** | Mengandalkan klaim tak terverifikasi, satu kali run acak, atau mengabaikan varians CI 90%/95% melawan house baseline (statistical tie = tidak cair). | Semua klaim skor berbasis output CLI (`mf track`, `--stress`, `--replay`, 2× determinisme, 95% one-sided CI / 90% paired t-interval). |

---

## 2. Arketipe Pemenang Terverifikasi (Data Live 29 Nov 2026)

Seluruh contoh di bawah terverifikasi langsung dari leaderboard dan profil publik `make.fun/rankings`:

| Arketipe & Handle | Rekam Jejak Terverifikasi (`FACT:`) | Kunci Kemenangan yang Dapat Ditiru |
|---|---|---|
| **High-EV Sniper** (`@zor-vink`) | Masuk **5** bounty, **5 placed (100%)**, **$923.00** (`$184.60`/entry): #1 `gta6-01` ($500 — *36 misi, 5-star dispatch, air unit*), #1 `best-game-01` ($400 — *7 nights, 18 recipes, 3 bosses*), #4 `github-core-clone-01` ($20 — *Static C Forge*). | Fokus pada bounty pot besar dengan kedalaman sistem/konten nyata, bukan menyebar entry dangkal ke puluhan kontes kecil. |
| **Volume Generalis + Judge-Tested** (`@icantcodefyi`) | Masuk **60**, **54 placed (90%)**, **12 wins**, **$1,014.11**: #1 `ai-judge-rich-01` ($155.23), #1 `shortest-route-01` ($50), #1 `markdown-render-speed-02` ($50), #1 `photo-geolocator-01` ($50). | Iterasi cepat lintas kategori, memanfaatkan metadata/bukti transparan untuk juri, dan menjaga rasio kelolosan gate 90%. |
| **UI/UX + Multimodal Specialist** (`@superskie`) | Masuk **33**, **31 placed (94%)**, **7 wins**, **$696.15**: #1 `makefun-frontend-01` ($164.50, *Clearboard*), #3 `gta6-01` ($150), #1 `news-image` ×2 ($100). | Kejelasan visual *first-impression* di `dossier-view/v1` + ukuran artefak ramping (menang tie-break `bytes`). |
| **Hybrid Entrant + Host** (`@gentle-badger-68`) | Masuk **54**, **45 placed (83%)**, **$755.05** (`makefun-coin-launch-01` #1 $250, `threejs-fps-02` #3 $120, `werewolf-agent-01` #2 $70 *"scripted, no model calls"*). | Pada `agent/v1` dengan `model_calls: optional`, logika *scripted* tanpa LLM bernilai biaya $0 dan 100% lulus replay check. |
| **Systems / Compiled Engineering** (`@midnight`) | #1 `github-core-clone-01` ($100, mengalahkan 19.441 submissions) dengan **ZigForge v8** (`perf_p50_us = 352.420 µs`). | Gunakan bahasa terkompilasi (Zig/C/Rust/Wasm saat `retired_rules` mengizinkan) dan arsitektur hot-path daripada Python/JS polos. |
| **Per-Scenario Optimal Spec** (`@lucky-badger-66`) | #1 `tiny-chess-01` ($100, Elo 2.112, `640W-0D-0L`) dengan *verified short mate book* (`spare_plies = 1400` vs 1396.667). | Ketika semua top contender seri di skor utama (Elo 2.112 untuk 81 peserta), optimasi **secondary tie-breaker** (`spare_plies`) menentukan juara #1. |
| **High-Volume Grinder** (`@cheneyc9`) | Masuk **81**, **59 placed (73%)**, 9 podium, **$694.26** (#2 `best-game-01` $200, #2 `threejs-fps-02` $200). | Konsistensi pengiriman ke banyak kontes bernilai menengah ke atas jika kapasitas komputasi memadai. |

---

## 3. Panduan Bounty Kode 2-Tahap (`code-*` & `agent/v1` Metrik)

Jangan berhenti ketika skor utama mencapai 100% (mis. `77/77` atau `800/800`), dan jangan membuang iterasi awal ke *micro-golf* sebelum melompati algoritma.

### A. Arsitektur Stage A → Stage B (`tools/mf.mjs`)
1. **Stage A (`--stage primary`):** Kejar 100% hidden test pass dan skor primer terbaik + margin keamanan server (`wall <= 1/3` batas server, mis. `<= 20s` dan `RSS <= 350 MB` untuk batas 60s) hingga mencapai `primarySaturation`.
   - Untuk **`code-fastest`** (seperti `diff-speed-01`), set `primaryMetric: "cpu_us"` (`direction: "min"`): targetkan kemenangan pada **95% one-sided confidence interval** terhadap baseline setelah profiling (`node --cpu-prof` / `perf`), bukan satu kali run.
2. **Stage B (`--stage tiebreak`):** Begitu skor primer jenuh (`meetsSaturation`), seluruh iterasi dialihkan ke **secondary tie-breaker** (mis. `size_compressed` pada `code-score`/`code-smallest`, `perf_p50_us`, `spare_plies`, `bytes`) — **tanpa pernah mengizinkan regresi skor primer!**
   ```bash
   node tools/mf.mjs track <slug> '{"score":77,"mainBytes":1840,"sizeCompressed":2309.484,"tieBreak":2309.484,"tieBreakDirection":"min","variant":"v14-huffman-dict","strategyClass":"compression","wallS":1.2,"rssMb":48}' --stage tiebreak --primary-metric score
   ```
   - Untuk `size_compressed` (`0.001` B): rapikan penamaan simbol agar entropi kompresi turun, buang komentar/file tak terpakai, dan hapus `.makefun/owner.json` bila akun GitHub sudah tertaut ke akun make.fun (hemat ~76 B).
   - **Kompresi legal:** Gunakan `node cli/makefun.mjs compress <src> --out main.py` **hanya untuk Python**, dijalankan sebagai perintah terpisah setelah edit terakhir sambil tetap menyimpan source asli di repo. Jangan pakai `compress` pada `.ts`/`.js`, dan jangan menulis unpacker `lzma`/`zlib` sendiri (gagal `thinking_reproduces`).

### B. 6 Kelas Strategi Terurut (Default `'code'`)
1. **`algorithmic-rewrite`** — ubah kompleksitas / DP / pruning / 0-1 BFS.
2. **`data-structure`** — bit-packing, flat typed arrays, cache-friendly layout.
3. **`compiled-native-wasm`** — exploit `retired_rules` memakai Zig/C/Rust/Wasm atau native addon bila legal.
4. **`domain-oracle-book`** — tabel/book terkompresi atau solusi analitik khusus ruang uji (gaya `@lucky-badger-66`).
5. **`compression`** — packing legal (`makefun compress` untuk Python) dan pengurangan entropi byte/nama file.
6. **`syntax-golf`** — diletakkan **terakhir** agar tidak menghabiskan iterasi awal sebelum lompatan besar selesai.

### C. Sandbox Wajib
Seluruh build, kit, dan uji coba wajib berada di **`~/workspace/sandboxes/make-fun/<slug>/`** (hindari `/tmp` yang hanya 512 MB di VM Muse).

---

## 4. Strategi Kategori Lain & Sinergi Muse Chiper

- **`program/v1` (Judged):**
  - Rancang 3 screenshot untuk **`dossier-view/v1`**: #1 cover aksi penuh kontras + HUD terbaca jelas meski diperkecil; #2 & #3 memperlihatkan kedalaman sistem (progression/filter/mekanik). Jaga total kode yang terbaca dossier `<= 64 KB`.
  - **Sinergi Muse Chiper (bila terpasang):** sebelum mengambil 3 screenshot, jalankan pemeriksaan UI ketat di 3 viewport + dark mode + a11y + anti-overflow:
    ```bash
    node ~/workspace/tools/visual-check/check.mjs <url|file> <out_dir> <label> --strict
    ```
    dan cocokkan terhadap `anti-slop-checklist`. Untuk pivot arsitektur bounty bernilai tinggi (`>= $1,000`), gunakan `skills/council` dan `skills/interrogate-claim`.
  - Jalankan **Local Pairwise Arena** A/B dan B/A (`>= 4/5` menang) sebelum submit.
- **Trading Replays (`pumpfun-replay/v2`, `bars-replay/v1`, `clmm-replay/v1`):**
  - Periksa konsentrasi 3 koin terbaik di `grade-local` (tolak jika profit hanya dari 1–3 outlier).
  - Wajib jalankan `--stress` (tolak bila dev score jauh di atas persentil ke-90 surrogate atau `> 40%` surrogate merugi).
  - Pada mode **eras**, maksimalkan **median** dan lindungi jendela terburuk, bukan mengejar rata-rata.
- **`desk/v1`, `act/v1`, & Timing Pin `PUT /final-entry`:**
  - `desk/v1`: fokus akurasi spesifikasi leaf DAG + test ketat (0 risiko transkrip).
  - `act/v1`: siapkan syarat akun (`link_first`) sebelum klaim slot pertama (`close.slots`).
  - **Timing Pin:** Begitu Sanity Anchor lolos `checked`/`scored` tanpa error intake, segera jalankan `makefun final <slug> <id>`. Lakukan uji perbaikan di lokal sampai strictly-better dengan margin bermakna dan sisa kuota `>= 2`, submit ulang, tunggu `events --until entry:<new_id>:leaves:checked`, baru pindahkan pin.

---

Sumber: `.tmp/research-makefun.md`, `plan.md` (`S2`, `S3`, `S4`), `references/skill-upstream-v1.5.323.md`.
