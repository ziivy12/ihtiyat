// يبني الموقع إلى docs/ (GitHub Pages) أو .dev للتجربة المحلية: node build.mjs [--dev http://localhost:4720]
import * as esbuild from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';

export async function build({ out = 'docs', api = 'https://lpfyafgwszhkcoiwrnbe.supabase.co', key = 'sb_publishable_FjA3r5ARVSlGeHzy9PrEUA_aOcIrnjW', quiet, stamp = '' } = {}) {
  const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const r = await esbuild.build({
    entryPoints: { app: 'src/main.jsx' }, outdir: out, bundle: true, splitting: true, format: 'esm', target: ['es2022', 'safari16'], minify: true, metafile: true, charset: 'utf8', legalComments: 'none',
    jsx: 'automatic', jsxImportSource: 'preact', entryNames: '[name]-[hash]', chunkNames: 'c-[hash]', assetNames: 'f-[hash]', loader: { '.woff2': 'file' },
    define: { __API__: JSON.stringify(api), __KEY__: JSON.stringify(key), __VERSION__: JSON.stringify(version) }
  });
  const outs = r.metafile.outputs, name = (f) => f.slice(out.length + 1), main = Object.keys(outs).find((f) => outs[f].entryPoint === 'src/main.jsx');
  const eager = new Set(), walk = (f) => { for (const i of outs[f].imports) if (i.kind === 'import-statement' && !eager.has(i.path)) { eager.add(i.path); walk(i.path); } };
  walk(main);
  const fonts = Object.keys(outs).filter((f) => f.endsWith('.woff2'));
  const preload = [...eager].map((f) => `<link rel="modulepreload" href="${name(f)}">`).concat(fonts.map((f) => `<link rel="preload" href="${name(f)}" as="font" type="font/woff2" crossorigin>`)).join('\n');
  fs.cpSync('src/static', out, { recursive: true }); fs.writeFileSync(`${out}/.nojekyll`, '');
  const html = fs.readFileSync('src/index.html', 'utf8').replaceAll('%API%', api).replace('%CONNECT%', `${api} ${api.replace(/^http/, 'ws')}`).replace('%PRELOAD%', () => preload).replace('%CSS%', name(outs[main].cssBundle)).replace('%JS%', name(main));
  fs.writeFileSync(`${out}/index.html`, html);
  const files = ['./', ...Object.keys(outs).map(name), 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'badge.png'];
  const hash = crypto.createHash('sha256'); for (const f of files) hash.update(f).update(fs.readFileSync(`${out}/${f === './' ? 'index.html' : f}`)); hash.update(fs.readFileSync('src/sw.js'));
  await esbuild.build({ entryPoints: ['src/sw.js'], outfile: `${out}/sw.js`, minify: true, target: 'es2022', charset: 'utf8', define: { __FILES__: JSON.stringify(files), __BUILD__: JSON.stringify(version + '-' + hash.digest('hex').slice(0, 10) + stamp) } });
  if (!quiet) {
    const gz = (f) => zlib.gzipSync(fs.readFileSync(f), { level: 9 }).length, first = [main, outs[main].cssBundle, ...eager], sum = first.reduce((s, f) => s + gz(f), 0) + fonts.reduce((s, f) => s + fs.statSync(f).size, 0);
    for (const f of Object.keys(outs)) console.log(name(f).padEnd(26), (outs[f].bytes / 1024).toFixed(1).padStart(7) + ' KB', first.includes(f) ? '← الفتح الأول' : '');
    console.log(`الفتح الأول: ${(sum / 1024).toFixed(0)} KB مضغوطة`);
  }
}
if (import.meta.main ?? process.argv[1]?.endsWith('build.mjs')) await build();
