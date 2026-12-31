// Finishes the artifact build as the page of the real Cut Log artifact, and lists the files to publish.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
const out = 'dist-artifact'
let html = readFileSync(`${out}/index.html`, 'utf8')
html = html.replace(/\s*<link rel="(icon|apple-touch-icon)"[^>]*>/g, '').replace(/^<!doctype html>/i, '<!DOCTYPE html>').replace(/<meta name="description"[^>]*>/,
  `<meta name="claude:search" content="Cut Log, a daily calorie and macro tracker, like a food diary or MyFitnessPal. Log meals by quick add, food lookup or a photo estimate, see calories and protein against goals, and track weight, water, steps, gym days and history. Has a coach chat and editable goals, in a phone layout with light and dark themes.">
    <meta name="claude:viewport-fit-sides" content="cover">`)
writeFileSync(`${out}/index.html`, html)
console.log(['index.html', ...readdirSync(`${out}/assets`).map(f => 'assets/' + f)].join('\n'))
