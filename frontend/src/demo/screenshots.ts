/**
 * The demo's sample Screenshots: small drawn cards (an SVG of about 1 KB each), not game captures. Made in the
 * browser as blob URLs, so they work offline, open full size in a new tab, and call no outside service.
 */

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** A 16:9 card with the caption, in one of a few colours picked by the screenshot's ID. */
export function screenshotSvg(id: number, caption: string): string {
  const hues = [210, 265, 330, 20, 160]
  const hue = hues[id % hues.length]
  const [title, ...rest] = caption.split(' · ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 45% 18%)"/><stop offset="1" stop-color="hsl(${hue + 40} 50% 8%)"/></linearGradient></defs>
<rect width="640" height="360" fill="url(#g)"/>
<rect x="24" y="24" width="592" height="312" rx="10" fill="none" stroke="hsl(${hue} 60% 70% / .5)" stroke-width="2"/>
<rect x="48" y="270" width="240" height="12" rx="6" fill="hsl(${hue} 70% 60% / .6)"/>
<rect x="352" y="270" width="160" height="12" rx="6" fill="hsl(${hue + 150} 70% 60% / .6)"/>
<text x="48" y="110" font-family="sans-serif" font-size="56" font-weight="700" fill="#fff">${escape(title)}</text>
${rest.map((line, i) => `<text x="48" y="${170 + i * 42}" font-family="sans-serif" font-size="34" fill="hsl(${hue} 30% 85%)">${escape(line)}</text>`).join('\n')}
<text x="48" y="312" font-family="sans-serif" font-size="14" fill="hsl(${hue} 20% 70%)">Sample screenshot (demo)</text>
</svg>`
}

export function screenshotUrl(id: number, caption: string): string {
  return URL.createObjectURL(new Blob([screenshotSvg(id, caption)], { type: 'image/svg+xml' }))
}
