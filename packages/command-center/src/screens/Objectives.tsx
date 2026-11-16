import { useState } from 'react';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../ui.js';

export function Objectives() {
  const { current } = useApp();
  const { principal } = useAuth();
  const [title, setTitle] = useState('');
  const [crit, setCrit] = useState('');
  const { data, loading, reload } = useAsync(() => current ? api.objectives(current.id) : Promise.resolve([]), [current?.id]);
  const canWrite = principal?.permissions.includes('set_obj');
  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading) return <Loading />;

  const add = async () => { if (!title) return; await api.setObjective(current.id, { title, success_criteria: crit }); setTitle(''); setCrit(''); reload(); };

  return (
    <>
      <PageHeader title="Objectives" source="POST /engagement/:id/objective · GET /engagement/:id/objectives"
        sub="Threat-led, goal-directed. The objective drives M2's attack-path planner — the engine hunts this goal rather than running a coverage checklist." />
      {(data ?? []).map((o) => (
        <Card key={o.id}>
          <div className="rowflex" style={{ justifyContent: 'space-between' }}><b>{o.title}</b><span className="badge b-draft">{o.status}</span></div>
          <div className="muted">{o.success_criteria}</div>
          <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${o.progress * 100}%`, background: o.status === 'reached' ? 'var(--good)' : 'var(--accent)' }} /></div>
        </Card>
      ))}
      {!data?.length && <Empty>No objectives yet.</Empty>}
      {canWrite && (
        <Card title="Add objective">
          <div className="field"><label>Title</label><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Reach the payment switch" /></div>
          <div className="field"><label>Success criteria</label><input value={crit} onChange={(e) => setCrit(e.target.value)} placeholder="Read /etc/payment.conf on PAY-SW-01" /></div>
          <button className="btn primary" onClick={add}>Add objective</button>
        </Card>
      )}
    </>
  );
}
