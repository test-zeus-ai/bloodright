#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

version=0.0.27
case "$(uname -s):$(uname -m)" in
  Darwin:arm64)
    platform=macos-arm64
    digest=cc95dee3f8a31e936fe7514a99278d6b0498cbb72079a117b37cb08515e1ce2a ;;
  Linux:x86_64)
    platform=linux-x86_64
    digest=cf8ed8424b7a6bf28425c3464ba9f4d4c005bd0a3c424a14df612ece0e28878a ;;
  *) printf 'Unsupported build platform: %s %s\n' "$(uname -s)" "$(uname -m)" >&2; exit 1 ;;
esac

compiler="$PWD/.toolchain/$platform/blood"
archive="$PWD/.toolchain/blood-$version-$platform.tar.gz"
mkdir -p .toolchain dist
if [[ ! -x "$compiler" ]]; then
  if [[ ! -s "$archive" ]]; then
    curl --fail --location --retry 2 --silent --show-error --output "$archive.part" \
      "https://github.com/anomalyco/blood/releases/download/v$version/blood-$version-$platform.tar.gz"
    mv "$archive.part" "$archive"
  fi
  test "$(shasum -a 256 "$archive" | cut -d ' ' -f 1)" = "$digest"
  compiler_stage="$(mktemp -d "$PWD/.toolchain/stage-XXXXXX")"
  trap 'chmod -R u+w "$compiler_stage" 2>/dev/null || true; rm -rf "$compiler_stage"' EXIT
  tar -xzf "$archive" -C "$compiler_stage"
  mv "$compiler_stage" "$PWD/.toolchain/$platform"
  trap - EXIT
fi
if [[ "$("$compiler" --version)" != "blood $version"* ]]; then
  printf 'Unexpected compiler version\n' >&2
  exit 1
fi

python3 scripts/embed-helper.py
export BLOOD_CPU=generic
# Packed relocations need glibc 2.36. Without them the Linux binary runs on 2.34 and newer.
export BLOOD_NO_RELR=1
"$compiler" build --release --opt z --offline -o dist/pwb
dist/pwb --version
