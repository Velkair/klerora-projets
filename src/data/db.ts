// Base locale (IndexedDB) : les données restent sur l'iPhone et fonctionnent hors connexion.
import { openDB, type IDBPDatabase } from 'idb';
import type { HistoryEntry, Project, Settings, Task } from './types';
import { DEFAULT_SETTINGS } from './types';

const DB_NAME = 'loop01';
const DB_VERSION = 2;

type Stores = 'projects' | 'tasks' | 'history' | 'settings' | 'outbox' | 'meta';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('tasks')) d.createObjectStore('tasks', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('history')) d.createObjectStore('history', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'key' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}

export async function loadAll() {
  const d = await db();
  const [projects, tasks, history, settings] = await Promise.all([
    d.getAll('projects') as Promise<Project[]>,
    d.getAll('tasks') as Promise<Task[]>,
    d.getAll('history') as Promise<HistoryEntry[]>,
    d.get('settings', 'settings') as Promise<Settings | undefined>,
  ]);
  return {
    projects,
    tasks,
    history,
    settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}) } as Settings,
  };
}

type WriteHook = (store: Stores, values: unknown[]) => void;
let writeHook: WriteHook | null = null;
/** La synchronisation s'abonne ici pour envoyer chaque modification locale. */
export function onLocalWrite(hook: WriteHook | null) {
  writeHook = hook;
}

/** Écriture locale faite par l'utilisateur (sera synchronisée). */
export async function put(store: Stores, value: unknown) {
  const d = await db();
  await d.put(store, value);
  writeHook?.(store, [value]);
}

export async function putMany(store: Stores, values: unknown[]) {
  if (!values.length) return;
  await putManyRaw(store, values);
  writeHook?.(store, values);
}

/** Écriture sans synchronisation (données reçues de l'autre appareil, file d'attente…). */
export async function putManyRaw(store: Stores, values: unknown[]) {
  if (!values.length) return;
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await Promise.all([...values.map((v) => tx.store.put(v)), tx.done]);
}

export async function getAll<T>(store: Stores): Promise<T[]> {
  const d = await db();
  return d.getAll(store) as Promise<T[]>;
}

export async function get<T>(store: Stores, key: string): Promise<T | undefined> {
  const d = await db();
  return d.get(store, key) as Promise<T | undefined>;
}

export async function removeMany(store: Stores, keys: string[]) {
  if (!keys.length) return;
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await Promise.all([...keys.map((k) => tx.store.delete(k)), tx.done]);
}

export async function clearStore(store: Stores) {
  const d = await db();
  await d.clear(store);
}

export async function remove(store: Stores, id: string) {
  const d = await db();
  await d.delete(store, id);
}

export async function clearAll() {
  const d = await db();
  await Promise.all((['projects', 'tasks', 'history', 'settings', 'outbox', 'meta'] as Stores[]).map((s) => d.clear(s)));
}

/** Demande au navigateur de ne pas effacer les données en cas de manque de place. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {
    /* non bloquant */
  }
}
