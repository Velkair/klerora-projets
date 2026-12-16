// Mes tâches : vues par période, retards, terminées, filtres et recherche
import { useMemo, useState } from 'react';
import { useStore } from '../../data/store';
import type { Priority, Task } from '../../data/types';
import { PRIORITY_LABEL } from '../../data/types';
import { addDays, formatDue, parseDay, todayStr, weekStart } from '../../services/dates';
import { isLate, normalize, sortTasks } from '../../services/logic';
import { Icon } from '../components/Icon';
import { TaskEditor, TaskRow } from '../components/tasks';
import { Empty } from '../components/ui';

type View = 'jour' | 'semaine' | 'mois' | 'toutes' | 'retard' | 'terminees';

const VIEW_LABEL: Record<View, string> = {
  jour: "Aujourd'hui",
  semaine: 'Semaine',
  mois: 'Mois',
  toutes: 'Toutes',
  retard: 'En retard',
  terminees: 'Terminées',
};

function groupLabel(due: string | null | undefined): string {
  if (!due) return 'Sans date';
  return formatDue(due);
}

export function TasksScreen({ initialView }: { initialView?: View }) {
  const { tasks, settings, projects } = useStore();
  const [view, setView] = useState<View>(initialView ?? 'jour');
  const [q, setQ] = useState('');
  const [prio, setPrio] = useState<'' | Priority>('');
  const [cat, setCat] = useState('');
  const [open, setOpen] = useState<Task | null | 'new'>(null);
  const today = todayStr();

  const top = tasks.filter((t) => !t.parentId);
  const lateCount = top.filter((t) => isLate(t, today)).length;

  const list = useMemo(() => {
    const ws = weekStart(today);
    const we = addDays(ws, 6);
    const d = parseDay(today);
    const ms = todayStr(new Date(d.getFullYear(), d.getMonth(), 1));
    const me = todayStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const nq = normalize(q.trim());
    const projectName = (id?: string | null) => projects.find((p) => p.id === id)?.name ?? '';
    return top
      .filter((t) => {
        switch (view) {
          case 'jour':
            return t.status !== 'termine' && !!t.due && t.due <= today;
          case 'semaine':
            return t.status !== 'termine' && !!t.due && t.due >= ws && t.due <= we;
          case 'mois':
            return t.status !== 'termine' && !!t.due && t.due >= ms && t.due <= me;
          case 'toutes':
            return t.status !== 'termine';
          case 'retard':
            return isLate(t, today);
          case 'terminees':
            return t.status === 'termine';
        }
      })
      .filter((t) => !prio || t.priority === prio)
      .filter((t) => !cat || t.category === cat)
      .filter((t) => !nq || normalize(`${t.title} ${t.description} ${t.category} ${projectName(t.projectId)}`).includes(nq))
      .sort(view === 'terminees' ? (a, b) => ((a.completedAt ?? '') < (b.completedAt ?? '') ? 1 : -1) : sortTasks);
  }, [top, view, prio, cat, q, today, projects]);

  const groups = useMemo(() => {
    if (view === 'terminees' || view === 'retard') return [{ label: '', items: list }];
    if (view === 'jour') {
      const late = list.filter((t) => t.due! < today);
      const now = list.filter((t) => t.due === today);
      return [
        ...(late.length ? [{ label: 'En retard', items: late }] : []),
        ...(now.length ? [{ label: "Aujourd'hui", items: now }] : []),
      ];
    }
    const map = new Map<string, Task[]>();
    list.forEach((t) => {
      const k = t.due && t.due < today ? 'En retard' : groupLabel(t.due);
      map.set(k, [...(map.get(k) ?? []), t]);
    });
    return [...map.entries()].map(([label, items]) => ({ label, items }));
  }, [list, view, today]);

  const categories = Array.from(new Set([...settings.taskCategories, ...top.map((t) => t.category).filter(Boolean)]));
  const emptyText: Record<View, string> = {
    jour: "Rien de prévu aujourd'hui. Profite, ou ajoute une tâche.",
    semaine: 'Aucune tâche datée cette semaine.',
    mois: 'Aucune tâche datée ce mois-ci.',
    toutes: 'Aucune tâche en cours.',
    retard: 'Aucun retard, bravo.',
    terminees: 'Aucune tâche terminée pour le moment.',
  };

  return (
    <div className="screen">
      <div className="top">
        <h1 className="title-xl">Mes tâches</h1>
        <button className="icon-btn" aria-label="Nouvelle tâche" onClick={() => setOpen('new')}>
          <Icon name="plus" />
        </button>
      </div>

      <div className="search" style={{ marginBottom: 12 }}>
        <Icon name="search" size={18} />
        <input className="input" placeholder="Rechercher une tâche" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="chips" style={{ marginBottom: 10 }}>
        {(Object.keys(VIEW_LABEL) as View[]).map((v) => (
          <button key={v} className={`filter ${view === v ? 'on' : ''}`} onClick={() => setView(v)}>
            {VIEW_LABEL[v]}
            {v === 'retard' && lateCount > 0 ? ` · ${lateCount}` : ''}
          </button>
        ))}
      </div>

      <div className="grid2" style={{ marginBottom: 6 }}>
        <select className="input" aria-label="Filtrer par priorité" value={prio} onChange={(e) => setPrio(e.target.value as '' | Priority)}>
          <option value="">Toutes priorités</option>
          {(['haute', 'normale', 'basse'] as Priority[]).map((p) => (
            <option key={p} value={p}>
              Priorité {PRIORITY_LABEL[p].toLowerCase()}
            </option>
          ))}
        </select>
        <select className="input" aria-label="Filtrer par catégorie" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes catégories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {groups.map((g) => (
        <div key={g.label || 'all'}>
          {g.label && <div className="section-title" style={g.label === 'En retard' ? { color: 'var(--danger)' } : undefined}>{g.label}</div>}
          {!g.label && <div style={{ height: 12 }} />}
          <div className="card list" style={{ overflow: 'hidden' }}>
            {g.items.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={setOpen} />
            ))}
          </div>
        </div>
      ))}

      {list.length === 0 && (
        <div style={{ marginTop: 14 }}>
          <Empty
            title={q || prio || cat ? 'Aucun résultat' : 'Tout est calme'}
            text={q || prio || cat ? 'Aucune tâche ne correspond à ces filtres.' : emptyText[view]}
            action={!q && !prio && !cat && view !== 'terminees' && view !== 'retard' ? <button className="btn" onClick={() => setOpen('new')}><Icon name="plus" size={18} /> Ajouter une tâche</button> : undefined}
          />
        </div>
      )}

      {list.length > 0 && <div className="muted small" style={{ textAlign: 'center', marginTop: 14 }}>Astuce : fais glisser une tâche vers la gauche pour la reporter ou la supprimer.</div>}

      <button className="fab" aria-label="Nouvelle tâche" onClick={() => setOpen('new')}>
        <Icon name="plus" size={26} />
      </button>
      {open && <TaskEditor task={open === 'new' ? null : open} defaults={view === 'toutes' || view === 'terminees' ? { due: null } : undefined} onClose={() => setOpen(null)} />}
    </div>
  );
}
