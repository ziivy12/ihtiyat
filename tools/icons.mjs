// يجهّز الأيقونات وشاشات البداية من شعار المدرسة: node tools/icons.mjs <ملف الشعار الكبير>
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { SPLASH } from '../build.mjs';

const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'), logo = uri(process.argv[2] || 'src/static/icons/logo-256.png');
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
const shot = async (file, w, h, html, clear) => { await p.setViewportSize({ width: w, height: h }); await p.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;display:grid;place-items:center;overflow:hidden}</style>${html}`); await p.waitForTimeout(60); await p.screenshot({ path: file, omitBackground: !!clear }); };
const img = (s, extra = '') => `<img src="${logo}" style="width:${s}px;height:${s}px;${extra}">`, dir = 'src/static/icons/';
await shot(dir + 'icon-512.png', 512, 512, `<style>body{background:#fff}</style>${img(512)}`);
await shot(dir + 'apple-touch-icon.png', 180, 180, `<style>body{background:#fff}</style>${img(172)}`);
await shot(dir + 'icon-maskable-512.png', 512, 512, `<style>body{background:#fff}</style>${img(400)}`);
await shot(dir + 'badge-72.png', 72, 72, '<svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>', true);
// شاشة البداية في الآيفون: نفس شاشة التحميل، فلا تظهر صفحة بيضاء عند الفتح من الشاشة الرئيسية
fs.mkdirSync('src/static/splash', { recursive: true });
for (const [w, h, d] of SPLASH) await shot(`src/static/splash/${w * d}x${h * d}.png`, w * d, h * d, `<style>body{background:#F3F5F4}</style>${img(88 * d, `box-sizing:border-box;padding:${3 * d}px;border-radius:50%;background:#fff;box-shadow:0 ${6 * d}px ${20 * d}px -${8 * d}px rgba(0,0,0,.35)`)}`);
await b.close();
