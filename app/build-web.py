#!/usr/bin/env python3
"""Builds app/www/index.html from the artifact source (../index.html) + the standalone runtime shim."""
import pathlib, shutil

here = pathlib.Path(__file__).resolve().parent
src = (here.parent / "index.html").read_text(encoding="utf-8")
out = here / "www"
out.mkdir(exist_ok=True)

head = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<style>[hidden]:not([hidden=until-found i]){display:none!important}</style>')
# Artifact page content starts with <title>…; the shim must load before the page's own <script>.
i = src.index("<script>")
body = src[:i] + '<script src="shim.js"></script>\n' + src[i:]
# The page body is plain content; put everything after <style> blocks in <body> by closing head at first <header>.
j = body.index('<header class="top">')
# find the opening of the wrapper that precedes the header, if any
k = body.rfind("</style>", 0, j) + len("</style>")
html = head + body[:k] + "</head><body>" + body[k:] + "</body></html>"

for old, new in [
    # new users start without the owner's own weights and usual foods
    ('startWeight:79.5,goalWeight:69,', 'startWeight:0,goalWeight:0,'),
    ('usual:["eggs","shake"],', 'usual:[],'),
    ('Goal <b>69 kg</b>', ''),
    ("allow it from the artifact's Permissions menu", "open Settings → AI connection and add your API key"),
    ("Allow it from the artifact's Permissions menu.", "Open Settings → AI connection and add your API key."),
    ("Sign in to Claude again, then send your question.", "Your API key was rejected. Check it in Settings → AI connection."),
    ("Open Cut Log from your own claude.ai account.", "Open Settings → AI connection."),
    ("home-cooked Nepali food (rice, dal, tarkari, achar, chicken curry, choila, soya chunks, eggs, roti)", "${FOODCTX()}"),
    ("home-cooked Nepali food (rice, dal, tarkari, chicken curry, eggs, roti)", '"+FOODCTX()+"'),
    ("Claude names each item", "Your AI names each item"),
    ("Tell Claude more", "Tell your AI more"),
    ("Claude updates the items", "Your AI updates the items"),
    ("Claude estimates the macros", "Your AI estimates the macros"),
    ("Message to Claude", "Message to your AI"),
    ("Claude is looking at your plate", "Looking at your plate"),
    ("Claude sees your targets", "Your AI sees your targets"),
    ("Claude declined that one", "The AI declined that one"),
    ("your Claude usage limit", "your AI usage limit"),
    ("permission to ask Claude", "permission to ask your AI"),
    ("Sync steps from Apple Health with Claude", "Sync steps from Apple Health"),
    ("Opens a new Claude chat with the request typed in (it's also copied, in case the box is empty). Send it from the Claude iPhone app, then come back.", "Opens a chat with the request typed in. Send it, then come back."),
    ("Try wording it differently, e.g. “2 slices whole wheat bread”.\",true)", "Try wording it differently, e.g. “2 slices whole wheat bread”.\"+AIERR(err),true)"),
    ("add a note like “2 cups rice, chicken curry”.\",true)", "add a note like “2 cups rice, chicken curry”.\"+AIERR(err,true),true)"),
    ("or fix the numbers by hand.\",true)", "or fix the numbers by hand.\"+AIERR(err,true),true)"),
    ("Couldn't get an answer just now. Tap Send to try again.\",true)", "Couldn't get an answer just now. Tap Send to try again.\"+AIERR(err),true)"),
]:
    if old not in html:
        raise SystemExit("build-web: text to replace not found: " + old[:80])
    html = html.replace(old, new)

(out / "index.html").write_text(html, encoding="utf-8")
shutil.copy(here / "shim.js", out / "shim.js")
print("built", out / "index.html", len(html), "bytes")
