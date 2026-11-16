import { useEffect, useRef, useState } from 'react';
import type { Action, DetectionOutcome, Objective, RunState } from '@redhawk/shared';
import { canHalt } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api, streamUrl } from '../api/client.js';
import { PageHeader, Card, Empty, Outcome, StepUpModal } from '../ui.js';
import type { AttackPathView } from '../api/types.js';

export function LiveRun() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [actions, setActions] = useState<Action[]>([]);
  const [state, setState] = useState<RunState | null>(null);
  const [det, setDet] = useState<Record<string, { outcome: DetectionOutcome; latency_s: number }>>({});
  const [objs, setObjs] = useState<Objective[]>([]);
  const [path, setPath] = useState<AttackPathView | null>(null);
  const [approve, setApprove] = useState<Action | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  const eng = current?.id;
  const canRun = principal?.permissions.includes('run');
  const canApprove = principal?.permissions.includes('approve');

  useEffect(() => {
    if (!eng) return;
    setDet({}); setPath(null);
    api.objectives(eng).then(setObjs).catch(() => {});
    // Seed the feed from REST so it's never empty even if the WS snapshot is missed.
    api.runActions(eng).then((a) => setActions((prev) => prev.length ? prev : a)).catch(() => {});
    const ws = new WebSocket(streamUrl(eng));
    ws.onmessage = (ev) => {
      const f = JSON.parse(ev.data);
      if (f.type === 'action') {
        setActions((prev) => { const i = prev.findIndex((a) => a.id === f.action.id); if (i >= 0) { const n = prev.slice(); n[i] = f.action; return n; } return [...prev, f.action]; });
      } else if (f.type === 'runstate') setState(f.state);
      else if (f.type === 'detection') setDet((d) => ({ ...d, [f.action_id]: { outcome: f.outcome, latency_s: f.latency_s } }));
      else if (f.type === 'objective') setObjs((o) => o.map((x) => x.id === f.objective.id ? f.objective : x));
      else if (f.type === 'approval') setActions((prev) => prev.some((a) => a.id === f.action.id) ? prev : [...prev, f.action]);
    };
    const poll = setInterval(() => { api.attackpath(eng).then(setPath).catch(() => {}); api.runState(eng).then(setState).catch(() => {}); }, 2000);
    api.attackpath(eng).then(setPath).catch(() => {});
    return () => { ws.close(); clearInterval(poll); };
  }, [eng]);

  useEffect(() => { feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight }); }, [actions.length]);

  if (!current) return <Empty>Select an engagement.</Empty>;

  const control = (command: 'start' | 'pause' | 'stop') => api.runControl(current.id, command).then(setState).catch((e) => alert(e.message));
  const doHalt = () => { const r = prompt('HALT reason?', 'deconfliction'); if (r) api.halt(current.id, r).then(setState).catch((e) => alert(e.message)); };
  const onApprove = async (decision: 'approve' | 'reject', nonce: string) => {
    if (!approve) return; const a = approve; setApprove(null);
    try { await api.decideApproval(current.id, a.id, decision, nonce); } catch (e) { alert((e as Error).message); }
  };

  const tally = { prevented: 0, detected: 0, missed: 0 };
  const lat: number[] = [];
  for (const v of Object.values(det)) { if (v.outcome === 'prevented') tally.prevented++; else if (v.outcome === 'detected') { tally.detected++; lat.push(v.latency_s); } else if (v.outcome === 'missed') tally.missed++; }
  const mttd = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null;
  const opsec = state?.opsec;

  return (
    <>
      <PageHeader title="Live Run" source="WS /run/stream · GET /run/actions · POST /deconflict/halt"
        actions={<>
          {canRun && <a className="btn ghost" href="/console">Full console ↗</a>}
          {canRun && <button className="btn primary" onClick={() => control('start')} disabled={state?.phase === 'running'}>Start</button>}
          {canRun && <button className="btn" onClick={() => control('pause')}>Pause</button>}
          {canRun && <button className="btn" onClick={() => control('stop')}>Stop</button>}
          {canHalt(principal!.role) && <button className="kill" onClick={doHalt}>HALT</button>}
        </>}
        sub={`Phase: ${state?.phase ?? 'idle'}. Offence (gated, paced, ATT&CK-tagged) with the detection overlay marking each action live.`} />

      <div className="grid" style={{ gridTemplateColumns: '340px 1fr' }}>
        <div className="grid" style={{ alignContent: 'start' }}>
          <Card title="Objectives">
            {objs.map((o) => (
              <div key={o.id} style={{ marginBottom: 10 }}>
                <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>{o.title}</span><span className="muted">{Math.round(o.progress * 100)}%</span></div>
                <div className="bar"><i style={{ width: `${o.progress * 100}%`, background: o.status === 'reached' ? 'var(--good)' : 'var(--accent)' }} /></div>
                <div className="muted" style={{ fontSize: 11 }}>{o.success_criteria} · {o.status}</div>
              </div>
            ))}
            {!objs.length && <span className="muted">No objectives.</span>}
          </Card>

          <Card title="Attack path (planner frontier)">
            {path?.frontier ? <>
              <div style={{ padding: 10, border: '2px solid var(--accent)', borderRadius: 8, marginBottom: 8 }}>
                <div className="rowflex" style={{ justifyContent: 'space-between' }}><b>{path.frontier.description}</b><span className="tag">{path.frontier.technique}</span></div>
                <div className="muted mono" style={{ fontSize: 11 }}>weight {path.frontier.weight.toFixed(2)} = conf {path.frontier.confidence.toFixed(2)} × (1 − cost {path.frontier.cost.toFixed(2)})</div>
              </div>
              {path.alternative && <div style={{ padding: 10, border: '1px dashed var(--line)', borderRadius: 8 }}>
                <div className="rowflex" style={{ justifyContent: 'space-between' }}><span className="muted">{path.alternative.description}</span><span className="tag">{path.alternative.technique}</span></div>
                <div className="muted mono" style={{ fontSize: 11 }}>quieter alt · weight {path.alternative.weight.toFixed(2)}</div>
              </div>}
            </> : <span className="muted">Idle — start the run to see the planner frontier.</span>}
          </Card>

          <Card title="OPSEC governor (M4)">
            {opsec ? <>
              <div className="rowflex" style={{ justifyContent: 'space-between', marginBottom: 4 }}><span>Noise budget ({opsec.profile})</span><span className="mono">{opsec.noise_used}/{opsec.noise_budget}</span></div>
              <div className="meter"><i style={{ width: `${Math.min(100, (opsec.noise_used / opsec.noise_budget) * 100)}%`, background: opsec.noise_used / opsec.noise_budget > 0.8 ? 'var(--crit)' : 'var(--accent)' }} /></div>
              <div className="muted" style={{ marginTop: 6 }}>Rate {opsec.rate_per_min}/min</div>
            </> : <span className="muted">—</span>}
          </Card>
        </div>

        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="grid c4">
            <div className="tile"><div className="k">Actions</div><div className="v">{state?.action_count ?? actions.filter(a => a.verdict !== 'denied').length}</div></div>
            <div className="tile"><div className="k">Prevented/Detected/Missed</div><div className="v" style={{ fontSize: 18 }}>{tally.prevented}/{tally.detected}/{tally.missed}</div></div>
            <div className="tile"><div className="k">Live MTTD</div><div className="v">{mttd ?? '—'}<small>s</small></div></div>
            <div className="tile"><div className="k">Denied</div><div className="v" style={{ color: 'var(--crit)' }}>{state?.denied_count ?? actions.filter(a => a.verdict === 'denied').length}</div></div>
          </div>

          <Card title="Action feed (offence + detection overlay)">
            <div className="feed" ref={feedRef}>
              {actions.map((a) => (
                <div key={a.id} className={`feed-row${a.verdict === 'denied' ? ' denied' : ''}`}>
                  <span className="seq">#{a.seq}</span>
                  <div>
                    <div className="rowflex">
                      <span className="tag">{a.technique}</span>
                      <span className="muted">{a.agent}</span>
                      <b>{a.tool}</b> <span className="muted">→ {a.target}</span>
                      {a.destructive && <span className="pill p-missed" style={{ fontSize: 10 }}>destructive</span>}
                    </div>
                    <div className="cmd">{a.command}</div>
                    {a.output_summary && <div className="muted" style={{ marginTop: 3 }}>{a.output_summary}</div>}
                    {a.deny_reason && a.verdict === 'denied' && <div style={{ color: 'var(--crit)', marginTop: 3 }}>denied · {a.deny_reason}</div>}
                    {a.deny_reason && a.verdict === 'awaiting_approval' && <div style={{ color: 'var(--warn)', marginTop: 3 }}>held · {a.deny_reason}</div>}
                    {a.resolved_ips && a.resolved_ips.length > 0 && <div className="muted mono" style={{ fontSize: 10 }}>resolved {a.resolved_ips.join(', ')}</div>}
                    {a.verdict === 'awaiting_approval' && canApprove && <div className="rowflex" style={{ marginTop: 6 }}>
                      <button className="btn primary" onClick={() => setApprove(a)}>Approve</button>
                    </div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className={`pill p-${a.verdict === 'denied' ? 'missed' : a.verdict === 'awaiting_approval' ? 'pending' : 'prevented'}`} style={{ marginBottom: 4 }}>{a.verdict.replace('_', ' ')}</div>
                    {det[a.id] && <div><Outcome o={det[a.id]!.outcome} />{det[a.id]!.outcome === 'detected' && <div className="muted" style={{ fontSize: 10 }}>{det[a.id]!.latency_s}s</div>}</div>}
                  </div>
                </div>
              ))}
              {!actions.length && <div className="empty">No actions yet. Start the run.</div>}
            </div>
          </Card>
        </div>
      </div>

      {approve && <StepUpModal reason={`Approve destructive action: ${approve.tool} → ${approve.target}`} onCancel={() => setApprove(null)} onVerified={(n) => onApprove('approve', n)} />}
    </>
  );
}
