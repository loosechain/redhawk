import { useState } from 'react';
import { useApp } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Empty, Loading, useAsync } from '../ui.js';

export function Audit() {
  const { current } = useApp();
  const [filter, setFilter] = useState<'all' | 'allow' | 'deny'>('all');
  const { data, loading } = useAsync(() => current ? api.audit(current.id) : Promise.resolve(null), [current?.id]);
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const rows = (data?.rows ?? []).filter((r) => filter === 'all' || r.decision === filter).slice().reverse();

  return (
    <>
      <PageHeader title="Audit log" source="GET /audit · GET /audit/export"
        sub="Immutable decision trail: gate verdicts, sign-offs, model calls, and CC-side detection events. Hash-chained (detail_hash); CSV export is injection-safe."
        actions={<>
          <select className="sel" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">All</option><option value="allow">Allow</option><option value="deny">Deny</option>
          </select>
          <a className="btn" href={api.auditExportUrl(current.id)} target="_blank" rel="noreferrer">Export CSV</a>
        </>} />
      <div className="rowflex" style={{ marginBottom: 12 }}>
        <span className={`badge ${data?.chain.ok ? 'b-run' : 'b-halt'}`}>{data?.chain.ok ? '✓ chain intact' : `✗ broken at ${data?.chain.broken_at}`}</span>
        <span className="muted">{rows.length} entries</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>Time</th><th>Principal</th><th>Decision</th><th>Category</th><th>Resource</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="muted mono" style={{ fontSize: 11 }}>{new Date(r.ts).toLocaleTimeString()}</td>
                <td>{r.principal_name}</td>
                <td><span className={`pill ${r.decision === 'deny' ? 'p-missed' : r.decision === 'allow' ? 'p-prevented' : 'p-pending'}`}>{r.decision}</span></td>
                <td>{r.category}{r.permission && <span className="muted"> · {r.permission}</span>}</td>
                <td className="mono" style={{ fontSize: 11 }}>{r.resource_type}</td>
                <td>{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
