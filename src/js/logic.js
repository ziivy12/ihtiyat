/*
 * منطق مشترك بين الخادم والواجهة: قراءة خلايا الجدول، الأيام والحصص، حساب المعلمين المتاحين.
 * يُختبر بـ npm test
 */
var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
var PERIODS = 8;
var ORDINALS = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];
var GRADES = {
  1: 'الأول', 2: 'الثاني', 3: 'الثالث', 4: 'الرابع', 5: 'الخامس', 6: 'السادس',
  7: 'السابع', 8: 'الثامن', 9: 'التاسع', 10: 'العاشر', 11: 'الحادي عشر', 12: 'الثاني عشر'
};
var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

var collator = new Intl.Collator('ar');
function byName(a, b) { return collator.compare(String(a.name), String(b.name)); }

function toWesternDigits(s) {
  return String(s == null ? '' : s)
    .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
}

/** مفتاح خانة الجدول: يوم (0=الأحد … 4=الخميس) وحصة (1…8). */
function slotKey(day, period) { return day + '-' + period; }

/**
 * قراءة خلية مثل "2/7".
 * format = 'section/grade' (الافتراضي: الشعبة/الصف) أو 'grade/section'.
 * ترجع null للخلية الفارغة، و {valid:false} لخلية غير مفهومة.
 */
function parseCell(raw, format) {
  var s = toWesternDigits(raw).replace(/\s+/g, '').replace(/[\\|\-]/g, '/');
  if (!s) return null;
  var m = s.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return { raw: String(raw).trim(), valid: false };
  var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
  var grade = format === 'grade/section' ? a : b;
  var section = format === 'grade/section' ? b : a;
  return { raw: s, valid: true, grade: grade, section: section };
}

function gradeName(g) { return GRADES[g] || String(g); }
function classLabel(cell) {
  if (!cell) return '';
  if (!cell.valid) return cell.raw;
  return gradeName(cell.grade) + ' / ' + cell.section;
}
function periodName(p) { return ORDINALS[p - 1] || String(p); }

/** "2026-10-25" → رقم اليوم في الأسبوع الدراسي (0…4) أو -1 للجمعة والسبت. */
function schoolDayIndex(dateStr) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return -1;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return -1;
  var wd = d.getUTCDay(); // 0 الأحد
  return wd <= 4 ? wd : -1;
}

function formatDateAr(dateStr) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return dateStr || '';
  return (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1];
}

/** "08:55" → "8:55 ص"، "13:00" → "1:00 م" */
function formatTimeAr(hhmm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return '';
  var h = +m[1];
  var h12 = h % 12 === 0 ? 12 : h % 12;
  return h12 + ':' + m[2] + ' ' + (h < 12 ? 'ص' : 'م');
}

function formatRangeAr(start, end) {
  if (!start || !end) return 'لم يُحدَّد الوقت';
  return formatTimeAr(start) + ' – ' + formatTimeAr(end);
}

function toMinutes(hhmm) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? (+m[1]) * 60 + (+m[2]) : null;
}

/** الجدول الزمني الرسمي 2026/2027 (توقيت مسقط) */
var OFFICIAL_BELL = {
  assembly: { start: '07:10', end: '07:25' },
  periods: [
    { start: '07:25', end: '08:05' }, { start: '08:10', end: '08:50' },
    { start: '08:55', end: '09:35' }, { start: '09:40', end: '10:20' },
    { start: '10:45', end: '11:25' }, { start: '11:30', end: '12:10' },
    { start: '12:15', end: '12:55' }, { start: '13:00', end: '13:40' }
  ],
  recess: { start: '10:20', end: '10:45' }
};

/** التوقيت الشتوي: اليوم كله متأخر عشر دقائق */
var WINTER_BELL = {
  assembly: { start: '07:20', end: '07:35' },
  periods: [
    { start: '07:35', end: '08:15' }, { start: '08:20', end: '09:00' },
    { start: '09:05', end: '09:45' }, { start: '09:50', end: '10:30' },
    { start: '10:55', end: '11:35' }, { start: '11:40', end: '12:20' },
    { start: '12:25', end: '13:05' }, { start: '13:10', end: '13:50' }
  ],
  recess: { start: '10:30', end: '10:55' }
};

/**
 * التحقق من أوقات اليوم الدراسي: ثماني حصص، تصاعدية، بلا تداخل.
 * ترجع {errors:[], warnings:[]}
 */
function validateBell(b) {
  var errors = [], warnings = [];
  var items = [];
  var ps = (b && b.periods) || [];
  if (ps.length !== PERIODS) errors.push('يجب تحديد ' + PERIODS + ' حصص.');
  ps.forEach(function (p, i) {
    var s = toMinutes(p && p.start), e = toMinutes(p && p.end);
    var label = 'الحصة ' + periodName(i + 1);
    if (s == null || e == null) { errors.push(label + ': الوقت غير مكتمل.'); return; }
    if (e <= s) { errors.push(label + ': النهاية يجب أن تكون بعد البداية.'); return; }
    if (e - s !== 40) warnings.push(label + ': مدتها ' + (e - s) + ' دقيقة وليست 40.');
    items.push({ label: label, s: s, e: e });
  });
  [['assembly', 'الطابور', 15], ['recess', 'الفسحة', 25]].forEach(function (x) {
    var v = b && b[x[0]];
    if (!v || !v.start) return;
    var s = toMinutes(v.start), e = toMinutes(v.end);
    if (s == null || e == null || e <= s) { errors.push(x[1] + ': الوقت غير صحيح.'); return; }
    if (e - s !== x[2]) warnings.push(x[1] + ': مدته ' + (e - s) + ' دقيقة وليست ' + x[2] + '.');
    items.push({ label: x[1], s: s, e: e });
  });
  for (var i = 1; i < ps.length; i++) {
    var a = toMinutes(ps[i - 1] && ps[i - 1].start), c = toMinutes(ps[i] && ps[i].start);
    if (a != null && c != null && c <= a) errors.push('الحصة ' + periodName(i + 1) + ' يجب أن تبدأ بعد الحصة ' + periodName(i) + '.');
  }
  items.sort(function (x, y) { return x.s - y.s; });
  for (var j = 1; j < items.length; j++) {
    if (items[j].s < items[j - 1].e) errors.push(items[j - 1].label + ' تتداخل مع ' + items[j].label + '.');
  }
  return { errors: errors, warnings: warnings };
}

/** تاريخ اليوم بتوقيت مسقط بصيغة YYYY-MM-DD. */
function todayMuscat(now) {
  var t = (now ? now.getTime() : Date.now()) + 4 * 3600 * 1000;
  return new Date(t).toISOString().slice(0, 10);
}

/** لحظة بداية الحصة (ms) بتوقيت مسقط، أو null. */
function lessonStartMs(dateStr, start) {
  if (!dateStr || !start) return null;
  var p = String(start).split(':');
  var d = dateStr.split('-');
  return Date.UTC(+d[0], +d[1] - 1, +d[2], +p[0], +p[1]) - 4 * 3600 * 1000;
}

/** حالة تأكيد الاطلاع المعروضة: acknowledged | pending | overdue | cancelled */
function ackState(a, nowMs) {
  if (!a) return 'pending';
  if (a.status && a.status !== 'active') return 'cancelled';
  if (a.ack === 'acknowledged') return 'acknowledged';
  if (a.ack === 'declined') return 'declined';
  var st = lessonStartMs(a.date, a.start);
  var now = nowMs == null ? Date.now() : nowMs;
  if (st != null && now > st) return 'overdue';
  if (st == null && a.date && a.date < todayMuscat(new Date(now))) return 'overdue';
  return 'pending';
}

/**
 * من المتاح لحصة معيّنة؟
 * teachers: [{id, name, active, schedule:{'d-p':raw}, subTotal}]
 * ctx: {day, period, absentIds:Set|Array, busyIds:Set|Array (لديهم احتياط بالحصة نفسها)}
 * ترجع {available:[...مرتبة حسب العبء], unavailable:[{teacher, reason}]}
 */
function availability(teachers, ctx) {
  var absent = toSet(ctx.absentIds), busy = toSet(ctx.busyIds);
  var key = slotKey(ctx.day, ctx.period);
  var available = [], unavailable = [];
  (teachers || []).forEach(function (t) {
    var reason = null;
    if (t.active === false) reason = 'حساب موقوف';
    else if (t.inTimetable === false) reason = 'غير موجود في الجدول الحالي';
    else if (absent.has(t.id)) reason = 'غائب';
    else if (t.schedule && t.schedule[key]) reason = 'لديه حصة ' + String(t.schedule[key]);
    else if (busy.has(t.id)) reason = 'مكلّف باحتياط في هذه الحصة';
    if (reason) unavailable.push({ teacher: t, reason: reason });
    else available.push(t);
  });
  available.sort(function (a, b) {
    var d = fairScore(a) - fairScore(b);
    if (d !== 0) return d;
    var la = weeklyLoad(a), lb = weeklyLoad(b);
    if (la !== lb) return la - lb;
    return byName(a, b);
  });
  return { available: available, unavailable: unavailable };
}

/**
 * مؤشر العبء العادل: حصص الاحتياط التي غطّاها + نصابه الأسبوعي مقسومًا على 8.
 * مثال: معلم نصابه 24 حصة يُحسب كأنه غطّى 3 حصص احتياط إضافية، فيتحمّل الأخف نصابًا احتياطًا أكثر بقليل.
 */
function fairScore(t) { return (t.subTotal || 0) + weeklyLoad(t) / PERIODS; }

/** عدد حصص المعلم في يوم معيّن حسب الجدول. */
function lessonsOnDay(t, day) {
  var n = 0;
  if (t && t.schedule) for (var p = 1; p <= PERIODS; p++) if (t.schedule[slotKey(day, p)]) n++;
  return n;
}

/**
 * التوزيع التلقائي لحصص معلم غائب في يوم واحد. لا يحفظ شيئًا: يقترح فقط، والمسؤول يراجع ويؤكد.
 * ctx: {day, absentIds, busyByPeriod: {حصة: [معرفات المكلّفين فيها]}, dayExtra: {معرف: احتياط مسجل له في اليوم}, maxPerDay}
 * القواعد بالترتيب:
 *  1) المرشح فارغ في الحصة، غير غائب، غير موقوف، وغير مكلّف بالحصة نفسها.
 *  2) لا يتجاوز يومه maxPerDay حصة (حصصه + احتياطه)، إلا إن لم يوجد غيره.
 *  3) الأقل في مؤشر العبء العادل (مع ما اختير له في هذه الجولة).
 *  4) ثم الأخف في ذلك اليوم، ثم الأقل نصابًا، ثم من يملك حسابًا (ليصله الإشعار).
 * تُوزَّع الحصص الأقل مرشحين أولًا حتى لا تبقى حصة بلا تغطية.
 */
function autoAssign(teachers, periods, ctx) {
  var maxPerDay = ctx.maxPerDay || 6;
  var extra = {}, dayExtra = ctx.dayExtra || {};
  var picks = {}, unfilled = [];
  var dayLoad = function (t) { return lessonsOnDay(t, ctx.day) + (dayExtra[t.id] || 0) + (extra[t.id] || 0); };
  var score = function (t) { return fairScore(t) + (extra[t.id] || 0); };
  var opts = (periods || []).map(function (p) {
    var busy = (ctx.busyByPeriod && ctx.busyByPeriod[p]) || [];
    return { p: p, av: availability(teachers, { day: ctx.day, period: p, absentIds: ctx.absentIds, busyIds: busy }).available };
  }).sort(function (a, b) { return a.av.length - b.av.length || a.p - b.p; });
  opts.forEach(function (o) {
    var pool = o.av.filter(function (t) { return dayLoad(t) < maxPerDay; });
    if (!pool.length) pool = o.av;
    if (!pool.length) { unfilled.push(o.p); return; }
    pool = pool.slice().sort(function (a, b) {
      var d = score(a) - score(b); if (d !== 0) return d;
      d = dayLoad(a) - dayLoad(b); if (d !== 0) return d;
      d = weeklyLoad(a) - weeklyLoad(b); if (d !== 0) return d;
      d = (a.uid ? 0 : 1) - (b.uid ? 0 : 1); if (d !== 0) return d;
      return byName(a, b);
    });
    picks[o.p] = pool[0].id;
    extra[pool[0].id] = (extra[pool[0].id] || 0) + 1;
  });
  return { picks: picks, unfilled: unfilled.sort(function (a, b) { return a - b; }) };
}

function weeklyLoad(t) {
  if (!t || !t.schedule) return 0;
  var n = 0;
  for (var k in t.schedule) if (t.schedule[k]) n++;
  return n;
}

function toSet(x) {
  if (!x) return new Set();
  if (x instanceof Set) return x;
  return new Set(x);
}

/** اسم العرض: يضيف المادة عند تكرار الاسم */
function withLabels(teachers) {
  var c = {};
  (teachers || []).forEach(function (t) { var k = normalizeName(t.name); c[k] = (c[k] || 0) + 1; });
  return (teachers || []).map(function (t) {
    t.label = c[normalizeName(t.name)] > 1 ? t.name + ' (' + (t.subject || t.sourceId || t.id) + ')' : t.name;
    return t;
  });
}

/** تطبيع الاسم العربي للمطابقة (همزات، تاء مربوطة، ياء، مسافات). */
function normalizeName(n) {
  return String(n || '')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * التحقق من مسودة جدول: [{name, subject, schedule:{'d-p':raw}}]
 * ترجع قائمة ملاحظات {level:'error'|'warning', teacher, slot, message}
 */
function verifyTimetable(rows, format) {
  var issues = [];
  var seen = {};
  var classAt = {}; // 'd-p-grade/section' → teacher
  (rows || []).forEach(function (r, i) {
    var label = r.name || ('صف رقم ' + (i + 1));
    if (!r.name || !String(r.name).trim()) issues.push({ level: 'error', teacher: label, message: 'اسم المعلم فارغ' });
    var nk = normalizeName(r.name);
    if (nk && seen[nk] != null) {
      var other = rows[seen[nk]];
      if (r.sourceId && other.sourceId && r.sourceId !== other.sourceId) {
        issues.push({ level: 'warning', teacher: label, message: 'الاسم مكرر لمعلمَين مختلفين (' + other.sourceId + ' و ' + r.sourceId + ')، يُميَّزان بالمادة والمعرّف' });
      } else issues.push({ level: 'error', teacher: label, message: 'اسم مكرر مع الصف رقم ' + (seen[nk] + 1) });
    } else if (nk) seen[nk] = i;
    if (r.flagged && r.flagged.length) {
      r.flagged.forEach(function (k) {
        issues.push({ level: 'error', teacher: label, slot: k, message: 'خلية تحتاج تحققًا يدويًا' });
      });
    }
    if (r.nameUncertain) issues.push({ level: 'error', teacher: label, message: 'قراءة الاسم غير مؤكدة، راجعه' });
    var count = 0;
    Object.keys(r.schedule || {}).forEach(function (k) {
      var raw = r.schedule[k];
      if (!raw) return;
      var parts = k.split('-');
      var d = +parts[0], p = +parts[1];
      if (!(d >= 0 && d <= 4) || !(p >= 1 && p <= PERIODS)) {
        issues.push({ level: 'error', teacher: label, slot: k, message: 'يوم أو حصة خارج النطاق' });
        return;
      }
      count++;
      var c = parseCell(raw, format);
      if (!c || !c.valid) {
        issues.push({ level: 'error', teacher: label, slot: k, message: 'قيمة غير مفهومة: ' + raw });
        return;
      }
      var ck = k + '-' + c.grade + '/' + c.section;
      if (classAt[ck] && classAt[ck] !== label) {
        issues.push({ level: 'warning', teacher: label, slot: k, message: 'الصف ' + classLabel(c) + ' مسجل أيضًا مع ' + classAt[ck] + ' في نفس الحصة' });
      } else classAt[ck] = label;
    });
    if (count === 0) issues.push({ level: 'warning', teacher: label, message: 'لا توجد حصص لهذا المعلم' });
    if (r.expectedWeekly != null && +r.expectedWeekly !== count) issues.push({ level: 'error', teacher: label, message: 'عدد الحصص ' + count + ' لا يطابق العدد المصرّح ' + r.expectedWeekly });
  });
  return issues;
}

var api = {
  DAYS: DAYS, PERIODS: PERIODS, MONTHS: MONTHS,
  slotKey: slotKey, parseCell: parseCell, gradeName: gradeName, classLabel: classLabel,
  periodName: periodName, schoolDayIndex: schoolDayIndex, formatDateAr: formatDateAr,
  formatTimeAr: formatTimeAr, formatRangeAr: formatRangeAr, toMinutes: toMinutes,
  OFFICIAL_BELL: OFFICIAL_BELL, WINTER_BELL: WINTER_BELL, validateBell: validateBell, withLabels: withLabels, todayMuscat: todayMuscat,
  lessonStartMs: lessonStartMs, ackState: ackState, availability: availability,
  weeklyLoad: weeklyLoad, fairScore: fairScore, lessonsOnDay: lessonsOnDay, autoAssign: autoAssign, normalizeName: normalizeName, verifyTimetable: verifyTimetable,
  toWesternDigits: toWesternDigits
};
export default api;