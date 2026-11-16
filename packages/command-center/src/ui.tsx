import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { EngagementStatus, Severity, DetectionOutcome } from '@redhawk/shared';
import { api } from './api/client.js';

export function PageHeader({ title, sub, source, actions }: { title: string; sub?: string; source?: string; actions?: ReactNode }) {
  return (
    <>
      <div className="page-h">
        <h1>{title}</h1>
        {source && <span className="wire">{source}</span>}
        {actions && <div className="ra">{actions}</div>}
      </div>
      {sub && <p className="sub">{sub}</p>}
    </>
  );
}

export function Tile({ k, v, unit }: { k: string; v: ReactNode; unit?: string }) {
  return <div className="tile"><div className="k">{k}</div><div className="v">{v}{unit && <small> {unit}</small>}</div></div>;
}

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="card">
      {title && <div className="rowflex" style={{ justifyContent: 'space-between', marginBottom: 8 }}><h3>{title}</h3>{right}</div>}
      {children}
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = {
  running: 'b-run', armed: 'b-armed', roe_pending: 'b-await', paused: 'b-paused', review: 'b-report',
  reporting: 'b-report', draft: 'b-draft', scoping: 'b-draft', closed: 'b-arch', retest: 'b-report', halted: 'b-halt',
};
export function StatusBadge({ status }: { status: EngagementStatus | string }) {
  return <span className={`badge ${STATUS_CLASS[status] ?? 'b-draft'}`}>{String(status).replace(/_/g, ' ')}</span>;
}

export function Sev({ s }: { s: Severity }) { return <span className={`sev s-${s}`}>{s}</span>; }

export function Outcome({ o }: { o: DetectionOutcome }) {
  return <span className={`pill p-${o}`}>{o}</span>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }

export function Loading() { return <div className="empty">Loading…</div>; }

export function Meter({ value, max, color }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return <div className="meter"><i style={{ width: `${pct}%`, background: color }} /></div>;
}

/** Step-up MFA modal: simulated re-confirm that returns a single-use nonce. */
export function StepUpModal({ reason, onCancel, onVerified }: { reason: string; onCancel: () => void; onVerified: (nonce: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { const { nonce } = await api.stepUp(reason); onVerified(nonce); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Step-up verification</h3>
        <p className="muted" style={{ marginBottom: 14 }}>
          {reason}. This action requires fresh MFA (single action, 5-minute window, single-use nonce).
          In this build the IdP re-auth is simulated — confirm to continue.
        </p>
        {err && <p className="muted" style={{ color: 'var(--crit)' }}>{err}</p>}
        <div className="rowflex" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
          <button className="btn primary" onClick={go} disabled={busy}>{busy ? 'Verifying…' : 'Confirm step-up'}</button>
        </div>
      </div>
    </div>
  );
}

/** Small hook: load data on mount / when deps change. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    setLoading(true);
    fn().then((d) => { if (mounted.current) { setData(d); setError(null); } })
      .catch((e) => { if (mounted.current) setError((e as Error).message); })
      .finally(() => { if (mounted.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

export const TECH = (t: string | null) => t ?? '—';
