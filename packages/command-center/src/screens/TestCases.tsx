import { useApp } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Empty, Loading, useAsync } from '../ui.js';

export function TestCases() {
  const { current } = useApp();
  const { data, loading } = useAsync(() => current ? api.testcases(current.id) : Promise.resolve([]), [current?.id]);
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;
  const tcs = data ?? [];
  const cls = (r: string) => r === 'pass' ? 'p-prevented' : r === 'fail' ? 'p-missed' : 'p-pending';

  return (
    <>
      <PageHeader title="Test-case register" source="GET /report/testcases"
        sub="The pass/fail/blocked control-efficacy register — pass = prevented or detected, fail = reached and missed, blocked = stopped by the gate. Each case has reproduction steps. This is the structured proof a bank audit asks for." />
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>Result</th><th>Control</th><th>ATT&CK</th><th>Reproduction steps</th></tr></thead>
          <tbody>
            {tcs.map((t) => (
              <tr key={t.id}>
                <td><span className={`pill ${cls(t.result)}`}>{t.result}</span></td>
                <td>{t.control}</td>
                <td><span className="tag">{t.technique}</span></td>
                <td><ol style={{ margin: 0, paddingLeft: 18 }}>{t.repro_steps.map((s, i) => <li key={i} className="muted">{s}</li>)}</ol></td>
              </tr>
            ))}
            {!tcs.length && <tr><td colSpan={4}><div className="empty">No test cases yet.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
