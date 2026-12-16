// Composants partagés : feuille modale, confirmation, progression, interrupteur…
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { useStore } from '../../data/store';

export function Sheet({ title, onClose, children, right }: { title: string; onClose: () => void; children: ReactNode; right?: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <button className="btn ghost" style={{ padding: 0, height: 40, minWidth: 64, justifyContent: 'flex-start' }} onClick={onClose}>
            Annuler
          </button>
          <h2>{title}</h2>
          <div style={{ minWidth: 64, display: 'flex', justifyContent: 'flex-end' }}>{right}</div>
        </div>
        {children}
      </div>
    </>
  );
}

export function Confirm({ title, text, confirmLabel = 'Supprimer', onConfirm, onClose }: { title: string; text: string; confirmLabel?: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <>
      <div className="backdrop" style={{ zIndex: 70 }} onClick={onClose} />
      <div className="sheet" style={{ zIndex: 71 }} role="alertdialog" aria-modal="true">
        <div className="sheet-handle" />
        <h2 className="title-l" style={{ fontSize: 20, textAlign: 'center', marginTop: 4 }}>{title}</h2>
        <p className="muted" style={{ textAlign: 'center', margin: '8px 0 18px' }}>{text}</p>
        <div className="stack">
          <button
            className="btn danger block"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </button>
          <button className="btn secondary block" onClick={onClose}>
            Annuler
          </button>
        </div>
      </div>
    </>
  );
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${value}%` }} />
    </div>
  );
}

export function Ring({ value, size = 64 }: { value: number; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className="big-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`${value} %`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth="7" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--sage)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value / 100)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 0.5s ease' }}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size / 4.2} fontWeight="700" fill="var(--text)">
        {value}%
      </text>
    </svg>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone === 'error' ? 'error' : ''}`}>
          <span>{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action?.();
                dismissToast(t.id);
              }}
            >
              {t.actionLabel}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card empty">
      <b>{title}</b>
      <div>{text}</div>
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

/** Ligne glissable : glisser vers la gauche révèle des actions. */
export function Swipeable({ children, actions }: { children: ReactNode; actions: { label: string; icon: string; color: string; onClick: () => void }[] }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; base: number; locked?: 'h' | 'v' } | null>(null);
  const width = actions.length * 84;
  return (
    <div className="swipe">
      <div className="task-actions" aria-hidden={dx === 0}>
        {actions.map((a) => (
          <button
            key={a.label}
            style={{ background: a.color }}
            tabIndex={dx === 0 ? -1 : 0}
            onClick={() => {
              setDx(0);
              a.onClick();
            }}
          >
            <Icon name={a.icon} size={20} />
            {a.label}
          </button>
        ))}
      </div>
      <div
        style={{ transform: `translateX(${dx}px)`, transition: start.current ? 'none' : undefined, position: 'relative', zIndex: 1 }}
        onTouchStart={(e) => {
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, base: dx };
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const mx = e.touches[0].clientX - s.x;
          const my = e.touches[0].clientY - s.y;
          if (!s.locked) {
            if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
            s.locked = Math.abs(mx) > Math.abs(my) ? 'h' : 'v';
          }
          if (s.locked !== 'h') return;
          setDx(Math.max(-width, Math.min(0, s.base + mx)));
        }}
        onTouchEnd={() => {
          const s = start.current;
          start.current = null;
          if (!s || s.locked !== 'h') return;
          setDx((d) => (d < -width / 2 ? -width : 0));
        }}
        onClickCapture={(e) => {
          if (dx !== 0) {
            e.stopPropagation();
            e.preventDefault();
            setDx(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
