// Plus : paramètres, catégories, sauvegarde, modules à venir
import { useRef, useState } from 'react';
import { useStore } from '../../data/store';
import { Icon } from '../components/Icon';
import { Confirm, Segmented, Sheet } from '../components/ui';
import type { Settings } from '../../data/types';
import { HouseholdSection, useSync } from '../components/Household';

const APP_VERSION = '0.3.0';

function CategoriesSheet({ kind, onClose }: { kind: 'projectCategories' | 'taskCategories'; onClose: () => void }) {
  const { settings, updateSettings } = useStore();
  const [val, setVal] = useState('');
  const list = settings[kind];
  const add = () => {
    const v = val.trim();
    if (!v || list.includes(v)) return;
    updateSettings({ [kind]: [...list, v] } as Partial<Settings>);
    setVal('');
  };
  return (
    <Sheet title={kind === 'projectCategories' ? 'Catégories de projets' : 'Catégories de tâches'} onClose={onClose} right={<button className="btn ghost" style={{ padding: 0, height: 40 }} onClick={onClose}>OK</button>}>
      <div className="card list">
        {list.map((c) => (
          <div key={c} className="menu-row">
            <span className="grow">{c}</span>
            <button className="muted" aria-label={`Supprimer ${c}`} onClick={() => updateSettings({ [kind]: list.filter((x) => x !== c) } as Partial<Settings>)}>
              <Icon name="trash" size={18} />
            </button>
          </div>
        ))}
        {list.length === 0 && <div className="menu-row muted">Aucune catégorie.</div>}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <input className="input grow" placeholder="Nouvelle catégorie" value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" disabled={!val.trim()} onClick={add}>Ajouter</button>
      </div>
      <p className="muted small">Supprimer une catégorie ne modifie pas les éléments qui l'utilisent déjà.</p>
    </Sheet>
  );
}

export function MoreScreen() {
  const { settings, updateSettings, exportData, importData, resetAll, toast, projects, tasks } = useStore();
  const [cats, setCats] = useState<null | 'projectCategories' | 'taskCategories'>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const [nameEdit, setNameEdit] = useState(settings.firstName);
  const fileRef = useRef<HTMLInputElement>(null);
  const syncState = useSync();

  const doExport = async () => {
    const json = exportData();
    const fname = `klerora-projets-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], fname, { type: 'application/json' });
    try {
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Sauvegarde Klerora - Projets' });
        return;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast({ text: 'Sauvegarde téléchargée' });
  };

  const soon = [
    { icon: 'wallet', label: 'Mon budget', text: 'Revenus, dépenses, factures, abonnements, épargne' },
    { icon: 'house', label: 'Ma maison', text: 'Inventaire, entretien, courses, travaux' },
    { icon: 'doc', label: 'Mes documents', text: 'Coffre protégé par Face ID, scan, expirations' },
    { icon: 'calendar', label: 'Calendrier et rappels', text: 'Vues jour/semaine/mois, notifications' },
    { icon: 'spark', label: 'Assistant', text: 'Demandes en langage naturel' },
    ...(syncState.configured ? [] : [{ icon: 'repeat', label: 'Compte et synchronisation', text: 'Plusieurs appareils, partage' }]),
  ];

  return (
    <div className="screen">
      <div className="top">
        <h1 className="title-xl">Plus</h1>
      </div>

      <div className="section-title">Profil</div>
      <div className="card pad stack" style={{ gap: 10 }}>
        <label className="field">
          <span>Prénom affiché sur l'accueil</span>
          <div className="row">
            <input className="input grow" value={nameEdit} placeholder="Ton prénom" onChange={(e) => setNameEdit(e.target.value)} />
            <button className="btn secondary" disabled={nameEdit.trim() === settings.firstName} onClick={() => { updateSettings({ firstName: nameEdit.trim() }); toast({ text: 'Prénom enregistré' }); }}>OK</button>
          </div>
        </label>
      </div>

      <HouseholdSection />

      <div className="section-title">Apparence</div>
      <div className="card pad">
        <Segmented<Settings['theme']>
          value={settings.theme}
          onChange={(v) => updateSettings({ theme: v })}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'clair', label: 'Clair' },
            { value: 'sombre', label: 'Sombre' },
          ]}
        />
        <div className="muted small" style={{ marginTop: 8 }}>« Auto » suit le réglage de l'iPhone.</div>
      </div>

      <div className="section-title">Organisation</div>
      <div className="card list">
        <button className="menu-row" onClick={() => setCats('projectCategories')}>
          <span className="ico"><Icon name="folder" size={18} /></span>
          <span className="grow">Catégories de projets</span>
          <span className="muted small">{settings.projectCategories.length}</span>
          <Icon name="chevronR" size={18} />
        </button>
        <button className="menu-row" onClick={() => setCats('taskCategories')}>
          <span className="ico"><Icon name="list" size={18} /></span>
          <span className="grow">Catégories de tâches</span>
          <span className="muted small">{settings.taskCategories.length}</span>
          <Icon name="chevronR" size={18} />
        </button>
      </div>

      <div className="section-title">Mes données</div>
      <div className="card list">
        <button className="menu-row" onClick={doExport}>
          <span className="ico"><Icon name="download" size={18} /></span>
          <span className="grow">
            <span style={{ display: 'block' }}>Exporter une sauvegarde</span>
            <span className="muted small">{projects.length} projets · {tasks.length} tâches</span>
          </span>
        </button>
        <button className="menu-row" onClick={() => fileRef.current?.click()}>
          <span className="ico"><Icon name="upload" size={18} /></span>
          <span className="grow">Restaurer une sauvegarde</span>
        </button>
        <button className="menu-row" style={{ color: 'var(--danger)' }} onClick={() => setConfirmReset(true)}>
          <span className="ico" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}><Icon name="trash" size={18} /></span>
          <span className="grow">Effacer toutes les données</span>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setPendingImport(await f.text());
        }}
      />
      <div className="muted small" style={{ padding: '8px 4px 0' }}>
        {syncState.household
          ? 'Tes données sont sur ce téléphone et synchronisées avec ton foyer. Une sauvegarde exportée reste utile en cas de problème.'
          : "Tes données sont enregistrées uniquement sur cet appareil. Crée ou rejoins un foyer pour les synchroniser, et exporte une sauvegarde de temps en temps."}
      </div>

      <div className="section-title">Prochains modules</div>
      <div className="card list">
        {soon.map((s) => (
          <div key={s.label} className="menu-row soon" aria-disabled="true">
            <span className="ico"><Icon name={s.icon} size={18} /></span>
            <span className="grow">
              <span style={{ display: 'block', fontWeight: 500 }}>{s.label}</span>
              <span className="muted small">{s.text}</span>
            </span>
            <span className="chip">Bientôt</span>
          </div>
        ))}
      </div>

      <div className="muted small" style={{ textAlign: 'center', marginTop: 24 }}>Klerora - Projets · version {APP_VERSION}</div>

      {cats && <CategoriesSheet kind={cats} onClose={() => setCats(null)} />}
      {confirmReset && (
        <Confirm
          title="Tout effacer ?"
          text={syncState.household ? "Projets, tâches et réglages seront supprimés de cet appareil uniquement, et ce téléphone quittera le foyer. Les données du foyer restent chez les autres membres." : 'Projets, tâches, historique et réglages seront supprimés de cet appareil. Exporte une sauvegarde avant si tu veux pouvoir les récupérer.'}
          confirmLabel="Tout effacer"
          onConfirm={async () => {
            await resetAll();
            toast({ text: 'Données effacées' });
          }}
          onClose={() => setConfirmReset(false)}
        />
      )}
      {pendingImport && (
        <Confirm
          title="Restaurer cette sauvegarde ?"
          text="Les données actuelles de l'appareil seront remplacées par celles du fichier."
          confirmLabel="Restaurer"
          onConfirm={async () => {
            try {
              await importData(pendingImport);
              toast({ text: 'Sauvegarde restaurée' });
            } catch (err) {
              toast({ text: (err as Error).message || 'Fichier illisible', tone: 'error' });
            }
          }}
          onClose={() => setPendingImport(null)}
        />
      )}
    </div>
  );
}
