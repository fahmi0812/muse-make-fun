# Strategy & Iteration Log — `<SLUG_BOUNTY>`

- **Horizon:** `sprint` | `marathon`
- **Mode:** `exhaustion` | `live` | `rd`
- **Primary Metric (`Stage A`):** `<metric>` (`max` / `min`, saturasi: `<nilai>`)
- **Tie-Break Metric (`Stage B`):** `<tieBreakMetric>` (`min` / `max`, target: `<nilai>`)
- **Pinned `final-entry` ID:** `<entry_id atau belum>`
- **Goal Backlog File:** `~/workspace/make-fun-goals.md`

---

## 1. Log Iterasi per Varian

> Setiap baris di bawah ini mencerminkan 1 varian yang diuji dengan harness penuh dan dicatat ke `frontier/<slug>.jsonl` via `node tools/mf.mjs track`.

| iter | stage | strategyClass | variant | primaryVal | tieBreakVal | wallS | rssMb | status | batchId | catatan |
|---:|---|---|---|---:|---:|---:|---:|---|---|---|
| 1 | `primary` | `algorithmic-rewrite` | `baseline-v1` | `1000000` | `623` | `8.2` | `142` | `keep` | `b1` | Lolos `grade-local`, Sanity Anchor di-pin ke `final-entry` |
| 2 | `tiebreak` | `compiled-native-wasm` | `zig-core-v2` | `1000000` | `498.125` | `2.1` | `48` | `keep` | `b1` | Stage B aktif; `mf gate` PASS, pin `final-entry` diperbarui |

---

## 2. Catatan Forced Paradigm Shift & Pivot

- **Kelas yang sudah `exhausted` (`staleInCurrentClass >= 3`):**
  - Contoh: `syntax-golf` (3× stale berturut-turut di `b1` — pindah ke `compiled-native-wasm`).
- **Reroute yang terjadi (cara yang diblokir bukan hipotesis gagal):**
  - Contoh: inline heredoc ditolak guard → tulis kandidat lewat file tool dan uji lewat harness.
- **Alasan berhenti / handoff (`exit 0..5`):**
  - Contoh: `exit 5` (`batch-handoff-checkpoint` pada menit ke-35 `b1` → disambung di `b2` via `HEARTBEAT.md` `active-goals`).

---

## 3. Antrean `Pending A5` (Skip-and-Continue)

> Item yang membutuhkan persetujuan eksplisit user (4 titik A5: buat keypair, tautan akun baru, bayar `entry_fee` > `$0`, claim USDC) dicatat di sini dan disinkronkan ke `~/workspace/make-fun-goals.md` — **jangan memblokir pengerjaan bounty gratis `$0` lain**.

- [ ] _(Kosong — isi bila ada aksi A5 yang tertunda, mis. `entry_fee` $0.50 untuk bounty X atau `claim` hadiah bounty Y)_
