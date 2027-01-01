# Changelog

## 0.1.0-rc.3

### Fixed

- **Exit codes:** a check that fails, such as the wrong text on the page, now exits 1 as the guide says. It exited 6, the same as an expired run, so CI could not tell a failed test from a stuck one.

### Added

- `fixtures/warm.mjs` times Bloodright against Playwright reusing an open browser, and the README gives the result.
- The guide lists cases that behave differently from Playwright, and the docs say what the address check does not block.
- Issue and pull request templates, a code of conduct and Dependabot for GitHub Actions.
- A GitHub Actions workflow builds the Linux release and runs every release suite on it, including the benchmark and Docker.

## 0.1.0-rc.2

Fixes from QA of `0.1.0-rc.1`. Where the Playwright reference had the same bug, it is fixed there too.

### Fixed

- **Containers:** every Blood run ended in `CLEANUP_FAILED` when PID 1 did not reap child processes, the usual case in Docker without `--init`.
- **Clicks:** links that download a file or return 204, pages still loading an image, labels, and buttons that re-render no longer fail a good click.
- **Lost writes:** when a click was the last step, a busy machine could close the browser before the page's request left it (about 1 run in 170 under load). The driver now waits up to 500 ms for writes in flight.
- **Screenshots:** masking covers transitions, open shadow roots, same-origin frames, split text and visible children. Several of these leaked typed values. Each document is fully repainted, so no trace of hidden text remains.
- **Redaction:** overlapping fill values are replaced longest first, so no fragment is left behind.
- **Dialogs:** `alert`, `confirm` and `prompt` no longer hang the run.
- **Launch failures:** the event now carries the browser's own message, and the booking ledger is not used up.
- **Older Linux:** the binary now starts on glibc 2.34 and 2.35, as documented. It needed 2.36, which ruled out Ubuntu 22.04 and RHEL 9.
- **Signals:** `SIGHUP` cleans up the browser and profile. `nohup` still works.
- **Harness:** `--time-scale` no longer compounds when a suite repeats its cases, and the cancelled-click case waits for the page to receive the click.
- **Harness:** misspelled options and unknown scenarios are errors. They used to be ignored.

### Changed

- `PLAN_FILE_UNREADABLE`, `ARTIFACT_EXISTS` and `ARTIFACT_DIRECTORY_UNAVAILABLE` are new reasons, all with exit code 2. Screenshot paths are checked before the browser starts.
- A browser that exits before its first reply is `BROWSER_LAUNCH_FAILED` (exit 5). It was `BROWSER_LOSS` (exit 8).
- `null` in a plan is rejected, as the schema already required.
- If the target keeps changing after a hover or focus, the step ends as `UNKNOWN`.

### Added

- An AppArmor profile and instructions for Ubuntu 23.10 and newer.
- A macOS arm64 package, built and tested on an Apple M4 Pro.
- The Apache License 2.0, with third-party notices in each package.
- A seccomp profile and instructions for Docker.
- Ten regression cases and one transport fault case.
- `scripts/verify-release.sh`, and a `scripts/package.sh` that ships only the binary that passed.

### Known limits

- The macOS binary is not signed with an Apple Developer ID or notarized.
- Closed shadow roots, canvas, images and CSS-generated text are not masked. Mark their containers with `data-pwb-mask`.
