#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
csp_externalize_gba.py
Externalizes all inline <script> blocks and inline on*= event attributes across
3사업부 (getbreakai.com) HTML pages into /assets/csp/inline_<hash>.js and
/assets/csp/csp-events.js so strict Cloudflare _headers CSP
(`script-src-elem 'self' ...; script-src-attr 'none'`) passes with ZERO blocks.

Automatically called at the end of 3사업부/scripts/build_jp_seo_pages.py.
"""
from __future__ import annotations

import hashlib
import html as html_mod
import os
import pathlib
import re
import shutil
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSP_DIR = ROOT / "assets" / "csp"
CSP_EVENTS_PATH = CSP_DIR / "csp-events.js"
CACHE_VER = "20261202csp"

EVENTS = ("click", "submit", "input", "change", "keydown", "keyup", "error", "focus", "blur")

SCRIPT_RE = re.compile(r"<script([^>]*)>([\s\S]*?)</script>", re.IGNORECASE)
ON_ATTR_RE = re.compile(
    r"""\s\bon(click|submit|input|change|keydown|keyup|error|focus|blur)\s*=\s*(?:"([^"]*)"|'([^']*)')""",
    re.IGNORECASE,
)


def _extract_existing_static(csp_events_txt: str) -> tuple[dict[str, dict[str, str]], str]:
    """Parse existing STATIC entries and preserve everything from CLICK_ACTIONS onward."""
    marker = "  var CLICK_ACTIONS = {"
    idx = csp_events_txt.find(marker)
    if idx == -1:
        raise RuntimeError("Could not locate CLICK_ACTIONS in csp-events.js")
    tail = csp_events_txt[idx:]
    head = csp_events_txt[:idx]

    static_map: dict[str, dict[str, str]] = {ev: {} for ev in EVENTS}
    # Parse existing event blocks inside head
    ev_block_re = re.compile(r'"(' + "|".join(EVENTS) + r')"\s*:\s*\{([\s\S]*?)\n    \}')
    entry_re = re.compile(r'"(h_[0-9a-f]+)"\s*:\s*function\s*\(event\)\s*\{\n([\s\S]*?)\n      \}')
    for bm in ev_block_re.finditer(head):
        ev = bm.group(1)
        block = bm.group(2)
        for em in entry_re.finditer(block):
            static_map[ev][em.group(1)] = em.group(2).strip()
    return static_map, tail


def _collect_html_files(root: pathlib.Path) -> list[pathlib.Path]:
    skip_names = {"yt_ig_setup_studio.html"}
    files: list[pathlib.Path] = []
    # Root HTML pages (public only)
    for p in sorted(root.glob("*.html")):
        if p.name not in skip_names:
            files.append(p)
    # /jp/ and /jp/guides/ and any nested under /jp/
    jp_dir = root / "jp"
    if jp_dir.exists():
        for p in sorted(jp_dir.rglob("*.html")):
            if p.name not in skip_names:
                files.append(p)
    return files


def externalize_gba_site(sync_dist: bool = True) -> dict:
    CSP_DIR.mkdir(parents=True, exist_ok=True)
    if not CSP_EVENTS_PATH.exists():
        raise FileNotFoundError(f"Missing baseline {CSP_EVENTS_PATH}")

    static_map, tail = _extract_existing_static(CSP_EVENTS_PATH.read_text(encoding="utf-8"))
    html_files = _collect_html_files(ROOT)

    total_scripts = 0
    total_handlers = 0
    touched_files = 0
    generated_js: set[pathlib.Path] = set()

    for hp in html_files:
        orig = hp.read_text(encoding="utf-8", errors="replace")
        text = orig

        # 1. Externalize non-ld+json inline <script> blocks
        def _repl_script(m: re.Match) -> str:
            nonlocal total_scripts
            attrs = m.group(1) or ""
            body = m.group(2) or ""
            al = attrs.lower()
            if "src=" in al or "ld+json" in al or "application/json" in al:
                return m.group(0)
            cleaned = body.strip()
            if not cleaned:
                return ""
            h = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()[:12]
            js_file = CSP_DIR / f"inline_{h}.js"
            if not js_file.exists() or js_file.read_text(encoding="utf-8", errors="replace") != cleaned + "\n":
                js_file.write_text(cleaned + "\n", encoding="utf-8")
            generated_js.add(js_file)
            total_scripts += 1
            return f'<script src="/assets/csp/inline_{h}.js?v={CACHE_VER}"></script>'

        text = SCRIPT_RE.sub(_repl_script, text)

        # 2. Replace inline on*= event attributes with data-csp-<ev>="h_<hash>"
        def _repl_on(m: re.Match) -> str:
            nonlocal total_handlers
            ev = m.group(1).lower()
            raw_val = m.group(2) if m.group(2) is not None else (m.group(3) or "")
            code = html_mod.unescape(raw_val).strip()
            if not code:
                return ""
            hid = "h_" + hashlib.sha256(f"{ev}:{code}".encode("utf-8")).hexdigest()[:12]
            static_map[ev][hid] = code
            total_handlers += 1
            return f' data-csp-{ev}="{hid}"'

        text = ON_ATTR_RE.sub(_repl_on, text)

        # 3. Ensure csp-events.js is loaded if any data-csp-* exists
        if "data-csp-" in text:
            if "/assets/csp/csp-events.js" in text:
                text = re.sub(
                    r"/assets/csp/csp-events\.js(?:\?v=[^\"']*)?",
                    f"/assets/csp/csp-events.js?v={CACHE_VER}",
                    text,
                )
            elif "</head>" in text:
                text = text.replace(
                    "</head>",
                    f'  <script src="/assets/csp/csp-events.js?v={CACHE_VER}"></script>\n</head>',
                    1,
                )
            elif "</body>" in text:
                text = text.replace(
                    "</body>",
                    f'  <script src="/assets/csp/csp-events.js?v={CACHE_VER}"></script>\n</body>',
                    1,
                )

        if text != orig:
            hp.write_text(text, encoding="utf-8")
            touched_files += 1

    # 4. Rebuild csp-events.js with updated STATIC table + untouched CLICK_ACTIONS tail
    lines = [
        "/* Strict CSP Event Dispatcher (Compile-Time Static Allowlist, Zero eval) */",
        "(function () {",
        "  if (window.__CSP_EVENTS_READY__) return;",
        "  window.__CSP_EVENTS_READY__ = true;",
        "  var STATIC = {",
    ]
    for ei, ev in enumerate(EVENTS):
        comma_ev = "," if ei < len(EVENTS) - 1 else ""
        entries = sorted(static_map[ev].items())
        if not entries:
            lines.append(f'    "{ev}": {{}}{comma_ev}')
            continue
        lines.append(f'    "{ev}": {{')
        for ji, (hid, code) in enumerate(entries):
            comma_j = "," if ji < len(entries) - 1 else ""
            lines.append(f'      "{hid}": function (event) {{')
            lines.append(code)
            lines.append(f"      }}{comma_j}")
        lines.append(f"    }}{comma_ev}")
    lines.append("  };")
    lines.append("")
    new_csp_events = "\n".join(lines) + "\n" + tail
    CSP_EVENTS_PATH.write_text(new_csp_events, encoding="utf-8")

    # 5. Syntax-check csp-events.js and every generated inline_*.js via node --check
    for js_p in sorted(generated_js | {CSP_EVENTS_PATH}):
        res = subprocess.run(["node", "--check", str(js_p)], capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"JS syntax error in {js_p}: {res.stderr}")

    # 6. Keep llms.txt clean and synced across root, dist, cf_dist
    root_llms = ROOT / "llms.txt"
    jp_llms = ROOT / "jp" / "llms.txt"

    if sync_dist:
        for out_dir in [ROOT / "dist", ROOT / "cf_dist"]:
            if not out_dir.exists():
                continue
            # Sync /assets/csp/
            dst_csp = out_dir / "assets" / "csp"
            dst_csp.mkdir(parents=True, exist_ok=True)
            for js_p in CSP_DIR.glob("*.js"):
                shutil.copy2(js_p, dst_csp / js_p.name)
            # Sync all processed HTML files
            for hp in html_files:
                rel = hp.relative_to(ROOT)
                dst_h = out_dir / rel
                dst_h.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(hp, dst_h)
            # Sync clean llms.txt & jp/llms.txt & sitemap.xml & _headers
            for extra in ["llms.txt", "jp/llms.txt", "sitemap.xml", "_headers"]:
                src_e = ROOT / extra
                if src_e.exists():
                    dst_e = out_dir / extra
                    dst_e.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(src_e, dst_e)

    summary = {
        "html_scanned": len(html_files),
        "html_updated": touched_files,
        "inline_scripts_extracted": total_scripts,
        "unique_inline_js": len(generated_js),
        "on_handlers_replaced": total_handlers,
        "static_click": len(static_map["click"]),
        "static_submit": len(static_map["submit"]),
        "static_input": len(static_map["input"]),
    }
    print("[GBA CSP EXTERNALIZER OK]", summary)
    return summary


if __name__ == "__main__":
    externalize_gba_site(sync_dist=True)
