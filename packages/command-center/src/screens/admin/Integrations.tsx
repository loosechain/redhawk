import { PageHeader, Card } from '../../ui.js';

const SIEM = ['Splunk', 'Microsoft Sentinel', 'Elastic', 'CrowdStrike', 'QRadar', 'Webhook / Syslog'];
const OTHER = ['CMDB / Asset inventory', 'Jira', 'ServiceNow', 'Slack', 'Teams', 'SSO / IdP (OIDC/SAML)'];

export function Integrations() {
  return (
    <>
      <PageHeader title="Integrations" source="CC integration registry · POST /ingest/siem (CC) · POST /tickets (CC)"
        sub="Detection lives here, never in the engine. Connectors are integrated once at Admin (endpoint, credential by reference, field map) and enabled per engagement at RoE time. All outbound calls are server-side POST; secrets by reference." />
      <div className="grid c2">
        <Card title="SIEM / EDR — the detection bridge (core)">
          {SIEM.map((s) => (
            <div key={s} className="rowflex" style={{ justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
              <span>{s}</span><span className="badge b-draft">not configured</span>
            </div>
          ))}
          <p className="muted" style={{ marginTop: 10 }}>Push preferred (SIEM forwards matching alerts to the CC); pull/query is the fallback. The SIEM posts to <code>POST /ingest/siem</code> on the CC.</p>
        </Card>
        <Card title="Other connectors">
          {OTHER.map((s) => (
            <div key={s} className="rowflex" style={{ justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
              <span>{s}</span><span className="badge b-draft">not configured</span>
            </div>
          ))}
          <p className="muted" style={{ marginTop: 10 }}>Connector configuration UI is part of the phased backlog; the registry and the two-level enable model are wired.</p>
        </Card>
      </div>
    </>
  );
}
