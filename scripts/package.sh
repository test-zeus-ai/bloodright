#!/usr/bin/env bash
# Packages the binary that verify-release.sh tested on this machine, with its evidence and checksums.
# To repackage a binary verified elsewhere: bash scripts/package.sh <platform> <binary>, with its evidence in results/.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
case "${1:-$(uname -s):$(uname -m)}" in
  Darwin:arm64|macos-arm64) platform=macos-arm64 ;;
  Linux:x86_64|linux-x86_64) platform=linux-x86_64 ;;
  *) printf 'Unsupported packaging platform\n' >&2; exit 1 ;;
esac
binary="${2:-$PWD/dist/pwb}"
version="$(node -p 'JSON.parse(require("fs").readFileSync("package.json")).version')"
# A binary for another platform cannot run here. check-evidence.mjs matches its version and hash.
if [[ $# == 0 && "$("$binary" --version)" != "pwb $version "* ]]; then printf '%s is not version %s\n' "$binary" "$version" >&2; exit 1; fi
node scripts/check-evidence.mjs "$platform" "$binary"

name="pwb-$version-$platform"
evidence="pwb-$version-evidence-$platform"
files="pwb LICENSE NOTICE README.md CHANGELOG.md docs/GUIDE.md assets/bloodright-social-preview.png assets/bloodright.svg assets/bloodright.png assets/bloodright-install.gif
  assets/bloodright-booking-tests.gif docker/seccomp-chromium.json contracts/Blood-MIT.txt
  contracts/Blood-THIRD-PARTY-NOTICES.md contracts/UNICODE-LICENSE.txt
  contracts/dependencies.json contracts/pwb.plan-1.schema.json contracts/pwb.event-1.schema.json"
stage="$(mktemp -d "$PWD/dist/package-XXXXXX")"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/$name/contracts" "$stage/$name/assets" "$stage/$name/docker" "$stage/$name/docs" "$stage/$evidence"
install -m 755 "$binary" "$stage/$name/pwb"
for file in $files; do [[ "$file" == pwb ]] || install -m 644 "$file" "$stage/$name/$file"; done
# shellcheck disable=SC2086
(cd "$stage/$name" && shasum -a 256 $files > SHA256SUMS)

cp contracts/benchmark.json "results/$platform-environment.json" "results/$platform-sizes.json" "$stage/$evidence/"
cp -R "results/raw/$platform/." "$stage/$evidence/"

# No owner names or macOS metadata in the archives.
export COPYFILE_DISABLE=1
for item in "$name" "$evidence"; do
  tar --numeric-owner -czf "dist/$item.tar.gz" -C "$stage" "$item"
  (cd dist && shasum -a 256 "$item.tar.gz" > "$item.tar.gz.sha256")
done
(cd dist && shasum -a 256 "pwb-$version"-*.tar.gz > SHA256SUMS && cat SHA256SUMS)
