import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Empty, Loading, Sev, useAsync } from '../ui.js';

export function Retest() {
  const { current } = useApp();
  const { principal } = useAuth();
  const { data, loading, reload } = useAsync(() => current ? api.findings(current.id) : Promise.resolve([]), [current?.id]);
  const canUpdate = principal?.permissions.includes('run');
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const findings = data ?? [];

  const setState = async (id: string, state: string) => { await api.retest(id, state); reload(); };

  return (
    <>
      <PageHeader title="Retest" source="CC retest state over GET /findings"
        sub="A revalidation cycle keyed to the original finding IDs. Each finding carries a retest state (open, retest-pass, retest-fail) and date, so closure is evidence-backed." />
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>Severity</th><th>Finding</th><th>Retest state</th><th>Date</th>{canUpdate && <th>Update</th>}</tr></thead>
          <tbody>
            {findings.map((f) => (
              <tr key={f.id}>
                <td><Sev s={f.severity} /></td>
                <td>{f.title}</td>
                <td><span className={`pill ${f.retest?.state === 'retest-pass' ? 'p-prevented' : f.retest?.state === 'retest-fail' ? 'p-missed' : 'p-pending'}`}>{f.retest?.state ?? 'open'}</span></td>
                <td className="muted">{f.retest?.retest_date ? new Date(f.retest.retest_date).toLocaleDateString() : '—'}</td>
                {canUpdate && <td><div className="rowflex">
                  <button className="linkbtn" onClick={() => setState(f.id, 'retest-pass')}>pass</button>
                  <button className="linkbtn" style={{ color: 'var(--crit)' }} onClick={() => setState(f.id, 'retest-fail')}>fail</button>
                </div></td>}
              </tr>
            ))}
            {!findings.length && <tr><td colSpan={5}><div className="empty">No findings to retest.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
