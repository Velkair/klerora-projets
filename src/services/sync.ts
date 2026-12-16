// Synchronisation du foyer : les modifications partent vers Supabase et reviennent sur l'autre téléphone.
// Principe : base locale d'abord (hors connexion), file d'attente d'envoi, curseur de réception, temps réel.
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';
import * as db from '../data/db';
import type { HistoryEntry, Project, Settings, Task } from '../data/types';

export type Kind = 'project' | 'task' | 'history' | 'shared';

export interface RemoteItem {
  kind: Kind;
  id: string;
  data: unknown;
  updated_at: string;
}

interface OutboxEntry extends RemoteItem {
  key: string;
}

export interface Household {
  id: string;
  code: string;
  name: string;
}

export interface Member {
  user_id: string;
  display_name: string;
  joined_at: string;
}

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'offline' | 'error';

export interface SyncState {
  configured: boolean;
  household: Household | null;
  status: SyncStatus;
  lastSync: string | null;
  pending: number;
  error: string | null;
  userId: string | null;
}

interface Meta {
  id: 'sync';
  household: Household | null;
  cursor: string | null;
  lastSync: string | null;
}

type ApplyRemote = (items: RemoteItem[]) => Promise<void>;
type CollectAll = () => RemoteItem[];

const PAGE = 500;

let client: SupabaseClient | null = null;
let channel: RealtimeChannel | null = null;
let applyRemote: ApplyRemote | null = null;
let collectAll: CollectAll | null = null;
let meta: Meta = { id: 'sync', household: null, cursor: null, lastSync: null };
let state: SyncState = {
  configured: !!(SUPABASE_URL && SUPABASE_ANON_KEY),
  household: null,
  status: 'off',
  lastSync: null,
  pending: 0,
  error: null,
  userId: null,
};
const listeners = new Set<(s: SyncState) => void>();
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pullTimer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
let started = false;
let listenersAdded = false;

function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}

export function getState() {
  return state;
}

export function subscribe(l: (s: SyncState) => void) {
  listeners.add(l);
  l(state);
  return () => {
    listeners.delete(l);
  };
}

function sb(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'loop01-auth' },
      realtime: { params: { eventsPerSecond: 5 } },
    });
  }
  return client;
}

async function saveMeta() {
  await db.putManyRaw('meta', [meta]);
}

/** Connexion anonyme : chaque téléphone a son identité, sans mot de passe. */
async function ensureAuth(): Promise<string> {
  const { data } = await sb().auth.getSession();
  if (data.session?.user) {
    set({ userId: data.session.user.id });
    return data.session.user.id;
  }
  const res = await sb().auth.signInAnonymously();
  if (res.error || !res.data.user) throw new Error(frenchError(res.error?.message));
  set({ userId: res.data.user.id });
  return res.data.user.id;
}

function frenchError(msg?: string): string {
  const m = (msg ?? '').toLowerCase();
  if (m.includes('invalid_code')) return "Ce code d'invitation n'existe pas. Vérifie-le.";
  if (m.includes('household_full')) return 'Ce foyer est complet.';
  if (m.includes('not_member')) return "Tu ne fais plus partie de ce foyer.";
  if (m.includes('anonymous') && m.includes('disabled')) return "La connexion n'est pas encore activée sur le serveur.";
  if (m.includes('fetch') || m.includes('network') || m.includes('failed')) return 'Pas de connexion Internet.';
  return msg ? `Erreur de synchronisation : ${msg}` : 'Erreur de synchronisation inconnue.';
}

// ---------- Conversion entre la base locale et le serveur ----------

function toItems(store: string, values: unknown[]): RemoteItem[] {
  switch (store) {
    case 'projects':
      return (values as Project[]).map((p) => ({ kind: 'project', id: p.id, data: p, updated_at: p.updatedAt }));
    case 'tasks':
      return (values as Task[]).map((t) => ({ kind: 'task', id: t.id, data: t, updated_at: t.updatedAt }));
    case 'history':
      return (values as HistoryEntry[]).map((h) => ({ kind: 'history', id: h.id, data: h, updated_at: h.at }));
    case 'settings':
      return (values as Settings[]).map((s) => ({
        kind: 'shared',
        id: 'categories',
        data: { projectCategories: s.projectCategories, taskCategories: s.taskCategories },
        updated_at: s.sharedUpdatedAt ?? new Date(0).toISOString(),
      }));
    default:
      return [];
  }
}

export function itemsFromLocal(projects: Project[], tasks: Task[], history: HistoryEntry[], settings: Settings): RemoteItem[] {
  return [...toItems('projects', projects), ...toItems('tasks', tasks), ...toItems('history', history), ...(settings.sharedUpdatedAt ? toItems('settings', [settings]) : [])];
}

// ---------- File d'attente ----------

async function enqueue(items: RemoteItem[]) {
  if (!meta.household || !items.length) return;
  const entries: OutboxEntry[] = items.map((i) => ({ ...i, key: `${i.kind}:${i.id}` }));
  await db.putManyRaw('outbox', entries);
  set({ pending: (await db.getAll('outbox')).length });
  schedulePush(600);
}

function schedulePush(ms = 600) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void syncNow(), ms);
}

function schedulePull(ms = 300) {
  if (pullTimer) clearTimeout(pullTimer);
  pullTimer = setTimeout(() => void syncNow(), ms);
}

// ---------- Cycle de synchronisation ----------

async function push() {
  const hh = meta.household!;
  const out = await db.getAll<OutboxEntry>('outbox');
  for (let i = 0; i < out.length; i += PAGE) {
    const batch = out.slice(i, i + PAGE);
    const payload = batch.map(({ kind, id, data, updated_at }) => ({ kind, id, data, updated_at }));
    const { error } = await sb().rpc('push_items', { p_household: hh.id, p_items: payload });
    if (error) throw new Error(frenchError(error.message));
    // On ne retire que les entrées qui n'ont pas été modifiées pendant l'envoi
    const now = await db.getAll<OutboxEntry>('outbox');
    const sent = new Map(batch.map((b) => [b.key, b.updated_at]));
    await db.removeMany('outbox', now.filter((e) => sent.get(e.key) === e.updated_at).map((e) => e.key));
  }
}

async function pull() {
  const hh = meta.household!;
  for (let guard = 0; guard < 200; guard++) {
    let q = sb()
      .from('items')
      .select('kind,id,data,updated_at,server_updated_at')
      .eq('household_id', hh.id)
      .order('server_updated_at', { ascending: true })
      .limit(PAGE);
    if (meta.cursor) q = q.gt('server_updated_at', meta.cursor);
    const { data, error } = await q;
    if (error) throw new Error(frenchError(error.message));
    if (!data?.length) break;
    await applyRemote?.(data as RemoteItem[]);
    meta.cursor = (data[data.length - 1] as { server_updated_at: string }).server_updated_at;
    await saveMeta();
    if (data.length < PAGE) break;
  }
}

export async function syncNow(): Promise<void> {
  if (!state.configured || !meta.household) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (!navigator.onLine) {
        set({ status: 'offline' });
        break;
      }
      set({ status: 'syncing', error: null });
      try {
        await ensureAuth();
        await push();
        await pull();
        meta.lastSync = new Date().toISOString();
        await saveMeta();
        set({ status: 'ok', lastSync: meta.lastSync, pending: (await db.getAll('outbox')).length });
        ensureRealtime();
      } catch (e) {
        const msg = (e as Error).message;
        set({ status: navigator.onLine ? 'error' : 'offline', error: msg, pending: (await db.getAll('outbox')).length });
        if (msg.includes('ne fais plus partie')) await forgetHousehold();
        break;
      }
    } while (again);
  })();
  try {
    await running;
  } finally {
    running = null;
  }
}

function ensureRealtime() {
  if (channel || !meta.household) return;
  const hid = meta.household.id;
  channel = sb()
    .channel(`items-${hid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `household_id=eq.${hid}` }, () => schedulePull(400))
    .subscribe((status) => {
      console.info('[sync] temps réel :', status);
      // Canal coupé (réseau, veille) : on le recrée au prochain cycle
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        stopRealtime();
      }
    });
}

function stopRealtime() {
  if (channel) {
    void sb().removeChannel(channel);
    channel = null;
  }
}

// ---------- Démarrage ----------

export async function start(apply: ApplyRemote, collect: CollectAll) {
  applyRemote = apply;
  collectAll = collect;
  if (started) return;
  started = true;
  const saved = await db.get<Meta>('meta', 'sync');
  if (saved) meta = saved;
  set({ household: meta.household, lastSync: meta.lastSync, pending: (await db.getAll('outbox')).length });

  db.onLocalWrite((store, values) => {
    void enqueue(toItems(store, values));
  });

  if (!state.configured || !meta.household) return;
  if (!listenersAdded) {
    listenersAdded = true;
    window.addEventListener('online', () => schedulePull(200));
    window.addEventListener('offline', () => set({ status: 'offline' }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') schedulePull(200);
    });
    // Filet de sécurité si le temps réel est coupé
    setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow();
    }, 20_000);
  }
  void syncNow();
}

async function attach(hh: Household) {
  meta = { id: 'sync', household: hh, cursor: null, lastSync: null };
  await saveMeta();
  set({ household: hh });
  // Tout ce qui existe déjà sur ce téléphone rejoint le foyer
  await enqueue(collectAll?.() ?? []);
  started = false;
  await start(applyRemote!, collectAll!);
  await syncNow();
}

export async function createHousehold(name: string, displayName: string) {
  await ensureAuth();
  const { data, error } = await sb().rpc('create_household', { p_name: name, p_display_name: displayName });
  if (error) throw new Error(frenchError(error.message));
  const r = data as { id: string; code: string };
  await attach({ id: r.id, code: r.code, name: name.trim() || 'Notre foyer' });
}

export async function joinHousehold(code: string, displayName: string) {
  await ensureAuth();
  const { data, error } = await sb().rpc('join_household', { p_code: code, p_display_name: displayName });
  if (error) throw new Error(frenchError(error.message));
  const r = data as { id: string; code: string; name: string };
  await attach({ id: r.id, code: r.code, name: r.name });
}

export async function members(): Promise<Member[]> {
  if (!meta.household) return [];
  const { data, error } = await sb().from('household_members').select('user_id,display_name,joined_at').eq('household_id', meta.household.id).order('joined_at');
  if (error) throw new Error(frenchError(error.message));
  return (data ?? []) as Member[];
}

async function forgetHousehold() {
  stopRealtime();
  meta = { id: 'sync', household: null, cursor: null, lastSync: null };
  await saveMeta();
  await db.clearStore('outbox');
  set({ household: null, status: 'off', pending: 0, lastSync: null });
}

/** Quitter le foyer : les données restent sur ce téléphone, mais ne sont plus partagées. */
export async function leaveHousehold() {
  const hh = meta.household;
  if (hh && navigator.onLine) await ensureAuth().catch(() => null);
  if (hh && state.userId) {
    await sb().from('household_members').delete().eq('household_id', hh.id).eq('user_id', state.userId);
  }
  await forgetHousehold();
}

/** Appelé quand l'utilisateur efface toutes ses données locales. */
export async function resetLocal() {
  await forgetHousehold();
}
