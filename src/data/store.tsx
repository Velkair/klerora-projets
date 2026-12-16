// État de l'application : chargé depuis la base locale, chaque modification y est écrite immédiatement.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as db from './db';
import type { HistoryEntry, Project, Settings, Task } from './types';
import { DEFAULT_SETTINGS, PROJECT_STATUS_LABEL } from './types';
import { alive, nextOccurrenceDate, nowIso, uid } from '../services/logic';
import { formatEuros } from '../services/logic';
import { addDays, todayStr } from '../services/dates';
import * as sync from '../services/sync';
import type { RemoteItem } from '../services/sync';

export interface Toast {
  id: string;
  text: string;
  actionLabel?: string;
  action?: () => void;
  tone?: 'info' | 'error';
}

interface StoreValue {
  ready: boolean;
  error: string | null;
  projects: Project[];
  tasks: Task[];
  history: HistoryEntry[];
  settings: Settings;
  saveProject: (p: Project) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  saveTask: (t: Task) => Promise<void>;
  toggleTask: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  postponeTask: (id: string, days: number) => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  exportData: () => string;
  importData: (json: string) => Promise<void>;
  resetAll: () => Promise<void>;
  toasts: Toast[];
  toast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const Ctx = createContext<StoreValue | null>(null);

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('Store manquant');
  return v;
}

export function newProject(partial: Partial<Project> = {}): Project {
  const now = nowIso();
  return {
    id: uid(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    name: '',
    description: '',
    category: 'Personnel',
    cover: null,
    photos: [],
    deadline: null,
    priority: 'normale',
    status: 'a_commencer',
    budgetPlanned: null,
    budgetActual: null,
    progressMode: 'auto',
    manualProgress: 0,
    notes: '',
    ...partial,
  };
}

export function newTask(partial: Partial<Task> = {}): Task {
  const now = nowIso();
  return {
    id: uid(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    title: '',
    description: '',
    projectId: null,
    parentId: null,
    due: null,
    time: null,
    priority: 'normale',
    category: '',
    recurrence: 'aucune',
    status: 'a_faire',
    completedAt: null,
    weight: 1,
    ...partial,
  };
}

/** Décrit ce qui a changé dans un projet, pour l'historique. */
function describeChanges(before: Project, after: Project): string[] {
  const out: string[] = [];
  if (before.name !== after.name) out.push(`Renommé en « ${after.name} »`);
  if (before.status !== after.status) out.push(`Statut : ${PROJECT_STATUS_LABEL[after.status]}`);
  if ((before.deadline ?? '') !== (after.deadline ?? ''))
    out.push(after.deadline ? `Date limite fixée au ${after.deadline.split('-').reverse().join('/')}` : 'Date limite retirée');
  if (before.priority !== after.priority) out.push(`Priorité : ${after.priority}`);
  if (before.budgetPlanned !== after.budgetPlanned) out.push(`Budget prévu : ${formatEuros(after.budgetPlanned)}`);
  if (before.budgetActual !== after.budgetActual) out.push(`Budget réel : ${formatEuros(after.budgetActual)}`);
  if (before.progressMode !== after.progressMode)
    out.push(after.progressMode === 'auto' ? 'Progression calculée selon les tâches' : 'Progression gérée manuellement');
  else if (after.progressMode === 'manuel' && before.manualProgress !== after.manualProgress)
    out.push(`Progression ajustée à ${after.manualProgress} %`);
  if (before.description !== after.description) out.push('Description modifiée');
  if (before.notes !== after.notes) out.push('Notes modifiées');
  if (before.category !== after.category) out.push(`Catégorie : ${after.category}`);
  if (before.cover !== after.cover) out.push(after.cover ? 'Image de couverture changée' : 'Image de couverture retirée');
  if (before.photos.length !== after.photos.length)
    out.push(after.photos.length > before.photos.length ? 'Photo ajoutée' : 'Photo supprimée');
  return out;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const tasksRef = useRef<Task[]>([]);
  const projectsRef = useRef<Project[]>([]);
  const historyRef = useRef<HistoryEntry[]>([]);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  tasksRef.current = tasks;
  projectsRef.current = projects;
  historyRef.current = history;
  settingsRef.current = settings;

  /** Applique les modifications reçues de l'autre téléphone (la plus récente gagne). */
  const applyRemoteRef = useRef(async (items: RemoteItem[]) => {
    const newer = <T extends { id: string; updatedAt: string }>(list: T[], incoming: T[]) => {
      const map = new Map(list.map((x) => [x.id, x]));
      return incoming.filter((x) => {
        const cur = map.get(x.id);
        return !cur || cur.updatedAt < x.updatedAt;
      });
    };
    const ps = newer(projectsRef.current, items.filter((i) => i.kind === 'project').map((i) => i.data as Project));
    const ts = newer(tasksRef.current, items.filter((i) => i.kind === 'task').map((i) => i.data as Task));
    const known = new Set(historyRef.current.map((h) => h.id));
    const hs = items.filter((i) => i.kind === 'history').map((i) => i.data as HistoryEntry).filter((h) => !known.has(h.id));
    const shared = items.find((i) => i.kind === 'shared' && i.id === 'categories');
    await db.putManyRaw('projects', ps);
    await db.putManyRaw('tasks', ts);
    await db.putManyRaw('history', hs);
    const merge = <T extends { id: string }>(list: T[], inc: T[]) => {
      if (!inc.length) return list;
      const map = new Map(list.map((x) => [x.id, x]));
      inc.forEach((x) => map.set(x.id, x));
      return [...map.values()];
    };
    if (ps.length) {
      projectsRef.current = merge(projectsRef.current, ps);
      setProjects(projectsRef.current);
    }
    if (ts.length) {
      tasksRef.current = merge(tasksRef.current, ts);
      setTasks(tasksRef.current);
    }
    if (hs.length) {
      historyRef.current = [...historyRef.current, ...hs];
      setHistory(historyRef.current);
    }
    if (shared && shared.updated_at > (settingsRef.current.sharedUpdatedAt ?? '')) {
      const d = shared.data as Pick<Settings, 'projectCategories' | 'taskCategories'>;
      const next = { ...settingsRef.current, ...d, sharedUpdatedAt: shared.updated_at };
      settingsRef.current = next;
      await db.putManyRaw('settings', [next]);
      setSettings(next);
    }
  });

  useEffect(() => {
    db.loadAll()
      .then((d) => {
        setProjects(d.projects);
        setTasks(d.tasks);
        setHistory(d.history);
        setSettings(d.settings);
        projectsRef.current = d.projects;
        tasksRef.current = d.tasks;
        historyRef.current = d.history;
        settingsRef.current = d.settings;
        setReady(true);
        db.requestPersistence();
        void sync.start(applyRemoteRef.current, () =>
          sync.itemsFromLocal(projectsRef.current, tasksRef.current, historyRef.current, settingsRef.current),
        );
      })
      .catch(() => {
        setError("Impossible d'ouvrir la base de données de l'iPhone. Vérifie que la navigation privée est désactivée.");
        setReady(true);
      });
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = uid();
      setToasts((l) => [...l.slice(-2), { ...t, id }]);
      setTimeout(() => dismissToast(id), t.action ? 5000 : 2600);
    },
    [dismissToast],
  );

  const safe = useCallback(
    async (fn: () => Promise<void>) => {
      try {
        await fn();
      } catch {
        toast({ text: "L'enregistrement a échoué. Réessaie.", tone: 'error' });
      }
    },
    [toast],
  );

  const addHistory = useCallback(async (projectId: string, texts: string[]) => {
    if (!texts.length) return;
    const at = nowIso();
    const entries = texts.map((text) => ({ id: uid(), projectId, at, text }));
    setHistory((h) => [...h, ...entries]);
    await db.putMany('history', entries);
  }, []);

  const saveProject = useCallback(
    (p: Project) =>
      safe(async () => {
        const before = projectsRef.current.find((x) => x.id === p.id);
        const next = { ...p, updatedAt: nowIso() };
        await db.put('projects', next);
        setProjects((l) => (before ? l.map((x) => (x.id === p.id ? next : x)) : [...l, next]));
        await addHistory(p.id, before ? describeChanges(before, next) : ['Projet créé']);
      }),
    [safe, addHistory],
  );

  const deleteProject = useCallback(
    (id: string) =>
      safe(async () => {
        const p = projectsRef.current.find((x) => x.id === id);
        if (!p) return;
        const now = nowIso();
        const del = { ...p, deletedAt: now, updatedAt: now };
        const linked = tasksRef.current.filter((t) => t.projectId === id && alive(t)).map((t) => ({ ...t, deletedAt: now, updatedAt: now }));
        await db.put('projects', del);
        await db.putMany('tasks', linked);
        setProjects((l) => l.map((x) => (x.id === id ? del : x)));
        setTasks((l) => l.map((t) => linked.find((x) => x.id === t.id) ?? t));
        toast({
          text: `« ${p.name} » supprimé`,
          actionLabel: 'Annuler',
          action: async () => {
            const back = { ...p, updatedAt: nowIso() };
            const tBack = linked.map((t) => ({ ...t, deletedAt: null, updatedAt: nowIso() }));
            await db.put('projects', back);
            await db.putMany('tasks', tBack);
            setProjects((l) => l.map((x) => (x.id === id ? back : x)));
            setTasks((l) => l.map((t) => tBack.find((x) => x.id === t.id) ?? t));
          },
        });
      }),
    [safe, toast],
  );

  const saveTask = useCallback(
    (t: Task) =>
      safe(async () => {
        const before = tasksRef.current.find((x) => x.id === t.id);
        const next = { ...t, updatedAt: nowIso() };
        await db.put('tasks', next);
        setTasks((l) => (before ? l.map((x) => (x.id === t.id ? next : x)) : [...l, next]));
        if (next.projectId && !before) {
          await addHistory(next.projectId, [`Tâche ajoutée : ${next.title}`]);
        } else if (before && before.projectId !== next.projectId) {
          if (before.projectId) await addHistory(before.projectId, [`Tâche déplacée vers un autre projet : ${next.title}`]);
          if (next.projectId) await addHistory(next.projectId, [`Tâche reçue : ${next.title}`]);
        }
      }),
    [safe, addHistory],
  );

  const toggleTask = useCallback(
    (id: string) =>
      safe(async () => {
        const t = tasksRef.current.find((x) => x.id === id);
        if (!t) return;
        const now = nowIso();
        const done = t.status !== 'termine';
        const updated: Task = { ...t, status: done ? 'termine' : 'a_faire', completedAt: done ? now : null, updatedAt: now };
        const writes: Task[] = [updated];
        // Tâche récurrente terminée : la prochaine occurrence est créée automatiquement.
        if (done && t.recurrence !== 'aucune' && !t.parentId) {
          const nextId = uid();
          writes.push({ ...t, id: nextId, status: 'a_faire', completedAt: null, due: nextOccurrenceDate(t), createdAt: now, updatedAt: now });
          // les sous-tâches sont recopiées, non cochées
          tasksRef.current
            .filter((s) => s.parentId === t.id && alive(s))
            .forEach((s) => writes.push({ ...s, id: uid(), parentId: nextId, status: 'a_faire', completedAt: null, createdAt: now, updatedAt: now }));
          // l'occurrence terminée ne se répète plus elle-même
          updated.recurrence = 'aucune';
        }
        await db.putMany('tasks', writes);
        setTasks((l) => {
          const map = new Map(l.map((x) => [x.id, x]));
          writes.forEach((w) => map.set(w.id, w));
          return [...map.values()];
        });
        if (done && t.projectId) await addHistory(t.projectId, [`Tâche terminée : ${t.title}`]);
        if (done && t.recurrence !== 'aucune' && !t.parentId) toast({ text: 'Prochaine occurrence planifiée' });
      }),
    [safe, addHistory, toast],
  );

  const deleteTask = useCallback(
    (id: string) =>
      safe(async () => {
        const t = tasksRef.current.find((x) => x.id === id);
        if (!t) return;
        const now = nowIso();
        const ids = new Set([id, ...tasksRef.current.filter((s) => s.parentId === id).map((s) => s.id)]);
        const dels = tasksRef.current.filter((x) => ids.has(x.id) && alive(x)).map((x) => ({ ...x, deletedAt: now, updatedAt: now }));
        await db.putMany('tasks', dels);
        setTasks((l) => l.map((x) => dels.find((d) => d.id === x.id) ?? x));
        toast({
          text: 'Tâche supprimée',
          actionLabel: 'Annuler',
          action: async () => {
            const back = dels.map((x) => ({ ...x, deletedAt: null, updatedAt: nowIso() }));
            await db.putMany('tasks', back);
            setTasks((l) => l.map((x) => back.find((b) => b.id === x.id) ?? x));
          },
        });
      }),
    [safe, toast],
  );

  const postponeTask = useCallback(
    (id: string, days: number) =>
      safe(async () => {
        const t = tasksRef.current.find((x) => x.id === id);
        if (!t) return;
        const base = t.due && t.due >= todayStr() ? t.due : todayStr();
        const next = { ...t, due: addDays(base, days), updatedAt: nowIso() };
        await db.put('tasks', next);
        setTasks((l) => l.map((x) => (x.id === id ? next : x)));
        toast({ text: days === 1 ? 'Reportée à demain' : `Reportée de ${days} jours` });
      }),
    [safe, toast],
  );

  const updateSettings = useCallback(
    (patch: Partial<Settings>) =>
      safe(async () => {
        const sharedChanged =
          (patch.projectCategories && patch.projectCategories.join('|') !== settings.projectCategories.join('|')) ||
          (patch.taskCategories && patch.taskCategories.join('|') !== settings.taskCategories.join('|'));
        const next = { ...settings, ...patch, id: 'settings' as const, ...(sharedChanged ? { sharedUpdatedAt: nowIso() } : {}) };
        setSettings(next);
        await db.put('settings', next);
      }),
    [safe, settings],
  );

  const exportData = useCallback(
    () =>
      JSON.stringify(
        { app: 'Klerora - Projets', version: 1, exportedAt: nowIso(), projects, tasks, history, settings },
        null,
        2,
      ),
    [projects, tasks, history, settings],
  );

  const importData = useCallback(async (json: string) => {
    let d: any;
    try {
      d = JSON.parse(json);
    } catch {
      throw new Error("Fichier illisible : ce n'est pas une sauvegarde Klerora - Projets.");
    }
    if (!['Klerora - Projets', 'Projet', 'Loop 01'].includes(d?.app) || !Array.isArray(d.projects) || !Array.isArray(d.tasks)) {
      throw new Error("Ce fichier n'est pas une sauvegarde Klerora - Projets.");
    }
    await db.clearAll();
    await db.putMany('projects', d.projects);
    await db.putMany('tasks', d.tasks);
    await db.putMany('history', d.history ?? []);
    const s = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}), id: 'settings' };
    await db.put('settings', s);
    setProjects(d.projects);
    setTasks(d.tasks);
    setHistory(d.history ?? []);
    setSettings(s);
  }, []);

  const resetAll = useCallback(async () => {
    await sync.resetLocal();
    await db.clearAll();
    setProjects([]);
    setTasks([]);
    setHistory([]);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      ready,
      error,
      projects: projects.filter(alive),
      tasks: tasks.filter(alive),
      history,
      settings,
      saveProject,
      deleteProject,
      saveTask,
      toggleTask,
      deleteTask,
      postponeTask,
      updateSettings,
      exportData,
      importData,
      resetAll,
      toasts,
      toast,
      dismissToast,
    }),
    [ready, error, projects, tasks, history, settings, saveProject, deleteProject, saveTask, toggleTask, deleteTask, postponeTask, updateSettings, exportData, importData, resetAll, toasts, toast, dismissToast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
