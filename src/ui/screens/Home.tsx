// Accueil : tableau de bord personnalisable
import { useState } from 'react';
import { useStore } from '../../data/store';
import type { HomeModule, Task } from '../../data/types';
import { HOME_MODULE_LABEL } from '../../data/types';
import { addDays, formatDue, formatLong, greeting, todayStr } from '../../services/dates';
import { isLate, projectProgress, sortTasks } from '../../services/logic';
import { Icon } from '../components/Icon';
import { TaskEditor, TaskRow } from '../components/tasks';
import { Progress, Sheet, Switch } from '../components/ui';
import { ProjectEditor } from './Projects';
import { SyncBadge } from '../components/Household';

export function HomeScreen({ go }: { go: (tab: 'projets' | 'taches' | 'plus', opts?: { projectId?: string; view?: 'jour' | 'retard' }) => void }) {
  const { tasks, projects, settings, updateSettings } = useStore();
  const [taskOpen, setTaskOpen] = useState<Task | null | 'new'>(null);
  const [newProject, setNewProject] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [name, setName] = useState('');
  const today = todayStr();
  const top = tasks.filter((t) => !t.parentId);
  const dueToday = top.filter((t) => t.status !== 'termine' && t.due === today).sort(sortTasks);
  const late = top.filter((t) => isLate(t, today)).sort(sortTasks);
  const active = projects.filter((p) => p.status === 'en_cours' || p.status === 'a_commencer' || p.status === 'en_attente');
  const inProgress = projects.filter((p) => p.status === 'en_cours');
  const horizon = addDays(today, 14);
  const deadlines = [
    ...top.filter((t) => t.status !== 'termine' && t.due && t.due > today && t.due <= horizon).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, date: t.due!, time: t.time, task: t })),
    ...active.filter((p) => p.deadline && p.deadline >= today && p.deadline <= horizon).map((p) => ({ kind: 'project' as const, id: p.id, title: p.name, date: p.deadline!, time: null as string | null, task: null })),
  ]
    .sort((a, b) => (a.date + (a.time ?? '') < b.date + (b.time ?? '') ? -1 : 1))
    .slice(0, 6);

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('loop01-hide-install') === '1');

  const modules: Record<HomeModule, JSX.Element> = {
    today: (
      <section key="today">
        <div className="section-title">
          Tâches du jour
          <button className="link" onClick={() => go('taches', { view: 'jour' })}>Tout voir</button>
        </div>
        {[...late, ...dueToday].length > 0 ? (
          <div className="card list" style={{ overflow: 'hidden' }}>
            {[...late, ...dueToday].slice(0, 6).map((t) => <TaskRow key={t.id} task={t} onOpen={setTaskOpen} />)}
          </div>
        ) : (
          <div className="card pad muted">Rien de prévu aujourd'hui.</div>
        )}
        {late.length + dueToday.length > 6 && <div className="muted small" style={{ marginTop: 8, paddingLeft: 4 }}>+ {late.length + dueToday.length - 6} autres</div>}
      </section>
    ),
    deadlines: (
      <section key="deadlines">
        <div className="section-title">Prochaines échéances · 14 jours</div>
        {deadlines.length > 0 ? (
          <div className="card list">
            {deadlines.map((d) => (
              <button
                key={d.kind + d.id}
                className="menu-row"
                onClick={() => (d.kind === 'project' ? go('projets', { projectId: d.id }) : setTaskOpen(d.task))}
              >
                <span className="ico"><Icon name={d.kind === 'project' ? 'folder' : 'calendar'} size={18} /></span>
                <span className="grow">
                  <span className="ellipsis" style={{ display: 'block', fontWeight: 500 }}>{d.title}</span>
                  <span className="muted small">{d.kind === 'project' ? 'Date limite du projet' : 'Tâche'}</span>
                </span>
                <span className="small" style={{ fontWeight: 600, color: 'var(--text-2)' }}>{formatDue(d.date, d.time)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="card pad muted">Aucune échéance dans les deux prochaines semaines.</div>
        )}
      </section>
    ),
    projects: (
      <section key="projects">
        <div className="section-title">
          Projets en cours
          <button className="link" onClick={() => go('projets')}>Tout voir</button>
        </div>
        {inProgress.length > 0 ? (
          <div className="card list">
            {inProgress.slice(0, 4).map((p) => {
              const v = projectProgress(p, tasks);
              return (
                <button key={p.id} className="menu-row" style={{ display: 'block' }} onClick={() => go('projets', { projectId: p.id })}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="ellipsis" style={{ fontWeight: 600 }}>{p.name}</span>
                    <b className="small">{v}%</b>
                  </div>
                  <div style={{ marginTop: 8 }}><Progress value={v} /></div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="card pad muted">Aucun projet « En cours ». Passe un projet en cours pour le suivre ici.</div>
        )}
      </section>
    ),
    quick: (
      <section key="quick">
        <div className="section-title">Accès rapide</div>
        <div className="grid2">
          <button className="card pad row" style={{ fontWeight: 600 }} onClick={() => setTaskOpen('new')}>
            <span className="ico" style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={18} /></span>
            Nouvelle tâche
          </button>
          <button className="card pad row" style={{ fontWeight: 600 }} onClick={() => setNewProject(true)}>
            <span className="ico" style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="folder" size={18} /></span>
            Nouveau projet
          </button>
        </div>
      </section>
    ),
  };

  const moveModule = (i: number, dir: -1 | 1) => {
    const list = [...settings.homeModules];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    updateSettings({ homeModules: list });
  };

  return (
    <div className="screen">
      <div className="top" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="eyebrow">{formatLong()}</div>
          <h1 className="title-xl">{greeting()}{settings.firstName ? ` ${settings.firstName}` : ''}</h1>
          <SyncBadge />
        </div>
        <button className="icon-btn" aria-label="Personnaliser l'accueil" onClick={() => setCustomize(true)}>
          <Icon name="settings" size={20} />
        </button>
      </div>

      {isIos && !standalone && !hideInstall && (
        <div className="banner" style={{ marginBottom: 14 }}>
          <Icon name="share" size={22} />
          <div className="grow">
            <b>Installe Klerora - Projets sur ton iPhone</b>
            <div className="small" style={{ marginTop: 2 }}>Dans Safari, touche Partager puis « Sur l'écran d'accueil ». L'app s'ouvrira en plein écran et fonctionnera hors connexion.</div>
          </div>
          <button aria-label="Masquer" onClick={() => { localStorage.setItem('loop01-hide-install', '1'); setHideInstall(true); }}><Icon name="close" size={18} /></button>
        </div>
      )}

      {!settings.firstName && (
        <div className="card pad" style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Comment veux-tu qu'on t'appelle ?</div>
          <div className="row">
            <input className="input grow" placeholder="Ton prénom" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && updateSettings({ firstName: name.trim() })} />
            <button className="btn" disabled={!name.trim()} onClick={() => updateSettings({ firstName: name.trim() })}>OK</button>
          </div>
        </div>
      )}

      <div className="stats">
        <button className="card stat" style={{ textAlign: 'left' }} onClick={() => go('taches', { view: 'jour' })}>
          <b>{dueToday.length}</b>
          <span>aujourd'hui</span>
        </button>
        <button className="card stat" style={{ textAlign: 'left' }} onClick={() => go('taches', { view: 'retard' })}>
          <b style={{ color: late.length ? 'var(--danger)' : undefined }}>{late.length}</b>
          <span>en retard</span>
        </button>
        <button className="card stat" style={{ textAlign: 'left' }} onClick={() => go('projets')}>
          <b>{active.length}</b>
          <span>projets actifs</span>
        </button>
      </div>

      {settings.homeModules.filter((m) => m.visible).map((m) => modules[m.key])}

      {customize && (
        <Sheet title="Personnaliser l'accueil" onClose={() => setCustomize(false)} right={<button className="btn ghost" style={{ padding: 0, height: 40 }} onClick={() => setCustomize(false)}>OK</button>}>
          <p className="muted small" style={{ marginTop: 0 }}>Choisis les blocs affichés et leur ordre.</p>
          <div className="card list">
            {settings.homeModules.map((m, i) => (
              <div key={m.key} className="menu-row">
                <div className="reorder">
                  <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Monter" disabled={i === 0} onClick={() => moveModule(i, -1)}><Icon name="up" size={18} /></button>
                  <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Descendre" disabled={i === settings.homeModules.length - 1} onClick={() => moveModule(i, 1)}><Icon name="down" size={18} /></button>
                </div>
                <span className="grow" style={{ fontWeight: 500 }}>{HOME_MODULE_LABEL[m.key]}</span>
                <Switch
                  label={`Afficher ${HOME_MODULE_LABEL[m.key]}`}
                  on={m.visible}
                  onChange={(v) => updateSettings({ homeModules: settings.homeModules.map((x) => (x.key === m.key ? { ...x, visible: v } : x)) })}
                />
              </div>
            ))}
          </div>
          <p className="muted small">Budget, factures, rappels et documents viendront s'ajouter ici avec les prochains modules.</p>
        </Sheet>
      )}

      <button className="fab" aria-label="Nouvelle tâche" onClick={() => setTaskOpen('new')}>
        <Icon name="plus" size={26} />
      </button>
      {taskOpen && <TaskEditor task={taskOpen === 'new' ? null : taskOpen} onClose={() => setTaskOpen(null)} />}
      {newProject && <ProjectEditor onClose={() => setNewProject(false)} onCreated={(id) => go('projets', { projectId: id })} />}
    </div>
  );
}
