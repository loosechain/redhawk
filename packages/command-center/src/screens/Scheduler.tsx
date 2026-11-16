import { useState } from 'react';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, useAsync } from '../ui.js';

export function Scheduler() {
  const { current, engagements } = useApp();
  const { principal } = useAuth();
  const canSchedule = principal?.permissions.includes('set_obj');
  const canRun = principal?.permissions.includes('run');
  const [form, setForm] = useState({ name: '', engagement_id: '', start_date: new Date().toISOString().slice(0, 10), time: '22:00', tz: 'Asia/Kolkata', recurrence: 'once' as const });
  const [msg, setMsg] = useState('');
  const { data, loading, reload } = useAsync(() => api.schedule(), []);

  if (loading) return <Loading />;
  const rows = data ?? [];

  const add = async () => {
    if (!form.name || !(form.engagement_id || current?.id)) return;
    await api.addSchedule({ ...form, engagement_id: form.engagement_id || current!.id });
    setForm({ ...form, name: '' }); reload();
  };
  const runNow = async (id: string) => {
    setMsg('');
    try { await api.runScheduleNow(id); setMsg('Scheduled run started under the bounded scheduler service principal.'); }
    catch (e) { setMsg((e as Error).message); }
    reload();
  };

  return (
    <>
      <PageHeader title="Scheduler" source="CC schedule · run under scheduler service principal"
        sub="Scheduled runs execute under a bounded, non-interactive scheduler service principal (run + set_obj only, never sign/approve) and ALWAYS require a pre-signed, dual-control RoE — a scheduled run can never arm its own scope." />
      {msg && <div className="card" style={{ marginBottom: 14, borderColor: 'var(--accent)' }}>{msg}</div>}

      {canSchedule && (
        <Card title="Schedule a run">
          <div className="grid c3">
            <div className="field"><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nightly external sweep" /></div>
            <div className="field"><label>Engagement</label>
              <select className="sel" style={{ width: '100%' }} value={form.engagement_id || current?.id || ''} onChange={(e) => setForm({ ...form, engagement_id: e.target.value })}>
                {engagements.map((eng) => <option key={eng.id} value={eng.id}>{eng.name}</option>)}
              </select>
            </div>
            <div className="field"><label>Recurrence</label><select className="sel" style={{ width: '100%' }} value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value as typeof form.recurrence })}><option value="once">once</option><option value="daily">daily</option><option value="weekly">weekly</option><option value="monthly">monthly</option></select></div>
            <div className="field"><label>Start date</label><input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
            <div className="field"><label>Time</label><input value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} placeholder="22:00" /></div>
            <div className="field"><label>Timezone</label><input value={form.tz} onChange={(e) => setForm({ ...form, tz: e.target.value })} /></div>
          </div>
          <button className="btn primary" onClick={add}>Schedule</button>
        </Card>
      )}

      <Card title="Scheduled runs">
        {!rows.length && <Empty>No scheduled runs.</Empty>}
        {rows.length > 0 && (
          <table className="tbl">
            <thead><tr><th>Name</th><th>Engagement</th><th>When</th><th>Recurrence</th><th>Enabled</th><th>Last run</th>{canRun && <th>Actions</th>}</tr></thead>
            <tbody>
              {rows.map((s) => {
                const eng = engagements.find((e) => e.id === s.engagement_id);
                return (
                  <tr key={s.id}>
                    <td><b>{s.name}</b><div className="muted" style={{ fontSize: 11 }}>by {s.created_by}</div></td>
                    <td>{eng?.name ?? s.engagement_id}</td>
                    <td className="mono">{s.start_date} {s.time} {s.tz}</td>
                    <td>{s.recurrence}</td>
                    <td><span className={`pill ${s.enabled ? 'p-prevented' : 'p-pending'}`}>{s.enabled ? 'on' : 'off'}</span></td>
                    <td>{s.last_status ? <><span className={`pill ${s.last_status === 'running' ? 'p-detected' : s.last_status === 'blocked' ? 'p-missed' : 'p-prevented'}`}>{s.last_status}</span>{s.last_detail && <div className="muted" style={{ fontSize: 11 }}>{s.last_detail}</div>}</> : <span className="muted">—</span>}</td>
                    {canRun && <td><div className="rowflex">
                      <button className="linkbtn" onClick={() => api.toggleSchedule(s.id).then(reload)}>{s.enabled ? 'disable' : 'enable'}</button>
                      <button className="linkbtn" onClick={() => runNow(s.id)}>run now</button>
                    </div></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
