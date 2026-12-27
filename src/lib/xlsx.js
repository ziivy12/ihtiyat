// قراءة وكتابة ملفات Excel (xlsx) بلا مكتبات خارجية: الملف أرشيف ZIP بداخله XML
const te = new TextEncoder(), td = new TextDecoder();
const MAX = 40 * 1024 * 1024;

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = [];
  let n = 0;
  for (;;) {
    const { done, value } = await s.read();
    if (done) break;
    n += value.length;
    if (n > MAX) throw new Error('too big');
    out.push(value);
  }
  const all = new Uint8Array(n);
  let o = 0;
  for (const c of out) { all.set(c, o); o += c.length; }
  return all;
}

export async function unzip(buf) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const count = v.getUint16(e + 10, true), files = new Map();
  let p = v.getUint32(e + 16, true);
  for (let i = 0; i < count && i < 2000; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    const name = td.decode(b.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\//, '');
    files.set(name, async () => {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(start, start + size);
      return td.decode(method === 8 ? await inflate(raw) : raw);
    });
    p += 46 + nl + xl + cl;
  }
  return files;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m));
const attr = (s, n) => { const m = new RegExp(`(?:^|\\s)${n}="([^"]*)"`).exec(s); return m ? unesc(m[1]) : null; };
const texts = (s) => { let o = ''; for (const m of s.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?t>/g)) o += unesc(m[1]); return o; };
const colNum = (ref) => { let n = 0; for (const c of ref.replace(/\d/g, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const colRef = (n) => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// خلية مثل 1/6 يحوّلها Excel أحيانًا إلى تاريخ (1 يونيو)؛ نعيدها إلى أصلها
const serialToCell = (n) => { const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };

export async function readXlsx(buf) {
  const z = await unzip(buf), get = async (n) => (z.has(n) ? z.get(n)() : '');
  const wb = await get('xl/workbook.xml');
  if (!wb) throw new Error('not xlsx');
  const rels = new Map([...(await get('xl/_rels/workbook.xml.rels')).matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]));
  const styles = await get('xl/styles.xml');
  const custom = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s([^>]*)>/g)].map((m) => [+attr(m[1], 'numFmtId'), attr(m[1], 'formatCode') || '']));
  const xfs = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(styles)?.[0] || '';
  const isDate = [...xfs.matchAll(/<(?:\w+:)?xf\s([^>]*)>/g)].map((m) => { const id = +attr(m[1], 'numFmtId'); return (id >= 14 && id <= 17) || id === 22 || (custom.has(id) && /[dmy]/i.test(custom.get(id).replace(/"[^"]*"|\[[^\]]*\]/g, ''))); });
  const sheets = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)) {
    const target = rels.get(attr(m[1], 'r:id')) || '';
    const xml = await get(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    if (!xml) continue;
    const rows = [];
    let ri = 0;
    for (const r of xml.matchAll(/<(?:\w+:)?row(\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
      const at = +(attr(r[1] || '', 'r') || ri + 1) - 1;
      if (at > 5000) break;
      const row = (rows[at] = []);
      let ci = 0;
      for (const c of r[2].matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const a = c[1] || '', ref = attr(a, 'r'), col = ref ? colNum(ref) : ci, type = attr(a, 't'), inner = c[2] || '';
        ci = col + 1;
        if (col > 300) continue;
        const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([^<]*)<\/(?:\w+:)?v>/.exec(inner)?.[1];
        let val = type === 's' ? shared[+raw] ?? '' : type === 'inlineStr' ? texts(inner) : raw === undefined ? '' : unesc(raw);
        if (!type && val !== '' && isDate[+(attr(a, 's') || 0)] && +val > 0) val = serialToCell(+val);
        row[col] = String(val).trim();
      }
      ri = at + 1;
    }
    for (const mm of xml.matchAll(/<(?:\w+:)?mergeCell\s([^>]*)>/g)) {
      const [f, t] = (attr(mm[1], 'ref') || '').split(':');
      if (!t) continue;
      const r1 = +f.replace(/\D/g, '') - 1, r2 = +t.replace(/\D/g, '') - 1, c1 = colNum(f), c2 = colNum(t), val = rows[r1]?.[c1];
      if (!val || (r2 - r1 + 1) * (c2 - c1 + 1) > 400) continue;
      for (let i = r1; i <= r2; i++) for (let j = c1; j <= c2; j++) (rows[i] ||= [])[j] ||= val;
    }
    sheets.push({ name: attr(m[1], 'name') || '', rows: Array.from(rows, (r) => Array.from(r || [], (x) => x ?? '')) });
  }
  return sheets;
}

const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc = (b) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const [name, text] of files) {
    const n = te.encode(name), d = te.encode(text), h = new DataView(new ArrayBuffer(30)), c = crc(d);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    const e = new DataView(new ArrayBuffer(46));
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 0x21, true);
    e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, at, true);
    parts.push(h, n, d); dir.push(e, n); at += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), z = new DataView(new ArrayBuffer(22));
  z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, at, true);
  return new Blob([...parts, ...dir, z], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// sheets: [{ name, head: [صفوف العناوين], rows, widths, merges }]
export function writeXlsx(sheets) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/';
  const cell = (v, r, c, s) => {
    const ref = colRef(c) + (r + 1);
    if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${s}"/>`;
    return typeof v === 'number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const body = sheets.map((sh) => {
    const head = sh.head || [], rows = [...head, ...sh.rows];
    return X + `<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0">${head.length ? `<pane ySplit="${head.length}" topLeftCell="A${head.length + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews>`
      + `<cols>${(sh.widths || rows[0]?.map(() => 16) || [16]).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c, i < head.length ? 1 : 2)).join('')}</row>`).join('')}</sheetData>`
      + (sh.merges?.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '') + '</worksheet>';
  });
  return zip([
    ['[Content_Types].xml', X + `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', X + `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', X + `<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', X + `<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', X + `<styleSheet xmlns="${NS}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F3D3A"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFD0D7D4"/></left><right style="thin"><color rgb="FFD0D7D4"/></right><top style="thin"><color rgb="FFD0D7D4"/></top><bottom style="thin"><color rgb="FFD0D7D4"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="49" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>`],
    ...body.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, b])
  ]);
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
