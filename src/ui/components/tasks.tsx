// Ligne de tâche et éditeur de tâche (création / modification / sous-tâches)
import { useMemo, useState } from 'react';
import { newTask, useStore } from '../../data/store';
import type { Priority, Recurrence, Task, TaskStatus } from '../../data/types';
import { PRIORITY_LABEL, RECURRENCE_LABEL } from '../../data/types';
import { formatDue, todayStr } from '../../services/dates';
import { isLate } from '../../services/logic';
import { Icon } from './Icon';
import { Confirm, Field, Segmented, Sheet, Swipeable } from './ui';

export function TaskRow({ task, onOpen, showProject = true }: { task: Task; onOpen: (t: Task) => void; showProject?: boolean }) {
  const { toggleTask, deleteTask, postponeTask, projects, tasks } = useStore();
  const project = showProject && task.projectId ? projects.find((p) => p.id === task.projectId) : null;
  const subs = tasks.filter((s) => s.parentId === task.id);
  const subsDone = subs.filter((s) => s.status === 'termine').length;
  const late = isLate(task);
  const done = task.status === 'termine';
  return (
    <div className={done ? 'task done' : 'task'}>
      <Swipeable
        actions={[
          ...(!done ? [{ label: 'Demain', icon: 'clock', color: '#8fa98f', onClick: () => postponeTask(task.id, 1) }] : []),
          { label: 'Supprimer', icon: 'trash', color: '#b5483d', onClick: () => deleteTask(task.id) },
        ]}
      >
        <div className="task-inner">
          <button
            className={`check ${done ? 'on' : ''} ${task.priority === 'haute' && !done ? 'high' : ''}`}
            aria-label={done ? 'Marquer à faire' : 'Marquer terminée'}
            onClick={() => toggleTask(task.id)}
          >
            {done && <Icon name="check" size={14} stroke={3} />}
          </button>
          <button className="grow" style={{ textAlign: 'left' }} onClick={() => onOpen(task)}>
            <div className="task-title">{task.title}</div>
            <div className="meta">
              {task.due && (
                <span className={late ? 'late' : ''}>
                  {late ? 'En retard · ' : ''}
                  {formatDue(task.due, task.time)}
                </span>
              )}
              {task.status === 'en_cours' && <span style={{ color: 'var(--accent)', fontWeight: 600 }}>En cours</span>}
              {task.recurrence !== 'aucune' && (
                <span className="row" style={{ gap: 3 }}>
                  <Icon name="repeat" size={13} /> {RECURRENCE_LABEL[task.recurrence]}
                </span>
              )}
              {subs.length > 0 && (
                <span>
                  {subsDone}/{subs.length} sous-tâches
                </span>
              )}
              {project && <span className="ellipsis" style={{ maxWidth: 160 }}>{project.name}</span>}
              {task.category && !project && <span>{task.category}</span>}
            </div>
          </button>
          {task.priority === 'haute' && !done && (
            <span style={{ color: 'var(--danger)', marginTop: 2 }} aria-label="Priorité haute">
              <Icon name="flag" size={16} />
            </span>
          )}
        </div>
      </Swipeable>
    </div>
  );
}

export function TaskEditor({ task, defaults, onClose }: { task?: Task | null; defaults?: Partial<Task>; onClose: () => void }) {
  const { saveTask, deleteTask, toggleTask, projects, tasks, settings } = useStore();
  const isNew = !task;
  const [t, setT] = useState<Task>(() => task ?? newTask({ due: todayStr(), ...defaults }));
  const [newSub, setNewSub] = useState('');
  const [draftSubs, setDraftSubs] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const subs = useMemo(() => tasks.filter((s) => s.parentId === t.id), [tasks, t.id]);
  const isSub = !!t.parentId;
  const activeProjects = projects.filter((p) => p.status !== 'archive' || p.id === t.projectId);
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setT((x) => ({ ...x, [k]: v }));
  const categories = Array.from(new Set([...settings.taskCategories, ...(t.category ? [t.category] : [])]));

  const save = async () => {
    if (!t.title.trim()) return;
    const clean = { ...t, title: t.title.trim(), completedAt: t.status === 'termine' ? t.completedAt ?? new Date().toISOString() : null };
    await saveTask(clean);
    for (const title of draftSubs) {
      await saveTask(newTask({ title, parentId: clean.id, projectId: clean.projectId, due: clean.due, priority: clean.priority }));
    }
    // les sous-tâches suivent le projet de la tâche parente
    if (!isNew && task && task.projectId !== clean.projectId) {
      for (const s of subs) await saveTask({ ...s, projectId: clean.projectId });
    }
    onClose();
  };

  const addSub = async () => {
    const title = newSub.trim();
    if (!title) return;
    if (isNew) setDraftSubs((l) => [...l, title]);
    else await saveTask(newTask({ title, parentId: t.id, projectId: t.projectId, due: t.due, priority: t.priority }));
    setNewSub('');
  };

  return (
    <Sheet
      title={isNew ? (isSub ? 'Nouvelle sous-tâche' : 'Nouvelle tâche') : 'Tâche'}
      onClose={onClose}
      right={
        <button className="btn ghost" style={{ padding: 0, height: 40 }} disabled={!t.title.trim()} onClick={save}>
          {isNew ? 'Ajouter' : 'OK'}
        </button>
      }
    >
      <div className="stack">
        <input className="input" style={{ fontSize: 18, fontWeight: 600 }} placeholder="Titre de la tâche" value={t.title} autoFocus={isNew} onChange={(e) => set('title', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        <textarea className="input" placeholder="Description (facultatif)" value={t.description} onChange={(e) => set('description', e.target.value)} />

        {!isNew && (
          <Segmented<TaskStatus>
            value={t.status}
            onChange={(v) => set('status', v)}
            options={[
              { value: 'a_faire', label: 'À faire' },
              { value: 'en_cours', label: 'En cours' },
              { value: 'termine', label: 'Terminée' },
            ]}
          />
        )}

        <div className="grid2">
          <Field label="Date">
            <input className="input" type="date" value={t.due ?? ''} onChange={(e) => set('due', e.target.value || null)} />
          </Field>
          <Field label="Heure">
            <input className="input" type="time" value={t.time ?? ''} onChange={(e) => set('time', e.target.value || null)} disabled={!t.due} />
          </Field>
        </div>

        <Field label="Priorité">
          <Segmented<Priority>
            value={t.priority}
            onChange={(v) => set('priority', v)}
            options={(['basse', 'normale', 'haute'] as Priority[]).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          />
        </Field>

        {!isSub && (
          <Field label="Projet associé">
            <select className="input" value={t.projectId ?? ''} onChange={(e) => set('projectId', e.target.value || null)}>
              <option value="">Aucun projet</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid2">
          <Field label="Catégorie">
            <select className="input" value={t.category} onChange={(e) => set('category', e.target.value)}>
              <option value="">Aucune</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          {!isSub && (
            <Field label="Récurrence">
              <select className="input" value={t.recurrence} onChange={(e) => set('recurrence', e.target.value as Recurrence)}>
                {(Object.keys(RECURRENCE_LABEL) as Recurrence[]).map((r) => (
                  <option key={r} value={r}>
                    {RECURRENCE_LABEL[r]}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        {t.projectId && (
          <Field label={`Poids dans la progression du projet : ${t.weight}`}>
            <input type="range" min={1} max={5} step={1} value={t.weight} onChange={(e) => set('weight', Number(e.target.value))} />
          </Field>
        )}

        {!isSub && (
          <div>
            <div className="section-title" style={{ marginTop: 8 }}>
              Sous-tâches
            </div>
            <div className="card list">
              {subs.map((s) => (
                <div key={s.id} className="task-inner" style={{ alignItems: 'center' }}>
                  <button className={`check ${s.status === 'termine' ? 'on' : ''}`} aria-label="Cocher la sous-tâche" onClick={() => toggleTask(s.id)}>
                    {s.status === 'termine' && <Icon name="check" size={14} stroke={3} />}
                  </button>
                  <span className="grow" style={{ textDecoration: s.status === 'termine' ? 'line-through' : undefined, color: s.status === 'termine' ? 'var(--text-2)' : undefined }}>
                    {s.title}
                  </span>
                  <button className="muted" aria-label="Supprimer la sous-tâche" onClick={() => deleteTask(s.id)}>
                    <Icon name="close" size={18} />
                  </button>
                </div>
              ))}
              {draftSubs.map((s, i) => (
                <div key={i} className="task-inner" style={{ alignItems: 'center' }}>
                  <span className="check" />
                  <span className="grow">{s}</span>
                  <button className="muted" aria-label="Retirer" onClick={() => setDraftSubs((l) => l.filter((_, j) => j !== i))}>
                    <Icon name="close" size={18} />
                  </button>
                </div>
              ))}
              <div className="task-inner" style={{ alignItems: 'center' }}>
                <span style={{ color: 'var(--accent)' }}>
                  <Icon name="plus" size={20} />
                </span>
                <input
                  className="grow"
                  style={{ border: 0, outline: 0, background: 'transparent', fontSize: 16 }}
                  placeholder="Ajouter une sous-tâche"
                  value={newSub}
                  onChange={(e) => setNewSub(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addSub()}
                />
                {newSub.trim() && (
                  <button className="link" onClick={addSub}>
                    Ajouter
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <button className="btn block" disabled={!t.title.trim()} onClick={save}>
          {isNew ? 'Ajouter la tâche' : 'Enregistrer'}
        </button>
        {!isNew && (
          <button className="btn danger block" onClick={() => setConfirm(true)}>
            <Icon name="trash" size={18} /> Supprimer la tâche
          </button>
        )}
      </div>
      {confirm && (
        <Confirm
          title="Supprimer cette tâche ?"
          text={subs.length ? `Ses ${subs.length} sous-tâches seront aussi supprimées.` : 'Tu pourras annuler juste après.'}
          onConfirm={() => {
            deleteTask(t.id);
            onClose();
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </Sheet>
  );
}
