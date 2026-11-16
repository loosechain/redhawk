import { useApp, useAuth } from '../../state.js';
import { api } from '../../api/client.js';
import { PageHeader, Card, Loading, useAsync } from '../../ui.js';

const FLOORS = ['local-only', 'in-region', 'frontier-allowed'];

export function ModelResidency() {
  const { current } = useApp();
  const { principal } = useAuth();
  const isAdmin = !!principal?.permissions.includes('admin');
  const { data, loading, reload } = useAsync(() => Promise.all([api.modelPolicy(), current ? api.modelCalls(current.id) : api.modelCalls()]), [current?.id]);
  if (loading) return <Loading />;
  const [policy, calls] = data ?? [null, []];

  const setFloor = async (floor: string) => { await api.setModelPolicy(floor); reload(); };
  const setStatus = async (id: string, status: string) => { await api.setProviderStatus(id, status); reload(); };

  return (
    <>
      <PageHeader title="Model & residency" source="GET/POST /model/policy · GET /model/calls · /model/providers"
        sub="Split-plane routing by content sensitivity. Confidential stays local; judgement may use an in-region frontier provider only after verified redaction. Provider fallback, then non-AI degrade. A session may only tighten the floor." />
      <div className="grid c3" style={{ marginBottom: 14 }}>
        <Card title="Residency floor">
          {isAdmin
            ? <select className="sel" style={{ width: '100%' }} value={policy?.residency_floor} onChange={(e) => setFloor(e.target.value)}>{FLOORS.map((f) => <option key={f} value={f}>{f}</option>)}</select>
            : <div className="tile" style={{ border: 'none', padding: 0 }}><div className="v" style={{ fontSize: 18 }}>{policy?.residency_floor}</div></div>}
          <p className="muted" style={{ marginTop: 8, fontSize: 11 }}>Per-engagement policy may only tighten this.</p>
        </Card>
        <div className="tile"><div className="k">Redaction</div><div className="v" style={{ fontSize: 18 }}>{policy?.redaction ? 'verified' : 'off'}</div></div>
        <div className="tile"><div className="k">Fail-closed</div><div className="v" style={{ fontSize: 18 }}>{policy?.fail_closed ? 'yes' : 'no'}</div></div>
      </div>

      <Card title="Providers">
        <table className="tbl">
          <thead><tr><th>Provider</th><th>Plane</th><th>Status</th><th>Zero-retention</th>{isAdmin && <th>Set status</th>}</tr></thead>
          <tbody>
            {policy?.providers.map((pr) => (
              <tr key={pr.id}>
                <td>{pr.name}</td><td>{pr.plane}</td>
                <td><span className={`pill ${pr.status === 'up' ? 'p-prevented' : pr.status === 'down' ? 'p-missed' : 'p-pending'}`}>{pr.status}</span></td>
                <td>{pr.zero_retention ? 'yes' : 'no'}</td>
                {isAdmin && <td><select className="sel" value={pr.status} onChange={(e) => setStatus(pr.id, e.target.value)}><option value="up">up</option><option value="degraded">degraded</option><option value="down">down</option></select></td>}
              </tr>
            ))}
          </tbody>
        </table>
        {isAdmin && <p className="muted" style={{ marginTop: 8, fontSize: 11 }}>Take the frontier provider down and start a run: M7 falls back to local, then to a non-AI degrade path if local is also down — never leaking, never silently proceeding.</p>}
      </Card>

      <Card title="Recent model calls (routed + redacted)">
        <table className="tbl">
          <thead><tr><th>Time</th><th>Plane</th><th>Sensitivity</th><th>Redacted</th><th>Secrets removed</th><th>Outcome</th></tr></thead>
          <tbody>
            {(calls ?? []).slice(-12).reverse().map((c) => (
              <tr key={c.id}>
                <td className="muted mono" style={{ fontSize: 11 }}>{new Date(c.ts).toLocaleTimeString()}</td>
                <td>{c.plane}</td><td>{c.sensitivity}</td><td>{c.redacted ? 'yes' : 'no'}</td><td>{c.secrets_removed}</td>
                <td><span className={`pill ${c.outcome === 'ok' ? 'p-prevented' : c.outcome === 'blocked' ? 'p-missed' : 'p-pending'}`}>{c.outcome}</span></td>
              </tr>
            ))}
            {!calls?.length && <tr><td colSpan={6}><div className="empty">No model calls yet.</div></td></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}
