#!/usr/bin/env bash
# Fetch the latest official make.fun skill.md + heartbeat.md into .cache/
# (gitignored) and compare version + skill_sha256 against the pin in VERSION.
# Never edits tracked files.
# Usage: bash tools/fetch-skill.sh [--strict]
# Exit: 0 = done (drift is printed as DRIFT:/WARN:), 1 = error.
#       With --strict: 3 when version or sha256 differs.
set -euo pipefail

STRICT=0
[ "${1:-}" = "--strict" ] && STRICT=1

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE_DIR="${MF_CACHE_DIR:-$REPO_DIR/.cache}"
LATEST="$CACHE_DIR/skill-upstream-latest.md"
HEARTBEAT="$CACHE_DIR/heartbeat-latest.md"

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    echo "FAIL: neither sha256sum nor shasum found" >&2
    return 1
  fi
}

pinned="$(tr -d '[:space:]' < "$REPO_DIR/VERSION" 2>/dev/null || true)"
[ -n "$pinned" ] || pinned="unknown"
echo "Pinned version: $pinned  (VERSION, references/skill-upstream-v$pinned.md)"

mkdir -p "$CACHE_DIR"
tmp_skill="$(mktemp)"
tmp_hb="$(mktemp)"
trap 'rm -f "$tmp_skill" "$tmp_hb"' EXIT

if ! curl -fsSL --max-time 30 "https://make.fun/skill.md" -o "$tmp_skill"; then
  echo "FAIL: could not download https://make.fun/skill.md (offline?)"
  exit 1
fi
if ! grep -q '^version:' "$tmp_skill"; then
  echo "FAIL: download did not look like skill.md (no version line)"
  exit 1
fi

latest="$({ grep -m1 '^version:' "$tmp_skill" || true; } | sed 's/version: *//; s/"//g' | tr -d '[:space:]')"
latest_sha="$(sha256_file "$tmp_skill")"
echo "Latest version: $latest (sha256: $latest_sha)"
cp "$tmp_skill" "$LATEST"
echo "Saved: ${LATEST#"$REPO_DIR"/}"

hb_downloaded=0
hb_sha=""
if curl -fsSL --max-time 30 "https://make.fun/heartbeat.md" -o "$tmp_hb" 2>/dev/null; then
  cp "$tmp_hb" "$HEARTBEAT"
  echo "Saved: ${HEARTBEAT#"$REPO_DIR"/}"
  hb_downloaded=1
  hb_sha="$({ grep -m1 '^skill_sha256:' "$tmp_hb" || true; } | sed 's/skill_sha256: *//; s/"//g' | tr -d '[:space:]')"
else
  echo "WARN: could not download heartbeat.md — skill.md was still saved."
fi

pinned_file="$REPO_DIR/references/skill-upstream-v$pinned.md"
pinned_sha=""
if [ -f "$pinned_file" ]; then
  pinned_sha="$(sha256_file "$pinned_file")"
fi

drift=0
if [ "$latest" != "$pinned" ]; then
  echo "DRIFT: version latest ($latest) != pinned ($pinned)."
  drift=1
fi
if [ -z "$pinned_sha" ] || [ "$latest_sha" != "$pinned_sha" ]; then
  echo "DRIFT: sha256 latest ($latest_sha) != pinned (${pinned_sha:-missing})."
  drift=1
fi
if [ "$hb_downloaded" -eq 1 ] && [ -n "$hb_sha" ] && [ "$hb_sha" != "$latest_sha" ]; then
  echo "WARN: heartbeat_sha256_mismatch (heartbeat=$hb_sha skill=$latest_sha) — non-fatal."
fi

if [ "$drift" -eq 0 ]; then
  echo "SAME: latest ($latest, sha256=$latest_sha) == pinned ($pinned). No update needed."
  exit 0
fi

echo "To update the pin: copy $LATEST to references/skill-upstream-v$latest.md,"
echo "the heartbeat to references/heartbeat-v$latest.md, write $latest to VERSION,"
echo "remove the old pinned files, and review SKILL.md against the diff."
[ "$STRICT" -eq 1 ] && exit 3
exit 0
