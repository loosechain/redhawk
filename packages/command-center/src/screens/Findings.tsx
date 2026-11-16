import { useState } from 'react';
import type { Finding } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Empty, Loading, Sev, Outcome, useAsync } from '../ui.js';

export function Findings() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [sel, setSel] = useState<Finding | null>(null);
  const { data, loading, reload } = useAsync(() => current ? api.findings(current.id) : Promise.resolve([]), [current?.id]);
  const canTriage = principal?.permissions.includes('set_obj');

  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const findings = data ?? [];

  const triage = async (id: string, status: string) => { await api.triage(id, status); reload(); };

  return (
    <>
      <PageHeader title="Findings & vulnerabilities" source="GET /findings"
        sub="The engine's confirmed findings, each with tamper-evident evidence, business impact and detection outcome. Severity grades worse when reached-and-missed." />
      {!findings.length && <Empty>No findings yet. Run the engagement to produce findings.</Empty>}
      <div className="grid" style={{ gridTemplateColumns: sel ? '1fr 380px' : '1fr' }}>
        <div className="card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead><tr><th>Severity</th><th>Finding</th><th>Asset</th><th>ATT&CK</th><th>Detection</th><th>Status</th></tr></thead>
            <tbody>
              {findings.map((f) => (
                <tr key={f.id} style={{ cursor: 'pointer' }} onClick={() => setSel(f)}>
                  <td><Sev s={f.severity} /></td>
                  <td><b>{f.title}</b><div className="muted">{f.category}</div></td>
                  <td className="mono">{f.asset}</td>
                  <td><span className="tag">{f.technique}</span></td>
                  <td><Outcome o={f.detection_outcome} /></td>
                  <td>{f.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sel && (
          <div className="card">
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><h3>{sel.title}</h3><button className="linkbtn" onClick={() => setSel(null)}>Close</button></div>
            <div className="rowflex" style={{ margin: '8px 0' }}><Sev s={sel.severity} /><Outcome o={sel.detection_outcome} /><span className="tag">{sel.technique}</span></div>
            <p className="muted"><b>Business impact.</b> {sel.business_impact}</p>
            <p className="muted"><b>Recommendation.</b> {sel.recommendation}</p>
            <div className="rowflex" style={{ margin: '8px 0' }}>{sel.compliance_tags.map((t) => <span key={t} className="chip">{t}</span>)}</div>
            <div className="muted">Evidence artifacts: {sel.evidence_ids.length}</div>
            {canTriage && <div className="rowflex" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => triage(sel.id, 'triaged')}>Triage</button>
              <button className="btn" onClick={() => triage(sel.id, 'duplicate')}>Mark duplicate</button>
            </div>}
          </div>
        )}
      </div>
    </>
  );
}
