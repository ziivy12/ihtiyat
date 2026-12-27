// محرك التوزيع: من المتاح لكل حصة، ومن الأنسب لها، وتوزيع عادل لليوم كله
import { PERIODS, dow, parseCell } from './util.js';

export const lessonsOn = (t, d) => PERIODS.filter((p) => t.schedule?.[`${d}-${p}`]);
const live = (a) => a.status === 'active';

// صورة اليوم: الغائبون، الحصص، ومن يغطيها
export function dayBoard({ date, teachers, absences, assignments }) {
  const d = dow(date), byId = new Map(teachers.map((t) => [t.id, t]));
  const abs = absences.filter((a) => a.date === date), out = new Set(abs.map((a) => a.teacherId));
  const act = assignments.filter((a) => a.date === date && live(a));
  const cover = new Map(act.map((a) => [`${a.absentTeacherId}|${a.period}`, a]));
  const rows = abs.map((ab) => {
    const t = byId.get(ab.teacherId) || { id: ab.teacherId, name: ab.teacherName || '—', schedule: {} };
    // تكليف قائم على حصة تغيّر جدولها يبقى ظاهرًا حتى لا يضيع
    const cells = PERIODS.map((p) => {
      const a = cover.get(`${t.id}|${p}`), raw = t.schedule?.[`${d}-${p}`] || a?.cellRaw;
      if (!raw) return null;
      const state = !a ? 'open' : a.ack === 'declined' ? 'declined' : a.substituteTeacherId && out.has(a.substituteTeacherId) ? 'conflict' : a.ack === 'acknowledged' ? 'done' : 'wait';
      return { p, raw, a, state };
    });
    return { ab, t, cells };
  }).sort((x, y) => y.cells.filter(Boolean).length - x.cells.filter(Boolean).length || x.t.name.localeCompare(y.t.name, 'ar'));
  const all = rows.flatMap((r) => r.cells.filter(Boolean).map((c) => ({ ...c, t: r.t })));
  const n = (s) => all.filter((c) => c.state === s).length;
  return { date, d, rows, cells: all, out, total: all.length, open: n('open'), wait: n('wait'), done: n('done'), declined: n('declined'), conflict: n('conflict'), need: all.filter((c) => ['open', 'declined', 'conflict'].includes(c.state)) };
}

// حالة معلم في حصة محددة: متاح أم لا ولماذا
export function availability(t, { d, p, out, act, ignore }) {
  if (!t.active) return 'حسابه موقوف';
  if (!t.inTimetable) return 'خارج الجدول الحالي';
  if (out.has(t.id)) return 'غائب';
  const cell = t.schedule?.[`${d}-${p}`];
  if (cell) return `لديه حصة ${cell}`;
  if (act.some((a) => a.substituteTeacherId === t.id && a.period === p && a.id !== ignore)) return 'مكلّف باحتياط';
  return null;
}

// كلفة أقل = أنسب. الأولوية: عدل التوزيع، ثم راحة اليوم، ثم صلة المعلم بالصف أو المادة
export function score(t, { d, p, cell, absent, load, extra = [], fmt }) {
  const own = lessonsOn(t, d), subs = extra.filter((x) => x.t === t.id).map((x) => x.p);
  const busy = new Set([...own, ...subs]);
  const [w = 0, m = 0] = load[t.id] || [];
  const month = m + subs.length, week = w + subs.length;
  let run = 1;
  for (let i = p - 1; busy.has(i); i--) run++;
  for (let i = p + 1; busy.has(i); i++) run++;
  const sameSubject = !!t.subject && t.subject === absent?.subject;
  const c = parseCell(cell, fmt).clean;
  const knows = Object.values(t.schedule || {}).some((v) => parseCell(v, fmt).clean === c);
  const dayLoad = own.length + subs.length;
  const cost = month * 9 + week * 6 + subs.length * 14 + Math.max(0, dayLoad - 3) * 5 + (dayLoad >= 6 ? 25 : 0) + Math.max(0, run - 3) * 9
    + (t.weeklyPeriods || 0) * 0.45 - (sameSubject ? 7 : 0) - (knows ? 5 : 0) - (own.length ? 2 : 0) + (t.uid ? 0 : 12);
  return { cost, dayLoad, month, week, run, sameSubject, knows, own: own.length, subs: subs.length };
}

// رصيد الشهر القادم من الخادم يشمل تكليفات اليوم القائمة، فتُفصل عنه حتى لا تُحسب مرتين
export function splitLoad(act, load) {
  const extra = act.filter((a) => a.substituteTeacherId && a.ack !== 'declined').map((a) => ({ t: a.substituteTeacherId, p: a.period }));
  const base = { ...load };
  for (const { t } of extra) if (base[t]) base[t] = [Math.max(0, base[t][0] - 1), Math.max(0, base[t][1] - 1)];
  return { base, extra };
}

// planned: ما اختير في الخطة ولم يُرسل بعد [{ t, p }]
export function candidates(input) {
  const { base, extra } = splitLoad(input.act.filter((a) => a.id !== input.ignore), input.load), ctx = { ...input, load: base, extra: [...extra, ...(input.planned || [])] };
  const list = ctx.teachers.filter((t) => t.id !== ctx.absent?.id).map((t) => {
    const why = availability(t, ctx);
    return { t, why, s: why ? null : score(t, ctx) };
  });
  return {
    free: list.filter((x) => !x.why).sort((a, b) => a.s.cost - b.s.cost || a.t.name.localeCompare(b.t.name, 'ar')),
    busy: list.filter((x) => x.why && x.why !== 'خارج الجدول الحالي').sort((a, b) => a.t.name.localeCompare(b.t.name, 'ar'))
  };
}

// إسناد بأقل كلفة إجمالية داخل الحصة الواحدة (الخوارزمية المجرية)
export function hungarian(cost) {
  const n = cost.length, m = cost[0]?.length || 0;
  if (!n) return [];
  const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(m + 1).fill(Infinity), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) {
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}

// خطة لكل الحصص المطلوبة. needs: [{ p, raw, t (الغائب), a (تكليف سابق إن وُجد) }]
export function plan({ needs, teachers, d, out, act, load, fmt }) {
  const NONE = 1e6, { base, extra } = splitLoad(act, load);
  const refused = new Set(needs.filter((x) => x.a).map((x) => `${x.a.substituteTeacherId}|${x.p}`));
  const groups = PERIODS.map((p) => {
    const list = needs.filter((x) => x.p === p);
    const pool = teachers.filter((t) => !availability(t, { d, p, out, act }) && !refused.has(`${t.id}|${p}`));
    return { p, list, pool };
  }).filter((g) => g.list.length).sort((a, b) => a.pool.length - a.list.length - (b.pool.length - b.list.length));
  const result = [];
  for (const g of groups) {
    const cols = [...g.pool, ...g.list.map(() => null)];
    const cost = g.list.map((x) => cols.map((t) => (t ? score(t, { d, p: g.p, cell: x.raw, absent: x.t, load: base, extra, fmt }).cost + 100 : NONE)));
    hungarian(cost).forEach((j, i) => {
      const t = cols[j] || null;
      if (t) extra.push({ t: t.id, p: g.p });
      result.push({ ...g.list[i], sub: t });
    });
  }
  return result.sort((a, b) => a.p - b.p || a.t.name.localeCompare(b.t.name, 'ar'));
}
