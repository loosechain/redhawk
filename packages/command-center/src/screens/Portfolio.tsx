import { useApp } from '../state.js';
import { PageHeader, StatusBadge, Empty } from '../ui.js';

export function Portfolio() {
  const { engagements, setCurrentId } = useApp();
  if (!engagements.length) return <Empty>No engagements.</Empty>;
  return (
    <>
      <PageHeader title="Portfolio" source="GET /engagement"
        sub="One rolled-up row per engagement: status, methodology and client. Select an engagement to make it the active context across all screens." />
      <div className="card" style={{ padding: 0 }}>
        <table className="tbl">
          <thead><tr><th>Engagement</th><th>Client</th><th>Methodology</th><th>Adversary</th><th>Status</th></tr></thead>
          <tbody>
            {engagements.map((e) => (
              <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => setCurrentId(e.id)}>
                <td><b>{e.name}</b><div className="muted">{e.summary}</div></td>
                <td>{e.client}</td>
                <td>{e.methodology}</td>
                <td>{e.adversary_profile?.name ?? '—'}</td>
                <td><StatusBadge status={e.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
