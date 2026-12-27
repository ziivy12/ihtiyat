import { signal } from '@preact/signals';
const get = () => { try { return localStorage.getItem('zbm.theme') || 'auto'; } catch { return 'auto'; } };
export const theme = signal(get());
export function applyTheme(v) {
  if (v) { theme.value = v; try { localStorage.setItem('zbm.theme', v); } catch { /* لا يؤثر */ } }
  if (theme.value === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme.value;
}
