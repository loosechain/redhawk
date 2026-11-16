import { useApp } from '../../state.js';
import { api } from '../../api/client.js';
import { PageHeader, Card, Loading, useAsync } from '../../ui.js';

export function ModelResidency() {
  const { current } = useApp();
  const { data, loading } = useAsync(() => Promise.all([api.modelPolicy(), current ? api.modelCalls(current.id) : api.modelCalls()]), [current?.id]);
  if (loading) return <Loading />;
  const [policy, calls] = data ?? [null, []];

  return (
    <>
      <PageHeader title="Model & residency" source="GET/POST /model/policy · GET /model/calls · /model/providers"
        sub="Split-plane routing by content sensitivity. Confidential stays local; judgement may use an in-region frontier provider only after verified redaction. Provider fallback, then non-AI degrade. A session may only tighten the floor." />
      <div className="grid c3" style={{ marginBottom: 14 }}>
        <div className="tile"><div className="k">Residency floor</div><div className="v" style={{ fontSize: 18 }}>{policy?.residency_floor}</div></div>
        <div className="tile"><div className="k">Redaction</div><div className="v" style={{ fontSize: 18 }}>{policy?.redaction ? 'verified' : 'off'}</div></div>
        <div className="tile"><div className="k">Fail-closed</div><div className="v" style={{ fontSize: 18 }}>{policy?.fail_closed ? 'yes' : 'no'}</div></div>
      </div>
      <Card title="Providers">
        <table className="tbl">
          <thead><tr><th>Provider</th><th>Plane</th><th>Status</th><th>Zero-retention</th></tr></thead>
          <tbody>
            {policy?.providers.map((p) => (
              <tr key={p.id}><td>{p.name}</td><td>{p.plane}</td><td><span className={`pill ${p.status === 'up' ? 'p-prevented' : 'p-missed'}`}>{p.status}</span></td><td>{p.zero_retention ? 'yes' : 'no'}</td></tr>
            ))}
          </tbody>
        </table>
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
