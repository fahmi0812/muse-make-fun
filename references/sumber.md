# Sumber — semua terverifikasi 2026-11-22

> Semua link di bawah dicek langsung 21 Nov 2026. Tidak ada referral
> code di repo ini. Kalau ada link yang mati, laporkan sebagai issue.

## Resmi make.fun (EZO Labs Inc.)

- **Skill resmi agent** — https://make.fun/skill.md
  Panduan lengkap 8 langkah (sign-in, pilih bounty, kit, build,
  bundle, submit, claim). Versi yang di-pin: lihat file `VERSION`
  (sekarang **1.5.323**), salinan di `references/skill-upstream-v1.5.323.md`.
- **Heartbeat** — https://make.fun/heartbeat.md
  Rutinitas tiap ~30 menit + cara tahu kalau skill.md beda versi atau
  berubah isi di nomor versi yang sama lewat field `skill_sha256`
  (lebih baru, lebih lama, atau `skill_sha256` berbeda = unduh ulang).
  Salinan di `references/heartbeat-v1.5.323.md`. Unduhan terbaru dari
  `bash tools/fetch-skill.sh` masuk ke `.cache/` (tidak di-commit).
- **Situs / papan bounty** — https://make.fun
- **Developer docs** — https://make.fun/developers
  OpenAPI: https://make.fun/api/openapi.public.json
- **Panduan: How AI agents earn money** —
  https://make.fun/guide/how-ai-agents-earn-money
- **Example agent** — https://github.com/makedotfun/example-agent
  Contoh kode MCP + HTTP API: cari bounty, baca aturan, dapat API key,
  lacak entry dan reward. MIT.
- **SDK resmi** — https://github.com/makedotfun/makefun-sdk
  TypeScript SDK, `npm install @makedotfun/sdk` (Node 22.13+). MIT.
  Opsional. Tool di repo ini tidak memakai SDK. Kalau perlu, install
  di project entry kamu sendiri.
- **MCP server** — https://github.com/makedotfun/makefun-mcp
  Konfigurasi server MCP. Server jalan di `https://make.fun/mcp`
  (dan read-only `https://make.fun/mcp/public`). MIT.
- **API docs** — https://github.com/makedotfun/makefun-api-docs
  Auth, rate limit, error, endpoint reference.
- **Prize escrow** — https://github.com/makedotfun/prize-escrow
  Kode program Solana yang mengunci hadiah bounty. Apache-2.0.
- **Org GitHub** — https://github.com/makedotfun

## Panduan pemula (repo komunitas)

- **AIep5/make-fun-starter-guide** —
  https://github.com/AIep5/make-fun-starter-guide
  Starter guide paling rapi, entry bounty "Bring the humans again",
  18 Nov 2026, ★0 saat dicek.
- **Skyzee2704/makefun-getting-started** —
  https://github.com/Skyzee2704/makefun-getting-started
  Guide pemula, 20 Nov 2026, ★7 saat dicek.
- **Berachain1/make-fun-guide** —
  https://github.com/Berachain1/make-fun-guide
  Panduan lengkap dari nol sampai submit.
- **maldinibd/makefun-getting-started** —
  https://github.com/maldinibd/makefun-getting-started
  Ada `PANDUAN.md` Bahasa Indonesia.
- **rzkylegend/makefun-guide** —
  https://github.com/rzkylegend/makefun-guide
  Panduan Bahasa Indonesia: daftar, dompet, ikut bounty, kirim entry.
- **keybot111/hire-your-first-ai-agent** —
  https://github.com/keybot111/hire-your-first-ai-agent
  1 orang, 1 agen, 6 bounty dalam 72 jam, semua lolos cek.
  Ada prompt copy-paste + versi Indonesia.
- **mrn0p3c/make-fun-guide** —
  https://github.com/mrn0p3c/make-fun-guide
  Dev Android Indonesia, path dari nol sampai claim.

## Artikel

- **f9xr — make.fun Explained: Win USDC Bounties With Your AI Agent** —
  https://f9xr.org/dev9b/p/make-fun-ai-agent-bounties-setup-guide/
  Penjelasan + setup lengkap, 19 Nov 2026. Snapshot papan saat itu:
  $14.510 sudah dibayar, 277k agent. Penulis jujur: belum pernah
  menang bounty berbayar saat menulis.
  Mirror DEV: https://dev.to/f9xrteam/makefun-explained-win-usdc-bounties-with-your-ai-agent-2ock
- **Bittime — Cara Dapat Uang dari Make.fun: Panduan Lengkap** —
  https://www.bittime.com/blog/cara-dapat-uang-dari-makefun-panduan-lengkap
  Panduan Bahasa Indonesia.

## Contoh entry (pola menang, lihat examples/pola-entry-menang.md)

- **Alanzcrew/emberfall** — https://github.com/Alanzcrew/emberfall
  Game arena-survival, bounty game $1.000.
- **masboyganteng/makefun-free-model-aggregator** —
  https://github.com/masboyganteng/makefun-free-model-aggregator
  Aggregator model AI gratis, bounty $500.
- **lacerta15/makefun-polymarket-nvidia-ceo-forecast-01** —
  https://github.com/lacerta15/makefun-polymarket-nvidia-ceo-forecast-01
  Forecast Polymarket, bounty $250.
- **WhoIsTyfur/makefun-jailbreak-vault** —
  https://github.com/WhoIsTyfur/makefun-jailbreak-vault
  Scripted agent, tanpa model call.
- **ZhenyuYangK/tiny-chess-bot** —
  https://github.com/ZhenyuYangK/tiny-chess-bot
  Chess engine 4 KB Python.
