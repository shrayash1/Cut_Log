// Folds the demo build into one self-contained page.
import { readFileSync, writeFileSync } from 'node:fs'
let html = readFileSync('dist-demo/index.html', 'utf8')
const file = p => readFileSync('dist-demo/' + p.replace(/^\.?\//, ''), 'utf8')
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, p) => `<style>${file(p)}</style>`)
let js = ''
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, p) => { js += file(p); return '' })
html = html.replace(/<link rel="(icon|apple-touch-icon|modulepreload)"[^>]*>/g, '')
html = html.replace(/^<!doctype html>/i, '<!DOCTYPE html>').replace(/<title>.*<\/title>\s*<meta name="description"[^>]*>/, `<title>Cut Log preview</title>
    <meta name="claude:search" content="A working preview of a food diary app, filled with example data. Scan a sample plate, correct the portions and log the meal, then look at calories, macros, weight progress and a coach chat. The day is drawn as a dinner plate whose rim fills up meal by meal, in cool porcelain with coral, or deep purple in dark mode. Also a calorie counter, macro tracker, app mock-up.">`)
// function form: the bundle contains "$&", which replace() would expand
html = html.replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script></body>`)
writeFileSync('dist-demo/preview.html', html)
console.log('preview.html', Math.round(html.length / 1024), 'KB')
