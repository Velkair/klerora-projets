// Règles métier : progression, retards, récurrences, formats
import type { Project, Task, Recurrence } from '../data/types';
import { addDays, addMonths, todayStr } from './dates';

export const uid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const nowIso = () => new Date().toISOString();

export const alive = <T extends { deletedAt?: string | null }>(x: T) => !x.deletedAt;

/** Progression d'un projet : automatique (tâches pondérées) ou saisie à la main. */
export function projectProgress(p: Project, tasks: Task[]): number {
  if (p.status === 'termine') return 100;
  if (p.progressMode === 'manuel') return clamp(Math.round(p.manualProgress), 0, 100);
  const own = tasks.filter((t) => alive(t) && t.projectId === p.id);
  const total = own.reduce((s, t) => s + (t.weight || 1), 0);
  if (!total) return 0;
  const done = own.filter((t) => t.status === 'termine').reduce((s, t) => s + (t.weight || 1), 0);
  return Math.round((done / total) * 100);
}

export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export function isLate(t: Task, today = todayStr()): boolean {
  return t.status !== 'termine' && !!t.due && t.due < today;
}

export function nextDue(due: string, r: Recurrence): string {
  switch (r) {
    case 'quotidienne':
      return addDays(due, 1);
    case 'hebdomadaire':
      return addDays(due, 7);
    case 'mensuelle':
      return addMonths(due, 1);
    default:
      return due;
  }
}

/** Prochaine occurrence d'une tâche récurrente : jamais dans le passé. */
export function nextOccurrenceDate(t: Task): string {
  const today = todayStr();
  let d = nextDue(t.due ?? today, t.recurrence);
  let guard = 0;
  while (d < today && guard++ < 1000) d = nextDue(d, t.recurrence);
  return d;
}

const PRIO_ORDER = { haute: 0, normale: 1, basse: 2 } as const;

export function sortTasks(a: Task, b: Task): number {
  if ((a.status === 'termine') !== (b.status === 'termine')) return a.status === 'termine' ? 1 : -1;
  const ad = a.due ?? '9999-99-99';
  const bd = b.due ?? '9999-99-99';
  if (ad !== bd) return ad < bd ? -1 : 1;
  const at = a.time ?? '99:99';
  const bt = b.time ?? '99:99';
  if (at !== bt) return at < bt ? -1 : 1;
  return PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority];
}

export function formatEuros(cents?: number | null): string {
  if (cents == null) return '—';
  return (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
}

export function parseEuros(input: string): number | null {
  const clean = input.replace(/\s/g, '').replace('€', '').replace(',', '.');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

export function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Réduit une photo avant de l'enregistrer (≈ 300 Ko maximum). */
export function compressImage(file: File, maxSide = 1280, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * ratio);
      const h = Math.round(img.height * ratio);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Image illisible'));
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de lire cette image"));
    };
    img.src = url;
  });
}
