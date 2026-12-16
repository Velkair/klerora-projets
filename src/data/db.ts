// Base locale (IndexedDB) : les données restent sur l'iPhone et fonctionnent hors connexion.
import { openDB, type IDBPDatabase } from 'idb';
import type { HistoryEntry, Project, Settings, Task } from './types';
import { DEFAULT_SETTINGS } from './types';

const DB_NAME = 'loop01';
const DB_VERSION = 1;

type Stores = 'projects' | 'tasks' | 'history' | 'settings';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('tasks')) d.createObjectStore('tasks', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('history')) d.createObjectStore('history', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'id' });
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

export async function put(store: Stores, value: unknown) {
  const d = await db();
  await d.put(store, value);
}

export async function putMany(store: Stores, values: unknown[]) {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await Promise.all([...values.map((v) => tx.store.put(v)), tx.done]);
}

export async function remove(store: Stores, id: string) {
  const d = await db();
  await d.delete(store, id);
}

export async function clearAll() {
  const d = await db();
  await Promise.all((['projects', 'tasks', 'history', 'settings'] as Stores[]).map((s) => d.clear(s)));
}

/** Demande au navigateur de ne pas effacer les données en cas de manque de place. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {
    /* non bloquant */
  }
}
