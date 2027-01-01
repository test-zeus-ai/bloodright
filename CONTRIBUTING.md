# Contributing to Bloodright

Thanks for helping. Bug reports, docs fixes and small test pages are all welcome.

## Report a bug

Open an [issue](https://github.com/test-zeus-ai/bloodright/issues) with your operating system, the output of `pwb --version`, your test plan, and the events it printed. A small page that shows the problem helps most. Remove any private data first.

For a security problem, follow [SECURITY.md](SECURITY.md) instead.

## Make a change

You need Bash, Clang 16 or newer, Python 3, `curl` and Node.js 22 or newer.

```bash
bash scripts/test.sh smoke
```

This builds Bloodright, installs the pinned browser, and runs each test page once on Bloodright and on Playwright. Then run the unit tests and the fault tests:

```bash
.toolchain/*/blood test --offline
node fixtures/run.mjs faults
```

1. Open an issue first for anything bigger than a small fix.
2. Add a test case in `fixtures/` for every bug you fix. Both drivers should pass it.
3. Update the [guide](docs/GUIDE.md) and [changelog](CHANGELOG.md) if users will notice the change.

This project follows a [code of conduct](CODE_OF_CONDUCT.md).

Contributions are licensed under [Apache 2.0](LICENSE).
