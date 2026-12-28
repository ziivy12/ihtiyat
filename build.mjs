// يبني الموقع إلى docs/ (GitHub Pages) أو .dev للتجربة المحلية
import * as esbuild from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

const sha = (s) => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;
const mini = async (f) => (await esbuild.transform(fs.readFileSync(f, 'utf8'), { minify: true, target: 'es2022', charset: 'utf8' })).code.trim();

/** صفحة الدخول من نفس كودها، لتُكتب داخل index.html وتظهر قبل تحميل أي ملف آخر */
async function loginHtml() {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  class Node { }
  class El extends Node {
    constructor(tag) { super(); this.tag = tag; this.a = {}; this.c = []; this.style = {}; this.dataset = {}; }
    set className(v) { this.a.class = v; } set id(v) { this.a.id = v; } get id() { return this.a.id || ''; }
    setAttribute(k, v) { this.a[k] = v; } append(...x) { this.c.push(...x); } replaceChildren(...x) { this.c = x; } addEventListener() {} querySelector() { return null; } contains() { return false; }
    get outerHTML() {
      if (Object.keys(this.style).length) throw new Error('style في صفحة الدخول: استخدم صنفًا في app.css');
      return `<${this.tag}${Object.entries(this.a).map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('')}>${['input', 'img'].includes(this.tag) ? '' : `${this.c.map((x) => x.outerHTML ?? esc(x.text)).join('')}</${this.tag}>`}`;
    }
  }
  for (const p of ['hidden', 'required', 'disabled']) Object.defineProperty(El.prototype, p, { set(v) { if (v) this.a[p] = ''; } });
  const doc = { documentElement: new El('html'), createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (text) => Object.assign(new Node(), { text }), querySelector: () => null };
  const out = path.resolve('node_modules/.login.mjs');
  await esbuild.build({ entryPoints: ['src/js/pages/login.js'], outfile: out, bundle: true, format: 'esm', charset: 'utf8', logLevel: 'error' });
  Object.assign(globalThis, { document: doc, Node, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  try {
    const root = new El('div');
    (await import(pathToFileURL(out).href + '?' + fs.statSync(out).mtimeMs)).render(root);
    return root.c[0].outerHTML.replace('<main class="login">', '<main class="login" id="login0">');
  } finally { delete globalThis.document; delete globalThis.Node; delete globalThis.matchMedia; }
}

// مقاسات شاشة البداية في الآيفون والآيباد: عرض × ارتفاع × كثافة
export const SPLASH = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [420, 912, 3], [414, 896, 3], [414, 896, 2], [375, 812, 3], [375, 667, 2], [414, 736, 3], [820, 1180, 2], [834, 1194, 2], [1024, 1366, 2], [810, 1080, 2]];

export async function build({ out = 'docs', api = 'https://lpfyafgwszhkcoiwrnbe.supabase.co', key = 'sb_publishable_FjA3r5ARVSlGeHzy9PrEUA_aOcIrnjW', quiet, stamp = '' } = {}) {
  const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const r = await esbuild.build({
    entryPoints: { app: 'src/js/app.js', style: 'src/css/app.css' }, outdir: out, bundle: true, splitting: true, format: 'esm', target: ['es2021', 'safari15'], minify: true, metafile: true, charset: 'utf8', legalComments: 'none',
    entryNames: '[name]-[hash]', chunkNames: 'c-[hash]', assetNames: 'f-[hash]', loader: { '.woff2': 'file' }, define: { __API__: JSON.stringify(api), __KEY__: JSON.stringify(key) }
  });
  const outs = r.metafile.outputs, name = (f) => f.slice(out.length + 1), main = Object.keys(outs).find((f) => outs[f].entryPoint === 'src/js/app.js'), cssFile = Object.keys(outs).find((f) => f.endsWith('.css'));
  const eager = new Set(), walk = (f) => { for (const i of outs[f].imports) if (i.kind === 'import-statement' && !eager.has(i.path)) { eager.add(i.path); walk(i.path); } };
  walk(main);
  // التنسيق داخل الصفحة نفسها: طلب واحد يكفي لظهور صفحة الدخول
  const css = fs.readFileSync(cssFile, 'utf8').trim(); fs.rmSync(cssFile); delete outs[cssFile];
  const fonts = Object.keys(outs).filter((f) => f.endsWith('.woff2')), early = fonts.filter((f) => /cairo-var-arabic|tajawal-(400|500)-arabic/.test(Object.keys(outs[f].inputs)[0]));
  const preload = early.map((f) => `<link rel="preload" href="${name(f)}" as="font" type="font/woff2" crossorigin>`).concat([main, ...eager].map((f) => `<link rel="modulepreload" href="${name(f)}">`)).join('\n');
  fs.cpSync('src/static', out, { recursive: true }); fs.writeFileSync(`${out}/.nojekyll`, '');
  // مكتبات قراءة Excel وPDF: لا تُحمَّل إلا عند استخدامها
  fs.mkdirSync(`${out}/lib`); fs.copyFileSync('vendor/xlsx.full.min.js', `${out}/lib/xlsx.full.min.js`);
  for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) fs.copyFileSync('node_modules/pdfjs-dist/legacy/build/' + f, `${out}/lib/${f.replace('.mjs', '.js')}`);
  const head = await mini('src/head.js'), tail = await mini('src/tail.js');
  const splash = SPLASH.map(([w, h, d]) => `<link rel="apple-touch-startup-image" media="screen and (device-width:${w}px) and (device-height:${h}px) and (-webkit-device-pixel-ratio:${d}) and (orientation:portrait)" href="splash/${w * d}x${h * d}.png">`).join('\n');
  const set = { SCRIPTS: `${sha(head)} ${sha(tail)}`, STYLE: sha(css), CONNECT: `${api} ${api.replace(/^http/, 'ws')}`, API: api, HEAD: head, TAIL: tail, CSS: css, PRELOAD: preload, SPLASH: splash, LOGIN: await loginHtml(), JS: name(main) };
  const html = fs.readFileSync('src/index.html', 'utf8').replace(/\r\n/g, '\n').replace(/%([A-Z]+)%/g, (_, k) => { if (!(k in set)) throw new Error('%' + k + '%'); return set[k]; });
  fs.writeFileSync(`${out}/index.html`, html);
  const files = ['./', ...Object.keys(outs).map(name), 'manifest.webmanifest', 'icons/logo-256.png', 'icons/icon-192.png', 'icons/badge-72.png', 'icons/favicon-32.png'];
  const hash = crypto.createHash('sha256'); for (const f of files) hash.update(f).update(fs.readFileSync(`${out}/${f === './' ? 'index.html' : f}`)); hash.update(fs.readFileSync('src/sw.js'));
  await esbuild.build({ entryPoints: ['src/sw.js'], outfile: `${out}/sw.js`, minify: true, target: 'es2021', charset: 'utf8', define: { __FILES__: JSON.stringify(files), __BUILD__: JSON.stringify(version + '-' + hash.digest('hex').slice(0, 10) + stamp) } });
  if (!quiet) {
    const gz = (f) => zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length / 1024, kb = (n) => n.toFixed(1).padStart(7) + ' KB';
    console.log('index.html'.padEnd(26), kb(gz(`${out}/index.html`)), '← يكفي لظهور صفحة الدخول');
    for (const f of Object.keys(outs)) console.log(name(f).padEnd(26), kb(f.endsWith('.js') ? gz(f) : outs[f].bytes / 1024), f === main || eager.has(f) ? '← كود الفتح' : early.includes(f) ? '← خط الفتح' : (outs[f].entryPoint || Object.keys(outs[f].inputs).pop() || '').replace(/^.*[\\/]/, ''));
  }
}
if (import.meta.main ?? process.argv[1]?.endsWith('build.mjs')) await build();
