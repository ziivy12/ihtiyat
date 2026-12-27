// قراءة الجدول المدرسي من ملف أو نص منسوخ من Excel، والتحقق منه، ومقارنته بالحالي
import { DAYS, PERIODS, normName, parseCell, western } from './util.js';

const KEYS = [0, 1, 2, 3, 4].flatMap((d) => PERIODS.map((p) => `${d}-${p}`));
export const dayOf = (s) => {
  const n = normName(s).replace(/^يوم /, '').replace(/ئ/g, 'ي');
  const i = ['الاحد', 'الاثنين', 'الثلاثاء', 'الاربعاء', 'الخميس'].findIndex((d) => n === d || n === d.slice(2));
  return i >= 0 ? i : n === 'الاتنين' ? 1 : -1;
};
const ORDS = ['الاولي', 'الثانيه', 'الثالثه', 'الرابعه', 'الخامسه', 'السادسه', 'السابعه', 'الثامنه'];
const periodOf = (s) => {
  const n = normName(western(s)).replace(/^(الحصه|حصه|ح)\s*/, '');
  if (/^[1-8](\.0)?$/.test(n)) return +n[0];
  return ORDS.indexOf(n) + 1;
};
export const parseTsv = (text) => text.replace(/\r/g, '').split('\n').map((l) => l.split(l.includes('\t') ? '\t' : /[;,](?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim()));

// يبحث عن صف أرقام الحصص (1 إلى 8 مكررة خمس مرات)، ويأخذ اليوم من الصف الذي فوقه أو من الترتيب
export function findLayout(rows) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const row = rows[r], cols = [];
    for (let c = 0; c < row.length; c++) {
      const both = /^(.+?)[\s\-–_/]+(\S+)$/.exec(normName(western(row[c])));
      if (both && dayOf(both[1]) >= 0 && periodOf(both[2])) cols.push({ c, d: dayOf(both[1]), p: periodOf(both[2]) });
      else if (periodOf(row[c])) cols.push({ c, p: periodOf(row[c]) });
    }
    if (cols.length < 35) continue;
    let d = -1, prev = 99;
    // اتجاه العدّ: 8→1 يعني أن الأعمدة مكتوبة من اليسار إلى اليمين بترتيب معكوس
    const down = cols.filter((x, i) => i && x.p === cols[i - 1].p - 1).length > cols.length / 2;
    for (const x of down ? [...cols].reverse() : cols) {
      if (x.d !== undefined) continue;
      const above = r ? dayOf(rows[r - 1][x.c] || '') : -1;
      if (above >= 0) x.d = d = above;
      else { if (x.p <= prev) d++; x.d = d; }
      prev = x.p;
    }
    const good = cols.filter((x) => x.d >= 0 && x.d <= 4);
    if (new Set(good.map((x) => `${x.d}-${x.p}`)).size !== good.length || good.length < 35) continue;
    const head = (re) => { for (const h of [rows[r], rows[r - 1] || []]) { const i = h.findIndex((v, c) => !good.some((g) => g.c === c) && re.test(normName(v))); if (i >= 0) return i; } return -1; };
    const taken = new Set(good.map((x) => x.c));
    let name = head(/^(اسم المعلم|المعلم|الاسم|اسم|المعلمون)/);
    if (name < 0) {
      // بلا عنوان: العمود الذي فيه أكثر النصوص العربية المكونة من كلمتين
      const sc = new Map();
      for (const x of rows.slice(r + 1)) x.forEach((v, c) => { if (!taken.has(c) && /^[\u0600-\u06FF.]+(\s+[\u0600-\u06FF.]+)+$/.test(v)) sc.set(c, (sc.get(c) || 0) + 1); });
      name = [...sc].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    }
    if (name < 0) continue;
    return { row: r, cols: good, name, subject: head(/^(الماده|ماده|التخصص|المبحث)/), id: head(/^(رقم|الرقم|م|ت|#|الرمز|رمز المعلم)$/), total: head(/^(المجموع|النصاب|الاجمالي|عدد الحصص)/) };
  }
  return null;
}

export function toDraft(rows, fmt) {
  const L = findLayout(rows);
  if (!L) return null;
  const out = [];
  for (const row of rows.slice(L.row + 1)) {
    const name = String(row[L.name] || '').replace(/\s+/g, ' ').trim();
    const schedule = {};
    for (const { c, d, p } of L.cols) { const v = String(row[c] || '').trim(); if (v && v !== '-' && v !== '0') { const x = parseCell(v, fmt); schedule[`${d}-${p}`] = x.valid ? x.clean : v; } }
    if (!name && !Object.keys(schedule).length) continue;
    if (/^(المجموع|الاجمالي)/.test(normName(name))) continue;
    const id = L.id >= 0 ? String(row[L.id] || '').trim() : '', total = L.total >= 0 ? parseInt(western(row[L.total]), 10) : NaN;
    out.push({ name, subject: L.subject >= 0 ? String(row[L.subject] || '').trim() : '', schedule, sourceId: /^T\d+$/i.test(id) ? id.toUpperCase() : '', flagged: [], ...(Number.isFinite(total) ? { expectedWeekly: total } : {}) });
  }
  return out;
}

// ملاحظات تمنع التفعيل (errors) وأخرى للتنبيه فقط (warnings)
export function verify(rows, fmt) {
  const errors = [], warnings = [], names = new Map(), at = new Map();
  rows.forEach((r, i) => {
    const label = r.name || `الصف ${i + 1}`, n = normName(r.name);
    if (n.length < 3) errors.push({ i, text: `${label}: اسم المعلم ناقص` });
    if (names.has(n) && n) { const o = rows[names.get(n)]; if (!r.sourceId || !o.sourceId || r.sourceId === o.sourceId) errors.push({ i, text: `${label}: الاسم مكرر` }); } else names.set(n, i);
    let cnt = 0;
    for (const [k, v] of Object.entries(r.schedule || {})) {
      if (!v) continue;
      if (!KEYS.includes(k)) { errors.push({ i, k, text: `${label}: خانة خارج الجدول` }); continue; }
      const c = parseCell(v, fmt), [d, p] = k.split('-');
      cnt++;
      if (!c.valid || c.grade < 1 || c.grade > 12) { errors.push({ i, k, text: `${label}: قيمة غير مفهومة «${String(v).slice(0, 20)}» (${DAYS[d]}، ح${p})` }); continue; }
      const key = `${k}|${c.clean}`;
      if (at.has(key)) warnings.push({ i, k, text: `${c.clean} عند ${rows[at.get(key)].name} و${label} في الوقت نفسه (${DAYS[d]}، ح${p})` }); else at.set(key, i);
    }
    if (r.expectedWeekly !== undefined && r.expectedWeekly !== cnt) errors.push({ i, text: `${label}: مجموع الحصص ${cnt} والمكتوب في الملف ${r.expectedWeekly}` });
    if (r.flagged?.length) errors.push({ i, text: `${label}: خلايا تحتاج إلى مراجعة` });
    if (!cnt) warnings.push({ i, text: `${label}: بلا حصص` });
  });
  return { errors, warnings };
}

export function diff(rows, teachers) {
  const byId = new Map(teachers.filter((t) => t.sourceId).map((t) => [t.sourceId, t])), byName = new Map(teachers.map((t) => [normName(t.name), t]));
  const seen = new Set(), added = [], changed = [];
  for (const r of rows) {
    const t = (r.sourceId && byId.get(r.sourceId)) || byName.get(normName(r.name));
    if (!t) { added.push(r.name); continue; }
    seen.add(t.id);
    const n = KEYS.filter((k) => (r.schedule[k] || '') !== (t.schedule?.[k] || '')).length;
    if (n || normName(r.name) !== normName(t.name)) changed.push({ name: r.name, was: t.name, cells: n });
  }
  return { added, changed, removed: teachers.filter((t) => t.inTimetable && !seen.has(t.id)).map((t) => t.name) };
}

export const sheetOf = (rows) => ({
  name: 'الجدول المدرسي',
  head: [['الرقم', 'اسم المعلم', 'المادة', ...[0, 1, 2, 3, 4].flatMap((d) => PERIODS.map((p) => (p === 1 ? DAYS[d] : ''))), 'المجموع'], ['', '', '', ...KEYS.map((k) => +k[2]), '']],
  rows: rows.map((r) => [r.sourceId || '', r.name, r.subject || '', ...KEYS.map((k) => r.schedule?.[k] || ''), Object.values(r.schedule || {}).filter(Boolean).length]),
  widths: [8, 24, 18, ...KEYS.map(() => 5.5), 9],
  merges: ['A1:A2', 'B1:B2', 'C1:C2', 'D1:K1', 'L1:S1', 'T1:AA1', 'AB1:AI1', 'AJ1:AQ1', 'AR1:AR2']
});
