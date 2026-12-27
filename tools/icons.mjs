// يرسم أيقونات التطبيق من شعار واحد: node tools/icons.mjs
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const cells = [[9, 9], [19.7, 9], [30.4, 9], [30.4, 19.7], [9, 30.4], [19.7, 30.4], [30.4, 30.4]].map(([x, y]) => `<rect x="${x}" y="${y}" width="8.6" height="8.6" rx="2.2"/>`).join('');
const art = `<g fill="#fff" fill-opacity=".3">${cells}</g><rect x="7" y="18" width="23" height="12" rx="3.4" fill="#ffe14f"/><path d="m13.6 24.2 3.3 3.2 6.6-6.7" fill="none" stroke="#0b3631" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
const svg = (bg, inner, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" ${attrs}>${bg}${inner}</svg>`;
const round = '<rect width="48" height="48" rx="12" fill="#17665c"/>', full = '<rect width="48" height="48" fill="#17665c"/>';
const small = `<g transform="translate(24 24) scale(.74) translate(-23.5 -24)">${art}</g>`;
const mono = `<g fill="#fff"><g fill-opacity=".55">${cells}</g><path fill-rule="evenodd" d="M10 18h17a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Z"/></g>`;
const out = 'src/static/';
fs.writeFileSync(out + 'icon.svg', svg(round, art));
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
for (const [file, size, s, clear] of [['icon-192.png', 192, svg(round, art), true], ['icon-512.png', 512, svg(round, art), true], ['icon-180.png', 180, svg(full, small)], ['icon-mask.png', 512, svg(full, small)], ['badge.png', 96, svg('', mono), true]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${s}`);
  await p.screenshot({ path: out + file, omitBackground: !!clear });
}
await b.close();
console.log(fs.readdirSync(out).join(' '));
