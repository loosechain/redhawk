import type { Finding, RunState, Scorecard } from '@redhawk/shared';
import { ROLES } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, Sev, useAsync } from '../ui.js';

type Bundle = { findings: Finding[]; score: Scorecard | null; run: RunState | null; roe: string };

export function Dashboard() {
  const { current } = useApp();
  const { principal } = useAuth();
  const role = principal!.role;

  const { data, loading } = useAsync<Bundle>(async () => {
    if (!current) return { findings: [], score: null, run: null, roe: 'none' };
    const [findings, score, run, roe] = await Promise.all([
      api.findings(current.id).catch(() => []),
      api.scorecard(current.id).catch(() => null),
      api.runState(current.id).catch(() => null),
      api.roePolicy(current.id).then((r) => r.policy.status).catch(() => 'none'),
    ]);
    return { findings, score, run, roe };
  }, [current?.id, role]);

  if (!current) return <Empty>No engagement selected.</Empty>;
  if (loading) return <Loading />;
  const { findings, score, run, roe } = data!;
  const sevCount = (s: string) => findings.filter((f) => f.severity === s).length;
  const pending = 0; // approvals count would come from run actions; kept simple here

  const roleView: Record<string, string> = {
    lead: 'Executive', admin: 'Executive', operator: 'Operational', approver: 'Governance', blue: 'Detection', viewer: 'Assurance',
  };

  return (
    <>
      <PageHeader title={`Dashboard — ${roleView[role]}`} source="CC-side aggregation (GET /engagement, /findings, /run/actions × detection state)"
        sub={`Role-aware landing view for ${ROLES[role].name}. The same engine primitives, composed differently per role.`} />

      <div className="grid c4" style={{ marginBottom: 16 }}>
        <div className="tile"><div className="k">Engagement</div><div className="v" style={{ fontSize: 16 }}>{current.name}</div></div>
        <div className="tile"><div className="k">Run phase</div><div className="v" style={{ fontSize: 18 }}>{run?.phase ?? 'idle'}</div></div>
        <div className="tile"><div className="k">RoE</div><div className="v" style={{ fontSize: 18 }}>{roe}</div></div>
        <div className="tile"><div className="k">Findings</div><div className="v">{findings.length}</div></div>
      </div>

      {(role === 'lead' || role === 'admin') && (
        <div className="grid c2">
          <Card title="Findings by severity">
            {(['critical', 'high', 'medium', 'low', 'positive'] as const).map((s) => (
              <div key={s} className="rowflex" style={{ justifyContent: 'space-between', padding: '4px 0' }}><Sev s={s} /><b>{sevCount(s)}</b></div>
            ))}
          </Card>
          <Card title="Detection (purple-team)">
            <div className="grid c3">
              <div className="tile"><div className="k">Prevented</div><div className="v" style={{ color: 'var(--good)' }}>{score?.prevented ?? 0}</div></div>
              <div className="tile"><div className="k">Detected</div><div className="v" style={{ color: 'var(--info)' }}>{score?.detected ?? 0}</div></div>
              <div className="tile"><div className="k">Missed</div><div className="v" style={{ color: 'var(--crit)' }}>{score?.missed ?? 0}</div></div>
            </div>
            <div className="muted" style={{ marginTop: 10 }}>MTTD {score?.mttd_seconds ?? '—'}s</div>
          </Card>
        </div>
      )}

      {role === 'operator' && (
        <Card title="Operational — active run">
          <div className="grid c3">
            <div className="tile"><div className="k">Actions</div><div className="v">{run?.action_count ?? 0}</div></div>
            <div className="tile"><div className="k">Denied</div><div className="v" style={{ color: 'var(--crit)' }}>{run?.denied_count ?? 0}</div></div>
            <div className="tile"><div className="k">Noise</div><div className="v" style={{ fontSize: 18 }}>{run?.opsec?.noise_used ?? 0}/{run?.opsec?.noise_budget ?? 400}</div></div>
          </div>
        </Card>
      )}

      {role === 'approver' && (
        <Card title="Governance — approvals & RoE">
          <p className="muted">RoE status: <b>{roe}</b>. Approvals awaiting your decision appear in the Approvals queue during a run.</p>
          <a className="btn" href="/approvals">Go to approvals</a>
        </Card>
      )}

      {role === 'blue' && score && (
        <Card title="Detection & MTTD">
          <div className="grid c3">
            <div className="tile"><div className="k">Detected</div><div className="v" style={{ color: 'var(--info)' }}>{score.detected}</div></div>
            <div className="tile"><div className="k">Missed (gaps)</div><div className="v" style={{ color: 'var(--crit)' }}>{score.missed}</div></div>
            <div className="tile"><div className="k">MTTD</div><div className="v">{score.mttd_seconds ?? '—'}<small>s</small></div></div>
          </div>
        </Card>
      )}

      {role === 'viewer' && (
        <Card title="Assurance — findings by compliance framework">
          {Object.entries(findings.reduce<Record<string, number>>((acc, f) => { f.compliance_tags.forEach((t) => { const k = t.split(' ')[0]!; acc[k] = (acc[k] ?? 0) + 1; }); return acc; }, {})).map(([k, v]) => (
            <div key={k} className="rowflex" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span className="chip">{k}</span><b>{v}</b></div>
          ))}
          <div className="muted" style={{ marginTop: 10 }}>Verify the evidence chain on the Evidence screen.</div>
        </Card>
      )}
    </>
  );
}
