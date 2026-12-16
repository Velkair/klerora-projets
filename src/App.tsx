// Coquille de l'application : thème, navigation par onglets, écrans
import { useEffect, useState } from 'react';
import { useStore } from './data/store';
import { Icon } from './ui/components/Icon';
import { Toasts } from './ui/components/ui';
import { HomeScreen } from './ui/screens/Home';
import { MoreScreen } from './ui/screens/More';
import { ProjectDetail, ProjectsScreen } from './ui/screens/Projects';
import { TasksScreen } from './ui/screens/Tasks';

type Tab = 'accueil' | 'projets' | 'taches' | 'plus';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'accueil', label: 'Accueil', icon: 'home' },
  { key: 'projets', label: 'Projets', icon: 'folder' },
  { key: 'taches', label: 'Tâches', icon: 'check' },
  { key: 'plus', label: 'Plus', icon: 'more' },
];

function useTheme(theme: 'auto' | 'clair' | 'sombre') {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'sombre' || (theme === 'auto' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'sombre' : 'clair';
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#121815' : '#FAF8F3'));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

export default function App() {
  const { ready, error, settings } = useStore();
  const [tab, setTab] = useState<Tab>('accueil');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [taskView, setTaskView] = useState<'jour' | 'retard' | undefined>(undefined);
  const [taskKey, setTaskKey] = useState(0);
  useTheme(settings.theme);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, projectId]);

  if (!ready) {
    return (
      <div className="loader">
        <div className="ring" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="screen">
        <div className="card pad" style={{ marginTop: 40 }}>
          <b>Oups</b>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  const go = (t: 'projets' | 'taches' | 'plus', opts?: { projectId?: string; view?: 'jour' | 'retard' }) => {
    setTab(t);
    setProjectId(opts?.projectId ?? null);
    if (t === 'taches') {
      setTaskView(opts?.view);
      setTaskKey((k) => k + 1);
    }
  };

  return (
    <div className="app">
      {tab === 'accueil' && <HomeScreen go={go} />}
      {tab === 'projets' && (projectId ? <ProjectDetail id={projectId} onBack={() => setProjectId(null)} /> : <ProjectsScreen onOpen={setProjectId} />)}
      {tab === 'taches' && <TasksScreen key={taskKey} initialView={taskView} />}
      {tab === 'plus' && <MoreScreen />}

      <Toasts />
      <nav className="tabbar" aria-label="Navigation principale">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`tab ${tab === t.key ? 'active' : ''}`}
            aria-current={tab === t.key ? 'page' : undefined}
            onClick={() => {
              if (t.key === 'projets' && tab === 'projets') setProjectId(null);
              if (t.key === 'taches') { setTaskView(undefined); setTaskKey((k) => k + 1); }
              setTab(t.key);
            }}
          >
            <Icon name={t.icon} size={24} stroke={tab === t.key ? 2.3 : 1.8} />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
