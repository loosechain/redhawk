import { useApp } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../ui.js';

export function Scorecard() {
  const { current } = useApp();
  const { data, loading } = useAsync(() => current ? api.scorecard(current.id) : Promise.resolve(null), [current?.id]);
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const s = data!;
  const total = s.prevented + s.detected + s.missed || 1;

  return (
    <>
      <PageHeader title="Purple-team scorecard" source="CC correlation (engine action log × SIEM/EDR)"
        sub="Detection lives in the Command Center, not the engine. Each action is correlated to prevented / detected / missed; MTTD and ATT&CK coverage are derived. Every number drills down to the evidence behind it." />
      <div className="grid c4" style={{ marginBottom: 14 }}>
        <div className="tile"><div className="k">Prevented</div><div className="v" style={{ color: 'var(--good)' }}>{s.prevented}</div></div>
        <div className="tile"><div className="k">Detected</div><div className="v" style={{ color: 'var(--info)' }}>{s.detected}</div></div>
        <div className="tile"><div className="k">Missed</div><div className="v" style={{ color: 'var(--crit)' }}>{s.missed}</div></div>
        <div className="tile"><div className="k">MTTD</div><div className="v">{s.mttd_seconds ?? '—'}<small>s</small></div></div>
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
                <td>{c.tactic}</td>
                <td className="mono">{c.detected} / {c.total}</td>
                <td><div className="bar" style={{ width: 160 }}><i style={{ width: `${(c.detected / c.total) * 100}%`, background: c.detected === c.total ? 'var(--good)' : c.detected === 0 ? 'var(--crit)' : 'var(--info)' }} /></div></td>
              </tr>
            ))}
            {!s.coverage.length && <tr><td colSpan={3}><div className="empty">No ran actions yet.</div></td></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}
