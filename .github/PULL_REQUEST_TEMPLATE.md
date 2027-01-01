## What and why

<!-- What this changes, and why. Link the issue if there is one: "Fixes #12". -->

## Checks

- [ ] `bash scripts/build.sh` after any edit in `src/`, `browser/` or `native/`
- [ ] `.toolchain/*/blood test --offline`
- [ ] `bash scripts/test.sh smoke` and `node fixtures/run.mjs faults`
- [ ] A case in `fixtures/` for each bug fixed, passing on both drivers
- [ ] Guide and changelog updated if users will notice
