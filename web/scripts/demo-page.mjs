// Finishes the demo build as a page that can be hosted as an artifact: its own title and description, relative files.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
let html = readFileSync('dist-demo/index.html', 'utf8')
html = html.replace(/\s*<link rel="(icon|apple-touch-icon)"[^>]*>/g, '').replace(/^<!doctype html>/i, '<!DOCTYPE html>').replace(/<title>.*<\/title>\s*<meta name="description"[^>]*>/, `<title>Cut Log preview</title>
    <meta name="claude:search" content="A working preview of a food diary app, filled with example data. Scan a sample plate, correct the portions and log the meal, then look at calories, protein, carbs, fat and fiber, water, steps, gym days, a daily score, meal ideas, a 30-day history, body measurements and a coach chat. The day is drawn as a dinner plate whose rim fills up meal by meal, in black with teal and marigold, with a light theme too. Also a calorie counter, macro tracker, app mock-up.">`)
writeFileSync('dist-demo/index.html', html)
console.log(['index.html', ...readdirSync('dist-demo/assets').map(f => 'assets/' + f)].join('\n'))
