#!/usr/bin/env python3
"""Builds app/www/index.html from the artifact source (../index.html) + the standalone runtime shim."""
import pathlib, shutil

here = pathlib.Path(__file__).resolve().parent
src = (here.parent / "index.html").read_text(encoding="utf-8")
out = here / "www"
out.mkdir(exist_ok=True)

head = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">')
# Artifact page content starts with <title>…; the shim must load before the page's own <script>.
i = src.index("<script>")
body = src[:i] + '<script src="shim.js"></script>\n' + src[i:]
# The page body is plain content; put everything after <style> blocks in <body> by closing head at first <header>.
j = body.index('<header class="top">')
# find the opening of the wrapper that precedes the header, if any
k = body.rfind("</style>", 0, j) + len("</style>")
html = head + body[:k] + "</head><body>" + body[k:] + "</body></html>"

for old, new in [
    ("allow it from the artifact's Permissions menu", "tap the ⚙ AI button and add your API key"),
    ("Allow it from the artifact's Permissions menu.", "Tap the ⚙ AI button and add your API key."),
    ("Sign in to Claude again, then send your question.", "Your API key was rejected. Check it under the ⚙ AI button."),
    ("Open Cut Log from your own claude.ai account.", "Tap the ⚙ AI button."),
]:
    html = html.replace(old, new)

(out / "index.html").write_text(html, encoding="utf-8")
shutil.copy(here / "shim.js", out / "shim.js")
print("built", out / "index.html", len(html), "bytes")
