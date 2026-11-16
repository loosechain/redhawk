import { useState } from 'react';
import type { SiemKind } from '@redhawk/shared';
import { useApp } from '../../state.js';
import { api } from '../../api/client.js';
import { PageHeader, Card, Loading, useAsync } from '../../ui.js';

const SIEM_KINDS: SiemKind[] = ['Splunk', 'Microsoft Sentinel', 'Elastic', 'CrowdStrike', 'QRadar', 'Webhook'];
const OTHER = ['CMDB / Asset inventory', 'Jira', 'ServiceNow', 'Slack', 'Teams', 'SSO / IdP (OIDC/SAML)'];

export function Integrations() {
  const { current } = useApp();
  const { data, loading, reload } = useAsync(() => api.siemConnectors(), []);
  const [form, setForm] = useState({ kind: 'Splunk' as SiemKind, name: '', endpoint: '', index_query: '', field_map: '', mode: 'push' as 'push' | 'pull' });
  const [adding, setAdding] = useState(false);

  if (loading) return <Loading />;
  const connectors = data ?? [];

  const save = async () => {
    if (!form.name) return;
    await api.saveSiem(form);
    setForm({ kind: 'Splunk', name: '', endpoint: '', index_query: '', field_map: '', mode: 'push' });
    setAdding(false); reload();
  };
  const test = async (id: string) => { await api.testSiem(id); reload(); };
  const toggle = async (id: string, enabled: boolean) => { if (current) { await api.enableSiem(id, current.id, enabled); reload(); } };

  return (
    <>
      <PageHeader title="Integrations" source="CC integration registry · POST /ingest/siem (CC)"
        sub="Detection lives here, never in the engine. Connectors are integrated once at Admin (endpoint, credential by reference, field map) and enabled per engagement. Push preferred; secrets by reference; outbound calls are server-side POST."
        actions={<button className="btn primary" onClick={() => setAdding((a) => !a)}>{adding ? 'Cancel' : '+ Add SIEM/EDR connector'}</button>} />

      {adding && (
        <Card title="Integrate a SIEM / EDR connector">
          <div className="grid c3">
            <div className="field"><label>Type</label><select className="sel" style={{ width: '100%' }} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as SiemKind })}>{SIEM_KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
            <div className="field"><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Prod Splunk" /></div>
            <div className="field"><label>Mode</label><select className="sel" style={{ width: '100%' }} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as 'push' | 'pull' })}><option value="push">push (preferred)</option><option value="pull">pull / query</option></select></div>
          </div>
          <div className="field"><label>Endpoint</label><input value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} placeholder="https://splunk.acme-bank.test:8089" /></div>
          <div className="grid c2">
            <div className="field"><label>Index / query</label><input value={form.index_query} onChange={(e) => setForm({ ...form, index_query: e.target.value })} placeholder="index=edr sourcetype=alerts" /></div>
            <div className="field"><label>Field map</label><input value={form.field_map} onChange={(e) => setForm({ ...form, field_map: e.target.value })} placeholder="technique=mitre_id, host=dest" /></div>
          </div>
          <p className="muted" style={{ marginBottom: 10 }}>Credentials are stored by reference (a secret-manager handle is generated); they are never entered or stored inline.</p>
          <button className="btn primary" onClick={save}>Integrate connector</button>
        </Card>
      )}

      <Card title="SIEM / EDR connectors (the detection bridge)">
        {!connectors.length && <p className="muted">No connectors integrated yet. Add one above.</p>}
        {connectors.map((c) => {
          const enabled = current ? c.enabled_engagements.includes(current.id) : false;
          return (
            <div key={c.id} className="sigslot" style={{ borderStyle: 'solid', marginBottom: 10, alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div className="rowflex" style={{ justifyContent: 'space-between' }}>
                  <b>{c.name} <span className="tag" style={{ marginLeft: 6 }}>{c.kind}</span></b>
                  <span className={`pill ${c.status === 'configured' ? 'p-prevented' : c.status === 'error' ? 'p-missed' : 'p-pending'}`}>{c.status}</span>
                </div>
                <div className="muted mono" style={{ fontSize: 11, marginTop: 3 }}>{c.endpoint || '(no endpoint)'} · {c.mode} · cred {c.credential_ref}</div>
                {c.index_query && <div className="muted mono" style={{ fontSize: 11 }}>{c.index_query}</div>}
                <div className="rowflex" style={{ marginTop: 8, gap: 10 }}>
                  <button className="linkbtn" onClick={() => test(c.id)}>test connection</button>
                  {current && <label className="rowflex" style={{ gap: 6 }}><input type="checkbox" checked={enabled} onChange={(e) => toggle(c.id, e.target.checked)} /> enable for “{current.name}”</label>}
                </div>
              </div>
            </div>
          );
        })}
      </Card>

      <Card title="Other connectors">
        {OTHER.map((s) => (
          <div key={s} className="rowflex" style={{ justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
            <span>{s}</span><span className="badge b-draft">not configured</span>
          </div>
        ))}
        <p className="muted" style={{ marginTop: 10 }}>Ticketing (Jira/ServiceNow), chat (Slack/Teams), CMDB and SSO/IdP are part of the phased backlog; the registry and the two-level enable model are wired.</p>
      </Card>
    </>
  );
}
