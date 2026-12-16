// Outils de dates (format local, pas de décalage de fuseau)

export function todayStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

export function addMonths(s: string, n: number): string {
  const d = parseDay(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return todayStr(d);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseDay(a).getTime() - parseDay(b).getTime()) / 86400000);
}

/** Lundi de la semaine contenant la date. */
export function weekStart(s: string): string {
  const d = parseDay(s);
  const wd = (d.getDay() + 6) % 7;
  return addDays(s, -wd);
}

export function formatLong(d = new Date()): string {
  const txt = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

export function formatDue(s: string, time?: string | null): string {
  const t = todayStr();
  const n = diffDays(s, t);
  let label: string;
  if (n === 0) label = "Aujourd'hui";
  else if (n === 1) label = 'Demain';
  else if (n === -1) label = 'Hier';
  else if (n > 1 && n < 7) label = parseDay(s).toLocaleDateString('fr-FR', { weekday: 'long' });
  else label = parseDay(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  label = label.charAt(0).toUpperCase() + label.slice(1);
  return time ? `${label} · ${time}` : label;
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Bonne nuit';
  if (h < 18) return 'Bonjour';
  return 'Bonsoir';
}
