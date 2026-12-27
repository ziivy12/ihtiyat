import { cloneElement, toChildArray } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useRef, useState, useId } from 'preact/hooks';
import { X, Eye, EyeOff, Search, LoaderCircle, TriangleAlert, Check } from 'lucide-preact';
import { toasts, dismiss } from '../lib/store.js';
import { cls } from '../lib/util.js';

export function Btn({ kind = 'soft', icon: Icon, busy, children, class: c, wide, small, ...p }) {
  return <button type="button" class={cls('btn', kind, wide && 'wide', small && 'small', !children && 'only', c)} disabled={busy || p.disabled} aria-busy={busy || undefined} {...p}>
    {busy ? <LoaderCircle size={18} class="spin" aria-hidden="true" /> : Icon && <Icon size={small ? 16 : 18} aria-hidden="true" />}{children && <span>{children}</span>}
  </button>;
}

// زر ينفّذ عملية ويمنع الضغط المكرر حتى تنتهي
export function ActBtn({ onAct, ...p }) {
  const [busy, set] = useState(false), alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  return <Btn {...p} busy={busy} onClick={async () => { if (busy) return; set(true); try { await onAct(); } finally { if (alive.current) set(false); } }} />;
}

// ورقة سفلية على الجوال ونافذة على الكمبيوتر، ويغلقها زر الرجوع
const stack = [];
let skip = 0, sid = 0;
addEventListener('popstate', () => { if (skip) { skip--; return; } stack.at(-1)?.close(); });
export function Sheet({ title, sub, onClose, children, footer, size }) {
  const ref = useRef(), close = useRef(onClose), id = useId();
  close.current = onClose;
  useEffect(() => {
    const el = ref.current, me = { id: ++sid, close: () => close.current() }, back = document.activeElement;
    el.showModal();
    stack.push(me);
    history.pushState({ sheet: me.id }, '');
    return () => {
      stack.splice(stack.indexOf(me), 1);
      if (history.state?.sheet === me.id) { skip++; history.back(); }
      if (el.open) el.close();
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} class={cls('sheet', size)} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
    <div class="sheet-in">
      <header class="sheet-head"><div><h2 id={id}>{title}</h2>{sub && <p>{sub}</p>}</div><Btn kind="ghost" icon={X} aria-label="إغلاق" onClick={onClose} /></header>
      <div class="sheet-body">{children}</div>
      {footer && <footer class="sheet-foot">{footer}</footer>}
    </div>
  </dialog>;
}

const asking = signal(null);
// سؤال تأكيد: يعيد true، أو نص الحقل إن طُلب، أو null عند الإلغاء
export const ask = (o) => new Promise((done) => { asking.value = { ...o, done }; });
function Ask({ q }) {
  const [text, setText] = useState(q.value || ''), [err, setErr] = useState('');
  const end = (v) => { asking.value = null; q.done(v); };
  const yes = () => {
    if (q.input && q.min && text.trim().length < q.min) { setErr(q.need || 'اكتب السبب.'); return; }
    end(q.input ? text.trim() : true);
  };
  return <Sheet title={q.title} onClose={() => end(null)} size="ask" footer={<><Btn kind={q.danger ? 'danger' : 'primary'} onClick={yes}>{q.yes || 'تأكيد'}</Btn><Btn onClick={() => end(null)}>{q.no || 'رجوع'}</Btn></>}>
    {q.body && <p class="lead">{q.body}</p>}
    {q.picks && <div class="chips">{q.picks.map((x) => <button type="button" class={cls('chip', text === x && 'on')} onClick={() => { setText(x); setErr(''); }}>{x}</button>)}</div>}
    {q.input && <Field label={q.input} error={err}><textarea rows="2" maxLength={q.max || 300} value={text} onInput={(e) => { setText(e.currentTarget.value); setErr(''); }} /></Field>}
  </Sheet>;
}

export function Host() {
  return <>
    {asking.value && <Ask q={asking.value} key={asking.value} />}
    <Toasts />
  </>;
}
function Toasts() {
  const ref = useRef();
  // popover يبقي الرسائل فوق النوافذ المفتوحة
  useEffect(() => { const el = ref.current; if (!el?.showPopover) return; try { el.hidePopover(); } catch { /* مغلق */ } if (toasts.value.length) try { el.showPopover(); } catch { /* غير مدعوم */ } }, [toasts.value]);
  return <div class="toasts" ref={ref} popover="manual" role="status" aria-live="polite">
    {toasts.value.map((t) => <div key={t.id} class={cls('toast', t.tone)}>
      {t.tone === 'bad' || t.tone === 'warn' ? <TriangleAlert size={18} aria-hidden="true" /> : t.tone === 'good' && <Check size={18} aria-hidden="true" />}
      <span>{t.text}</span>
      {t.action && <button type="button" onClick={() => { dismiss(t.id); t.action.run(); }}>{t.action.label}</button>}
      {!t.action?.sticky && <button type="button" class="x" aria-label="إخفاء" onClick={() => dismiss(t.id)}><X size={16} /></button>}
    </div>)}
  </div>;
}

// التلميح والخطأ مرتبطان بالحقل عبر aria-describedby، فلا يختلطان باسمه عند قارئ الشاشة
export function Field({ label, hint, error, children, class: c }) {
  const id = useId(), note = error || hint, [first, ...rest] = toChildArray(children);
  return <div class={cls('field', error && 'has-err', c)}><label class="lbl" for={id}>{label}</label>
    {cloneElement(first, { id, 'aria-describedby': note ? id + 'n' : undefined, 'aria-invalid': error ? true : undefined })}{rest}
    {note && <span id={id + 'n'} class={error ? 'err' : 'hint'} role={error ? 'alert' : undefined}>{note}</span>}</div>;
}
export function Password({ value, onInput, ...p }) {
  const [show, set] = useState(false);
  return <span class="pw"><input type={show ? 'text' : 'password'} dir="ltr" value={value} onInput={onInput} autocapitalize="off" autocorrect="off" spellcheck={false} {...p} />
    <button type="button" onClick={() => set(!show)} aria-label={show ? 'إخفاء الرمز' : 'إظهار الرمز'} aria-pressed={show}>{show ? <EyeOff size={19} /> : <Eye size={19} />}</button></span>;
}
export function SearchBox({ value, onInput, placeholder, auto }) {
  const ref = useRef();
  useEffect(() => { if (auto && matchMedia('(hover: hover)').matches) ref.current.focus(); }, []);
  return <label class="search"><Search size={18} aria-hidden="true" /><input ref={ref} type="search" value={value} placeholder={placeholder} aria-label={placeholder} onInput={(e) => onInput(e.currentTarget.value)} enterkeyhint="search" /></label>;
}
export const Switch = ({ on, onChange, label, hint, disabled }) => <label class="switch"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.currentTarget.checked)} /></label>;
export const Seg = ({ value, onChange, items, label }) => <div class="seg" role="radiogroup" aria-label={label}>{items.map(([v, t, n]) => <button type="button" role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} onClick={() => onChange(v)}>{t}{n ? <i>{n}</i> : null}</button>)}</div>;
export const Empty = ({ icon: Icon, title, children, action }) => <div class="empty">{Icon && <Icon size={34} strokeWidth={1.5} aria-hidden="true" />}<h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
export const Skeleton = ({ rows = 4 }) => <div class="skel" aria-hidden="true">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>;
export const Tag = ({ tone, children, icon: Icon }) => <span class={cls('tag', tone)}>{Icon && <Icon size={13} aria-hidden="true" />}{children}</span>;
export function Page({ title, sub, actions, back, children, narrow }) {
  return <div class={cls('page', narrow && 'narrow')}><header class="page-head">{back && <a class="btn ghost only" href={back} aria-label="رجوع"><ChevronBack /></a>}<div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{actions && <div class="acts">{actions}</div>}</header>{children}</div>;
}
export const ChevronBack = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>;
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; (document.querySelector('dialog[open]') || document.body).append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}
