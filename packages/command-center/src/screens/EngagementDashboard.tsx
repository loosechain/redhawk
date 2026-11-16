import type { Action, Finding, Objective, RunState, Scorecard } from '@redhawk/shared';
import { useApp, useAuth } from '../state.js';
import { api } from '../api/client.js';
import { PageHeader, Card, Empty, Loading, Sev, StatusBadge, useAsync } from '../ui.js';

type Bundle = { objs: Objective[]; findings: Finding[]; score: Scorecard; run: RunState | null; actions: Action[] };

export function EngagementDashboard() {
  const { current } = useApp();
  const { principal } = useAuth();
  const role = principal!.role;
  const { data, loading } = useAsync<Bundle | null>(async () => {
    if (!current) return null;
    const [objs, findings, score, run, actions] = await Promise.all([
      api.objectives(current.id), api.findings(current.id), api.scorecard(current.id),
      api.runState(current.id).catch(() => null), api.runActions(current.id).catch(() => []),
    ]);
    return { objs, findings, score, run, actions };
  }, [current?.id, role]);

  if (!current) return <Empty>Select an engagement.</Empty>;
  if (loading || !data) return <Loading />;
  const { objs, findings, score, run, actions } = data;
  const total = score.prevented + score.detected + score.missed || 1;
  const detRate = Math.round(((score.prevented + score.detected) / total) * 100);
  const pendingApprovals = actions.filter((a) => a.verdict === 'awaiting_approval').length;
  const sev = (s: string) => findings.filter((f) => f.severity === s).length;

  // Outcomes donut via conic-gradient.
  const p = (n: number) => (n / total) * 100;
  const donut = `conic-gradient(var(--good) 0 ${p(score.prevented)}%, var(--info) ${p(score.prevented)}% ${p(score.prevented + score.detected)}%, var(--crit) ${p(score.prevented + score.detected)}% 100%)`;

  return (
    <>
      <PageHeader title="Engagement overview" source="CC-side aggregation over GET /engagement/:id, /findings, /run/actions, /opsec"
        actions={<StatusBadge status={current.status} />}
        sub={`${current.name} — ${current.summary ?? current.client}. Role-emphasised at-a-glance view for ${principal!.role}.`} />

      <LifecycleStrip status={current.status} />

      <div className="grid c4" style={{ marginBottom: 16 }}>
        <div className="tile"><div className="k">Mission</div><div className="v" style={{ fontSize: 15 }}>{current.adversary_profile?.name ? `Emulate ${current.adversary_profile.name}` : current.methodology}</div></div>
        <div className="tile"><div className="k">Detection rate</div><div className="v">{detRate}<small>%</small></div></div>
        <div className="tile"><div className="k">MTTD</div><div className="v">{score.mttd_seconds ?? '—'}<small>s</small></div></div>
        <div className="tile"><div className="k">Findings</div><div className="v">{findings.length}</div></div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr 320px' }}>
        <Card title="Objective progress">
          {objs.map((o) => (
            <div key={o.id} style={{ marginBottom: 10 }}>
              <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>{o.title}</span><span className="muted">{Math.round(o.progress * 100)}% · {o.status}</span></div>
              <div className="bar"><i style={{ width: `${o.progress * 100}%`, background: o.status === 'reached' ? 'var(--good)' : 'var(--accent)' }} /></div>
            </div>
          ))}
          {!objs.length && <span className="muted">No objectives.</span>}
        </Card>

        <Card title="Outcomes">
          <div className="rowflex" style={{ gap: 18 }}>
            <div style={{ width: 110, height: 110, borderRadius: '50%', background: donut, position: 'relative' }}>
              <div style={{ position: 'absolute', inset: 14, background: 'var(--surface)', borderRadius: '50%', display: 'grid', placeItems: 'center' }}>
                <div style={{ textAlign: 'center' }}><div style={{ fontFamily: 'var(--disp)', fontSize: 22, fontWeight: 600 }}>{total}</div><div className="muted" style={{ fontSize: 10 }}>actions</div></div>
              </div>
            </div>
            <div>
              <div className="rowflex" style={{ gap: 6, marginBottom: 4 }}><span className="pill p-prevented">prevented</span><b>{score.prevented}</b></div>
              <div className="rowflex" style={{ gap: 6, marginBottom: 4 }}><span className="pill p-detected">detected</span><b>{score.detected}</b></div>
              <div className="rowflex" style={{ gap: 6 }}><span className="pill p-missed">missed</span><b>{score.missed}</b></div>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            {(['critical', 'high', 'medium', 'low'] as const).map((s) => sev(s) > 0 && (
              <span key={s} style={{ marginRight: 8 }}><Sev s={s} /> <b>{sev(s)}</b></span>
            ))}
          </div>
        </Card>

        <Card title={rolePanel(role).title}>
          {role === 'operator' && run?.opsec && <>
            <div className="rowflex" style={{ justifyContent: 'space-between', marginBottom: 4 }}><span>OPSEC noise ({run.opsec.profile})</span><span className="mono">{run.opsec.noise_used}/{run.opsec.noise_budget}</span></div>
            <div className="meter"><i style={{ width: `${Math.min(100, (run.opsec.noise_used / run.opsec.noise_budget) * 100)}%` }} /></div>
            <div className="muted" style={{ marginTop: 8 }}>Phase: {run.phase} · {run.action_count} actions · {run.denied_count} denied</div>
          </>}
          {(role === 'approver') && <>
            <div className="tile" style={{ marginBottom: 8 }}><div className="k">Awaiting approval</div><div className="v" style={{ color: pendingApprovals ? 'var(--warn)' : 'var(--fg)' }}>{pendingApprovals}</div></div>
            <a className="btn" href="/approvals">Open approvals queue</a>
          </>}
          {role === 'blue' && <>
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>Detected</span><b>{score.detected}</b></div>
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>Missed (gaps)</span><b style={{ color: 'var(--crit)' }}>{score.missed}</b></div>
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>Response time</span><b>{score.response_seconds ?? '—'}s</b></div>
            <a className="btn" style={{ marginTop: 10 }} href="/scorecard">SOC annotation</a>
          </>}
          {(role === 'lead' || role === 'admin' || role === 'viewer') && <>
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>Run phase</span><b>{run?.phase ?? 'idle'}</b></div>
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>Pending approvals</span><b>{pendingApprovals}</b></div>
            <div className="rowflex" style={{ justifyContent: 'space-between' }}><span>Detection rate</span><b>{detRate}%</b></div>
          </>}
        </Card>
      </div>
    </>
  );
}

const LIFECYCLE: { key: string; label: string }[] = [
  { key: 'draft', label: 'Draft' },
  { key: 'scoping', label: 'Scoping' },
  { key: 'roe_pending', label: 'RoE sign-off' },
  { key: 'armed', label: 'Armed' },
  { key: 'running', label: 'Running' },
  { key: 'review', label: 'Review' },
  { key: 'reporting', label: 'Report' },
  { key: 'retest', label: 'Retest' },
  { key: 'closed', label: 'Closed' },
];

function LifecycleStrip({ status }: { status: string }) {
  // paused/halted collapse onto running for the strip.
  const norm = status === 'paused' || status === 'halted' ? 'running' : status;
  const curIdx = LIFECYCLE.findIndex((s) => s.key === norm);
  return (
    <div className="card" style={{ display: 'flex', gap: 4, marginBottom: 16, padding: 8, overflowX: 'auto' }}>
      {LIFECYCLE.map((s, i) => {
        const done = i < curIdx, cur = i === curIdx;
        return (
          <div key={s.key} style={{ flex: '1 0 auto', minWidth: 78, textAlign: 'center', padding: '8px 6px', borderRadius: 8, fontSize: 11.5, fontWeight: 600,
            background: cur ? 'var(--accent-soft)' : 'transparent', color: cur ? 'var(--accent)' : done ? 'var(--good)' : 'var(--fg-3)' }}>
            <div style={{ fontSize: 14 }}>{done ? '✓' : cur ? '●' : '○'}</div>
            {s.label}
          </div>
        );
      })}
    </div>
  );
}

function rolePanel(role: string): { title: string } {
  if (role === 'operator') return { title: 'Operator — OPSEC' };
  if (role === 'approver') return { title: 'Approver — governance' };
  if (role === 'blue') return { title: 'SOC — response' };
  return { title: 'At a glance' };
}
