# Security policy

## Report a vulnerability

Please report security issues privately:

1. Go to this repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Tell us the version, your operating system, and how to reproduce the problem.

Direct link: <https://github.com/test-zeus-ai/bloodright/security/advisories/new>

Please don't open a public issue for a vulnerability, and don't include real passwords or customer data.

## Supported versions

Bloodright is before 1.0. Security fixes go into the latest release only.

## What to report

- Typed values that show up in events, logs or screenshots when they should be hidden.
- A test plan that opens an address outside the allowed origin without the run being refused, or writes files outside the folders you set.
- A browser or browser profile left behind after a run.

One limit to know about: the address check runs after a page opens. Your app can still redirect, submit a form or load files from another address, so don't treat Bloodright as a network sandbox. In Docker, `--network none` blocks everything except the container itself.

Please report problems in Chromium, Playwright or Blood to those projects.
