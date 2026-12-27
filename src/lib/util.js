// أدوات التاريخ والوقت والنصوص. كل الأوقات بتوقيت مسقط مهما كان ضبط الجهاز.
export const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const ORD = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة'];
const GRADES = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];
export const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];
export const KINDS = { sick: 'إجازة مرضية', personal: 'ظرف خاص', official: 'مهمة رسمية', other: 'أخرى' };
export const REQ_STATUS = { pending: 'بانتظار القرار', approved: 'معتمد', rejected: 'لم يُعتمد', cancelled: 'مسحوب' };
export const ACK = { pending: 'بانتظار التأكيد', acknowledged: 'مؤكد', declined: 'معتذر' };
export const STATUS = { active: 'قائم', cancelled: 'ملغى', reassigned: 'أُسند لغيره' };

const muscat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function parts(d = new Date()) {
  const p = Object.fromEntries(muscat.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
export const today = () => parts().date;
const utc = (s) => new Date(s + 'T00:00:00Z');
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(+utc(s)) && utc(s).toISOString().slice(0, 10) === s;
export const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dow = (s) => utc(s).getUTCDay();
export const isSchoolDay = (s) => dow(s) <= 4;
export const weekStart = (s) => addDays(s, -dow(s));
export const weekDays = (s) => [0, 1, 2, 3, 4].map((i) => addDays(weekStart(s), i));
// أقرب يوم دراسي: اليوم نفسه، وإلا فالأحد القادم
export const schoolDayFrom = (s) => { while (!isSchoolDay(s)) s = addDays(s, 1); return s; };
export const stepSchoolDay = (s, dir) => { do s = addDays(s, dir); while (!isSchoolDay(s)); return s; };
export const dateAr = (s, opt = {}) => {
  if (!isDate(s)) return s || '';
  const d = utc(s), y = d.getUTCFullYear();
  return `${opt.day === false ? '' : DAYS[d.getUTCDay()] + ' '}${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${opt.year ? ' ' + y : ''}`.trim();
};
export const relDay = (s) => {
  const t = today();
  return s === t ? 'اليوم' : s === addDays(t, 1) ? 'غدًا' : s === addDays(t, -1) ? 'أمس' : dateAr(s);
};
export const mins = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
export const timeAr = (t, mark = true) => {
  const m = typeof t === 'number' ? t : mins(t);
  if (m === null) return '';
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${mark ? (h < 12 ? ' ص' : ' م') : ''}`;
};
export const rangeAr = (a, b) => (a && b ? `${timeAr(a, false)} – ${timeAr(b)}` : 'لم يُحدَّد الوقت');
export const stampAr = (iso) => { if (!iso) return ''; const p = parts(new Date(iso)); return `${relDay(p.date)}، ${timeAr(p.min)}`; };
export const agoAr = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (m < 1) return 'الآن';
  if (m < 60) return 'قبل ' + count(m, 'دقيقة', 'دقيقتين', 'دقائق');
  if (m < 1440) return 'قبل ' + count(Math.round(m / 60), 'ساعة', 'ساعتين', 'ساعات');
  return stampAr(iso);
};

// العدد والمعدود: حصة واحدة، حصتان، 3 حصص، 11 حصة
export function count(n, one, two, few, many = one, acc) {
  if (n === 0) return `لا ${few}`;
  if (n === 1) return one;
  if (n === 2) return two;
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? few : r >= 11 ? acc || many : one}`;
}
export const nLessons = (n) => (n === 0 ? 'لا حصص' : n === 1 ? 'حصة واحدة' : count(n, 'حصة', 'حصتان', 'حصص'));
export const nLessonsAcc = (n) => (n === 1 ? 'حصة واحدة' : count(n, 'حصة', 'حصتين', 'حصص'));
export const nTeachers = (n) => (n === 0 ? 'لا أحد' : n === 1 ? 'معلم واحد' : count(n, 'معلم', 'معلمان', 'معلمين', 'معلم', 'معلمًا'));
export const nTeachersAcc = (n) => (n === 1 ? 'معلم واحد' : count(n, 'معلم', 'معلمَين', 'معلمين', 'معلم', 'معلمًا'));

export const western = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
export const normName = (s) => String(s ?? '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
export const matches = (q, ...texts) => { const n = normName(western(q)).toLowerCase(); return !n || texts.some((t) => normName(western(t)).toLowerCase().includes(n)); };

// خلية الجدول: 1/6 = الشعبة 1 من الصف السادس (أو العكس حسب إعداد المدرسة)
export function parseCell(raw, fmt = 'section/grade') {
  const clean = western(raw).replace(/\s+/g, '').replace(/[\\|\-]/g, '/');
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(clean);
  if (!m) return { valid: false, clean };
  const [grade, section] = fmt === 'grade/section' ? [+m[1], +m[2]] : [+m[2], +m[1]];
  return { valid: true, clean, grade, section };
}
export const classLabel = (raw, fmt) => { const c = parseCell(raw, fmt); return c.valid ? `${GRADES[c.grade] || c.grade} / ${c.section}` : raw || ''; };
export const firstTwo = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).join(' ');
export const cls = (...a) => a.filter(Boolean).join(' ');
