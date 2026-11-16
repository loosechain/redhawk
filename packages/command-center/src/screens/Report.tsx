import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, Sev, Outcome, useAsync } from '../ui.js';

export function Report() {
  const { current } = useApp();
  const { principal } = useAuth();
  const { data, loading } = useAsync(() => current ? Promise.all([api.reportOffence(current.id), api.scorecard(current.id)]) : Promise.resolve(null), [current?.id]);
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const [report, score] = data ?? [null, null];
  const canGen = principal?.permissions.includes('run') || principal?.role === 'lead' || principal?.role === 'operator';

  return (
    <>
      <PageHeader title="Red-team report" source="GET /report/offence (engine) + CC detection & roadmap"
        sub="The CC assembles the final deliverable: engine offence (risk-rated findings with evidence) plus the CC detection section (scorecard, MTTD), remediation roadmap and compliance mapping. Metrics and the RoE attestation are derived and locked; narrative is editable."
        actions={canGen ? <button className="btn primary" onClick={() => alert('Export to PDF/DOCX — stubbed in this build.')}>Export</button> : <span className="muted">Viewer: read-only</span>} />
      <div className="grid c4" style={{ marginBottom: 14 }}>
        <div className="tile"><div className="k">Findings</div><div className="v">{report?.totals.findings}</div></div>
        <div className="tile"><div className="k">Critical</div><div className="v" style={{ color: 'var(--crit)' }}>{report?.totals.critical}</div></div>
        <div className="tile"><div className="k">Detected / Missed</div><div className="v" style={{ fontSize: 18 }}>{score?.detected}/{score?.missed}</div></div>
        <div className="tile"><div className="k">Manifest</div><div className="v mono" style={{ fontSize: 12 }}>{report?.manifest_hash.slice(0, 14)}…</div></div>
      </div>
      <Card title="Offence — findings (deterministic, UTC-stamped)">
        <table className="tbl">
          <thead><tr><th>Severity</th><th>Finding</th><th>Asset</th><th>Detection</th><th>Compliance</th></tr></thead>
          <tbody>
            {report?.findings.map((f) => (
              <tr key={f.id}>
                <td><Sev s={f.severity} /></td>
                <td>{f.title}</td>
                <td className="mono">{f.asset}</td>
                <td><Outcome o={f.detection_outcome} /></td>
                <td>{f.compliance_tags.map((t) => <span key={t} className="chip" style={{ marginRight: 4 }}>{t}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Remediation roadmap (CC-side)">
        <p className="muted">Prioritised remediation with owner and target date is composed on the CC side from the findings above. Template, branding and QA workflow are part of the phased backlog.</p>
      </Card>
    </>
  );
}
