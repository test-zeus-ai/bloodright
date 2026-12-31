from pathlib import Path

source = Path("browser/helper.js").read_text()
literal = (
    source.replace("\\", "\\\\")
    .replace('"', '\\"')
    .replace("$", r"\u{24}")
    .replace("\n", r"\n")
)
Path("src/helper_generated.blood").write_text(
    '// Generated from browser/helper.js by scripts/embed-helper.py.\n'
    f'namespace pwb\npub const BROWSER_HELPER: str = "{literal}"\n'
)
