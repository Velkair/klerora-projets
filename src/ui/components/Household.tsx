// Foyer partagé : créer, rejoindre, inviter, voir l'état de la synchronisation
import { useEffect, useState } from 'react';
import { useStore } from '../../data/store';
import * as sync from '../../services/sync';
import type { Member, SyncState } from '../../services/sync';
import { Icon } from './Icon';
import { Confirm, Field, Sheet } from './ui';

export function useSync(): SyncState {
  const [s, setS] = useState(sync.getState());
  useEffect(() => sync.subscribe(setS), []);
  return s;
}

function ago(iso: string | null): string {
  if (!iso) return 'jamais';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 10) return "à l'instant";
  if (s < 60) return `il y a ${s} s`;
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function SyncBadge() {
  const s = useSync();
  if (!s.household) return null;
  const map = {
    ok: { t: 'Synchronisé', c: 'accent' },
    syncing: { t: 'Synchronisation…', c: '' },
    offline: { t: s.pending ? `Hors ligne · ${s.pending} en attente` : 'Hors ligne', c: 'warning' },
    error: { t: 'Synchro à vérifier', c: 'danger' },
    off: { t: 'Partagé', c: '' },
  } as const;
  const v = map[s.status];
  return (
    <span className={`chip ${v.c}`} style={{ marginTop: 6 }}>
      <Icon name="repeat" size={13} /> {v.t}
    </span>
  );
}

export function HouseholdSection() {
  const { settings, toast } = useStore();
  const s = useSync();
  const [mode, setMode] = useState<null | 'create' | 'join'>(null);
  const [name, setName] = useState('Notre foyer');
  const [me, setMe] = useState(settings.firstName);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mem, setMem] = useState<Member[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!s.household) return;
    sync.members().then(setMem).catch(() => {});
  }, [s.household, s.lastSync]);

  if (!s.configured) return null;

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      setMode(null);
      toast({ text: ok });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const shareCode = async () => {
    if (!s.household) return;
    const text = `Rejoins notre foyer sur Klerora - Projets : ouvre https://velkair.github.io/klerora-projets/ puis Plus → Rejoindre un foyer, avec le code ${s.household.code}`;
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(s.household.code);
      toast({ text: 'Code copié' });
    } catch {
      toast({ text: `Code : ${s.household.code}` });
    }
  };

  if (!s.household) {
    return (
      <>
        <div className="section-title">Foyer partagé</div>
        <div className="card pad stack" style={{ gap: 12 }}>
          <div className="muted small">Partage tes projets et tâches avec ta famille : chacun voit les mêmes écrans, mis à jour en temps réel.</div>
          <div className="grid2">
            <button className="btn" onClick={() => { setErr(null); setMode('create'); }}>Créer un foyer</button>
            <button className="btn secondary" onClick={() => { setErr(null); setMode('join'); }}>Rejoindre</button>
          </div>
        </div>
        {mode && (
          <Sheet title={mode === 'create' ? 'Créer un foyer' : 'Rejoindre un foyer'} onClose={() => !busy && setMode(null)}>
            <div className="stack">
              {mode === 'create' ? (
                <>
                  <Field label="Nom du foyer">
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  </Field>
                  <div className="muted small">Tes projets et tâches actuels seront partagés avec les personnes qui rejoindront le foyer.</div>
                </>
              ) : (
                <>
                  <Field label="Code d'invitation">
                    <input className="input" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }} placeholder="FOYER-XXXXXX" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" />
                  </Field>
                  <div className="muted small">Le code se trouve dans Plus → Foyer partagé, sur le téléphone qui a créé le foyer. Ce que tu as déjà sur ce téléphone sera ajouté au foyer.</div>
                </>
              )}
              <Field label="Ton prénom (visible par le foyer)">
                <input className="input" value={me} placeholder="Ton prénom" onChange={(e) => setMe(e.target.value)} />
              </Field>
              {err && <div className="banner" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>{err}</div>}
              <button
                className="btn block"
                disabled={busy || !me.trim() || (mode === 'join' && code.trim().length < 6)}
                onClick={() =>
                  mode === 'create'
                    ? run(() => sync.createHousehold(name, me), 'Foyer créé : invite ta famille avec le code')
                    : run(() => sync.joinHousehold(code, me), 'Bienvenue dans le foyer')
                }
              >
                {busy ? 'Connexion…' : mode === 'create' ? 'Créer le foyer' : 'Rejoindre le foyer'}
              </button>
            </div>
          </Sheet>
        )}
      </>
    );
  }

  return (
    <>
      <div className="section-title">Foyer partagé</div>
      <div className="card pad stack" style={{ gap: 14 }}>
        <div className="row">
          <div className="grow">
            <div style={{ fontWeight: 700, fontSize: 17 }}>{s.household.name}</div>
            <div className="muted small">
              {s.status === 'syncing' ? 'Synchronisation…' : s.status === 'offline' ? 'Hors ligne : les changements partiront au retour du réseau' : `Dernière synchro ${ago(s.lastSync)}`}
              {s.pending > 0 && s.status !== 'syncing' ? ` · ${s.pending} en attente` : ''}
            </div>
          </div>
          <button className="icon-btn" aria-label="Synchroniser maintenant" onClick={() => void sync.syncNow()}>
            <Icon name="repeat" size={18} />
          </button>
        </div>
        {s.status === 'error' && s.error && <div className="banner" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>{s.error}</div>}
        <div>
          <div className="muted small" style={{ marginBottom: 6 }}>Membres</div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {mem.map((m) => (
              <span key={m.user_id} className="chip accent">
                {m.display_name || 'Sans nom'}
                {m.user_id === s.userId ? ' (moi)' : ''}
              </span>
            ))}
            {mem.length === 0 && <span className="muted small">…</span>}
          </div>
        </div>
        <div>
          <div className="muted small" style={{ marginBottom: 6 }}>Code d'invitation</div>
          <div className="row">
            <div className="input grow" style={{ fontWeight: 700, letterSpacing: '0.1em', display: 'flex', alignItems: 'center' }}>{s.household.code}</div>
            <button className="btn secondary" onClick={shareCode}>
              <Icon name="share" size={18} /> Inviter
            </button>
          </div>
        </div>
        <button className="link" style={{ color: 'var(--danger)', textAlign: 'left' }} onClick={() => setConfirmLeave(true)}>
          Quitter le foyer
        </button>
      </div>
      {confirmLeave && (
        <Confirm
          title="Quitter le foyer ?"
          text="Tes données restent sur ce téléphone, mais tu ne verras plus les modifications des autres membres. Tu pourras revenir avec le code."
          confirmLabel="Quitter"
          onConfirm={async () => {
            await sync.leaveHousehold();
            toast({ text: 'Tu as quitté le foyer' });
          }}
          onClose={() => setConfirmLeave(false)}
        />
      )}
    </>
  );
}
