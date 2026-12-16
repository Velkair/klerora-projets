// Mes projets : liste, fiche détaillée et éditeur
import { useMemo, useRef, useState } from 'react';
import { newProject, useStore } from '../../data/store';
import type { Priority, Project, ProjectStatus, Task } from '../../data/types';
import { PRIORITY_LABEL, PROJECT_STATUS_LABEL } from '../../data/types';
import { diffDays, formatDue, todayStr } from '../../services/dates';
import { compressImage, formatEuros, normalize, parseEuros, projectProgress, sortTasks } from '../../services/logic';
import { Icon } from '../components/Icon';
import { TaskEditor, TaskRow } from '../components/tasks';
import { Confirm, Empty, Field, Progress, Ring, Segmented, Sheet, Switch } from '../components/ui';

const STATUS_TONE: Record<ProjectStatus, string> = {
  a_commencer: '',
  en_cours: 'accent',
  en_attente: 'warning',
  termine: 'accent',
  archive: '',
};

export function StatusChip({ status }: { status: ProjectStatus }) {
  return <span className={`chip ${STATUS_TONE[status]}`}>{PROJECT_STATUS_LABEL[status]}</span>;
}

function DeadlineText({ deadline, done }: { deadline?: string | null; done: boolean }) {
  if (!deadline) return null;
  const n = diffDays(deadline, todayStr());
  const late = n < 0 && !done;
  return <span style={{ color: late ? 'var(--danger)' : undefined, fontWeight: late ? 600 : undefined }}>{late ? 'Dépassée · ' : ''}{formatDue(deadline)}</span>;
}

export function ProjectCard({ p, onOpen }: { p: Project; onOpen: () => void }) {
  const { tasks } = useStore();
  const prog = projectProgress(p, tasks);
  const own = tasks.filter((t) => t.projectId === p.id && !t.parentId);
  const open = own.filter((t) => t.status !== 'termine').length;
  return (
    <button className="card project-card" onClick={onOpen}>
      {p.cover && <div className="project-cover" style={{ backgroundImage: `url(${p.cover})` }} />}
      <div className="project-body">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div className="grow">
            <div className="muted small" style={{ fontWeight: 600 }}>{p.category}</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }} className="ellipsis">{p.name}</div>
          </div>
          <StatusChip status={p.status} />
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <div className="grow"><Progress value={prog} /></div>
          <b style={{ fontSize: 14, minWidth: 40, textAlign: 'right' }}>{prog}%</b>
        </div>
        <div className="meta" style={{ marginTop: 10 }}>
          <span>{open ? `${open} tâche${open > 1 ? 's' : ''} à faire` : own.length ? 'Toutes les tâches faites' : 'Aucune tâche'}</span>
          <DeadlineText deadline={p.deadline} done={p.status === 'termine'} />
          {p.priority === 'haute' && <span style={{ color: 'var(--danger)', fontWeight: 600 }}>Priorité haute</span>}
        </div>
      </div>
    </button>
  );
}

type Filter = 'actifs' | ProjectStatus;

export function ProjectsScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const { projects } = useStore();
  const [filter, setFilter] = useState<Filter>('actifs');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);

  const list = useMemo(() => {
    const nq = normalize(q.trim());
    return projects
      .filter((p) => (filter === 'actifs' ? p.status !== 'archive' && p.status !== 'termine' : p.status === filter))
      .filter((p) => !nq || normalize(`${p.name} ${p.description} ${p.category}`).includes(nq))
      .sort((a, b) => {
        const order = { haute: 0, normale: 1, basse: 2 };
        if (order[a.priority] !== order[b.priority]) return order[a.priority] - order[b.priority];
        return (a.deadline ?? '9999') < (b.deadline ?? '9999') ? -1 : 1;
      });
  }, [projects, filter, q]);

  const counts = (f: Filter) => projects.filter((p) => (f === 'actifs' ? p.status !== 'archive' && p.status !== 'termine' : p.status === f)).length;

  return (
    <div className="screen">
      <div className="top">
        <h1 className="title-xl">Mes projets</h1>
        <button className="icon-btn" aria-label="Nouveau projet" onClick={() => setCreating(true)}>
          <Icon name="plus" />
        </button>
      </div>
      {projects.length > 0 && (
        <>
          <div className="search" style={{ marginBottom: 12 }}>
            <Icon name="search" size={18} />
            <input className="input" placeholder="Rechercher un projet" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="chips" style={{ marginBottom: 16 }}>
            {(['actifs', 'a_commencer', 'en_cours', 'en_attente', 'termine', 'archive'] as Filter[]).map((f) => (
              <button key={f} className={`filter ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
                {f === 'actifs' ? 'Actifs' : PROJECT_STATUS_LABEL[f]} · {counts(f)}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="stack">
        {list.map((p) => (
          <ProjectCard key={p.id} p={p} onOpen={() => onOpen(p.id)} />
        ))}
        {projects.length === 0 && (
          <Empty
            title="Aucun projet pour l'instant"
            text="Travaux, achat important, événement, objectif… crée ton premier projet."
            action={<button className="btn" onClick={() => setCreating(true)}><Icon name="plus" size={18} /> Créer un projet</button>}
          />
        )}
        {projects.length > 0 && list.length === 0 && <Empty title="Rien ici" text={q ? 'Aucun projet ne correspond à ta recherche.' : 'Aucun projet avec ce statut.'} />}
      </div>
      <button className="fab" aria-label="Nouveau projet" onClick={() => setCreating(true)}>
        <Icon name="plus" size={26} />
      </button>
      {creating && <ProjectEditor onClose={() => setCreating(false)} onCreated={onOpen} />}
    </div>
  );
}

export function ProjectEditor({ project, onClose, onCreated }: { project?: Project; onClose: () => void; onCreated?: (id: string) => void }) {
  const { saveProject, settings, updateSettings, toast } = useStore();
  const isNew = !project;
  const [p, setP] = useState<Project>(() => project ?? newProject({ category: settings.projectCategories[0] ?? 'Personnel' }));
  const [budgetP, setBudgetP] = useState(p.budgetPlanned != null ? String(p.budgetPlanned / 100).replace('.', ',') : '');
  const [budgetA, setBudgetA] = useState(p.budgetActual != null ? String(p.budgetActual / 100).replace('.', ',') : '');
  const [newCat, setNewCat] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Project>(k: K, v: Project[K]) => setP((x) => ({ ...x, [k]: v }));
  const cats = Array.from(new Set([...settings.projectCategories, p.category]));

  const save = async () => {
    if (!p.name.trim()) return;
    const bp = parseEuros(budgetP);
    const ba = parseEuros(budgetA);
    if ((budgetP.trim() && bp == null) || (budgetA.trim() && ba == null)) {
      toast({ text: 'Montant de budget invalide', tone: 'error' });
      return;
    }
    let category = p.category;
    if (newCat !== null && newCat.trim()) {
      category = newCat.trim();
      if (!settings.projectCategories.includes(category)) await updateSettings({ projectCategories: [...settings.projectCategories, category] });
    }
    await saveProject({ ...p, name: p.name.trim(), category, budgetPlanned: bp, budgetActual: ba });
    onClose();
    if (isNew) onCreated?.(p.id);
  };

  return (
    <Sheet
      title={isNew ? 'Nouveau projet' : 'Modifier le projet'}
      onClose={onClose}
      right={
        <button className="btn ghost" style={{ padding: 0, height: 40 }} disabled={!p.name.trim()} onClick={save}>
          {isNew ? 'Créer' : 'OK'}
        </button>
      }
    >
      <div className="stack">
        <button
          className="card"
          style={{ height: 120, backgroundImage: p.cover ? `url(${p.cover})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', gap: 8, fontWeight: 600 }}
          onClick={() => fileRef.current?.click()}
        >
          {!p.cover && (
            <>
              <Icon name="photo" /> Ajouter une image de couverture
            </>
          )}
        </button>
        {p.cover && (
          <button className="link" style={{ marginTop: -6 }} onClick={() => set('cover', null)}>
            Retirer l'image
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              set('cover', await compressImage(f, 1200));
            } catch (err) {
              toast({ text: (err as Error).message, tone: 'error' });
            }
          }}
        />
        <input className="input" style={{ fontSize: 18, fontWeight: 600 }} placeholder="Nom du projet" value={p.name} autoFocus={isNew} onChange={(e) => set('name', e.target.value)} />
        <textarea className="input" placeholder="Description" value={p.description} onChange={(e) => set('description', e.target.value)} />

        <Field label="Catégorie">
          {newCat === null ? (
            <select
              className="input"
              value={p.category}
              onChange={(e) => (e.target.value === '__new' ? setNewCat('') : set('category', e.target.value))}
            >
              {cats.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__new">+ Nouvelle catégorie…</option>
            </select>
          ) : (
            <div className="row">
              <input className="input grow" placeholder="Nom de la catégorie" autoFocus value={newCat} onChange={(e) => setNewCat(e.target.value)} />
              <button className="icon-btn" aria-label="Annuler" onClick={() => setNewCat(null)}>
                <Icon name="close" size={18} />
              </button>
            </div>
          )}
        </Field>

        <Field label="Statut">
          <select className="input" value={p.status} onChange={(e) => set('status', e.target.value as ProjectStatus)}>
            {(Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[]).map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Priorité">
          <Segmented<Priority> value={p.priority} onChange={(v) => set('priority', v)} options={(['basse', 'normale', 'haute'] as Priority[]).map((x) => ({ value: x, label: PRIORITY_LABEL[x] }))} />
        </Field>

        <Field label="Date limite">
          <input className="input" type="date" value={p.deadline ?? ''} onChange={(e) => set('deadline', e.target.value || null)} />
        </Field>

        <div className="grid2">
          <Field label="Budget prévu (€)">
            <input className="input" inputMode="decimal" placeholder="0,00" value={budgetP} onChange={(e) => setBudgetP(e.target.value)} />
          </Field>
          <Field label="Budget réel (€)">
            <input className="input" inputMode="decimal" placeholder="0,00" value={budgetA} onChange={(e) => setBudgetA(e.target.value)} />
          </Field>
        </div>

        <div className="card pad stack" style={{ gap: 10 }}>
          <div className="row">
            <div className="grow">
              <div style={{ fontWeight: 600 }}>Progression manuelle</div>
              <div className="muted small">Pour les projets difficiles à mesurer en tâches</div>
            </div>
            <Switch label="Progression manuelle" on={p.progressMode === 'manuel'} onChange={(v) => set('progressMode', v ? 'manuel' : 'auto')} />
          </div>
          {p.progressMode === 'manuel' && (
            <>
              <input type="range" min={0} max={100} step={5} value={p.manualProgress} onChange={(e) => set('manualProgress', Number(e.target.value))} />
              <div className="muted small">{p.manualProgress} %</div>
            </>
          )}
        </div>

        <button className="btn block" disabled={!p.name.trim()} onClick={save}>
          {isNew ? 'Créer le projet' : 'Enregistrer'}
        </button>
      </div>
    </Sheet>
  );
}

type DetailTab = 'taches' | 'notes' | 'photos' | 'historique';

export function ProjectDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { projects, tasks, history, saveProject, deleteProject, toast } = useStore();
  const p = projects.find((x) => x.id === id);
  const [tab, setTab] = useState<DetailTab>('taches');
  const [editing, setEditing] = useState(false);
  const [taskOpen, setTaskOpen] = useState<Task | null | 'new'>(null);
  const [confirm, setConfirm] = useState(false);
  const [notes, setNotes] = useState(p?.notes ?? '');
  const [showDone, setShowDone] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);

  if (!p) {
    return (
      <div className="screen">
        <button className="back" onClick={onBack}><Icon name="chevronL" /> Projets</button>
        <Empty title="Projet introuvable" text="Il a peut-être été supprimé." />
      </div>
    );
  }

  const prog = projectProgress(p, tasks);
  const own = tasks.filter((t) => t.projectId === p.id && !t.parentId).sort(sortTasks);
  const openTasks = own.filter((t) => t.status !== 'termine');
  const doneTasks = own.filter((t) => t.status === 'termine');
  const hist = history.filter((h) => h.projectId === p.id).sort((a, b) => (a.at < b.at ? 1 : -1));
  const gap = p.budgetPlanned != null && p.budgetActual != null ? p.budgetActual - p.budgetPlanned : null;

  return (
    <div className="screen">
      <div className="top">
        <button className="back" onClick={onBack}><Icon name="chevronL" /> Projets</button>
        <div className="row" style={{ gap: 8 }}>
          <button className="icon-btn" aria-label="Modifier" onClick={() => setEditing(true)}><Icon name="edit" size={20} /></button>
          <button className="icon-btn" aria-label="Supprimer" onClick={() => setConfirm(true)}><Icon name="trash" size={20} /></button>
        </div>
      </div>

      {p.cover && <div className="card project-cover" style={{ height: 160, backgroundImage: `url(${p.cover})`, marginBottom: 14 }} />}

      <div className="card pad">
        <div className="hero-progress">
          <Ring value={prog} size={76} />
          <div className="grow">
            <div className="muted small" style={{ fontWeight: 600 }}>{p.category}</div>
            <h1 className="title-l" style={{ marginTop: 2 }}>{p.name}</h1>
            <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <StatusChip status={p.status} />
              {p.priority !== 'normale' && <span className={`chip ${p.priority === 'haute' ? 'danger' : ''}`}>Priorité {PRIORITY_LABEL[p.priority].toLowerCase()}</span>}
              {p.progressMode === 'manuel' && <span className="chip">Ajustée manuellement</span>}
            </div>
          </div>
        </div>
        {p.description && <p style={{ margin: '14px 0 0', whiteSpace: 'pre-wrap' }}>{p.description}</p>}
        <div className="grid2" style={{ marginTop: 14 }}>
          <div>
            <div className="muted small">Date limite</div>
            <div style={{ fontWeight: 600 }}>{p.deadline ? <DeadlineText deadline={p.deadline} done={p.status === 'termine'} /> : '—'}</div>
          </div>
          <div>
            <div className="muted small">Créé le</div>
            <div style={{ fontWeight: 600 }}>{new Date(p.createdAt).toLocaleDateString('fr-FR')}</div>
          </div>
          <div>
            <div className="muted small">Budget prévu</div>
            <div style={{ fontWeight: 600 }}>{formatEuros(p.budgetPlanned)}</div>
          </div>
          <div>
            <div className="muted small">Budget réel</div>
            <div style={{ fontWeight: 600 }}>
              {formatEuros(p.budgetActual)}
              {gap != null && gap !== 0 && (
                <span className="small" style={{ display: 'block', color: gap > 0 ? 'var(--danger)' : 'var(--accent)', fontWeight: 600 }}>
                  {gap > 0 ? `Dépassement de ${formatEuros(gap)}` : `Reste ${formatEuros(-gap)}`}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="chips" style={{ margin: '16px 0 6px' }}>
        {(['a_commencer', 'en_cours', 'en_attente', 'termine', 'archive'] as ProjectStatus[]).map((s) => (
          <button
            key={s}
            className={`filter ${p.status === s ? 'on' : ''}`}
            onClick={() => {
              if (p.status === s) return;
              saveProject({ ...p, status: s });
              toast({ text: `Statut : ${PROJECT_STATUS_LABEL[s]}` });
            }}
          >
            {PROJECT_STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      <div style={{ margin: '14px 0' }}>
        <Segmented<DetailTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'taches', label: `Tâches ${openTasks.length ? `(${openTasks.length})` : ''}` },
            { value: 'notes', label: 'Notes' },
            { value: 'photos', label: 'Photos' },
            { value: 'historique', label: 'Historique' },
          ]}
        />
      </div>

      {tab === 'taches' && (
        <div className="stack">
          {openTasks.length > 0 && (
            <div className="card list" style={{ overflow: 'hidden' }}>
              {openTasks.map((t) => <TaskRow key={t.id} task={t} showProject={false} onOpen={setTaskOpen} />)}
            </div>
          )}
          {own.length === 0 && <Empty title="Aucune tâche" text="Ajoute les étapes du projet : la progression se calculera toute seule." />}
          <button className="btn secondary block" onClick={() => setTaskOpen('new')}><Icon name="plus" size={18} /> Ajouter une tâche</button>
          {doneTasks.length > 0 && (
            <>
              <button className="link" style={{ textAlign: 'left', padding: '6px 2px' }} onClick={() => setShowDone(!showDone)}>
                {showDone ? 'Masquer' : 'Afficher'} les tâches terminées ({doneTasks.length})
              </button>
              {showDone && (
                <div className="card list" style={{ overflow: 'hidden' }}>
                  {doneTasks.map((t) => <TaskRow key={t.id} task={t} showProject={false} onOpen={setTaskOpen} />)}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'notes' && (
        <div className="stack">
          <textarea
            className="input"
            style={{ minHeight: 220 }}
            placeholder="Idées, contacts, mesures, liens…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== p.notes && saveProject({ ...p, notes })}
          />
          <div className="muted small">Les notes sont enregistrées automatiquement quand tu quittes le champ.</div>
        </div>
      )}

      {tab === 'photos' && (
        <div className="photos">
          {p.photos.map((ph, i) => (
            <div key={i} className="ph" style={{ backgroundImage: `url(${ph})` }}>
              <button aria-label="Supprimer la photo" onClick={() => saveProject({ ...p, photos: p.photos.filter((_, j) => j !== i) })}>
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
          <button className="add-photo" aria-label="Ajouter des photos" onClick={() => photoRef.current?.click()}>
            <Icon name="plus" size={28} />
          </button>
          <input
            ref={photoRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (!files.length) return;
              try {
                const imgs = await Promise.all(files.map((f) => compressImage(f)));
                await saveProject({ ...p, photos: [...p.photos, ...imgs] });
                toast({ text: imgs.length > 1 ? `${imgs.length} photos ajoutées` : 'Photo ajoutée' });
              } catch (err) {
                toast({ text: (err as Error).message, tone: 'error' });
              }
            }}
          />
        </div>
      )}

      {tab === 'historique' && (
        <div className="card pad">
          {hist.length === 0 && <div className="muted">Aucune modification enregistrée.</div>}
          {hist.map((h) => (
            <div key={h.id} className="history-item">
              <time>{new Date(h.at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })} · {new Date(h.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>
              <span>{h.text}</span>
            </div>
          ))}
        </div>
      )}

      {editing && <ProjectEditor project={p} onClose={() => setEditing(false)} />}
      {taskOpen && <TaskEditor task={taskOpen === 'new' ? null : taskOpen} defaults={{ projectId: p.id, due: null }} onClose={() => setTaskOpen(null)} />}
      {confirm && (
        <Confirm
          title="Supprimer ce projet ?"
          text={`« ${p.name} » et ses ${own.length} tâche${own.length > 1 ? 's' : ''} seront supprimés. Tu pourras annuler juste après.`}
          onConfirm={() => {
            deleteProject(p.id);
            onBack();
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
