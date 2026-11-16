import { useState } from 'react';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, Outcome, useAsync } from '../ui.js';

export function Scorecard() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const canAnnotate = principal?.role === 'blue' || principal?.role === 'lead';

  const { data, loading, reload } = useAsync(() => current
    ? Promise.all([api.scorecard(current.id), api.detectionActions(current.id)])
    : Promise.resolve(null), [current?.id]);

  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const [s, rows] = data!;
  const total = s.prevented + s.detected + s.missed || 1;

  const annotate = async (actionId: string, body: { seen?: boolean; triaged?: boolean; response_action?: string }) => {
    await api.annotate(actionId, body); reload();
  };

  return (
    <>
      <PageHeader title="Purple-team scorecard" source="CC correlation (engine action log × SIEM/EDR)"
        sub="Detection lives in the Command Center, not the engine. Each action is correlated to prevented / detected / missed; MTTD and ATT&CK coverage are derived. SOC annotations add the response-time metric." />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(5,1fr)', marginBottom: 14 }}>
        <div className="tile"><div className="k">Prevented</div><div className="v" style={{ color: 'var(--good)' }}>{s.prevented}</div></div>
        <div className="tile"><div className="k">Detected</div><div className="v" style={{ color: 'var(--info)' }}>{s.detected}</div></div>
        <div className="tile"><div className="k">Missed</div><div className="v" style={{ color: 'var(--crit)' }}>{s.missed}</div></div>
        <div className="tile"><div className="k">MTTD</div><div className="v">{s.mttd_seconds ?? '—'}<small>s</small></div></div>
        <div className="tile"><div className="k">Response time</div><div className="v">{s.response_seconds ?? '—'}<small>s</small></div></div>
      </div>

      <Card title="Outcome distribution">
        <div style={{ display: 'flex', height: 28, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--line)' }}>
          <div style={{ width: `${(s.prevented / total) * 100}%`, background: 'var(--good)' }} />
          <div style={{ width: `${(s.detected / total) * 100}%`, background: 'var(--info)' }} />
          <div style={{ width: `${(s.missed / total) * 100}%`, background: 'var(--crit)' }} />
        </div>
        <div className="rowflex" style={{ marginTop: 8 }}><span className="pill p-prevented">prevented</span><span className="pill p-detected">detected</span><span className="pill p-missed">missed</span></div>
      </Card>

      <Card title="ATT&CK coverage by tactic">
        <table className="tbl">
          <thead><tr><th>Tactic</th><th>Detected / Ran</th><th>Coverage</th></tr></thead>
          <tbody>
            {s.coverage.map((c) => (
              <tr key={c.tactic}>
                <td>{c.tactic}</td><td className="mono">{c.detected} / {c.total}</td>
                <td><div className="bar" style={{ width: 160 }}><i style={{ width: `${(c.detected / c.total) * 100}%`, background: c.detected === c.total ? 'var(--good)' : c.detected === 0 ? 'var(--crit)' : 'var(--info)' }} /></div></td>
              </tr>
            ))}
            {!s.coverage.length && <tr><td colSpan={3}><div className="empty">No ran actions yet.</div></td></tr>}
          </tbody>
        </table>
      </Card>

      <Card title={`Per-action detail & SOC annotation${canAnnotate ? '' : ' (read-only for your role)'}`}>
        <table className="tbl">
          <thead><tr><th>#</th><th>Action</th><th>ATT&CK</th><th>Outcome</th><th>Latency</th><th>SOC annotation</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const a = r.annotation;
              return (
                <tr key={r.action.id}>
                  <td className="mono">{r.action.seq}</td>
                  <td><b>{r.action.tool}</b><div className="muted mono" style={{ fontSize: 11 }}>{r.action.target}</div></td>
                  <td><span className="tag">{r.action.technique}</span></td>
                  <td><Outcome o={r.outcome} /></td>
                  <td className="muted">{r.outcome === 'detected' ? `${r.latency_s}s` : '—'}</td>
                  <td>
                    <div className="rowflex" style={{ gap: 6 }}>
                      {a?.seen && <span className="pill p-detected" style={{ fontSize: 10 }}>seen</span>}
                      {a?.triaged && <span className="pill p-prevented" style={{ fontSize: 10 }}>triaged</span>}
                      {a?.response_action && <span className="chip" style={{ fontSize: 11 }}>↳ {a.response_action}</span>}
                      {!a && !canAnnotate && <span className="muted">—</span>}
                    </div>
                    {canAnnotate && (
                      <div className="rowflex" style={{ gap: 6, marginTop: 6 }}>
                        {!a?.seen && <button className="linkbtn" onClick={() => annotate(r.action.id, { seen: true })}>mark seen</button>}
                        {!a?.triaged && <button className="linkbtn" onClick={() => annotate(r.action.id, { triaged: true })}>triage</button>}
                        <input className="sel" style={{ flex: 1, minWidth: 120 }} placeholder="response action…" value={draft[r.action.id] ?? ''} onChange={(e) => setDraft({ ...draft, [r.action.id]: e.target.value })} />
                        <button className="linkbtn" disabled={!draft[r.action.id]} onClick={() => { annotate(r.action.id, { response_action: draft[r.action.id] }); setDraft({ ...draft, [r.action.id]: '' }); }}>log response</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6}><div className="empty">No ran actions to annotate yet.</div></td></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}
